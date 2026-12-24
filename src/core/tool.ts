/** What a tool is given, and what it must be. */
import type { Field, Message, Reading } from "./types.ts";

declare const madeByToolInput: unique symbol;

/**
 * All that a tool may know of a message. The ID, kind, bank and language would give the answer away, so
 * the type refuses a whole message, and anything that `toolInput` didn't make.
 */
export interface ToolInput {
  /** Null in the runs without a sender, and if the message came without one. */
  readonly sender: string | null;
  readonly text: string;
  /** Exists only in the types. */
  readonly [madeByToolInput]: true;
}

/** An adapter around somebody's tool. */
export interface Tool {
  /** A short name for files and tables. */
  id: string;
  label: string;
  /** Its own version number and the start of the pinned revision. */
  version: string;
  licence: string;
  /** Whether we may put it in a web page and it runs there. */
  hostable: boolean;
  /** Whether a phone could load it: 65 MB at most. */
  phoneSized: boolean;
  /** The fields that it can report. The others never count as right. */
  offered: Field[];
  /** Whether its documentation says that it reads Hindi. */
  claimsHindi: boolean;
  /**
   * Called once, before the first message, for a tool that has something to load, such as a model. Its time doesn't
   * count, and if it fails, the run stops.
   */
  load?(): Promise<void>;
  read(input: ToolInput): Reading | Promise<Reading>;
}

/** What is recorded when a tool gives no answer. */
export function failedReading({ offered }: Pick<Tool, "offered">, reason: string): Reading {
  const nothing = { amountPaise: null, accountTail: null, counterparty: null };
  return { direction: "none", ...nothing, offered, failed: reason };
}

/**
 * The kind of an error, such as "TypeError". Its message is left out, because it may quote the text that the
 * tool was reading.
 */
export const threw = (error: unknown): string =>
  `threw ${error instanceof Error ? error.name : typeof error}`;

/**
 * Something of ours is broken: a tool doesn't load, or its container doesn't start. That must stop the run and
 * never count against the tool.
 */
export class SetupError extends Error {
  override name = "SetupError";
}

/** Read, and record it as a failure if the tool throws or returns nothing. A SetupError is passed on. */
export async function readOrFail(tool: Tool, input: ToolInput): Promise<Reading> {
  try {
    const reading: Reading | null | undefined = await tool.read(input);
    return reading ?? failedReading(tool, "gave no reading");
  } catch (error) {
    if (error instanceof SetupError) throw error;
    return failedReading(tool, threw(error));
  }
}

/** What a tool made of a message. Every report shows both, because a sender can hint at the answer. */
export interface BothReadings {
  withSender: Reading;
  withoutSender: Reading;
}

export function toolInput(message: Message, { withSender = true } = {}): ToolInput {
  const { sender, text } = message;
  // A blank sender is none at all. A tool would take it for a sender that it doesn't know.
  return Object.freeze({ sender: withSender && sender !== "" ? sender : null, text }) as ToolInput;
}

/**
 * The only way that a runner should call a tool, so that neither reading is left out. A tool that throws
 * doesn't stop the run, but a SetupError does. For one that hangs, pass it through `guarded` first.
 */
export async function readBothWays(tool: Tool, message: Message): Promise<BothReadings> {
  return {
    withSender: await readOrFail(tool, toolInput(message)),
    withoutSender: await readOrFail(tool, toolInput(message, { withSender: false })),
  };
}
