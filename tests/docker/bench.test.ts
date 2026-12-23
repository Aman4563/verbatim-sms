/** The run of the benchmark with the real container, on made-up messages. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { outcomeFile, runTool, writeResults } from "../../src/bench/run.ts";
import { ENTRIES, type Entry } from "../../src/bench/tools.ts";
import { SetupError } from "../../src/core/tool.ts";
import { dockerArguments, inContainer, jvmTools } from "../../src/tools/jvm.ts";
import { other, payment, setOf } from "../fixtures/bench.ts";

const senders = ["VM-AXISBK-T", "VM-HDFCBK-S", "BANDHN", ""];
const set = setOf(
  Array.from({ length: 200 }, (_, i) => {
    const sender = senders[i % senders.length] ?? "";
    return i % 3 === 0 ? other(`o${i}`, { sender }) : payment(`p${i}`, { sender });
  }),
);
let folder: string;
beforeAll(() => {
  const cache = join(import.meta.dirname, "..", "..", ".cache");
  mkdirSync(cache, { recursive: true });
  folder = mkdtempSync(join(cache, "bench-docker-"));
});
afterAll(() => rmSync(folder, { recursive: true }));

const file = (entry: Entry, name: string) => {
  const entries = { ran: [entry], expected: [entry], all: [entry] };
  writeResults(join(folder, name), set, entries, { progress: join(folder, `${name}-progress`) });
  return readFileSync(join(folder, name, outcomeFile("dev", entry.info.id)), "utf8");
};

test.each(jvmTools.map(({ id }) => id))(
  "%s: a run in pieces gives the same outcomes",
  async (id) => {
    const entry = ENTRIES.find(({ info }) => info.id === id);
    if (entry === undefined) throw new Error("no such tool");
    const started = performance.now();
    await runTool(entry, set, { progress: join(folder, `${id}-whole-progress`) });
    const seconds = (performance.now() - started) / 1000;
    console.log(`${id}: ${set.messages.length} messages in ${seconds.toFixed(1)} s`);
    const parts = { progress: join(folder, `${id}-parts-progress`) };
    for (let read = 1; read > 0; ) ({ read } = await runTool(entry, set, parts, 70));
    const whole = file(entry, `${id}-whole`);
    expect(whole.trimEnd().split("\n").length).toBeGreaterThan(2 * set.messages.length);
    expect(file(entry, `${id}-parts`)).toBe(whole);
  },
);

test("an image that isn't there stops the run", async () => {
  const [info] = jvmTools;
  const [entry] = ENTRIES.filter((item) => item.info.id === info?.id);
  if (info === undefined || entry === undefined) throw new Error("no tools");
  const command = ["docker", ...dockerArguments(info.id, "verbatim-sms-no-such-image")];
  const broken = { ...entry, open: () => inContainer(info, { command }) };
  const progress = join(folder, "broken-progress");
  await expect(runTool(broken, set, { progress })).rejects.toThrow(SetupError);
});
