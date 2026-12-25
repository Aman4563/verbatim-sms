/**
 * Does a server send this very page, with its five headers and nothing that weakens them?
 *
 * Usage: node web/check-site.ts <address>
 */
import { createHash } from "node:crypto";
import { type IncomingMessage, request as overHttp } from "node:http";
import { request as overHttps } from "node:https";
import { buildPage, type Page } from "./build.ts";

/** For a copy behind Vercel's sign-in: the header that lets a test in. */
export const BYPASS_HEADER = "x-vercel-protection-bypass";

/**
 * What a host may add, because it changes nothing about what the page can do or what leaves it. Every other header that isn't
 * one of the five counts as a fault, so that a new one is looked at before it is let through.
 */
const HARMLESS = new Set([
  "accept-ranges",
  "access-control-allow-origin",
  "age",
  "cache-control",
  "connection",
  "content-disposition",
  "content-length",
  "content-type",
  "date",
  "etag",
  "keep-alive",
  "last-modified",
  "server",
  "strict-transport-security",
  "transfer-encoding",
  "vary",
  "x-robots-tag",
  "x-vercel-cache",
  "x-vercel-error",
  "x-vercel-id",
]);
/** Packing that every browser undoes by itself. Other kinds need a file that the server picks. */
const PACKINGS = new Set(["br", "gzip", "zstd"]);

interface Answer {
  status: number;
  /** Each header as often as it came, names in small letters. */
  headers: [string, string][];
  body: Buffer;
}

/** Ask once and follow nothing. `fetch` would join a header that came twice into one. */
function ask(url: URL, headers: Record<string, string>): Promise<Answer> {
  const request = url.protocol === "https:" ? overHttps : overHttp;
  return new Promise((resolve, reject) => {
    const answered = (response: IncomingMessage) => {
      const parts: Buffer[] = [];
      response.on("data", (part: Buffer) => parts.push(part));
      response.on("error", reject);
      response.on("end", () => {
        const raw = response.rawHeaders;
        resolve({
          status: response.statusCode ?? 0,
          headers: raw.flatMap((name, at) =>
            at % 2 === 0 ? [[name.toLowerCase(), raw[at + 1] ?? ""] as [string, string]] : [],
          ),
          body: Buffer.concat(parts),
        });
      });
    };
    const sent = request(url, { headers, timeout: 30_000 }, answered);
    sent.on("timeout", () => sent.destroy(new Error(`${url.host} didn't answer`)));
    sent.on("error", reject);
    sent.end();
  });
}

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const scripts = (html: string) => html.split(/<script\b/i).length - 1;

/** The five headers, once each and as built, and no header that could change what the page does. */
export function headerFaults(headers: [string, string][], page: Page): string[] {
  const faults: string[] = [];
  const wanted = new Map(Object.entries(page.headers).map(([k, v]) => [k.toLowerCase(), v]));
  for (const [name, value] of wanted) {
    const came = headers.filter(([one]) => one === name);
    if (came.length !== 1) faults.push(`${name} came ${came.length} times`);
    else if (came[0]?.[1] !== value) faults.push(`${name} is ${came[0]?.[1]}`);
  }
  for (const [name, value] of headers) {
    if (wanted.has(name)) continue;
    // Anybody may read a public page. With another value, the header would name a site that is trusted.
    const isOpen = name === "access-control-allow-origin" && value !== "*";
    const isPacked = name === "content-encoding" && PACKINGS.has(value);
    if (!(HARMLESS.has(name) || isPacked) || isOpen) faults.push(`the host added ${name}`);
  }
  return faults;
}

function pageFaults({ status, headers, body }: Answer, page: Page): string[] {
  const faults: string[] = [];
  if (status !== 200) faults.push(`status ${status} instead of 200`);
  if (sha256(body) !== sha256(page.html)) {
    const more = scripts(body.toString()) - scripts(page.html);
    faults.push(
      more > 0
        ? `the bytes differ, and there is ${more} more <script than in the build`
        : `the bytes differ: SHA-256 ${sha256(body)} instead of ${sha256(page.html)}`,
    );
  }
  return [...faults, ...headerFaults(headers, page)];
}

export interface Checked {
  /** Empty if all is well. */
  problems: string[];
  /** What the host sent beside the five headers, as it came for the page. */
  added: string[];
}

export interface CheckOptions {
  bypass?: string | undefined;
  /** Where to ask without encryption. By default the address itself, unless it is on this computer. */
  overHttp?: string;
}

export async function checkSite(
  address: string,
  page: Page,
  { bypass, overHttp: plain }: CheckOptions = {},
): Promise<Checked> {
  const site = new URL(address);
  const secret: Record<string, string> = bypass ? { [BYPASS_HEADER]: bypass } : {};
  const problems: string[] = [];
  const note = (where: string, faults: string[]) =>
    problems.push(...faults.map((fault) => `${where}: ${fault}`));

  const root = await ask(new URL("/", site), secret);
  note("/", pageFaults(root, page));
  note("/index.html", pageFaults(await ask(new URL("/index.html", site), secret), page));
  const missing = await ask(new URL(`/nothing-here-${Date.now()}`, site), secret);
  note("a missing path", [
    ...(missing.status === 404 ? [] : [`status ${missing.status} instead of 404`]),
    ...(scripts(missing.body.toString()) === 0 ? [] : ["it has a script"]),
    ...headerFaults(missing.headers, page),
  ]);

  const local = ["127.0.0.1", "localhost"].includes(site.hostname);
  const without = plain ?? (local ? undefined : `http://${site.host}`);
  if (without !== undefined) {
    // Never with the secret: this request can be read on the way.
    const { status, headers } = await ask(new URL("/", without), {});
    const to = headers.find(([name]) => name === "location")?.[1] ?? "";
    if (![301, 308].includes(status) || !to.startsWith(`https://${new URL(without).host}/`))
      note("over http", [`status ${status}, and no redirect to https`]);
  }

  const five = new Set(Object.keys(page.headers).map((name) => name.toLowerCase()));
  const added = root.headers
    .filter(([name]) => !five.has(name))
    // A cookie's value could be a key.
    .map(([name, value]) => (name === "set-cookie" ? name : `${name}: ${value}`));
  return { problems, added };
}

if (import.meta.main) {
  const address = process.argv[2];
  if (address === undefined) throw new Error("Usage: npm run check-site <address>");
  const { problems, added } = await checkSite(address, await buildPage(), {
    bypass: process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
  });
  console.log(`The host also sends:\n  ${added.join("\n  ")}`);
  if (problems.length > 0) {
    console.log(`Not the page as it is built:\n  ${problems.join("\n  ")}`);
    process.exitCode = 1;
  } else console.log("The page arrives as it is built, with its five headers.");
}
