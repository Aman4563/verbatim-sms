/**
 * Two parts of the report that need more than outcomes: how fast the tools are, and how our smaller copy of a model
 * compares with its original. scripts/collect.ts writes both files into data/.
 */
import { isDeepStrictEqual } from "node:util";
import lock from "../../data/models.lock.json" with { type: "json" };
import type { LockedModel } from "../tools/models.ts";
import type { Machine } from "./packed.ts";
import type { Page } from "./page.ts";
import type { Results } from "./report.ts";
import { addsUp, type Compared, type Pieces, RUNTIME, shrunkResult } from "./shrunk.ts";
import type { OverMachines, speedResult } from "./speed.ts";
import type { ToolInfo } from "./tools.ts";

type RanOn = Omit<Machine, "files">;
export type SpeedFile = { machine: RanOn } & ReturnType<typeof speedResult>;
export type CopyFile = ReturnType<typeof pinnedCopy> & {
  machine: RanOn;
} & ReturnType<typeof shrunkResult>;

/** The code that a tool was measured with. */
export interface MeasuredCode {
  /** The hash that the run recorded. */
  version: string;
  /** Whether the code here is another one by now. */
  hasChanged: boolean;
}

export interface Extras {
  /** Of the job that read the messages. */
  machine?: RanOn;
  speed?: SpeedFile;
  copy?: CopyFile;
  /** By tool. */
  code?: Record<string, MeasuredCode>;
}

const pinned = (id: string) => (lock.models as LockedModel[]).find((model) => model.id === id);
/** The size of a model as its author publishes it, or undefined for any other tool. */
export const modelBytes = (id: string): number | undefined => pinned(id)?.files[0]?.bytes;
const pinnedFile = () =>
  pinned("altslate-shrunk")?.files.find(({ path }) => path === "model_int8.onnx");

/** What was compared: the copy as it is pinned, and the runtime that a page would load with it. */
const pinnedCopy = () => ({
  model: {
    sha256: pinnedFile()?.sha256,
    madeFrom: pinned("altslate")?.revision,
    madeWith: pinned("altslate-shrunk")?.madeWith,
  },
  runtime: RUNTIME,
});

/** What the job that read the messages says about the copy itself. scripts/compare-pieces.ts measures it. */
export interface Measured {
  sizes: { modelBytes: number; tokenizerGzipBytes: number };
  sets: Record<string, Pieces>;
}

/** The whole file data/shrunk-model.json, worked out from the outcomes of the original and of the copy. */
export function copyFile(
  { sets }: Pick<Results, "sets">,
  { sizes, sets: pieces }: Measured,
  { files: _, ...machine }: Machine,
): CopyFile {
  if (sizes.modelBytes !== pinnedFile()?.bytes)
    throw new Error("the copy has another size than the pinned one");
  const both = Object.entries(sets).map(([name, { index, outcomes }]) => {
    const { altslate: original, "altslate-shrunk": copy } = outcomes;
    if (original === undefined || copy === undefined)
      throw new Error(`${name} wasn't read by the copy and its original`);
    return [name, { index, original, copy }];
  });
  return {
    ...pinnedCopy(),
    machine,
    ...shrunkResult(Object.fromEntries(both), pieces, {
      ...sizes,
      runtimeGzipBytes: RUNTIME.gzipBytes,
    }),
  };
}

/** Whether the file follows from its own figures. For a repository that doesn't have the outcomes yet. */
export function copyAddsUp({ machine: _, model, runtime, ...result }: CopyFile): boolean {
  return (
    isDeepStrictEqual({ model, runtime }, pinnedCopy()) &&
    result.size.modelBytes === pinnedFile()?.bytes &&
    addsUp(result)
  );
}

