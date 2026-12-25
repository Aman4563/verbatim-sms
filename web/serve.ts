/**
 * Serve the page on this computer.
 *
 * Usage: node web/serve.ts [port]
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { buildPage, type Page } from "./build.ts";

export interface Served {
  url: string;
  /** What was asked for, in order. */
  asked: string[];
  close(): void;
}

export async function serve({ html, headers }: Page, port = 0): Promise<Served> {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    asked.push(request.url ?? "");
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    for (const [name, value] of Object.entries(headers)) response.setHeader(name, value);
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    // A host of plain files has the page under its file's name too.
    const found = pathname === "/" || pathname === "/index.html";
    response.statusCode = found ? 200 : 404;
    response.end(found ? html : "");
  });
  server.listen(port, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    asked,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}

if (import.meta.main) {
  const { url } = await serve(await buildPage(), Number(process.argv[2] ?? 4320));
  console.log(`page: ${url}`);
}
