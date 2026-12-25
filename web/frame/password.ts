/**
 * Hides one-time passwords, PINs and the like before a message is drawn. Nobody knows every wording, so this rather hides
 * too much: in a message that speaks of a code, every number goes that isn't clearly something else.
 */
import { plainDigits } from "../../src/core/digits.ts";

/** Stands for one hidden sign. Banks hide digits behind other signs, so it can't be mistaken for one of theirs. */
export const HIDDEN = "●";

const pattern = (...sources: string[]) => new RegExp(sources.join("|"), "dgiu");
/** Whole words. `\b` doesn't know the letters of Hindi. */
const words = (list: string) => String.raw`(?<![\p{L}\p{M}])(?:${list})(?![\p{L}\p{M}])`;

const CODE = words(
  String.raw`otps?|one[\s-]?time|pass\s?(?:words?|codes?)|pwd|[mt]?pins?|cvv\d?|codes?|verif(?:y|ication)|ओ\.?टी\.?पी|वन\s?टाइम|पासवर्ड|पासकोड|कोड|(?:एम)?पिन|सत्यापन|सीवीवी|குறியீடு|குறியீட்டை`,
);
const NAME = pattern(CODE);
/** Such a message may hold a password even if it never names one. */
const SPEAKS_OF_ONE = new RegExp(
  `${CODE}|${words(String.raw`(?:log|sign)[\s-]?in|लॉग\s?इन|लॉगिन|(?:not|never)\s+share|kisi\s+(?:ko|se)\s+(?:na|mat|nahi)|किसी\s+(?:को|से)\s+(?:न|मत|नहीं)`)}`,
  "iu",
);

const NUMBER = String.raw`\d[\d,]*(?:\.\d+)?`;
const RUPEES = "rs|re|inr|rupees?|रु|रू|रुपये|रुपए";
const CURRENCY = `${RUPEES}|usd|eur|gbp|aed|rupa?i?y[ae]|रुपया|रुपयों`;
/** An amount that has a currency. In "738291 Rs 500" it can belong to either number. */
const MONEY = pattern(
  String.raw`(?:(?<![\d,.])(?<first>${NUMBER})\s*)?(?:(?<![\p{L}\p{M}])(?:${CURRENCY})|₹)[\s.:]*(?<second>${NUMBER})`,
  String.raw`\$[\s.:]*(?<dollars>${NUMBER})`,
  String.raw`(?<![\d,.])(?<only>${NUMBER})\s*(?:/-|₹|${words(`${RUPEES}|lakhs?|lacs?|crores?|लाख|करोड़|हजार|हज़ार`)})`,
);

const MONTH =
  "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|जन|फर|मार्च|अप्रै|मई|जून|जुला|अग|सित|अक्टू|नव|दिस)[\\p{L}\\p{M}]*";
const TIME =
  "sec(?:ond)?s?|min(?:ute)?s?|hours?|hrs?|days?|months?|years?|din|times|सेकंड|मिनट|घंटे|घंटा|दिन|बार";
/**
 * What may stand between a word and its number, such as "no. " in "card no. 4521". A full stop ends a sentence, but not
 * after one of these words. Each stop must fit only one of the parts, or "no.no.no." takes twice as long with each "no.".
 */
