/*!
indian-bank-sms-parser at revision e5363133cb41d8bf5f0ddf2c1ab1231dade89bb3
Packed by scripts/vendor-tools.ts. Do not edit.

MIT License

Copyright (c) 2026 Harsh Singh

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
// src/profiles/banks/axio.json
var axio_default = {
	bank: "Axio (Pay Later)",
	id: "axio",
	senders: ["AXIO"],
	generic_fallback: false,
	shortcut_keywords: ["availing Pay Later credit"],
	_comment: [
		"Axio sends bill notices, repayment confirmations and loan marketing.",
		"",
		"WHY generic_fallback IS false AND THE IGNORES MATTER: 'We have received",
		"your repayment ... You got a Personal loan upto Rs 4,00,000' contains the",
		"word 'received' and an amount. Allowlisting this sender without both guards",
		"lets the generic credit template match it and invent a 4 lakh rupee income.",
		"",
		"'Thank you for availing Pay Later credit of Rs274.0' is a REAL purchase: the",
		"lender pays the merchant, so it produces no bank SMS anywhere and is",
		"invisible unless captured here. The same caution applies to the other side --",
		"the monthly repayment leaves a bank account and must be a `transfer`, or the",
		"same spending is counted twice.",
		"",
		"The message names no merchant, so 'Pay Later' is the only payee available.",
		"A field pattern extracts from the text; it cannot inject a constant."
	],
	ignore: [
		{
			"pattern": "(?i)Pay\\s+Later\\s+bill",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)received\\s+your(\\s+\\w+)?\\s+repayment",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)(personal\\s+loan|loan\\s+upto|credit\\s+limit\\s+of|eligibility\\s+update)",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)(View\\s+Bill|Pay\\s+Now|Service\\s+(Update|Notice))",
			"reason": "not_transaction"
		}
	],
	templates: [{
		"id": "axio-paylater-drawdown",
		"_note": "Thank you for availing Pay Later credit of Rs274.0. For more info click ...",
		"detect": "(?i)availing\\s+Pay\\s+Later\\s+credit\\s+of\\s+Rs\\.",
		"direction": "debit",
		"channel": "other",
		"fields": {
			"amount": "(?i)availing\\s+Pay\\s+Later\\s+credit\\s+of\\s+Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
			"payee": "(?i)availing\\s+(?<payee>Pay\\s+Later)\\s+credit"
		}
	}]
};

// src/profiles/banks/cred.json
var cred_default = {
	bank: "CRED",
	id: "cred",
	senders: ["CREDIN", "CREDWL"],
	generic_fallback: false,
	shortcut_keywords: ["credited to your CRED wallet"],
	_comment: [
		"CRED traffic is entirely collect requests and reward notices. The collect",
		"requests are caught by the global rule; these add the rest.",
		"A collect request is money being ASKED for, not moved. Approving one",
		"produces its own bank debit SMS, and most are never approved.",
		"",
		"A CRED wallet credit is a load, not income -- same treatment as a PayZapp",
		"load, so a consumer should treat it as a transfer rather than spending."
	],
	ignore: [{
		"pattern": "(?i)(cashback|reward|CRED\\s+coins|scratch\\s+card)",
		"reason": "not_transaction"
	}, {
		"pattern": "(?i)Click\\s+here\\s+to\\s+approve",
		"reason": "pre_debit_notice"
	}],
	templates: [{
		"id": "cred-wallet-load",
		"_note": "Update from CRED wallet: Rs.243.00 has been successfully credited to your CRED wallet. Your updated ... balance is Rs.243.00.",
		"detect": "(?i)credited\\s+to\\s+your\\s+CRED\\s+wallet",
		"direction": "credit",
		"channel": "wallet",
		"fields": {
			"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)\\s+has\\s+been",
			"payee": "(?i)to\\s+your\\s+(?<payee>CRED\\s+wallet)"
		}
	}]
};

// src/profiles/banks/exbank.json
var exbank_default = {
	bank: "Example Bank",
	id: "exbank",
	example: true,
	senders: ["EXBANK"],
	shortcut_keywords: [
		"Sent Rs",
		"debited",
		"credited",
		"spent",
		"withdrawn"
	],
	_comment: [
		"A SYNTHETIC bank, not a real one.",
		"It exists so the parser, the fixtures and the ingest pipeline are covered",
		"by tests before any real bank profile exists, and so a contributor has a",
		"worked example to copy. Real profiles go alongside it as banks/<bank>.json",
		"and must be written against real masked samples, never guessed.",
		"Backslashes are doubled because this is JSON. Patterns use PCRE named",
		"groups. Text has already been normalized: every ₹ / Rs / Rs. / INR has",
		"become a literal 'Rs.' immediately before the digits."
	],
	templates: [
		{
			"id": "exbank-upi-debit",
			"detect": "(?im)^Sent\\s+Rs\\.",
			"direction": "debit",
			"channel": "upi",
			"ignore": [{
				"pattern": "(?i)will be debited",
				"reason": "pre_debit_notice"
			}],
			"fields": {
				"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)A\\/?C\\s*[*xX]*(?<account>\\d{3,4})",
				"payee": "(?im)^To\\s+(?<payee>.+)$",
				"vpa": "(?i)(?<vpa>[a-z0-9._\\-]{2,}@[a-z]{2,})",
				"ref": "(?i)Ref(?:\\s*No)?\\.?\\s*(?<ref>\\d{12})",
				"date": "(?i)On\\s+(?<date>\\d{2}\\/\\d{2}\\/\\d{2})"
			},
			"date_format": "d/m/y"
		},
		{
			"id": "exbank-card",
			"detect": "(?i)\\bspent\\b[\\s\\S]{0,40}\\bcard\\b",
			"direction": "debit",
			"channel": "card",
			"fields": {
				"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)card\\s*(?:no\\.?)?\\s*[*xX]*(?<account>\\d{3,4})",
				"payee": "(?i)\\bat\\s+(?<payee>[A-Za-z0-9][A-Za-z0-9 .&'-]{2,40}?)(?=\\s*(?:$|\\n|\\bon\\b|\\bref\\b|[,.;]))",
				"ref": "(?i)Ref(?:\\s*No)?\\.?\\s*(?<ref>\\d{12})",
				"date": "(?i)On\\s+(?<date>\\d{2}\\/\\d{2}\\/\\d{2})"
			},
			"date_format": "d/m/y"
		},
		{
			"id": "exbank-atm",
			"detect": "(?i)\\bwithdrawn\\b[\\s\\S]{0,60}\\bATM\\b",
			"direction": "debit",
			"channel": "atm",
			"fields": {
				"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)A\\/?C\\s*[*xX]*(?<account>\\d{3,4})",
				"ref": "(?i)Ref(?:\\s*No)?\\.?\\s*(?<ref>\\d{12})",
				"date": "(?i)On\\s+(?<date>\\d{2}\\/\\d{2}\\/\\d{2})"
			},
			"date_format": "d/m/y"
		},
		{
			"id": "exbank-credit",
			"detect": "(?i)\\b(credited|refund(?:ed)?)\\b",
			"direction": "credit",
			"channel": "upi",
			"fields": {
				"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)A\\/?C\\s*[*xX]*(?<account>\\d{3,4})",
				"payee": "(?i)\\bfrom\\s+(?<payee>[A-Za-z0-9][A-Za-z0-9 .&'-]{2,40}?)(?=\\s*(?:$|\\n|\\bon\\b|\\bref\\b|\\bavl\\b|[,.;]))",
				"vpa": "(?i)(?<vpa>[a-z0-9._\\-]{2,}@[a-z]{2,})",
				"ref": "(?i)Ref(?:\\s*No)?\\.?\\s*(?<ref>\\d{12})",
				"date": "(?i)On\\s+(?<date>\\d{2}\\/\\d{2}\\/\\d{2})"
			},
			"date_format": "d/m/y"
		}
	]
};

// src/profiles/banks/hdfc.json
var hdfc_default = {
	bank: "HDFC Bank",
	id: "hdfc",
	senders: ["HDFCBK"],
	shortcut_keywords: [
		"Sent Rs",
		"Credit Alert",
		"Spent Rs",
		"Withdrawn Rs",
		"debited"
	],
	_comment: [
		"Written from ~1200 real masked HDFC messages spanning Oct 2025 - Sep 2026.",
		"Text has already been normalized, which rewrites every ₹ / Rs / Rs. / INR to",
		"a literal 'Rs.' immediately before the digits, so patterns only ever see 'Rs.'.",
		"Template order matters: the first whose detect matches wins, so the narrow",
		"card and ATM forms are listed before the broad UPI one.",
		"",
		"VERIFIED AGAINST THE BANK STATEMENT. Two message types were being thrown",
		"away that are the ONLY notification of a real movement:",
		"  - 'SIP Txn Successful' is a mutual-fund debit. 56 of them matched 56",
		"    O-MF- rows on the statement exactly. Only the 'Smart Move / registered'",
		"    form is a non-event, so the ignore now names that form specifically.",
		"  - 'Update! INR X deposited ... for NEFT Cr-' is salary. The bank sends no",
		"    other SMS for it.",
		"Do NOT add a bare 'SmartWealth' ignore: that is the app name and appears on",
		"the successful-SIP message too, which silently discarded every SIP debit."
	],
	ignore: [
		{
			"pattern": "(?i)SIP\\s+request\\s+is\\s+registered",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)Smart\\s+Move",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)\\btxns?\\s+on\\s+Non\\s+HDFC",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)two-step\\s+verification",
			"reason": "not_transaction"
		}
	],
	templates: [
		{
			"id": "hdfc-cc-spend",
			"_note": "Spent Rs.2049 On HDFC Bank Card 1001 At MERCHANT On 2025-11-11:11:04:40",
			"detect": "(?im)^Spent\\s+Rs\\.[\\d,.]+\\s+On\\s+HDFC\\s+Bank\\s+Card",
			"direction": "debit",
			"channel": "card",
			"fields": {
				"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)Card\\s*[xX*]*(?<account>\\d{3,4})",
				"payee": "(?i)\\bAt\\s+(?<payee>.+?)\\s+On\\s+\\d{4}-\\d{2}-\\d{2}",
				"date": "(?i)On\\s+(?<date>\\d{4}-\\d{2}-\\d{2}):\\d{2}:\\d{2}:\\d{2}"
			},
			"date_format": "Y-m-d"
		},
		{
			"id": "hdfc-dc-spend",
			"_note": "Spent Rs.2 From MERCHANT On 2025-12-16:09:40:54 Bal Rs.95853.26",
			"detect": "(?im)^Spent\\s+Rs\\.[\\d,.]+\\s+From\\s+",
			"direction": "debit",
			"channel": "card",
			"fields": {
				"amount": "(?i)^Spent\\s+Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"payee": "(?i)\\bFrom\\s+(?<payee>.+?)\\s+On\\s+\\d{4}-\\d{2}-\\d{2}",
				"date": "(?i)On\\s+(?<date>\\d{4}-\\d{2}-\\d{2}):\\d{2}:\\d{2}:\\d{2}"
			},
			"date_format": "Y-m-d"
		},
		{
			"id": "hdfc-atm",
			"_note": "Withdrawn Rs.800 From HDFC Bank Card x1002 At LOCATION On 2025-10-24:21:06:54 Bal Rs.40043.08",
			"detect": "(?im)^Withdrawn\\s+Rs\\.",
			"direction": "debit",
			"channel": "atm",
			"fields": {
				"amount": "(?i)^Withdrawn\\s+Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)Card\\s*[xX*]*(?<account>\\d{3,4})",
				"payee": "(?i)\\bAt\\s+(?<payee>.+?)\\s+On\\s+\\d{4}-\\d{2}-\\d{2}",
				"date": "(?i)On\\s+(?<date>\\d{4}-\\d{2}-\\d{2}):\\d{2}:\\d{2}:\\d{2}"
			},
			"date_format": "Y-m-d"
		},
		{
			"id": "hdfc-credit-alert",
			"_note": "Credit Alert!\\nRs.140.00 credited to HDFC Bank A/c XX1001 on 03-10-25 from VPA name@bank (UPI 1000...)",
			"detect": "(?im)^Credit\\s+Alert",
			"direction": "credit",
			"channel": "upi",
			"fields": {
				"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)A\\/?c\\s*[xX*]*(?<account>\\d{3,4})",
				"vpa": "(?i)VPA\\s+(?<vpa>[a-z0-9._\\-]{2,}@[a-z]{2,})",
				"payee": "(?i)from\\s+VPA\\s+(?<payee>[a-z0-9._\\-]{2,}@[a-z]{2,})",
				"ref": "(?i)\\(UPI\\s*(?:Ref\\s*No\\.?)?\\s*(?<ref>\\d{9,20})\\)",
				"date": "(?i)\\bon\\s+(?<date>\\d{2}-\\d{2}-\\d{2})\\b"
			},
			"date_format": "d-m-y"
		},
		{
			"id": "hdfc-imps-credit",
			"_note": "Received!\\nRs.5,000.00 in HDFC Bank A/c xx1001\\nOn 17-10-25\\nFor IMPS -SENDER- 1000...",
			"detect": "(?im)^Received!",
			"direction": "credit",
			"channel": "imps",
			"fields": {
				"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)A\\/?c\\s*[xX*]*(?<account>\\d{3,4})",
				"payee": "(?im)^For\\s+\\w+\\s*-\\s*(?<payee>.+?)\\s*-\\s*\\d+\\s*$",
				"ref": "(?im)^For\\s+[^\\n]*?-\\s*(?<ref>\\d{9,20})\\s*$",
				"date": "(?im)^On\\s+(?<date>\\d{2}-\\d{2}-\\d{2})$"
			},
			"date_format": "d-m-y"
		},
		{
			"id": "hdfc-imps-debit",
			"_note": "IMPS Rs.10,000.00\\nsent from HDFC Bank A/c XX1001 on 10-09-26\\nTo A/c xxxxxxxxxx1007\\nRef-1000...",
			"detect": "(?im)^IMPS\\s+Rs\\.",
			"direction": "debit",
			"channel": "imps",
			"fields": {
				"amount": "(?im)^IMPS\\s+Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)sent\\s+from\\s+HDFC\\s+Bank\\s+A\\/?c\\s*[xX*]*(?<account>\\d{3,4})",
				"payee": "(?im)^To\\s+A\\/?c\\s*[xX*]*(?<payee>\\d{3,4})",
				"ref": "(?i)Ref-?\\s*(?<ref>\\d{9,20})",
				"date": "(?i)\\bon\\s+(?<date>\\d{2}-\\d{2}-\\d{2})\\b"
			},
			"date_format": "d-m-y"
		},
		{
			"id": "hdfc-acct-transfer",
			"_note": "HDFC Bank:Rs. 14000.00 debited from a/c *1003 on 01/02/26 to a/c **1004 (UPI Ref No. 1000...)",
			"detect": "(?i)debited\\s+from\\s+a\\/?c[^\\n]*\\bto\\s+a\\/?c\\b",
			"direction": "debit",
			"channel": "upi",
			"fields": {
				"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)debited\\s+from\\s+a\\/?c\\s*[xX*]*(?<account>\\d{3,4})",
				"payee": "(?i)\\bto\\s+a\\/?c\\s*[xX*]*(?<payee>\\d{3,4})",
				"ref": "(?i)UPI\\s*Ref\\s*No\\.?\\s*(?<ref>\\d{9,20})",
				"date": "(?i)\\bon\\s+(?<date>\\d{2}\\/\\d{2}\\/\\d{2})\\b"
			},
			"date_format": "d/m/y"
		},
		{
			"id": "hdfc-netbanking-debit",
			"_note": "UPDATE: Rs.12,500.00 debited from HDFC Bank XX1001 on 08-JAN-26. Info: ... Avl bal:Rs.99,999.99",
			"detect": "(?im)^UPDATE:\\s*Rs\\.[\\d,.]+\\s+debited",
			"direction": "debit",
			"channel": "netbanking",
			"fields": {
				"amount": "(?i)^UPDATE:\\s*Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)debited\\s+from\\s+[^\\n]*?[xX*]{2,}(?<account>\\d{3,4})",
				"payee": "(?i)Info:\\s*(?<payee>[A-Za-z][A-Za-z .&'-]{1,40}?)\\s*(?=[\\d/]|$)",
				"date": "(?i)\\bon\\s+(?<date>\\d{2}-[A-Za-z]{3}-\\d{2})\\b"
			},
			"date_format": "d-M-y"
		},
		{
			"id": "hdfc-sip-debit",
			"_note": "SIP Txn Successful!\\nYour Monthly SIP for Rs.1000.0 placed on 23/05/2026 in MF HDFC Focused Fund.",
			"detect": "(?im)^SIP\\s+Txn\\s+Successful",
			"direction": "debit",
			"channel": "netbanking",
			"fields": {
				"amount": "(?i)SIP\\s+for\\s+Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"payee": "(?i)\\bin\\s+MF\\s+(?<payee>[^.\\n]{2,50})",
				"date": "(?i)placed\\s+on\\s+(?<date>\\d{2}\\/\\d{2}\\/\\d{4})"
			},
			"date_format": "d/m/Y"
		},
		{
			"id": "hdfc-neft-credit",
			"_note": "Update! Rs.50,000.00 deposited in HDFC Bank A/c XX1001 on 01-NOV-25 for NEFT Cr-IFSC-PAYER NAME-...-REF. Avl bal ...",
			"detect": "(?i)deposited\\s+in\\s+HDFC\\s+Bank\\s+A\\/?c",
			"direction": "credit",
			"channel": "netbanking",
			"fields": {
				"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)\\s+deposited",
				"account": "(?i)deposited\\s+in\\s+HDFC\\s+Bank\\s+A\\/?c\\s*[xX*]*(?<account>\\d{3,4})",
				"payee": "(?i)for\\s+(?:NEFT|IMPS|RTGS)\\s*Cr-[A-Z0-9]+-(?<payee>[^-\\n]{2,50})-",
				"date": "(?i)\\bon\\s+(?<date>\\d{2}-[A-Za-z]{3}-\\d{2})\\b"
			},
			"date_format": "d-M-y"
		},
		{
			"id": "hdfc-upi-debit",
			"_note": "Sent Rs.24.00\\nFrom HDFC Bank A/C *1001\\nTo PAYEE\\nOn 01/01/26\\nRef 1000...  (the common case)",
			"detect": "(?im)^Sent\\s+Rs\\.",
			"direction": "debit",
			"channel": "upi",
			"ignore": [{
				"pattern": "(?i)will\\s+be\\s+(debited|deducted)",
				"reason": "pre_debit_notice"
			}],
			"fields": {
				"amount": "(?im)^Sent\\s+Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)A\\/?C\\s*[xX*]*(?<account>\\d{3,4})",
				"payee": "(?im)^To\\s+(?<payee>.+)$",
				"vpa": "(?i)(?<vpa>[a-z0-9._\\-]{2,}@[a-z]{2,})",
				"ref": "(?im)^Ref\\s*(?:No\\.?)?\\s*(?<ref>\\d{9,20})",
				"date": "(?im)^On\\s+(?<date>\\d{2}\\/\\d{2}\\/\\d{2})$"
			},
			"date_format": "d/m/y"
		}
	]
};

// src/profiles/banks/icici.json
var icici_default = {
	bank: "ICICI Bank",
	id: "icici",
	senders: [
		"ICICIB",
		"ICICIT",
		"ICICIO"
	],
	shortcut_keywords: [
		"spent using ICICI Bank Card",
		"debited",
		"credited"
	],
	_comment: [
		"Written from ~200 real masked ICICI messages spanning Oct 2025 - Sep 2026.",
		"Almost all traffic is credit card spend. Those carry an 'Avl Limit', which is",
		"stripped before storage exactly like a balance.",
		"NOTE: these card spends plus the later credit-card bill payment are",
		"the classic double-count. Treat the bill payee as a transfer, not spending."
	],
	ignore: [{
		"pattern": "(?i)Statement\\s+is\\s+sent\\s+to",
		"reason": "not_transaction"
	}, {
		"pattern": "(?i)(Total|Minimum)\\s+Amount\\s+Due",
		"reason": "not_transaction"
	}],
	templates: [
		{
			"id": "icici-card-spend",
			"_note": "Rs.474.00 spent using ICICI Bank Card XX1002 on 01-Jun-26 on MERCHANT. Avl Limit: Rs.84,701.00.",
			"detect": "(?i)spent\\s+using\\s+ICICI\\s+Bank\\s+Card",
			"direction": "debit",
			"channel": "card",
			"fields": {
				"amount": "(?i)^Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)\\s+spent",
				"account": "(?i)Card\\s*[xX*]*(?<account>\\d{3,4})",
				"payee": "(?i)on\\s+\\d{1,2}-[A-Za-z]{3}-\\d{2}\\s+on\\s+(?<payee>[^.\\n]{2,60})",
				"date": "(?i)\\bon\\s+(?<date>\\d{1,2}-[A-Za-z]{3}-\\d{2})\\s+on\\b"
			},
			"date_format": "d-M-y"
		},
		{
			"id": "icici-card-spend-alt",
			"_note": "Rs.16,275.00 spent on ICICI Bank Card XX1005 on 15-Aug-26 at MERCHANT Avl Lmt: Rs.53,789.23",
			"detect": "(?i)spent\\s+on\\s+ICICI\\s+Bank\\s+Card",
			"direction": "debit",
			"channel": "card",
			"fields": {
				"amount": "(?im)^Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)\\s+spent",
				"account": "(?i)Card\\s*[xX*]*(?<account>\\d{3,4})",
				"payee": "(?i)\\bat\\s+(?<payee>.+?)(?=\\s*(?:Avl|$|\\n|\\.))",
				"date": "(?i)\\bon\\s+(?<date>\\d{1,2}-[A-Za-z]{3}-\\d{2})\\b"
			},
			"date_format": "d-M-y"
		},
		{
			"id": "icici-card-bill-paid",
			"_note": [
				"Payment of Rs.4,535.00 has been received on your ICICI Bank Credit Card XX1005 ... on 23-MAR-26.",
				"This is you paying your own card bill. It pairs with a debit",
				"from the funding bank, so treat it as a transfer, or the",
				"same money is counted twice."
			],
			"detect": "(?i)Payment\\s+of\\s+Rs\\.[\\d,.]+\\s+has\\s+been\\s+received\\s+on\\s+your",
			"direction": "credit",
			"channel": "card",
			"fields": {
				"amount": "(?i)Payment\\s+of\\s+Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)Credit\\s+Card\\s*[xX*]*(?<account>\\d{3,4})",
				"date": "(?i)\\bon\\s+(?<date>\\d{1,2}-[A-Za-z]{3}-\\d{2})\\b",
				"payee": "(?i)(?<payee>ICICI\\s+Bank\\s+Credit\\s+Card)"
			},
			"date_format": "d-M-y"
		},
		{
			"id": "icici-refund",
			"_note": "MERCHANT refund of Rs 760.00 credited to A/c on 16-AUG-26.",
			"detect": "(?i)refund\\s+of\\s+Rs\\.",
			"direction": "credit",
			"channel": "card",
			"fields": {
				"amount": "(?i)refund\\s+of\\s+Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"payee": "(?im)^(?<payee>.+?)\\s+refund\\s+of\\s+Rs\\.",
				"date": "(?i)\\bon\\s+(?<date>\\d{1,2}-[A-Za-z]{3}-\\d{2})\\b"
			},
			"date_format": "d-M-y"
		},
		{
			"id": "icici-acct-debit",
			"_note": "Rs.X debited from ICICI Bank Account XX1002 on DD-Mon-YY.",
			"detect": "(?i)debited\\s+from\\s+ICICI",
			"direction": "debit",
			"channel": "netbanking",
			"fields": {
				"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)Account\\s*[xX*]*(?<account>\\d{3,4})",
				"payee": "(?i);\\s*(?<payee>[^.\\n]{2,60})\\s+credited",
				"date": "(?i)\\bon\\s+(?<date>\\d{1,2}-[A-Za-z]{3}-\\d{2})\\b"
			},
			"date_format": "d-M-y"
		},
		{
			"id": "icici-acct-credit",
			"_note": "Rs.X credited to ICICI Bank Account XX1002 on DD-Mon-YY.",
			"detect": "(?i)credited\\s+to\\s+ICICI",
			"direction": "credit",
			"channel": "netbanking",
			"fields": {
				"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)Account\\s*[xX*]*(?<account>\\d{3,4})",
				"date": "(?i)\\bon\\s+(?<date>\\d{1,2}-[A-Za-z]{3}-\\d{2})\\b"
			},
			"date_format": "d-M-y"
		},
		{
			"id": "icici-reversal",
			"_note": "your transaction of Rs.1,234.00 on ICICI Bank Credit Card XX0000 at A MERCHANT dated 08-Aug-26 at 19:31:50 PM has been reversed.",
			"detect": "(?i)transaction\\s+of\\s+Rs\\.[\\d,.]+\\s+on\\s+ICICI\\s+Bank[\\s\\S]*has\\s+been\\s+reversed",
			"direction": "credit",
			"channel": "card",
			"fields": {
				"amount": "(?i)transaction\\s+of\\s+Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"payee": "(?i)\\bat\\s+(?<payee>.+?)\\s+dated\\b",
				"date": "(?i)\\bdated\\s+(?<date>\\d{1,2}-[A-Za-z]{3}-\\d{2})\\b",
				"account": "(?i)Card\\s+XX(?<account>\\d{4})"
			},
			"date_format": "d-M-y"
		}
	]
};

// src/profiles/banks/payzapp.json
var payzapp_default = {
	bank: "PayZapp Wallet (HDFC)",
	id: "payzapp",
	senders: ["PAYZAP"],
	generic_fallback: false,
	shortcut_keywords: ["credited to your PayZapp Wallet", "debited from your PayZapp Wallet"],
	_comment: [
		"HDFC's wallet. Written from 32 real messages, Oct 2025 onward.",
		"",
		"DOUBLE-COUNT WARNING. A wallet has two kinds of movement:",
		"  load  -- money entering the wallet from a bank or card. NOT income.",
		"  spend -- money leaving the wallet. This is the real expense.",
		"Counting a load as income inflates both sides of the books. The load is",
		"given a merchant ('PayZapp Wallet') precisely so a consumer can attach an",
		"'always: transfer' rule to it, the same treatment as an ICICI card bill.",
		"",
		"Checked against this owner's data: none of the 5 wallet loads matched an",
		"HDFC debit of the same amount within 24h, so the funding side is not in",
		"the SMS corpus. Re-check if a bank profile is added later.",
		"",
		"A wallet SPEND names no merchant at all -- 'Rs.60 debited from your PayZapp",
		"Wallet on ...' and nothing more. Leaving payee null is the honest result:",
		"these stay `pending` for manual categorization rather than being filed",
		"under a merchant we never actually learned."
	],
	ignore: [
		{
			"pattern": "(?i)bill\\s+of\\s+Rs\\.?\\s?[\\d,.]+\\s+is\\s+(generated|due)",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)Login\\s+attempt",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)will\\s+be\\s+deactivated",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)transactions\\s+on\\s+your\\s+PayZapp\\s+wallet\\s+have\\s+been",
			"reason": "not_transaction"
		}
	],
	templates: [{
		"id": "payzapp-wallet-spend",
		"_note": "Rs.60 debited from your PayZapp Wallet on 08-10-2025 13:37:29 / Bal: Rs.2440",
		"detect": "(?i)debited\\s+from\\s+your\\s+PayZapp\\s+Wallet",
		"direction": "debit",
		"channel": "wallet",
		"fields": {
			"amount": "(?im)^Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
			"date": "(?i)\\bon\\s+(?<date>\\d{2}-\\d{2}-\\d{4})"
		},
		"date_format": "d-m-Y"
	}, {
		"id": "payzapp-wallet-load",
		"_note": "Rs.2500 / credited to your PayZapp Wallet / On 08-10-2025 13:37:18 / Bal:Rs.2500",
		"detect": "(?i)credited\\s+to\\s+your\\s+PayZapp\\s+Wallet",
		"direction": "credit",
		"channel": "wallet",
		"fields": {
			"amount": "(?im)^Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
			"payee": "(?i)credited\\s+to\\s+your\\s+(?<payee>PayZapp\\s+Wallet)",
			"date": "(?im)^On\\s+(?<date>\\d{2}-\\d{2}-\\d{4})"
		},
		"date_format": "d-m-Y"
	}]
};

// src/profiles/banks/phonepe.json
var phonepe_default = {
	bank: "PhonePe",
	id: "phonepe",
	senders: ["PHONPE"],
	generic_fallback: false,
	shortcut_keywords: ["You've paid Rs"],
	_comment: [
		"Almost all PhonePe traffic is collect requests ('X has requested money'),",
		"which the global rules already reject as pre_debit_notice. The one genuine",
		"transaction type is a gift-card payment, which is spent from a PhonePe",
		"balance rather than a bank account, so it appears in no bank's SMS and",
		"would otherwise be missed entirely."
	],
	templates: [{
		"id": "phonepe-giftcard-payment",
		"_note": "You've paid Rs.3 via PhonePe gift card to MERCHANT on May 9, 2026 at 7:06:36 PM. ... Remaining balance Rs.0.",
		"detect": "(?i)You've\\s+paid\\s+Rs\\.[\\d,.]+\\s+via\\s+PhonePe",
		"direction": "debit",
		"channel": "wallet",
		"fields": {
			"amount": "(?i)You've\\s+paid\\s+Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
			"payee": "(?i)\\bto\\s+(?<payee>.+?)\\s+on\\s+[A-Z][a-z]{2}\\s+\\d{1,2},",
			"date": "(?i)\\bon\\s+(?<date>[A-Z][a-z]{2}\\s+\\d{1,2},\\s+\\d{4})"
		},
		"date_format": "M j, Y"
	}],
	ignore: [{
		"pattern": "(?i)initiated\\s+registration",
		"reason": "not_transaction"
	}, {
		"pattern": "(?i)UPI\\s+Circle\\s+payment\\s+request",
		"reason": "pre_debit_notice"
	}]
};

// src/profiles/banks/sbi.json
var sbi_default = {
	bank: "State Bank of India",
	id: "sbi",
	senders: ["SBI"],
	shortcut_keywords: [
		"debited by",
		"credited by",
		"trf to",
		"Credited INR"
	],
	_comment: [
		"Written from 37 real non-OTP SBI messages spanning Oct 2025 - Aug 2026.",
		"SBI uses at least 17 sender variants (SBIUPI, SBIINB, SBIBNK, CBSSBI,",
		"SBIPSG ...), each with its own route decoration, so the allowlist matches",
		"the substring 'SBI' rather than trying to enumerate them.",
		"",
		"THE THING THAT MAKES SBI DIFFERENT: it often writes the amount with no",
		"currency marker at all -- 'debited by 305.0', not 'debited by Rs.305.00'.",
		"Normalization only rewrites an existing marker, so it cannot help here and",
		"every amount pattern below has to treat 'Rs.' as optional. A pattern copied",
		"from another bank will silently extract nothing.",
		"Note also '305.0' means 305 rupees 0 paise, which Money::toPaise handles by",
		"padding the fraction on the right."
	],
	ignore: [
		{
			"pattern": "(?i)has\\s+requested\\s+Rs\\.?[\\d,]",
			"reason": "pre_debit_notice"
		},
		{
			"pattern": "(?i)\\bUr\\s+\\d+(?:st|nd|rd|th)\\s+UPI\\s+Txn",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)Money\\s+will\\s+always\\s+be\\s+deducted",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)could\\s+not\\s+be\\s+issued",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)(YONO|PMSBY|Beware\\s+of\\s+fraudsters|cyber\\s+hygiene|revoke\\s+the\\s+consent)",
			"reason": "not_transaction"
		}
	],
	templates: [
		{
			"id": "sbi-upi-debit",
			"_note": "Dear UPI user A/C X1001 debited by 305.0 on date 08Oct25 trf to PAYEE Refno 1000... (amount has no Rs)",
			"detect": "(?i)debited\\s+by\\s+(?:Rs\\.)?\\s?[\\d,]+[^\\n]*\\btrf\\s+to\\b",
			"direction": "debit",
			"channel": "upi",
			"fields": {
				"amount": "(?i)debited\\s+by\\s+(?:Rs\\.)?\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)A\\/?C\\s*[xX*]*(?<account>\\d{3,6})",
				"payee": "(?i)\\btrf\\s+to\\s+(?<payee>.+?)\\s+Refno\\b",
				"ref": "(?i)Refno\\.?\\s*(?<ref>\\d{6,20})",
				"date": "(?i)on\\s+date\\s+(?<date>\\d{2}[A-Za-z]{3}\\d{2})"
			},
			"date_format": "dMy"
		},
		{
			"id": "sbi-upi-credit",
			"_note": "Dear SBI User, your A/c X1003-credited by Rs.90 on 28Apr26 transfer from PAYEE Ref No 1000...",
			"detect": "(?i)credited\\s+by\\s+(?:Rs\\.)?\\s?[\\d,]+[^\\n]*\\btransfer\\s+from\\b",
			"direction": "credit",
			"channel": "upi",
			"fields": {
				"amount": "(?i)credited\\s+by\\s+(?:Rs\\.)?\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)A\\/?c\\s*[xX*]*(?<account>\\d{3,6})\\s*-?\\s*credited",
				"payee": "(?i)\\btransfer\\s+from\\s+(?<payee>.+?)\\s+Ref\\s*No\\b",
				"ref": "(?i)Ref\\s*No\\.?\\s*(?<ref>\\d{6,20})",
				"date": "(?i)\\bon\\s+(?<date>\\d{2}[A-Za-z]{3}\\d{2})\\b"
			},
			"date_format": "dMy"
		},
		{
			"id": "sbi-imps-credit",
			"_note": "Your a/c no. XXXXXXXX4338 is credited by Rs.2.00 on 17-04-26 by a/c linked to mobile 1XXXXXX111-SENDER (IMPS Ref# 1000...)",
			"detect": "(?i)is\\s+credited\\s+by\\s+(?:Rs\\.)?\\s?[\\d,]+[^\\n]*\\blinked\\s+to\\s+mobile\\b",
			"direction": "credit",
			"channel": "imps",
			"fields": {
				"amount": "(?i)is\\s+credited\\s+by\\s+(?:Rs\\.)?\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)a\\/?c\\s+no\\.?\\s*[xX*]*(?<account>\\d{3,6})",
				"payee": "(?i)linked\\s+to\\s+mobile\\s+[\\dxX]+\\s*-\\s*(?<payee>[^(\\n]+?)\\s*\\(",
				"ref": "(?i)IMPS\\s*Ref\\s*#?\\s*(?<ref>\\d{6,20})",
				"date": "(?i)\\bon\\s+(?<date>\\d{2}-\\d{2}-\\d{2})\\b"
			},
			"date_format": "d-m-y"
		},
		{
			"id": "sbi-cash-deposit",
			"_note": "Your A/C XXXXX100002 Credited Rs.31,700.00 on 28/01/26 -Deposited by Cash by SELF. Avl Bal ...",
			"detect": "(?i)Credited\\s+(?:Rs\\.)?\\s?[\\d,]+[^\\n]*-\\s*Deposited\\s+by\\b",
			"direction": "credit",
			"channel": "other",
			"fields": {
				"amount": "(?i)Credited\\s+(?:Rs\\.)?\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)A\\/?C\\s*[xX*]*(?<account>\\d{3,6})",
				"payee": "(?i)-\\s*Deposited\\s+by\\s+(?<payee>[^.\\n]+?)(?=\\s*(?:Avl|\\.|$))",
				"date": "(?i)\\bon\\s+(?<date>\\d{2}\\/\\d{2}\\/\\d{2})\\b"
			},
			"date_format": "d/m/y"
		},
		{
			"id": "sbi-upi-reversal",
			"_note": "Your A/C XXXXX100002 has credit for UPI/REVERSAL/1000.../0112 of Rs 2.00 on 03/12/25. Avl Bal ...",
			"detect": "(?i)has\\s+credit\\s+for\\s+UPI\\/REVERSAL",
			"direction": "credit",
			"channel": "upi",
			"fields": {
				"amount": "(?i)\\bof\\s+(?:Rs\\.)?\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
				"account": "(?i)A\\/?C\\s*[xX*]*(?<account>\\d{3,6})",
				"payee": "(?i)(?<payee>UPI\\/REVERSAL)",
				"ref": "(?i)UPI\\/REVERSAL\\/(?<ref>\\d{6,20})",
				"date": "(?i)\\bon\\s+(?<date>\\d{2}\\/\\d{2}\\/\\d{2})\\b"
			},
			"date_format": "d/m/y"
		}
	]
};

// src/profiles/banks/zype.json
var zype_default = {
	bank: "Zype",
	id: "zype",
	senders: ["ZYPE"],
	generic_fallback: false,
	shortcut_keywords: [],
	_comment: [
		"Zype sends EMI reminders and auto-debit notices, never a completed payment.",
		"The actual debit shows up on the funding bank and is captured there.",
		"This profile exists only so those reminders are labelled precisely instead",
		"of being lumped in as sender_not_allowed."
	],
	ignore: [
		{
			"pattern": "(?i)(EMI\\s+payment|overdue\\s+interest|late\\s+payment\\s+penalty)",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)Pay\\s+Now\\s*:",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)credit\\s+line|loan\\s+(is\\s+)?(approved|ready|available)",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)EMI\\s+of\\s+Rs\\.?\\s?[\\d,]+\\s+is\\s+due",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)\\bis\\s+due\\s+on\\b",
			"reason": "not_transaction"
		},
		{
			"pattern": "(?i)statement\\s+has\\s+been\\s+generated",
			"reason": "not_transaction"
		}
	],
	templates: [{
		"id": "zype-disbursal",
		"_note": "Dear customer, Rs.7500 Zype loan was successfully transferred to your registered bank account ending 0000 - Zype",
		"detect": "(?i)Zype\\s+loan\\s+was\\s+successfully\\s+transferred",
		"direction": "credit",
		"channel": "transfer",
		"fields": {
			"amount": "(?i)Rs\\.?\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)\\s+Zype\\s+loan",
			"payee": "(?i)(?<payee>Zype)\\s+loan\\s+was\\s+successfully",
			"account": "(?i)account\\s+ending\\s+(?<account>\\d{4})"
		}
	}]
};

// src/profiles/generic.json
var generic_default = {
	bank: "Generic fallback",
	id: "generic",
	senders: [],
	shortcut_keywords: [
		"debited",
		"credited",
		"spent",
		"Sent Rs"
	],
	_comment: [
		"Last resort when no bank profile matched.",
		"Transactions parsed here are never auto-categorized and are flagged in",
		"Telegram as 'parsed with generic rules, check the amount', so these",
		"patterns are allowed to be approximate where a bank profile may not be.",
		"Text reaching these patterns has already been normalized, which rewrites",
		"every ₹ / Rs / Rs. / INR to a literal 'Rs.' immediately before the digits.",
		"No 'date' field on purpose: date formats vary too much between banks to",
		"guess, so the phone's received_at is used instead."
	],
	templates: [{
		"id": "generic-credit",
		"detect": "(?i)\\b(credited|refund(?:ed)?|received)\\b",
		"direction": "credit",
		"channel": null,
		"fields": {
			"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
			"account": "(?i)a\\/?c\\s*(?:no\\.?)?\\s*[*xX]*(?<account>\\d{3,6})",
			"payee": "(?i)\\b(?:from|by)\\s+(?<payee>[A-Za-z0-9][A-Za-z0-9 .&'-]{2,40}?)(?=\\s*(?:$|\\n|\\bon\\b|\\bref\\b|\\bupi\\b|\\bavl\\b|[,.;]))",
			"vpa": "(?i)(?<vpa>[a-z0-9._\\-]{2,}@[a-z]{2,})",
			"ref": "(?i)\\b(?:ref|rrn|utr|txn)(?:\\s*(?:no|id))?\\.?\\s*:?\\s*(?<ref>[A-Za-z0-9]{6,20})\\b"
		}
	}, {
		"id": "generic-debit",
		"detect": "(?i)\\b(debited|spent|sent|paid|withdrawn|purchase)\\b",
		"direction": "debit",
		"channel": null,
		"fields": {
			"amount": "(?i)Rs\\.\\s?(?<amount>[\\d,]+(?:\\.\\d{1,2})?)",
			"account": "(?i)a\\/?c\\s*(?:no\\.?)?\\s*[*xX]*(?<account>\\d{3,6})",
			"payee": "(?i)\\b(?:to|at|towards)\\s+(?<payee>[A-Za-z0-9][A-Za-z0-9 .&'-]{2,40}?)(?=\\s*(?:$|\\n|\\bon\\b|\\bref\\b|\\bupi\\b|\\bavl\\b|[,.;]))",
			"vpa": "(?i)(?<vpa>[a-z0-9._\\-]{2,}@[a-z]{2,})",
			"ref": "(?i)\\b(?:ref|rrn|utr|txn)(?:\\s*(?:no|id))?\\.?\\s*:?\\s*(?<ref>[A-Za-z0-9]{6,20})\\b"
		}
	}]
};

// src/regex.ts
const cache = /* @__PURE__ */ new Map();
function compile(pattern) {
	if (!pattern) return null;
	const hit = cache.get(pattern);
	if (hit !== void 0) return hit;
	let body = pattern;
	let flags = "u";
	const m = body.match(/^\(\?([a-zA-Z]+)\)/);
	if (m) {
		body = body.slice(m[0].length);
		for (const f of m[1]) if ("ims".includes(f)) flags += f;
	}
	let re = null;
	try {
		re = new RegExp(body, flags);
	} catch {
		console.error("spendie: invalid parser pattern:", pattern);
	}
	cache.set(pattern, re);
	return re;
}
function test(pattern, text) {
	return compile(pattern)?.test(text) ?? false;
}
function capture(pattern, text, group) {
	const re = compile(pattern);
	if (!re) return null;
	const m = text.match(re);
	if (!m) return null;
	const v = m.groups?.[group] ?? m[1] ?? null;
	return v === void 0 || v === "" ? null : v;
}

