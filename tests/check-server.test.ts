/** The local page's server: what it saves, and whom it answers. */
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { readLines } from "../src/check/log.ts";
import { screens } from "../src/check/queue.ts";
import { startServer } from "../src/check/server.ts";
import type { View } from "../src/check/types.ts";
import { DEV_SEED } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";

const ROOT = join(import.meta.dirname, "..");
const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});
function folder(): string {
  mkdirSync(join(ROOT, ".cache"), { recursive: true });
  const path = mkdtempSync(join(ROOT, ".cache", "check-test-"));
  cleanups.push(() => rmSync(path, { recursive: true }));
  return path;
}
async function started(path = folder()) {
  const server = await startServer("dev", { folder: path });
  cleanups.push(server.close);
  return { ...server, file: join(path, "dev.checks.jsonl") };
}

const get = async (url: string): Promise<View> =>
  (await fetch(`${url}/state`)).json() as Promise<View>;
const post = (url: string, path: string, body: object, headers: Record<string, string> = {}) =>
  fetch(url + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url, ...headers },
    body: JSON.stringify(body),
  });
const right = (view: View) => ({ key: view.item?.key, verdict: "right", seconds: 3 });

/** `fetch` doesn't let a caller choose the Host header. */
const statusWith = (
  url: string,
  headers: Record<string, string>,
  method = "GET",
  path = "/state",
) =>
  new Promise<number>((resolve, reject) => {
    const { hostname, port } = new URL(url);
    request({ hostname, port, path, method, headers }, (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    })
      .on("error", reject)
      .end(method === "POST" ? "{}" : undefined);
  });

describe("resume", () => {
  /** The real command in a process of its own. */
  async function command(path: string): Promise<{ child: ChildProcess; url: string }> {
    const child = spawn(
      "npm",
      ["run", "--silent", "check", "--", "dev", "--no-open", "--folder", path],
      {
        cwd: ROOT,
        // A group of its own, so that npm's child can be killed as well.
        detached: true,
      },
    );
    const url = await new Promise<string>((resolve, reject) => {
      let output = "";
      const read = (data: Buffer) => {
        output += data.toString();
        const found = /http:\/\/127\.0\.0\.1:\d+/.exec(output)?.[0];
        if (found !== undefined) resolve(found);
      };
      child.stdout.on("data", read);
      child.stderr.on("data", read);
      child.on("exit", () => reject(new Error(output)));
    });
    return { child, url };
  }
  const kill = (child: ChildProcess) =>
    new Promise((resolve) => {
      child.once("exit", resolve);
      process.kill(-(child.pid ?? 0), "SIGKILL");
    });

  test("after a kill at 7 answers the 8th is offered, with none lost or repeated", async () => {
    const path = folder();
    const first = await command(path);
    const keys: string[] = [];
    let view = await get(first.url);
    for (let i = 0; i < 7; i += 1) {
      keys.push(view.item?.key ?? "");
      view = (await (await post(first.url, "/answer", right(view))).json()) as View;
    }
    await kill(first.child);
    const lines = readLines(join(path, "dev.checks.jsonl"));
    expect(lines.map((line) => "labelHash" in line && line.labelHash)).toEqual(keys);

    const second = await command(path);
    cleanups.push(() => kill(second.child));
    expect(await get(second.url)).toMatchObject({
      done: 7,
      item: { place: 8, key: view.item?.key },
    });
  }, 30_000);
});

describe("answers", () => {
  test("each is in the file before the next message is sent", async () => {
    const { url, file } = await started();
    let view = await get(url);
    for (let i = 1; i <= 3; i += 1) {
      view = (await (await post(url, "/answer", right(view))).json()) as View;
      expect(readLines(file)).toHaveLength(i);
      expect(view.item?.place).toBe(i + 1);
    }
  });

  test("the same answer sent twice counts once, and says which message is next", async () => {
    const { url, file } = await started();
    const view = await get(url);
    await post(url, "/answer", right(view));
    const again = await post(url, "/answer", right(view));
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ view: { item: { place: 2 } } });
    expect(readLines(file)).toHaveLength(1);
  });

  test("undo offers the message again", async () => {
    const { url } = await started();
    const view = await get(url);
    await post(url, "/answer", right(view));
    const back = (await (await post(url, "/undo", {})).json()) as View;
    expect(back.item?.key).toBe(view.item?.key);
    expect(back).toMatchObject({ done: 0, canUndo: false });
  });

  test("a label is read back while it is edited, and nothing is saved", async () => {
    const { url, file } = await started();
    const { item } = await get(url);
    const response = await post(url, "/preview", { key: item?.key, draft: item?.draft });
    expect(await response.json()).toMatchObject({
      parts: item?.parts,
      problem: expect.stringContaining("as it was"),
    });
    expect(readLines(file)).toEqual([]);
  });

  test("a block ends with a summary, which stays after a reload, and then the pace is known", async () => {
    const { url } = await started();
    let view = await get(url);
    expect(view.minutesLeft).toBeNull();
    for (let i = 0; i < 25; i += 1) {
      expect(view.summary).toBeNull();
      view = (await (await post(url, "/answer", right(view))).json()) as View;
    }
    const all = screens({ families: DEV_FAMILIES, seed: DEV_SEED });
    const planted = all.slice(0, 25).filter((message) => message.planted);
    expect(view.summary).toMatchObject({ block: 1, planted: planted.length, caught: 0 });
    expect(view.summary?.missed.map(({ text }) => text)).toEqual(planted.map(({ text }) => text));
    expect(view.minutesLeft).toBe(Math.ceil(((view.total - 25) * 3) / 60));
    expect((await get(url)).summary).toEqual(view.summary);
  });
});

