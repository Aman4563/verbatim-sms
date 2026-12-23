/** Files of the outside sources: downloaded at the pinned revision, kept in .cache/, and only ever read. */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statfsSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { cachedFile, readPinned } from "../src/external/load.ts";
import { download } from "./tool-source.ts";

const ROOT = join(import.meta.dirname, "..");
const LEAST_FREE = 12e9;

/** Download a file unless it is there. A file with another hash than the pinned one is never kept. */
export async function fetchPinned(
  source: string,
  file: string,
  { cache, get = download }: { cache?: string; get?: (address: string) => Promise<Buffer> } = {},
): Promise<void> {
  const { path, address, sha256 } = cachedFile(source, file, cache);
  if (!existsSync(path)) {
    const { bavail, bsize } = statfsSync(ROOT);
    if (bavail * bsize < LEAST_FREE) throw new Error("less than 12 GB of disk space is free");
    const data = await get(address);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(`${path}.part`, data);
    try {
      readPinned(`${path}.part`, sha256);
    } catch (error) {
      rmSync(`${path}.part`);
      throw error;
    }
    renameSync(`${path}.part`, path);
  }
  readPinned(path, sha256);
}

/** Write counts to `data/`, or with `--check` only compare them. */
export function writeCounts(
  name: string,
  counts: unknown,
  { folder = join(ROOT, "data"), check = process.argv.includes("--check") } = {},
): void {
  const path = join(folder, name);
  // The formatter may lay the file out in another way, so its content is compared, not its text.
  const same =
    existsSync(path) &&
    JSON.stringify(JSON.parse(readFileSync(path, "utf8"))) === JSON.stringify(counts);
  if (check) {
    console.log(`data/${name} ${same ? "is up to date" : "differs from the downloaded files"}`);
    if (!same) process.exitCode = 1;
    return;
  }
  if (!same) writeFileSync(path, `${JSON.stringify(counts, null, 2)}\n`);
  console.log(`data/${name} ${same ? "was up to date" : "written"}`);
}
