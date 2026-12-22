import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { filesInArchive } from "../scripts/archive.ts";

let folder = "";
afterEach(() => rmSync(folder, { recursive: true, force: true }));

test("an archive is read in memory, with long and Hindi names, and without its top folder", () => {
  const cache = join(import.meta.dirname, "..", ".cache");
  mkdirSync(cache, { recursive: true });
  folder = mkdtempSync(join(cache, "archive-test-"));
  const files: Record<string, string> = {
    "a.txt": "one\n",
    "empty.txt": "",
    [`${"long-folder-name/".repeat(9)}${"x".repeat(80)}.txt`]: "deep",
    "हिंदी.txt": "नमस्ते",
    "block.txt": "y".repeat(512),
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, "top", path)), { recursive: true });
    writeFileSync(join(folder, "top", path), text);
  }
  // GNU tar and the one on a Mac both know these two.
  for (const format of ["pax", process.platform === "darwin" ? "gnutar" : "gnu"]) {
    const archive = join(folder, `${format}.tar.gz`);
    execFileSync("tar", ["-czf", archive, `--format=${format}`, "-C", folder, "top"], {
      // Otherwise a Mac adds a file of its own for each of ours.
      env: { ...process.env, COPYFILE_DISABLE: "1" },
    });
    const read = filesInArchive(readFileSync(archive));
    expect(
      Object.fromEntries(read.map(({ path, data }) => [path.normalize("NFC"), String(data)])),
    ).toEqual(files);
  }
});
