/** The hash that seals the closed test, and the only way to read its messages for a run of the tools. */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Message } from "../core/types.ts";
import { overlaps } from "./overlap.ts";

const FOLDER = ".sealed";
export const HASH_FILE = "data/sealed.sha256";
export const OPENING_FILE = "data/opening.json";
/**
 * What the hash covers: the families, and the messages that they gave on the day of sealing. The second
 * file keeps the test readable if the code that builds messages ever changes. Answers about labels are
 * written into the same folder later, and must not change the hash.
 */
const SEALED_FILES = ["families.ts", "messages.jsonl"] as const;

const REPOSITORY = join(import.meta.dirname, "..", "..");
const SHA256 = /^[0-9a-f]{64}$/;
const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");

/** One hash over the names and bytes of the sealed files in a folder. */
export function sealHash(folder: string): string {
  const lines = SEALED_FILES.map((name) => {
    const path = join(folder, name);
    if (!existsSync(path)) throw new Error(`the sealed test has no ${name}`);
    return `${name}\0${sha256(readFileSync(path))}\n`;
  });
  return sha256(lines.join(""));
}

/** Wording that a sealed family shares with another set. It never holds a text or the other's ID. */
export interface Shared {
  family: string;
  reason: string;
  /** From 0 to 1. */
  score: number;
}

export function sharedWith(sealed: Message[], open: Message[]): Shared[] {
  const familyOf = new Map(sealed.map(({ id, family }) => [id, family]));
  const worst = new Map<string, Shared>();
  for (const { a, reason, length } of overlaps(sealed, open)) {
    const family = familyOf.get(a) ?? a;
    if (length > (worst.get(family)?.score ?? 0)) {
      worst.set(family, { family, reason, score: Math.round(length * 100) / 100 });
    }
  }
  return [...worst.values()];
}

/** What must be fixed, in public, before the sealed test is opened. */
export interface Opening {
  /** The hash in `data/sealed.sha256`. */
  sealed: string;
  /** The hash of the messages with their labels after a person has checked them. */
  corrected: string;
  /** The version of each tool that will run. */
  tools: Record<string, string>;
  metric: string;
  interval: Record<string, string | number>;
  /** The tool to beat: one of `tools`. */
  bestTool: string;
  /** The hash of our own system's file, if there is one. */
  ourSystem?: string;
}

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";
const entriesOf = (value: unknown): [string, unknown][] =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? Object.entries(value) : [];

/** Why an opening isn't valid, or null if it is. */
export function openingProblem(value: unknown, sealed: string): string | null {
  const opening = Object.fromEntries(entriesOf(value));
  const tools = entriesOf(opening.tools);
  const interval = entriesOf(opening.interval);
  if (opening.sealed !== sealed) return "it is not for this sealed test";
  if (!isText(opening.corrected) || !SHA256.test(opening.corrected)) {
    return "it has no hash of the checked messages";
  }
  if (tools.length === 0 || !tools.every(([, version]) => isText(version))) {
    return "it doesn't give a version for each tool";
  }
  if (!isText(opening.metric)) return "it names no metric";
  const isSetting = (item: unknown) => isText(item) || Number.isFinite(item);
  if (interval.length === 0 || !interval.every(([, item]) => isSetting(item))) {
    return "it has no settings for the interval";
  }
  if (!tools.some(([name]) => name === opening.bestTool))
    return "the tool to beat is not in the list";
  const { ourSystem } = opening;
  if (ourSystem !== undefined && !(isText(ourSystem) && SHA256.test(ourSystem))) {
    return "the hash of our system is not a hash";
  }
  return null;
}

/** A file as the last commit holds it. Fails if there is none, or if the file has changed since. */
function committed(root: string, path: string): string {
  const { status, stdout } = spawnSync("git", ["show", `HEAD:${path}`], {
    cwd: root,
    encoding: "utf8",
  });
  if (status !== 0) throw new Error(`the sealed test stays closed: ${path} is not committed`);
  const file = join(root, path);
  if (!existsSync(file) || readFileSync(file, "utf8") !== stdout) {
    throw new Error(`the sealed test stays closed: ${path} is not as it was committed`);
  }
  return stdout;
}

/**
 * The sealed messages, for the one run. Fails unless a committed `data/opening.json` says what will be
 * measured, and unless the files still have the hash that was published. The labels are those from the day
 * of sealing: corrections by a person come on top.
 */
export function openSealed({ root = REPOSITORY }: { root?: string } = {}): Message[] {
  const text = committed(root, OPENING_FILE);
  let opening: unknown;
  try {
    opening = JSON.parse(text);
  } catch {
    throw new Error(`the sealed test stays closed: ${OPENING_FILE} is not JSON`);
  }
  const hash = committed(root, HASH_FILE).trim();
  const problem = openingProblem(opening, hash);
  if (problem !== null) {
    throw new Error(`the sealed test stays closed: ${OPENING_FILE} is not valid, ${problem}`);
  }
  const folder = join(root, FOLDER);
  if (sealHash(folder) !== hash) {
    throw new Error("the sealed test stays closed: its files don't have the published hash");
  }
  return readFileSync(join(folder, "messages.jsonl"), "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as Message);
}
