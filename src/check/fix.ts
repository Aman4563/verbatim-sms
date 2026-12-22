/** Turn an edited label into a real one, and refuse it if it breaks the label guide. */
import { accountDigits, nameKey, toPaise } from "../core/normalise.ts";
import type { Gold, Message, Span } from "../core/types.ts";
import { type Named, SHOPS } from "../messages/values.ts";
import { accountsIn, amountsIn, wordsIn } from "./places.ts";
import type { Draft } from "./types.ts";
import { DIRECTION_OF, NO_NAME, NOT_A_PAYMENT } from "./words.ts";

export type Fix = { gold: Gold; problem: string | null };

const unique = (items: string[]) => [...new Set(items)];
const sorted = (spans: Span[]) => [...spans].sort((a, b) => a.start - b.start);

export const EMPTY: Gold = {
  direction: "none",
  amountPaise: null,
  accountTail: [],
  counterparty: [],
  spans: {},
};

/** The label as places in the text, which is how it is edited. */
export function draftOf({ direction, spans }: Gold): Draft {
  return {
    direction,
    amount: spans.amountPaise?.[0] ?? null,
    accounts: spans.accountTail ?? [],
    names: spans.counterparty ?? [],
  };
}

/** The Latin name of each brand that a message can write in Hindi letters. */
const LATIN = new Map(
  Object.values(SHOPS)
    .flatMap(({ shops }): Named[] => [...shops])
    .flatMap(({ name, hi }) => (hi === undefined ? [] : [[hi.normalize("NFC"), name] as const])),
);

/** The names that the text gives, then the Latin names of brands among them. */
function namesOf(text: string, places: Span[]): string[] {
  const names = places.map(({ start, end }) => text.slice(start, end));
  return unique([...names, ...names.flatMap((name) => LATIN.get(name) ?? [])]);
}

/** A balance or a limit, from the words right before a number. */
const NOT_THE_AMOUNT =
  /(?:\b(?:bal|balance|limit|lmt|due|shesh)|शेष)(?:\s+(?:is|now|at|hai))*[\s.:]*(?:rs\.?|inr|₹|रु\.?)?[\s:]*$/iu;

function problemWith(message: Message, shown: Gold, draft: Draft, gold: Gold): string | null {
  const { text, kind } = message;
  const { direction, amount, accounts, names } = draft;
  const among = (choices: Span[], { start, end }: Span) =>
    choices.some((choice) => choice.start === start && choice.end === end);
  const disagree = "If you see it differently, press Esc and then U.";

  if (direction !== "none") {
    const reason = NOT_A_PAYMENT[kind];
    if (reason !== undefined) return `The guide says this is not a payment: ${reason}. ${disagree}`;
    if (amount === null) return "A payment needs its amount.";
    if (!among(amountsIn(text), amount) || gold.amountPaise === null) {
      return "The amount must be one whole number from the message.";
    }
    if (NOT_THE_AMOUNT.test(text.slice(0, amount.start))) {
      return "That is a balance, a limit or an amount due, not what was paid.";
    }
    if (accounts.some((place) => !among(accountsIn(text), place))) {
      return "The account must be the last digits that the message shows.";
    }
    const words = wordsIn(text);
    const whole = ({ start, end }: Span) =>
      start < end && words.some((w) => w.start === start) && words.some((w) => w.end === end);
    if (!names.every(whole)) return "A name must be whole words from the message.";
    if (names.length > 0 && NO_NAME[kind] !== undefined) {
      return `The guide accepts no name here. ${NO_NAME[kind]}. ${disagree}`;
    }
    for (const { start, end } of names) {
      const name = text.slice(start, end);
      if (!/\p{L}/u.test(name) && !name.includes("@")) return "A name needs letters.";
      if (name.includes("/")) return "Pick only the name inside the bank's own string.";
    }
  }
  const rule = DIRECTION_OF[kind];
  if (rule !== undefined && direction !== rule.direction) return `${rule.rule}. ${disagree}`;
  if (sameLabel(gold, shown))
    return "This is the label as it was. Press Esc, then Enter if it is right.";
  return null;
}

/** Whether two labels accept the same answers. Where they stand in the text makes no difference. */
export function sameLabel(a: Gold, b: Gold): boolean {
  const answers = ({ direction, amountPaise, accountTail, counterparty }: Gold) =>
    JSON.stringify([
      direction,
      amountPaise,
      [...accountTail].sort(),
      counterparty.map(nameKey).sort(),
    ]);
  return answers(a) === answers(b);
}

/** Every value is read from the chosen place in the text, so a fix can't hold a typing mistake. */
export function fixFrom(message: Message, shown: Gold, draft: Draft): Fix {
  const { text } = message;
  const read = ({ start, end }: Span) => text.slice(start, end);
  const { direction, amount } = draft;
  const [accounts, names] = [sorted(draft.accounts), sorted(draft.names)];
  const gold: Gold =
    direction === "none"
      ? EMPTY
      : {
          direction,
          amountPaise: amount === null ? null : toPaise(read(amount)),
          accountTail: unique(accounts.map((place) => accountDigits(read(place)))),
          counterparty: namesOf(text, names),
          spans: {
            direction: shown.spans.direction ?? [],
            amountPaise: amount === null ? [] : [amount],
            accountTail: accounts,
            counterparty: names,
          },
        };
  return { gold, problem: problemWith(message, shown, draft, gold) };
}
