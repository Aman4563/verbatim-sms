import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import lock from "../data/sources.lock.json" with { type: "json" };

const terms = readFileSync(new URL("../docs/DATA_TERMS.md", import.meta.url), "utf8");

test.each(lock.sources)("the terms page and the lock file agree on $name", (source) => {
  expect(source.revision).toMatch(/^[0-9a-f]{40}$/);
  const row = terms.split("\n").find((line) => line.startsWith("|") && line.includes(source.url));
  expect(row).toBeDefined();
  expect(row).toContain(source.revision);
  expect(row).toContain(source.licence?.replace("CC-BY-4.0", "CC BY 4.0") ?? "None stated");
});
