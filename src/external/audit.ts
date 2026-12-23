/** Counts how much the test part of a public dataset shares with its training part. No text leaves this file. */
import { rupeesToPaise } from "../core/normalise.ts";
import { skeleton } from "../messages/overlap.ts";
import { cachedFile, readPinned } from "./load.ts";

/** The training part, then the test part. */
export const AUDITED = { source: "FinnAI SLM Data v4", files: ["train.jsonl", "test_sms.jsonl"] };

interface Row {
  task: string;
  template_id: string;
  /** The dataset's own mark for its split: the bank and the template, and for some rows the shop too. */
  split_key: string;
  bank: string;
  sms?: string;
  gold?: { amount?: string | null } | null;
}

/** The amount that one line of code finds: the number after the text's first rupee sign, "Rs" or "INR". */
const RUPEES = /(?:rs\.?|inr|₹)\s*(\d[\d,]*(?:\.\d{1,2})?)/i;

/** An amount that this line misses: "Rupees" written out before or after the number. */
const SPELLED_OUT = /\brupees?\s*\d|\d\s*rupees?\b/i;

export function countOverlap(trainRows: Row[], testRows: Row[]) {
  // The files also hold chats, which have no bank message.
  const train = trainRows.filter(({ task }) => task === "sms");
  const test = testRows.filter(({ task }) => task === "sms");
  const wording = ({ sms = "" }: Row) => skeleton(sms, []);
  // A template is used for many banks, so the second count also masks every bank that the dataset names.
  const names = [...new Set([...train, ...test].map(({ bank }) => bank))]
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const anyBank = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join("|")})(?![\\p{L}\\p{N}])`, "giu");
  // A number is masked by the comparison of wordings.
  const withoutBanks = ({ sms = "" }: Row) => skeleton(sms.replace(anyBank, " 1 "), []);
  const unit = ({ bank, template_id }: Row) => `${bank}|${template_id}`;
  const byUnit = () => shared(unit);
  const shared = (of: (row: Row) => string | undefined) => {
    const known = new Set(train.map(of));
    return test.filter((row) => known.has(of(row)));
  };
  const templates = (rows: Row[]) => new Set(rows.map(({ template_id }) => template_id)).size;
  const byTemplate = shared(({ template_id }) => template_id);
  const withAmount = test.filter(({ gold }) => (gold?.amount ?? null) !== null);
  const inRupees = withAmount.filter(({ sms = "" }) => RUPEES.test(sms));
  return {
    trainMessages: train.length,
    testMessages: test.length,
    testMessagesWithTemplateInTrain: byTemplate.length,
    testTemplates: templates(test),
    testTemplatesInTrain: templates(byTemplate),
    testMessagesWithBankAndTemplateInTrain: byUnit().length,
    pairsOfBankAndTemplateInBoth: new Set(byUnit().map(unit)).size,
    testMessagesWithSplitKeyInTrain: shared(({ split_key }) => split_key).length,
    testMessagesWithSameTextInTrain: shared(({ sms }) => sms).length,
    testMessagesWithSameWordingInTrain: shared(wording).length,
    testMessagesWithSameWordingButForBanksInTrain: shared(withoutBanks).length,
    testMessagesWithAmount: withAmount.length,
    testMessagesWithRupeeAmount: inRupees.length,
    testMessagesWithRupeesSpelledOut: withAmount.filter(
      ({ sms = "" }) => !RUPEES.test(sms) && SPELLED_OUT.test(sms),
    ).length,
    rupeeAmountsFoundByOneRegex: inRupees.filter(({ sms = "", gold }) => {
      const found = rupeesToPaise(RUPEES.exec(sms)?.[1] ?? null);
      return found !== null && found === rupeesToPaise(gold?.amount ?? null);
    }).length,
  };
}

/** The counts for the pinned files. They must have been downloaded. */
export function auditFrom(cache?: string) {
  const files = AUDITED.files.map((file) => ({ file, ...cachedFile(AUDITED.source, file, cache) }));
  const [train = [], test = []] = files.map(({ path, sha256 }) =>
    readPinned(path, sha256)
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => JSON.parse(line) as Row),
  );
  return {
    source: AUDITED.source,
    files: files.map(({ file, sha256 }) => ({ path: file, sha256 })),
    counts: countOverlap(train, test),
  };
}
