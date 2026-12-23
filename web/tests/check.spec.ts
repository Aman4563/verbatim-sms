/** The page where somebody goes through the labels, used as a person would. */
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test as base, expect, type Page } from "@playwright/test";
import { appendLines, readLines } from "../../src/check/log.ts";
import { isHindi, nextItem, screens } from "../../src/check/queue.ts";
import { type Running, startServer } from "../../src/check/server.ts";
import { giveAnswer, keyOf, replay } from "../../src/check/session.ts";
import type { Check, Line, ToCheck } from "../../src/check/types.ts";
import { DEV_SEED } from "../../src/messages/build.ts";
import { DEV_FAMILIES } from "../../src/messages/families/dev/index.ts";

const source = { families: DEV_FAMILIES, seed: DEV_SEED };
const all = screens(source);
const CACHE = join(import.meta.dirname, "..", "..", ".cache");

interface Opened {
  server: Running;
  answers: () => Check[];
}
/** The page with a folder of its own for the answers. Fails if anything is asked of another address. */
const test = base.extend<{ opened: Opened; earlier: { lines: Line[] } }>({
  /** Answers from before the page is opened. */
  earlier: [{ lines: [] }, { option: true }],
  // Always started, also for a test that never looks at the answers.
  opened: [
    async ({ page, earlier }, use) => {
      mkdirSync(CACHE, { recursive: true });
      const folder = mkdtempSync(join(CACHE, "check-page-"));
      appendLines(join(folder, "dev.checks.jsonl"), earlier.lines);
      const server = await startServer("dev", { folder });
      const problems: string[] = [];
      page.on("request", (request) => {
        if (!/^data:/.test(request.url()) && !request.url().startsWith(`${server.url}/`))
          problems.push(request.url());
      });
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => {
        if (/Content Security Policy/i.test(message.text())) problems.push(message.text());
      });
      await page.goto(server.url);
      await use({
        server,
        answers: () =>
          readLines(join(folder, "dev.checks.jsonl")).filter(
            (line) => "messageId" in line,
          ) as Check[],
      });
      expect(problems).toEqual([]);
      await server.close();
      rmSync(folder, { recursive: true });
    },
    { auto: true },
  ],
});

const text = (page: Page) => page.locator(".text").first();
const said = (page: Page) => page.locator(".said");
/** Longer than the page ignores a key for after a new message. */
const look = (page: Page) => page.waitForTimeout(400);

async function begin(page: Page) {
  await expect(page.locator("h1")).toBeVisible();
  await look(page);
  await page.keyboard.press("Enter");
  await expect(text(page)).toHaveText(all[0]?.text ?? "");
}
/** Answer right up to the message at `index`, by keyboard. */
async function goTo(page: Page, index: number) {
  for (let i = 0; i < index; i += 1) {
    await expect(text(page)).toHaveText(all[i]?.text ?? "");
    await look(page);
    await page.keyboard.press("Enter");
    if (i === 24) {
      await look(page);
      await page.keyboard.press("Enter");
    }
  }
  await expect(text(page)).toHaveText(all[index]?.text ?? "");
}

test("keyboard only: 25 messages, an undo, the sender, and the end of the block", async ({
  page,
  opened,
}) => {
  await expect(page.locator("main")).toContainText("wrong on purpose");
  await begin(page);
  for (let i = 0; i < 25; i += 1) {
    await expect(text(page)).toHaveText(all[i]?.text ?? "");
    await expect(page.locator("main")).not.toContainText(/on purpose|planted|mistake/i);
    await look(page);
    if (i === 3) {
      await page.keyboard.press("s");
      await expect(page.locator(".sender")).toHaveText(`From ${all[3]?.sender}`);
    }
    if (i === 5) {
      await page.keyboard.press("z");
      await expect(text(page)).toHaveText(all[4]?.text ?? "");
      await look(page);
      await page.keyboard.press("u");
      await expect(text(page)).toHaveText(all[5]?.text ?? "");
      await look(page);
    }
    await page.keyboard.press("Enter");
  }
  await expect(page.locator("h1")).toHaveText("Block 1 is done");
  // The one marked unsure would count as caught.
  const missed = all.slice(0, 25).filter((message, i) => message.planted && i !== 4);
  await expect(page.locator(".missed")).toHaveCount(missed.length);
  const verdicts = opened.answers().map(({ verdict }) => verdict);
  expect(verdicts).toHaveLength(26);
  expect(verdicts.filter((verdict) => verdict === "unsure")).toHaveLength(1);
  await look(page);
  await page.keyboard.press("Enter");
  await expect(text(page)).toHaveText(all[25]?.text ?? "");
});

