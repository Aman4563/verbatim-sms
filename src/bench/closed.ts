/**
 * The closed test, for its one run. `openSealed` decides whether it may be read at all. This adds the labels that
 * count, and which wordings say the same as a public one or as each other. Errors never name a wording.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Message } from "../core/types.ts";
import { OPENING_FILE, type Opening, openSealed } from "../messages/seal.ts";

/** The SHA-256 of the list of alike wordings, as docs/SEALED_TEST.md gives it. */
export const ALIKE_SHA256 = "87b0d2ffb1b744bbc7e11b1419955c28ae7fbc7c2b403d8a67ab60de16c68808";
/** Beside the sealed files: the list, and the messages with corrected labels if any label changed. */
export const ALIKE_FILE = "alike.json";
export const CORRECTED_FILE = "corrected.jsonl";

/** Wordings that were found to say the same, by family. */
export interface Alike {
  /** A sealed family and the root of the public wording that it resembles. */
  likePublic: { family: string; publicRoot: string }[];
  /** Pairs of sealed families. */
  inside: [string, string][];
}

const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";

export function parseAlike(text: string): Alike {
  const { likePublic, inside } = (JSON.parse(text) ?? {}) as Partial<Alike>;
  const valid =
    Array.isArray(likePublic) &&
    likePublic.every((item) => isText(item?.family) && isText(item?.publicRoot)) &&
    Array.isArray(inside) &&
    inside.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every(isText));
  if (!valid) throw new Error("the list of alike wordings has another form than expected");
  if (new Set(likePublic.map(({ family }) => family)).size < likePublic.length) {
    throw new Error("the list of alike wordings names a wording twice");
  }
  return { likePublic, inside };
}

/**
 * The messages with one root for all wordings that say the same: sealed pairs, and wordings that resemble the same
 * public one. Payments and other messages never share a root, because an interval draws the two apart.
 */
export function joinRoots(messages: Message[], { likePublic, inside }: Alike): Message[] {
  const rootOf = new Map(messages.map(({ family, root }) => [family, root]));
  const find = (family: string) => {
    const root = rootOf.get(family);
    if (root === undefined) throw new Error("the list of alike wordings names an unknown wording");
    return root;
  };
  const join = (a: string, b: string) => {
    const [keep, drop] = [find(a), find(b)].sort() as [string, string];
    for (const [family, root] of rootOf) if (root === drop) rootOf.set(family, keep);
  };
  const seen = new Map<string, string>();
  for (const { family, publicRoot } of likePublic) {
    find(family);
    const other = seen.get(publicRoot);
    if (other === undefined) seen.set(publicRoot, family);
    else join(other, family);
  }
  for (const [a, b] of inside) join(a, b);
  const joined = messages.map((message) => ({ ...message, root: find(message.family) }));
  const paid = new Set(
    joined.filter(({ gold }) => gold.direction !== "none").map(({ root }) => root),
  );
  return joined.map((message) =>
    message.gold.direction === "none" && paid.has(message.root)
      ? { ...message, root: `${message.root}-other` }
      : message,
  );
}

/** The sealed messages with their corrected labels. Nothing but a label may differ. */
function corrected(sealed: Message[], folder: string, wanted: string): Message[] {
  const path = join(folder, CORRECTED_FILE);
  const data = readFileSync(existsSync(path) ? path : join(folder, "messages.jsonl"));
  if (sha256(data) !== wanted) {
    throw new Error("the sealed test stays closed: its labels don't have the hash of the opening");
  }
  const messages = data
    .toString("utf8")
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as Message);
  const without = (list: Message[]) => JSON.stringify(list.map(({ gold: _, ...rest }) => rest));
  if (without(messages) !== without(sealed)) {
    throw new Error("the sealed test stays closed: more than labels was corrected");
  }
  return messages;
}

export function loadClosed(
  root: string,
  alikeSha256 = ALIKE_SHA256,
): {
  messages: Message[];
  likePublic: Set<string>;
  tools: Record<string, string>;
} {
  const sealed = openSealed({ root });
  // It is committed and valid, or the line above would have failed.
  const opening = JSON.parse(readFileSync(join(root, OPENING_FILE), "utf8")) as Opening;
  const folder = join(root, ".sealed");
  const messages = corrected(sealed, folder, opening.corrected);
  const path = join(folder, ALIKE_FILE);
  if (!existsSync(path))
    throw new Error("the sealed test stays closed: it has no list of alike wordings");
  const list = readFileSync(path);
  if (sha256(list) !== alikeSha256) {
    throw new Error("the sealed test stays closed: the list of alike wordings has another hash");
  }
  const alike = parseAlike(list.toString("utf8"));
  return {
    messages: joinRoots(messages, alike),
    likePublic: new Set(alike.likePublic.map(({ family }) => family)),
    tools: opening.tools,
  };
}
