/** Pack every adapter and tool into one script for a browser. Used by the tests, and writes nothing. */
import { join } from "node:path";
import { rolldown } from "rolldown";

const ENTRY = join(import.meta.dirname, "..", "src", "tools", "registry.ts");

/** A script that puts the registry in the global `verbatim`. Fails if anything needs Node. */
export async function packTools(entry = ENTRY): Promise<string> {
  const bundle = await rolldown({
    input: entry,
    platform: "browser",
    onLog(_level, log) {
      // An import that isn't found is only a warning otherwise, and would fail in the page.
      throw new Error(log.message);
    },
  });
  const { output } = await bundle.generate({ format: "iife", name: "verbatim", minify: true });
  await bundle.close();
  return output[0].code;
}
