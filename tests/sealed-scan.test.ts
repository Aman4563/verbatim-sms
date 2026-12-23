/** Every way we know that something of the sealed test could slip into git. */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { plantedIn } from "../src/check/plant.ts";
import { labelHash, screens } from "../src/check/queue.ts";
import { loadSplit } from "../src/check/splits.ts";
import type { ToCheck } from "../src/check/types.ts";
import type { Family } from "../src/messages/build.ts";
import { build } from "../src/messages/build.ts";

vi.setConfig({ testTimeout: 30_000 });
const ROOT = join(import.meta.dirname, "..");
const HOOK = readFileSync(join(ROOT, ".githooks", "pre-commit"), "utf8");
let root: string;
let messages: ToCheck[];
let families: Family[];
let first: ToCheck;

const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
/** What the scan prints; empty if it finds nothing. */
function scan(args: string[] = [], cwd = root): string {
  const run = spawnSync("node", [join(ROOT, "scripts/sealed-scan.ts"), ...args], {
    cwd,
    encoding: "utf8",
  });
  expect(run.stderr).toMatch(/^sealed-scan: /);
  expect(run.status).toBe(run.stdout === "" ? 0 : 1);
  return run.stdout;
}

beforeAll(() => {
  mkdirSync(join(ROOT, ".cache"), { recursive: true });
  root = mkdtempSync(join(ROOT, ".cache", "scan-test-"));
  git("init", "--quiet");
  writeFileSync(join(root, ".gitignore"), ".sealed/\n");
  mkdirSync(join(root, ".sealed"));
  // Wording that is nowhere in the public set, in both scripts.
  writeFileSync(
    join(root, ".sealed", "families.ts"),
    `import { DEV_FAMILIES } from ${JSON.stringify(join(ROOT, "src/messages/families/dev/index.ts"))};
const like = (id) => DEV_FAMILIES.find((family) => family.id === id);
const EXTRA = {
  en: "\\nWe wrote this quiet little reminder so that nobody forgets their evening tea & biscuits.",
  hi: "\\nयह छोटा सा संदेश केवल इस जाँच के लिए आज सुबह हमने खुद लिखा है।",
};
export const FAMILIES = [["en-upi-received", "en-tea"], ["en-atm", "en-biscuit"], ["hi-upi-received", "hi-chai"]].map(
  ([from, id]) => {
    const family = like(from);
    return { ...family, id, root: id, split: "sealed", template: family.template + EXTRA[family.lang] };
  },
);
export const SEED = 7;
`,
  );
  const { source } = loadSplit("sealed", { root });
  families = source.families;
  messages = build(families, source.seed);
  first = messages[0] as ToCheck;
});
afterAll(() => rmSync(root, { recursive: true }));
beforeEach(() => {
  rmSync(join(root, ".git", "index"), { force: true });
  git("clean", "--quiet", "--force", "-d", "--exclude=.gitignore");
});

const escaped = (text: string) =>
  [...text]
    .map((c) => (c > "~" ? `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}` : c))
    .join("");
const hindi = () => messages.find(({ lang }) => lang === "hi") as ToCheck;
const words = (text: string) => text.split(/\s+/);

test("a clean repository passes", () => {
  writeFileSync(join(root, "notes.md"), "Nothing here is secret.\n");
  expect(scan()).toBe("");
});

test("wording that the public set has too is no leak", () => {
  const { source } = loadSplit("dev");
  const open = build(source.families, source.seed).filter(({ family }) => family === "en-atm");
  writeFileSync(join(root, "notes.md"), open.map(({ text }) => text).join("\n"));
  expect(scan()).toBe("");
});

