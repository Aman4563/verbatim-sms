/** What is published about how fast a tool is. docs/method.md says how it is measured. */

/** Messages that a tool reads before anything is timed. */
export const WARM_UP = 100;
export const MACHINES = 3;

export interface Timing {
  /** In milliseconds. Half of the messages took at most this long, and 95% at most `most`. */
  middle: number;
  most: number;
  longest: number;
}

/** What one machine says about one tool. */
export interface Speed extends Timing {
  id: string;
  messages: number;
  /** Messages without an answer. */
  failed: number;
  /** From nothing to the answer to a small text. */
  startMs: number;
  /** The most memory that the program or the container of the tool took. */
  memoryBytes: number;
}

const rounded = (ms: number) => Math.round(ms * 1000) / 1000;

export function timing(times: readonly number[]): Timing {
  if (times.length === 0) throw new Error("there are no times");
  const sorted = times.toSorted((a, b) => a - b);
  const at = (share: number) => rounded(sorted[Math.ceil(share * sorted.length) - 1] ?? 0);
  return { middle: at(0.5), most: at(0.95), longest: at(1) };
}

/** The middle one of three machines, and how far the others are from it. */
export function overMachines(values: readonly number[]): {
  middle: number;
  low: number;
  high: number;
} {
  const [low, middle, high] = values.toSorted((a, b) => a - b);
  if (values.length !== MACHINES || low === undefined || middle === undefined || high === undefined)
    throw new Error("the figures of three machines are needed");
  return { middle, low, high };
}

export type OverMachines = ReturnType<typeof overMachines>;
type Figure = "startMs" | "middle" | "most" | "longest" | "memoryBytes";

/** The figures of all tools over three jobs. The entry "none" is the program without a tool. */
export function speedResult(jobs: readonly (readonly Speed[])[]): {
  messages: number;
  /** The memory of the same program without a tool. */
  withoutTool: OverMachines;
  tools: Record<string, Record<Figure, OverMachines> & { failed: number }>;
} {
  const ids = [...new Set(jobs.flatMap((job) => job.map(({ id }) => id)))];
  const of = (id: string) =>
    jobs.map((job) => {
      const speed = job.find((item) => item.id === id);
      if (speed === undefined) throw new Error(`a job didn't time ${id}`);
      return speed;
    });
  const counts = new Set(jobs.flatMap((job) => job.map(({ messages }) => messages)));
  const [messages] = counts;
  if (messages === undefined || counts.size > 1) {
    throw new Error("the jobs read different messages");
  }
  const figure = (id: string, name: Figure) => overMachines(of(id).map((speed) => speed[name]));
  return {
    messages,
    withoutTool: figure("none", "memoryBytes"),
    tools: Object.fromEntries(
      ids
        .filter((id) => id !== "none")
        .map((id) => [
          id,
          {
            failed: of(id).reduce((all, { failed }) => all + failed, 0),
            startMs: figure(id, "startMs"),
            middle: figure(id, "middle"),
            most: figure(id, "most"),
            longest: figure(id, "longest"),
            memoryBytes: figure(id, "memoryBytes"),
          },
        ]),
    ),
  };
}
