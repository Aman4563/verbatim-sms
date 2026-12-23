/*!
smsledger at revision 4b15e490d5dac4c5f5f3535071b890b046dc74ee
Packed by scripts/vendor-tools.ts. Do not edit.

MIT License

Copyright (c) 2026 SETITUP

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
// src/merchant.ts
const LONG_ID = /^\d{6,}$/;
function withoutVpaHandle(raw) {
	const s = raw.trim();
	return s.match(/^([A-Za-z0-9._-]+)@[A-Za-z0-9]+$/)?.[1] ?? s;
}
function toWords(s) {
	return s.toLowerCase().split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
}
function cleanMerchant(raw) {
	if (!raw) return void 0;
	const s = withoutVpaHandle(raw).replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\d{6,} (?=\S)/, "");
	if (!s) return void 0;
	return s.split(" ").map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(" ");
}
function compileMerchants(def) {
	const categories = new Set(def.categories);
	const seen = /* @__PURE__ */ new Set();
	const entries = [];
	for (const m of def.merchants) {
		if (m.category !== void 0 && !categories.has(m.category)) throw new Error(`merchants: "${m.name}" has unknown category "${m.category}"`);
		for (const text of m.match) {
			const words = toWords(String(text));
			const key = words.join(" ");
			if (!key) throw new Error(`merchants: "${m.name}" has match text without letters or digits`);
			if (seen.has(key)) throw new Error(`merchants: match text "${key}" is used twice`);
			seen.add(key);
			entries.push({
				name: m.name,
				category: m.category,
				words
			});
		}
	}
	entries.sort((a, b) => b.words.length - a.words.length);
	return {
		gateways: new Set(def.gateways),
		entries
	};
}
function findKnown(words, merchants) {
	if (words.length === 0) return void 0;
	if (merchants.gateways.has(words[0]) || LONG_ID.test(words[0])) {
		const behind = findKnown(words.slice(1), merchants);
		if (behind) return behind;
	}
	return merchants.entries.find((e) => e.words.every((w, i) => words[i] === w));
}
function resolveMerchant(raw, merchants) {
	if (!raw) return {};
	const known = findKnown(toWords(withoutVpaHandle(raw)), merchants);
	if (!known) return { merchant: cleanMerchant(raw) };
	return known.category ? {
		merchant: known.name,
		category: known.category
	} : { merchant: known.name };
}

