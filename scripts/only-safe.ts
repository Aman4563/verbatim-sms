/**
 * Run a command and let only lines of a known form into the log. Anybody can read the logs of a public repository, and
 * the message of an error often quotes what a program was reading.
 *
 * Usage: node scripts/only-safe.ts COMMAND [ARGUMENT]...
 */
import { spawn } from "node:child_process";
import type { Readable } from "node:stream";

const NAME = "[a-z][a-z-]{1,30}";
const FILE = "[\\w./-]+";
const FIELDS = "(?:direction|amountPaise|accountTail|counterparty)";
const CARDS = "(?: \\((?:card \\d+(?:; )?)+\\))?";
const CHANGES = `(?:no example has one|\\d+ of \\d+ change${CARDS})`;
/** A place in a file, made of our own keys. */
const KEYS = "(?:the top|[\\w[\\]-]+(?:\\.[\\w[\\]-]+)*)";
/** Names, counts, sizes and sentences of our own. Each covers a whole line. */
const SAFE = [
  // scripts/bench.ts
  `${NAME}, ${NAME}: \\d+ of \\d+ messages read, \\d+ of them now`,
  `${NAME}, ${NAME}: \\d+ read once more, \\d+ late again`,
  `${NAME}, ${NAME}: stopped because the computer got busy; run --late again when quiet`,
  // The files that are downloaded, and the counts that belong to them
  "data/[a-z-]+\\.json (?:is up to date|was up to date|written|differs from the downloaded files)",
  `${NAME}: ${FILE}, \\d+ bytes`,
  // scripts/speed.ts, scripts/compare-pieces.ts, scripts/check-pieces.ts, scripts/check-models.ts and scripts/pack-run.ts
  `speed: ${NAME} was timed on \\d+ messages`,
  `pieces: ${NAME}, \\d+ messages compared`,
  `check: ${NAME}, \\d+ of \\d+ (?:messages|other texts) have the pieces of the author's tokenizer`,
  `check: ${NAME}, \\d+ of \\d+ (?:made-up )?answers are those of the author's own code`,
  `check: ${NAME}, \\d+ of \\d+ fixtures are up to date`,
  "cut: [\\d.]+% of the pieces stay with characters of four kinds, [\\d.]+% with all",
  "check: the copy (?:works|is broken)",
  "pack: \\d+ files, \\d+ bytes, and no text of a message in them",
  "pack: SHA256SUMS has the SHA-256 [0-9a-f]{64}",
  // scripts/tool-examples.ts
  "[\\w ,.()-]{3,50}: \\d+ of \\d+ as documented",
  "[\\w ,.()-]{3,50}: its hashes aren't pinned yet",
  `  differs: card \\d+ \\(${FIELDS}(?:, ${FIELDS})*\\)`,
  `  (?:our name|ending alone), @[a-z]+: ${CHANGES}(?:, \\d+ now name our ID)?`,
  `  (?:phone number|helpline|link, [a-z-]+): ${CHANGES}(?:, \\d+ now name our ID)?`,
  // What our own errors say
  ...[
    "the computer is busy, so the time limit would mean little: try again later",
    "less than 12 GB of disk space (?:is|would be) free",
    `${NAME}: ${FILE} (?:isn't pinned|is missing: npm run models|doesn't have the pinned SHA-256)`,
    `${NAME}: ${FILE} can't be downloaded: status \\d+`,
    `the worker for ${NAME} stopped before it was ready`,
    "the container answered another message, or not in JSON",
    "there isn't exactly one container",
    `${NAME} couldn't be timed: it ended with \\w+`,
    `${FILE}, line \\d+: (?:an unknown text|an unknown key|a number) at ${KEYS}`,
    "that is more than 20 MB",
  ].map((sentence) => `(?:bench|Error): ${sentence}`),
].map((form) => new RegExp(`^${form}$`));
/** Where in our code it was, and the kind of an error: enough to find a mistake. */
const PLACE =
  /\b(?:src|scripts|tests|tools)\/[\w/-]+\.(?:(?:ts|js)(?::\d+)+|py", line \d+)|\b(?:[A-Z][A-Za-z]*)?Error\b/g;

/** What may be shown of a line, or null. */
export function safeLine(line: string): string | null {
  if (SAFE.some((form) => form.test(line))) return line;
  const places = line.match(PLACE);
  return places === null ? null : `held back, but: ${places.join(" ")}`;
}

/** Runs the command and returns its exit code. */
export function onlySafe(
  [program = "", ...args]: string[],
  say: (line: string) => void = console.log,
): Promise<number> {
  return new Promise((resolve) => {
    let held = 0;
    const child = spawn(program, args, { stdio: ["ignore", "pipe", "pipe"] });
    const watch = (stream: Readable) => {
      let rest = "";
      const show = (line: string) => {
        const safe = safeLine(line);
        if (safe !== null) say(safe);
        else if (line.trim() !== "") held += 1;
      };
      stream.setEncoding("utf8");
      stream.on("data", (part: string) => {
        const lines = (rest + part).split("\n");
        rest = lines.pop() ?? "";
        for (const line of lines) show(line);
      });
      stream.on("end", () => show(rest));
    };
    watch(child.stdout);
    watch(child.stderr);
    child.on("error", (error: NodeJS.ErrnoException) => {
      say(`the command didn't start: ${error.code}`);
      resolve(1);
    });
    child.on("close", (code, signal) => {
      if (held > 0) say(`${held} other lines held back`);
      if (code !== 0) say(`the command ended with ${code ?? signal}`);
      resolve(code ?? 1);
    });
  });
}

if (import.meta.main) process.exitCode = await onlySafe(process.argv.slice(2));
