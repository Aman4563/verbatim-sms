/**
 * Build the page as one file. Nothing in it is loaded from anywhere, not even from the page's own address, so its policy
 * can name no address at all. That is what keeps a message in: `script-src 'self'` would already let a script ask for
 * /anything?and-a-message, and the owner of the server could read it there.
 *
 * Usage: node web/build.ts [folder]
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { type Plugin, rolldown } from "rolldown";
import type { Tool } from "../src/core/tool.ts";
import type { Message } from "../src/core/types.ts";
import { CLOSED_SINCE } from "./chromium.ts";
import type { Sample } from "./frame/view.ts";
import { LABELS, outerParts } from "./page/parts.ts";
import { pickSamples } from "./samples.ts";
import { TOOLS, type ToolFile } from "./tools.ts";

const HERE = import.meta.dirname;
const ROOT = join(HERE, "..");

/** The parts of the lock. A test leaves some out, to see that its attacks are real and what stops each of them. */
export const LAYERS = ["sandbox", "policy", "headers", "switch-off", "self-check"] as const;
export type Layer = (typeof LAYERS)[number];

/** How the page calls a message that it offers. */
const KIND_NAMES: Record<string, string> = {
  autopay: "Autopay",
  "collect-request": "Request to pay",
  "fraud-warning": "Fraud warning",
  otp: "One-time password",
  refund: "Refund",
  upi: "UPI payment",
};
const LANG_NAMES: Record<string, string> = { hinglish: ", Hinglish", hi: ", Hindi" };

/** For tests only. The page that people get has every layer, and the tools of the benchmark. */
export interface Options {
  without?: readonly Layer[];
  tools?: readonly ToolFile[];
  /** Runs in the box before anything of ours, like a browser that behaves in some odd way. */
  first?: string;
}

export interface Page {
  html: string;
  /** What the host has to send with it. */
  headers: Record<string, string>;
}

const read = (path: string) => readFileSync(join(HERE, path), "utf8");

/** Pack a file and all that it imports into one script. `modules` are files that exist only here. */
async function pack(
  entry: string,
  { modules = {}, without = [] }: Options & { modules?: Record<string, string> } = {},
): Promise<string> {
  const virtual: Plugin = {
    name: "virtual",
    resolveId: (id) => (id in modules ? id : null),
    load: (id) => modules[id] ?? null,
  };
  const bundle = await rolldown({
    input: entry,
    platform: "browser",
    plugins: [virtual],
    transform: {
      define: {
        SWITCH_OFF: String(!without.includes("switch-off")),
        SELF_CHECK: String(!without.includes("self-check")),
      },
    },
    onLog(_level, log) {
      // An import that isn't found is only a warning otherwise, and would fail in the page.
      throw new Error(log.message);
    },
  });
  const { output } = await bundle.generate({ format: "iife", minify: true });
  await bundle.close();
  return output[0].code.trim();
}

async function load({ file, name }: ToolFile): Promise<Tool> {
  const tool = ((await import(join(ROOT, file))) as Record<string, Tool>)[name];
  if (tool === undefined) throw new Error(`${file} has no ${name}`);
  return tool;
}

/** The whole script of a tool's worker: what locks it, and then the tool. */
async function workerOf({ file, name, knows }: ToolFile, options: Options): Promise<string> {
  const entry = "virtual:tool";
  const from = (path: string) => JSON.stringify(join(ROOT, path));
  const modules = {
    [entry]:
      knows === undefined
        ? `import { ${name} } from ${from(file)};\noffer(${name});`
        : `import { ${name} } from ${from(file)};\nimport { knows } from ${from(knows)};\noffer(${name}, knows);`,
  };
  const start = await pack(join(HERE, "tool", "start.ts"), options);
  return `${start}\n${await pack(entry, { modules })}`;
}

/** Put a value in its place, which must be there exactly once. */
function fill(template: string, values: Record<string, string>): string {
  let filled = template;
  for (const [place, value] of Object.entries(values)) {
    const parts = filled.split(place);
    if (parts.length !== 2) throw new Error(`${place} is there ${parts.length - 1} times`);
    filled = parts.join(value);
  }
  return filled;
}

/** Put what comes from data into the template. Each value has at least one place there, and no place stays empty. */
function fillParts(template: string, parts: Record<string, string>): string {
  const unused = new Set(Object.keys(parts));
  const filled = template.replace(/<!-- (\w+) -->/g, (place, name: string) => {
    if (name === "policy") return place;
    const part = parts[name];
    if (part === undefined) throw new Error(`nothing for ${place}`);
    unused.delete(name);
    return part;
  });
  if (unused.size > 0) throw new Error(`no place for ${[...unused].join(", ")}`);
  return filled;
}

/** The second one can also be narrow, so that a value fits into its column. */
const FONTS = {
  "Anek Latin": { file: "anek-latin/files/anek-latin-latin-wght-normal", more: "" },
  "Martian Mono": {
    file: "martian-mono/files/martian-mono-latin-standard-normal",
    more: " font-stretch: 75% 112.5%;",
  },
};

/** The look that the outer page and the frame share. The typefaces stand in it, because nothing can be loaded. */
function sharedStyle(): string {
  const faces = Object.entries(FONTS).map(([family, { file, more }]) => {
    const path = createRequire(import.meta.url).resolve(`@fontsource-variable/${file}.woff2`);
    const font = readFileSync(path).toString("base64");
    return `@font-face { font-family: "${family}"; font-weight: 100 800;${more} src: url("data:font/woff2;base64,${font}") format("woff2"); }`;
  });
  return `${faces.join("\n")}\n${read("look.css")}`;
}

