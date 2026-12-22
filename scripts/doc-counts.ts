/**
 * The counts that the pages give, worked out from the families. A page holds each between
 * `<!-- counts:NAME -->` and `<!-- /counts -->`, and `npm run dev-set` writes them there.
 */
import { type Family, PER_FAMILY } from "../src/messages/build.ts";
import { nothing } from "../src/messages/slots.ts";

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
    messages: `[\`data/dev.jsonl\`](data/dev.jsonl) holds ${total} invented messages in ${families.length} wordings, five of each:\n\n${table(
      [
        ["", "Payments", "Other messages"],
        ...LANGS.map(([lang, name]) => {
          const all = inLangs(lang);
          const other = all.filter(({ gold }) => gold === nothing).length;
          return [name, ...[all.length - other, other].map((n) => String(n * PER_FAMILY))];
        }),
      ],
    )}`,
    independent: `The ${families.length} wordings count as ${rootsOf(families)} independent ones. English and Hinglish together have ${rootsOf(both)}.`,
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

/** The page with every block filled in. Fails for a block that nobody knows. */
export function withCounts(page: string, blocks: Record<string, string>): string {
  return page.replace(
    /(<!-- counts:(\w+) -->\n)[\s\S]*?(\n<!-- \/counts -->)/g,
    (_, start: string, name: string, end: string) => {
      const block = blocks[name];
      if (block === undefined) throw new Error(`no counts are called "${name}"`);
      return `${start}\n${block}\n${end}`;
    },
  );
}
