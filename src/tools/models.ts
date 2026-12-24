/**
 * The small models, for Node only. `npm run models` downloads their files into .cache/models, and nothing is read
 * from there unless its SHA-256 is the one in data/models.lock.json.
 */
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { InferenceSession, Tensor } from "onnxruntime-node";
import lock from "../../data/models.lock.json" with { type: "json" };
import { SetupError, type Tool, type ToolInput } from "../core/tool.ts";
import { FIELDS, type Reading } from "../core/types.ts";
import { type Altslate, altslateFields, altslateReader } from "./altslate.ts";
import { type IndicFin, indicfinFields, indicfinReader } from "./indicfin.ts";
import type { Run } from "./tagger.ts";

export interface LockedModel {
  id: string;
  name: string;
  /** On huggingface.co, at `revision`. Missing for a copy of ours. */
  repository?: string;
  revision?: string;
  /** The model that ours was made from, and how. */
  madeFrom?: string;
  madeWith?: string;
  /** Null if its author states none. */
  licence: string | null;
  files: { path: string; bytes: number; sha256: string }[];
}

export const LOCKED: readonly LockedModel[] = lock.models;
export const MODELS = join(import.meta.dirname, "..", "..", ".cache", "models");
/** Always the same number, so that a run doesn't depend on how many processors a computer has. */
const THREADS = 4;

const locked = (id: string): LockedModel => {
  const model = LOCKED.find((item) => item.id === id);
  if (model === undefined) throw new SetupError(`data/models.lock.json has no model "${id}"`);
  return model;
};

export async function sha256Of(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const part of createReadStream(path)) hash.update(part);
  return hash.digest("hex");
}

/** Where a pinned file is, after a look at its hash. A file that isn't right is our mistake, not the model's. */
export async function modelFile(
  { id, files }: LockedModel,
  path: string,
  folder = MODELS,
): Promise<string> {
  const file = files.find((item) => item.path === path);
  if (file === undefined) throw new SetupError(`${id}: ${path} isn't pinned`);
  const place = join(folder, id, path);
  if (!existsSync(place)) throw new SetupError(`${id}: ${path} is missing: npm run models`);
  if ((await sha256Of(place)) !== file.sha256) {
    throw new SetupError(`${id}: ${path} doesn't have the pinned SHA-256`);
  }
  return place;
}

/** Where a file of a model is. */
type Find = (path: string) => Promise<string>;
const pinnedOnly =
  (id: string): Find =>
  (path) =>
    modelFile(locked(id), path);
const json = async (place: Promise<string>) => JSON.parse(await readFile(await place, "utf8"));

/** A model from a file. One text at a time, as a phone would do it. */
export async function openModel(path: string): Promise<Run> {
  const session = await InferenceSession.create(path, {
    intraOpNumThreads: THREADS,
    interOpNumThreads: 1,
  });
  return async (inputs) => {
    const rows = session.inputNames.map((name) => {
      const row = inputs[name];
      if (row === undefined) throw new Error(`the model asks for ${name}`);
      return [name, new Tensor("int64", BigInt64Array.from(row, BigInt), [1, row.length])];
    });
    const answer = await session.run(Object.fromEntries(rows));
    return Object.fromEntries(
      Object.entries(answer).map(([name, { data }]) => [name, data as Float32Array]),
    );
  };
}

/** Names by their number, as both models list them. */
const byNumber = (names: Record<string, string>): string[] =>
  Object.keys(names).map((_, i) => names[i] ?? "");

/**
 * The original as on its card, or our copy. The copy may use more pieces for one text, because its pieces are shorter
 * and a letter of another script takes up to three of them.
 */
export async function openAltslate(
  id: "altslate" | "altslate-shrunk",
  find = pinnedOnly(id),
): Promise<Altslate> {
  const copy = id === "altslate-shrunk";
  const { id2label } = await json(find("config.json"));
  return {
    tokenizer: await json(find("tokenizer.json")),
    labels: byNumber(id2label),
    maxPieces: copy ? 512 : 192,
    run: await openModel(await find(copy ? "model_int8.onnx" : "onnx/model.onnx")),
  };
}

export async function openIndicFin(): Promise<IndicFin> {
  const find = pinnedOnly("indicfin");
  const { id2notif_label, id2bio_tag } = await json(find("label_map.json"));
  return {
    vocabulary: (await json(find("tokenizer.json"))).model.vocab,
    kinds: byNumber(id2notif_label),
    labels: byNumber(id2bio_tag),
    run: await openModel(await find("model_int8.onnx")),
  };
}

/** The models take no sender, so a text that comes again with another sender gets the answer it already has. */
export function repeated(read: (text: string) => Promise<Reading>) {
  let last: { text: string; reading: Reading } | undefined;
  return async ({ text }: ToolInput): Promise<Reading> => {
    if (last?.text !== text) last = { text, reading: await read(text) };
    return last.reading;
  };
}

/** `open` loads the model. It then reads one small text, because the first run is slower than all others. */
function modelTool(
  facts: Omit<Tool, "read" | "load" | "offered">,
  open: () => Promise<(text: string) => Promise<Omit<Reading, "offered">>>,
): Tool {
  let read: ReturnType<typeof repeated> | undefined;
  return {
    ...facts,
    offered: [...FIELDS],
    async load() {
      const answer = await open();
      await answer("Rs 1 debited");
      read = repeated(async (text) => ({ ...(await answer(text)), offered: [...FIELDS] }));
    },
    async read(input) {
      if (read === undefined) throw new SetupError(`${facts.id} wasn't loaded`);
      return read(input);
    },
  };
}

const altslate = async (id: "altslate" | "altslate-shrunk") => {
  const read = altslateReader(await openAltslate(id));
  return async (text: string) => altslateFields(await read(text));
};

export const tools: Tool[] = [
  modelTool(
    {
      id: "altslate",
      label: "altslate small",
      version: "small (d923e79a)",
      licence: "Apache-2.0",
      // Its licence would allow it, but 563 MB is too much for a page.
      hostable: false,
      phoneSized: false,
      claimsHindi: true,
    },
    () => altslate("altslate"),
  ),
  modelTool(
    {
      id: "altslate-shrunk",
      label: "altslate small, shrunk by us",
      version: "small-shrunk (d923e79a)",
      licence: "Apache-2.0",
      hostable: true,
      phoneSized: true,
      claimsHindi: true,
    },
    () => altslate("altslate-shrunk"),
  ),
  modelTool(
    {
      id: "indicfin",
      label: "IndicFin-Edge v2",
      version: "v2 (01ac17b0)",
      licence: "none stated",
      hostable: false,
      phoneSized: true,
      // Its card is filed under Hindi, but its text names only English and Hinglish in Latin letters.
      claimsHindi: false,
    },
    async () => {
      const read = indicfinReader(await openIndicFin());
      return async (text) => indicfinFields(await read(text));
    },
  ),
];
