/** Run a tool so that a crash or a hang is recorded and the run goes on. For Node only. */
import { Worker } from "node:worker_threads";
import { failedReading, SetupError, type Tool, type ToolInput } from "../core/tool.ts";
import type { Reading } from "../core/types.ts";

export const LIMIT_MS = 2000;
const REGISTRY = new URL("./registry.ts", import.meta.url);
const WORKER = new URL("./worker.ts", import.meta.url);

interface Running {
  worker: Worker;
  /** Whether it has stopped by itself. */
  gone: boolean;
  /** Whether it has read a message before. */
  used: boolean;
}

export interface GuardedTool extends Tool {
  /** Stop the worker. Without this the program doesn't end. */
  close(): Promise<void>;
}

/** Loading isn't part of a tool's time. A tool that can't be loaded is our mistake, so it stops the run. */
function start(module: string, id: string, silent = false): Promise<Running> {
  return new Promise((resolve, reject) => {
    const running: Running = {
      worker: new Worker(WORKER, { workerData: { module, id }, stdout: silent, stderr: silent }),
      gone: false,
      used: false,
    };
    // These two stay as long as the worker does. After it is ready, rejecting does nothing.
    running.worker.on("error", (error) => {
      running.gone = true;
      const reason = error instanceof Error ? error.message : String(error);
      reject(new SetupError(`the worker for ${id} didn't load: ${reason}`));
    });
    running.worker.on("exit", () => {
      running.gone = true;
      reject(new SetupError(`the worker for ${id} stopped before it was ready`));
    });
    if (silent) {
      running.worker.stdout.resume();
      running.worker.stderr.resume();
    }
    running.worker.once("message", () => resolve(running));
  });
}

/** The reading, or why there is none. In that case the worker is of no more use. */
function ask({ worker }: Running, input: ToolInput, limitMs: number): Promise<Reading | string> {
  return new Promise((resolve) => {
    const done = (answer: Reading | string) => {
      clearTimeout(timer);
      // Only ours. Node has listeners of its own on a worker, without which it receives nothing more.
      worker.off("message", done);
      worker.off("error", crashed);
      worker.off("exit", crashed);
      resolve(answer);
    };
    const crashed = () => done("crashed");
    const timer = setTimeout(() => done(`gave no answer in ${limitMs / 1000} seconds`), limitMs);
    worker.on("message", done);
    worker.on("error", crashed);
    worker.on("exit", crashed);
    worker.postMessage(input);
  });
}

/**
 * The same tool in a thread of its own. A pattern that never ends blocks the thread it runs in, so a timer
 * beside it would never fire. `module` is the file that lists the tool under `tools`.
 */
export function guarded(
  tool: Tool,
  { module = REGISTRY, limitMs = LIMIT_MS, silent = false } = {},
): GuardedTool {
  let running: Running | undefined;
  // One message at a time, so that each has the whole limit for itself.
  let turn: Promise<unknown> = Promise.resolve();

  const stop = async () => {
    await running?.worker.terminate();
    running = undefined;
  };
  const read = async (input: ToolInput): Promise<Reading> => {
    if (running === undefined || running.gone) running = await start(module.href, tool.id, silent);
    const { used } = running;
    const answer = await ask(running, input, limitMs);
    running.used = true;
    if (typeof answer !== "string") return answer;
    await stop();
    // An earlier message may have left something behind that broke now. Only a new worker can tell.
    return used ? read(input) : failedReading(tool, answer);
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
