/**
 * Write the messages for people who check the labels, as a table that any spreadsheet opens. It is
 * shuffled and holds no IDs, kinds or labels.
 *
 * Usage: node scripts/label-sheet.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build, DEV_SEED } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";
import { labelSheet, toCsv } from "../src/messages/label-sheet.ts";

const folder = join(import.meta.dirname, "..", ".cache");
const rows = labelSheet(build(DEV_FAMILIES, DEV_SEED));
mkdirSync(folder, { recursive: true });
// The mark at the start tells Excel that the file is UTF-8, which Hindi needs.
writeFileSync(join(folder, "label-sheet.csv"), `\uFEFF${toCsv(rows)}`);
console.log(`label-sheet: wrote ${rows.length} messages to .cache/label-sheet.csv`);
