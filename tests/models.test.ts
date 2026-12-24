/** How the small models are pinned, checked and started. The real ones aren't downloaded here, and none is run. */
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import lock from "../data/models.lock.json" with { type: "json" };
import sources from "../data/sources.lock.json" with { type: "json" };
import { fetchModel } from "../scripts/models.ts";
import type { ToolInput } from "../src/core/tool.ts";
import { FIELDS, type Reading } from "../src/core/types.ts";
import { guarded } from "../src/tools/guard.ts";
import type * as Models from "../src/tools/models.ts";
import { LOCKED, modelFile, openAltslate, repeated, tools } from "../src/tools/models.ts";
import { openTiny, tools as tinyTools, writeTiny } from "./fixtures/tiny-model.ts";

const ROOT = join(import.meta.dirname, "..");
mkdirSync(join(ROOT, ".cache"), { recursive: true });
const folder = mkdtempSync(join(ROOT, ".cache", "models-"));
afterAll(() => rmSync(folder, { recursive: true }));

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const input = (text: string) => ({ sender: null, text }) as ToolInput;

describe("the lock file", () => {
  test("it pins the two models at the revisions on the terms page", () => {
    const published = LOCKED.filter(({ repository }) => repository !== undefined);
    expect(published.map(({ id }) => id)).toEqual(["altslate", "indicfin"]);
    for (const { name, repository, revision, licence } of published) {
      const source = sources.sources.find((item) => item.name === name);
      expect(source?.kind).toBe("tool");
      expect(source?.url).toBe(`https://huggingface.co/${repository}`);
      expect(source?.revision).toBe(revision);
      expect(source?.licence).toBe(licence);
    }
  });
  test("every file has its size and hash", () => {
    for (const { files } of LOCKED) {
      for (const { path, bytes, sha256: hash } of files) {
        expect(path).toMatch(/^[\w./-]+$/);
        expect(bytes).toBeGreaterThan(0);
        expect(hash).toMatch(/^[0-9a-f]{64}$/);
      }
    }
  });
  test("the runtime is the same one in Node and in Python", () => {
    const { devDependencies } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect(devDependencies["onnxruntime-node"]).toBe(lock.runtime.version);
    const python = readFileSync(join(ROOT, "tools", "requirements.txt"), "utf8");
    expect(python).toContain(`onnxruntime==${lock.runtime.version} `);
  });
});

describe("the tools", () => {
  test("each has a pinned model, and its version names the revision", () => {
    expect(tools.map(({ id }) => id)).toEqual(["altslate", "altslate-shrunk", "indicfin"]);
    expect(LOCKED.map(({ id }) => id)).toEqual(tools.map(({ id }) => id));
    for (const { id, version, offered } of tools) {
      const model = LOCKED.find((item) => item.id === id);
      const { revision } = LOCKED.find((item) => item.id === (model?.madeFrom ?? id)) ?? {};
      expect(version).toContain(`(${revision?.slice(0, 8)})`);
      expect(offered).toEqual([...FIELDS]);
    }
  });
  test("only a model whose licence allows it may be put in a page", () => {
    const facts = tools.map(({ id, licence, hostable, phoneSized }) => [
      id,
      licence,
      hostable,
      phoneSized,
    ]);
    expect(facts).toEqual([
      // Its licence would allow it, but 563 MB is too much for a page.
      ["altslate", "Apache-2.0", false, false],
      ["altslate-shrunk", "Apache-2.0", true, true],
      ["indicfin", "none stated", false, true],
    ]);
  });
  test("the size that a phone can load is measured, not claimed", () => {
    for (const { id, phoneSized } of tools) {
      const files = LOCKED.find((item) => item.id === id)?.files ?? [];
      // Before the shrunk copy is made there is nothing to measure.
      if (files.length === 0) continue;
      const model = files.find(({ path }) => path.endsWith(".onnx"));
      expect((model?.bytes ?? 0) <= 60e6).toBe(phoneSized);
    }
  });
});

