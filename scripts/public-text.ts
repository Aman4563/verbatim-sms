/**
 * Fail if public text claims too much, names a model brand in a headline, or refers to private
 * planning notes.
 *
 * Usage: node scripts/public-text.ts
 */
import { execFileSync } from "node:child_process";
import { basename, extname } from "node:path";
import { type LabelState, labelStatus } from "../src/check/status.ts";
import { lineOf, publicFiles, report } from "./files.ts";

/** How far a person has checked the labels. "generated" means nobody has. */
export type LabelStatus = LabelState;

// JSON is data, not prose. An empty extension covers LICENSE, dotfiles and Git hooks.
const PROSE = new Set(
  ["", ".md", ".txt", ".ts", ".tsx", ".js", ".mjs", ".html", ".css", ".yml", ".yaml"].concat([
    ".toml",
    ".py",
    ".kts",
    ".kt",
    ".sh",
  ]),
);
// These two spell out the phrases that they look for.
const EXEMPT = new Set(["scripts/public-text.ts", "tests/public-text.test.ts"]);

// Digits may follow a name, as in "Qwen3.5" or "gemma4:e4b". Letters may not.
const BRAND =
  /(?<![a-z])(GPT|ChatGPT|OpenAI|Claude|Anthropic|Gemini|Gemma|Grok|xAI|Llama|Mistral|Qwen|DeepSeek|altslate|IndicFin|PaisaParse|FinnAI|Phi|Sarvam|(?:mm|distil|ro|mobile|tiny|indic)?BERT(?:a)?)(?![a-z])/gi;

// Up to five words may stand between "first" and "parser", unless one of them starts a new phrase,
// as in "first run the benchmark".
const BETWEEN =
  "(?:(?!(?:the|a|an|this|that|these|those|each|every|our|your|is|are|was|were|when|if|how)\\b)[\\w'’/-]+\\s+){0,5}";
const THING = "(?:[\\w-]+-)?(?:parsers?|benchmarks?|readers?|tools?)\\b";
// "The only parsers that report an account" picks some out. "The only parser that" praises one.
const PICKS_OUT = "(?!(?<=s)\\s+(?:that|which)\\b)";
// "The best parser in this table" reports a result. "The best parser" and "in India" claim more.
const REPORTS =
  "(?!\\s+(?:here|we\\s+(?:tested|ran|measured)|in\\s+(?:this|the|each|our)\\s+(?:table|test|comparison|chart|list)|on\\s+(?:this|these|each|our)\\b))";
const PHRASES: { reason: string; pattern: RegExp }[] = [
  {
    reason: "claims too much",
    pattern: new RegExp(
      [
        `\\bfirst(?:-\\w+)*(?:,?\\s+and\\s+only,?)?\\s+${BETWEEN}${THING}`,
        // "We only benchmark open tools" uses the word as a verb.
        `(?<!\\b(?:we|they|i|you|it|to|will|can|should|must|does|do)\\s+)\\bonly\\s+${BETWEEN}${THING}${PICKS_OUT}`,
        `\\b(?:best|fastest|leading|smartest|(?<=\\bthe\\s+|['\u2019]s\\s+)most\\s+\\w+|most\\s+(?:accurate|advanced|complete|precise|reliable|trusted))(?:-\\w+)*\\s+${BETWEEN}${THING}${REPORTS}`,
        `(?:#\\s*|\\b(?:no\\.?|number)[\\s-]*)(?:1|one)\\s+${BETWEEN}${THING}`,
        "\\bstate[-\\s]+of[-\\s]+the[-\\s]+art\\b",
      ].join("|"),
      "gi",
    ),
  },
  { reason: "is not what this project does", pattern: /\bscam[-\s]+detectors?\b/gi },
  {
    reason: "refers to private notes",
    pattern: /\b(?:milestones?|rulings?)\b|\btasks?[-_\s]*#?\s*\d+|\bdocs\/(?:sdd|plans)\b/gi,
  },
];
const CHECKED = "(?:checked|verified|reviewed|confirmed|corrected|annotated|labell?ed)";
const UNEARNED = {
  reason: "needs labels that a person has checked",
  // "Not hand-checked" and "not yet checked by a person" are honest. "Not only hand-checked" isn't.
  pattern: new RegExp(
    `(?<!(?:\\b(?:not|never)|n['\u2019]t)\\s+(?:(?:yet|been|be|fully|all)\\s+){0,3})(?:\\b(?:hand|human|manually)[-\\s]+${CHECKED}\\b|\\bverified\\s+labels?\\b|\\b${CHECKED}\\s+by\\s+(?:hand|humans?|people|experts?|an?\\s+(?:person|human|expert))\\b)`,
    "gi",
  ),
};

