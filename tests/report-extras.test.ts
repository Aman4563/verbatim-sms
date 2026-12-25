/** The two parts of the report that don't come from outcomes alone: speed and memory, and our smaller copy. */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  type CopyFile,
  copyPart,
  copyResult,
  ranOn,
  type SpeedFile,
  speedPart,
} from "../src/bench/extras.ts";
import type { Machine } from "../src/bench/packed.ts";
import { Page } from "../src/bench/page.ts";
import { LIMITS, RUNTIME } from "../src/bench/shrunk.ts";
import { info } from "./fixtures/bench.ts";

const { files: _, ...machine }: Machine = {
  machine: "ubuntu-24.04-arm",
  processor: "Neoverse-N2",
  processors: 4,
  memoryBytes: 16_765_000_000,
  system: "Ubuntu 24.04.3 LTS",
  image: "ubuntu24-arm64 1.2",
  node: "v26.13.1",
  onnxruntime: "1.31.1",
  docker: "28.0.4",
  commit: "c".repeat(40),
  run: "123",
  files: {},
};
const three = (middle: number, low = middle, high = middle) => ({ middle, low, high });
/** The only table of a part: its headings and its rows. */
const rowsOf = (text: string) => {
  const rows = text
    .split("\n")
    .filter((line) => line.startsWith("| "))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
  return rows.filter(([first = ""]) => !/^-+$/.test(first));
};

test("the report says in which job the messages were read, on what, and with which code", () => {
  const text = ranOn({ ...machine, processor: "Neoverse-V3" });
  for (const part of ["actions/runs/123", "ubuntu-24.04-arm", "Neoverse-V3", "4-core ARM machine"])
    expect(text).toContain(part);
  expect(text).toContain(
    `the code of [commit \`ccccccc\`](https://github.com/Aman4563/verbatim-sms/tree/${"c".repeat(40)})`,
  );
});

describe("speed and memory", () => {
  const speed: SpeedFile = {
    machine,
    messages: 2117,
    withoutTool: three(91_400_000, 90_600_000, 91_800_000),
    tools: {
      quick: {
        failed: 0,
        startMs: three(61, 58, 70),
        middle: three(0.0213, 0.0204, 0.0251),
        most: three(0.0871),
        longest: three(3.44),
        memoryBytes: three(104_000_000),
      },
      slow: {
        failed: 3,
        startMs: three(4210.4),
        middle: three(123.4, 119.9, 131.2),
        most: three(240.6),
        longest: three(1234.5),
        memoryBytes: three(1_620_000_000),
      },
    },
  };
  const page = new Page();
  speedPart(page, [info("slow"), info("quick"), info("absent")], speed);
  const text = page.toString();
  const row = (start: string) =>
    text.split("\n").find((line) => line.startsWith(`| ${start}`)) ?? "";
  test("it says on which machine, that anybody can use it, and that others will differ", () => {
    expect(text).toContain("## Speed and memory");
    expect(text).toContain("on GitHub's free 4-core ARM machine");
    for (const part of [
      "ubuntu-24.04-arm",
      "Neoverse-N2",
      "16 GB",
      "2117 messages",
      "actions/runs/123",
    ])
      expect(text).toContain(part);
    expect(text).toMatch(/phone or a page will differ/);
  });
  test("the quickest comes on top, with the spread of three jobs", () => {
    expect(text.indexOf("Tool quick")).toBeLessThan(text.indexOf("Tool slow"));
    expect(row("Tool quick")).toContain("0.021 ms (0.020 to 0.025)");
    expect(row("Tool quick")).toContain("104 MB");
    expect(row("Tool slow")).toContain("120 ms (120 to 130)");
    expect(row("Tool slow")).toContain("4.2 s");
    expect(row("Tool slow")).toContain("1.2 s");
    expect(row("Tool slow")).toContain("1,620 MB");
    expect(row("Tool slow")).toMatch(/\| 3 +\|$/);
    expect(row("The same program without a tool")).toContain("91 MB (91 to 92)");
  });
  test("every cell stands under its heading", () => {
    expect(rowsOf(text)).toEqual([
      [
        "Tool",
        "Half of the messages within",
        "95% within",
        "The longest",
        "From the start to the first answer",
        "Memory",
        "Without an answer, in three jobs",
      ],
      [
        "Tool quick",
        "0.021 ms (0.020 to 0.025)",
        "0.087 ms",
        "3.4 ms",
        "61 ms (58 to 70)",
        "104 MB",
        "0",
      ],
      ["Tool slow", "120 ms (120 to 130)", "240 ms", "1.2 s", "4.2 s", "1,620 MB", "3"],
      ["The same program without a tool", "–", "–", "–", "–", "91 MB (91 to 92)", "–"],
    ]);
    // One message in each of the three jobs, or three in one. The figures don't say which.
    expect(text).toContain("a message that a tool never answers counts three times");
  });
  test("what a page says under every table is said here too", () => {
    const own = new Page("The code has changed.");
    speedPart(own, [info("slow")], speed);
    expect(own.parts.filter((part) => part === "The code has changed.")).toHaveLength(1);
    expect(own.parts.at(-1)).toMatch(/^The Kotlin tools run/);
  });
  test("a tool that wasn't timed is named", () =>
    expect(text).toContain("Not timed: Tool absent."));
  test("it says if the messages were read on another processor", () => {
    const textWith = (reading?: string) => {
      const own = new Page();
      const read = reading === undefined ? undefined : { ...machine, processor: reading };
      speedPart(own, [info("slow")], speed, read);
      return own.toString();
    };
    expect(textWith("Neoverse-V3")).toContain(
      "The job that read the messages for the other tables had another processor, a Neoverse-V3.",
    );
    expect(textWith("Neoverse-N2")).not.toContain("another processor");
    expect(textWith()).not.toContain("another processor");
  });
});

