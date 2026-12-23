/**
 * The files of a tool at its pinned revision. The archive is kept as one packed file in .cache/ and read in
 * memory, so that nothing on this computer can start the tool's own scripts or tests.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import lock from "../data/sources.lock.json" with { type: "json" };
import { filesInArchive } from "./archive.ts";

const CACHE = join(import.meta.dirname, "..", ".cache", "tools");

/** The files couldn't be fetched, which says nothing about them. */
export class NotDownloaded extends Error {}

/** The result of `work`. If a download failed, a warning that names what was left out, and null. */
export async function orWarn<T>(leftOut: string, work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof NotDownloaded)) throw error;
    // GitHub shows a line that starts like this on the run's own page.
    const start = process.env.GITHUB_ACTIONS === "true" ? "::warning::" : "warning: ";
    console.log(`${start}${leftOut} (${error.message})`);
    return null;
  }
}

export async function download(address: string): Promise<Buffer> {
  try {
    const response = await fetch(address, { signal: AbortSignal.timeout(300_000) });
    if (!response.ok) throw new Error(`status ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  } catch (error) {
    throw new NotDownloaded(`${address}: ${error instanceof Error ? error.message : error}`);
  }
}

/** Every file as text, by its path. Throws `NotDownloaded` if they can't be fetched. */
export async function toolSource(
  name: string,
  cache = CACHE,
): Promise<{ revision: string; files: Map<string, string> }> {
  const source = lock.sources.find((item) => item.kind === "tool" && item.name === name);
  if (source === undefined) throw new Error(`no tool is called "${name}"`);
  const { url, revision } = source;
  const cached = join(cache, `${name}-${revision.slice(0, 8)}.tar.gz`);
  if (!existsSync(cached)) {
    const address = `https://codeload.github.com${new URL(url).pathname}/tar.gz/${revision}`;
    const archive = await download(address);
    // Fails here if it is no archive, so that a broken one is never kept.
    filesInArchive(archive);
    mkdirSync(cache, { recursive: true });
    writeFileSync(`${cached}.part`, archive);
    renameSync(`${cached}.part`, cached);
  }
  const files = filesInArchive(readFileSync(cached));
  if (files.length === 0) throw new Error(`found no files for ${name}`);
  return { revision, files: new Map(files.map(({ path, data }) => [path, data.toString("utf8")])) };
}
