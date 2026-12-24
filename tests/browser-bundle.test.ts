/** The tools build for a browser and need nothing from Node. A real browser runs them in web/tests. */

import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { gzipSync } from "node:zlib";
import { beforeAll, describe, expect, test } from "vitest";
import { packTools } from "../scripts/pack-tools.ts";
import type { ToolInput } from "../src/core/tool.ts";
import { type Tool, tools } from "../src/tools/registry.ts";

let script = "";
let packed: Tool[] = [];
beforeAll(async () => {
  script = await packTools();
  // Only what a page has as well. `process`, `require` and `Buffer` don't exist here.
  const page = createContext({ TextEncoder, crypto, console, Uint8Array });
  packed = runInContext(`${script}\nverbatim.tools`, page) as Tool[];
});

test("nothing of Node is asked for", () => {
  expect(script).not.toMatch(/\bnode:|\brequire\(|\bprocess\.|\bBuffer\b|import\(/);
});

test.each(["altslate", "indicfin"])("nor by the decoding of %s", async (name) => {
  const model = await packTools(join(import.meta.dirname, "..", "src", "tools", `${name}.ts`));
  expect(model).toContain("Reader");
  expect(model).not.toMatch(/\bnode:|\brequire\(|\bprocess\.|\bBuffer\b|import\(|\bfetch\(/);
});

test.each(["missing", "needs-node"])("packing stops at an import that is %s", async (name) => {
  const entry = join(import.meta.dirname, "fixtures", "pack", `${name}.js`);
  await expect(packTools(entry)).rejects.toThrow(/not-installed-anywhere|node:fs/);
});

test("nothing can reach the network or keep a message", () => {
  expect(script).not.toMatch(
    /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|localStorage|indexedDB|\beval\(|document\./,
  );
});

test("every licence text is still there", () => {
  expect(script.match(/Permission is hereby granted, free of charge/g)).toHaveLength(4);
});

test("it is small enough for a phone", () => {
  expect(tools.every(({ phoneSized }) => phoneSized)).toBe(true);
  expect(gzipSync(script).length).toBeLessThan(60_000);
});

describe("in a page, the packed tool reads like the one in Node", () => {
  const text =
    "Sent Rs.1,250.50\nFrom HDFC Bank A/C *1001\nTo ASHA STORES\nOn 03/10/25\nRef 1000002";
  test.each(tools.map((tool) => [tool.id, tool] as const))("%s", async (id, tool) => {
    expect(tool.hostable).toBe(true);
    const inPage = packed.find((item) => item.id === id);
    for (const sender of ["VM-HDFCBK-T", null]) {
      const input = { sender, text } as ToolInput;
      // Objects from another context have other prototypes, so compare what they hold.
      const reading = JSON.stringify(await inPage?.read(input));
      expect(reading).toBe(JSON.stringify(await tool.read(input)));
      expect(reading).toContain("125050");
    }
  });
});