describe("what the page is told", () => {
  test("never the ID, the kind, or that a label was planted", async () => {
    const { url } = await started();
    const all = screens({ families: DEV_FAMILIES, seed: DEV_SEED });
    const at = all.findIndex((message) => message.planted);
    let body = "";
    let view = await get(url);
    const keys = new Set<string>();
    for (let i = 0; i <= Math.min(at, 24); i += 1) {
      body = JSON.stringify(view.item);
      keys.add(Object.keys(view.item ?? {}).join());
      expect(body).not.toContain(all[i]?.family);
      expect(body).not.toMatch(/plant|kind|mistake|wrong/i);
      view = (await (await post(url, "/answer", right(view))).json()) as View;
    }
    // All messages have the same fields.
    expect(keys.size).toBe(1);
  });
});

describe("only this computer's own page is answered", () => {
  test("it can't be reached by another address of this computer", async () => {
    const { url } = await started();
    const { port, hostname } = new URL(url);
    expect(hostname).toBe("127.0.0.1");
    const outside = Object.values(networkInterfaces())
      .flat()
      .filter((address) => address?.family === "IPv4" && !address.internal);
    for (const address of outside) {
      await expect(
        fetch(`http://${address?.address}:${port}/`, { signal: AbortSignal.timeout(2000) }),
      ).rejects.toThrow();
    }
  });

  test("another Host is refused", async () => {
    const { url } = await started();
    const { port, host } = new URL(url);
    expect(await statusWith(url, { Host: host })).toBe(200);
    for (const other of [
      "evil.example",
      `evil.example:${port}`,
      `localhost:${port}`,
      "127.0.0.1",
    ]) {
      expect(await statusWith(url, { Host: other })).toBe(403);
    }
  });

  test("another Origin is refused, and an answer needs one", async () => {
    const { url, file } = await started();
    const { host } = new URL(url);
    expect(await statusWith(url, { Host: host, Origin: "https://evil.example" })).toBe(403);
    expect(await statusWith(url, { Host: host, Origin: "null" }, "POST", "/undo")).toBe(403);
    expect(await statusWith(url, { Host: host }, "POST", "/undo")).toBe(403);
    const answer = right(await get(url));
    expect((await post(url, "/answer", answer, { Origin: "https://evil.example" })).status).toBe(
      403,
    );
    expect((await post(url, "/answer", answer, { "Content-Type": "text/plain" })).status).toBe(415);
    expect(readLines(file)).toEqual([]);
  });

  test("the page may load nothing from elsewhere, and leaves nothing in the browser's cache", async () => {
    const { url } = await started();
    for (const path of ["/", "/page.js", "/page.css", "/state"]) {
      const response = await fetch(url + path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
      expect(response.headers.get("access-control-allow-origin")).toBeNull();
      if (path !== "/state") expect(await response.text()).not.toMatch(/https?:\/\//);
    }
    expect((await fetch(`${url}/../package.json`)).status).toBe(404);
  });

  test("a broken or huge request changes nothing", async () => {
    const { url, file } = await started();
    const send = (body: string) =>
      fetch(`${url}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: url },
        body,
      });
    for (const body of ["", "{", "null", "[]"]) expect((await send(body)).status).toBe(400);
    expect((await send(`"${"a".repeat(100_000)}"`)).status).toBe(413);
    expect(readLines(file)).toEqual([]);
  });
});

test("the command explains itself, and refuses an unknown set", () => {
  const run = (...args: string[]) =>
    spawnSync("node", [join(ROOT, "scripts/check.ts"), ...args], { encoding: "utf8" });
  expect(run().status).toBe(1);
  expect(run("other").stderr).toContain("dev|sealed");
  const status = run("dev", "--status", "--folder", folder());
  expect(status.stdout).toContain("generated");
});