test("a planted label is put right with keys alone", async ({ page, opened }) => {
  const index = all.findIndex((message) => message.planted);
  const { planted, text: message, gold } = all[index] as ToCheck;
  await begin(page);
  await goTo(page, index);
  await look(page);
  await page.keyboard.press("e");
  // Whatever is wrong, these keys reach it: the direction, then each field from its first choice.
  const right = planted?.right;
  if (right === undefined) throw new Error("no right label");
  const direction = { debit: "1", credit: "2", none: "3" }[right.direction];
  await page.keyboard.press(direction);
  if (right.direction !== "none") {
    const reach = async (key: string, places: { start: number; end: number }[] = [], had = 0) => {
      await page.keyboard.press(key);
      for (let i = 0; i < had; i += 1) await page.keyboard.press("Backspace");
      for (const [i, { start, end }] of places.entries()) {
        if (i > 0) await page.keyboard.press("+");
        const picked = page.locator(".picked");
        const wanted = message.slice(start, end);
        for (let step = 0; step < 40; step += 1) {
          await page.keyboard.press("ArrowRight");
          const now = (await picked.textContent()) ?? "";
          if (wanted.startsWith(now)) break;
        }
        for (let step = 0; step < 8 && (await picked.textContent()) !== wanted; step += 1)
          await page.keyboard.press("Shift+ArrowRight");
        await expect(picked).toHaveText(wanted);
      }
    };
    await reach("a", right.spans.amountPaise, gold.amountPaise === null ? 0 : 1);
    await reach("c", right.spans.accountTail, gold.spans.accountTail?.length);
    await reach("n", right.spans.counterparty, gold.spans.counterparty?.length);
  }
  await page.keyboard.press("Enter");
  await expect(text(page)).toHaveText(all[index + 1]?.text ?? "");
  const last = opened.answers().at(-1);
  expect(last?.verdict).toBe("fixed");
  expect(last?.fix).toMatchObject({
    direction: right.direction,
    amountPaise: right.amountPaise,
    accountTail: right.accountTail,
    counterparty: right.counterparty,
  });
});

test("a fix that breaks the guide is refused with its reason, and Esc leaves the label alone", async ({
  page,
  opened,
}) => {
  await begin(page);
  const before = await said(page).textContent();
  await look(page);
  await page.keyboard.press("e");
  await page.keyboard.press("Enter");
  await expect(page.locator(".problem")).toContainText("as it was");
  await page.keyboard.press("Escape");
  await expect(said(page)).toHaveText(before ?? "");
  expect(opened.answers()).toEqual([]);
});

test("a held key or a double press answers one message only", async ({ page, opened }) => {
  await begin(page);
  await look(page);
  for (let i = 0; i < 20; i += 1) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(text(page)).toHaveText(all[1]?.text ?? "");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(100);
  expect(opened.answers()).toHaveLength(1);
});

test("a key that stays down answers nothing more, however long", async ({ page, opened }) => {
  await begin(page);
  await look(page);
  await page.keyboard.down("Enter");
  await expect(text(page)).toHaveText(all[1]?.text ?? "");
  for (let i = 0; i < 3; i += 1) {
    await look(page);
    await page.keyboard.down("Enter");
  }
  await page.keyboard.up("Enter");
  await expect(text(page)).toHaveText(all[1]?.text ?? "");
  expect(opened.answers()).toHaveLength(1);
});

test("Z at the end of a block takes the last answer back", async ({ page }) => {
  await begin(page);
  await goTo(page, 24);
  await look(page);
  await page.keyboard.press("Enter");
  await expect(page.locator("h1")).toHaveText("Block 1 is done");
  await look(page);
  await page.keyboard.press("z");
  const last = all.slice(0, 25).findLast((message) => !message.planted);
  await expect(text(page)).toHaveText(last?.text ?? "");
});