// src/parser.ts
const MONTHS = [
	"jan",
	"feb",
	"mar",
	"apr",
	"may",
	"jun",
	"jul",
	"aug",
	"sep",
	"oct",
	"nov",
	"dec"
];
const NOT_COMPLETED = /\b(?:declined|failed|unsuccessful)\b/i;
const STATUS_IN_COUNTERPARTY = /\s(?:declined|failed|unsuccessful)$|(?:\s(?:was|is|has been)|\d{2}[-/]\d{2}[-/]\d{2,4})\s(?:declined|failed|unsuccessful)\b/i;
function compileSender(source) {
	return new RegExp(`^(?:[A-Z]{2}-)?(?:${source})(?:-[A-Z])?$`, "i");
}
function compileTemplate(def) {
	return {
		def,
		senders: def.senders.map(compileSender),
		patterns: def.patterns.map((p) => ({
			def: p,
			re: new RegExp(`^(?:${p.regex})`, "i")
		}))
	};
}
function normalize(text) {
	return text.replace(/\s+/g, " ").trim();
}
function parseAmount(s) {
	return Math.round(parseFloat(s.replace(/,/g, "")) * 100) / 100;
}
function isCalendarDate(iso) {
	const date = /* @__PURE__ */ new Date(`${iso}T00:00:00Z`);
	return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso);
}
function parseDate(value, format = "dd/MM/yy") {
	const tokens = format.match(/yyyy|yy|MMM|MM|dd/g);
	if (!tokens) return void 0;
	const pattern = format.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/yyyy/, "(\\d{4})").replace(/yy/, "(\\d{2})").replace(/MMM/, "([A-Za-z]{3})").replace(/MM/, "(\\d{2})").replace(/dd/, "(\\d{2})");
	const m = value.match(new RegExp(`^${pattern}$`));
	if (!m) return void 0;
	let d = "", mo = "", y = "";
	tokens.forEach((t, i) => {
		const v = m[i + 1];
		if (t === "dd") d = v;
		else if (t === "MM") mo = v;
		else if (t === "MMM") mo = String(MONTHS.indexOf(v.toLowerCase()) + 1).padStart(2, "0");
		else if (t === "yy") y = `20${v}`;
		else if (t === "yyyy") y = v;
	});
	if (!d || !mo || mo === "00" || !y) return void 0;
	const iso = `${y}-${mo}-${d}`;
	return isCalendarDate(iso) ? iso : void 0;
}
function furthestMatch(source, sms) {
	for (let end = source.length - 1; end > 0; end--) {
		let m;
		try {
			m = sms.match(new RegExp(`^(?:${source.slice(0, end)})`, "i"));
		} catch {
			continue;
		}
		if (m?.[0]) return {
			matchedText: m[0],
			expectedNext: source.slice(end)
		};
	}
	return {
		matchedText: "",
		expectedNext: source
	};
}
var BaseParser = class {
	templates;
	merchants;
	constructor(templates, merchants) {
		this.templates = templates;
		this.merchants = merchants;
	}
	parse(text, opts = {}) {
		return this.run(text, opts);
	}
	explain(text, opts = {}) {
		const attempts = [];
		const result = this.run(text, opts, (attempt) => attempts.push(attempt));
		return {
			text: normalize(text),
			result,
			attempts
		};
	}
	run(text, opts, report) {
		const sms = normalize(text);
		let candidates = this.templates;
		if (opts.sender !== void 0) {
			candidates = this.templates.filter((t) => t.senders.some((r) => r.test(opts.sender)));
			if (candidates.length === 0) return {
				ok: false,
				reason: "no_sender_match"
			};
		}
		for (const t of candidates) for (const p of t.patterns) {
			const source = `${t.def.id}/${p.def.id}`;
			const m = sms.match(p.re);
			if (!m || !m.groups?.amount) {
				report?.({
					source,
					outcome: "no_match",
					...furthestMatch(p.def.regex, sms)
				});
				continue;
			}
			if (NOT_COMPLETED.test(sms.slice(m[0].length)) || STATUS_IN_COUNTERPARTY.test(m.groups.counterparty ?? "")) {
				report?.({
					source,
					outcome: "not_completed",
					matchedText: m[0],
					expectedNext: ""
				});
				return {
					ok: false,
					reason: "no_pattern_match"
				};
			}
			report?.({
				source,
				outcome: "matched",
				matchedText: m[0],
				expectedNext: ""
			});
			return {
				ok: true,
				transaction: this.build(t.def, p.def, m.groups)
			};
		}
		return {
			ok: false,
			reason: "no_pattern_match"
		};
	}
	build(t, p, g) {
		const txn = {
			amount: parseAmount(g.amount),
			currency: "INR",
			type: p.type,
			channel: p.channel,
			bank: t.bank,
			source: `${t.id}/${p.id}`
		};
		if (g.account) txn.accountLast4 = g.account.slice(-4);
		if (g.counterparty) {
			txn.counterparty = g.counterparty.trim();
			Object.assign(txn, resolveMerchant(txn.counterparty, this.merchants));
		}
		if (g.date) {
			const iso = parseDate(g.date, p.date_format);
			if (iso) txn.date = iso;
		}
		if (g.ref) txn.refNo = g.ref;
		if (g.balance) txn.balance = parseAmount(g.balance);
		return txn;
	}
};