/** False for a quote, and for a paragraph with nothing in it but badges or other images. */
function isProse(paragraph: string): boolean {
  if (paragraph.trimStart().startsWith(">")) return false;
  const words = paragraph
    .replace(/!\[[^\]]*\](\([^)]*\)|\[[^\]]*\])|<[^>]*>/g, "")
    .replace(/\[\s*\](\([^)]*\)|\[[^\]]*\])/g, "");
  return /[\p{L}\p{N}]/u.test(words);
}

/** The level 1 to 3 headings, in Markdown or HTML, and the first paragraph of prose. */
function headline(page: string): string[] {
  const html = /<h([1-6])\b[^>]*>(.*?)<\/h\1\s*>/gis;
  const text = page
    .replace(/<!--.*?-->/gs, "")
    .replace(/^ {0,3}(```|~~~).*?^ {0,3}\1[`~]*[ \t]*$/gms, "");
  const headings = [...text.matchAll(html)].filter((m) => Number(m[1]) <= 3).map((m) => m[2] ?? "");
  const paragraphs: string[] = [];
  let current: string[] = [];
  for (const line of [...text.replace(html, "\n\n").split(/\r?\n/), ""]) {
    const level = /^ {0,3}(#{1,6})(?:\s|$)/.exec(line)?.[1]?.length;
    const underline = /^ {0,3}(=+|-+)\s*$/.test(line);
    if (underline && current.length > 0 && !current[0]?.trimStart().startsWith(">")) {
      headings.push(current.join("\n"));
      current = [];
    } else if (level !== undefined || underline || line.trim() === "") {
      paragraphs.push(current.join("\n"));
      current = [];
      if (level !== undefined && level <= 3) headings.push(line);
    } else {
      current.push(line);
    }
  }
  return [...headings, paragraphs.find(isProse) ?? ""];
}

/** One line per problem, with the file and line where a phrase starts. */
export function checkPublicText(path: string, text: string, status: LabelStatus): string[] {
  if (basename(path) === "package.json") {
    // Package sites show the description as the page's opening.
    const { description = "" } = JSON.parse(text) as { description?: string };
    return checkPublicText(`${path}#description.md`, description, status);
  }
  const isPage = [".md", ".html"].includes(extname(path));
  // Drop comment and list markers, so that a phrase wrapped over two lines is still found.
  let plain = text.replace(/^[ \t]*(?:\/\/+|\/\*+|\*+|#+|>+)/gm, "");
  if (isPage) plain = plain.replace(/[*_`]+(?=\w)|(?<=\w)[*_`]+/g, (m) => (m === "_" ? m : ""));

  const phrases = status === "checked" ? PHRASES : [...PHRASES, UNEARNED];
  const found = phrases.flatMap(({ reason, pattern }) =>
    [...plain.matchAll(pattern)].map(
      (m) => `${path}:${lineOf(plain, m.index)}: "${m[0].replace(/\s+/g, " ")}" ${reason}`,
    ),
  );
  if (!isPage) return found;
  const brands = headline(text).flatMap((part) => [...part.matchAll(BRAND)].map((m) => m[0]));
  return [
    ...found,
    ...brands.map((brand) => `${path}: "${brand}" is a model brand in a heading or the opening`),
  ];
}

const isChecked = (path: string) =>
  (PROSE.has(extname(path)) || basename(path) === "package.json") && !EXEMPT.has(path);

if (import.meta.main) {
  // The answers of the repository that is checked, which may be another one than this.
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  }).trimEnd();
  const { state } = labelStatus("dev", { root });
  const files = publicFiles().filter(({ path }) => isChecked(path));
  const problems = files.flatMap(({ path, text }) => checkPublicText(path, text, state));
  report("public-text", files.length, problems);
}
