/** Write a JSON file in the form that `npm run lint` asks for, because the formatter itself gives it. */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const BIOME = join(ROOT, "node_modules", ".bin", "biome");

/** Characters that nobody would see in the file, as JSON writes them out. */
const visible = (json: string) =>
  json.replace(/[\p{Cf}\p{Co}\ufffd]/gu, (char) =>
    char
      .split("")
      .map((half) => `\\u${half.charCodeAt(0).toString(16).padStart(4, "0")}`)
      .join(""),
  );

/** `path` may be absolute. A file that the check leaves out, such as those in results/, has one value on each line. */
export function writeJson(path: string, value: unknown): void {
  const text = execFileSync(BIOME, ["format", `--stdin-file-path=${relative(ROOT, path)}`], {
    cwd: ROOT,
    input: `${visible(JSON.stringify(value, null, 2))}\n`,
    encoding: "utf8",
    // It says on stderr that such a file is left out.
    stdio: ["pipe", "pipe", "ignore"],
    maxBuffer: 50e6,
  });
  writeFileSync(path, text);
}
