/** The check of a hosted copy, against a small server on this computer that plays the host, faithfully or not. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test } from "vitest";
import { checkSite, headerFaults } from "../web/check-site.ts";

const PAGE = {
  html: "<!doctype html><title>Page</title><script>1</script>",
  headers: {
    "Connection-Allowlist": "()",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  },
};

interface Sent {
  status: number;
  /** Name and value in turns, so that a header can be there twice. */
  headers: string[];
  body: string;
}
type Fault = (sent: Sent, path: string) => Sent;

const closers: (() => void)[] = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
});

async function host(fault: Fault = (sent) => sent): Promise<string> {
  const server = createServer((request, response) => {
    const path = request.url ?? "/";
    const found = path === "/" || path === "/index.html";
    const { status, headers, body } = fault(
      {
        status: found ? 200 : 404,
        headers: [...Object.entries(PAGE.headers).flat(), "Content-Type", "text/html"],
        body: found ? PAGE.html : "not found",
      },
      path,
    );
    response.writeHead(status, headers);
    response.end(body);
  });
  server.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  closers.push(() => {
    server.close();
    server.closeAllConnections();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const check = async (fault?: Fault) => (await checkSite(await host(fault), PAGE)).problems;

const without = (headers: string[], name: string) =>
  headers.filter((_, at) => headers[at - (at % 2)] !== name);
const also =
  (...more: string[]): Fault =>
  (sent) => ({ ...sent, headers: [...sent.headers, ...more] });

describe("a host that sends what is built", () => {
  test("has nothing wrong", async () => {
    expect(await check()).toEqual([]);
  });

  test("may add what changes nothing, and it is named", async () => {
    const url = await host(also("Server", "a host", "Access-Control-Allow-Origin", "*"));
    const { problems, added } = await checkSite(url, PAGE);
    expect(problems).toEqual([]);
    expect(added).toContain("server: a host");
    expect(added).toContain("access-control-allow-origin: *");
  });
});

describe("packing for the way", () => {
  const sent = (coding: string) =>
    headerFaults(
      [
        ...Object.entries(PAGE.headers).map(
          ([name, value]) => [name.toLowerCase(), value] as [string, string],
        ),
        ["content-encoding", coding],
      ],
      PAGE,
    );

  // A browser asks for it, and unpacks before it reads. The bytes are compared after that.
  test.each(["br", "gzip", "zstd"])("%s changes nothing", (coding) => {
    expect(sent(coding)).toEqual([]);
  });

  test("another kind, which needs a file of its own to unpack, is looked at first", () => {
    expect(sent("dcb")).toEqual(["the host added content-encoding"]);
  });
});

describe("a planted fault", () => {
  test("a header missing", async () => {
    const problems = await check((sent) => ({
      ...sent,
      headers: without(sent.headers, "Connection-Allowlist"),
    }));
    expect(problems).toContain("/: connection-allowlist came 0 times");
    expect(problems).toHaveLength(3);
  });

  test("a header missing only where nothing is found", async () => {
    const problems = await check((sent) =>
      sent.status === 404 ? { ...sent, headers: without(sent.headers, "Referrer-Policy") } : sent,
    );
    expect(problems).toEqual(["a missing path: referrer-policy came 0 times"]);
  });

  test("a header with another value", async () => {
    const problems = await check((sent) => ({
      ...sent,
      headers: sent.headers.map((value) => (value === "same-origin" ? "unsafe-none" : value)),
    }));
    expect(problems).toContain("/: cross-origin-opener-policy is unsafe-none");
  });

  test("one changed byte", async () => {
    const problems = await check((sent, path) =>
      path === "/" ? { ...sent, body: sent.body.replace("Page", "Pagf") } : sent,
    );
    expect(problems).toEqual([expect.stringMatching(/^\/: the bytes differ/)]);
  });

  test("a header sent twice", async () => {
    const problems = await check(also("X-Content-Type-Options", "nosniff"));
    expect(problems).toContain("/: x-content-type-options came 2 times");
  });

  test("a script added by the host", async () => {
    const problems = await check((sent) => ({
      ...sent,
      body: `${sent.body}<script src="https://elsewhere.example/toolbar.js"></script>`,
    }));
    expect(problems).toContain(
      "/: the bytes differ, and there is 1 more <script than in the build",
    );
  });

  test.each([
    ["Set-Cookie", "id=1"],
    ["Link", "<https://elsewhere.example>; rel=preconnect"],
    ["Refresh", "0; url=https://elsewhere.example"],
    ["Content-Security-Policy-Report-Only", "default-src *"],
    ["Reporting-Endpoints", 'default="https://elsewhere.example"'],
    ["NEL", "{}"],
    ["Access-Control-Allow-Credentials", "true"],
  ])("a header of the host's own: %s", async (name, value) => {
    const problems = await check(also(name, value));
    expect(problems).toContain(`/: the host added ${name.toLowerCase()}`);
  });

  test("no page at /index.html", async () => {
    const problems = await check((sent, path) =>
      path === "/index.html" ? { ...sent, status: 404 } : sent,
    );
    expect(problems).toContain("/index.html: status 404 instead of 200");
  });

  test("an answer over http that doesn't lead to https", async () => {
    const url = await host();
    const { problems } = await checkSite(url, PAGE, { overHttp: await host() });
    expect(problems).toEqual(["over http: status 200, and no redirect to https"]);
  });
});
