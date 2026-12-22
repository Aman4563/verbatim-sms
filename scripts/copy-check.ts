/**
 * Look for wording that our messages share with the public files of the tools we test. The files are
 * downloaded at the pinned revisions, read as text and never run. Output names files, not their text.
 *
 * Usage: node scripts/copy-check.ts
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import lock from "../data/sources.lock.json" with { type: "json" };
import { build, DEV_SEED } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";
import { copiedRuns } from "../src/messages/overlap.ts";

const CACHE = join(import.meta.dirname, "..", ".cache", "copy-check");
// Source code, tests, data and pages. Lock files hold only package names.
const TEXT = new Set(
  ".ts .tsx .js .jsx .mjs .cjs .kt .kts .java .swift .py .json .jsonl .csv .tsv .txt .md .mdx .html .xml .yml .yaml .sql .ipynb .xcstrings .strings .plist .properties .log .sh".split(
    " ",
  ),
);
const SKIPPED = /(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|\.git\/)/;
/** Larger files are word tables of language models, not wording. The output counts them. */
const LARGEST = 5 * 1024 * 1024;

async function download(url: string): Promise<Buffer> {
  const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

/** Put a tool's files in a new folder. It gets its final name only once it is complete. */
async function fetchTool({ url, revision }: { url: string; revision: string }, folder: string) {
  const part = `${folder}.part-${process.pid}`;
  mkdirSync(join(part, "files"), { recursive: true });
  const { hostname, pathname } = new URL(url);
  if (hostname === "github.com") {
    const archive = join(part, "archive.tar.gz");
    writeFileSync(
      archive,
      await download(`https://codeload.github.com${pathname}/tar.gz/${revision}`),
    );
    execFileSync("tar", ["-xzf", archive, "-C", join(part, "files"), "--strip-components", "1"]);
  } else {
    const listing = `https://huggingface.co/api/models${pathname}/tree/${revision}?recursive=true`;
    const files = JSON.parse(String(await download(listing))) as { path: string; size: number }[];
    for (const { path, size } of files) {
      if (!TEXT.has(extname(path)) || size > LARGEST || path.split("/").includes("..")) continue;
      const target = join(part, "files", path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, await download(`${url}/resolve/${revision}/${path}`));
    }
  }
  renameSync(part, folder);
}

function textFiles(folder: string): { files: { path: string; text: string }[]; tooLarge: number } {
  const paths = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .filter((path) => TEXT.has(extname(path)) && !SKIPPED.test(path))
    .sort();
  const small = paths.filter((path) => statSync(join(folder, path)).size <= LARGEST);
  return {
    files: small.map((path) => ({ path, text: readFileSync(join(folder, path), "utf8") })),
    tooLarge: paths.length - small.length,
  };
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

const messages = build(DEV_FAMILIES, DEV_SEED);
let hits = 0;
for (const tool of lock.sources.filter((source) => source.kind === "tool")) {
  const folder = join(CACHE, `${tool.url.split("/").at(-1)}-${tool.revision.slice(0, 8)}`);
  if (!existsSync(folder)) await fetchTool(tool, folder);
  const { files, tooLarge } = textFiles(join(folder, "files"));
  if (files.length === 0) throw new Error(`found no files for ${tool.name}`);
  // One hash over the names and contents of everything that was compared.
  const hash = sha256(files.map(({ path, text }) => `${path}\0${sha256(text)}\n`).join(""));
  console.log(`${tool.name}: ${files.length} files, ${tooLarge} too large, sha256 ${hash}`);
  for (const run of copiedRuns(
    messages,
    files.map(({ text }) => text),
  )) {
    hits += 1;
    console.log(`  ${run.a} shares ${run.length} words with ${files[Number(run.b)]?.path}`);
  }
}
console.log(`copy-check: ${messages.length} messages, ${hits} shared runs of 8 words or more`);
if (hits > 0) process.exitCode = 1;