const between = (list: string) => String.raw`(?:[\s:#*/(x-]|\.(?!\s)|${words(list)}(?:\.(?=\s))?)*`;
/** What a number is by its own look, whatever word stands before it. */
const BY_ITS_LOOK = [
  // An address on the web, or one for UPI.
  String.raw`(?:https?://|www\.)\S+|(?<![\w.-])[a-z][\w-]*(?:\.[\w-]+)+/\S*`,
  String.raw`(?<![\w.-])[\w.-]+@[a-z][\w.-]*`,
  // A date. "09.03" is an amount, and the beginning of "09.03.2026" too, so this comes first.
  String.raw`(?<!\d)(?:0?[1-9]|[12]\d|3[01])([/.-])(?:0?[1-9]|1[0-2])\1(?:20)?\d{2}(?!\d)`,
  String.raw`(?<!\d)20\d{2}([/.-])\d{1,2}\2\d{1,2}(?!\d)`,
  // The end of an account or a card. Banks hide the first digits.
  String.raw`(?<![\p{L}\p{M}\d])x+[\s.-]?\d{2,6}(?!\d)`,
  String.raw`(?:\*{2,}|\.{2,}|•+)[\s-]?\d{2,6}(?![\d*])`,
  String.raw`(?<![\d*])\*\d{3,4}(?![\d*])`,
  // A phone number. 1930 is where people in India report fraud.
  String.raw`\+\d[\d\s-]*`,
  String.raw`(?<!\d)(?:18[06]0[\s-]?\d{2,4}[\s-]?\d{3,4}|0?[6-9]\d{4}[\s-]?\d{5}|1930)(?!\d)`,
  String.raw`${words("sms")}(?:\s+\S+){0,4}\s+to\s+\d+`,
  // A day, a time, or how long something lasts.
  String.raw`(?<!\d)\d{1,2}(?:st|nd|rd|th)?[\s/.,-]{0,3}(?<!\p{L})${MONTH}(?:[\s/.,'-]{0,3}(?:20)?\d{2})?(?!\d)`,
  String.raw`(?<![\p{L}\p{M}])${MONTH}[\s/.,'-]{0,3}(?:\d{1,2}(?:st|nd|rd|th)?(?:[\s,.-]{1,3}20\d{2})?|20\d{2})(?!\d)`,
  String.raw`(?<!\d)\d{1,2}(?:/\d{1,2}|:\d{2}(?::\d{2})?)(?!\d)`,
  String.raw`(?<!\d)\d{1,4}[\s-]?(?:${TIME})(?![\p{L}\p{M}])`,
  String.raw`(?<!\d)\d+(?:\.\d+)?\s?%`,
];
/** What a number is by the word before it. */
const BY_ITS_WORD = [
  `${words("a/c|ac|acc?t|account|card|cc|khat[ae]|ending|digits|खाता|खाते|कार्ड|अंक")}${between("no|number|num|ending|with|in|नंबर|संख्या")}${String.raw`\d+`}`,
  `${words("call|dial|phone|mobile|helpline|whatsapp|कॉल|हेल्पलाइन")}${between("us|on|at|no|number|करें|karein")}${String.raw`\d[\d-]*`}`,
  // The number of a payment, a cheque or an order. "OTP no. 738291" is one all the same.
  `${words("ref|refno|reference|rrn|utr|seq|chq|cheque|no|number|num|id|नंबर")}${between("no|number|num|id|is")}${String.raw`[a-z]*\d[\w/-]*`}`,
];
/** What a number is if it is neither a password nor an amount. */
const SOMETHING_ELSE = pattern(...BY_ITS_LOOK, ...BY_ITS_WORD);
/** "Came in" and the like. The same word can also mean "send in", and then a password may stand before it. */
const CAME_IN = String.raw`jamaa?(?=\s+(?:hu[aei]|ho|hai|kiy[ae])(?!\p{L})|\s*(?:[.,;!।]|$))|जमा(?=\s+(?:हु|हो|है|हैं|कि[एया])|\s*(?:[.,;!।]|$))`;
const LOOKS_LIKE_AN_AMOUNT = [
  String.raw`(?<![\d,.])\d{1,3}(?:,\d{2,3})+(?:\.\d+)?`,
  String.raw`(?<![\d,.])\d+\.\d{2}(?!\d|\s*(?:${TIME}))`,
];
/** An amount without its currency. */
const AMOUNT = pattern(
  ...LOOKS_LIKE_AN_AMOUNT,
  String.raw`${words("debited|credited|deducted|charged|withdrawn|deposited|transferred|refunded")}(?:\s+(?:by|with|for|of))?\s+${NUMBER}`,
  String.raw`${words("payment|purchase|transaction|txn|transfer|withdrawal")}\s+of\s+${NUMBER}`,
  String.raw`${words("amount|amt|bal|balance|limit|due|total|राशि|बैलेंस|शेष")}(?:\s+(?:is|hai|है))?[\s.:]*${NUMBER}`,
  String.raw`${words("paid|sent|spent|received")}\s+${NUMBER}\s+(?:to|at|on|from)\s`,
);

