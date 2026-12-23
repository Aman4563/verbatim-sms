/** The JavaScript tools in a real browser. The messages are written here, and none is from our sets. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { packTools } from "../../scripts/pack-tools.ts";
import type { ToolInput } from "../../src/core/tool.ts";
import { tools } from "../../src/tools/registry.ts";

const MESSAGES = [
  [
    "VM-HDFCBK-T",
    "Sent Rs.1,250.50\nFrom HDFC Bank A/C *1001\nTo ASHA STORES\nOn 03/10/25\nRef 12",
  ],
  [
    "AX-SBIINB-S",
    "Your A/c XX4521 is credited with Rs.700.00 from ASHA STORES on 05-01-26. Ref 12",
  ],
  [null, "Rs.90.00 debited from A/c XX4521 to asha@examplebank on 05-01-26. Avl Bal Rs.700.00"],
  ["VM-HDFCBK-T", "Payment of Rs.90.00 to ASHA STORES has failed"],
] as const;

test("every tool reads in the browser as it does in Node, and asks for nothing", async ({
  page,
}) => {
  const script = await packTools();
  const server = createServer((request, response) => {
    const isScript = request.url === "/tools.js";
    response.setHeader("content-type", isScript ? "text/javascript" : "text/html");
    response.end(isScript ? script : '<!doctype html><script src="/tools.js"></script>');
  }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await page.goto(address);
    const asked: string[] = [];
    page.on("request", (request) => asked.push(request.url()));
    const seen = await page.evaluate(async (messages) => {
      const { tools } = (
        globalThis as unknown as {
          verbatim: { tools: typeof import("../../src/tools/registry.ts").tools };
        }
      ).verbatim;
      const all: [string, unknown][] = [];
      for (const tool of tools)
        for (const [sender, text] of messages)
          all.push([tool.id, await tool.read({ sender, text } as ToolInput)]);
      return all;
    }, MESSAGES);
    const wanted: [string, unknown][] = [];
    for (const tool of tools)
      for (const [sender, text] of MESSAGES)
        wanted.push([tool.id, await tool.read({ sender, text } as ToolInput)]);
    expect(seen).toEqual(wanted);
    expect(seen).toHaveLength(tools.length * MESSAGES.length);
    expect(asked).toEqual([]);
  } finally {
    server.close();
  }
});
