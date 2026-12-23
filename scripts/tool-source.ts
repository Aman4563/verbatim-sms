/**
 * The files of a tool at its pinned revision. The archive is kept as one packed file in .cache/ and read in
 * memory, so that nothing on this computer can start the tool's own scripts or tests.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import lock from "../data/sources.lock.json" with { type: "json" };
import { filesInArchive } from "./archive.ts";

const CACHE = join(import.meta.dirname, "..", ".cache", "tools");

/** Every file as text, by its path. */
export async function toolSource(
  name: string,
): Promise<{ revision: string; files: Map<string, string> }> {
  const source = lock.sources.find((item) => item.kind === "tool" && item.name === name);
  if (source === undefined) throw new Error(`no tool is called "${name}"`);
  const { url, revision } = source;
  const cached = join(CACHE, `${name}-${revision.slice(0, 8)}.tar.gz`);
  if (!existsSync(cached)) {
    const address = `https://codeload.github.com${new URL(url).pathname}/tar.gz/${revision}`;
    const response = await fetch(address, { signal: AbortSignal.timeout(300_000) });
    if (!response.ok) throw new Error(`${response.status} for ${address}`);
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(`${cached}.part`, Buffer.from(await response.arrayBuffer()));
    renameSync(`${cached}.part`, cached);
  }
  const files = filesInArchive(readFileSync(cached));
  if (files.length === 0) throw new Error(`found no files for ${name}`);
  return { revision, files: new Map(files.map(({ path, data }) => [path, data.toString("utf8")])) };
}
