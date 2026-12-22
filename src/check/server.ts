/** A small server for the page. It listens on this computer only, and sends nothing anywhere. */
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { stripTypeScriptTypes } from "node:module";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { appendLines, lockFile, readLines } from "./log.ts";
import { type Answer, dueLines, giveAnswer, takeBack } from "./session.ts";
import { loadSplit, type Places, type Split } from "./splits.ts";
import type { Line } from "./types.ts";
import { preview, viewOf } from "./view.ts";

const ADDRESS = "127.0.0.1";
const LONGEST_BODY = 32 * 1024;

const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

const page = (name: string) => readFileSync(join(import.meta.dirname, "page", name), "utf8");

/** Thrown for a request that can't be used. */
class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function bodyOf(request: IncomingMessage): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/.test(request.headers["content-type"] ?? "")) {
    throw new Refused(415, "send JSON");
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= LONGEST_BODY) chunks.push(chunk);
  }
  if (size > LONGEST_BODY) throw new Refused(413, "too long");
  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Refused(400, "not JSON");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new Refused(400, "not an object");
  }
  return body as Record<string, unknown>;
}

export interface Running {
  url: string;
  close: () => Promise<void>;
}

export async function startServer(split: Split, places: Places = {}): Promise<Running> {
  const set = { ...loadSplit(split, places), split };
  const { source, file } = set;
  const release = lockFile(file);
  try {
    // Damage in the file must show now, not after an answer. A crash may have left a line out.
    appendLines(file, dueLines(source, readLines(file), new Date().toISOString()));
  } catch (error) {
    release();
    throw error;
  }
  const files: Record<string, { type: string; text: string }> = {
    "/": { type: "text/html", text: page("index.html") },
    "/page.css": { type: "text/css", text: page("page.css") },
    "/page.js": { type: "text/javascript", text: stripTypeScriptTypes(page("page.ts")) },
  };

  /** The file is read each time, so what the page shows is what is on the disk. */
  async function reply(request: IncomingMessage): Promise<{ status: number; body: unknown }> {
    const lines = readLines(file);
    const now = new Date().toISOString();
    const ask = `${request.method} ${request.url}`;
    if (ask === "GET /state") return { status: 200, body: viewOf(set, lines) };
    if (request.method !== "POST") throw new Refused(404, "not found");
    const body = await bodyOf(request);
    const save = (added: Line[]) => {
      appendLines(file, added);
      return { status: 200, body: viewOf(set, readLines(file)) };
    };
    // Read again: another answer may have come in while this request's body did.
    const latest = readLines(file);
    if (["POST /answer", "POST /undo"].includes(ask) && body.version !== latest.length) {
      return { status: 409, body: { outdated: true, view: viewOf(set, latest) } };
    }
    if (ask === "POST /answer") {
      const added = giveAnswer(source, latest, body as unknown as Answer, now);
      if (Array.isArray(added)) return save(added);
      const why = typeof added === "string" ? { problem: added } : added;
      return { status: 409, body: { ...why, view: viewOf(set, latest) } };
    }
    if (ask === "POST /undo") {
      const undo = takeBack(source, latest, now);
      return undo === null ? { status: 200, body: viewOf(set, latest) } : save([undo]);
    }
    if (ask === "POST /preview") {
      const seen = preview(source, latest, String(body.key), body.draft);
      if (seen === null) throw new Refused(409, "not the message on the screen");
      return { status: 200, body: seen };
    }
    throw new Refused(404, "not found");
  }

  function send(response: ServerResponse, status: number, type: string, text: string) {
    response.writeHead(status, { ...HEADERS, "Content-Type": `${type}; charset=utf-8` });
    response.end(text);
  }

  const server = createServer(async (request, response) => {
    try {
      const { host, origin } = request.headers;
      // Another site can point its own name at this address, or post to it from its own page.
      const own = new URL(url).host;
      const isOwn = origin === undefined ? request.method === "GET" : origin === url;
      if (host !== own || !isOwn) throw new Refused(403, "only this computer's own page may ask");
      const found = request.method === "GET" ? files[request.url ?? ""] : undefined;
      if (found !== undefined) return send(response, 200, found.type, found.text);
      const { status, body } = await reply(request);
      send(response, status, "application/json", JSON.stringify(body));
    } catch (error) {
      const { status, message } =
        error instanceof Refused ? error : { status: 500, message: (error as Error).message };
      send(response, status, "application/json", JSON.stringify({ problem: message }));
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, ADDRESS, resolve);
  });
  const url = `http://${ADDRESS}:${(server.address() as AddressInfo).port}`;
  return {
    url,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          release();
          resolve();
        });
        server.closeAllConnections();
      }),
  };
}