// templates/merchants.yaml
var merchants_default = {
	categories: [
		"food",
		"groceries",
		"shopping",
		"travel",
		"fuel",
		"bills",
		"entertainment",
		"digital",
		"health",
		"investments"
	],
	gateways: [
		"payu",
		"razorpay",
		"rzp",
		"raz",
		"billdesk",
		"ccavenue",
		"cashfree",
		"paytm",
		"phonepe",
		"www"
	],
	merchants: [
		{
			"name": "Swiggy",
			"category": "food",
			"match": [
				"swiggy",
				"swiggystores",
				"swiggyupi"
			]
		},
		{
			"name": "Zomato",
			"category": "food",
			"match": [
				"zomato",
				"zomatoonline",
				"zomato online",
				"eternal limited"
			]
		},
		{
			"name": "Domino's",
			"category": "food",
			"match": [
				"dominos",
				"domino s",
				"jubilant foodworks"
			]
		},
		{
			"name": "McDonald's",
			"category": "food",
			"match": ["mcdonalds", "mcdonald s"]
		},
		{
			"name": "KFC",
			"category": "food",
			"match": ["kfc"]
		},
		{
			"name": "Pizza Hut",
			"category": "food",
			"match": ["pizza hut", "pizzahut"]
		},
		{
			"name": "Burger King",
			"category": "food",
			"match": ["burger king", "burgerking"]
		},
		{
			"name": "Starbucks",
			"category": "food",
			"match": ["starbucks", "tata starbucks"]
		},
		{
			"name": "Swiggy Instamart",
			"category": "groceries",
			"match": [
				"swiggy instamart",
				"swiggyinstamart",
				"instamart"
			]
		},
		{
			"name": "Blinkit",
			"category": "groceries",
			"match": ["blinkit", "grofers"]
		},
		{
			"name": "Zepto",
			"category": "groceries",
			"match": ["zepto", "zeptonow"]
		},
		{
			"name": "BigBasket",
			"category": "groceries",
			"match": ["bigbasket", "big basket"]
		},
		{
			"name": "JioMart",
			"category": "groceries",
			"match": ["jiomart", "jio mart"]
		},
		{
			"name": "DMart",
			"category": "groceries",
			"match": [
				"dmart",
				"d mart",
				"avenue supermarts"
			]
		},
		{
			"name": "Amazon",
			"category": "shopping",
			"match": ["amazon", "amazonin"]
		},
		{
			"name": "Flipkart",
			"category": "shopping",
			"match": ["flipkart"]
		},
		{
			"name": "Myntra",
			"category": "shopping",
			"match": ["myntra"]
		},
		{
			"name": "Meesho",
			"category": "shopping",
			"match": ["meesho"]
		},
		{
			"name": "AJIO",
			"category": "shopping",
			"match": ["ajio"]
		},
		{
			"name": "Nykaa",
			"category": "shopping",
			"match": ["nykaa"]
		},
		{
			"name": "Croma",
			"category": "shopping",
			"match": ["croma"]
		},
		{
			"name": "Reliance Digital",
			"category": "shopping",
			"match": ["reliance digital"]
		},
		{
			"name": "Decathlon",
			"category": "shopping",
			"match": ["decathlon"]
		},
		{
			"name": "IKEA",
			"category": "shopping",
			"match": ["ikea"]
		},
		{
			"name": "Uber",
			"category": "travel",
			"match": [
				"uber",
				"uber india",
				"uberindia"
			]
		},
		{
			"name": "Ola",
			"category": "travel",
			"match": [
				"olacabs",
				"ola cabs",
				"ani technologies"
			]
		},
		{
			"name": "Rapido",
			"category": "travel",
			"match": ["rapido", "roppen transportation"]
		},
		{
			"name": "IRCTC",
			"category": "travel",
			"match": ["irctc", "indian railway catering"]
		},
		{
			"name": "redBus",
			"category": "travel",
			"match": ["redbus", "red bus"]
		},
		{
			"name": "MakeMyTrip",
			"category": "travel",
			"match": ["makemytrip", "make my trip"]
		},
		{
			"name": "Goibibo",
			"category": "travel",
			"match": ["goibibo"]
		},
		{
			"name": "Cleartrip",
			"category": "travel",
			"match": ["cleartrip"]
		},
		{
			"name": "IndiGo",
			"category": "travel",
			"match": [
				"interglobe aviation",
				"indigo airlines",
				"goindigo"
			]
		},
		{
			"name": "Air India",
			"category": "travel",
			"match": ["air india", "airindia"]
		},
		{
			"name": "Indian Oil",
			"category": "fuel",
			"match": [
				"indian oil",
				"indianoil",
				"iocl"
			]
		},
		{
			"name": "HP Petrol",
			"category": "fuel",
			"match": ["hindustan petroleum", "hpcl"]
		},
		{
			"name": "Bharat Petroleum",
			"category": "fuel",
			"match": ["bharat petroleum", "bpcl"]
		},
		{
			"name": "Airtel",
			"category": "bills",
			"match": [
				"airtel",
				"airtelprepaid",
				"airtelpostpaid",
				"bharti airtel"
			]
		},
		{
			"name": "Jio",
			"category": "bills",
			"match": [
				"reliance jio",
				"jio prepaid",
				"jioprepaid",
				"jio recharge",
				"jio platforms"
			]
		},
		{
			"name": "Vi",
			"category": "bills",
			"match": [
				"vodafone idea",
				"vodafoneidea",
				"vi prepaid",
				"vi postpaid"
			]
		},
		{
			"name": "BSNL",
			"category": "bills",
			"match": ["bsnl"]
		},
		{
			"name": "KSEB",
			"category": "bills",
			"match": [
				"kseb",
				"ksebl",
				"kerala state electricity"
			]
		},
		{
			"name": "BESCOM",
			"category": "bills",
			"match": ["bescom"]
		},
		{
			"name": "Tata Power",
			"category": "bills",
			"match": ["tata power", "tatapower"]
		},
		{
			"name": "Netflix",
			"category": "entertainment",
			"match": ["netflix"]
		},
		{
			"name": "Spotify",
			"category": "entertainment",
			"match": ["spotify"]
		},
		{
			"name": "JioHotstar",
			"category": "entertainment",
			"match": [
				"jiohotstar",
				"jio hotstar",
				"hotstar",
				"disney hotstar"
			]
		},
		{
			"name": "BookMyShow",
			"category": "entertainment",
			"match": [
				"bookmyshow",
				"book my show",
				"bigtree entertainment"
			]
		},
		{
			"name": "PVR INOX",
			"category": "entertainment",
			"match": [
				"pvr",
				"pvr inox",
				"inox leisure"
			]
		},
		{
			"name": "Prime Video",
			"category": "entertainment",
			"match": [
				"prime video",
				"primevideo",
				"amazon prime"
			]
		},
		{
			"name": "YouTube",
			"category": "entertainment",
			"match": [
				"youtube",
				"google youtube",
				"youtubepremium"
			]
		},
		{
			"name": "Google Play",
			"category": "digital",
			"match": [
				"google play",
				"googleplay",
				"playstore"
			]
		},
		{
			"name": "Apple",
			"category": "digital",
			"match": [
				"apple services",
				"apple media services",
				"apple com bill",
				"appleservices"
			]
		},
		{
			"name": "Apollo Pharmacy",
			"category": "health",
			"match": ["apollo pharmacy", "apollopharmacy"]
		},
		{
			"name": "PharmEasy",
			"category": "health",
			"match": ["pharmeasy"]
		},
		{
			"name": "Tata 1mg",
			"category": "health",
			"match": ["tata 1mg", "1mg"]
		},
		{
			"name": "Netmeds",
			"category": "health",
			"match": ["netmeds"]
		},
		{
			"name": "Zerodha",
			"category": "investments",
			"match": ["zerodha"]
		},
		{
			"name": "Groww",
			"category": "investments",
			"match": ["groww", "nextbillion technology"]
		},
		{
			"name": "Upstox",
			"category": "investments",
			"match": ["upstox"]
		},
		{
			"name": "Amazon Pay",
			"match": ["amazon pay", "amazonpay"]
		},
		{
			"name": "Paytm",
			"match": ["paytm"]
		},
		{
			"name": "PhonePe",
			"match": ["phonepe"]
		},
		{
			"name": "Google Pay",
			"match": ["google pay", "googlepay"]
		},
		{
			"name": "Airtel Payments Bank",
			"match": ["airtel payments bank"]
		}
	]
};

