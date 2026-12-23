/*!
omoi-sms-parser at revision 7a865eeae0f23abc826bdb783fc7ccc48ca95915
Packed by scripts/vendor-tools.ts. Do not edit.

MIT License

Copyright (c) 2026 Abhiraj Sinha

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// src/sender.ts
const BARE_NUMBER = /^\+?[\d\s]{7,}$/;
const DLT_HYPHENATED = /^[A-Z]{2}-[A-Z0-9]{3,9}(?:-[STPG])?$/i;
const DLT_LEGACY = /^[A-Z]{2}[A-Z0-9]{4,7}$/;
const BANK_HEADER_FAMILIES = [
	"HDFC",
	"PAYZAP",
	"ICICI",
	"ICBANK",
	"SBI",
	"ATMSBI",
	"CBSSBI",
	"AXIS",
	"AXSFIN",
	"KOTAK",
	"KTKREM",
	"IDFC",
	"YESBNK",
	"YESBK",
	"INDUS",
	"PNBSMS",
	"PNBINB",
	"BOBSMS",
	"BOBTXN",
	"BOBIBK",
	"CANBNK",
	"CAANBK",
	"UNION",
	"FEDBNK",
	"FEDBK",
	"RBLBNK",
	"RBLCRD",
	"AUBANK",
	"PAYTMB"
];
const BANK_HEADER = new RegExp(`^(?:${BANK_HEADER_FAMILIES.join("|")})[A-Z0-9]{0,3}$`);
function classifySender(sender) {
	const s = sender?.trim();
	if (!s) return "ABSENT";
	if (BARE_NUMBER.test(s)) return "UNTRUSTED";
	const hyphenated = DLT_HYPHENATED.test(s);
	if (!hyphenated && !DLT_LEGACY.test(s)) return "UNTRUSTED";
	const parts = s.toUpperCase().split("-");
	if (parts.length === 3 && parts[2] === "P") return "UNTRUSTED";
	return (hyphenated ? [parts[1]] : [parts[0], parts[0].slice(2)]).some((h) => BANK_HEADER.test(h)) ? "BANK" : "COMMERCIAL";
}
function canBook(trust) {
	return trust === "BANK";
}

// src/parser.ts
const AMOUNT_CAP_CENTS = 5e7;
const OTP_PATTERNS = [
	/\b\d{3,8}\s+is\s+(?:the\s+|your\s+|an?\s+)?(?:otp|one[- ]time\s+password|verification\s+code)\b/i,
	/\b(?:otp|one[- ]time\s+password|verification\s+code)\b[^\n]{0,60}?(?:\bis\b|:)\s*\d{3,8}\b/i,
	/\b(?:use|enter)\s+(?:otp|one[- ]time\s+password)\s*:?\s*\d{3,8}\b/i
];
const NON_FINANCIAL_PATTERNS = [
	/\b(?:cashback|coupon|voucher|discount|pre[- ]?approved|lucky draw)\b/i,
	/\b(?:declined|failed|unsuccessful)\b/i,
	/\b(?:returned unpaid|dishonou?red|bounced)\b/i,
	/\b(?:fixed deposit|matures on|maturity date)\b/i,
	/(?:rs\.?|inr|₹)\s?[\d,]+(?:\.\d{1,2})?\s*(?:off|cashback)\b/i,
	/\b(?:flat|upto|up to|at just|starting at|only)\s+(?:rs\.?|inr|₹)/i,
	/\b(?:shop now|buy now|claim now|t&c apply|terms and conditions apply)\b/i,
	/\b(?:congratulations|you have won|you've won)\b/i,
	/\bspent\b[^\n]{0,80}\bthis\s+(?:month|week|year)\b/i,
	/\bspend\s+(?:analysis|summary|report|insights)\b/i,
	/\bin the (?:last|past)\s+\d+\s+days\b/i
];
const CARD_BILL_PATTERNS = [
	/\bstatement\b/i,
	/\b(?:total|min(?:imum)?)\s+(?:amount\s+)?due\b/i,
	/\bbill\s+(?:has been\s+)?generated\b/i,
	/\bmin(?:imum)?\s+amt\b/i
];
const TOTAL_DUE_PATTERNS = [
	/\btotal\s+(?:amount\s+)?due\b\s*(?:is)?\s*[:\-]?\s*(?:rs\.?|inr|₹)\s?([\d,]+(?:\.\d{1,2})?)/i,
	/\bamount\s+due\b\s*(?:is)?\s*[:\-]?\s*(?:rs\.?|inr|₹)\s?([\d,]+(?:\.\d{1,2})?)/i,
	/\btotal\s+payment\s+of\s+(?:rs\.?|inr|₹)\s?([\d,]+(?:\.\d{1,2})?)/i
];
const MIN_DUE_PATTERNS = [/\bmin(?:imum)?\s+(?:amount\s+)?due\b\s*(?:is)?\s*[:\-]?\s*(?:rs\.?|inr|₹)\s?([\d,]+(?:\.\d{1,2})?)/i, /\bmin(?:imum)?\s+amt\s+(?:of\s+)?(?:rs\.?|inr|₹)\s?([\d,]+(?:\.\d{1,2})?)/i];
const DUE_DATE_PATTERNS = [/\bdue\s*(?:date|by|on)\b\s*[:\-]?\s*(\d{1,2}[-/ ][A-Za-z0-9]{2,4}[-/ ]\d{2,4})/i, /\bby\s+(\d{1,2}[-/ ][A-Za-z0-9]{2,4}[-/ ]\d{2,4})/i];
const REVERSAL_PATTERNS = [/\brevers(?:ed|al)\b/i];
const FUTURE_DEBIT_PATTERNS = [/\b(?:will|would|shall)\s+be\s+(?:debited|deducted|auto[- ]?debited|charged)\b/i, /\b(?:will|would|shall)\s+(?:be\s+)?(?:auto[- ]?debit|debit|deduct)\b/i];
const UPCOMING_PATTERNS = [...FUTURE_DEBIT_PATTERNS, /\b(?:reminder|due on|is due|scheduled for)\b/i];
const CREDIT_PATTERNS = [
	/\bcredited\b/i,
	/\brefund(?:ed)?\b/i,
	/\breceived\b/i
];
const DEBIT_VERBS = [
	/\bdebited\b/i,
	/\bwithdrawn\b/i,
	/\bdebit\s+by\s+transfer\b/i,
	/(?:rs\.?|inr|₹)\s?[\d,]+(?:\.\d{1,2})?\s+(?:\w+\s+){0,3}(?:spent|paid)\b/i,
	/\b(?:sent|paid)\s+(?:rs\.?|inr|₹)/i,
	/\bspent\s+card\s+(?:no\.?|number)?\s*[Xx*\d]/i,
	/\b(?:has been|was)\s+used\s+for\s+an?\s+(?:transaction|purchase)\s+of\s+(?:rs\.?|inr|₹)/i
];
const DEBIT_HINTS = [...DEBIT_VERBS, /\btxn\b/i];
const INFORMATIONAL_PATTERNS = [
	/\b(?:avl|available)\s*(?:bal|balance|lmt|limit)\b/i,
	/\bbalance\s+is\b/i,
	/\bcredit\s+limit\b/i,
	/\b(?:reward\s+points|points\s+worth|bonus\s+points)\b/i
];
const AMOUNT_PATTERNS = [
	/(?:Rs\.?|INR|₹)\s?([\d,]+(?:\.\d{1,2})?)/i,
	/\bdebited by\s+([\d,]+(?:\.\d{1,2})?)/i,
	/\btransaction of\s+([\d,]+(?:\.\d{1,2})?)/i
];
const BALANCE_CLAUSE_PATTERNS = [
	/\b(?:avl|avbl|available|total|updated|remaining)\.?\s*(?:credit\s+)?(?:bal(?:ance)?|lmt|limit)\b[^\d\n]{0,30}(?:rs\.?|inr|₹)?\s*[\d,]+(?:\.\d{1,2})?/gi,
	/\b(?:balance|credit\s+limit)\s*(?:is|:)[^\d\n]{0,20}(?:rs\.?|inr|₹)?\s*[\d,]+(?:\.\d{1,2})?/gi,
	/\boutstanding\b[^\d\n]{0,20}(?:rs\.?|inr|₹)?\s*[\d,]+(?:\.\d{1,2})?/gi
];
const REF_PATTERNS = [/\bref(?:erence)?\.?\s*(?:no|number)?\.?\s*:?\s*([A-Z]{0,5}\d{9,16})\b/i, /\butr\.?\s*(?:no|number)?\.?\s*:?\s*([A-Z]{0,5}\d{9,16})\b/i];
const MERCHANT_PATTERNS = [
	/\b(?:to|towards)\s+(?:VPA\s+)?([A-Za-z0-9][A-Za-z0-9._-]*@[A-Za-z][A-Za-z0-9.]*)/i,
	/\bInfo\b\s*[:\-]\s*([^.;\n]+)/i,
	/\b(?:at|to|towards)\s+([A-Za-z][A-Za-z0-9 .&'-]{1,40}?)(?=\s+(?:on|dated|ref|refno|upi|avl)\b|[.;,:(\n]|$)/i
];
function toPaise(raw) {
	const [rupees, paise = ""] = raw.replace(/,/g, "").split(".");
	return Number.parseInt(rupees, 10) * 100 + Number.parseInt(paise.slice(0, 2).padEnd(2, "0") || "0", 10);
}
function firstMatch(patterns, text) {
	for (const re of patterns) {
		const m = re.exec(text);
		if (m?.[1]) return m[1];
	}
	return null;
}
function leftmostMatch(patterns, text) {
	let best = null;
	for (const re of patterns) {
		const m = re.exec(text);
		if (m?.[1] && (best === null || m.index < best.index)) best = {
			value: m[1],
			index: m.index
		};
	}
	return best;
}
function any(patterns, text) {
	return patterns.some((re) => re.test(text));
}
function maskBalances(text) {
	return BALANCE_CLAUSE_PATTERNS.reduce((masked, re) => masked.replace(re, (m) => " ".repeat(m.length)), text);
}
function stripFutureClauses(text) {
	return FUTURE_DEBIT_PATTERNS.reduce((t, re) => t.replace(new RegExp(re.source, "gi"), " "), text);
}
function amountAt(text) {
	const m = leftmostMatch(AMOUNT_PATTERNS, maskBalances(text));
	if (m === null) return null;
	const cents = toPaise(m.value);
	return Number.isInteger(cents) && cents > 0 ? {
		cents,
		index: m.index
	} : null;
}
function amountCentsOf(text) {
	return amountAt(text)?.cents ?? null;
}
function merchantOf(fullText, amountIndex) {
	const text = fullText.slice(amountIndex);
	const merchant = firstMatch(MERCHANT_PATTERNS, text);
	if (!merchant) return null;
	return (merchant.includes("@") ? merchant.split("@")[0] : merchant).trim() || null;
}
function classifySms(body) {
	const text = body.trim();
	if (!text) return { kind: "non_financial" };
	if (any(OTP_PATTERNS, text)) return { kind: "non_financial" };
	if (any(NON_FINANCIAL_PATTERNS, text)) return { kind: "non_financial" };
	if (any(CARD_BILL_PATTERNS, text)) {
		const total = firstMatch(TOTAL_DUE_PATTERNS, text);
		const min = firstMatch(MIN_DUE_PATTERNS, text);
		return {
			kind: "card_bill",
			bill: {
				totalDueCents: total ? toPaise(total) : null,
				minDueCents: min ? toPaise(min) : null,
				dueDate: firstMatch(DUE_DATE_PATTERNS, text)
			}
		};
	}
	if (any(REVERSAL_PATTERNS, text)) return {
		kind: "reversal",
		amountCents: amountCentsOf(text),
		refId: firstMatch(REF_PATTERNS, text)
	};
	const completed = stripFutureClauses(text);
	const isDebitDirection = any(DEBIT_VERBS, completed);
	if (!isDebitDirection && any(UPCOMING_PATTERNS, text)) return { kind: "upcoming" };
	if (!isDebitDirection && any(CREDIT_PATTERNS, text)) return { kind: "credit" };
	const amount = amountAt(text);
	if (amount !== null && amount.cents > 5e7) return { kind: "financial_unparsed" };
	if (amount !== null && (isDebitDirection || any(DEBIT_HINTS, completed))) return {
		kind: "debit",
		parsed: {
			amountCents: amount.cents,
			merchantRaw: merchantOf(text, amount.index),
			refId: firstMatch(REF_PATTERNS, text)
		}
	};
	if (any(INFORMATIONAL_PATTERNS, text)) return { kind: "non_financial" };
	if (amount !== null) return { kind: "financial_unparsed" };
	return { kind: "non_financial" };
}

export { canBook, classifySender, classifySms };
