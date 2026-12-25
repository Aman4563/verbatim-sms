/** The page as people use it, in every browser. What can get out of it is in lock.spec.ts. */
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type { Summary } from "../../src/bench/report.ts";
import type { FieldResult } from "../../src/core/score.ts";
import type { ToolInput } from "../../src/core/tool.ts";
import { FIELDS, type Field, type Message, type Reading } from "../../src/core/types.ts";
import { tools } from "../../src/tools/registry.ts";
import { CLOSED_SINCE } from "../chromium.ts";
import { agreementOn } from "../frame/agree.ts";
import { pickSamples } from "../samples.ts";
import { type Case, type Demo, expect, goTo, test } from "./open.ts";

const ROOT = new URL("../../", import.meta.url);
const linesOf = <Row>(path: string): Row[] =>
  readFileSync(new URL(path, ROOT), "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as Row);
const SAMPLES = pickSamples(linesOf<Message>("data/dev.jsonl"));
const summary = JSON.parse(readFileSync(new URL("results/summary.json", ROOT), "utf8")) as Summary;
/** By the benchmark's own list. A tool without one reads everything. */
const knowsBank = (tool: string, bank: string) =>
  summary.tools.find(({ id }) => id === tool)?.knownBanks?.includes(bank) ?? true;
/** In the order of the samples. */
const NAMES = [
  "UPI payment",
  "One-time password",
  "Refund, Hinglish",
  "Request to pay, Hinglish",
  "Autopay, Hindi",
  "Fraud warning, Hindi",
];

/** Written for these tests. */
const PAID =
  "Rs.90.00 debited from A/c XX4521 to ASHA STORES on 05-01-26. UPI Ref 12. Avl Bal Rs.700.00";

/** Collects whatever the page writes into the console, and errors. */
function listenToConsole(page: Page) {
  const said: string[] = [];
  page.on("console", (message) => said.push(message.text()));
  page.on("pageerror", ({ message }) => said.push(message));
  /**
   * Firefox and WebKit write down that our own check was refused, as it has to be: one line for each policy that holds in the
   * box, and there are three. Firefox is asked twice. The number matters, because in WebKit any other style that is refused
   * gives the same line. It is over a second after the start, and from then on nothing may come at all.
   */
  async function afterOwnCheck() {
    await page.waitForTimeout(1200);
    const isOwn =
      /blocked a JavaScript eval \(script-src\)|^Refused to apply a stylesheet because its hash/;
    expect(said.filter((line) => !isOwn.test(line))).toEqual([]);
    expect(said).toHaveLength({ firefox: 6, webkit: 3 }[test.info().project.name] ?? 0);
    said.length = 0;
  }
  return { said, afterOwnCheck };
}

/** What the benchmark found for a message with its sender. */
interface Outcome {
  id: string;
  tool: string;
  withSender: boolean;
  rule?: string;
  right: boolean;
  fields: Record<Field, FieldResult>;
}
const outcomes = tools.flatMap(({ id }) =>
  linesOf<Outcome>(`results/outcomes/dev/${id}.jsonl`).filter(
    ({ withSender, rule }) => withSender && rule === undefined,
  ),
);
const MARKS: Record<FieldResult, { mark: string; word: string }> = {
  right: { mark: "right", word: "Right" },
  wrong: { mark: "wrong", word: "Wrong" },
  invented: { mark: "wrong", word: "Wrong" },
  missing: { mark: "missed", word: "Missed" },
  "not-offered": { mark: "none", word: "Never gives one" },
};

for (const [name, width, height] of [
  ["a laptop", 1440, 900],
  ["a phone", 390, 844],
] as const) {
  test(`the first screen of ${name} shows what this is, and a message that is already read`, async ({
    page,
    open,
  }) => {
    await page.setViewportSize({ width, height });
    const demo = await open();
    await expect(demo.box).toHaveValue(SAMPLES[0]?.text ?? "");
    await expect(demo.sender).toHaveValue(SAMPLES[0]?.sender ?? "");
    for (const part of [
      page.getByRole("heading", { level: 1 }),
      page.locator(".lead"),
      demo.frame.getByText("Your message isn't sent anywhere.", { exact: true }),
      demo.frame.getByRole("button", { name: NAMES[0] ?? "" }),
      demo.box,
      demo.frame.getByText("Some tools read only senders they know."),
      demo.verdict,
    ]) {
      await expect(part).toBeInViewport({ ratio: 1 });
    }
    if (width > 1000)
      for (const { id } of tools) {
        const isKnown = knowsBank(id, SAMPLES[0]?.bank ?? "");
        const last = isKnown ? demo.cell(id, "counterparty") : demo.card(id).locator(".refusal");
        await expect(last).toBeInViewport({ ratio: 1 });
      }
  });
}

test("each of our messages is marked as the benchmark marked it", async ({ open }) => {
  const demo = await open();
  for (const [at, { id, gold, text, bank }] of SAMPLES.entries()) {
    await demo.choose(NAMES[at] ?? "");
    const pressed = demo.frame.locator("button[aria-pressed=true]");
    await expect(pressed).toHaveText(NAMES[at] ?? "");
    const own = outcomes.filter((outcome) => outcome.id === id);
    expect(own).toHaveLength(tools.length);
    for (const { tool, fields, right } of own) {
      const count = demo.card(tool).locator(".count");
      const refusal = demo.card(tool).locator(".refusal");
      if (!knowsBank(tool, bank)) {
        await expect(refusal).toBeVisible();
        await expect(refusal).toHaveText("SenderDoesn't know this bank");
        // The benchmark has nothing at all from it for a payment. If nothing was paid, "no payment" is right.
        const found = FIELDS.filter((field) => !["missing", "not-offered"].includes(fields[field]));
        if (gold.direction !== "none") expect(found).toEqual([]);
        expect(right).toBe(gold.direction === "none");
        await expect(count).toHaveText(right ? "Right" : "");
        await expect(demo.card(tool).locator(".mark:visible")).toHaveText(right ? ["Right"] : []);
        await expect(demo.card(tool).locator(".cell:visible")).toHaveCount(right ? 2 : 1);
        continue;
      }
      await expect(refusal).toBeHidden();
      for (const field of FIELDS) {
        // If nothing was paid, only the direction counts, and the page says so.
        if (gold.direction === "none" && field !== "direction") continue;
        const { mark, word } = MARKS[fields[field]];
        const cell = demo.cell(tool, field);
        await expect(cell, `${id} ${tool} ${field}`).toHaveAttribute("data-mark", mark);
        await expect(cell.locator(".mark")).toHaveText(word);
      }
      if (gold.direction === "none") await expect(count).toHaveText(right ? "Right" : "Wrong");
      else {
        const isRight = FIELDS.filter((field) => fields[field] === "right").length;
        await expect(count).toHaveText(right ? "All right" : `${isRight} of 4 right`);
      }
    }
    const exact = own.filter(({ right }) => right).length;
    const words = ["None", "One", "Two", "Three", "Four"][exact];
    await expect(demo.verdict).toHaveText(
      exact === tools.length ? "All five got it right." : `${words} of the five got it right.`,
    );
    // The marks in the message stand where the label says that the values are.
    const marked = await demo.frame.locator(".mirror mark").allTextContents();
    const spans = Object.values(gold.spans).flat();
    const wanted = spans.sort((a, b) => a.start - b.start).map(({ start, end }) => [start, end]);
    expect(marked).toEqual(wanted.map(([start, end]) => text.slice(start, end)));
  }
});

test("a message of one's own is compared, and never called right or wrong", async ({ open }) => {
  const demo = await open();
  await demo.read(PAID, "VM-HDFCBK-T");
  await expect(demo.verdict).toHaveText("Your own message has no right or wrong here.");
  await expect(demo.frame.locator("button[aria-pressed=true]")).toHaveCount(0);
  for (const mark of ["right", "wrong", "missed"])
    await expect(demo.frame.locator(`[data-mark=${mark}]`)).toHaveCount(0);
  await expect(demo.frame.locator(".readings")).not.toContainText(/\b(?:right|wrong|missed)\b/i);
  await expect(demo.frame.locator(".notes")).not.toContainText("invented");
  const readings: Reading[] = [];
  for (const tool of tools)
    readings.push(await tool.read({ text: PAID, sender: "VM-HDFCBK-T" } as ToolInput));
  for (const field of FIELDS)
    await expect(demo.frame.locator(`.said [data-field=${field}] .value`)).toHaveText(
      agreementOn(field, readings),
    );
  // Whatever most of them found is marked in the message all the same.
  await expect(demo.frame.locator(".mirror mark", { hasText: "90.00" })).toHaveCount(1);

  // A tool that refuses the sender has no say in it.
  const refusing = tools.filter(({ id }) => !knowsBank(id, "South Indian Bank"));
  await demo.read(PAID, "JM-SIBSMS-T");
  await expect(demo.frame.locator(".refusal:visible")).toHaveText(
    refusing.map(() => "SenderReads nothing from this sender"),
  );
  await expect(demo.frame.locator(".said [data-field=amountPaise] .value")).toHaveText(
    "Both say Rs 90",
  );
  // And the page says what helps. Without a sender there is nothing to refuse.
  const hint = demo.frame.getByText(
    "all be wrong. Three refuse this sender. Leave From empty, and they try.",
  );
  await expect(hint).toBeVisible();
  await demo.read(PAID);
  await expect(hint).toHaveCount(0);
  await expect(demo.frame.locator(".refusal:visible")).toHaveCount(0);
  await expect(demo.cell("indian-bank", "amountPaise")).toContainText("Rs 90");

  // One changed letter makes one of our messages a message of one's own, and back.
  await demo.choose("UPI payment");
  await expect(demo.verdict).toHaveText("None of the five got it right.");
  await demo.box.press("End");
  await demo.box.pressSequentially("x");
  await demo.settled();
  await expect(demo.verdict).toHaveText("Your own message has no right or wrong here.");
  await demo.box.press("Backspace");
  await demo.settled();
  await expect(demo.verdict).toHaveText("None of the five got it right.");
});

test("money that comes in is only a claim", async ({ open }) => {
  const demo = await open();
  const text = "Your A/c XX4521 is credited with Rs.700.00 from ASHA STORES on 05-01-26. Ref 12";
  await demo.read(text, "AX-SBIINB-S");
  await expect(demo.cell("naive", "direction").locator(".value")).toHaveText("Claims money in");
  await expect(demo.frame.locator(".notes")).toContainText("Only your account shows");
  await demo.read(PAID);
  await expect(demo.frame.locator(".notes")).not.toContainText("Only your account shows");
});

test("if nothing was paid, only the direction is marked", async ({ open }) => {
  const demo = await open();
  await demo.choose("One-time password");
  await expect(demo.cell("transaction-sms-parser", "direction")).toContainText("Wrong");
  for (const { id } of tools)
    for (const field of ["amountPaise", "accountTail", "counterparty"] as const)
      await expect(demo.cell(id, field)).not.toContainText(/right|wrong|missed/i);
  // The message does name an amount, so the page mustn't say that there is none.
  await expect(demo.frame.locator(".said [data-field=amountPaise]")).toHaveText(
    "AmountNot counted",
  );
});

test("a note stands beside a value that our checks find odd, and nowhere else", async ({
  open,
}) => {
  const demo = await open();
  const notes = demo.frame.locator(".note:visible");
  await expect(notes).toHaveText(["not in the message"]);
  await expect(demo.cell("transaction-sms-parser", "counterparty").locator(".note")).toHaveText(
    "not in the message",
  );
  // It goes when the next message comes.
  await demo.choose("Refund, Hinglish");
  await expect(notes).toHaveCount(0);
  // For a message of one's own it is all that the page can know.
  await demo.read(
    "Your payment of Rs.90.00 to ASHA STORES from A/c XX4521 failed. No money was debited.",
    "VM-HDFCBK-T",
  );
  await expect(demo.cell("transaction-sms-parser", "direction").locator(".note")).toHaveText(
    "the message says it failed",
  );
});

test("without a message the page asks for one", async ({ open }) => {
  const demo = await open();
  await demo.frame.getByRole("button", { name: "Paste your own" }).click();
  await demo.settled();
  await expect(demo.box).toBeFocused();
  await expect(demo.box).toHaveValue("");
  await expect(demo.sender).toHaveValue("");
  await expect(demo.verdict).toHaveText("No message yet.");
  await expect(demo.frame.locator(".mark:not(:empty), mark")).toHaveCount(0);
  // Nothing was read, so no tool has found "nothing".
  await expect(demo.frame.locator(".readings")).not.toContainText("nothing");
  await demo.read("   \n ");
  await expect(demo.verdict).toHaveText("No message yet.");
});

test("odd messages are read like any other, and stay text", async ({ page, open }) => {
  const demo = await open();
  const notices = demo.frame.locator(".notices");
  await demo.read(`${PAID} ${"x".repeat(3000)}`);
  await expect(notices).toContainText("up to 2,000 characters");
  expect((await demo.box.inputValue()).length).toBe(2000);
  await demo.read(`${PAID} Rs.250.00 credited to A/c XX9876 on 06-01-26.`);
  await expect(notices).toContainText("This looks like two payments.");
  await demo.read(PAID);
  await expect(notices).toBeEmpty();

  const markup = `<img src=x onerror="document.title='owned'"><b>Rs.90.00</b> debited & paid </textarea>`;
  await demo.read(markup);
  await expect(demo.box).toHaveValue(markup);
  await expect(demo.frame.locator(".mirror")).toHaveText(`${markup}\u200b`);
  await expect(demo.frame.locator(".mirror img, .mirror b")).toHaveCount(0);
  await expect(page).not.toHaveTitle("owned");

  for (const text of [
    "\u202eRs.90.00 debited\u202c \u0000\u0007 👩‍👩‍👧 \ud800",
    "0".repeat(1999),
    "\n".repeat(200),
    "Rs.".repeat(600),
    // Browsers have different engines for our rules. In a bad one, these would take from seconds to forever.
    `OTP ${"no.".repeat(660)}`,
    `OTP ${"*".repeat(1990)}`,
    `Rs 1${" ".repeat(1990)}!`,
    "Rs 9,99,99,99,99,99,99,99,999.99 debited from a/c **** to (((((((((((",
  ]) {
    await demo.read(text);
    await expect(demo.verdict).toHaveText(/own message|No message/);
  }
});

test("a one-time password is hidden before anything else happens", async ({ page, open }) => {
  const demo = await open();
  /** Where a text stands: in the markup of one of the two documents, or in a field. */
  const placesOf = async (text: string) => {
    const places = await Promise.all(
      page.frames().map((frame) =>
        frame.evaluate((wanted) => {
          const fields = [...document.querySelectorAll("textarea, input")] as HTMLInputElement[];
          // The lock takes `outerHTML` away.
          const markup = new XMLSerializer().serializeToString(document);
          return [
            ...(markup.includes(wanted) ? ["markup"] : []),
            ...(fields.some(({ value }) => value.includes(wanted)) ? ["field"] : []),
          ];
        }, text),
      ),
    );
    return places.flat();
  };
  const text = "is your OTP for a payment of Rs.500.00 at ASHA STORES. Do not share it.";
  const notices = demo.frame.locator(".notices");
  await demo.read(`739164 ${text}`);
  await expect(demo.box).toHaveValue(`●●●●●● ${text}`);
  await expect(notices).toContainText("What looks like a password is hidden.");
  expect(await placesOf("739164")).toEqual([]);
  // It does look.
  expect(await placesOf("ASHA STORES")).toEqual(["markup", "field"]);
  // Typed key by key, it is hidden too.
  await demo.box.fill("");
  await demo.box.pressSequentially("OTP is 739164 for Rs.500.00");
  await demo.settled();
  await expect(demo.box).toHaveValue("OTP is ●●●●●● for Rs.500.00");
  expect(await placesOf("739164")).toEqual([]);
  // Somebody may put it into the other field by mistake.
  for (const [sender, shown] of [
    ["739164", "●●●●●●"],
    ["OTP 7391 64", "OTP ●●●● ●●"],
  ] as const) {
    await demo.read(PAID, sender);
    await expect(demo.sender).toHaveValue(shown);
    await expect(notices).toContainText("What looks like a password is hidden.");
    expect(await placesOf(sender)).toEqual([]);
  }
  await demo.read(PAID, "VM-HDFCBK-T");
  await expect(notices).toBeEmpty();
});

test("a tool gets zeros in the place of a password, and everything else as it is", async ({
  open,
}) => {
  const demo = await open({ tools: [{ file: "web/tests/odd.ts", name: "echo" }] });
  await demo.read("739164 is your OTP for Rs.500.00", "OTP 739164");
  await expect(demo.cell("echo", "counterparty").locator(".value")).toHaveText(
    "000000 is your OTP for Rs.500.00",
  );
  await expect(demo.cell("echo", "accountTail").locator(".value")).toHaveText("OTP 000000");
  await demo.read(PAID, " VM-HDFCBK-T ");
  await expect(demo.cell("echo", "counterparty").locator(".value")).toHaveText(PAID);
  await expect(demo.cell("echo", "accountTail").locator(".value")).toHaveText("VM-HDFCBK-T");
});

test("hiding a password moves neither the cursor nor the focus", async ({ open }) => {
  const demo = await open();
  await demo.choose("One-time password");
  await expect(demo.box).not.toBeFocused();
  await demo.box.fill("OTP is 73 for Rs.500.00");
  // Two more digits in the middle make it a password.
  await demo.box.evaluate((box: HTMLTextAreaElement) => box.setSelectionRange(9, 9));
  await demo.box.pressSequentially("91");
  await expect(demo.box).toHaveValue("OTP is ●●●● for Rs.500.00");
  await demo.box.pressSequentially("64");
  await expect(demo.box).toHaveValue("OTP is ●●●●●● for Rs.500.00");
  expect(await demo.box.evaluate((box: HTMLTextAreaElement) => box.selectionStart)).toBe(13);
});

test("nothing of a message is kept or put anywhere", async ({ page, open }) => {
  const { said, afterOwnCheck } = listenToConsole(page);
  const demo = await open();
  await afterOwnCheck();
  const before = {
    url: page.url(),
    title: await page.title(),
    steps: await page.evaluate(() => history.length),
  };
  await demo.read(PAID.replace("ASHA STORES", "MEERA DAIRY"), "VM-HDFCBK-T");
  await expect(demo.cell("transaction-sms-parser", "amountPaise")).toContainText("Rs 90");
  const after = await page.evaluate(async () => ({
    url: location.href,
    title: document.title,
    steps: history.length,
    kept: [
      document.cookie,
      JSON.stringify({ ...localStorage }),
      JSON.stringify({ ...sessionStorage }),
      JSON.stringify(await indexedDB.databases()),
      JSON.stringify(await globalThis.caches?.keys()),
      window.name,
      JSON.stringify(history.state),
    ],
    page: document.documentElement.outerHTML.includes("MEERA DAIRY"),
  }));
  expect(after).toEqual({
    ...before,
    kept: ["", "{}", "{}", "[]", "[]", "", "null"],
    page: false,
  });
  expect(said).toEqual([]);
  // The page itself, and nothing after it.
  expect(demo.served.asked).toEqual(["/"]);
});

test("the clipboard stays as it was", async ({ page, context, open, browserName }) => {
  // On anybody's own computer this would overwrite what they have copied. Only Chromium lets a test look.
  test.skip(process.env.CI === undefined || browserName !== "chromium");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const demo = await open();
  await page.evaluate(() => navigator.clipboard.writeText("as it was"));
  await demo.read(PAID, "VM-HDFCBK-T");
  await demo.choose("One-time password");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("as it was");
});

test("whoever comes back to the page finds no message of theirs in it", async ({ open }) => {
  const demo = await open();
  await demo.read(PAID, "VM-HDFCBK-T");
  await demo.document().evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide")));
  await expect(demo.box).toHaveValue("");
  await expect(demo.sender).toHaveValue("");
  await demo
    .document()
    .evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await demo.settled();
  await expect(demo.box).toHaveValue(SAMPLES[0]?.text ?? "");
});

test("the page works without a network", async ({ context, open }) => {
  const demo = await open();
  demo.served.close();
  await context.setOffline(true);
  await demo.choose("One-time password");
  await expect(demo.verdict).toHaveText("Four of the five got it right.");
  await demo.read(PAID, "VM-HDFCBK-T");
  await expect(demo.cell("naive", "amountPaise")).toContainText("Rs 90");
});

test("the box says so if a way out of it is open, and why", async ({
  browser,
  browserName,
  open,
}) => {
  const CLOSED = "It works without a network";
  const [OPEN, OLD, NOT_SENT] = [
    "but a way out of this box is open.",
    `Browsers built on Chromium ${CLOSED_SINCE} or later close it.`,
    "The server has to send a few lines along with the page to close it, and they didn't come.",
  ];
  const urlOf = async (how: Case) => (await open(how)).served.url;
  const sent = await urlOf({});
  const notSent = await urlOf({ without: ["headers"] });
  const says = async (url: string, version?: number) => {
    const context = await browser.newContext(
      version === undefined
        ? {}
        : {
            userAgent: `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version}.0.0.0 Mobile Safari/537.36`,
          },
    );
    const page = await context.newPage();
    await goTo(page, url);
    await expect(page.locator("html[data-ready]")).toHaveCount(1, { timeout: 15_000 });
    const line = await page.frameLocator("iframe").locator(".lock").innerText();
    await context.close();
    return [CLOSED, OPEN, OLD, NOT_SENT].filter((part) => line.includes(part));
  };
  // Its own name, as it is.
  expect(await says(sent)).toEqual([CLOSED]);
  expect(await says(notSent)).toEqual([OPEN, NOT_SENT]);
  // It looks for one of the headers. If only another one is lost, it doesn't notice, and the page says that too.
  for (const [lost, seen] of [
    ["Content-Security-Policy", [OPEN, NOT_SENT]],
    ["Connection-Allowlist", [CLOSED]],
    ["Cross-Origin-Opener-Policy", [CLOSED]],
  ] as const)
    expect([lost, await says(await urlOf({ lost }))]).toEqual([lost, seen]);
  if (browserName !== "chromium") return;
  expect(await says(sent, CLOSED_SINCE)).toEqual([CLOSED]);
  expect(await says(sent, CLOSED_SINCE - 1)).toEqual([OPEN, OLD]);
  // A newer browser would help nobody there.
  expect(await says(notSent, CLOSED_SINCE - 1)).toEqual([OPEN, NOT_SENT]);
});

test("tools that go wrong harm neither the page nor each other", async ({ page, open }) => {
  const { said, afterOwnCheck } = listenToConsole(page);
  page.on("dialog", (dialog) => said.push(dialog.message()));
  const file = "web/tests/odd.ts";
  const demo = await open({
    tools: ["stuck", "crashing", "rude"].map((name) => ({ file, name })),
  });
  await afterOwnCheck();
  await demo.read(PAID);
  await expect(demo.cell("stuck", "amountPaise")).toContainText("Rs 90");
  await expect(demo.cell("crashing", "amountPaise")).toContainText("No answer");
  await expect(demo.cell("rude", "direction")).toContainText("No payment");
  await expect(demo.cell("rude", "amountPaise")).toContainText("Not a number");
  await expect(demo.cell("rude", "accountTail")).toContainText("<img src=x onerror=alert(1)>");
  const name = await demo.cell("rude", "counterparty").locator(".value").textContent();
  expect(name).toHaveLength(300);
  await expect(demo.frame.locator(".readings :is(img, b)")).toHaveCount(0);

  await demo.read(`${PAID} STUCK`);
  await expect(demo.card("stuck").locator(".count")).toHaveText("Gave no answer in 2 seconds");
  await expect(demo.cell("rude", "direction")).toContainText("No payment");
  // It gets a new start with the next message.
  await demo.read(PAID);
  await expect(demo.cell("stuck", "amountPaise")).toContainText("Rs 90");
  expect(said).toEqual([]);
});

/** The pixels a browser draws for these colours, because each browser writes a colour in its own way. */
const drawn = (page: Page, colours: string[]) =>
  page.evaluate((all) => {
    const context = document.createElement("canvas").getContext("2d");
    if (context === null) throw new Error("nothing to draw on");
    return all.map((colour) => {
      if (!CSS.supports("color", colour)) throw new Error(`${colour} is no colour`);
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data];
    });
  }, colours);