describe("a pinned file", () => {
  const pinned = { path: "part/a.json", bytes: 5, sha256: sha256("right") };
  const model = { id: "made-up", name: "made up", licence: "none", files: [pinned] };
  const place = join(folder, "made-up", "part", "a.json");
  const put = (text: string) => {
    mkdirSync(dirname(place), { recursive: true });
    writeFileSync(place, text);
  };
  test("one that is missing stops the run and names the command", async () => {
    await expect(modelFile(model, "part/a.json", folder)).rejects.toMatchObject({
      name: "SetupError",
      message: expect.stringContaining("npm run models"),
    });
    await expect(modelFile(model, "part/b.json", folder)).rejects.toThrow("isn't pinned");
  });
  test("one with other bytes stops the run", async () => {
    for (const text of ["wrong", "longer"]) {
      put(text);
      await expect(modelFile(model, "part/a.json", folder)).rejects.toMatchObject({
        name: "SetupError",
        message: expect.stringContaining("SHA-256"),
      });
    }
    put("right");
    expect(await modelFile(model, "part/a.json", folder)).toBe(place);
  });

  const published = { ...model, repository: "someone/thing", revision: "a".repeat(40) };
  const answer = (text: string) => vi.fn(async () => new Response(text));
  test("it is downloaded once, from the pinned revision", async () => {
    rmSync(place, { force: true });
    const get = answer("right");
    await fetchModel(published, { folder, get, say: () => {} });
    await fetchModel(published, { folder, get, say: () => {} });
    expect(get.mock.calls).toEqual([
      [`https://huggingface.co/someone/thing/resolve/${"a".repeat(40)}/part/a.json`],
    ]);
    expect(readFileSync(place, "utf8")).toBe("right");
  });
  test("a download with other bytes, or that fails, leaves nothing behind", async () => {
    rmSync(place, { force: true });
    const say = () => {};
    await expect(fetchModel(published, { folder, get: answer("wrong"), say })).rejects.toThrow(
      "SHA-256",
    );
    const gone = vi.fn(async () => new Response("", { status: 404 }));
    await expect(fetchModel(published, { folder, get: gone, say })).rejects.toThrow("404");
    expect(existsSync(place)).toBe(false);
    expect(existsSync(`${place}.part`)).toBe(false);
  });
});

describe("altslate small and our copy are opened with what belongs to each", () => {
  const files: Record<string, string> = {
    "config.json": JSON.stringify({ id2label: { 1: "B-account", 0: "O" } }),
    "tokenizer.json": "{}",
  };
  const opened = async (id: "altslate" | "altslate-shrunk") => {
    const own = mkdtempSync(join(folder, `${id}-`));
    const asked: string[] = [];
    const model = await openAltslate(id, async (path) => {
      asked.push(path);
      const place = join(own, path.replace("/", "-"));
      if (path.endsWith(".onnx")) writeTiny(place);
      else writeFileSync(place, files[path] ?? "");
      return place;
    });
    return { ...model, model: asked.at(-1) };
  };
  test("the original reads 192 pieces of a message, as on its card", async () => {
    const { maxPieces, labels, model } = await opened("altslate");
    expect([maxPieces, labels, model]).toEqual([192, ["O", "B-account"], "onnx/model.onnx"]);
  });
  test("the copy reads 512, because its pieces are shorter", async () => {
    const { maxPieces, labels, model } = await opened("altslate-shrunk");
    expect([maxPieces, labels, model]).toEqual([512, ["O", "B-account"], "model_int8.onnx"]);
  });
});

