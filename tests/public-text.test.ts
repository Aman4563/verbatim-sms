import { describe, expect, test } from "vitest";
import { checkPublicText } from "../scripts/public-text.ts";

const check = (text: string, path = "README.md") => checkPublicText(path, text, "generated");

describe("public text", () => {
  test.each([
    ["H1", "# Reading SMS with Qwen3.5\n\nText."],
    ["H2", "# One\n\nText.\n\n## Claude\n"],
    ["H3", "# One\n\nText.\n\n### gemma4:e4b\n"],
    ["HTML heading", '<h1 align="center">\nGPT-5\n</h1>\n\nText.'],
    ["underlined heading", "Llama\n===\n\nText."],
    ["first paragraph", "# One\n\nRuns on\nDeepSeek.\n\nMore."],
    [
      "first paragraph after a badge and a quote",
      "# One\n\n![CI](b.svg)\n\n> Status\n\nBy OpenAI.",
    ],
    ["a published SMS model", "# IndicFin-Edge on a phone\n\nText."],
  ])("a model brand is rejected in: %s", (_, text) => {
    expect(check(text)).toHaveLength(1);
  });

  test.each([
    ["later text", "# One\n\nText.\n\nQwen is in the table."],
    ["H4", "# One\n\nText.\n\n#### Qwen\n"],
    ["a code block", "# One\n\n```\n# Qwen\n```\n\nText."],
    ["other words", "# Maxair and the llamas\n\nText."],
  ])("a model brand is allowed in: %s", (_, text) => {
    expect(check(text)).toEqual([]);
  });

  test("code may name a model", () => {
    expect(check("// Qwen", "src/a.ts")).toEqual([]);
  });

  test.each([
    "the first parser",
    "The best benchmark",
    "the only reader",
    "the first open Indian bank SMS parser",
    "first-ever\nbenchmark",
    "the best-in-class SMS-parser",
    "the **best** parser",
    "the best and fastest parsers",
    "state-of-the-art",
  ])("a claim is rejected: %s", (claim) => {
    expect(check(`# One\n\n${claim}`)).toHaveLength(1);
  });

  test("a claim wrapped inside a code comment is rejected", () => {
    expect(check("/**\n * The first\n * benchmark.\n */", "src/a.ts")).toHaveLength(1);
    expect(check("// The best\n// parser", "src/a.ts")).toHaveLength(1);
  });

  test.each([
    "First, the parser reads it.",
    "First run the benchmark.",
    "The first number after the rupee sign. A parser reads it.",
    "The benchmark comes first.",
  ])("ordinary wording passes: %s", (text) => {
    expect(check(`# One\n\n${text}`)).toEqual([]);
  });

  test.each([
    "Milestone two",
    "see the ruling",
    "Task 3 adds it",
    "tasks 3-4",
    "task-2",
    "task_2",
    "docs/sdd/x",
    "docs/plans/x",
  ])("an internal reference is rejected: %s", (text) => {
    expect(check(`# One\n\n${text}`)).toHaveLength(1);
    expect(check(`// ${text}`, "src/a.ts")).toHaveLength(1);
  });

  test("the plain word task passes", () => {
    expect(check("# One\n\nEach task has tests; 1,140 tasks. Scheduling.")).toEqual([]);
  });

  test.each(["a scam detector", "Scam-detectors", "scam\ndetector"])("%s is rejected", (text) => {
    expect(check(`# One\n\n${text}`)).toHaveLength(1);
  });

  test("a problem names the file and line", () => {
    expect(check("# One\n\nText.\n\nTask 3.")[0]).toMatch(/^README\.md:5: /);
  });
});

describe("unearned claims", () => {
  test.each([
    "hand-checked",
    "Hand checked",
    "human-checked",
    "verified\nlabels",
    "checked by hand",
    "manually verified",
  ])("%s needs checked labels", (claim) => {
    const text = `# One\n\nThese are ${claim}.`;
    expect(checkPublicText("README.md", text, "generated")).toHaveLength(1);
    expect(checkPublicText("README.md", text, "partly")).toHaveLength(1);
    expect(checkPublicText("README.md", text, "checked")).toEqual([]);
  });

  test("the honest wording passes", () => {
    const honest = "Labels generated together with the messages, not yet checked by a person.";
    expect(check(`# One\n\n${honest}`)).toEqual([]);
  });
});
