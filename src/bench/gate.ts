/**
 * The rule for training a model of our own. It was fixed before any tool ran: if the highest tool that reports
 * all four fields and fits on a phone reads under 92% of the messages right, we train one. Otherwise we don't.
 */
import type { LabelState } from "../check/status.ts";
import type { Interval } from "../core/bootstrap.ts";
import { FIELDS } from "../core/types.ts";
import type { ToolInfo } from "./tools.ts";

export const LIMIT_PERCENT = 92;

/** A tool's result on the English and Hinglish messages with their sender. */
export interface Candidate {
  tool: ToolInfo;
  right: number;
  /** Right in direction, amount and account. */
  withoutCounterparty: number;
  total: number;
  /** Messages without an outcome. */
  missing: number;
  /** Messages that were late and haven't had their one more try. */
  waiting: number;
  interval: Pick<Interval, "low" | "high"> | null;
}

export interface Verdict {
  state: "waiting" | "train" | "do-not-train";
  /** Why there is no answer yet. */
  reason?: string;
  tool?: string;
  coreExact?: number;
  interval?: Pick<Interval, "low" | "high"> | null;
  /** The answer would be the other one if names didn't count. */
  counterpartyDecides?: boolean;
}

/** Our own dozen lines are there for comparison. Whether we may host a tool doesn't matter. */
export const canDecide = ({ id, offered, phoneSized }: ToolInfo): boolean =>
  id !== "naive" && phoneSized && FIELDS.every((field) => offered.includes(field));

/** In whole numbers, so that 92% is never missed or reached by rounding. */
const reaches = (right: number, total: number) => right * 100 >= LIMIT_PERCENT * total;

/** `labels` is the state of the English and Hinglish part alone. */
export function gate(candidates: Candidate[], labels: LabelState): Verdict {
  if (labels !== "checked") {
    return { state: "waiting", reason: "The rule needs labels that a person has checked." };
  }
  const deciding = candidates.filter(({ tool }) => canDecide(tool));
  const open = deciding.filter(
    ({ missing, waiting, total }) => missing > 0 || waiting > 0 || total === 0,
  );
  if (deciding.length === 0 || open.length > 0) {
    const names = open.map(({ tool }) => tool.label).join(", ");
    const reason = names === "" ? "No tool can decide it." : `Outcomes are missing for: ${names}.`;
    return { state: "waiting", reason };
  }
  const share = ({ right, total }: Candidate) => right / total;
  const highest = deciding.reduce((a, b) => (share(b) > share(a) ? b : a));
  const isGood = reaches(highest.right, highest.total);
  return {
    state: isGood ? "do-not-train" : "train",
    tool: highest.tool.id,
    coreExact: share(highest),
    interval: highest.interval,
    counterpartyDecides:
      !isGood && deciding.some((item) => reaches(item.withoutCounterparty, item.total)),
  };
}
