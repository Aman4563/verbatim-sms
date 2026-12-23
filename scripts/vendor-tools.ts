/**
 * Pack each JavaScript tool into one file, `src/tools/vendor/NAME.js`, from its files at the pinned
 * revision. Nothing in them is edited: packing joins the files, removes the types, the comments and what isn't
 * used, and puts the licence at the top.
 *
 * The SHA-256 of each packed file goes into data/sources.lock.json, and a test compares it with the file.
 *
 * Usage: node scripts/vendor-tools.ts [--check]
 *   --check  compare the packed files with their SHA-256 and with a new build instead of writing them. If a
 *            tool can't be downloaded, only the SHA-256 is compared, with a warning.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path/posix";
import { rolldown } from "rolldown";
import { parse } from "yaml";
import { orWarn, toolSource } from "./tool-source.ts";

const ENTRY = "our-entry.ts";

/** What we take from each tool. The paths are the tool's own. */
const ENTRIES: Record<string, string> = {
  "transaction-sms-parser": `export { getTransactionInfo } from "./src/index.ts";`,
  "omoi-sms-parser": `export { canBook, classifySender, classifySms } from "./src/index.ts";`,
  "indian-bank-sms-parser": `export { createParser } from "./src/index.ts";`,
  // Its main file reads the templates from disk. Its own page passes them in as data, and so do we.
  smsledger: `import { compileMerchants } from "./src/merchant.ts";
import { BaseParser, compileTemplate } from "./src/parser.ts";
import merchants from "./templates/merchants.yaml";
TEMPLATES
export const parser = new BaseParser(templates.map(compileTemplate), compileMerchants(merchants));`,
};

/** Import every template in the order in which the tool loads them. */
function withTemplates(entry: string, paths: string[]): string {
  const templates = paths
    .filter((path) => /^templates\/[^/]+\.yaml$/.test(path) && !path.endsWith("/merchants.yaml"))
    .sort();
  const imports = templates.map((path, i) => `import t${i} from "./${path}";`).join("\n");
  const list = `const templates = [${templates.map((_, i) => `t${i}`).join(", ")}];`;
  return entry.replace("TEMPLATES", () => `${imports}\n${list}`);
}

async function pack(name: string, entry: string): Promise<string> {
  const { revision, files } = await toolSource(name);
  const licence = files.get("LICENSE");
  if (licence === undefined) throw new Error(`${name} has no licence text`);
  const all = new Map(files).set(ENTRY, withTemplates(entry, [...files.keys()]));
  const bundle = await rolldown({
    input: ENTRY,
    platform: "browser",
    // The files are in memory only. Anything else that is asked for stops the build.
    plugins: [
      {
        name: "files-in-memory",
        resolveId(asked, from) {
          if (from === undefined) return asked;
          const path = normalize(join(dirname(from), asked));
          const found = [path, `${path}.ts`, path.replace(/\.js$/, ".ts")].find((p) => all.has(p));
          if (!asked.startsWith(".") || found === undefined)
            throw new Error(`${name}: ${from} asks for "${asked}", which isn't one of its files`);
          return found;
        },
        load(path) {
          const text = all.get(path);
          if (text === undefined) return null;
          if (!path.endsWith(".yaml")) return text;
          return { code: JSON.stringify(parse(text)), moduleType: "json" };
        },
      },
    ],
  });
  const { output } = await bundle.generate({ format: "es", comments: false, minify: false });
  await bundle.close();
  const [{ code }] = output;
  if (output.length > 1) throw new Error(`${name} gave more than one file`);
  const top = [
    `${name} at revision ${revision}`,
    "Packed by scripts/vendor-tools.ts. Do not edit.",
    "",
    licence.trim(),
  ].join("\n");
  return `/*!\n${top}\n*/\n${code.trim()}\n`;
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** Whether a packed file is the recorded one, and what a new build gives. */
export async function comparePacked(
  name: string,
  file: string,
  recorded: string | undefined,
  build: () => Promise<string>,
): Promise<"same" | "differs" | "not compared"> {
  if (sha256(file) !== recorded) return "differs";
  const left = `${name}: the packed file has the right SHA-256, but wasn't compared with a new build`;
  const packed = await orWarn(left, build);
  if (packed === null) return "not compared";
  return packed === file ? "same" : "differs";
}

if (import.meta.main) {
  const check = process.argv.includes("--check");
  const lockPath = new URL("../data/sources.lock.json", import.meta.url);
  const lock = JSON.parse(readFileSync(lockPath, "utf8")) as {
    sources: { name: string; packedSha256?: string }[];
  };
  for (const [name, entry] of Object.entries(ENTRIES)) {
    const path = new URL(`../src/tools/vendor/${name}.js`, import.meta.url);
    const source = lock.sources.find((item) => item.name === name);
    if (check) {
      const file = readFileSync(path, "utf8");
      const result = await comparePacked(name, file, source?.packedSha256, () => pack(name, entry));
      console.log(`${name}: ${result}, sha256 ${sha256(file)}`);
      if (result === "differs") process.exitCode = 1;
    } else {
      const packed = await pack(name, entry);
      writeFileSync(path, packed);
      if (source !== undefined) source.packedSha256 = sha256(packed);
      console.log(`${name}: ${Buffer.byteLength(packed)} bytes, sha256 ${sha256(packed)}`);
    }
  }
  if (!check) writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
}