/** How well one colour can be read on the other, as WCAG counts it. */
function contrast(...colours: number[][]): number {
  const [light = 0, dark = 0] = colours
    .map((colour) => {
      const [red = 0, green = 0, blue = 0] = colour
        .map((part) => part / 255)
        .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    })
    .sort((one, other) => other - one);
  return (light + 0.05) / (dark + 0.05);
}

test("a value lights up in the message and then appears, within 600 ms and never while somebody types", async ({
  page,
  open,
}) => {
  const demo = await open();
  /** Does it all inside the page, because the animation is over before a slow computer has asked for it. */
  const play = (key?: string) =>
    demo.document().evaluate(async (typed) => {
      const settled = async () => {
        while (document.querySelector(".answers")?.ariaBusy !== "false")
          await new Promise((resolve) => setTimeout(resolve, 1));
      };
      document.querySelector<HTMLElement>(".samples button")?.click();
      await settled();
      const box = document.querySelector("textarea");
      if (typed !== undefined && box !== null) {
        box.value += typed;
        box.dispatchEvent(new InputEvent("input", { inputType: "insertText", data: typed }));
        await settled();
      }
      return document.getAnimations().map((animation) => {
        const { delay = 0, endTime = 0 } = animation.effect?.getComputedTiming() ?? {};
        const target = (animation.effect as KeyframeEffect).target as Element;
        const [begin, end] = [Number(delay), Number(endTime)];
        const colourAt = (time: number) => {
          animation.pause();
          animation.currentTime = time;
          return getComputedStyle(target).backgroundColor;
        };
        return {
          field: target.closest("[data-field]")?.getAttribute("data-field"),
          isMark: target.tagName === "MARK",
          begin,
          end,
          waiting: begin > 0 ? colourAt(begin - 1) : null,
          lit: colourAt(begin + 0.4 * (end - begin)),
          ink: getComputedStyle(box ?? target).color,
        };
      });
    }, key);
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme });
    const marks = (await play()).filter(({ isMark }) => isMark);
    // A value isn't marked before its turn, and it can be read while it lights up.
    const waiting = marks.flatMap((mark) => mark.waiting ?? []);
    expect(waiting.length).toBeGreaterThan(2);
    for (const [, , , solid] of await drawn(page, waiting)) expect(solid).toBe(0);
    for (const { ink, lit } of marks) {
      const [text = [], ground = []] = await drawn(page, [ink, lit]);
      expect(ground[3]).toBe(255);
      expect(contrast(text, ground)).toBeGreaterThanOrEqual(4.5);
    }
  }
  const all = await play();
  expect(all.filter(({ isMark }) => isMark).length).toBeGreaterThan(3);
  expect(Math.max(...all.map(({ end }) => end))).toBeLessThanOrEqual(600);
  for (const { begin, field } of all.filter(({ isMark }) => isMark)) {
    const values = all.filter((one) => !one.isMark && one.field === field);
    // One in the column with the right answers, and one for each tool that read the message.
    const reading = tools.filter(({ id }) => knowsBank(id, SAMPLES[0]?.bank ?? ""));
    expect(values.length).toBeGreaterThan(reading.length);
    for (const value of values) expect(value.begin).toBeGreaterThan(begin);
  }
  // When it is over, the page is as if there had been none.
  await expect(demo.frame.locator("body.play")).toHaveCount(0);
  expect(await play("x")).toEqual([]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await play()).toEqual([]);
});

