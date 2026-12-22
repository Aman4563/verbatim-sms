/**
 * Fail if public text claims too much, names a model brand in a headline, or refers to private
 * planning notes.
 *
 * Usage: node scripts/public-text.ts
 */
import { extname } from "node:path";
import { lineOf, publicFiles, report } from "./files.ts";

/** How far a person has checked the labels. "generated" means nobody has. */
export type LabelStatus = "generated" | "partly" | "checked";

const LABEL_STATUS: LabelStatus = "generated";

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
  /(?<![a-z])(GPT|ChatGPT|OpenAI|Claude|Anthropic|Gemini|Gemma|Grok|xAI|Llama|Mistral|Qwen|DeepSeek|altslate|IndicFin|PaisaParse|FinnAI)(?![a-z])/gi;

// Up to five words may stand between "first" and "parser", unless one of them starts a new phrase,
// as in "first run the benchmark".
const BETWEEN =
  "(?:(?!(?:the|a|an|this|that|these|those|each|every|our|your|is|are|was|were|when|if|how)\\b)[\\w'’/-]+\\s+){0,5}";
const PHRASES: { reason: string; pattern: RegExp }[] = [
  {
    reason: "claims too much",
    pattern: new RegExp(
      `\\b(?:first|best|only)(?:-\\w+)*\\s+${BETWEEN}(?:[\\w-]+-)?(?:parsers?|benchmarks?|readers?)\\b|\\bstate[-\\s]+of[-\\s]+the[-\\s]+art\\b`,
      "gi",
    ),
  },
  { reason: "is not what this project does", pattern: /\bscam[-\s]+detectors?\b/gi },
  {
    reason: "refers to private notes",
    pattern: /\b(?:milestones?|rulings?)\b|\btasks?[-_\s]*#?\s*\d+|\bdocs\/(?:sdd|plans)\b/gi,
  },
];
const UNEARNED = {
  reason: "needs labels that a person has checked",
  pattern:
    /\b(?:hand|human|manually)[-\s]+(?:checked|verified|labell?ed)\b|\bverified\s+labels?\b|\bchecked\s+by\s+hand\b/gi,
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

if (import.meta.main) {
  const files = publicFiles().filter(({ path }) => PROSE.has(extname(path)) && !EXEMPT.has(path));
  const problems = files.flatMap(({ path, text }) => checkPublicText(path, text, LABEL_STATUS));
  report("public-text", files.length, problems);
}