// templates/federal.yaml
var federal_default = {
	id: "federal",
	bank: "Federal Bank",
	senders: ["FEDBNK", "FEDSMS"],
	patterns: [
		{
			"id": "upi-debit-vpa",
			"type": "debit",
			"channel": "upi",
			"date_format": "dd-MM-yyyy",
			"regex": "(?=.*Federal Bank)Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) debited (?:from your A/c )?(?:via|using) UPI on (?<date>\\d{2}-\\d{2}-\\d{4}) \\d{2}:\\d{2}(?::\\d{2})? to VPA (?<counterparty>.+)(?:\\.| - \\(UPI )Ref No (?<ref>\\d+)"
		},
		{
			"id": "upi-sent",
			"type": "debit",
			"channel": "upi",
			"date_format": "dd-MM-yyyy",
			"regex": "(?=.*Federal Bank)Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) sent via UPI on (?<date>\\d{2}-\\d{2}-\\d{4}) at \\d{2}:\\d{2}(?::\\d{2})? to (?<counterparty>.+)\\.Ref:(?<ref>\\d+)"
		},
		{
			"id": "upi-debit",
			"type": "debit",
			"channel": "upi",
			"date_format": "ddMMMyy",
			"regex": "(?=.*Federal Bank)Debited Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) from a/c X+(?<account>\\d{3,}) on (?<date>\\d{2}[A-Za-z]{3}\\d{2}) \\d{2}:\\d{2}(?::\\d{2})? via UPI to (?<counterparty>.+)\\. Ref (?<ref>\\d+)\\.Bal Rs (?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "card-debit",
			"type": "debit",
			"channel": "card",
			"date_format": "dd-MM-yyyy",
			"regex": "(?=.*Federal Bank)INR (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) spent on your credit card ending with (?<account>\\d{4}) at (?<counterparty>.+) on (?<date>\\d{2}-\\d{2}-\\d{4})\\. Available limit"
		},
		{
			"id": "debit-card",
			"type": "debit",
			"channel": "card",
			"date_format": "ddMMMyyyy",
			"regex": "(?=.*Federal Bank)Rs\\.(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) debited by \\w+ Txn using your card X+(?<account>\\d{3,}) at (?<counterparty>.+) on (?<date>\\d{2}[A-Za-z]{3}\\d{4}) \\d{2}:\\d{2}(?::\\d{2})?\\.BAL-Rs\\.(?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "atm-withdrawal",
			"type": "debit",
			"channel": "atm",
			"date_format": "ddMMMyy",
			"regex": "(?=.*Federal Bank)Rs ?(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) withdrawn@ ?.+? on (?<date>\\d{2}[A-Za-z]{3}\\d{2}) \\d{2}:\\d{2}(?::\\d{2})?(?: |\\.)Bal:? ?Rs ?(?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})(?: Ref (?<ref>\\d+))?"
		},
		{
			"id": "imps-credit",
			"type": "credit",
			"channel": "imps",
			"date_format": "ddMMMyyyy",
			"regex": "(?=.*Federal Bank)Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) credited to your A/c X+(?<account>\\d{3,}) via IMPS on (?<date>\\d{2}[A-Za-z]{3}\\d{4}) \\d{2}:\\d{2}(?::\\d{2})? IMPS Ref no (?<ref>\\d+) Bal:Rs (?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "cash-deposit",
			"type": "credit",
			"channel": "other",
			"date_format": "ddMMMyyyy",
			"regex": "(?=.*Federal Bank)Hi,Rs\\.(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) ?credited in your A/c X+(?<account>\\d{3,}) on (?<date>\\d{2}[A-Za-z]{3}\\d{4}) \\d{2}:\\d{2}(?::\\d{2})? using cash deposit .+?\\. Current Bal: Rs\\.(?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "account-credit",
			"type": "credit",
			"channel": "other",
			"date_format": "ddMMMyyyy",
			"regex": "(?=.*Federal Bank)Dear Customer, Rs\\.(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) credited to your A/c X+(?<account>\\d{3,}) on (?<date>\\d{2}[A-Za-z]{3}\\d{4}) \\d{2}:\\d{2}(?::\\d{2})?\\. BAL-Rs\\.(?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "deposit",
			"type": "credit",
			"channel": "other",
			"date_format": "ddMMMyy",
			"regex": "(?=.*Federal Bank)Deposited Rs\\. (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) in a/c X+(?<account>\\d{3,}) on (?<date>\\d{2}[A-Za-z]{3}\\d{2}) \\d{2}:\\d{2}(?::\\d{2})?"
		},
		{
			"id": "card-reversal",
			"type": "credit",
			"channel": "card",
			"date_format": "ddMMMyyyy",
			"regex": "(?=.*Federal Bank)Hi, Rs\\.(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) is reversed to your A/c X+(?<account>\\d{3,}) on (?<date>\\d{2}[A-Za-z]{3}\\d{4}) \\d{2}:\\d{2}(?::\\d{2})? for transaction using your Debit card at (?:(?<counterparty>.+))?\\. Avl Bal:Rs\\.(?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "upi-reversal",
			"type": "credit",
			"channel": "upi",
			"date_format": "dd-MM-yyyy",
			"regex": "(?=.*Federal Bank)Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) reversed to your X+(?<account>\\d{3,}) on (?<date>\\d{2}-\\d{2}-\\d{4}) for UPI Txn to (?<counterparty>.+)\\. UPI Ref No (?<ref>\\d+)"
		},
		{
			"id": "card-bill-payment",
			"type": "credit",
			"channel": "other",
			"date_format": "dd/MM/yyyy",
			"regex": "(?=.*Federal Bank)Payment of Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) is received towards your credit card number ending with (?<account>\\d{4}) on (?<date>\\d{2}/\\d{2}/\\d{4})"
		},
		{
			"id": "card-bill-payment-dashed",
			"type": "credit",
			"channel": "other",
			"date_format": "dd-MM-yyyy",
			"regex": "(?=.*Federal Bank)Payment of Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) is received towards your credit card number ending with (?<account>\\d{4}) on (?<date>\\d{2}-\\d{2}-\\d{4})"
		},
		{
			"id": "debit-card-spent",
			"type": "debit",
			"channel": "card",
			"date_format": "ddMMMyy",
			"regex": "(?=.*Federal Bank)Rs ?(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) spent@ ?(?<counterparty>.+) on (?<date>\\d{2}[A-Za-z]{3}\\d{2}) \\d{2}:\\d{2}(?::\\d{2})?\\.BAL:Rs(?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "mandate-executed",
			"type": "debit",
			"channel": "upi",
			"date_format": "dd-MM-yyyy",
			"regex": "(?=.*Federal Bank)Dear Customer, Your mandate with ref no- \\S+ registered \\w+ (?<counterparty>.+) for Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) successfully executed on (?<date>\\d{2}-\\d{2}-\\d{4}) \\d{2}:\\d{2}(?::\\d{2})?\\. TXN Ref No -(?<ref>\\d+)"
		}
	]
};

