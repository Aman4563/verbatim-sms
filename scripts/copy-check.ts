/**
 * Look for wording that our messages share with the public files of the tools we test. The files are
 * downloaded at the pinned revisions and kept as text inside one data file per tool, so none of their code
 * can run. Output names files and our own families, not their text.
 *
 * Usage: node scripts/copy-check.ts [dev|sealed]
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import lock from "../data/sources.lock.json" with { type: "json" };
import { loadSplit } from "../src/check/splits.ts";
import { build } from "../src/messages/build.ts";
import { copiedRuns } from "../src/messages/overlap.ts";
import { filesInArchive } from "./archive.ts";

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

interface TextFile {
  path: string;
  text: string;
}

const isText = (path: string) => TEXT.has(extname(path)) && !SKIPPED.test(path);

async function fetchTool({ url, revision }: { url: string; revision: string }): Promise<{
  files: TextFile[];
  tooLarge: number;
}> {
  const { hostname, pathname } = new URL(url);
  const files: TextFile[] = [];
  let tooLarge = 0;
  if (hostname === "github.com") {
    const archive = await download(`https://codeload.github.com${pathname}/tar.gz/${revision}`);
    for (const { path, data } of filesInArchive(archive).filter(({ path }) => isText(path))) {
      if (data.length > LARGEST) tooLarge += 1;
      else files.push({ path, text: data.toString("utf8") });
    }
  } else {
    const listing = `https://huggingface.co/api/models${pathname}/tree/${revision}?recursive=true`;
    const listed = JSON.parse(String(await download(listing))) as { path: string; size: number }[];
    for (const { path, size } of listed.filter(({ path }) => isText(path))) {
      if (size > LARGEST) tooLarge += 1;
      else files.push({ path, text: String(await download(`${url}/resolve/${revision}/${path}`)) });
    }
  }
  return { files: files.sort((a, b) => (a.path < b.path ? -1 : 1)), tooLarge };
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

const [split = "dev"] = process.argv.slice(2);
if (split !== "dev" && split !== "sealed") throw new Error("Usage: copy-check [dev|sealed]");
const { families, seed } = loadSplit(split).source;
const messages = build(families, seed);
let hits = 0;
for (const tool of lock.sources.filter((source) => source.kind === "tool")) {
  const cached = join(CACHE, `${tool.url.split("/").at(-1)}-${tool.revision.slice(0, 8)}.json`);
  if (!existsSync(cached)) {
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(`${cached}.part`, JSON.stringify(await fetchTool(tool)));
    renameSync(`${cached}.part`, cached);
  }
  const { files, tooLarge } = JSON.parse(readFileSync(cached, "utf8")) as Awaited<
    ReturnType<typeof fetchTool>
  >;
  if (files.length === 0) throw new Error(`found no files for ${tool.name}`);
  // One hash over the names and contents of everything that was compared.
  const hash = sha256(files.map(({ path, text }) => `${path}\0${sha256(text)}\n`).join(""));
  console.log(`${tool.name}: ${files.length} files, ${tooLarge} too large, sha256 ${hash}`);
  for (const run of copiedRuns(
    messages,
    files.map(({ text }) => text),
  )) {
    hits += 1;
    console.log(`  ${run.a} shares ${run.length} real words with ${files[Number(run.b)]?.path}`);
  }
}
console.log(`copy-check: ${messages.length} messages, ${hits} shared runs of 8 real words or more`);
if (hits > 0) process.exitCode = 1;