test("Enter presses the button that has the focus", async ({ page, opened }) => {
  await begin(page);
  await look(page);
  await page.getByRole("button", { name: "Unsure" }).focus();
  await page.keyboard.press("Enter");
  await expect(text(page)).toHaveText(all[1]?.text ?? "");
  expect(opened.answers().map(({ verdict }) => verdict)).toEqual(["unsure"]);
  await look(page);
  await page.keyboard.press("e");
  await page.getByRole("button", { name: "Cancel" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toHaveClass("read");
  expect(opened.answers()).toHaveLength(1);
});

test("the keys work while the keyboard is set to Hindi", async ({ page, opened }) => {
  await begin(page);
  await look(page);
  const press = (key: string, code: string) =>
    page.evaluate(
      `document.body.dispatchEvent(new KeyboardEvent("keydown", ${JSON.stringify({ key, code, bubbles: true })}))`,
    );
  await press("ा", "KeyE");
  await expect(page.locator("main")).toHaveClass("edit");
  await press("ल", "KeyN");
  await expect(page.locator(".field.active")).toContainText("Name");
  await press("३", "Digit3");
  await expect(page.locator(".field.active .on")).toContainText("Not a payment");
  await press("Escape", "Escape");
  await press("ह", "KeyU");
  await expect(text(page)).toHaveText(all[1]?.text ?? "");
  expect(opened.answers().map(({ verdict }) => verdict)).toEqual(["unsure"]);
});

test("an old tab saves nothing, says so, and catches up", async ({ page, opened, context }) => {
  await begin(page);
  const other = await context.newPage();
  await other.goto(opened.server.url);
  await begin(other);
  await look(other);
  await other.keyboard.press("u");
  await expect(text(other)).toHaveText(all[1]?.text ?? "");
  await page.keyboard.press("Enter");
  await expect(page.locator("#status")).toContainText("out of date");
  await expect(text(page)).toHaveText(all[1]?.text ?? "");
  expect(opened.answers().map(({ verdict }) => verdict)).toEqual(["unsure"]);
  await look(page);
  await page.keyboard.press("Enter");
  await expect(text(page)).toHaveText(all[2]?.text ?? "");
  await expect(page.locator("#status")).toHaveText("");
});

test("a balance as the amount needs a second Enter", async ({ page, opened }) => {
  const index = all.findIndex(({ text: t, gold }) => gold.amountPaise !== null && /\bbal/i.test(t));
  await begin(page);
  await goTo(page, index);
  await look(page);
  await page.keyboard.press("e");
  await page.keyboard.press("a");
  // The balance is the last amount in the message.
  for (let i = 0; i < 6; i += 1) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page.locator(".problem")).toContainText("press Enter again");
  expect(opened.answers()).toHaveLength(index);
  // Another number needs a warning and a second Enter of its own.
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".problem")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page.locator(".problem")).toContainText("no currency sign");
  expect(opened.answers()).toHaveLength(index);
  await page.keyboard.press("Enter");
  await expect(text(page)).toHaveText(all[index + 1]?.text ?? "");
  expect(opened.answers().at(-1)?.verdict).toBe("fixed");
});

test("the browser is asked not to translate the messages", async ({ page }) => {
  await expect(page.locator("html")).toHaveAttribute("translate", "no");
});

test("a reload goes on at the same message", async ({ page }) => {
  await begin(page);
  await goTo(page, 3);
  await page.reload();
  await expect(page.locator("h1")).toHaveText("Welcome back");
  await look(page);
  await page.keyboard.press("Enter");
  await expect(text(page)).toHaveText(all[3]?.text ?? "");
});

test("if the program stops, the page says so and stays where it is", async ({ page, opened }) => {
  await begin(page);
  await look(page);
  await opened.server.close();
  await page.keyboard.press("Enter");
  await expect(page.locator("#status")).toContainText("may not be saved");
  await expect(text(page)).toHaveText(all[0]?.text ?? "");
  expect(opened.answers()).toEqual([]);
});

