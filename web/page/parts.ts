/** Everything on the outer page that comes from data. No number and no word about the labels is typed into the page. */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import sources from "../../data/sources.lock.json" with { type: "json" };
import { modelBytes } from "../../src/bench/extras.ts";
import { devLabels } from "../../src/bench/page.ts";
import { MAIN_PART, type Summary } from "../../src/bench/report.ts";
import { labelStatus } from "../../src/check/status.ts";
import { CLOSED_SINCE } from "../chromium.ts";
import { type Html, html } from "../html.ts";
import { WAYS } from "../tests/ways.ts";
import { TOOLS } from "../tools.ts";
import { rosette } from "./rosette.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const REPOSITORY = "https://github.com/Aman4563/verbatim-sms/blob/main";

const summary = JSON.parse(readFileSync(join(ROOT, "results", "summary.json"), "utf8")) as Summary;
const languages = ["en", "hinglish"] as const;
/** The same sentence as over the same table in the report. */
export const LABELS = devLabels(labelStatus("dev", { langs: [...languages] }));

export const NUMBERS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const capital = (word: string) => `${word[0]?.toUpperCase()}${word.slice(1)}`;

type ToolInfo = Summary["tools"][number];

function countsOf({ id }: ToolInfo, senders: "withSender" | "withoutSender" = "withSender") {
  const tally = summary.sets.dev?.groups.all?.tools[id]?.parts[MAIN_PART]?.[senders];
  if (tally === undefined) throw new Error(`the results have nothing on ${id}`);
  return tally;
}

const runsHere = (tool: ToolInfo, here: ReadonlySet<string>) => here.has(tool.id);

function size(model: string): string {
  const bytes = modelBytes(model);
  if (bytes === undefined) throw new Error(`no size of ${model}`);
  // A number and its unit stay on one line.
  return `${Math.round(bytes / 1e6)}\u00a0MB`;
}

/** Why a tool isn't in the page. A new tool needs a reason here, or the page isn't built. */
const NOT_HERE: Record<string, (tool: ToolInfo) => string> = {
  altslate: () => `not running here: a model of ${size("altslate")}, too much for a page`,
  "altslate-shrunk": () =>
    `not running here: ${size("altslate-shrunk")}, and it lost more accuracy than we allow`,
  indicfin: () => `not running here: a model of ${size("indicfin")} with no licence stated`,
  pennywise: () => "not running here: written in Kotlin for Android",
  txnparse: () => "not running here: written in Kotlin",
};

function linkOf({ id, label }: ToolInfo): Html {
  if (id === "naive") return html`<a href="${REPOSITORY}/src/tools/naive.ts">${label}</a>`;
  if (id === "altslate-shrunk")
    return html`<a href="${REPOSITORY}/docs/method.md#the-shrunk-copy">${label}</a>`;
  const source = sources.sources.find(({ name }) => label.startsWith(name));
  if (source === undefined) throw new Error(`no source for ${id}`);
  return html`<a href="${source.url}">${label}</a>`;
}

/** Some tools refuse the sender of a bank that they don't know, and get nothing right there. That isn't misreading. */
function onSenders(tools: readonly ToolInfo[]): Html {
  const picky = tools.filter(({ knownBanks }) => knownBanks !== null).length;
  const gaining = tools.flatMap((tool) => {
    const [sent, unsent] = [countsOf(tool), countsOf(tool, "withoutSender")];
    return unsent.paymentsRight > sent.paymentsRight
      ? [
          `Without the sender, ${tool.label} refuses none and gets ${unsent.paymentsRight} right instead of ${sent.paymentsRight}. `,
        ]
      : [];
  });
  const ours = summary.tools.find(({ id }) => id === "naive");
  if (ours === undefined) throw new Error("our own lines aren't in the results");
  return html`${capital(NUMBERS[picky] ?? String(picky))} of them refuse banks that they don't know. ${gaining.join("")}Our dozen lines get ${countsOf(ours).paymentsRight}.`;
}

/** How many of the banks in these messages a tool knows, if it refuses the others. */
function banksOf({ id, knownBanks }: ToolInfo): string {
  if (knownBanks === null) return "";
  const here = summary.sets.dev?.groups.all?.tools[id]?.banksHere;
  if (here === undefined) throw new Error(`the results don't say which banks ${id} knows`);
  return `; knows ${here.known} of the ${here.known + here.others} banks`;
}

const WIDTH = 288;
const HEIGHT = 10;
const ROUND = 4;

