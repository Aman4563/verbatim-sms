/**
 * The two tools that are written in Kotlin. They run in a container that is built from adapters/jvm, which has
 * a licence of its own. Only JSON goes in and out, one line per message. For Node only.
 */
import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import type { Readable } from "node:stream";
import { rupeesToPaise } from "../core/normalise.ts";
import { failedReading, SetupError, type Tool, type ToolInput } from "../core/tool.ts";
import { type Direction, FIELDS, type Reading } from "../core/types.ts";
import type { GuardedTool } from "./guard.ts";

export const IMAGE = "verbatim-sms-jvm";
/**
 * The container stops a message after 2 seconds, like the guard of the JavaScript tools, and may try it a second
 * time. This longer limit is only for a container that no longer answers at all.
 */
const LIMIT_MS = 60_000;
type Info = Omit<Tool, "read">;

export const jvmTools: Info[] = [
  {
    id: "pennywise",
    label: "PennyWise",
    version: "0.1.0-SNAPSHOT (158fa6ff)",
    licence: "AGPL-3.0",
    hostable: false,
    phoneSized: true,
    offered: [...FIELDS],
    claimsHindi: false,
  },
  {
    id: "txnparse",
    label: "txnparse",
    version: "0.2.1 (0f23d666)",
    licence: "MIT",
    hostable: false,
    phoneSized: true,
    offered: [...FIELDS],
    claimsHindi: false,
  },
];

/** Docker's arguments: no network, nothing to write to, 2 GB of memory and no rights. */
export function dockerArguments(tool: string, image = IMAGE, options: string[] = []): string[] {
  return [
    ..."run --rm --interactive --network none --read-only --memory 2g --memory-swap 2g".split(" "),
    ..."--cap-drop ALL --security-opt no-new-privileges --user 65532:65532 --pids-limit 256".split(
      " ",
    ),
    ..."--ipc none --log-driver none --label verbatim-sms".split(" "),
    image,
    ...options,
    tool,
  ];
}

interface Answer {
  id: string;
  reading?: Pick<Reading, "direction" | "accountTail" | "counterparty" | "note"> & {
    /** In rupees, as text. */
    amount: string | null;
  };
  error?: string;
}

interface Running {
  process: ChildProcessWithoutNullStreams;
  /** Gets each line, or null once the container has stopped. */
  listener: ((line: string | null) => void) | undefined;
  gone: boolean;
  used: boolean;
}

/** Calls back with every line. Only "\n" ends one: Node's readline also splits at U+2028, which JSON allows. */
function onLine(stream: Readable, listener: (line: string) => void): void {
  let rest = "";
  stream.setEncoding("utf8");
  stream.on("data", (part: string) => {
    const lines = (rest + part).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) listener(line);
  });
}

/** Resolves once the tool is loaded. A container that doesn't get there is our mistake, so it stops the run. */
function start(command: string[]): Promise<Running> {
  return new Promise((resolve, reject) => {
    const [program = "", ...args] = command;
    const child = spawn(program, args);
    const running: Running = { process: child, listener: undefined, gone: false, used: false };
    // The container never repeats a message in its errors.
    const errors: string[] = [];
    onLine(child.stderr, (line) => {
      if (line === "ready") resolve(running);
      else errors.push(line);
    });
    onLine(child.stdout, (line) => running.listener?.(line));
    const ended = (reason: string) => {
      running.gone = true;
      running.listener?.(null);
      reject(new SetupError(`the container didn't start: ${[reason, ...errors].join("\n")}`));
    };
    child.on("error", ({ message }) => ended(message));
    child.on("close", (code) => ended(`it stopped with ${code}`));
    // Writing to a container that has just stopped. "close" says so too.
    child.stdin.on("error", () => {});
  });
}

async function stop({ process, gone }: Running): Promise<void> {
  if (gone) return;
  const closed = new Promise((resolve) => process.once("close", resolve));
  // The container ends with its input. If it doesn't, Docker is told to stop it.
  process.stdin.end();
  const timer = setTimeout(() => process.kill("SIGTERM"), 5000);
  await closed;
  clearTimeout(timer);
}

/** A line that is no JSON is our mistake, like an answer to another message: it has no ID. */
function answerIn(line: string): Answer {
  try {
    return JSON.parse(line) as Answer;
  } catch {
    return { id: "" };
  }
}

/** The answer, or why there is none. In that case the container is of no more use. */
function ask(running: Running, line: string, limitMs: number): Promise<Answer | string> {
  return new Promise((resolve) => {
    const done = (answer: Answer | string) => {
      clearTimeout(timer);
      running.listener = undefined;
      resolve(answer);
    };
    const timer = setTimeout(() => done(`gave no answer in ${limitMs / 1000} seconds`), limitMs);
    running.listener = (text) => done(text === null ? "crashed" : answerIn(text));
    running.process.stdin.write(`${line}\n`);
  });
}

/** One of the tools, in a container that stays open for all messages. */
export function inContainer(
  info: Info,
  { command = ["docker", ...dockerArguments(info.id)], limitMs = LIMIT_MS } = {},
): GuardedTool {
  let running: Running | undefined;
  let turn: Promise<unknown> = Promise.resolve();
  let asked = 0;

  const read = async (input: ToolInput): Promise<Reading> => {
    if (running === undefined || running.gone) running = await start(command);
    const { used } = running;
    asked += 1;
    const id = String(asked);
    const { sender, text } = input;
    const answer = await ask(running, JSON.stringify({ id, sender, text }), limitMs);
    running.used = true;
    if (typeof answer === "string") {
      const silent = running;
      running = undefined;
      await stop(silent);
      // As with the guard: an earlier message may be the cause, and only a new container can tell.
      return used ? read(input) : failedReading(info, answer);
    }
    if (answer.id !== id)
      throw new SetupError("the container answered another message, or not in JSON");
    if (answer.reading === undefined) return failedReading(info, answer.error ?? "gave no reading");
    const { direction, amount, accountTail, counterparty, note } = answer.reading;
    return {
      direction: direction as Direction,
      amountPaise: rupeesToPaise(amount),
      accountTail,
      counterparty,
      offered: info.offered,
      ...(note === undefined ? {} : { note }),
    };
  };
  return {
    ...info,
    read(input) {
      const reading = turn.then(() => read(input));
      turn = reading.catch(() => {});
      return reading;
    },
    close: () =>
      turn.then(async () => {
        if (running !== undefined) await stop(running);
        running = undefined;
      }),
  };
}
