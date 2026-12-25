/** Nobody may be able to hold the page up with a text. Each rule of ours that runs on one gets texts made to be slow. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ToolInput } from "../src/core/tool.ts";
import { FIELDS, type Reading } from "../src/core/types.ts";
import { naive } from "../src/tools/naive.ts";
import { LONGEST, showsTwoPayments } from "../web/frame/message.ts";
import { notesOn } from "../web/frame/notes.ts";
import { hideCode, hideInSender } from "../web/frame/password.ts";
import { findPlaces } from "../web/frame/places.ts";

/** A rule needs a few milliseconds. This leaves room for a slow computer. */
const LIMIT_MS = 500;

const reading: Reading = {
  direction: "debit",
  amountPaise: 100,
  accountTail: "4521",
  counterparty: "ASHA STORES",
  offered: [...FIELDS],
};
const RULES: [does: string, run: (text: string) => unknown][] = [
  ["hides a password", hideCode],
  ["hides one in the field for the sender", hideInSender],
  ["notices two payments", showsTwoPayments],
  ["finds what is odd about a reading", (text) => notesOn(text, reading)],
  ["finds where a value stands", (text) => findPlaces(text, [reading])],
  ["reads it in a dozen lines", (text) => naive.read({ sender: null, text } as ToolInput)],
];

/** All words in the files of these rules, so a word that is added to one is tried too. */
const FILES = ["web/frame/password.ts", "web/frame/message.ts", "src/core/checks.ts"];
const WORDS = new Set(
  FILES.flatMap(
    (path) =>
      readFileSync(path, "utf8")
        .toLowerCase()
        .match(/[\p{L}\p{M}]+/gu) ?? [],
  ),
);
/** Signs, and a few pairs that can be read in more than one way. */
const PIECES = [
  ..." .,:;-_/*#+=@&%$₹()[]|!?'\"<>~\n\t1●xa\u200d।",
  ...[" \n", "1,", "1 ", "a1", "is ", "Rs 1 "],
];
/** What can begin a rule that looks further. A text that begins with OTP speaks of a password. */
const STARTS = ["OTP ", ""].flatMap((otp) =>
  ["", "a/c ", "call ", "if ", "1", "code: ", "Rs 1", "Rs 1 bal"].map((start) => otp + start),
);

function* slowTexts(): Generator<string> {
  for (const start of STARTS)
    for (const piece of PIECES)
      for (const end of ["!", " OTP"]) {
        const room = LONGEST - start.length - end.length;
        yield start + piece.repeat(room / piece.length) + end;
      }
  // If each word more takes twice as long, a few of them show it, and many would never come to an end.
  for (const start of STARTS.slice(0, 3))
    for (const word of WORDS)
      for (const after of [" ", ".", ":", "-"]) yield `${start}${`${word}${after}`.repeat(24)}!`;
}

describe("a text made to be slow", () => {
  it.each(RULES)("doesn't hold up the rule that %s", { timeout: 120_000 }, (_, run) => {
    // Only what this thread computes, or a quick rule looks slow while the computer is busy with something else.
    const time = (text: string) => {
      const start = process.threadCpuUsage();
      run(text);
      return process.threadCpuUsage(start).user / 1000;
    };
    let count = 0;
    for (const text of slowTexts()) {
      count += 1;
      if (time(text) > LIMIT_MS) expect.fail(`slow: ${text}`);
    }
    expect(count).toBeGreaterThan(5000);
  });
});