/** A bar on a line that stands for all payments. Square where it begins, round where it ends. */
function bar(part: number, whole: number): Html {
  const length = (WIDTH * part) / whole;
  const round = Math.min(ROUND, length);
  const shape = `M0 0h${length - round}q${round} 0 ${round} ${round}v${HEIGHT - 2 * round}q0 ${round} ${-round} ${round}H0z`;
  const fill = part === 0 ? "" : html`<path class="part" d="${shape}" />`;
  return html`<svg class="bar" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true"><rect class="whole" y="${HEIGHT / 2 - 0.5}" width="${WIDTH}" height="1" />${fill}</svg>`;
}

const of = (part: number, whole: number) =>
  html`<span class="count"><b>${part}</b> of ${whole}</span>`;

function rows(here: ReadonlySet<string>): Html[] {
  const all = summary.tools.map((tool) => ({ tool, ...countsOf(tool) }));
  all.sort((a, b) => b.paymentsRight - a.paymentsRight || b.right - a.right);
  const made = all.map(({ tool, paymentsRight, payments, right, messages }) => {
    const note = runsHere(tool, here) ? "in the box above" : NOT_HERE[tool.id]?.(tool);
    if (note === undefined) throw new Error(`no reason why ${tool.id} isn't here`);
    const never = tool.offered.includes("accountTail") ? "" : "; it never gives an account";
    return html`<tr>
      <th scope="row">${linkOf(tool)} <span class="note">${note}${banksOf(tool)}${never}</span></th>
      <td>${of(paymentsRight, payments)}${bar(paymentsRight, payments)}</td>
      <td>${of(right, messages)}</td>
    </tr>`;
  });
  const { payments, messages } = all[0] ?? { payments: 0, messages: 0 };
  // The same line as in the report. Without it, a tool that finds nothing looks as if it had read something.
  const nothing = html`<tr class="baseline">
      <th scope="row">Whoever answers “no payment” every time</th>
      <td>${of(0, payments)}${bar(0, payments)}</td>
      <td>${of(messages - payments, messages)}</td>
    </tr>`;
  return [...made, nothing];
}

/** The licence at the top of a packed tool, as its author wrote it. */
function licenceOf(file: string): string {
  const packed = readFileSync(join(ROOT, "src", "tools", "vendor", file), "utf8");
  const text = /^\/\*!\n([\s\S]*?)\*\//.exec(packed)?.[1];
  if (text === undefined) throw new Error(`${file} has no licence`);
  return text.replace(/^.*\n.*Do not edit\.\n\n/, "").trim();
}

const FONTS = ["anek-latin", "martian-mono"];

function fontLicence(name: string): string {
  const path = createRequire(import.meta.url).resolve(`@fontsource-variable/${name}/package.json`);
  return readFileSync(join(path, "..", "LICENSE"), "utf8").trim();
}

/** The files of other people's tools that the page holds. */
const PACKED: Record<string, string> = {
  "transaction-sms-parser": "transaction-sms-parser.js",
  omoi: "omoi-sms-parser.js",
  "indian-bank": "indian-bank-sms-parser.js",
  smsledger: "smsledger.js",
};

/** What stands in the template, and what comes in its place. */
export function outerParts(ids: readonly string[]): Record<string, string> {
  const here = new Set(ids);
  const known = summary.tools.filter((tool) => runsHere(tool, here));
  const vendored = known.filter(({ id }) => id in PACKED);
  const counts = countsOf(summary.tools[0] as ToolInfo);
  const texts = [
    ...vendored.map(({ id, label }) => [label, licenceOf(PACKED[id] ?? "")] as const),
    ...FONTS.map((name) => [name, fontLicence(name)] as const),
  ];
  const count = NUMBERS[TOOLS.length] ?? String(TOOLS.length);
  const others = NUMBERS[TOOLS.length - 1] ?? String(TOOLS.length - 1);
  const asHtml = (parts: Html[]) => html`${parts}`.text;
  return {
    rosette: rosette().text,
    all: count,
    Others: capital(others),
    others,
    most: String(Math.max(...vendored.map((tool) => countsOf(tool).paymentsRight))),
    senders: onSenders(vendored).text,
    messages: String(counts.messages),
    payments: String(counts.payments),
    labels: html`${LABELS}`.text,
    ways: String(WAYS.length),
    since: String(CLOSED_SINCE),
    rows: asHtml(rows(here)),
    credits: asHtml(
      vendored.map(
        (tool) => html`<li>${linkOf(tool)}, version ${tool.version}, ${tool.licence}</li>`,
      ),
    ),
    licences: asHtml(
      texts.map(([name, text]) => html`<h3>${name}</h3><pre tabindex="0">${text}</pre>`),
    ),
  };
}
