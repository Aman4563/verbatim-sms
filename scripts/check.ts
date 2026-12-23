/**
 * Open the page where a person goes through the labels. Close it at any time: every answer is on disk.
 *
 * Usage: node scripts/check.ts dev|sealed [--status] [--no-open] [--folder <path>]
 *
 * --status prints how far the answers are and opens nothing. --folder keeps the answers of the public
 * messages somewhere else, for trying the page out.
 */
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { readLines } from "../src/check/log.ts";
import { startServer } from "../src/check/server.ts";
import { loadSplit, type Split } from "../src/check/splits.ts";
import { severalUnsure, sharedFixes, statusFrom } from "../src/check/status.ts";

const percent = (share: number) => `${Math.round(share * 1000) / 10}%`;

function printStatus(split: Split, places: { folder?: string }): void {
  const { source, file } = loadSplit(split, places);
  const lines = readLines(file);
  const status = statusFrom(source, lines);
  console.log(`${split}: ${status.state}, ${status.checked} of ${status.total} answered`);
  console.log(`  ${status.corrected} corrected, ${status.dropped} dropped`);
  for (const part of status.parts) {
    const { name, seededCaught, seededTotal, caughtByUnsure, repeat, short, isWeak } = part;
    // Before the end this would tell somebody that they have just missed one.
    if (!part.finished) continue;
    const share = seededTotal === 0 ? "" : ` (${percent(seededCaught / seededTotal)})`;
    console.log(
      `  ${name}: ${seededCaught} of ${seededTotal} planted mistakes caught in the first round${share}, ${caughtByUnsure} of them by "unsure"`,
    );
    if (isWeak) console.log(`    only ${seededTotal} were planted, so this is a weak test`);
    if (repeat !== null) console.log(`    repeat: ${repeat.caught} of ${repeat.total} caught`);
    if (short.includes("caught")) console.log("    finished, but too few mistakes were caught");
    if (short.includes("dropped")) {
      console.log("    finished, but more than 5% were dropped, so the wording needs work");
    }
  }
  for (const { family, field, rows } of sharedFixes(source, lines)) {
    console.log(`  ${family}: ${field} was fixed in ${rows} rows, so fix the code that builds it`);
  }
  for (const { family, rows } of severalUnsure(source, lines)) {
    console.log(`  ${family}: ${rows} rows are unsure, so look at what sort of message it is`);
  }
}

const usage = "Usage: npm run check -- dev|sealed [--status] [--no-open] [--folder <path>]";
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      status: { type: "boolean" },
      "no-open": { type: "boolean" },
      folder: { type: "string" },
    },
  });
  const [split] = positionals;
  if (split !== "dev" && split !== "sealed") throw new Error(usage);
  const places = values.folder === undefined ? {} : { folder: values.folder };
  if (values.status) printStatus(split, places);
  else {
    const { url, close } = await startServer(split, places);
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
      process.once(signal, () => void close().then(() => process.exit()));
    }
    console.log(`The page is at ${url}\nEvery answer is saved at once. Press Ctrl+C to stop.`);
    if (!values["no-open"] && process.platform === "darwin") {
      spawn("open", [url], { stdio: "ignore", detached: true }).unref();
    }
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
