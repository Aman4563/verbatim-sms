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
    ["a small model", "# Phi-4 reads SMS\n\nText."],
    ["an Indian model", "# Sarvam\n\nText."],
    ["an encoder", "# One\n\nBuilt on mmBERT-small."],
    ["a published SMS model", "# IndicFin-Edge on a phone\n\nText."],
  ])("a model brand is rejected in: %s", (_, text) => {
    expect(check(text)).toHaveLength(1);
  });

  test.each([
    ["later text", "# One\n\nText.\n\nQwen is in the table."],
    ["H4", "# One\n\nText.\n\n#### Qwen\n"],
    ["a code block", "# One\n\n```\n# Qwen\n```\n\nText."],
    ["other words", "# Maxair, Philip and the llamas\n\nText."],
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
    "the most accurate parser",
    "India's #1 parser",
    "India's most popular SMS parser",
    "Most accurate parser",
    "the No. 1 benchmark",
    "The first, and only, benchmark",
    "the fastest SMS parser",
    "the best parser in India",
    "the best parser on the market",
    "the only parser in this table",
    "The best tool for Indian SMS",
    "the first tool to read Hindi SMS",
    "the only parser that reads Hindi",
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
    "The best parser in this table scored 71%.",
    "The best parser here is wrong on 3 of 10 messages.",
    "The most accurate parser we tested got 71%.",
    "We only benchmark open tools.",
    "The only parsers that report an account are rules.",
    "The best tool in this table scored 71%.",
    "It can only benchmark open tools.",
    "Most parsers miss the name.",
    "Most Indian bank SMS parsers miss the name.",
    "First, parsers read the amount.",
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
    "reviewed by hand",
    "verified by a person",
    "human-reviewed",
    "not only hand-checked",
    "not generated but hand-checked",
  ])("%s needs checked labels", (claim) => {
    const text = `# One\n\nThese are ${claim}.`;
    expect(checkPublicText("README.md", text, "generated")).toHaveLength(1);
    expect(checkPublicText("README.md", text, "partly")).toHaveLength(1);
    expect(checkPublicText("README.md", text, "checked")).toEqual([]);
  });

  test.each([
    "Labels generated together with the messages, not yet checked by a person.",
    "The labels are not hand-checked.",
    "The labels aren't hand-checked.",
    "The labels have not been reviewed by hand.",
    "The labels were never fully human-checked.",
  ])("honest wording passes: %s", (honest) => {
    expect(check(`# One\n\n${honest}`)).toEqual([]);
  });

  test("a whole claim about labels is caught", () => {
    expect(check("# One\n\nEvery label was reviewed by hand.")).toHaveLength(1);
  });
});

describe("package.json", () => {
  const describing = (description: string) => JSON.stringify({ name: "x", description });

  test("its description is checked like a page's opening", () => {
    expect(check(describing("The best parser"), "package.json")).toHaveLength(1);
    expect(check(describing("Built with Qwen"), "package.json")).toHaveLength(1);
    expect(check(describing("Hand-checked"), "package.json")).toHaveLength(1);
    expect(check(describing("Reads bank SMS"), "package.json")).toEqual([]);
    expect(check("{}", "package.json")).toEqual([]);
  });

  test("the rest of it is not prose", () => {
    const text = JSON.stringify({ scripts: { "task-2": "x" }, description: "Fine" });
    expect(check(text, "package.json")).toEqual([]);
  });
});
