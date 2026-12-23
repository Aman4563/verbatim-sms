/** Run a tool so that a crash or a hang is recorded and the run goes on. For Node only. */
import { Worker } from "node:worker_threads";
import { failedReading, type Tool, type ToolInput } from "../core/tool.ts";
import type { Reading } from "../core/types.ts";

export const LIMIT_MS = 2000;
const REGISTRY = new URL("./registry.ts", import.meta.url);
const WORKER = new URL("./worker.ts", import.meta.url);

type Answer = { reading: Reading } | { failed: string; stopped?: true };

export interface GuardedTool extends Tool {
  /** Stop the worker. Without this the program doesn't end. */
  close(): Promise<void>;
}

/** Loading isn't part of a tool's time. A tool that can't be loaded is our mistake, so it stops the run. */
function start(module: string, id: string): Promise<Worker> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER, { workerData: { module, id } });
    worker.once("error", reject);
    worker.once("message", () => {
      worker.off("error", reject);
      resolve(worker);
    });
  });
}

function ask(worker: Worker, input: ToolInput, limitMs: number): Promise<Answer> {
  return new Promise((resolve) => {
    const done = (answer: Answer) => {
      clearTimeout(timer);
      worker.removeAllListeners();
      // Something may still go wrong in it before it is stopped. The answer is already known.
      worker.on("error", () => {});
      resolve(answer);
    };
    const late = `gave no answer in ${limitMs / 1000} seconds`;
    const timer = setTimeout(() => done({ failed: late, stopped: true }), limitMs);
    worker.once("message", done);
    worker.once("error", () => done({ failed: "crashed", stopped: true }));
    worker.once("exit", () => done({ failed: "crashed", stopped: true }));
    worker.postMessage(input);
  });
}

/**
 * The same tool in a thread of its own. A pattern that never ends blocks the thread it runs in, so a timer
 * beside it would never fire. `module` is the file that lists the tool under `tools`.
 */
export function guarded(tool: Tool, { module = REGISTRY, limitMs = LIMIT_MS } = {}): GuardedTool {
  let worker: Worker | undefined;
  // One message at a time, so that each has the whole limit for itself.
  let turn: Promise<unknown> = Promise.resolve();

  const stop = async () => {
    await worker?.terminate();
    worker = undefined;
  };
  const read = async (input: ToolInput): Promise<Reading> => {
    worker ??= await start(module.href, tool.id);
    const answer = await ask(worker, input, limitMs);
    if ("reading" in answer) return answer.reading;
    if (answer.stopped) await stop();
    return failedReading(tool, answer.failed);
  };
  return {
    ...tool,
    read(input) {
      const reading = turn.then(() => read(input));
      turn = reading.catch(() => {});
      return reading;
    },
    close: () => turn.then(stop),
  };
}