// templates/hdfc.yaml
var hdfc_default = {
	id: "hdfc",
	bank: "HDFC Bank",
	senders: ["HDFCBK", "HDFCBN"],
	patterns: [
		{
			"id": "upi-debit",
			"type": "debit",
			"channel": "upi",
			"date_format": "dd/MM/yy",
			"regex": "Sent Rs\\.?\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?) From HDFC Bank A/C \\*?(?<account>\\d{4}) To (?<counterparty>.+) On (?<date>\\d{2}/\\d{2}/\\d{2}) Ref (?<ref>\\d+)"
		},
		{
			"id": "upi-credit",
			"type": "credit",
			"channel": "upi",
			"date_format": "dd-MM-yy",
			"regex": "Credit Alert! Rs\\.?\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?) credited to HDFC Bank A/C (?:XX|\\*)?(?<account>\\d{4}) on (?<date>\\d{2}-\\d{2}-\\d{2}) from VPA (?<counterparty>.+) \\(UPI (?<ref>\\d+)\\)"
		},
		{
			"id": "card-debit",
			"type": "debit",
			"channel": "card",
			"date_format": "dd-MM-yyyy",
			"regex": "Rs\\.?\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?) spent on HDFC Bank Card (?:XX|\\*)?(?<account>\\d{4}) at (?<counterparty>.+) on (?<date>\\d{2}-\\d{2}-\\d{4})"
		}
	]
};