describe("a leak is found in a file", () => {
  test.each<[string, () => string]>([
    ["a whole text", () => first.text],
    ["a text in JSON", () => JSON.stringify({ text: first.text })],
    ["a text in JSON in JSON", () => JSON.stringify(JSON.stringify({ text: first.text }))],
    ["a Hindi text", () => hindi().text],
    ["\\u escapes", () => escaped(hindi().text)],
    [
      "\\u escapes with an a to f right after",
      () => "so that nobody forgets their evening tea biscuits".replaceAll(" ", "\\u0020"),
    ],
    ["\\u{} escapes", () => escaped(hindi().text).replace(/\\u(\w{4})/g, "\\u{$1}")],
    ["HTML numbers", () => [...hindi().text].map((c) => `&#${c.codePointAt(0)};`).join("")],
    ["HTML names", () => `<p>${first.text.replace("&", "&amp;").replaceAll(" ", "&nbsp;")}</p>`],
    ["an address", () => `https://example.com/?q=${encodeURIComponent(hindi().text)}`],
    ["a wrapped text", () => first.text.replace(/(\S+\s+\S+\s+\S+)\s+/g, "$1\n")],
    [
      "a wrapped quote",
      () =>
        `> ${words(first.text)
          .map((w, i) => (i % 5 === 4 ? `${w}\n> ` : `${w} `))
          .join("")}`,
    ],
    [
      "a wrapped comment",
      () =>
        `// ${words(first.text)
          .map((w, i) => (i % 5 === 4 ? `${w}\n// ` : `${w} `))
          .join("")}`,
    ],
    [
      "strings joined in code",
      () =>
        words(first.text)
          .map((w, i) => (i % 5 === 4 ? `${w} " +\n  "` : `${w} `))
          .join(""),
    ],
    [
      "bold words",
      () =>
        words(first.text)
          .map((w, i) => (i % 5 === 4 ? `<b>${w}</b>` : w))
          .join(" "),
    ],
    ["invisible characters", () => [...first.text].join("\u200b")],
    ["capitals", () => first.text.toUpperCase()],
    ["8 words of it", () => "so THAT nobody forgets their evening tea biscuits"],
    ["other numbers in it", () => first.text.replace(/\d/g, "4")],
    ["the wording before it is filled in", () => families[1]?.template ?? ""],
    ["a message's ID", () => `see ${first.id}.`],
    ["a family's ID", () => `{ "family": "en-biscuit" }`],
    ["a planted ID", () => "en-tea-planted-2"],
    ["a label's hash", () => labelHash(first)],
    ["the start of a label's hash", () => labelHash(first).slice(0, 12)],
  ])("%s", (_, leak) => {
    writeFileSync(join(root, "leak.txt"), `Before.\n${leak()}\nAfter.\n`);
    const found = scan();
    expect(found).toContain("leak.txt");
    // The report itself ends up in a public log.
    expect(found).not.toMatch(/reminder|biscuit|संदेश|en-tea/);
  });

  test("planted texts and their hashes, of the first round and of the repeat", () => {
    const { source } = loadSplit("sealed", { root });
    const real = new Set(messages.map(({ text }) => text));
    const all = new Set(screens(source).map(({ text }) => text));
    let tried = 0;
    for (const family of families) {
      for (const [round, taken] of [real, all].entries()) {
        const planted = plantedIn(family, source.seed, round, taken);
        if (planted === null) continue;
        tried += 1;
        // The hash shows that this very message is known, and not only its family's wording.
        for (const leak of [planted.text, labelHash(planted)]) {
          writeFileSync(join(root, "leak.txt"), leak);
          expect(scan(), `${family.id} ${round}`).toContain("leak.txt");
        }
      }
    }
    expect(tried).toBe(4);
  });

  test("7 words are too few to tell", () => {
    writeFileSync(join(root, "notes.md"), "that nobody forgets their evening tea biscuits");
    expect(scan()).toBe("");
  });

  test("UTF-16, and a file's name", () => {
    writeFileSync(join(root, "a.txt"), Buffer.from(`\ufeff${first.text}`, "utf16le"));
    writeFileSync(join(root, "en-tea-3.txt"), "nothing");
    expect(scan().trim().split("\n")).toHaveLength(2);
  });

  test("a file of the folder itself", () => {
    git("add", "--force", ".sealed");
    expect(scan()).toContain(".sealed/families.ts");
    expect(scan(["--staged"])).toContain(".sealed/families.ts");
  });
});

describe("the commit hook", () => {
  test("reads what is staged, not what the folder holds by now", () => {
    writeFileSync(join(root, "leak.txt"), first.text);
    git("add", "leak.txt");
    writeFileSync(join(root, "leak.txt"), "clean again");
    expect(scan(["--staged"])).toContain("leak.txt");
    rmSync(join(root, "leak.txt"));
    expect(scan(["--staged"])).toContain("leak.txt");
    expect(HOOK).toContain("sealed-scan.ts --staged");
  });

  test("lets a clean commit pass while the folder holds something else", () => {
    writeFileSync(join(root, "notes.md"), "clean");
    git("add", "notes.md");
    writeFileSync(join(root, "leak.txt"), first.text);
    expect(scan(["--staged"])).toBe("");
  });

  test("finds the sealed test from another worktree", () => {
    git("add", ".gitignore");
    git(
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.com",
      "-c",
      "core.hooksPath=/dev/null",
      "commit",
      "--quiet",
      "-m",
      "start",
    );
    const other = `${root}-worktree`;
    git("worktree", "add", "--quiet", "--detach", other);
    try {
      writeFileSync(join(other, "leak.txt"), first.text);
      execFileSync("git", ["add", "leak.txt"], { cwd: other });
      expect(scan([], other)).toContain("leak.txt");
      expect(scan(["--staged"], other)).toContain("leak.txt");
    } finally {
      git("worktree", "remove", "--force", other);
    }
  });
});
