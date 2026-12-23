/*!
transaction-sms-parser at revision 9626d168970dc1e5175d8e4682e8cd2cb8e198a4
Packed by scripts/vendor-tools.ts. Do not edit.

MIT License

Copyright (c) 2022 Saurabh Gupta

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
// src/library/constants.ts
const availableBalanceKeywords = [
	"avbl bal",
	"available balance",
	"available limit",
	"available credit limit",
	"avbl. credit limit",
	"limit available",
	"a/c bal",
	"ac bal",
	"available bal",
	"avl bal",
	"updated balance",
	"total balance",
	"new balance",
	"bal",
	"avl lmt",
	"available"
];
const outstandingBalanceKeywords = ["outstanding"];
const wallets = [
	"paytm",
	"simpl",
	"lazypay",
	"amazon_pay"
];
const upiKeywords = [
	"upi",
	"ref no",
	"upi ref",
	"upi ref no",
	"ref"
];
const combinedWords = [
	{
		regex: /credit\scard/g,
		word: "c_card",
		type: "CARD"
	},
	{
		regex: /amazon\spay/g,
		word: "amazon_pay",
		type: "WALLET"
	},
	{
		regex: /uni\scard/g,
		word: "uni_card",
		type: "CARD"
	},
	{
		regex: /niyo\scard/g,
		word: "niyo",
		type: "ACCOUNT"
	},
	{
		regex: /slice\s*(credit|credt)?\s*card/g,
		word: "slice_card",
		type: "CARD"
	},
	{
		regex: /one\s*(credit|credt)?\s*card/g,
		word: "one_card",
		type: "CARD"
	}
];
const upiHandles = [
	"@BARODAMPAY",
	"@rbl",
	"@idbi",
	"@upi",
	"@aubank",
	"@axisbank",
	"@bandhan",
	"@dlb",
	"@indus",
	"@kbl",
	"@federal",
	"@sbi",
	"@uco",
	"@citi",
	"@citigold",
	"@dlb",
	"@dbs",
	"@freecharge",
	"@okhdfcbank",
	"@okaxis",
	"@oksbi",
	"@okicici",
	"@yesg",
	"@hsbc",
	"@idbi",
	"@icici",
	"@indianbank",
	"@allbank",
	"@kotak",
	"@ikwik",
	"@unionbankofindia",
	"@uboi",
	"@unionbank",
	"@paytm",
	"@ybl",
	"@axl",
	"@ibl",
	"@sib",
	"@yespay"
];

// src/library/utils.ts
const isNumber = (val) => !Number.isNaN(Number(val));
const trimLeadingAndTrailingChars = (str) => {
	const [first, last] = [str[0], str[str.length - 1]];
	let finalStr = Number.isNaN(Number(last)) ? str.slice(0, -1) : str;
	finalStr = Number.isNaN(Number(first)) ? finalStr.slice(1) : finalStr;
	return finalStr;
};
const extractBondedAccountNo = (accountNo) => {
	const strippedAccountNo = accountNo.replace("ac", "");
	return Number.isNaN(Number(strippedAccountNo)) ? "" : strippedAccountNo;
};
const processMessage = (message) => {
	let messageStr = message.toLowerCase();
	messageStr = messageStr.replace(/!/g, "");
	messageStr = messageStr.replace(/:/g, " ");
	messageStr = messageStr.replace(/\//g, "");
	messageStr = messageStr.replace(/=/g, " ");
	messageStr = messageStr.replace(/[{}]/g, " ");
	messageStr = messageStr.replace(/\n/g, " ");
	messageStr = messageStr.replace(/\r/g, " ");
	messageStr = messageStr.replace(/ending /g, "");
	messageStr = messageStr.replace(/x|[*]/g, "");
	messageStr = messageStr.replace(/is /g, "");
	messageStr = messageStr.replace(/with /g, "");
	messageStr = messageStr.replace(/no. /g, "");
	messageStr = messageStr.replace(/\bac\b|\bacct\b|\baccount\b/g, "ac");
	messageStr = messageStr.replace(/rs(?=\w)/g, "rs. ");
	messageStr = messageStr.replace(/rs /g, "rs. ");
	messageStr = messageStr.replace(/inr(?=\w)/g, "rs. ");
	messageStr = messageStr.replace(/inr /g, "rs. ");
	messageStr = messageStr.replace(/rs. /g, "rs.");
	messageStr = messageStr.replace(/rs.(?=\w)/g, "rs. ");
	messageStr = messageStr.replace(/debited/g, " debited ");
	messageStr = messageStr.replace(/credited/g, " credited ");
	for (const word of combinedWords) messageStr = messageStr.replace(word.regex, word.word);
	return messageStr.split(" ").filter((str) => str !== "");
};
const getProcessedMessage = (message) => {
	let processedMessage = [];
	if (typeof message === "string") processedMessage = processMessage(message);
	else processedMessage = message;
	return processedMessage;
};
const padCurrencyValue = (val) => {
	const [lhs, rhs] = val.split(".");
	return `${lhs}.${(rhs ?? "").padEnd(2, "0")}`;
};
const getNextWords = (source, searchWord, count = 1) => {
	const nextGroup = source.split(searchWord, 2)[1];
	if (nextGroup) return nextGroup.trim().split(/[^0-9a-zA-Z]+/gi, count).join(" ");
	return "";
};

// src/library/account.ts
const getCard = (message) => {
	let combinedCardName = "";
	const cardIndex = message.findIndex((word) => word === "card" || combinedWords.filter((w) => w.type === "CARD").some((w) => {
		if (w.word === word) {
			combinedCardName = w.word;
			return true;
		}
		return false;
	}));
	const card = {
		type: null,
		name: null,
		number: null
	};
	if (cardIndex !== -1) {
		card.number = message[cardIndex + 1];
		card.type = "CARD";
		if (Number.isNaN(Number(card.number))) return {
			type: combinedCardName ? card.type : null,
			name: combinedCardName,
			number: null
		};
		return card;
	}
	return {
		type: null,
		name: null,
		number: null
	};
};
const getAccount = (message) => {
	const processedMessage = getProcessedMessage(message);
	let accountIndex = -1;
	let account = {
		type: null,
		name: null,
		number: null
	};
	for (const [index, word] of processedMessage.entries()) if (word === "ac") {
		if (index + 1 < processedMessage.length) {
			const accountNo = trimLeadingAndTrailingChars(processedMessage[index + 1]);
			if (Number.isNaN(Number(accountNo))) continue;
			else {
				accountIndex = index;
				account.type = "ACCOUNT";
				account.number = accountNo;
				break;
			}
		} else continue;
	} else if (word.includes("ac")) {
		const extractedAccountNo = extractBondedAccountNo(word);
		if (extractedAccountNo === "") continue;
		else {
			accountIndex = index;
			account.type = "ACCOUNT";
			account.number = extractedAccountNo;
			break;
		}
	}
	if (accountIndex === -1) account = getCard(processedMessage);
	if (!account.type) {
		const wallet = processedMessage.find((word) => {
			return wallets.includes(word);
		});
		if (wallet) {
			account.type = "WALLET";
			account.name = wallet;
		}
	}
	if (!account.type) {
		const specialAccount = combinedWords.filter((word) => word.type === "ACCOUNT").find((w) => {
			return processedMessage.includes(w.word);
		});
		account.type = specialAccount?.type ?? null;
		account.name = specialAccount?.word ?? null;
	}
	if (account.number && account.number.length > 4) account.number = account.number.slice(-4);
	return account;
};

// src/library/balance.ts
const extractBalance = (index, message, length) => {
	let balance = "";
	let sawNumber = false;
	let invalidCharCount = 0;
	let char = "";
	let start = index;
	while (start < length) {
		char = message[start];
		if (char >= "0" && char <= "9") {
			sawNumber = true;
			balance += char;
		} else if (sawNumber) {
			if (char === ".") {
				if (invalidCharCount === 1) break;
				balance += char;
				invalidCharCount += 1;
			} else if (char !== ",") break;
		}
		start += 1;
	}
	return balance;
};
const findNonStandardBalance = (message, keyWordType = "AVAILABLE") => {
	const balKeywordRegex = `(${(keyWordType === "AVAILABLE" ? availableBalanceKeywords : outstandingBalanceKeywords).join("|")})`.replace("/", "\\/");
	const amountRegex = "([\\d]+\\.[\\d]+|[\\d]+)";
	let regex = new RegExp(`${balKeywordRegex}\\s*${amountRegex}`, "gi");
	let matches = message.match(regex);
	if (matches && matches.length > 0) {
		const balance = matches[0].split(" ").pop();
		return Number.isNaN(Number(balance)) ? "" : balance;
	}
	regex = new RegExp(`${amountRegex}\\s*${balKeywordRegex}`, "gi");
	matches = message.match(regex);
	if (matches && matches.length > 0) {
		const balance = matches[0].split(" ")[0];
		return Number.isNaN(Number(balance)) ? "" : balance;
	}
	return null;
};
const getBalance = (message, keyWordType = "AVAILABLE") => {
	const messageString = getProcessedMessage(message).join(" ");
	let indexOfKeyword = -1;
	let balance = "";
	const balanceKeywords = keyWordType === "AVAILABLE" ? availableBalanceKeywords : outstandingBalanceKeywords;
	for (const word of balanceKeywords) {
		indexOfKeyword = messageString.indexOf(word);
		if (indexOfKeyword !== -1) {
			indexOfKeyword += word.length;
			break;
		}
	}
	let index = indexOfKeyword;
	let indexOfRs = -1;
	let nextThreeChars = messageString.substr(index, 3);
	index += 3;
	while (index < messageString.length) {
		nextThreeChars = nextThreeChars.slice(1);
		nextThreeChars += messageString[index];
		if (nextThreeChars === "rs.") {
			indexOfRs = index + 2;
			break;
		}
		index += 1;
	}
	if (indexOfRs === -1) {
		balance = findNonStandardBalance(messageString) ?? "";
		return balance ? padCurrencyValue(balance) : null;
	}
	balance = extractBalance(indexOfRs, messageString, messageString.length);
	return balance ? padCurrencyValue(balance) : null;
};

// src/library/merchant.ts
const extractMerchantInfo = (message) => {
	const processedMessage = getProcessedMessage(message);
	const messageString = processedMessage.join(" ");
	const transactionDetails = {
		merchant: null,
		referenceNo: null
	};
	if (processedMessage.includes("vpa")) {
		const idx = processedMessage.indexOf("vpa");
		if (idx < processedMessage.length - 1) {
			const [name] = processedMessage[idx + 1].replaceAll(/\(|\)/gi, " ").split(" ");
			transactionDetails.merchant = name;
		}
	}
	let match = "";
	for (let i = 0; i < upiKeywords.length; i += 1) {
		const keyword = upiKeywords[i];
		if (messageString.indexOf(keyword) > 0) match = keyword;
	}
	if (match) {
		const nextWord = getNextWords(messageString, match);
		if (isNumber(nextWord)) transactionDetails.referenceNo = nextWord;
		else if (transactionDetails.merchant) {
			const [longestNumeric] = nextWord.split(/[^0-9]/gi).sort((a, b) => b.length - a.length)[0];
			if (longestNumeric) transactionDetails.referenceNo = longestNumeric;
		} else transactionDetails.merchant = nextWord;
		if (!transactionDetails.merchant) {
			const upiRegex = new RegExp(`[a-zA-Z0-9_-]+(${upiHandles.join("|")})`, "gi");
			const matches = messageString.match(upiRegex);
			if (matches && matches.length > 0) transactionDetails.merchant = matches[0].split(" ").pop() ?? null;
		}
	}
	return transactionDetails;
};

// src/library/engine.ts
const getTransactionAmount = (message) => {
	const index = getProcessedMessage(message).indexOf("rs.");
	if (index === -1) return "";
	let money = message[index + 1];
	money = money.replace(/,/g, "");
	if (Number.isNaN(Number(money))) {
		money = message[index + 2];
		money = money?.replace(/,/g, "");
		if (Number.isNaN(Number(money))) return "";
		return padCurrencyValue(money);
	}
	return padCurrencyValue(money);
};
const getTransactionType = (message) => {
	const creditPattern = /(?:credited|credit|deposited|added|received|refund|repayment)/gi;
	const debitPattern = /(?:debited|debit|deducted)/gi;
	const miscPattern = /(?:payment|spent|paid|used\s+at|charged|transaction\son|transaction\sfee|tran|booked|purchased|sent\s+to|purchase\s+of|spent\s+on)/gi;
	const messageStr = typeof message !== "string" ? message.join(" ") : message;
	if (debitPattern.test(messageStr)) return "debit";
	if (miscPattern.test(messageStr)) return "debit";
	if (creditPattern.test(messageStr)) return "credit";
	return null;
};
const getTransactionInfo$1 = (message) => {
	if (!message || typeof message !== "string") return {
		account: {
			type: null,
			number: null,
			name: null
		},
		balance: null,
		transaction: {
			type: null,
			amount: null,
			merchant: null,
			referenceNo: null
		}
	};
	const processedMessage = processMessage(message);
	const account = getAccount(processedMessage);
	const availableBalance = getBalance(processedMessage, "AVAILABLE");
	const transactionAmount = getTransactionAmount(processedMessage);
	const transactionType = [
		availableBalance,
		transactionAmount,
		account.number
	].filter((x) => x !== "").length >= 2 ? getTransactionType(processedMessage) : null;
	const balance = {
		available: availableBalance,
		outstanding: null
	};
	if (account && account.type === "CARD") balance.outstanding = getBalance(processedMessage, "OUTSTANDING");
	const { merchant, referenceNo } = extractMerchantInfo(message);
	return {
		account,
		balance,
		transaction: {
			type: transactionType,
			amount: transactionAmount,
			merchant,
			referenceNo
		}
	};
};

// src/index.ts
const getTransactionInfo = getTransactionInfo$1;

export { getTransactionInfo };
