/**
 * The messages that a run reads, and an index of each set for the report: IDs, roots and the like, never a text.
 * The report works from the index, because the text of other people's messages isn't in the repository.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readLines } from "../check/log.ts";
import { loadSplit } from "../check/splits.ts";
import { checkedMessages } from "../check/status.ts";
import { separateUnscored } from "../core/score.ts";
import type { Lang, Message } from "../core/types.ts";
import { cachedFile, loadSet, SET_NAMES, SETS, type SetName } from "../external/load.ts";
import type { OutsideMessage } from "../external/map.ts";
import type { Outcome } from "../external/outcomes.ts";
import { build, toJsonl } from "../messages/build.ts";
import { OPENING_FILE } from "../messages/seal.ts";
import { loadClosed } from "./closed.ts";
import { type SenderShape, senderShape } from "./senders.ts";

export const DEV_HASH = "data/dev.sha256";
export const CLOSED = "sealed";
/** What a run reads if nobody asks for less. The closed set is never among them. */
export const OPEN_SETS = ["dev", ...SET_NAMES] as const;
export type OpenSet = (typeof OPEN_SETS)[number];
export type BenchSetName = OpenSet | typeof CLOSED;

const REPOSITORY = join(import.meta.dirname, "..", "..");
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** A message without its text, its values and its sender. */
export interface Indexed {
  id: string;
  root: string;
  payment: boolean;
  lang: Lang;
  sender: SenderShape;
  /** Only for our own messages. */
  family?: string;
  kind?: string;
  bank?: string;
  /** Its wording, in the closed set, says the same as a public one. */
  likePublic?: true;
  /** Its wording, in the closed set, is close to a public one, but not the same. */
  closeToPublic?: true;
  /** The tools whose own examples informed the message. */
  informedBy?: string[];
}

export interface BenchSet {
  name: BenchSetName;
  /** Changes with any message or label, and for other people's sets with their file. */
  mark: string;
  messages: (Message | OutsideMessage)[];
  index: Indexed[];
  /** Messages without a fair label, and those that a person was unsure about. */
  leftOut: string[];
  /** The labels that a reading is compared with. */
  labels: Outcome["label"][];
  /** For the closed set only: the hash of the opening it was read under, recorded so it isn't reread differently. */
  opening?: string;
}

const own = (message: Message, likePublic = false, closeToPublic = false): Indexed => ({
  id: message.id,
  root: message.root,
  payment: message.gold.direction !== "none",
  lang: message.lang,
  sender: senderShape(message.sender),
  family: message.family,
  kind: message.kind,
  bank: message.bank,
  ...(likePublic ? { likePublic: true as const } : {}),
  ...(closeToPublic ? { closeToPublic: true as const } : {}),
});

const outside = ({ id, root, gold, lang, sender, informedBy }: OutsideMessage): Indexed => ({
  id,
  root,
  payment: gold.direction !== "none",
  lang,
  sender: senderShape(sender),
  ...(informedBy.length > 0 ? { informedBy } : {}),
});

/**
 * The public messages, with a person's answers if there are any. Fails if they aren't the ones whose hash was
 * committed, because wording that changes after a tool has run would make the results worthless.
 */
export function loadDev({ root = REPOSITORY }: { root?: string } = {}): BenchSet {
  const text = readFileSync(join(root, "data", "dev.jsonl"), "utf8");
  if (sha256(text) !== readFileSync(join(root, DEV_HASH), "utf8").trim()) {
    throw new Error(`the public messages don't have the hash in ${DEV_HASH}`);
  }
  const { source, file } = loadSplit("dev", { root });
  if (toJsonl(build(source.families, source.seed)) !== text) {
    throw new Error("the code builds other messages than those in data/dev.jsonl");
  }
  const { messages, dropped } = checkedMessages(source, readLines(file));
  const { scored, unscored } = separateUnscored(messages);
  return {
    name: "dev",
    mark: sha256(toJsonl(scored)),
    messages: scored,
    index: scored.map((message) => own(message)),
    leftOut: [...dropped, ...unscored.map(({ id }) => id)],
    labels: ["guide"],
  };
}

export function loadOutside(name: SetName, cache?: string): BenchSet {
  const { messages, leftOut } = loadSet(name, cache);
  const changed = messages.some(({ changes }) =>
    changes.some((change) => change !== "line-breaks"),
  );
  return {
    name,
    mark: cachedFile(SETS[name].source, SETS[name].file).sha256,
    messages,
    index: messages.map(outside),
    leftOut: leftOut.map(({ id }) => id),
    // Where we changed labels, results by the publisher's own are given too.
    labels: changed ? ["guide", "published"] : ["guide"],
  };
}

/** Only for the command that opens the closed test. `alikeSha256` is for tests with a made-up set. */
export function loadClosedSet({
  root = REPOSITORY,
  alikeSha256,
}: {
  root?: string;
  alikeSha256?: string;
} = {}): BenchSet & { tools: Record<string, string> } {
  const { messages, likePublic, closeToPublic, tools } = loadClosed(root, alikeSha256);
  const { scored, unscored } = separateUnscored(messages);
  return {
    name: CLOSED,
    mark: sha256(toJsonl(scored)),
    messages: scored,
    index: scored.map((message) =>
      own(message, likePublic.has(message.family), closeToPublic.has(message.family)),
    ),
    leftOut: unscored.map(({ id }) => id),
    labels: ["guide"],
    opening: sha256(readFileSync(join(root, OPENING_FILE), "utf8")),
    tools,
  };
}

export const loadOpen = (
  name: OpenSet,
  places: { root?: string; cache?: string } = {},
): BenchSet => (name === "dev" ? loadDev(places) : loadOutside(name, places.cache));
