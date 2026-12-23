/**
 * Seal the closed test: check its families, write its messages down once, and publish the hash and counts.
 * Nothing here prints a text, and no message goes into git.
 *
 * Usage: node scripts/seal.ts [--again]
 *        node scripts/seal.ts --check [folder]
 *   --again  replace a hash that was published before
 *   --check  only compare a folder, such as a copy kept elsewhere, with the published hash
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { leakFinder } from "../src/check/leaks.ts";
import { screens } from "../src/check/queue.ts";
import { loadSplit } from "../src/check/splits.ts";
import { build, toJsonl } from "../src/messages/build.ts";
import { HASH_FILE, sealHash, sharedWith } from "../src/messages/seal.ts";
import { publicFiles } from "./files.ts";
import { alike, brokenRules, layout } from "./seal-rules.ts";

/** With fewer, a gap of 6 points between two tools would often be missed. */
const FEWEST_ROOTS = 150;

const root = join(import.meta.dirname, "..");
const folder = join(root, ".sealed");
const hashFile = join(root, HASH_FILE);
const published = existsSync(hashFile) ? readFileSync(hashFile, "utf8").trim() : null;
const args = process.argv.slice(2);

function check(copy: string): void {
  const same = sealHash(copy) === published;
  console.log(`seal: the files ${same ? "have" : "DON'T have"} the published hash`);
  if (!same) process.exitCode = 1;
}

function seal(): void {
  const { source } = loadSplit("sealed", { root });
  const open = loadSplit("dev").source;
  const { families, seed } = source;
  const messages = build(families, seed);
  const shared = sharedWith(messages, build(open.families, open.seed));
  const counts = layout(families);
  const find = leakFinder(source, open);
  // Fails if the label check couldn't show this set.
  screens(source);

  const problems = [
    ...brokenRules(families, seed),
    ...alike(messages),
    ...shared.map(
      ({ family, reason, score }) => `${family}: in the public set (${reason}, ${score})`,
    ),
    ...publicFiles().flatMap(({ path, text }) =>
      find(path, text).map((what) => `${path}: holds ${what}`),
    ),
    ...(counts.rootsInEnglishAndHinglish < FEWEST_ROOTS ? ["too few roots"] : []),
    ...Object.entries(counts.languages).flatMap(([lang, { payments, others, onlyUnseenBanks }]) =>
      onlyUnseenBanks.payments * 2 * 5 === payments && onlyUnseenBanks.others * 2 * 5 === others
        ? []
        : [`${lang}: not half of the families use only unseen banks`],
    ),
  ];
  for (const problem of problems) console.log(problem);
  if (problems.length > 0) {
    console.log(`seal: ${problems.length} problems, nothing was sealed`);
    process.exitCode = 1;
    return;
  }

  const file = join(folder, "messages.jsonl");
  const text = toJsonl(messages);
  const isUnchanged = () =>
    existsSync(file) && readFileSync(file, "utf8") === text && sealHash(folder) === published;
  // Looked at before anything is written, so that the sealed file is never lost by accident.
  if (published !== null && !args.includes("--again") && !isUnchanged()) {
    console.log("seal: another hash is already published. Use --again to replace it");
    process.exitCode = 1;
    return;
  }
  writeFileSync(file, text);
  const hash = sealHash(folder);
  writeFileSync(hashFile, `${hash}\n`);
  const result = { ...counts, familiesThatShareWordingWithThePublicSet: shared.length };
  writeFileSync(join(root, "data", "sealed.json"), `${JSON.stringify(result, null, 2)}\n`);
  console.log(`seal: ${messages.length} messages in ${families.length} families, sha256 ${hash}`);
}

const at = args.indexOf("--check");
if (at === -1) seal();
else check(resolve(args[at + 1] ?? folder));
