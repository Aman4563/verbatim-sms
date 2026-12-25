/**
 * The beginning of every worker, before the code of a tool. It takes away everything that isn't plain JavaScript and then
 * waits for that code to offer a tool. The tool gets a sender and a text, and all it can do is answer.
 *
 * We treat the tools as if they were hostile. They aren't, but nobody should have to believe us.
 */
import { readOrFail, type Tool, type ToolInput } from "../../src/core/tool.ts";

/** What the language itself brings and what one tool needs to write a text as bytes. All else goes, known or unknown. */
const KEPT = new Set(
  `AggregateError Array ArrayBuffer BigInt BigInt64Array BigUint64Array Boolean DataView Date Error EvalError
  FinalizationRegistry Float16Array Float32Array Float64Array Function Infinity Int16Array Int32Array Int8Array Intl
  Iterator JSON Map Math NaN Number Object Promise Proxy RangeError ReferenceError Reflect RegExp Set String
  SuppressedError Symbol SyntaxError TextEncoder TypeError URIError Uint16Array Uint32Array Uint8Array Uint8ClampedArray
  WeakMap WeakRef WeakSet decodeURI decodeURIComponent encodeURI encodeURIComponent escape globalThis isFinite isNaN
  parseFloat parseInt undefined unescape`.split(/\s+/),
);

const scope = globalThis as unknown as Record<string, unknown>;
// Out of the tool's reach from here on.
const send = globalThis.postMessage.bind(globalThis);
const listen = globalThis.addEventListener.bind(globalThis);

// The browser would write the message of an error into its console, and a tool could put anything in there.
listen("error", (event) => event.preventDefault());
listen("unhandledrejection", (event) => event.preventDefault());

/** A plain number or text can't do anything. Everything else could. */
const isHarmless = ({ value, get, set }: PropertyDescriptor) =>
  get === undefined && set === undefined && typeof value !== "function" && Object(value) !== value;

/** Gives back what could not be taken away. */
function switchOff(): string[] {
  const left: string[] = [];
  let owner: object | null = globalThis;
  while (owner !== null && owner !== Object.prototype) {
    for (const [key, property] of Object.entries(Object.getOwnPropertyDescriptors(owner))) {
      const isGone = KEPT.has(key) || Reflect.deleteProperty(owner, key);
      if (!isGone && !isHarmless(property)) left.push(key);
    }
    owner = Object.getPrototypeOf(owner);
  }
  return left;
}

const left = SWITCH_OFF ? switchOff() : [];
if (SWITCH_OFF) {
  // One tool writes here if a pattern of its own is broken.
  const nothing = () => {};
  scope.console = Object.freeze({ error: nothing, info: nothing, log: nothing, warn: nothing });
  // The same tool gives a hash of the text with its answer, for apps that want to know a message again. We don't use
  // it, and browsers offer no hash function in a place like this. So it gets zeros. No reading depends on them.
  const digest = async () => new ArrayBuffer(32);
  scope.crypto = Object.freeze({ subtle: Object.freeze({ digest }) });
}

type Knows = (sender: string) => boolean | Promise<boolean>;

/** The code of the tool calls this once, and then it is gone. Without `knows` the tool reads every sender. */
scope.offer = (tool: Tool, knows: Knows = () => true) => {
  delete scope.offer;
  if (left.length > 0) {
    send({ problem: `this browser keeps ${left.join(", ")} within a tool's reach` });
    return;
  }
  listen("message", async ({ data }: MessageEvent<ToolInput>) => {
    try {
      const reading = await readOrFail(tool, Object.freeze(data));
      const isKnown = data.sender === null || (await knows(data.sender));
      send(isKnown ? { reading } : { reading, refused: true });
    } catch {
      // Something in the answer can't be sent, such as a function.
      send({ reading: null });
    }
  });
  send({ ready: true });
};
