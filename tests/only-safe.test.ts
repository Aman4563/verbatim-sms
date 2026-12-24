/** What a run may write into a log that anybody can read: our own progress, and never a message or a value. */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { safeLine } from "../scripts/only-safe.ts";

const SECRET = "Rs 731.25 debited from A/c XX4417 to ZEBRA LANTERNS";
const SCRIPT = join(import.meta.dirname, "..", "scripts", "only-safe.ts");
/** What gets into the log when `code` runs behind the filter. */
function logOf(code: string) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [SCRIPT, process.execPath, "--input-type=module", "--eval", code],
    { encoding: "utf8", env: { ...process.env, SECRET } },
  );
  return { status, log: stdout + stderr };
}

describe("a line of ours passes as it is", () => {
  test.each([
    "dev, omoi: 360 of 360 messages read, 360 of them now",
    "payment-corpus, pennywise: 2 read once more, 0 late again",
    "bench: the computer is busy, so the time limit would mean little: try again later",
    "data/outside-sets.json was up to date",
    "altslate: onnx/model.onnx, 563105045 bytes",
    "speed: indian-bank was timed on 2117 messages",
    "pieces: paisaparse-hard, 151 messages compared",
    "altslate small: 6 of 6 as documented",
    "smsledger (repository version): 146 of 146 as documented",
    "altslate small, shrunk by us: its hashes aren't pinned yet",
    "check: indicfin, 309 of 309 answers are those of the author's own code",
    "check: indicfin, 2117 of 2117 messages have the pieces of the author's tokenizer",
    "check: altslate, 3320 of 3321 other texts have the pieces of the author's tokenizer",
    "check: altslate, 21752 of 21752 made-up answers are those of the author's own code",
    "check: indicfin, 0 of 1 fixtures are up to date",
    "cut: 93.6% of the pieces stay with characters of four kinds, 87.6% with all",
    "check: the copy works",
    "pack: 74 files, 11000000 bytes, and no text of a message in them",
    `pack: SHA256SUMS has the SHA-256 ${"0a".repeat(32)}`,
    "bench: altslate-shrunk: model_int8.onnx isn't pinned",
    "bench: altslate: onnx/model.onnx doesn't have the pinned SHA-256",
    "bench: the worker for omoi stopped before it was ready",
    "bench: the container answered another message, or not in JSON",
    "Error: less than 12 GB of disk space would be free",
    "Error: indicfin: model_int8.onnx can't be downloaded: status 404",
    "Error: results/outcomes/dev/omoi.jsonl, line 12: an unknown text at fields.amountPaise",
    "Error: pieces.json, line 1: a number at sets.scam-text.tamil.[]",
    "Error: pennywise couldn't be timed: it ended with 1",
    "  differs: card 3 (amountPaise, counterparty)",
    "  our name, @ybl: 0 of 1 change",
    "  link, kyc-update: no example has one",
  ])("%s", (line) => expect(safeLine(line)).toBe(line));
});

describe("anything else is held back", () => {
  test.each([
    SECRET,
    `dev, omoi: ${SECRET}`,
    `dev, omoi: 1 of 2 messages read, 1 of them now ${SECRET}`,
    `bench: Unexpected token 'R', "${SECRET}" is not valid JSON`,
    `  differs: ${SECRET} (amountPaise)`,
    "  differs: 731.25 (amountPaise)",
    "bench: the worker for omoi didn't load: ZEBRA LANTERNS",
    "ZEBRA LANTERNS: 1 of 1 as documented, 731.25",
    `check: ${SECRET}`,
    "",
  ])("%s", (line) => expect(safeLine(line)).toBeNull());
  test("but the kind of an error and its place in our code are given", () => {
    const frame = "    at read (file:///home/runner/work/x/x/src/tools/omoi.ts:12:5)";
    expect(safeLine(frame)).toBe("held back, but: src/tools/omoi.ts:12:5");
    expect(safeLine(`TypeError: ${SECRET}`)).toBe("held back, but: TypeError");
    expect(safeLine("Error: a.json, line 1: an unknown text at ZEBRA LANTERNS")).toBe(
      "held back, but: Error",
    );
    expect(safeLine('  File "/home/runner/x/tools/card_answers.py", line 33, in <module>')).toBe(
      'held back, but: tools/card_answers.py", line 33',
    );
  });
});

describe("a whole program behind it", () => {
  test("its progress shows, and what it prints of a message doesn't", () => {
    const { status, log } = logOf(
      `console.log("dev, omoi: 1 of 2 messages read, 1 of them now"); console.log(process.env.SECRET); console.error(process.env.SECRET);`,
    );
    expect(status).toBe(0);
    expect(log).toBe("dev, omoi: 1 of 2 messages read, 1 of them now\n2 other lines held back\n");
  });
  test.each([
    ["an error", "throw new TypeError(process.env.SECRET);"],
    ["a broken answer", "JSON.parse(process.env.SECRET);"],
    ["a rejection", "await Promise.reject(new Error(process.env.SECRET));"],
    ["half a line at the end", "process.stdout.write(process.env.SECRET); process.exitCode = 3;"],
  ])("%s fails without a word of the message", (_, code) => {
    const { status, log } = logOf(code);
    expect(status).not.toBe(0);
    for (const word of ["731", "4417", "ZEBRA", "LANTERNS", "debited"]) {
      expect(log).not.toContain(word);
    }
    expect(log).toMatch(/held back/);
    expect(log).toContain(`the command ended with ${status}`);
  });
  test("a command that doesn't exist fails, too", () => {
    const { status, stdout } = spawnSync(process.execPath, [SCRIPT, "no-such-command-here"], {
      encoding: "utf8",
    });
    expect(status).toBe(1);
    expect(stdout).toContain("the command didn't start: ENOENT");
  });
});
