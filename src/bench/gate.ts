/**
 * The rule for training a model of our own. It was fixed before any tool ran: if the highest tool that reports
 * all four fields and fits on a phone reads under 92% of the messages right, we train one. Otherwise we don't.
 */
import type { LabelState } from "../check/status.ts";
import type { Interval } from "../core/bootstrap.ts";
import { FIELDS } from "../core/types.ts";
import type { ToolInfo } from "./tools.ts";

export const LIMIT_PERCENT = 92;

/**
 * The small models that are measured as further tools (they are free tools we run, not models we train). Until
 * every one of them is a measured tool in the run, the rule has no answer, because a model added later could be
 * the highest tool and flip the verdict. The list was filled in before the full run. Adding a model is one entry in
 * `tools.ts` and, if it should hold the rule back until measured, one id here; the report itself needs no change.
 */
export const PLANNED_SMALL_MODELS: readonly string[] = ["altslate", "altslate-shrunk", "indicfin"];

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
  /** Right with the sender exactly as sent, before the better-of-two sender rule. */
  rightAsSent: number;
  /** Right but for the counterparty, as sent. */
  withoutCounterpartyAsSent: number;
  interval: Pick<Interval, "low" | "high"> | null;
}

export interface Verdict {
  state: "waiting" | "train" | "do-not-train";
  /** Why there is no answer yet. */
  reason?: string;
  tool?: string;
  coreExact?: number;
  /** The share of the same tool with the sender exactly as sent, shown beside the headline. */
  coreExactAsSent?: number;
  interval?: Pick<Interval, "low" | "high"> | null;
  /** The answer would be the other one if names didn't count. */
  counterpartyDecides?: boolean;
  /** As-sent and better-of-two readings give different verdicts, so a person must decide. */
  sendersDiffer?: boolean;
}

/** Our own dozen lines are there for comparison. Whether we may host a tool doesn't matter. */
export const canDecide = ({ id, offered, phoneSized }: ToolInfo): boolean =>
  id !== "naive" && phoneSized && FIELDS.every((field) => offered.includes(field));

/** In whole numbers, so that 92% is never missed or reached by rounding. */
export const reaches = (right: number, total: number) => right * 100 >= LIMIT_PERCENT * total;

/**
 * `labels` is the state of the English and Hinglish part alone. The answer is given only when the better-of-two
 * reading and the as-sent reading agree; where they differ, a person decides.
 */
export function gate(
  candidates: Candidate[],
  labels: LabelState,
  planned: readonly string[] = PLANNED_SMALL_MODELS,
): Verdict {
  if (labels !== "checked") {
    return { state: "waiting", reason: "The rule needs labels that a person has checked." };
  }
  const here = new Set(candidates.map(({ tool }) => tool.id));
  if (planned.some((id) => !here.has(id))) {
    return {
      state: "waiting",
      reason: "The small models aren't measured yet, and one of them could be the highest tool.",
    };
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
  // The verdict by each reading, and the share of the tool each reading makes the highest.
  const verdict = (right: (item: Candidate) => number) => {
    const highest = deciding.reduce((a, b) => (right(b) / b.total > right(a) / a.total ? b : a));
    return { good: reaches(right(highest), highest.total), highest };
  };
  const byRule = verdict(({ right }) => right);
  const asSent = verdict(({ rightAsSent }) => rightAsSent);
  const state = (good: boolean) => (good ? "do-not-train" : "train");
  if (state(byRule.good) !== state(asSent.good)) {
    return {
      state: "waiting",
      sendersDiffer: true,
      reason:
        "It depends on the senders: as they are, the answer would be the other one than with the better of two forms. So a person must decide.",
    };
  }
  const { highest } = byRule;
  return {
    state: state(byRule.good),
    tool: highest.tool.id,
    coreExact: highest.right / highest.total,
    coreExactAsSent: highest.rightAsSent / highest.total,
    interval: highest.interval,
    counterpartyDecides:
      !byRule.good && deciding.some((item) => reaches(item.withoutCounterparty, item.total)),
  };
}
