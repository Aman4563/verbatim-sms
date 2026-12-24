/**
 * Download the small models at their pinned revisions into .cache/models: 615 MB. A file that is there already is only
 * checked. Our own copy is made with tools/shrink_tagger.py, and is checked here if it is there.
 *
 * Usage: node scripts/models.ts [MODEL]...
 */
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statfsSync } from "node:fs";
import { dirname, join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { LOCKED, type LockedModel, MODELS, modelFile } from "../src/tools/models.ts";

const LEAST_FREE = 12e9;

interface Options {
  folder?: string;
  get?: (address: string) => Promise<Response>;
  say?: (line: string) => void;
}

/** Every file of a model. One with another hash than the pinned one is never kept. */
export async function fetchModel(
  model: LockedModel,
  { folder = MODELS, get = (address) => fetch(address), say = console.log }: Options = {},
): Promise<void> {
  const { id, repository, revision, files } = model;
  for (const { path, bytes, sha256 } of files) {
    const place = join(folder, id, path);
    if (!existsSync(place) && repository !== undefined) {
      mkdirSync(dirname(place), { recursive: true });
      const { bavail, bsize } = statfsSync(dirname(place));
      if (bavail * bsize - bytes < LEAST_FREE) {
        throw new Error("less than 12 GB of disk space would be free");
      }
      const response = await get(
        `https://huggingface.co/${repository}/resolve/${revision}/${path}`,
      );
      if (!response.ok || response.body === null) {
        throw new Error(`${id}: ${path} can't be downloaded: status ${response.status}`);
      }
      const hash = createHash("sha256");
      const watched = new Transform({
        transform(part, _, done) {
          hash.update(part);
          done(null, part);
        },
      });
      try {
        await pipeline(response.body, watched, createWriteStream(`${place}.part`));
        if (hash.digest("hex") !== sha256) {
          throw new Error(`${id}: ${path} doesn't have the pinned SHA-256`);
        }
        renameSync(`${place}.part`, place);
      } finally {
        rmSync(`${place}.part`, { force: true });
      }
    } else {
      await modelFile(model, path, folder);
    }
    say(`${id}: ${path}, ${bytes} bytes`);
  }
}

if (import.meta.main) {
  const asked = process.argv.slice(2);
  const unknown = asked.filter((id) => !LOCKED.some((model) => model.id === id));
  if (unknown.length > 0) throw new Error(`no model is called ${unknown.join(" or ")}`);
  for (const model of LOCKED) {
    if (asked.length === 0 ? model.repository !== undefined : asked.includes(model.id)) {
      await fetchModel(model);
    }
  }
}
