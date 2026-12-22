/**
 * Write the public messages to data/dev.jsonl, or check that the file is what the code would write.
 *
 * Usage: node scripts/dev-set.ts [--check]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { build, DEV_SEED, toJsonl } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";

const FILE = new URL("../data/dev.jsonl", import.meta.url);
const messages = build(DEV_FAMILIES, DEV_SEED);
const text = toJsonl(messages);

if (process.argv.includes("--check")) {
  const same = readFileSync(FILE, "utf8") === text;
  console.log(
    same ? `dev-set: ${messages.length} messages, unchanged` : "dev-set: data/dev.jsonl is stale",
  );
  if (!same) process.exitCode = 1;
} else {
  writeFileSync(FILE, text);
  console.log(`dev-set: wrote ${messages.length} messages`);
}
