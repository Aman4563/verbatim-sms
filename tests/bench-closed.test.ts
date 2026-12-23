/** What the program refuses to read. The closed test here is a made-up one in a repository of its own. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { bench } from "../scripts/bench.ts";
import { ALIKE_SHA256, joinRoots, parseAlike } from "../src/bench/closed.ts";
import { loadDev } from "../src/bench/sets.ts";
import { clusterInterval, intervalRows } from "../src/core/bootstrap.ts";
import type { Message } from "../src/core/types.ts";
import { build, type Family, toJsonl } from "../src/messages/build.ts";
import { HASH_FILE, OPENING_FILE, sealHash } from "../src/messages/seal.ts";
import { type FakeEntry, fakeEntry, NOTHING, other, payment } from "./fixtures/bench.ts";
import { CLOSED as FAMILIES } from "./fixtures/closed-set.ts";

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const [pancake, kite, owl] = FAMILIES as [Family, Family, Family];
// Two more wordings, so that some are alike.
const families: Family[] = [
  ...FAMILIES,
  {
    ...pancake,
    id: "fixture-waffle",
    root: "fixture-waffle",
    template: `Later ${pancake.template}`,
  },
  { ...kite, id: "fixture-balloon", root: "fixture-balloon", template: `Later ${kite.template}` },
];
const messages = build(families, 1);
const alike = JSON.stringify({
  likePublic: [{ family: owl.id, publicRoot: "otp-shop" }],
  inside: [[pancake.id, "fixture-waffle"]],
});

let root: string;
let entry: FakeEntry;
let lines: string[];
const git = (...args: string[]) =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.com",
      "-c",
      "core.hooksPath=/dev/null",
      ...args,
    ],
    { cwd: root, encoding: "utf8" },
  );
const write = (path: string, text: string) => writeFileSync(join(root, path), text);
const run = (...args: string[]) =>
  bench(args, {
    root,
    entries: [entry],
    alikeSha256: sha256(alike),
    say: (line) => lines.push(line),
  });
const opening = (over: object = {}) => ({
  sealed: sealHash(join(root, ".sealed")),
  corrected: sha256(toJsonl(messages)),
  tools: { quiet: "1.0" },
  metric: "all four fields right",
  interval: { method: "bootstrap", resamples: 10_000 },
  bestTool: "quiet",
  ...over,
});
const commitOpening = (over: object = {}) => {
  write(OPENING_FILE, JSON.stringify(opening(over)));
  git("add", "data");
  git("commit", "--quiet", "--message", "opening");
};

beforeEach(() => {
  const cache = join(import.meta.dirname, "..", ".cache");
  mkdirSync(cache, { recursive: true });
  root = mkdtempSync(join(cache, "closed-test-"));
  for (const name of [".sealed", "data"]) mkdirSync(join(root, name));
  for (const name of ["dev.jsonl", "dev.sha256"]) {
    copyFileSync(join(import.meta.dirname, "..", "data", name), join(root, "data", name));
  }
  write(".sealed/families.ts", "export const SEED = 1;\n");
  write(".sealed/messages.jsonl", toJsonl(messages));
  write(".sealed/alike.json", alike);
  write(HASH_FILE, `${sealHash(join(root, ".sealed"))}\n`);
  git("init", "--quiet");
  git("add", "data");
  git("commit", "--quiet", "--message", "data");
  entry = fakeEntry("quiet", () => NOTHING);
  lines = [];
});
afterEach(() => {
  chmodSync(join(root, ".sealed"), 0o755);
  rmSync(root, { recursive: true });
});

describe("the closed test", () => {
  test("is refused by name, even with a valid opening, and without a look into its folder", async () => {
    commitOpening();
    chmodSync(join(root, ".sealed"), 0o000);
    await expect(run("--set", "sealed")).rejects.toThrow("the closed test is refused");
    await expect(run("--set", "dev", "--set", "sealed")).rejects.toThrow("is refused");
    await expect(run("--set", ".sealed")).rejects.toThrow("unknown set");
    expect(entry.opened).toBe(0);
    expect(existsSync(join(root, "results"))).toBe(false);
  });

  test("isn't part of a run without the command, even with a valid opening", async () => {
    commitOpening();
    chmodSync(join(root, ".sealed"), 0o000);
    await run("--set", "dev", "--limit", "3");
    expect(lines).toEqual(["dev, quiet: 3 of 360 messages read, 3 of them now"]);
    const manifest = readFileSync(join(root, "results", "manifest.json"), "utf8");
    expect(manifest).not.toContain("sealed");
  });

  test("the command alone isn't enough without a committed opening", async () => {
    await expect(run("--open-closed-test")).rejects.toThrow("data/opening.json is not committed");
    write(OPENING_FILE, JSON.stringify(opening()));
    await expect(run("--open-closed-test")).rejects.toThrow("is not committed");
    expect(entry.opened).toBe(0);
  });

  test("the command takes no sets, tools or fresh start", async () => {
    commitOpening();
    for (const more of [["--set", "dev"], ["--tool", "quiet"], ["--fresh"]]) {
      await expect(run("--open-closed-test", ...more)).rejects.toThrow("its opening decides");
    }
  });

  test("with the command and an opening it is read, and nothing else is", async () => {
    commitOpening();
    await run("--open-closed-test");
    expect(lines).toEqual(["sealed, quiet: 25 of 25 messages read, 25 of them now"]);
    const all = ["manifest.json", "messages/sealed.jsonl", "outcomes/sealed/quiet.jsonl"]
      .map((path) => readFileSync(join(root, "results", path), "utf8"))
      .join("");
    for (const word of ["giraffe", "kites", "Whisper"]) expect(all).not.toContain(word);
    const index = readFileSync(join(root, "results", "messages", "sealed.jsonl"), "utf8")
      .trimEnd()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(index.filter(({ likePublic }) => likePublic)).toHaveLength(5);
    // Five wordings, two of which count as one.
    expect(new Set(index.map(({ root: name }) => name)).size).toBe(4);
  });

  test("a tool in another version than the opening names stops it", async () => {
    commitOpening({ tools: { quiet: "2.0" } });
    await expect(run("--open-closed-test")).rejects.toThrow("quiet 2.0, which isn't here");
  });

  test("labels with another hash, or a changed text, stop it", async () => {
    commitOpening({ corrected: "c".repeat(64) });
    await expect(run("--open-closed-test")).rejects.toThrow("labels don't have the hash");
    const text = toJsonl(messages).replace("giraffe", "zebra");
    write(".sealed/corrected.jsonl", text);
    commitOpening({ corrected: sha256(text) });
    await expect(run("--open-closed-test")).rejects.toThrow("more than labels");
  });

  test("a corrected label is the one that counts", async () => {
    const fixed = messages.map((message, i) =>
      i === 0 ? { ...message, gold: { ...message.gold, direction: "none" as const } } : message,
    );
    write(".sealed/corrected.jsonl", toJsonl(fixed));
    // Without its hash in the opening, the file is refused.
    commitOpening();
    await expect(run("--open-closed-test")).rejects.toThrow("labels don't have the hash");
    commitOpening({ corrected: sha256(toJsonl(fixed)) });
    await run("--open-closed-test");
    const index = readFileSync(join(root, "results", "messages", "sealed.jsonl"), "utf8");
    expect(JSON.parse(index.split("\n")[0] ?? "")).toMatchObject({ payment: false });
  });

  test("a missing or changed list of alike wordings stops it", async () => {
    commitOpening();
    write(".sealed/alike.json", `${alike} `);
    await expect(run("--open-closed-test")).rejects.toThrow("alike wordings has another hash");
    rmSync(join(root, ".sealed", "alike.json"));
    await expect(run("--open-closed-test")).rejects.toThrow("no list of alike wordings");
  });

  test("the hash of the list is the published one", () => {
    const page = readFileSync(new URL("../docs/SEALED_TEST.md", import.meta.url), "utf8");
    expect(page).toContain(ALIKE_SHA256);
  });
});

describe("wordings that say the same share a root", () => {
  const roots = (list: Message[], ...parts: Parameters<typeof joinRoots>[1][]) =>
    joinRoots(list, parts[0] ?? { likePublic: [], inside: [] }).map((message) => message.root);
  const [a, b, c, d] = ["a", "b", "c", "d"].map((id) => payment(id)) as [
    Message,
    Message,
    Message,
    Message,
  ];
  const like = (id: string, publicRoot: string) => ({ family: `${id}-family`, publicRoot });

  test("a pair inside, two that resemble one public wording, and chains of both", () => {
    expect(roots([a, b, c, d])).toEqual(["a-root", "b-root", "c-root", "d-root"]);
    const inside: [string, string][] = [["a-family", "b-family"]];
    expect(roots([a, b, c, d], { likePublic: [], inside })).toEqual([
      "a-root",
      "a-root",
      "c-root",
      "d-root",
    ]);
    const likePublic = [like("b", "upi"), like("c", "upi"), like("d", "atm")];
    expect(roots([a, b, c, d], { likePublic, inside: [] })).toEqual([
      "a-root",
      "b-root",
      "b-root",
      "d-root",
    ]);
    expect(roots([a, b, c, d], { likePublic, inside })).toEqual([
      "a-root",
      "a-root",
      "a-root",
      "d-root",
    ]);
  });

  test("a payment and another message never share one, so an interval can be made", () => {
    const list = [a, other("e"), b];
    const inside: [string, string][] = [["a-family", "e-family"]];
    const joined = joinRoots(list, { likePublic: [], inside });
    expect(joined.map((message) => message.root)).toEqual(["a-root", "a-root-other", "b-root"]);
    const rows = intervalRows(
      joined.map((message) => ({ message, value: 1 })),
      "root",
    );
    expect(clusterInterval(rows).mean).toBe(1);
  });

  test("a list with an unknown wording, a wording twice or another form is refused", () => {
    expect(() => roots([a], { likePublic: [like("z", "upi")], inside: [] })).toThrow("unknown");
    expect(() => roots([a], { likePublic: [], inside: [["a-family", "z"]] })).toThrow("unknown");
    const twice = { likePublic: [like("a", "upi"), like("a", "atm")], inside: [] };
    expect(() => parseAlike(JSON.stringify(twice))).toThrow("twice");
    for (const bad of ["null", "[]", "{}", '{"likePublic":["a"],"inside":[]}']) {
      expect(() => parseAlike(bad)).toThrow("another form");
    }
  });
});

describe("the public messages", () => {
  test("a changed file stops the run before any tool starts", async () => {
    const path = join("data", "dev.jsonl");
    const text = readFileSync(join(root, path), "utf8");
    write(path, text.replace("Dispute?", "Question?"));
    await expect(run("--set", "dev")).rejects.toThrow("don't have the hash");
    expect(entry.opened).toBe(0);
    // Also with a new hash, because the code still builds the old ones.
    write("data/dev.sha256", sha256(readFileSync(join(root, path), "utf8")));
    await expect(run("--set", "dev")).rejects.toThrow("the code builds other messages");
    write(path, text);
    write("data/dev.sha256", `${sha256(text)}\n`);
    expect(loadDev({ root }).messages).toHaveLength(360);
  });
});

describe("the command", () => {
  test("goes on where it stopped, and starts again if asked", async () => {
    await run("--set", "dev", "--limit", "3");
    await run("--set", "dev", "--limit", "3");
    expect(lines.at(-1)).toBe("dev, quiet: 6 of 360 messages read, 3 of them now");
    await run("--set", "dev", "--limit", "2", "--fresh");
    expect(lines.at(-1)).toBe("dev, quiet: 2 of 360 messages read, 2 of them now");
  });
  test("refuses unknown names and limits", async () => {
    await expect(run("--tool", "nobody")).rejects.toThrow('unknown tool "nobody"');
    await expect(run("--set", "nothing")).rejects.toThrow('unknown set "nothing"');
    for (const limit of ["0", "x", "1.5"]) {
      await expect(run("--limit", limit)).rejects.toThrow("--limit must be");
    }
  });
  test("the one more try is refused on a busy computer", async () => {
    const late = (load: number) =>
      bench(["--set", "dev", "--late"], { root, entries: [entry], load, say: () => {} });
    await expect(late(10_000)).rejects.toThrow("the computer is busy");
    await late(0);
  });
});
