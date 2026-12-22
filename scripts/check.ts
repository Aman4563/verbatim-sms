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
import { sharedFixes, statusFrom } from "../src/check/status.ts";

/** Above this share of unsure messages, the wording needs work. */
const MOST_DROPPED = 0.05;

function printStatus(split: Split, places: { folder?: string }): void {
  const { source, file } = loadSplit(split, places);
  const lines = readLines(file);
  const status = statusFrom(source, lines);
  console.log(`${split}: ${status.state}, ${status.checked} of ${status.total} answered`);
  console.log(`  ${status.corrected} corrected, ${status.dropped} dropped`);
  if (status.dropped > status.total * MOST_DROPPED) {
    console.log("  More than 5% were dropped, so the wording needs work");
  }
  // Before the end this would tell somebody that they have just missed one.
  if (status.state === "checked") {
    console.log(`  ${status.seededCaught} of ${status.seededTotal} planted mistakes caught`);
  }
  if (status.blocksRepeated > 0) console.log(`  ${status.blocksRepeated} blocks asked again`);
  for (const { family, field, rows } of sharedFixes(source, lines)) {
    console.log(`  ${family}: ${field} was fixed in ${rows} rows, so fix the code that builds it`);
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
    const { url } = await startServer(split, places);
    console.log(`The page is at ${url}\nEvery answer is saved at once. Press Ctrl+C to stop.`);
    if (!values["no-open"] && process.platform === "darwin") {
      spawn("open", [url], { stdio: "ignore", detached: true }).unref();
    }
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
