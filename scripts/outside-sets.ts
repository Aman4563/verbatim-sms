/**
 * Download the test messages that other people published, and count what we use of them. The text stays in
 * .cache/. Only counts and row IDs are written, to data/outside-sets.json.
 *
 * Usage: node scripts/outside-sets.ts [--check]
 */
import { loadSet, SET_NAMES, SETS } from "../src/external/load.ts";
import { summarise } from "../src/external/summary.ts";
import { fetchPinned, writeCounts } from "./pinned.ts";

for (const name of SET_NAMES) await fetchPinned(SETS[name].source, SETS[name].file);
writeCounts(
  "outside-sets.json",
  Object.fromEntries(SET_NAMES.map((name) => [name, summarise(loadSet(name))])),
);