/** Fill in script and style, and allow exactly what stands there then. A browser hashes every space of it. */
function fillCode(template: string, code: { script: string; style: string }) {
  const html = fill(template, {
    // The end of a script inside a script would end the outer one.
    "/* script */": code.script.replaceAll("</script", "<\\/script"),
    "/* style */": `${sharedStyle()}\n${code.style}`,
  });
  const hashes = (tag: "script" | "style") =>
    [...html.matchAll(new RegExp(`<${tag}>(.*?)</${tag}>`, "gs"))].map(
      ([, content = ""]) => `'sha256-${createHash("sha256").update(content).digest("base64")}'`,
    );
  return { html, scripts: hashes("script"), styles: hashes("style") };
}

const asAttribute = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

/** A policy names the only scripts and styles that may run, by their hashes. No address stands in it. */
const policyOf = (scripts: string[], styles: string[], more: string[] = []) =>
  [
    "default-src 'none'",
    `script-src ${scripts.join(" ")}`,
    `style-src ${styles.join(" ")}`,
    "font-src data:",
    // The tools. Their code is made in the page, and such a worker follows the same policy.
    "worker-src blob:",
    ...more,
    // These don't follow from the first line. The last one also holds if the frame tries to move elsewhere by itself.
    "base-uri 'none'",
    "form-action 'none'",
    "frame-src 'none'",
  ].join("; ");

/**
 * Chromium opens a connection to an address before it finds out that the policy forbids going there. Only this header
 * stops that, and no page can send it to itself. It covers a click on a link too, so it lists the sites that the page
 * links to.
 */
function connectionAllowlist(html: string): string {
  const links = [...html.matchAll(/<a\s[^>]*?href="(https:[^"]+)"/g)].map(([, href = ""]) => href);
  const sites = [...new Set(links.map((href) => `"${new URL(href).origin}/*"`))];
  return `(${sites.sort().join(" ")})`;
}

export async function buildPage({
  without = [],
  tools = TOOLS,
  first = "",
}: Options = {}): Promise<Page> {
  const has = (layer: Layer) => !without.includes(layer);
  const asMeta = (policy: string) =>
    has("policy")
      ? `<meta http-equiv="Content-Security-Policy" content="${asAttribute(policy)}" />`
      : "";

  const packed = await Promise.all(
    tools.map(async (file) => {
      const { id, label, offered } = await load(file);
      return { id, label, offered, code: await workerOf(file, { without }) };
    }),
  );
  const messages = readFileSync(join(ROOT, "data", "dev.jsonl"), "utf8")
    .trimEnd()
    .split("\n");
  const samples = pickSamples(messages.map((line) => JSON.parse(line) as Message)).map(
    ({ id, text, sender, gold, kind, lang }): Sample => {
      const name = `${KIND_NAMES[kind]}${LANG_NAMES[lang] ?? ""}`;
      if (KIND_NAMES[kind] === undefined) throw new Error(`no name for a message of kind ${kind}`);
      return { id, name, text, sender, gold };
    },
  );
  const modules = {
    "virtual:tools": `export default ${JSON.stringify(packed)};`,
    "virtual:samples": `export default ${JSON.stringify(samples)};`,
    "virtual:labels": `export default ${JSON.stringify(LABELS)};`,
  };

  const frame = fillCode(fillParts(read("frame/index.html"), { since: String(CLOSED_SINCE) }), {
    script: `${first}${await pack(join(HERE, "frame", "main.ts"), { modules, without })}`,
    style: read("frame/frame.css"),
  });
  // The outer page is about the tools of the benchmark, whatever a test puts into the frame.
  const parts = outerParts((await Promise.all(TOOLS.map(load))).map(({ id }) => id));
  const page = fillCode(fillParts(read("page/index.html"), parts), {
    script: await pack(join(HERE, "page", "main.ts"), { without }),
    style: read("page/page.css"),
  });
  // The frame gets this policy as well as its own, so it has to allow the frame's script and style too.
  const policy = policyOf(
    [...page.scripts, ...frame.scripts],
    [...page.styles, ...frame.styles],
    ["img-src data:"],
  );
  const inner = fill(frame.html, {
    "<!-- policy -->": asMeta(policyOf(frame.scripts, frame.styles)),
  });
  const html = fill(page.html, {
    "<!-- policy -->": asMeta(policy),
    ...(has("sandbox") ? {} : { ' sandbox="allow-scripts"': "" }),
    ' srcdoc=""': ` srcdoc="${asAttribute(inner)}"`,
  });
  const headers = {
    "Connection-Allowlist": connectionAllowlist(html),
    // The same as in the page, and that no other site may show this one in a frame, where it could hear the box.
    "Content-Security-Policy": `${policy}; frame-ancestors 'none'`,
    // Cuts the page off from a site that opened it. Such a site could hear the box as well.
    "Cross-Origin-Opener-Policy": "same-origin",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  };
  return { html, headers: has("headers") ? headers : {} };
}

/** The host reads the headers from this file. */
const hostFile = (headers: Page["headers"]) => ({
  $schema: "https://openapi.vercel.sh/vercel.json",
  headers: [
    {
      source: "/(.*)",
      headers: Object.entries(headers).map(([key, value]) => ({ key, value })),
    },
  ],
});

if (import.meta.main) {
  const folder = process.argv[2] ?? join(HERE, "dist");
  const { html, headers } = await buildPage();
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "index.html"), html);
  writeFileSync(join(folder, "vercel.json"), `${JSON.stringify(hostFile(headers), null, 2)}\n`);
  console.log(`page: ${Math.round(html.length / 1000)} kB in ${folder}`);
  // Whoever wants to know whether a server sends this very page compares this.
  console.log(`SHA-256 of index.html: ${createHash("sha256").update(html).digest("hex")}`);
}
