/** Writes HTML from data. Every value is escaped, unless it was made here. */

export class Html {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

const escaped = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");

type Value = string | number | Html | Html[];

const asText = (value: Value): string => {
  if (Array.isArray(value)) return value.map(({ text }) => text).join("\n");
  return value instanceof Html ? value.text : escaped(String(value));
};

export const html = (parts: TemplateStringsArray, ...values: Value[]): Html =>
  new Html(parts.map((part, at) => part + asText(values[at] ?? "")).join(""));