// src/balance.ts
function toPaise$1(raw) {
	const cleaned = raw.replace(/,/g, "").trim();
	if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
	const [whole, frac = ""] = cleaned.split(".");
	return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}
const PATTERNS = [
	{
		name: "avl_bal",
		re: /\b(?:avl|available|avbl|a\/v)\.?\s*bal(?:ance)?\b[^\n]{0,40}?(?:₹|INR|Rs)\.?\s*([\d,]+(?:\.\d{1,2})?)/i
	},
	{
		name: "balance_is",
		re: /\bbal(?:ance)?\s*(?:is|:|-)[^\n]{0,40}?(?:₹|INR|Rs)\.?\s*([\d,]+(?:\.\d{1,2})?)/i
	},
	{
		name: "account_dash",
		re: /\bA\/c\s*[Xx*]*\d{3,}\s*[-:]\s*(?:₹|INR|Rs)\.?\s*([\d,]+(?:\.\d{1,2})?)/i
	},
	{
		name: "avl_limit",
		re: /\b(?:avl|available)\.?\s*(?:limit|lmt)\b[^\n]{0,40}?(?:₹|INR|Rs)\.?\s*([\d,]+(?:\.\d{1,2})?)/i
	}
];
const ACCOUNT = /\b(?:A\/c|A\/C|Acct|Account|Card)\s*(?:no\.?)?\s*[Xx*]{0,6}(\d{3,6})\b/i;
function readBalance(text, hasMovement) {
	if (!text || hasMovement) return null;
	for (const { name, re } of PATTERNS) {
		const m = re.exec(text);
		if (!m) continue;
		const paise = toPaise$1(m[1]);
		if (paise === null) continue;
		const acct = ACCOUNT.exec(text);
		return {
			account_hint: acct ? acct[1] : null,
			balance_paise: paise,
			via: name
		};
	}
	return null;
}

