/** Where the messages of a split come from, and where its answers go. */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { DEV_SEED, type Family } from "../messages/build.ts";
import { DEV_FAMILIES } from "../messages/families/dev/index.ts";
import type { Source } from "./queue.ts";

export type Split = "dev" | "sealed";

export interface Places {
  /** The repository. */
  root?: string;
  /** Where the answers of the public messages are, if not in `labels`. */
  folder?: string;
}

const REPOSITORY = join(import.meta.dirname, "..", "..");
const SEALED = ".sealed";

/** Fail unless git ignores the sealed test and holds nothing of it. */
function assertOutOfGit(root: string): void {
  const git = (...args: string[]) => spawnSync("git", args, { cwd: root, encoding: "utf8" });
  const ignored =
    git("check-ignore", "--quiet", "--no-index", join(SEALED, "any-file")).status === 0;
  const tracked = git("ls-files", "--", SEALED);
  if (!ignored || tracked.status !== 0 || tracked.stdout !== "") {
    throw new Error(`git could publish ${SEALED}, so the sealed test stays closed`);
  }
}

/** The sealed families: `.sealed/families.ts` exports FAMILIES and SEED. */
export function loadSplit(
  split: Split,
  { root = REPOSITORY, folder }: Places = {},
): { source: Source; file: string } {
  if (split === "dev") {
    return {
      source: { families: DEV_FAMILIES, seed: DEV_SEED },
      file: join(folder ?? join(root, "labels"), "dev.checks.jsonl"),
    };
  }
  const path = join(root, SEALED, "families.ts");
  if (!existsSync(path)) throw new Error("the sealed test is not on this computer");
  assertOutOfGit(root);
  const { FAMILIES, SEED } = createRequire(import.meta.url)(path) as {
    FAMILIES: Family[];
    SEED: number;
  };
  return {
    source: { families: FAMILIES, seed: SEED },
    file: join(root, SEALED, "sealed.checks.jsonl"),
  };
}
