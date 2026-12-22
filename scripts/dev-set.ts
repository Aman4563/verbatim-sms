/**
 * Write the public messages to data/dev.jsonl, and their counts into the pages. Or check that all of
 * them are what the code would write.
 *
 * Usage: node scripts/dev-set.ts [--check]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { build, DEV_SEED, toJsonl } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";
import { countBlocks, withCounts } from "./doc-counts.ts";

const messages = build(DEV_FAMILIES, DEV_SEED);
const blocks = countBlocks(DEV_FAMILIES);
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const wanted = new Map([
  ["data/dev.jsonl", toJsonl(messages)],
  ...["README.md", "docs/provenance.md"].map((path): [string, string] => [
    path,
    withCounts(read(path), blocks),
  ]),
]);

if (process.argv.includes("--check")) {
  const stale = [...wanted].filter(([path, text]) => read(path) !== text).map(([path]) => path);
  for (const path of stale) console.log(`dev-set: ${path} is stale`);
  if (stale.length === 0) console.log(`dev-set: ${messages.length} messages, unchanged`);
  else process.exitCode = 1;
} else {
  for (const [path, text] of wanted) writeFileSync(new URL(`../${path}`, import.meta.url), text);
  console.log(`dev-set: wrote ${messages.length} messages, and their counts into the pages`);
}