// templates/icici.yaml
var icici_default = {
	id: "icici",
	bank: "ICICI Bank",
	senders: ["ICICIT", "ICICIB"],
	patterns: [
		{
			"id": "upi-debit",
			"type": "debit",
			"channel": "upi",
			"date_format": "dd-MMM-yy",
			"regex": "ICICI Bank Acct X+(?<account>\\d{3,}) debited for Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2}); (?<counterparty>.+) credited\\. UPI:(?<ref>\\d+)"
		},
		{
			"id": "upi-credit",
			"type": "credit",
			"channel": "upi",
			"date_format": "dd-MMM-yy",
			"regex": "(?=.*ICICI Bank)Dear Customer, Acct X+(?<account>\\d{3,}) is credited with Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2}) from (?<counterparty>.+)\\. UPI:(?<ref>\\d+)"
		},
		{
			"id": "card-upi-debit",
			"type": "debit",
			"channel": "upi",
			"date_format": "dd-MMM-yy",
			"regex": "ICICI Bank Credit Card X+(?<account>\\d{3,}) debited for INR (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2}) for UPI-(?<ref>\\d+)-(?<counterparty>.+)\\. To dispute"
		},
		{
			"id": "card-debit",
			"type": "debit",
			"channel": "card",
			"date_format": "dd-MMM-yy",
			"regex": "(?:INR|Rs) (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) spent (?:using|on) ICICI Bank Card X+(?<account>\\d{3,}) on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2}) (?:on|at) (?<counterparty>.+)\\. Avl (?:Limit|Lmt):"
		},
		{
			"id": "atm-withdrawal",
			"type": "debit",
			"channel": "atm",
			"date_format": "dd-MMM-yy",
			"regex": "ICICI Bank Acc X+(?<account>\\d{3,}) debited Rs\\. (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2}) \\w+\\*CASH WDL\\*?\\.(?: \\w+ Bal Rs\\. (?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}))?"
		},
		{
			"id": "account-debit",
			"type": "debit",
			"channel": "other",
			"date_format": "dd-MMM-yy",
			"regex": "ICICI Bank Acc X+(?<account>\\d{3,}) (?:is debited with|debited) Rs\\. (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2}) \\w+\\*(?<counterparty>.+)\\. ?(?:Avl Bal|Available bal:) Rs\\. (?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "account-debit-amount-first",
			"type": "debit",
			"channel": "other",
			"date_format": "dd-MMM-yy",
			"regex": "Rs\\. (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) debited from ICICI Bank Acc X+(?<account>\\d{3,}) on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2}) \\w+\\*(?<counterparty>.+)\\. Bal Rs\\. (?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "autopay-debit",
			"type": "debit",
			"channel": "upi",
			"date_format": "dd-MMM-yy",
			"regex": "(?=.*ICICI Bank)Your account has been successfully debited with Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2}) towards (?<counterparty>.+) for (?:Upi Mandate|\\w+) AutoPay, RRN (?<ref>\\d+)"
		},
		{
			"id": "neft-credit",
			"type": "credit",
			"channel": "neft",
			"date_format": "dd-MMM-yy",
			"regex": "ICICI Bank Account X+(?<account>\\d{3,}) credited:Rs\\. (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2})\\. Info NEFT-(?<ref>\\w+)-(?<counterparty>.+)\\. Available Balance is Rs\\. (?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "account-credit",
			"type": "credit",
			"channel": "other",
			"date_format": "dd-MMM-yy",
			"regex": "(?:Your )?ICICI Bank Account X+(?<account>\\d{3,}) credited:Rs\\. (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2})\\. Info .+?\\. Available Balance is Rs\\. (?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "imps-credit",
			"type": "credit",
			"channel": "imps",
			"date_format": "dd-MMM-yy",
			"regex": "ICICI Bank Account X+(?<account>\\d{3,}) is credited with Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2}) by Account linked to mobile number [\\dX]+\\. IMPS Ref\\. no\\. (?<ref>\\d+)"
		},
		{
			"id": "upi-reversal",
			"type": "credit",
			"channel": "upi",
			"date_format": "dd-MMM-yy",
			"regex": "Dear Customer, your ICICI Bank Account X+(?<account>\\d{3,}) has been credited with Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2}) as reversal of transaction with UPI: (?<ref>\\d+)"
		},
		{
			"id": "card-bill-payment",
			"type": "credit",
			"channel": "other",
			"date_format": "dd-MMM-yy",
			"regex": "(?:Dear Customer, )?Payment of (?:INR|Rs\\.?) ?(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) (?:has been )?received (?:on your|towards your|for) ICICI Bank Credit Card (?:Account |no )?[\\dX]*?(?<account>\\d{4}) (?:through .+? )?on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2})"
		},
		{
			"id": "debit-card-mandate",
			"type": "debit",
			"channel": "card",
			"date_format": "dd/MM/yyyy",
			"regex": "Dear Customer, \\w+ have successfully processed the payment of INR (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) for (?<counterparty>.+), as per .+?, on (?<date>\\d{2}/\\d{2}/\\d{4}) for your ICICI Bank Debit Card X*(?<account>\\d{4})"
		},
		{
			"id": "card-refund",
			"type": "credit",
			"channel": "card",
			"date_format": "dd-MMM-yy",
			"regex": "Online Refund For .+? refund of Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) credited to your ICICI Bank Credit Card X+(?<account>\\d{3,}) on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2})"
		},
		{
			"id": "card-cashback",
			"type": "credit",
			"channel": "card",
			"date_format": "dd-MMM-yy",
			"regex": "\\w+! Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) \\w+ credited to ICICI Bank Credit Card on (?<date>\\d{2}-[A-Za-z]{3}-\\d{2})"
		},
		{
			"id": "card-dues-debit",
			"type": "debit",
			"channel": "other",
			"date_format": "dd-MMM-yy",
			"regex": "Your \\w+ Account X+(?<account>\\d{3,}) has been debited with Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) for outstanding \\w+ on ICICI Bank Credit Card"
		}
	]
};

