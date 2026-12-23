/** Turn an edited label into a real one, and refuse it if it breaks the label guide. */
import { accountDigits, nameKey, toPaise } from "../core/normalise.ts";
import type { Gold, Message, Span } from "../core/types.ts";
import { type Named, SHOPS } from "../messages/values.ts";
import { accountsIn, amountsIn, wordsIn } from "./places.ts";
import type { Draft } from "./types.ts";
import { DIRECTION_OF, NO_NAME, NOT_A_PAYMENT } from "./words.ts";

export interface Fix {
  gold: Gold;
  /** Why the label can't be saved. */
  problem: string | null;
  /** What looks odd about it. It can still be saved. */
  warning: string | null;
}

const unique = (items: string[]) => [...new Set(items)];
const sorted = (spans: Span[]) => [...spans].sort((a, b) => a.start - b.start);

export const EMPTY: Gold = {
  direction: "none",
  amountPaise: null,
  accountTail: [],
  counterparty: [],
  spans: {},
};

/**
 * The label as places in the text, which is how it is edited. A value that isn't what the text says at its
 * place has to be picked anew.
 */
export function draftOf(gold: Gold, text: string): Draft {
  const { direction, spans, amountPaise, accountTail, counterparty } = gold;
  const read = ({ start, end }: Span) => text.slice(start, end);
  const names = counterparty.map(nameKey);
  return {
    direction,
    amount: spans.amountPaise?.find((place) => toPaise(read(place)) === amountPaise) ?? null,
    accounts: (spans.accountTail ?? []).filter((p) => accountTail.includes(accountDigits(read(p)))),
    names: (spans.counterparty ?? []).filter((p) => names.includes(nameKey(read(p)))),
  };
}

/** The Latin names of each brand that a message can write in Hindi letters. */
const LATIN = new Map(
  Object.values(SHOPS)
    .flatMap(({ shops }): Named[] => [...shops])
    .flatMap(({ name, hi, also = [] }) =>
      hi === undefined ? [] : [[hi.normalize("NFC"), [name, ...also]] as const],
    ),
);

/** The names that the text gives, then the Latin names of brands among them. */
function namesOf(text: string, places: Span[]): string[] {
  const names = places.map(({ start, end }) => text.slice(start, end));
  return unique([...names, ...names.flatMap((name) => LATIN.get(name) ?? [])]);
}

/** A balance or a limit, from the words right before a number. */
const NOT_THE_AMOUNT =
  /(?:\b(?:bal|balance|limit|lmt|due|shesh)|\b(?:now|stands)\s+at|\bmein\s+ab|शेष|सीमा)(?:\s+(?:is|now|at|hai))*[\s.:]*(?:rs\.?|inr|₹|रु\.?)?[\s:]*$/iu;
const SIGN_BEFORE = /(?:\b(?:rs|inr|re)\.?|₹|रु\.?|रुपये)\s*$/iu;
const SIGN_AFTER = /^\s*(?:\/-|rs\b|inr\b|rupees\b|₹|रु|रुपये)/iu;

/** Only about an amount that was changed. A fix of another field says nothing about it. */
function warningFor(text: string, shown: Gold, { direction, amount }: Draft): string | null {
  if (direction === "none" || amount === null) return null;
  if (toPaise(text.slice(amount.start, amount.end)) === shown.amountPaise) return null;
  const [before, after] = [text.slice(0, amount.start), text.slice(amount.end)];
  const anyway = "If it is what was paid, press Enter again.";
  if (NOT_THE_AMOUNT.test(before)) {
    return `That number follows a word for a balance or a limit. ${anyway}`;
  }
  if (!SIGN_BEFORE.test(before) && !SIGN_AFTER.test(after)) {
    return `That number has no currency sign beside it. ${anyway}`;
  }
  return null;
}

function problemWith(message: Message, shown: Gold, draft: Draft, gold: Gold): string | null {
  const { text, kind } = message;
  const { direction, amount, accounts, names } = draft;
  const among = (choices: Span[], { start, end }: Span) =>
    choices.some((choice) => choice.start === start && choice.end === end);
  const disagree = "If you see it differently, press Esc and then U.";

  if (sameLabel(gold, shown)) {
    return "This is the label as it was. Press Esc, then Enter if it is right.";
  }
  if (direction !== "none") {
    const reason = NOT_A_PAYMENT[kind];
    if (reason !== undefined) return `The guide says this is not a payment: ${reason}. ${disagree}`;
    if (amount === null) return "A payment needs its amount.";
    if (!among(amountsIn(text), amount) || gold.amountPaise === null) {
      return "The amount must be one whole number from the message.";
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
  return {
    gold,
    problem: problemWith(message, shown, draft, gold),
    warning: warningFor(text, shown, draft),
  };
}