describe("a model is opened only if each file that it reads has the pinned hash", () => {
  const READ: Record<string, string[]> = {
    altslate: ["config.json", "tokenizer.json", "onnx/model.onnx"],
    "altslate-shrunk": ["config.json", "tokenizer.json", "model_int8.onnx"],
    indicfin: ["label_map.json", "tokenizer.json", "model_int8.onnx"],
  };
  const each = Object.entries(READ).flatMap(([id, paths]) => paths.map((path) => [id, path]));
  // The code looks for the models beside itself. So it runs from a folder of its own here, with files that are made up.
  const own = mkdtempSync(join(folder, "code-"));
  const placeOf = (id = "", path = "") => join(own, ".cache", "models", id, path);
  let open: (id?: string) => Promise<unknown>;
  beforeAll(async () => {
    const names = { id2label: {}, id2notif_label: {}, id2bio_tag: {}, model: { vocab: {} } };
    for (const [id, path = ""] of each) {
      mkdirSync(dirname(placeOf(id, path)), { recursive: true });
      if (path.endsWith(".onnx")) writeTiny(placeOf(id, path));
      else writeFileSync(placeOf(id, path), JSON.stringify(names));
    }
    const models = Object.entries(READ).map(([id, paths]) => ({
      id,
      files: paths.map((path) => ({ path, sha256: sha256(readFileSync(placeOf(id, path))) })),
    }));
    mkdirSync(join(own, "data"));
    writeFileSync(join(own, "data", "models.lock.json"), JSON.stringify({ models }));
    cpSync(join(ROOT, "src"), join(own, "src"), { recursive: true });
    const code: typeof Models = await import(join(own, "src", "tools", "models.ts"));
    open = async (id) =>
      id === "indicfin" ? code.openIndicFin() : code.openAltslate(id as "altslate");
  });

  test.each(Object.keys(READ))("%s: it opens with the pinned files", async (id) => {
    await expect(open(id)).resolves.toHaveProperty("run");
  });
  test.each(each)("%s: it doesn't with another %s", async (id, path) => {
    const place = placeOf(id, path);
    const pinned = readFileSync(place);
    // One more space at the end, which changes nothing but the hash.
    writeFileSync(place, Buffer.concat([pinned, Buffer.from(" ")]));
    try {
      await expect(open(id)).rejects.toMatchObject({
        name: "SetupError",
        message: `${id}: ${path} doesn't have the pinned SHA-256`,
      });
    } finally {
      writeFileSync(place, pinned);
    }
  });
});

describe("a made-up model of a few bytes", () => {
  test("rows go in and scores come out", async () => {
    const run = await openTiny();
    const { logits } = await run({ input_ids: [7, 8, 9], attention_mask: [1, 0, 1] });
    expect(Array.from(logits ?? [])).toEqual([7, 0, 9]);
    await expect(run({ input_ids: [7] })).rejects.toThrow("attention_mask");
  });
  test("it runs in a thread of its own, and the thread can be stopped", async () => {
    const [tiny] = tinyTools;
    if (tiny === undefined) throw new Error("the tool is missing");
    const module = new URL("./fixtures/tiny-model.ts", import.meta.url);
    const tool = guarded(tiny, { module });
    try {
      for (const text of ["ab", "c"]) {
        const expected = [...text].reduce((sum, char) => sum + (char.codePointAt(0) ?? 0), 0);
        const reading = await tool.read(input(text));
        expect(reading.failed).toBeUndefined();
        expect(reading.amountPaise).toBe(expected);
      }
    } finally {
      await tool.close();
    }
  });
});

test("a model takes no sender, so the same text again gets the same answer without another run", async () => {
  const reading = (text: string) => ({ direction: "none", note: text }) as Reading;
  const read = vi.fn(async (text: string) => {
    if (text === "fails") throw new TypeError("no");
    return reading(text);
  });
  const tool = repeated(read);
  expect(await tool(input("a"))).toEqual(reading("a"));
  expect(await tool({ sender: "VM-EXMPBK-S", text: "a" } as ToolInput)).toEqual(reading("a"));
  expect(read).toHaveBeenCalledTimes(1);
  await expect(tool(input("fails"))).rejects.toThrow(TypeError);
  await expect(tool(input("fails"))).rejects.toThrow(TypeError);
  expect(await tool(input("a"))).toEqual(reading("a"));
  // "a" is still the last text with an answer.
  expect(read).toHaveBeenCalledTimes(3);
});

test("the page gives the size of each model file as it is pinned", () => {
  const page = readFileSync(new URL("../docs/method.md", import.meta.url), "utf8");
  // Another table with these names is further up.
  const part = page.slice(page.indexOf("\n## The small models\n"));
  for (const { name, files } of LOCKED) {
    const bytes = files.find(({ path }) => path.endsWith(".onnx"))?.bytes ?? 0;
    const row = part.split("\n").find((line) => line.startsWith(`| ${name} `));
    expect(row).toContain(` ${Math.round(bytes / 1e6)} MB `);
  }
});
