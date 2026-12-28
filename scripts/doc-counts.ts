/**
 * The counts that a page gives, worked out from the families. The page holds each between
 * `<!-- counts:NAME -->` and `<!-- /counts -->`, and `npm run dev-set` writes them there.
 */
import { clusterInterval, intervalRows } from "../src/core/bootstrap.ts";
import { build, DEV_SEED, type Family, PER_FAMILY } from "../src/messages/build.ts";
import { nothing } from "../src/messages/slots.ts";
import { UNNAMED_SENDER } from "../src/messages/values.ts";

const LANGS = [
  ["en", "English"],
  ["hinglish", "Hinglish"],
  ["hi", "Hindi"],
] as const;

/** A table, padded the way the formatter wants it. */
function table(rows: string[][]): string {
  const widths = (rows[0] ?? []).map((_, i) =>
    Math.max(3, ...rows.map((row) => row[i]?.length ?? 0)),
  );
  const line = (cells: string[]) =>
    `| ${cells.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join(" | ")} |`;
  const [head = [], ...body] = rows;
  return [line(head), line(widths.map((width) => "-".repeat(width))), ...body.map(line)].join("\n");
}

/** The interval of a tool that reads every message right, which depends only on the roots. */
function perfect(families: Family[]): string {
  const right = build(families, DEV_SEED).map((message) => ({ message, value: 1 }));
  const { low } = clusterInterval(intervalRows(right, "root"));
  return `${(100 * low).toFixed(1)}%`;
}

/**
 * How often the best guess from the sender alone gives the direction. A guesser can tell a phone and the
 * invented bank from the rest, and goes by the last letter otherwise.
 */
function guessedFromSender(families: Family[]): string {
  const counts = new Map<string, Map<string, number>>();
  const messages = build(families, DEV_SEED);
  for (const { sender, gold } of messages) {
    const invented = sender.startsWith("+") || sender.includes(UNNAMED_SENDER);
    const key = invented ? "invented" : sender.slice(-1);
    const group = counts.get(key) ?? new Map<string, number>();
    group.set(gold.direction, (group.get(gold.direction) ?? 0) + 1);
    counts.set(key, group);
  }
  const right = [...counts.values()].reduce((sum, group) => sum + Math.max(...group.values()), 0);
  return `${Math.round((100 * right) / messages.length)}%`;
}

const rootsOf = (families: Family[]) => new Set(families.map(({ root }) => root)).size;

export function countBlocks(families: Family[]): Record<string, string> {
  const inLangs = (...langs: string[]) => families.filter(({ lang }) => langs.includes(lang));
  const total = families.length * PER_FAMILY;
  const both = inLangs("en", "hinglish");

  const members = new Map<string, Family[]>();
  for (const family of families) {
    members.set(family.root, [...(members.get(family.root) ?? []), family]);
  }
  const shared = [...members].filter(([, group]) => group.length > 1);
  const alone = members.size - shared.length;
  const ids = (group: Family[], lang: string) =>
    group
      .filter((family) => family.lang === lang)
      .map(({ id }) => `\`${id}\``)
      .join(", ");

  return {
    messages: `[\`data/dev.jsonl\`](../data/dev.jsonl) holds ${total} invented messages in ${families.length} wordings, five of each:\n\n${table(
      [
        ["", "Payments", "Other messages"],
        ...LANGS.map(([lang, name]) => {
          const all = inLangs(lang);
          const other = all.filter(({ gold }) => gold === nothing).length;
          return [name, ...[all.length - other, other].map((n) => String(n * PER_FAMILY))];
        }),
      ],
    )}`,
    independent: `The ${families.length} wordings count as ${rootsOf(families)} independent ones. English and Hinglish together have ${rootsOf(both)}. So even a tool that reads every one of those right gets an interval of ${perfect(both)} to 100%.`,
    sender: `**Sender endings follow one strict rule, so they hint at the direction:** guessing from the sender alone gets it right for ${guessedFromSender(families)} of messages. Results without a sender show how much a tool relies on it.`,
    roots: `${table([
      ["Root", ...LANGS.map(([, name]) => name)],
      ...shared.map(([root, group]) => [`\`${root}\``, ...LANGS.map(([lang]) => ids(group, lang))]),
    ])}\n\nThe other ${alone} families each have a root of their own.\n\n${table([
      ["Messages", "Families", "Roots"],
      ...[
        ...LANGS.map(([lang, name]) => [name, inLangs(lang)] as const),
        ["English and Hinglish", both] as const,
        ["All", families] as const,
      ].map(([name, group]) => [name, String(group.length), String(rootsOf(group))]),
    ])}`,
  };
}

/** The page with every block of one kind filled in. Fails for a block that nobody knows. */
export function withBlocks(page: string, blocks: Record<string, string>, kind: string): string {
  return page.replace(
    new RegExp(`(<!-- ${kind}:(\\w+) -->\\n)[\\s\\S]*?(\\n<!-- /${kind} -->)`, "g"),
    (_, start: string, name: string, end: string) => {
      const block = blocks[name];
      if (block === undefined) throw new Error(`no ${kind} are called "${name}"`);
      return `${start}\n${block}\n${end}`;
    },
  );
}

export const withCounts = (page: string, blocks: Record<string, string>): string =>
  withBlocks(page, blocks, "counts");