/**
 * A number with one of these words behind it. The word may also belong to what follows, as in "738291 rupaye nikalne ke
 * liye", so this counts only in a sentence that doesn't speak of a password. RuPay is also a kind of card.
 */
const MAYBE_AMOUNT = pattern(
  String.raw`(?<![\d,.])${NUMBER}(?=\s+(?:${words(String.raw`debited|credited|kat[ei]?|का\s+भुगतान|कटे|निकाले`)}|${CAME_IN}))`,
  String.raw`(?<![\d,.])${NUMBER}(?=\s*${words(String.raw`${CURRENCY}|rupay(?!\s+card)`)})`,
);
const NO_PASSWORD_BY_ITS_LOOK = pattern(...BY_ITS_LOOK, ...LOOKS_LIKE_AN_AMOUNT);
/** The full stop in "OTP for card no. 4521" ends nothing, nor does one after the word OTP. */
const SENTENCE_END = pattern(
  String.raw`[\n।!?;]`,
  String.raw`(?<!${CODE}|${words("ltd|pvt|co|st")}|${words("no|nos|num|ref|rs|re|dt|a/c|ac|acc?t|नं|सं|रु|रू")}(?=\.\s+[\dx*]))\.\s`,
);

/** Signs without a space that hold a digit. A full stop belongs to them only inside of a number. */
const TOKEN = String.raw`(?<code>(?=[\p{L}\p{M}@#$%&*_+!-]*\d)[\p{L}\p{M}\d](?:[\p{L}\p{M}\d@#$%&*_+!-]|\.(?=\d))*)`;
const SHORTEST = 3;
/** The number of a payment is longer, and it may stand beside such a word as well. */
const LONGEST_BESIDE = 12;
/** And this is how long one may be if the word before it says that it is something else. */
const LONGEST_DOUBTFUL = 8;
/** "OTP is 738291", or any word with a digit in that place. On the same line a currency may stand before it. */
const RIGHT_AFTER = pattern(
  String.raw`${CODE}(?:[\s:=*"'(\[–-]|${words("is|are|hai|है|no|number|नंबर|संख्या")}\.?)*(?:(?<!\n\s*)(?:${words(CURRENCY)}|[₹$])[\s.:]*)??${TOKEN}`,
);
/** "OTP for a login at ASHA is AB1234" */
const AFTER_IS = pattern(String.raw`(?:${words("is|hai|है")}|[:=])[\s*"'(\[]*${TOKEN}`);
/** "AB1234 is your code" */
const BEFORE_IS = pattern(
  String.raw`(?<![\p{L}\p{M}\d@/.-])${TOKEN}[*"')\]]*\s+${words("is|hai|है|aapka|आपका|your")}`,
);
const ALONE = (one: string) => String.raw`(?<![\p{L}\p{M}\d])${one}(?![\p{L}\p{M}\d])`;
const ANYWHERE = pattern(
  // 738291, 7382 9164, 738-291
  ALONE(String.raw`\d{3,4}(?:[\s*_-]\d{3,4}){1,2}`),
  ALONE(String.raw`\d{4,8}`),
  // 73 82 91, 7 382 91, 7-3-8-2-9-1
  ALONE(String.raw`(?=(?:\d[\s*_-]?){4,9}(?!\d))\d{1,4}(?:[\s*_-]\d{1,4})+`),
  ALONE(String.raw`\d(?:[\s*_.-]\d){3,9}`),
  // A7X9K2, but not ASHA24
  ALONE(String.raw`(?=\d+[a-z]+\d|[a-z]+\d+[a-z])[a-z\d]{5,12}`),
);