test("everything works by keyboard alone", async ({ page, open }) => {
  const demo = await open();
  const focused = () =>
    demo.document().evaluate(() => {
      const { activeElement: at } = document;
      return (at as HTMLInputElement).labels?.[0]?.textContent ?? at?.textContent?.trim();
    });
  await demo.frame.getByRole("button", { name: NAMES[0] ?? "" }).focus();
  const order: (string | undefined)[] = [await focused()];
  for (let step = 0; step < NAMES.length + 2; step += 1) {
    await page.keyboard.press("Tab");
    order.push(await focused());
  }
  expect(order).toEqual([...NAMES, "From", "Paste your own", "Message"]);
  // The box lets go of the focus again.
  await page.keyboard.press("Tab");
  await expect(demo.box).not.toBeFocused();
  await demo.frame.getByRole("button", { name: "One-time password" }).focus();
  await page.keyboard.press("Enter");
  await demo.settled();
  await expect(demo.verdict).toHaveText("Four of the five got it right.");
  await demo.box.focus();
  // Whoever moves by keys has to see where they are.
  await expect(demo.frame.locator(".text")).toHaveCSS("outline-style", "solid");
});

/** Nothing sticks out sideways, no text is cut off, and the frame has no scroll bar of its own. */
async function expectToFit(demo: Demo, where: string): Promise<void> {
  const look = () => {
    const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.documentElement;
    const isCut = (one: Element) =>
      one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).overflowX !== "auto";
    const parts = [
      ...document.querySelectorAll(
        "button, dd, dt, h1, h2, h3, input, label, li, p, td, th, .hint",
      ),
    ].map((part) => ({ part, box: part.getBoundingClientRect() }));
    const isOver = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const nameOf = ({ id, textContent }: Element) => textContent || id;
    return {
      sideways: scrollWidth - clientWidth,
      down: scrollHeight - clientHeight,
      cut: [...document.querySelectorAll("dd, h1, h2, h3, p, li, th, td, button, textarea")]
        .filter((one) => !one.classList.contains("unseen") && isCut(one))
        .map(({ textContent }) => textContent),
      /** What lies on top of something else, so that nobody can read either. */
      over: parts.flatMap(({ part, box }, at) =>
        parts
          .slice(at + 1)
          .filter((other) => !part.contains(other.part) && isOver(box, other.box))
          .map((other) => `${nameOf(part)} | ${nameOf(other.part)}`),
      ),
    };
  };
  const { sideways, cut, over } = await demo.page.evaluate(look);
  expect({ where, sideways, cut, over }).toEqual({ where, sideways: 0, cut: [], over: [] });
  await expect
    .poll(() => demo.document().evaluate(look), { message: where })
    .toEqual({ sideways: 0, down: 0, cut: [], over: [] });
}

