/** Runs every tool in a worker of its own, away from the page and from the other tools. */
import { failedReading, type Tool } from "../../src/core/tool.ts";
import { FIELDS, type Reading } from "../../src/core/types.ts";

// Kept for ourselves. The frame takes it away from everybody else once the tools have started.
const { Worker } = globalThis;
/** The same limit as in the benchmark. */
export const LIMIT_MS = 2000;
/** No value of a message is longer. A tool could answer with anything. */
const LONGEST_VALUE = 300;

export interface PackedTool extends Pick<Tool, "id" | "label" | "offered"> {
  /** The start of a worker, and then the code of the tool. */
  code: string;
}

export interface Input {
  sender: string | null;
  text: string;
}

/** `refused`: the tool doesn't know the bank that sent the message, so it didn't read it. */
export type Answer = Reading & { refused?: true };

export interface ToolWorker {
  tool: PackedTool;
  /** Why it can't run here, or null. */
  start(): Promise<string | null>;
  /** One message at a time, so that each has the whole limit for itself. */
  read(input: Input): Promise<Answer>;
}

const text = (value: unknown) => (typeof value === "string" ? value.slice(0, LONGEST_VALUE) : null);

/** Only what an answer may hold. It comes from other people's code, so nothing about it is certain. */
function readingFrom(value: unknown, tool: PackedTool): Reading {
  if (typeof value !== "object" || value === null) return failedReading(tool, "gave no reading");
  const { direction, amountPaise, accountTail, counterparty, offered, failed } =
    value as Partial<Reading>;
  if (failed !== undefined) return failedReading(tool, text(failed) ?? "gave no reading");
  return {
    direction: direction === "debit" || direction === "credit" ? direction : "none",
    amountPaise: typeof amountPaise === "number" ? amountPaise : null,
    accountTail: text(accountTail),
    counterparty: text(counterparty),
    offered: Array.isArray(offered) ? FIELDS.filter((field) => offered.includes(field)) : [],
  };
}

/** The next message of a worker, or why there is none. */
function answerOf(worker: Worker, limitMs: number): Promise<Record<string, unknown> | string> {
  return new Promise((resolve) => {
    const done = (answer: Record<string, unknown> | string) => {
      clearTimeout(timer);
      worker.onmessage = null;
      worker.onerror = null;
      resolve(answer);
    };
    const timer = setTimeout(() => done(`gave no answer in ${limitMs / 1000} seconds`), limitMs);
    worker.onmessage = ({ data }) => done(typeof data === "object" && data !== null ? data : {});
    worker.onerror = (event) => {
      // Without this the browser writes the message of the error into its console.
      event.preventDefault();
      done("crashed");
    };
  });
}

export function openTool(tool: PackedTool, limitMs = LIMIT_MS): ToolWorker {
  let worker: Worker | undefined;
  let isUsed = false;
  const stop = () => {
    worker?.terminate();
    worker = undefined;
  };

  async function start(): Promise<string | null> {
    const address = URL.createObjectURL(new Blob([tool.code], { type: "text/javascript" }));
    try {
      worker = new Worker(address);
      isUsed = false;
      // Loading isn't part of the tool's time.
      const answer = await answerOf(worker, 10 * limitMs);
      if (typeof answer !== "string" && answer.ready === true) return null;
      stop();
      return typeof answer === "string" ? answer : (text(answer.problem) ?? "didn't start");
    } catch {
      stop();
      return "this browser starts no worker here";
    } finally {
      URL.revokeObjectURL(address);
    }
  }

  async function read(input: Input): Promise<Answer> {
    if (worker === undefined) {
      const problem = await start();
      if (problem !== null) return failedReading(tool, `can't run here: ${problem}`);
    }
    const running = worker as Worker;
    const wasUsed = isUsed;
    isUsed = true;
    const coming = answerOf(running, limitMs);
    running.postMessage(input);
    const answer = await coming;
    if (typeof answer !== "string") {
      const reading = readingFrom(answer.reading, tool);
      return answer.refused === true ? { ...reading, refused: true } : reading;
    }
    stop();
    // An earlier message may have left something behind that broke now. Only a new worker can tell.
    return wasUsed ? read(input) : failedReading(tool, answer);
  }

  return { tool, start, read };
}