interface Span {
  start: number;
  end: number;
}

const spansOf = (expression: RegExp, text: string): Span[] =>
  Array.from(text.matchAll(expression), ({ index, 0: whole, indices }) => {
    const [start, end] = indices?.groups?.code ?? [index, index + whole.length];
    return { start, end };
  });
const isFreeOf = (others: Span[]) => (one: Span) =>
  others.every(({ start, end }) => one.end <= start || end <= one.start);

/** "7391 64", "73-9164": whatever stands only a space or a hyphen away from a password is a part of it. */
const PART_AFTER = /^(?:\s|\s?[*_-]\s?)\d{1,5}(?![\p{L}\p{M}\d])/u;
const PART_BEFORE = /(?<![\p{L}\p{M}\d])\d{1,5}(?:\s|\s?[*_-]\s?)$/u;
/** Longer than any such part with what stands around it. */
const NEAR = 12;
const MOST_PARTS = 10;

function withAllParts({ start, end }: Span, text: string, isFree: (one: Span) => boolean): Span {
  const all = { start, end };
  for (let count = 0; count < MOST_PARTS; count += 1) {
    const { start: first, end: last } = all;
    const after = PART_AFTER.exec(text.slice(last, last + NEAR))?.[0].length ?? 0;
    if (after > 0 && isFree({ start: last, end: last + after })) all.end += after;
    const before = PART_BEFORE.exec(text.slice(Math.max(0, first - NEAR), first))?.[0].length ?? 0;
    if (before > 0 && isFree({ start: first - before, end: first })) all.start -= before;
    if (all.start === first && all.end === last) break;
  }
  return all;
}

/**
 * The amounts that have a currency. One right after a word such as OTP is a password all the same. And if a currency
 * stands between two numbers, the words around them tell which one it belongs to. If they don't, neither is an amount.
 */
function moneyIn(text: string, somethingElse: Span[]): Span[] {
  const find = (expression: RegExp) =>
    spansOf(expression, text).map((one) => withAllParts(one, text, isFreeOf(somethingElse)));
  const [rightAfter, afterIs] = [find(RIGHT_AFTER), find(AFTER_IS)];
  // "20.00 is your OTP" names no password, whatever it says.
  const beforeIs = find(BEFORE_IS).filter((one) => !/\.\d\d$/.test(text.slice(one.start, one.end)));
  const isIn = (one: Span, spans: Span[]) => !isFreeOf(spans)(one);
  const asSpan = (place?: [number, number]) => place && { start: place[0], end: place[1] };
  return Array.from(text.matchAll(MONEY)).flatMap(({ index, 0: whole, indices }) => {
    const { first, second, dollars, only } = indices?.groups ?? {};
    const [before, after] = [asSpan(first), asSpan(second)];
    if (before === undefined || after === undefined) {
      const isCode = isIn(asSpan(second ?? dollars ?? only) as Span, rightAfter);
      return isCode ? [] : [{ start: index, end: index + whole.length }];
    }
    if (isIn(before, [...rightAfter, ...somethingElse])) return [after];
    const isBefore = isIn(after, [...beforeIs, ...somethingElse]);
    if (isBefore === isIn(before, afterIs)) return [];
    return [isBefore ? before : after];
  });
}

function sentencesOnPasswords(text: string): Span[] {
  const ends = [...Array.from(text.matchAll(SENTENCE_END), ({ index }) => index), text.length];
  return ends
    .map((end, at) => ({ start: ends[at - 1] ?? 0, end }))
    .filter(({ start, end }) => SPEAKS_OF_ONE.test(text.slice(start, end)));
}

