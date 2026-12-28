// faults.mjs <part> <parts>: plants one fault at a time and names the tests that notice it.
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";

const TRY = "src/private/try.ts";
const RUN = "src/private/run.sh";
const LOCK = "src/private/no-network.sb";
const [part, parts] = process.argv.slice(2).map(Number);

const FAULTS = [
  ["wrong is counted as right", [TRY, 'pressed === "r" ? "right"', 'pressed !== "n" ? "right"']],
  ["not sure is counted as wrong", [TRY, ': "notSure";', ': "wrong";']],
  ["a second name of the file is not noticed", [TRY, "info.nlink > 1", "info.nlink > 99"]],
  ["a link is judged by where it stands only", [TRY, "of [resolve(given), path])", "of [resolve(given)])"]],
  ["the temporary folder stays", [RUN, 'rmdir "$DIR" 2>/dev/null', ":"]],
  ["q reports all messages as done", [TRY, "countsFile(counts, done, tools)", "countsFile(counts, messages.length, tools)"]],
  ["a message that was cut is not said to be cut", [TRY, "text.length > hidden.length ?", "text.length < 0 ?"]],
  ["a file that is no plain text is read", [TRY, 'if (text.includes("\\0") || text.includes("\\ufffd"))', "if (text.length < 0)"]],
  ["what a tool prints goes to the Terminal", [TRY, "guarded(tool, { silent: true })", "guarded(tool)"]],
  ["messages stand on the normal screen", [TRY, 'const ENTER = "\\x1b[?1049h', 'const ENTER = "']],
  [
    "a closed window is not handled",
    [TRY, '["SIGINT", "SIGTERM", "SIGHUP"]', '["SIGINT", "SIGTERM"]'],
    [RUN, "trap 'exit 129' HUP", "trap '' HUP"],
  ],
  ["a tool that failed is shown as No payment", [TRY, "reading.failed !== undefined || ", ""]],
  ["no warning about the counts", [TRY, '"Counts say something about your messages, such as how many were payments.\\nRead the file before you pass it on.\\n"', '""']],
  ["the tools get the password", [TRY, "text: forTools(hidden) }", "text: cut(text) }"]],
  ["the check tries no second process", [TRY, '    ["a connection from a second process", fromChild(port4)],\n', ""]],
  ["the counts may be a link", [LOCK, '(require-all (literal (param "COUNTS")) (vnode-type REGULAR-FILE))', '(literal (param "COUNTS"))']],
  ["new: an access list is not looked at", [RUN, '*" allow "*)', '*" never "*)']],
  ["new: no service of macOS is tried", [TRY, '  if (serviceAnswers()) open.push("a service of macOS");', ""]],
  ["new: no connection to another computer is tried", [TRY, '    ["a connection to another computer", await reach({ port: 443, host: "192.0.2.1" })],\n', ""]],
  ["new: a synced folder is missed outside HOME", [TRY, '`${at}/`.includes("/library/mobile documents/")', 'inside(at, plain(join(home, "Library", "Mobile Documents")))']],
  ["new: the message is not above the question", [TRY, '        shownText,\n        "",\n        FIELD_NAMES[field],', '        "",\n        FIELD_NAMES[field],']],
  ["new: the size of the window is not looked at", [TRY, 'if (needed <= rows) return "fits";', 'if (needed > 0) return "fits";']],
  ["new: what was typed ahead marks", [TRY, 'if (await typedAhead()) return "\\x03";', ""]],
  ["new: nothing is said about an unread message", [TRY, '...(field === "direction" ? [UNREAD] : []),', ""]],
  ["new: HOME is not looked for", [RUN, '[ -n "${HOME:-}" ] ||', "true ||"]],
];

function noticedBy() {
  const file = `${process.env.RUNNER_TEMP ?? "/tmp"}/report-${process.pid}.json`;
  rmSync(file, { force: true });
  spawnSync("npx", ["vitest", "run", "tests/private.test.ts", "--reporter=json", `--outputFile=${file}`], {
    stdio: "ignore",
    timeout: 400_000,
  });
  const all = JSON.parse(readFileSync(file, "utf8")).testResults.flatMap((one) => one.assertionResults);
  return { total: all.length, failed: all.filter((one) => one.status === "failed").map((one) => one.title) };
}

if (part === 0) {
  const { total, failed } = noticedBy();
  console.log(`without a fault: ${total} tests, ${failed.length} fail ${failed.join(" | ")}`);
}
for (const [at, [name, ...edits]] of FAULTS.entries()) {
  if (at % parts !== part) continue;
  const before = new Map();
  for (const [file, from, to] of edits) {
    const text = readFileSync(file, "utf8");
    if (!before.has(file)) before.set(file, text);
    if (text.split(from).length !== 2) throw new Error(`${name}: ${text.split(from).length - 1} places in ${file}`);
    writeFileSync(file, text.replace(from, () => to));
  }
  const { failed } = noticedBy();
  for (const [file, text] of before) writeFileSync(file, text);
  console.log(`${failed.length === 0 ? "NOT NOTICED" : "noticed"}: ${name}${failed.map((one) => `\n      by "${one}"`).join("")}`);
}