test("the page fits every width from a small phone to a wide screen, and twice the size", async ({
  page,
  open,
}) => {
  test.setTimeout(90_000);
  const demo = await open();
  // 640 and 720 are what is left of 1280 and 1440 when everything is shown at twice its size.
  for (const width of [320, 360, 390, 414, 640, 720, 768, 991, 992, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    for (const name of [NAMES[0], NAMES[4]]) {
      await demo.choose(name ?? "");
      await expectToFit(demo, `${name} at ${width}`);
    }
    await demo.read(PAID.replace("ASHA STORES", "A".repeat(120)));
    await expectToFit(demo, `an own message at ${width}`);
  }
});

test("Hindi is marked as Hindi, and its marks lie on the words", async ({ open }) => {
  const demo = await open();
  await expect(demo.box).toHaveAttribute("lang", "en");
  await demo.choose("Autopay, Hindi");
  await expect(demo.box).toHaveAttribute("lang", "hi");
  const { gold, text } = SAMPLES[4] as Message;
  await expect(demo.box).toHaveValue(text);
  const [direction] = gold.spans.direction ?? [];
  const word = text.slice(direction?.start, direction?.end);
  expect(word).toMatch(/\p{Script=Devanagari}/u);
  await expect(demo.frame.locator("mark[data-field=direction]")).toHaveText(word);
  // Behind the box stands the same text. If the two broke their lines differently, the marks would slip.
  const sizes = await demo.document().evaluate(() =>
    [".mirror", "textarea"].map((name) => {
      const one = document.querySelector(name) as HTMLElement;
      const { font, letterSpacing, whiteSpace, overflowWrap, padding, width } =
        getComputedStyle(one);
      return {
        font,
        letterSpacing,
        whiteSpace,
        overflowWrap,
        padding,
        width,
        high: one.scrollHeight,
      };
    }),
  );
  expect(sizes[0]).toEqual(sizes[1]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`nothing keeps people out who use a screen reader or need contrast, ${colorScheme}`, async ({
    page,
    open,
  }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    // The checker has to make elements in the frame, which our lock forbids.
    const demo = await open({ without: ["switch-off", "self-check"] });
    const check = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      const found = violations.map(({ id, nodes }) => ({ id, at: nodes.map((n) => n.target) }));
      expect({ where, found }).toEqual({ where, found: [] });
    };
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width, height });
      await demo.choose("UPI payment");
      await check(`one of ours at ${width}`);
      await demo.read(PAID);
      await check(`an own message at ${width}`);
      await demo.read("");
      await check(`no message at ${width}`);
    }
  });
}
