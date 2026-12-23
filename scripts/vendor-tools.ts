/**
 * Pack each JavaScript tool into one file, `src/tools/vendor/NAME.js`, from its files at the pinned
 * revision. Nothing in them is edited: packing joins the files, removes the types, the comments and what isn't
 * used, and puts the licence at the top.
 *
 * The SHA-256 of each packed file goes into data/sources.lock.json, and a test compares it with the file.
 *
 * Usage: node scripts/vendor-tools.ts [--check]
 *   --check  compare the packed files with a new build instead of writing them
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path/posix";
import { rolldown } from "rolldown";
import { parse } from "yaml";
import { toolSource } from "./tool-source.ts";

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

if (import.meta.main) {
  const check = process.argv.includes("--check");
  const lockPath = new URL("../data/sources.lock.json", import.meta.url);
  const lock = JSON.parse(readFileSync(lockPath, "utf8")) as {
    sources: { name: string; packedSha256?: string }[];
  };
  for (const [name, entry] of Object.entries(ENTRIES)) {
    const packed = await pack(name, entry);
    const path = new URL(`../src/tools/vendor/${name}.js`, import.meta.url);
    const hash = createHash("sha256").update(packed).digest("hex");
    const source = lock.sources.find((item) => item.name === name);
    if (!check) {
      writeFileSync(path, packed);
      if (source !== undefined) source.packedSha256 = hash;
    } else if (source?.packedSha256 !== hash || readFileSync(path, "utf8") !== packed) {
      console.log(`${name}: differs from a new build`);
      process.exitCode = 1;
    }
    console.log(`${name}: ${Buffer.byteLength(packed)} bytes, sha256 ${hash}`);
  }
  if (!check) writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
}
