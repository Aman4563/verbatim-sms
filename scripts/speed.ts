/**
 * Time every tool, one after the other, each in a program of its own and with nothing beside it. Prints no answer.
 * docs/method.md says what is timed.
 *
 * Usage: node scripts/speed.ts --out FILE [--tool ID]... [--limit N]
 *        node scripts/speed.ts --only ID|none [--sets NAME,...] [--limit N]   one tool in this program
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadOpen, OPEN_SETS, type OpenSet } from "../src/bench/sets.ts";
import { type Speed, timing, WARM_UP } from "../src/bench/speed.ts";
import { ENTRIES } from "../src/bench/tools.ts";
import { toolInput } from "../src/core/tool.ts";
import type { Message } from "../src/core/types.ts";
import { jvmTools } from "../src/tools/jvm.ts";
import { safeLine } from "./only-safe.ts";

/** Without a sender, because with one some tools refuse a message and stop early. */
const input = (text: string) => toolInput({ sender: "", text } as Message);

/** The most memory that a process has had. Only Linux tells it about another one. */
function peakOf(pid: string): number {
  const [, kilobytes] =
    /^VmHWM:\s+(\d+) kB$/m.exec(readFileSync(`/proc/${pid}/status`, "utf8")) ?? [];
  if (kilobytes === undefined) throw new Error("the memory of a process isn't known");
  return Number(kilobytes) * 1024;
}

/** Java is the only process in the container of a Kotlin tool. */
function containerPeak(): number {
  const docker = (...args: string[]) => execFileSync("docker", args, { encoding: "utf8" }).trim();
  const id = docker("ps", "--quiet", "--filter", "label=verbatim-sms");
  if (!/^[0-9a-f]+$/.test(id)) throw new Error("there isn't exactly one container");
  return peakOf(docker("inspect", "--format", "{{.State.Pid}}", id));
}

async function timeOne(id: string, sets: OpenSet[], limit: number) {
  const texts = sets
    .flatMap((name) => loadOpen(name).messages.map(({ text }) => text))
    .slice(0, limit);
  const own = () => process.resourceUsage().maxRSS * 1024;
  if (id === "none") return { id, messages: texts.length, memoryBytes: own() };
  const entry = ENTRIES.find(({ info }) => info.id === id);
  if (entry === undefined) throw new Error(`no tool is called ${id}`);
  const tool = entry.open({ silent: true });
  try {
    const began = performance.now();
    await tool.read(input("Rs 1 debited"));
    const startMs = Math.round(performance.now() - began);
    for (const text of texts.slice(0, WARM_UP)) await tool.read(input(text));
    const times: number[] = [];
    let failed = 0;
    for (const text of texts) {
      const from = performance.now();
      const reading = await tool.read(input(text));
      times.push(performance.now() - from);
      if (reading.failed !== undefined) failed += 1;
    }
    const memoryBytes = jvmTools.some((item) => item.id === id) ? containerPeak() : own();
    return {
      id,
      messages: texts.length,
      failed,
      startMs,
      ...timing(times),
      memoryBytes,
    } satisfies Speed;
  } finally {
    await tool.close();
  }
}

const { values } = parseArgs({
  options: {
    out: { type: "string" },
    tool: { type: "string", multiple: true },
    only: { type: "string" },
    sets: { type: "string" },
    limit: { type: "string" },
  },
});
if (values.only !== undefined) {
  const names = values.sets?.split(",") ?? OPEN_SETS;
  const sets = OPEN_SETS.filter((name) => names.includes(name));
  const limit = values.limit === undefined ? Number.POSITIVE_INFINITY : Number(values.limit);
  console.log(JSON.stringify(await timeOne(values.only, sets, limit)));
} else {
  if (values.out === undefined) throw new Error("--out says where the times go");
  const ids = ENTRIES.map(({ info }) => info.id).filter((id) => values.tool?.includes(id) ?? true);
  const lines = ["none", ...ids].map((id) => {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [import.meta.filename, "--only", id, ...(values.limit ? ["--limit", values.limit] : [])],
      { encoding: "utf8" },
    );
    if (status !== 0) {
      // Not what it printed, because an error may quote a message, but where it happened.
      for (const line of stderr.split("\n").map(safeLine)) if (line !== null) console.error(line);
      throw new Error(`${id} couldn't be timed: it ended with ${status}`);
    }
    const speed = JSON.parse(stdout) as Speed;
    console.log(`speed: ${id} was timed on ${speed.messages} messages`);
    return speed;
  });
  writeFileSync(values.out, `${JSON.stringify(lines, null, 2)}\n`);
}