test("the mouse works too", async ({ page, opened }) => {
  await begin(page);
  await look(page);
  await page.getByRole("button", { name: "Right" }).click();
  await expect(text(page)).toHaveText(all[1]?.text ?? "");
  expect(opened.answers()).toHaveLength(1);
});

for (const width of [1440, 390]) {
  test(`nothing is wider than the window at ${width}`, async ({ page, opened }) => {
    await page.setViewportSize({ width, height: 844 });
    await begin(page);
    for (let i = 0; i < 12; i += 1) {
      const over = await page.evaluate<number>(
        "document.documentElement.scrollWidth - document.documentElement.clientWidth",
      );
      expect(over).toBeLessThanOrEqual(0);
      await look(page);
      await page.keyboard.press("Enter");
      await expect.poll(() => opened.answers().length).toBe(i + 1);
    }
  });
}

/** A reader who misses every mistake outside Hindi. Stops with `left` messages to go, or at the repeat. */
function careless(left: number | "repeat"): Line[] {
  const log: Line[] = [];
  for (;;) {
    const { messages, checks } = replay(source, log);
    const item = nextItem(messages, checks);
    if (item === null || messages.length - checks.length === left) return log;
    if (left === "repeat" && item.message.repeat) return log;
    const verdict = isHindi(item.message) && item.message.planted ? "unsure" : "right";
    const added = giveAnswer(source, log, { key: keyOf(item), verdict, seconds: 5 }, "2026-12-23");
    if (!Array.isArray(added)) throw new Error("refused");
    log.push(...added);
  }
}

test.describe("blocks that come again", () => {
  const log = careless("repeat");
  const { messages } = replay(source, log);
  const again = messages.filter(({ repeat }) => repeat);
  const [fixed, unsure] = again.filter(
    ({ planted, gold }) => !planted && gold.direction !== "none",
  );
  // Two of the first answers were a fix and an unsure.
  const lines = log.map((line): Line => {
    if (!("messageId" in line)) return line;
    if (line.messageId === unsure?.id) return { ...line, verdict: "unsure" };
    if (line.messageId !== fixed?.id) return line;
    return { ...line, verdict: "fixed", fix: { ...fixed.gold, amountPaise: 12_300 } };
  });
  test.use({ earlier: { lines } });

  test("show the earlier fix and unsure answer, and Enter keeps the fix", async ({
    page,
    opened,
  }) => {
    await expect(page.locator("main")).toContainText("come again, once");
    await look(page);
    await page.keyboard.press("Enter");
    await expect(page.locator(".top")).toContainText("Repeat block 1 of");
    for (const message of again.slice(0, again.indexOf(unsure as ToCheck) + 1)) {
      await expect(text(page)).toHaveText(message.text);
      const note = page.locator(".before");
      if (message === fixed) {
        await expect(note).toContainText("You fixed this label");
        await expect(said(page)).toContainText("Rs 123");
      } else if (message === unsure) await expect(note).toContainText("You were unsure");
      else await expect(note).toHaveCount(0);
      await look(page);
      await page.keyboard.press("Enter");
    }
    await expect.poll(() => opened.answers().at(-1)?.messageId).toBe(unsure?.id);
    const kept = opened.answers().find((c) => c.repeat && c.messageId === fixed?.id);
    expect(kept).toMatchObject({ verdict: "fixed", fix: { amountPaise: 12_300 } });
  });
});

test.describe("a check that falls short", () => {
  test.use({ earlier: { lines: careless(1) } });
  test("says plainly that it is finished and didn't reach the bar", async ({ page }) => {
    await expect(page.locator("h1")).toHaveText("Welcome back");
    for (let i = 0; i < 3; i += 1) {
      await look(page);
      await page.keyboard.press("Enter");
    }
    await expect(page.locator("h1")).toContainText("didn't reach the bar");
    await expect(page.locator("main")).not.toContainText("All done");
    await expect(page.locator("main")).toContainText("in the repeat");
    await expect(page.locator("main")).toContainText(
      "Only 2 mistakes were planted here, so this is a weak test.",
    );
  });
});