// templates/sbi-card.yaml
var sbi_card_default = {
	id: "sbi-card",
	bank: "SBI Card",
	senders: ["SBICRD"],
	patterns: [
		{
			"id": "card-debit",
			"type": "debit",
			"channel": "card",
			"date_format": "dd/MM/yy",
			"regex": "Rs\\.(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) spent on your SBI Credit Card ending (?<account>\\d{4}) at (?<counterparty>.+) on (?<date>\\d{2}/\\d{2}/\\d{2})\\."
		},
		{
			"id": "emandate-debit",
			"type": "debit",
			"channel": "card",
			"date_format": "dd-MM-yy",
			"regex": "Transaction of Rs\\.(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) at (?<counterparty>.+) \\w+ E-mandate \\(.+?\\) registered by you at merchant has been debited to your SBI Credit Card ending (?<account>\\d{4}) on (?<date>\\d{2}-\\d{2}-\\d{2})"
		},
		{
			"id": "card-bill-payment",
			"type": "credit",
			"channel": "other",
			"date_format": "dd-MM-yy",
			"regex": "\\w+ have received payment of Rs\\.(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) via .+? & the \\w+ has been credited to your SBI Credit Card\\."
		}
	]
};

// templates/sbi.yaml
var sbi_default = {
	id: "sbi",
	bank: "State Bank of India",
	senders: [
		"SBIUPI",
		"SBIINB",
		"SBIPSG",
		"CBSSBI",
		"ATMSBI"
	],
	patterns: [
		{
			"id": "upi-debit",
			"type": "debit",
			"channel": "upi",
			"date_format": "ddMMMyy",
			"regex": "Dear UPI user A/C X(?<account>\\d{4}) debited by (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on date (?<date>\\d{2}[A-Za-z]{3}\\d{2}) trf to (?<counterparty>.+) Refno (?<ref>\\d+)"
		},
		{
			"id": "upi-credit",
			"type": "credit",
			"channel": "upi",
			"date_format": "ddMMMyy",
			"regex": "Dear SBI UPI User, ur A/cX(?<account>\\d{4}) credited by Rs\\.?(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}[A-Za-z]{3}\\d{2}) by (?:(?<counterparty>.+) )?\\(Ref no (?<ref>\\d+)\\)"
		},
		{
			"id": "upi-credit-transfer",
			"type": "credit",
			"channel": "upi",
			"date_format": "ddMMMyy",
			"regex": "Dear SBI User, your A/c X(?<account>\\d{4})-credited by Rs\\.?(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}[A-Za-z]{3}\\d{2}) transfer from (?<counterparty>.+) Ref No (?<ref>\\d+)"
		},
		{
			"id": "imps-credit",
			"type": "credit",
			"channel": "imps",
			"date_format": "dd-MM-yy",
			"regex": "(?=.*\\bSBI\\b)Dear Customer, Your a/c no\\. X+(?<account>\\d{4}) is credited by Rs\\.?(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}-\\d{2}-\\d{2}) by a/c linked to mobile [\\dX]+-(?<counterparty>.+) \\(IMPS Ref no (?<ref>\\d+)\\)"
		},
		{
			"id": "neft-credit",
			"type": "credit",
			"channel": "neft",
			"date_format": "dd/MM/yyyy",
			"regex": "(?=.*\\bSBI\\b)Dear Customer, INR (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) credited to your A/c No X+(?<account>\\d{4}) on (?<date>\\d{2}/\\d{2}/\\d{4}) through NEFT with UTR (?<ref>\\w+) by (?<counterparty>.+), INFO:"
		},
		{
			"id": "debit-card",
			"type": "debit",
			"channel": "card",
			"date_format": "ddMMMyy",
			"regex": "Dear Customer, transaction number (?<ref>\\d+) for Rs\\.(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) by SBI Debit Card X(?<account>\\d{4}) done at \\S+ on (?<date>\\d{2}[A-Za-z]{3}\\d{2}) at \\d{2}:\\d{2}(?::\\d{2})?\\.(?: Your \\w+ available balance is Rs\\.(?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}))?"
		},
		{
			"id": "atm-withdrawal",
			"type": "debit",
			"channel": "atm",
			"date_format": "ddMMMyy",
			"regex": "Dear SBI Customer, Rs\\.(?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) withdrawn at SBI ATM \\S+ from A/cX(?<account>\\d{4}) on (?<date>\\d{2}[A-Za-z]{3}\\d{2}) Transaction Number (?<ref>\\d+)\\.(?: Available Balance Rs\\.(?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}))?"
		},
		{
			"id": "cash-deposit",
			"type": "credit",
			"channel": "other",
			"date_format": "dd/MM/yy",
			"regex": "(?=.*\\bSBI\\b)Your A/C X+(?<account>\\d{3,}) Credited INR (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}/\\d{2}/\\d{2}) -Deposit of Cash at .+?\\. Avl Bal INR (?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "transfer-credit",
			"type": "credit",
			"channel": "other",
			"date_format": "dd/MM/yy",
			"regex": "(?=.*\\bSBI\\b)Your A/C X+(?<account>\\d{3,}) Credited INR (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}/\\d{2}/\\d{2}) -Deposit by transfer from (?<counterparty>.+)\\. Avl Bal INR (?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "transfer-debit",
			"type": "debit",
			"channel": "other",
			"date_format": "dd/MM/yy",
			"regex": "(?=.*\\bSBI\\b)Dear Customer, Your A/C X+(?<account>\\d{3,}) has a debit by transfer of Rs (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}/\\d{2}/\\d{2})\\. Avl Bal Rs (?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		},
		{
			"id": "account-debit",
			"type": "debit",
			"channel": "other",
			"date_format": "dd/MM/yy",
			"regex": "(?=.*\\bSBI\\b)Your AC X+(?<account>\\d{3,}) Debited INR (?<amount>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2}) on (?<date>\\d{2}/\\d{2}/\\d{2}) -(?<counterparty>.+)\\. Avl Bal INR (?<balance>\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})"
		}
	]
};

// our-entry.ts
const templates = [
	federal_default,
	hdfc_default,
	icici_default,
	sbi_card_default,
	sbi_default
];
const parser = new BaseParser(templates.map(compileTemplate), compileMerchants(merchants_default));

export { parser };