const HOME = "https://github.com/Aman4563/verbatim-sms";
const RUNS = `${HOME}/actions/runs`;
export const megabytes = (bytes: number, digits = 1) =>
  (bytes / 1e6).toLocaleString("en", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

const machineIn = ({ machine, processor, memoryBytes }: RanOn) =>
  `GitHub's free 4-core ARM machine (\`${machine}\`, ${processor}, ${Math.round(memoryBytes / 2 ** 30)} GB)`;

export const ranOn = (machine: RanOn): string =>
  `All tools read the messages in [one job](${RUNS}/${machine.run}) on ${machineIn(machine)}, with the code of [commit \`${machine.commit.slice(0, 7)}\`](${HOME}/tree/${machine.commit}). [The rules for that](../docs/method.md#where-the-figures-come-from) were fixed before.`;

/** Two digits that count. The files in data/ have more. */
function short(value: number): string {
  const text = value.toPrecision(2);
  return text.includes("e") ? String(Number(text)) : text;
}

/** The middle one of three jobs, and the lowest and the highest if they look different. */
function spread({ middle, low, high }: OverMachines, unit: string, write: (n: number) => string) {
  const [own, least, most] = [middle, low, high].map(write);
  return `${own} ${unit}${least === own && most === own ? "" : ` (${least} to ${most})`}`;
}
const time = (over: OverMachines) =>
  over.middle < 1000
    ? spread(over, "ms", short)
    : spread(over, "s", (milliseconds) => short(milliseconds / 1000));
const memory = (over: OverMachines) => spread(over, "MB", (bytes) => megabytes(bytes, 0));

/** `reading` is the machine of the job that read the messages for the other tables. */
export function speedPart(
  page: Page,
  tools: readonly ToolInfo[],
  speed: SpeedFile,
  reading?: RanOn,
): void {
  const { machine, messages, withoutTool } = speed;
  const timed = tools
    .flatMap(({ id, label }) => {
      const own = speed.tools[id];
      return own === undefined ? [] : [{ label, own }];
    })
    .sort((a, b) => a.own.middle.middle - b.own.middle.middle);
  const absent = tools.filter(({ id }) => speed.tools[id] === undefined);
  page.text(
    "## Speed and memory",
    `Measured on ${machineIn(machine)}, so that anybody can repeat it. A phone or a page will differ. Each tool read the ${messages} messages one at a time, without a sender. [How this is measured](../docs/method.md#speed-and-memory).`,
    ...(reading !== undefined && reading.processor !== machine.processor
      ? [
          `The job that read the messages for the other tables had another processor, a ${reading.processor}.`,
        ]
      : []),
  );
  page.table(
    "How long a caller waits for an answer, and the most memory that a tool took",
    `The middle one of [three jobs](${RUNS}/${machine.run}), with the lowest and the highest.`,
    [
      [
        "Tool",
        "Half of the messages within",
        "95% within",
        "The longest",
        "From the start to the first answer",
        "Memory",
        "Without an answer, in three jobs",
      ],
      ...timed.map(({ label, own }) => [
        label,
        time(own.middle),
        time(own.most),
        time(own.longest),
        time(own.startMs),
        memory(own.memoryBytes),
        String(own.failed),
      ]),
      ["The same program without a tool", "–", "–", "–", "–", memory(withoutTool), "–"],
    ],
    "The last column adds up the three jobs, so a message that a tool never answers counts three times.",
    "The Kotlin tools run in a container of their own. Their memory is that of the Java process alone, while the others include all of Node.",
  );
  if (absent.length > 0) page.text(`Not timed: ${absent.map(({ label }) => label).join(", ")}.`);
}

const NO_COPY = "So a page runs the rule libraries only, and links to the models' own pages.";
const points = ({ messages, originalRight, copyRight }: Compared): string => {
  const lost = (100 * (copyRight - originalRight)) / messages;
  return `${lost > 0 ? "+" : ""}${lost.toFixed(1)}`;
};

export function copyPart(page: Page, file: CopyFile, labels: string): void {
  const { size, limits, all, sets, apart, accepted, problems } = file;
  const original = modelBytes("altslate") ?? 0;
  const { dev, ...outside } = sets;
  const row = (
    name: string,
    counts: Compared & { sameAnswer?: number; pieces?: { same: number; all: number } },
  ) => [
    name,
    String(counts.messages),
    String(counts.originalRight),
    String(counts.copyRight),
    points(counts),
    String(counts.onlyOriginalRight),
    String(counts.onlyCopyRight),
    counts.sameAnswer === undefined ? "–" : String(counts.sameAnswer),
    counts.pieces === undefined
      ? "–"
      : `${((100 * counts.pieces.same) / counts.pieces.all).toFixed(1)}%`,
  ];
  page.text(
    "## Our smaller copy of a model",
    `We made it from altslate small, so that a page could load it. The file has ${megabytes(size.modelBytes)} MB instead of ${megabytes(original)} MB. A page would load ${megabytes(size.pageBytes)} MB: the model, and the tokenizer and the runtime in compressed form.`,
    `[The limits](../docs/method.md#the-shrunk-copy) were fixed on 2026-12-24, before any model ran: at most ${limits.modelBytes / 1e6} MB for the file, at most ${limits.pageBytes / 1e6} MB for a page, and at most ${limits.pointsLost} point fewer right than the original, over all messages together.`,
    accepted
      ? "**It is accepted.**"
      : `**It isn't accepted:** ${problems.join(", and ")}. ${NO_COPY}`,
  );
  page.table("The copy against its original, by the label guide", labels, [
    [
      "Messages",
      "Number",
      "Original right",
      "Copy right",
      "Points",
      "Only the original right",
      "Only the copy right",
      "Same answer",
      "Pieces with the same field",
    ],
    row("All together", all),
    ...(dev === undefined ? [] : [row("Our public messages", dev)]),
    ...Object.entries(outside).map(([name, counts]) => row(`\`${name}\``, counts)),
    row("Of these, with Tamil letters", apart.withTamilLetters),
    row("Of these, all others", apart.others),
  ]);
  page.text(
    `The copy has no pieces for Tamil letters and reads them byte by byte. Messages that fill all the pieces that a model reads, so that their end may be missing: ${all.originalAtLimit} for the original, ${all.copyAtLimit} for the copy.`,
  );
}

/** The result in words. docs/method.md holds this text, and a test compares the two. */
export function copyResult({ accepted, problems, all, apart, size }: CopyFile): string {
  const { messages, originalRight, copyRight, pieces, sameAnswer } = all;
  const lost = originalRight - copyRight;
  const change =
    lost === 0
      ? "the same"
      : `${((100 * Math.abs(lost)) / messages).toFixed(1)} points ${lost > 0 ? "fewer" : "more"}`;
  const tamil = apart.withTamilLetters;
  return [
    accepted
      ? "**Result: the copy is accepted.**"
      : `**Result: the copy isn't accepted, because ${problems.join(", and ")}.** ${NO_COPY}`,
    `Of all ${messages} messages the original reads ${originalRight} right and the copy ${copyRight}, which is ${change}.`,
    `${((100 * pieces.same) / pieces.all).toFixed(1)}% of the pieces get the same field, and ${sameAnswer} messages the same answer.`,
    `Of the ${tamil.messages} messages with Tamil letters, the original reads ${tamil.originalRight} right and the copy ${tamil.copyRight}.`,
    `The file has ${megabytes(size.modelBytes)} MB, and a page would load ${megabytes(size.pageBytes)} MB.`,
    "No person has checked the labels yet.",
  ].join(" ");
}