// src/money.ts
function toPaise(amount) {
	const clean = String(amount).trim().replace(/[,\s₹]|Rs\.?|INR/gi, "");
	const m = clean.match(/^(\d+)(?:\.(\d{1,2}))?$/);
	if (!clean || !m) throw new Error(`not an amount: ${amount}`);
	const rupees = Number(m[1]);
	const paise = m[2] ? Number(m[2].padEnd(2, "0")) : 0;
	return rupees * 100 + paise;
}
function tryToPaise(amount) {
	if (amount === null || amount === void 0) return null;
	try {
		return toPaise(amount);
	} catch {
		return null;
	}
}

// src/parser.ts
const GLOBAL_IGNORE = [
	{
		pattern: /\b(will\s+(be|always\s+be)\s+(auto-?\s*)?(debited|deducted|charged)|is\s+due\s+for\s+payment|e-?mandate|standing\s+instruction)\b/i,
		reason: "pre_debit_notice"
	},
	{
		pattern: /\b(has\s+requested\s+(a\s+payment\s+of\s+)?(money|Rs\.?\s?[\d,]|INR)|sent\s+you\s+an\s+AutoPay\s+request)/i,
		reason: "pre_debit_notice"
	},
	{
		pattern: /\b(failed|declined|unsuccessful|was\s+not\s+successful|could\s+not\s+be\s+processed|has\s+been\s+rejected)\b/i,
		reason: "failed"
	},
	{
		pattern: /\b(click\s+here|apply\s+now|t&c\s+apply|terms\s+apply|unsubscribe|pre-?approved|lowest\s+interest)\b/i,
		reason: "not_transaction"
	},
	{
		pattern: /\b(amount\s+due\s+of|is\s+due\s+by|statement\s+is\s+sent|minimum\s+(amount\s+)?due)\b/i,
		reason: "not_transaction"
	},
	{
		pattern: /\bmandate\b[^\n]*\b(is\s+successfully\s+)?(created|registered|cancelled|canceled|revoked|paused)\b/i,
		reason: "not_transaction"
	},
	{
		pattern: /\b(USD|EUR|GBP|AED|SGD|AUD|CAD|JPY|CHF|THB|MYR)\s?[\d,]+(?:\.\d{1,2})?\s+(spent|debited|charged|withdrawn)\b/i,
		reason: "foreign_currency"
	}
];
const OTP_PATTERN = /\b(otp|one[\s-]?time[\s-]?(password|passcode|pin)|verification\s+code|security\s+code|access\s+code|login\s+code)\b/i;
const MOVEMENT_PATTERN = /\b(debited|credited|sent|spent|paid|withdrawn|received|transferred|purchase|txn|transaction|refund)\b/i;
var Parser = class Parser {
	banks;
	generic;
	storeBalance;
	requireKnownSender;
	tz;
	constructor(banks, generic, opts = {}) {
		this.banks = [...banks].sort((a, b) => String(a.id).localeCompare(String(b.id)));
		this.generic = generic;
		this.storeBalance = opts.storeBalance ?? false;
		this.requireKnownSender = opts.requireKnownSender ?? true;
		this.tz = opts.timezone ?? "Asia/Kolkata";
	}
	static normalize(text) {
		let t = text.replace(/\r\n|\r/g, "\n");
		t = t.replace(/(?:₹|\bINR|\bRs)\.?\s*(?=\d)/gi, "Rs.");
		t = t.replace(/[^\S\n]+/g, " ");
		t = t.replace(/ *\n */g, "\n");
		t = t.replace(/\n{2,}/g, "\n");
		return t.trim();
	}
	static async hash(normalizedText, sender) {
		const data = new TextEncoder().encode(`${normalizedText}|${String(sender ?? "").trim().toUpperCase()}`);
		const digest = await crypto.subtle.digest("SHA-256", data);
		return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
	}
	static isOtp(text) {
		return OTP_PATTERN.test(text);
	}
	static stripBalance(text) {
		const patterns = [
			/\b(avl|available|avbl|a\/v)\.?\s*(bal|balance|limit|lmt)\s*[:.]?\s*Rs\.\s*[\d,]+(?:\.\d{1,2})?/gi,
			/\bbal(?:ance)?\s*(?:is|:|\.)?\s*Rs\.\s*[\d,]+(?:\.\d{1,2})?/gi,
			/\b(avl|available|avbl|a\/v)\.?\s*(bal|balance|limit|lmt)\b[^\n]*/gi,
			/\bclear\s+bal(ance)?\b[^\n]*/gi
		];
		let t = text;
		for (const p of patterns) t = t.replace(p, "");
		t = t.replace(/ *\n */g, "\n").replace(/[ ,.;-]+\n/g, "\n").replace(/\n{2,}/g, "\n");
		return t.trim().replace(/[ ,.;-]+$/, "");
	}
	async parse(rawText, sender, receivedAt) {
		const text = Parser.normalize(rawText);
		const result = {
			status: "unparsed",
			ignore_reason: null,
			profile: null,
			bank_id: null,
			generic: false,
			text: this.storeBalance ? text : Parser.stripBalance(text),
			hash: await Parser.hash(text, sender),
			tx: null,
			balance: readBalance(text, MOVEMENT_PATTERN.test(text))
		};
		if (Parser.isOtp(text)) return {
			...result,
			status: "ignored",
			ignore_reason: "otp"
		};
		const bank = this.chooseBank(text, sender);
		if (!bank && this.requireKnownSender && String(sender ?? "").trim() !== "") return {
			...result,
			status: "ignored",
			ignore_reason: "sender_not_allowed"
		};
		for (const rule of GLOBAL_IGNORE) if (rule.pattern.test(text)) return {
			...result,
			status: "ignored",
			ignore_reason: rule.reason
		};
		if (bank) {
			const bankReason = ignoreReason(bank.ignore, text);
			if (bankReason) return {
				...result,
				status: "ignored",
				ignore_reason: bankReason
			};
			for (const t of bank.templates ?? []) {
				if (!test(t.detect, text)) continue;
				const reason = ignoreReason(t.ignore, text);
				if (reason) return {
					...result,
					status: "ignored",
					ignore_reason: reason
				};
				const tx = this.extract(t, text, receivedAt);
				if (tx) return {
					...result,
					status: "parsed",
					bank_id: bank.id,
					profile: `${bank.id}/${t.id}`,
					tx
				};
			}
		}
		const allowGeneric = !bank || bank.generic_fallback !== false;
		if (this.generic && allowGeneric) for (const t of this.generic.templates ?? []) {
			if (!test(t.detect, text)) continue;
			if (ignoreReason(t.ignore, text)) continue;
			const tx = this.extract(t, text, receivedAt);
			if (tx) return {
				...result,
				status: "parsed",
				generic: true,
				bank_id: "generic",
				profile: `generic/${t.id}`,
				tx
			};
		}
		if (/\b(avl|available|avbl)\.?\s*(bal|balance)\b/i.test(text) && !MOVEMENT_PATTERN.test(text)) return {
			...result,
			status: "ignored",
			ignore_reason: "not_transaction"
		};
		return result;
	}
	chooseBank(text, sender) {
		const s = String(sender ?? "").trim().toUpperCase();
		if (s !== "") {
			for (const bank of this.banks) for (const code of bank.senders ?? []) if (code && s.includes(String(code).toUpperCase())) return bank;
			return null;
		}
		for (const bank of this.banks) {
			if (bank.example) continue;
			for (const t of bank.templates ?? []) if (test(t.detect, text)) return bank;
		}
		return null;
	}
	extract(t, text, receivedAt) {
		const f = t.fields ?? {};
		const paise = tryToPaise(capture(f.amount, text, "amount"));
		if (paise === null || paise <= 0) return null;
		const payee = capture(f.payee, text, "payee");
		const vpa = capture(f.vpa, text, "vpa");
		return {
			direction: t.direction ?? "debit",
			channel: t.channel ?? null,
			amount_paise: paise,
			account_hint: capture(f.account, text, "account"),
			payee_raw: payee ? payee.trim() : null,
			vpa: vpa ? vpa.trim().toLowerCase() : null,
			ref: capture(f.ref, text, "ref"),
			occurred_at: this.occurredAt(t, f, text, receivedAt)
		};
	}
	occurredAt(t, f, text, receivedAt) {
		const raw = capture(f.date, text, "date");
		if (!raw || !t.date_format) return receivedAt;
		const parsed = parseByFormat(raw.trim(), t.date_format, this.tz);
		if (parsed === null) return receivedAt;
		if (startOfLocalDay(receivedAt, this.tz) - parsed <= 172800) return receivedAt;
		return parsed + 43200;
	}
};
function ignoreReason(rules, text) {
	for (const r of rules ?? []) if (r.pattern && test(r.pattern, text)) return r.reason ?? "not_transaction";
	return null;
}
const MONTHS = {
	jan: 1,
	feb: 2,
	mar: 3,
	apr: 4,
	may: 5,
	jun: 6,
	jul: 7,
	aug: 8,
	sep: 9,
	oct: 10,
	nov: 11,
	dec: 12
};
function parseByFormat(value, format, tz) {
	let re = "";
	const order = [];
	for (const ch of format) if (ch === "d") {
		re += "(\\d{2})";
		order.push("d");
	} else if (ch === "j") {
		re += "(\\d{1,2})";
		order.push("d");
	} else if (ch === "m") {
		re += "(\\d{2})";
		order.push("m");
	} else if (ch === "n") {
		re += "(\\d{1,2})";
		order.push("m");
	} else if (ch === "M") {
		re += "([A-Za-z]{3})";
		order.push("M");
	} else if (ch === "y") {
		re += "(\\d{2})";
		order.push("y");
	} else if (ch === "Y") {
		re += "(\\d{4})";
		order.push("Y");
	} else re += ch.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&");
	const m = value.match(new RegExp(`^${re}$`));
	if (!m) return null;
	let day = 1, month = 1, year = 1970;
	order.forEach((kind, i) => {
		const v = m[i + 1];
		if (kind === "d") day = Number(v);
		else if (kind === "m") month = Number(v);
		else if (kind === "M") month = MONTHS[v.toLowerCase()] ?? 0;
		else if (kind === "y") year = 2e3 + Number(v);
		else if (kind === "Y") year = Number(v);
	});
	if (!month || month > 12 || !day || day > 31) return null;
	const guess = Date.UTC(year, month - 1, day) / 1e3;
	return guess - tzOffsetSeconds(guess, tz);
}
function tzOffsetSeconds(epoch, tz) {
	const d = /* @__PURE__ */ new Date(epoch * 1e3);
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: tz,
		hour12: false,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit"
	}).formatToParts(d);
	const get = (t) => Number(parts.find((p) => p.type === t).value);
	return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second")) / 1e3 - epoch;
}
function startOfLocalDay(epoch, tz) {
	const off = tzOffsetSeconds(epoch, tz);
	const local = epoch + off;
	return Math.floor(local / 86400) * 86400 - off;
}

// src/index.ts
const BANK_PROFILES = [
	axio_default,
	cred_default,
	exbank_default,
	hdfc_default,
	icici_default,
	payzapp_default,
	phonepe_default,
	sbi_default,
	zype_default
];
const GENERIC_PROFILE = generic_default;
function createParser(opts = {}) {
	const { profiles = [], useGeneric = true, ...rest } = opts;
	return new Parser([...profiles, ...BANK_PROFILES], useGeneric ? GENERIC_PROFILE : null, rest);
}

export { createParser };