/** Where a password is named and none was found in the whole sentence: the rest of the sentence behind the name. */
function restsWithoutOne(sentences: Span[], text: string, codes: Span[]): Span[] {
  const names = spansOf(NAME, text);
  return sentences.flatMap(({ start, end }) => {
    const isInside = (one: Span) => start <= one.start && one.end <= end;
    const name = names.find(isInside);
    return name === undefined || codes.some(isInside) ? [] : [{ start: name.end, end }];
  });
}

/** The same text with plain digits. A hidden sign counts as one, or a password would show its end while it is typed. */
const withPlainDigits = (text: string) =>
  text.replace(/\p{Nd}|●/gu, (sign) =>
    sign === HIDDEN ? "0" : plainDigits(sign).padStart(sign.length),
  );

/** Put a sign in place of each letter and digit of a password. Its length stays, so all else keeps its place. */
export function hideCode(text: string): string {
  if (!SPEAKS_OF_ONE.test(text)) return text;
  const plain = withPlainDigits(text);
  const lengthOf = ({ start, end }: Span) =>
    plain.slice(start, end).replace(/[^\p{L}\p{M}\d]/gu, "").length;
  const somethingElse = spansOf(SOMETHING_ELSE, plain);
  const money = moneyIn(plain, somethingElse);
  const others = [...money, ...somethingElse, ...spansOf(AMOUNT, plain)];
  const rightAfter = spansOf(RIGHT_AFTER, plain)
    .filter(isFreeOf(money))
    .map((one) => withAllParts(one, plain, isFreeOf(others)));
  const sentences = sentencesOnPasswords(plain);
  const maybePasswords = [...rightAfter, ...sentences];
  others.push(...spansOf(MAYBE_AMOUNT, plain).filter(isFreeOf(maybePasswords)));
  const beside = [...spansOf(AFTER_IS, plain), ...spansOf(BEFORE_IS, plain)].filter(
    (one) => lengthOf(one) <= LONGEST_BESIDE,
  );
  const codes = [
    ...rightAfter,
    ...[...beside, ...spansOf(ANYWHERE, plain)]
      .filter(isFreeOf(others))
      .map((one) => withAllParts(one, plain, isFreeOf(others))),
  ].filter((one) => lengthOf(one) >= SHORTEST);
  // "OTP to raise your limit is 738291", "Code to verify your account: 738291". If a sentence still lacks its password, then
  // what follows "is" or ":" is one, even if the word before it speaks of an amount or an account.
  const rests = restsWithoutOne(sentences, plain, codes);
  if (rests.length > 0) {
    const isOpen = isFreeOf([...money, ...spansOf(NO_PASSWORD_BY_ITS_LOOK, plain)]);
    const isInRest = (one: Span) =>
      rests.some(({ start, end }) => start <= one.start && one.end <= end);
    const doubtful = spansOf(AFTER_IS, plain)
      .filter((one) => isInRest(one) && isOpen(one))
      .map((one) => withAllParts(one, plain, isOpen));
    codes.push(
      ...doubtful.filter((one) => lengthOf(one) >= SHORTEST && lengthOf(one) <= LONGEST_DOUBTFUL),
    );
  }
  let hidden = text;
  for (const { start, end } of codes) {
    const signs = hidden
      .slice(start, end)
      .replace(/[\p{L}\p{M}\p{N}]/gu, (sign) => HIDDEN.repeat(sign.length));
    hidden = hidden.slice(0, start) + signs + hidden.slice(end);
  }
  return hidden;
}

/** What the tools get. They see that something stands there, but not what. */
export const forTools = (text: string): string =>
  SPEAKS_OF_ONE.test(text) ? text.replaceAll(HIDDEN, "0") : text;

/** The field for the sender is short, so the word that tells what a number is may be cut off. It is taken for granted. */
const AS_IF = "code. ";
export const hideInSender = (text: string): string => hideCode(AS_IF + text).slice(AS_IF.length);

export function senderForTools(text: string): string | null {
  const sender = text.trim().replaceAll(HIDDEN, "0");
  return sender === "" ? null : sender;
}