describe("our smaller copy", () => {
  const counts = (messages: number, originalRight: number, copyRight: number) => ({
    messages,
    originalRight,
    copyRight,
    onlyOriginalRight: Math.max(0, originalRight - copyRight) + 1,
    onlyCopyRight: Math.max(0, copyRight - originalRight) + 1,
  });
  const rest = { pieces: { same: 9, all: 10 }, originalAtLimit: 0, copyAtLimit: 1 };
  const file: CopyFile = {
    labels: "generated together with the messages, not yet checked by a person",
    model: { sha256: "a".repeat(64), madeFrom: "b".repeat(40), madeWith: "tools/shrink_tagger.py" },
    runtime: RUNTIME,
    machine,
    size: {
      modelBytes: 56_123_456,
      tokenizerGzipBytes: 400_000,
      runtimeGzipBytes: 3_818_799,
      pageBytes: 60_342_255,
    },
    limits: LIMITS,
    accepted: true,
    problems: [],
    all: {
      ...counts(2117, 1000, 990),
      sameAnswer: 1900,
      pieces: { same: 96_000, all: 100_000 },
      originalAtLimit: 0,
      copyAtLimit: 2,
    },
    apart: { withTamilLetters: counts(208, 100, 40), others: counts(1909, 900, 950) },
    sets: {
      dev: { ...counts(360, 200, 199), sameAnswer: 340, ...rest },
      "scam-text": { ...counts(790, 700, 701), sameAnswer: 780, ...rest },
    },
  };
  const textOf = (over: Partial<CopyFile> = {}) => {
    const page = new Page();
    copyPart(page, { ...file, ...over }, "Labels: made up.");
    return page.toString();
  };
  test("the size, the limits with their date, and what it loses", () => {
    const text = textOf();
    expect(text).toContain("## Our smaller copy of a model");
    for (const part of ["56.1 MB", "60.3 MB", "at most 60 MB", "at most 65 MB", "at most 1 point"])
      expect(text).toContain(part);
    expect(text).toContain("2026-12-24");
    expect(text).toContain("**It is accepted.**");
    // 10 of 2,117 is 0.47 points.
    expect(text).toMatch(/\| All together +\| 2117 +\| 1000 +\| 990 +\| -0\.5 +\|/);
    expect(text).toMatch(/\| Of these, with Tamil letters +\| 208 +\| 100 +\| 40 +\| -28\.8 +\|/);
    expect(text).toContain("96.0%");
    expect(text).toContain("_Labels: made up._");
  });
  test("every cell stands under its heading", () => {
    expect(rowsOf(textOf())).toEqual([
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
      ["All together", "2117", "1000", "990", "-0.5", "11", "1", "1900", "96.0%"],
      ["Our public messages", "360", "200", "199", "-0.3", "2", "1", "340", "90.0%"],
      ["`scam-text`", "790", "700", "701", "+0.1", "1", "2", "780", "90.0%"],
      ["Of these, with Tamil letters", "208", "100", "40", "-28.8", "61", "1", "–", "–"],
      ["Of these, all others", "1909", "900", "950", "+2.6", "1", "51", "–", "–"],
    ]);
  });
  test("what a page says under every table is said here too", () => {
    const page = new Page("The code has changed.");
    copyPart(page, file, "Labels: made up.");
    expect(page.parts.filter((part) => part === "The code has changed.")).toHaveLength(1);
  });
  test("a copy that isn't accepted is said to be so, and why", () => {
    const text = textOf({ accepted: false, problems: ["it loses more than 1 point"] });
    expect(text).toContain("**It isn't accepted:** it loses more than 1 point.");
    expect(text).toContain("runs the rule libraries only");
    expect(text).not.toContain("It is accepted");
  });
  test("the result in words, for the page on the method", () => {
    expect(copyResult(file)).toBe(
      "**Result: the copy is accepted.** Of all 2117 messages the original reads 1000 right and the copy 990, which is 0.5 points fewer. 96.0% of the pieces get the same field, and 1900 messages the same answer. Of the 208 messages with Tamil letters, the original reads 100 right and the copy 40. The file has 56.1 MB, and a page would load 60.3 MB. No person has checked the labels yet.",
    );
    const worse = { ...file, accepted: false, problems: ["it loses more than 1 point"] };
    expect(copyResult(worse)).toMatch(
      /^\*\*Result: the copy isn't accepted, because it loses more than 1 point\.\*\* So a page runs the rule libraries only/,
    );
    const better = { ...file, all: { ...file.all, copyRight: 1021 } };
    expect(copyResult(better)).toContain("the copy 1021, which is 1.0 points more.");
    const same = { ...file, all: { ...file.all, copyRight: 1000 } };
    expect(copyResult(same)).toContain("the copy 1000, which is the same.");
  });
  test("the page on the method says what the published figures give", () => {
    const flat = (text: string) => text.replace(/\s+/g, " ");
    const published = JSON.parse(readFileSync("data/shrunk-model.json", "utf8"));
    expect(flat(readFileSync("docs/method.md", "utf8"))).toContain(flat(copyResult(published)));
  });
  test("and it has the same figures where it compares them with those of the first run", () => {
    const { all }: CopyFile = JSON.parse(readFileSync("data/shrunk-model.json", "utf8"));
    const page = readFileSync("docs/method.md", "utf8");
    const part = page.slice(
      page.indexOf("### What we changed after the first results"),
      page.indexOf("### Speed and memory"),
    );
    const now = (name: string) => {
      const row = part.split("\n").find((line) => line.startsWith(`| ${name} `));
      return row?.split("|").map((cell) => cell.trim())[3];
    };
    expect(now("altslate small")).toBe(all.originalRight.toLocaleString("en"));
    expect(now("altslate small, shrunk by us")).toBe(all.copyRight.toLocaleString("en"));
  });
  test("no heading names a model", () => {
    for (const line of textOf()
      .split("\n")
      .filter((one) => one.startsWith("#")))
      expect(line).not.toMatch(/altslate|indicfin/i);
  });
});
