/**
 * Count how much the test part of a public dataset shares with its training part. The files, 68 MB, stay in
 * .cache/. Only counts are written, to data/overlap-audit.json.
 *
 * Usage: node scripts/audit.ts [--check]
 */
import { AUDITED, auditFrom } from "../src/external/audit.ts";
import { fetchPinned, writeCounts } from "./pinned.ts";

for (const file of AUDITED.files) await fetchPinned(AUDITED.source, file);
writeCounts("overlap-audit.json", auditFrom());
