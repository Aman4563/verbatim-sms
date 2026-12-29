# How the messages were made

This page covers the public messages.

<!-- counts:messages -->

[`data/dev.jsonl`](../data/dev.jsonl) holds 360 invented messages in 72 wordings, five of each:

|          | Payments | Other messages |
| -------- | -------- | -------------- |
| English  | 155      | 65             |
| Hinglish | 65       | 30             |
| Hindi    | 30       | 15             |

<!-- /counts -->

"Other" means that no payment was made: one-time passwords, declined payments, requests to pay, bills, offers, fraud
warnings, fake credits and the like. `npm run dev-set -- --check` builds the file again and compares it.

## Wording

Each wording is called a family, and gives five messages that differ only in their values. Some families
[count together](#independent-wordings). They are in [`src/messages/families/dev`](../src/messages/families/dev).

- **Drafted with AI assistance**, then every message was read by the same assistant and corrected. The
  labels were written by AI too, and [two further AI readers](#two-further-readers) labelled every message again.
  No person has checked the wording or the labels.
- **Starting point:** what the Reserve Bank asks an alert to state (account, amount, date, time, channel
  and who was paid), and the kinds of message in the [label guide](LABEL_GUIDE.md).
- **The first 60 wordings were written without looking at any tool.** No tool's files were opened, and
  pages on GitHub, Hugging Face and Kaggle were left out of the searches. The other 12 came
  [later](#everyday-wordings-added-later), from another writer.
- **The wording was not copied from any bank.** Bank alerts are widely quoted online, so an AI model has seen some. We
  can't rule out a likeness. The check below covers the tools' files, not every bank's alerts.

Four web searches were made for background. Only their summaries were read, not the pages themselves,
and no message text was taken from them. One page that each search found:

| Topic                      | Page                                                                                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| What an alert must state   | [Reserve Bank directions](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=13543)                                                        |
| UPI terms and mandates     | [NPCI circular](https://www.npci.org.in/uploads/UPI_Consolidated_Circular_f9c023a0ef.pdf)                                                           |
| Sender names of banks      | [Real Check on bank SMS](https://realcheck.in/blog/how-to-spot-fake-bank-sms-india)                                                                 |
| How sender names are built | [SMS Alert on the 2025 endings](https://kb.smsalert.co.in/knowledgebase/trai-mandates-header-suffixes-for-sms-new-rules-effective-from-may-6-2025/) |

## Values

Every value comes from a list in [`values.ts`](../src/messages/values.ts) or a random rule in
[`slots.ts`](../src/messages/slots.ts). The seed is 20261223. Each row names its family, the generator
version and the seed, and CI rebuilds the file byte for byte.

- **Real:** names of banks, well-known shops, billers and places.
- **Invented:** people, employers and small shops. A real person or business may happen to share a name.
- **Recognisably invented:** phone numbers start with 5, the helpline is `1800 000 0000`, and links are
  under `.example`, with a name that hints at no payment, refund or advertisement.
- **Payment IDs use real endings with invented names.** One is the payee's letters, "test", four random digits
  and a random one of ten common endings, such as `trivenitest4821@ybl`. They are not meant to belong to
  anyone. [Why the endings are real](#payment-ids-and-link-names-changed-later).
- **An ID in a message that tells the reader to send money to it has an invented ending**, such as
  `@examplebank`, so that nobody can pay a stranger because of our text. These are the five fake credits of
  `en-fake-credit`. A request to pay is approved inside an app, so its ID has a real ending like the others.
- **Messages about fraud name no real bank or shop**, not even as the sender. Their bank is "Unnamed
  bank", so all of them count as one bank in an interval by bank.

**Senders.** One looks like `VM-HDFCBK-T`: two letters for the phone network and region, the bank's
name, and the kind of message. We haven't checked the sender name of each bank.

<!-- counts:sender -->

**Sender endings follow one strict rule, so they hint at the direction:** guessing from the sender alone gets it right for 64% of messages. Results without a sender show how much a tool relies on it.

<!-- /counts -->

- **The ending follows the public rule.** The telecom regulator's
  [amendment of 12 February 2025](https://www.trai.gov.in/sites/default/files/2025-02/Regulation_12022025.pdf)
  asks for `-P` for promotional, `-S` for service, `-T` for transactional and `-G` for government messages.
  It is also in the regulator's [consolidated text of May 2026](https://www.trai.gov.in/sites/default/files/2026-05/CA_21052026.pdf).
- **`-T` is for what the customer just started.** The rule gives it 30 minutes. It covers one-time
  passwords, payments that the customer makes, cash taken out or paid in, payments that failed, and
  notices that such a payment will be reversed.
- **`-S` is for the rest:** money received, salaries, interest, charges, autopay, standing instructions,
  cheques, refunds, completed reversals, card bill payments received, balances, limits, low-balance
  notices, upcoming payments, requests to pay, bills and fraud warnings.
- **Three of these are judgement calls:**
  - _Refunds._ The rule lists refund information under `-T`, but only within 30 minutes of what the
    customer started. A shop's refund usually comes later.
  - _A failed payment put back (`en-reversal-done`)._ It comes on the same day, so it may fall within the 30
    minutes. The message doesn't say, and the bank started the return, so we use `-S`.
  - _A card bill payment._ The customer started it, but it is often posted to the card later.
- **Offers end in `-P`.**
- **Every family follows this, and nothing is random.** Real banks may file some alerts differently.
- **Not verified per bank:** the bank's part, such as `HDFCBK`, is written from general knowledge, and we
  confirmed only some. The two letters at the start are drawn at random.
- **Messages about fraud** have the invented name `EXMPBK` or a phone number. So a tool that trusts only
  senders it knows gets them all right without reading them. Results without any sender will be published as
  well.

**Banks.** There are 30. The three that the Reserve Bank calls systemically important are in all our test
sets. A random draw from the other 27 set 8 apart for a closed test set and 4 for this one. The draw was
made once and is in the code.

## Everyday wordings, added later

The first 300 messages lacked phrases that Indian banks use all the time: "Avl Bal", "Avl Lmt", "VPA",
"trf to", "Info:", "Ref No" and "Not you?". A test without them could favour or harm a tool for the wrong
reason. So 12 families were added, before any tool had been run.

- **Their writer was another AI assistant that had seen no tool**, no tool's files and no list of the tools.
- **The text was entered exactly as written**, and committed in
  [`6f95626`](https://github.com/Aman4563/verbatim-sms/commit/6f95626) before the copy check ran on it. The
  same writer later changed two of them for [that check](#copy-check).
- **They follow the common style**, written from memory. None was copied on purpose, but a short everyday
  alert may read much like a real one.
- **Their templates** are in [`common.ts`](../src/messages/families/dev/common.ts).

## Copy check

The wording was fixed in commit
[`48e5287`](https://github.com/Aman4563/verbatim-sms/commit/48e528724be7ce00112300e83e38e298aeefc76b), with
the check itself. Only then were the tools' files downloaded, on 2026-12-23. No tool had been run on
these messages.

**Rule:** no message may share 8 or more real words in a row with a public file of a tool that we test.
Amounts, dates, names and other values may stand between the words, but don't count. One value may stand
for up to six words of the other text, so a name that we don't know can't hide a copy. Apostrophes that
code writes in another way, and sentences that it joins from pieces, are compared as a reader sees them.

Two families broke the rule. Each first got the smallest change that ends the run, so the order of its fields
is the original one:

| Family                | Reason                                                              |
| --------------------- | ------------------------------------------------------------------- |
| `en-upi-qr`           | 10 words in a row. Only the closing line was changed                |
| `en-upcoming-autopay` | 8 words in a row, with "A/c" counted as two. "towards" became "for" |

For a while the check also counted values as words, and five more families were reworded:
`en-card-lines`, `en-imps-out`, `en-refund-card`, `en-upi-string` and `en-fake-credit`. What they shared
was mainly an order of fields that banks commonly use. Moving away from it could have disadvantaged tools
that expect that order, so these five have their original wording again.

Two of the 12 families that were added later shared exactly 8 words, the limit. Their writer, not we,
changed them, and still without seeing a tool's text:

| Family                | Change                                                                 |
| --------------------- | ---------------------------------------------------------------------- |
| `en-neft-credit-info` | "credited to your" became "credited in your"                           |
| `en-charge-taken`     | "from your A/c … Avl Bal: Rs." became "from A/c … Your Avl Bal is Rs." |

**Result for all present messages: no shared run of 8 real words or more**, in any of these files:

| Tool                   | Revision   | Files | SHA-256 of all files compared                                      |
| ---------------------- | ---------- | ----- | ------------------------------------------------------------------ |
| transaction-sms-parser | `9626d168` | 27    | `6361dfeae589a2d4698915229332edcbe1063f9e229461ccb5e621641f25fa45` |
| omoi-sms-parser        | `7a865eea` | 12    | `a31cb1813d083df356936829c113e23f379b54a09c372b45c55023fae6b93ba4` |
| indian-bank-sms-parser | `e5363133` | 93    | `ce398d138505feddb174e99a15de82058cae27f44c9725796cdeca229f48d5d8` |
| smsledger              | `4b15e490` | 40    | `7210883731e3ff1465481c7dcc4a77f32e539fd97b204672bc21f2240df82a70` |
| txnparse               | `0f23d666` | 28    | `3fb9075b1be055628ad27d64b847681d3b09daf59e61ecbe6f0211638ad344c5` |
| PennyWise              | `158fa6ff` | 3,251 | `ac2c1e3fad0c37c879c3acc307a4f6b795aac73c2c60627bf4ac2a18d40ae7a9` |
| altslate small         | `d923e79a` | 3     | `a452fcf4127cba9318100a9a7ae68f1d5b7d867a42fa8342fb378903e747a557` |
| IndicFin-Edge v2       | `01ac17b0` | 4     | `c37e16ea86e1bff11fdce5a62b17f6def685ab2dbf88c5d2fbbc15dac0d3efd0` |

- All text files count: source code, tests, data and pages. Two were skipped for their
  size: a generated Android profile that lists class names, and the word table of a language model.
- For the two language models only the model pages could be compared. Their training messages are not
  part of the pinned files.
- While we worked on this, our test runner once started some of the downloaded projects' own test files.
  They never saw our messages. The files are now kept as text inside data files, so nothing can start them.

`npm run copy-check` repeats the check.

## Corrections after the wording was fixed

No wording, amount or label came from what a tool did. The present forms of payment IDs and link names did,
see [below](#payment-ids-and-link-names-changed-later). No tool had been run on these messages. Since
then the JavaScript tools have, so the wording is closed: a run refuses messages with another hash than the one in
[`data/dev.sha256`](../data/dev.sha256).

**From our own second reading:**

| Where                              | Change and reason                                                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `en-upi-qr`, `en-upcoming-autopay` | Reworded for the copy check, as above                                                                                                            |
| `hi-reversal-pending`              | Grammar: "खाता XX… से" is now "खाते XX… से"                                                                                                         |
| "Anand Medical and General"        | The Hindi name of this invented shop was shorter than the Latin one. It is now "आनंद मेडिकल एंड जनरल". This changed `hi-debit-card-1` and its label |
| "Laxmi Sweets and Farsan"          | The same, now "लक्ष्मी स्वीट्स एंड फरसाण". No message had used it                                                                                     |
| Cash deposits and cheques          | Only on days when a branch is open                                                                                                               |
| Senders                            | They got the endings `-T`, `-S` and `-P`                                                                                                         |
| Shops in Hindi letters             | The label now also accepts the Latin name. Ten labels gained one. A tool may return the brand's own name, and that names the right shop          |

**From a review that read every message:**

| Where                                | Change and reason                                                                              |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `hg-refund`                          | Grammar: "credit kar diye gaye", because rupees are plural                                     |
| `hg-credit-plain`                    | The payment ID now comes before "se UPI dwara", so it is clear who paid. "aapke" added         |
| `hg-neft-out`                        | Grammar: "bhej diye gaye hain". It now says what takes two hours                               |
| `hg-bill-paid`                       | "Bill bhar diya gaya", and the date before the account, as people say it                       |
| `hg-autopay-done`                    | "a/c 4444 se": the money leaves the account                                                    |
| `hg-upcoming-emi`                    | Date first, then "Rs … ki EMI"                                                                 |
| `hg-bill-paid`, `hg-utility-bill`    | Only electricity and gas suppliers, so that "consumer no" fits                                 |
| `en-interest`                        | "less TDS if any" removed: banks deduct no tax from savings interest                           |
| `en-upi-terse`                       | "Call" for "Ring", which Indian alerts don't use                                               |
| `en-upi-received`                    | "credited to your … account" for "It is in your … account now"                                 |
| `en-credit-card`                     | "Avl limit" for "Credit left", and "SMS HOTLIST" for "Text HOTLIST"                            |
| `en-atm`                             | "Cash not dispensed? Call …" for "Machine didn't pay out? Tell us …"                           |
| `hi-upi-received`, `hi-bill-autopay` | The bank's name in Hindi letters, as in the other Hindi families                               |
| All Hindi                            | One spelling: only ड़ and ढ़ carry a dot, so "फोन", not "फ़ोन". And "कोथरूड"                       |
| `hi-fraud-warning`                   | Two messages had the same amount and so the same text. The amounts now come from a wider range |
| Branches                             | Also closed on 1 April, when banks close their yearly accounts                                 |
| Salaries and interest                | Senders end in `-S`, as the rule asks                                                          |

**After that review:**

| Where                   | Change and reason                                                                                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Senders                 | The endings of payment alerts were drawn at random between `-T` and `-S`. Now all follow the rule, because one rule is easier to check. This changed 99 senders and no text or label |
| `en-atm`                | "within 5 days" removed: we can't confirm such a deadline                                                                                                                            |
| `en-min-balance-notice` | Two messages named Indian Bank and Canara Bank, which stopped this charge in 2025. All five now name banks that still charge, see [below](#banks-that-charge-for-a-low-balance)      |
| Roots                   | Nine families joined another root, see [below](#independent-wordings)                                                                                                                |

## Payment IDs and link names, changed later

**Why:** before any tool ran on these messages, we tried the forms on the tools' own documented examples.
Made-up endings of payment IDs and some link names changed what some tools read, so we changed the forms for
every tool alike.

- **The writer knew this.** The assistant that writes the messages had read which tools were affected, and
  how, when it made the change. The forms had been chosen before that, apart from two link names and the
  invented endings described next.
- **The five fake credits kept invented endings**, because they tell the reader to send money to the ID. A
  tool that can't read such endings may do well on these five for the wrong reason.
- **65 of the 360 messages changed**, and the generator version in every row went from 3 to 4. Wording,
  amounts, accounts, dates, senders and order stayed the same. 45 labels follow the new ID.

| Where                      | Change                                                                                                                                                                            |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Payment IDs in 55 messages | From `@examplebank`, `@exampleupi` and `@examplepay` to common real endings, after an invented name with "test" and four digits                                                   |
| Payment IDs in 5 messages  | The same names with "test" and four digits, but still with those invented endings: `en-fake-credit`                                                                               |
| Link names in 5 messages   | `kyc-refund` is now `kyc-update`, `cashback-desk` is `service-desk` and `claim-reward` is `account-check`. A link's name must not hint at a payment, a refund or an advertisement |

## Two further readers

Before any tool ran on these messages, two further AI readers labelled all 360. They had only the text and the
[label guide](LABEL_GUIDE.md), and saw neither our labels nor each other's answers.

- **Direction, amount and account:** both agreed with our labels in all 360.
- **Names:** neither ever named somebody else, but they accepted a few more spellings of the same shop. So the
  guide now has a [rule for them](LABEL_GUIDE.md#accepted-latin-names).
- **What this doesn't show:** no person has checked the labels. The readers are AI too, so they may share the
  writer's blind spots.

The rule was then applied to every shop in our lists. Five labels gained a form, and the generator version in
every row went from 4 to 5. No text changed.

| Message             | Now also accepted |
| ------------------- | ----------------- |
| `hi-debit-card-3`   | "More"            |
| `hi-debit-card-4`   | "IndianOil"       |
| `hi-bill-autopay-3` | "JioFiber"        |
| `hi-bill-autopay-4` | "Airtel"          |
| `hi-bill-autopay-5` | "Indane"          |

"Anand Medical & General" is right as well, because scoring now treats "and" and "&" as the same in every name.
The guide also gained a line on NEFT and one on cards with accounts, which say what the labels already did.

## Banks that charge for a low balance

Checked on 2026-12-23, because many banks have stopped. The amounts in our messages are invented and are not
these banks' charges.

| Bank          | Its own list of charges                                                                                                                                                                                                                               |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Axis Bank     | [Notice of 1 December 2026](https://www.axis.bank.in/docs/default-source/default-document-library/revision-in-fees-and-charges-for-savings-and-salary-accounts.pdf): 6% of the shortfall, at most ₹600                                                |
| ICICI Bank    | [Savings accounts, charge from 1 February 2026](https://www.icici.bank.in/content/dam/icicibank/india/managed-assets/docs/pdf/savings-account.pdf): 6%, at most ₹500                                                                                  |
| Bandhan Bank  | [Notice for 1 December 2025](https://bandhan.bank.in/sites/default/files/2025-10/Service-charge-revision-Website-Notice.pdf): 6%, at most ₹150 on a standard account                                                                                  |
| Federal Bank  | [Charges from 1 April 2026](https://www.federal.bank.in/documents/d/guest/charges-for-savings-current-accounts-and-other-liablity-products-1): ₹75 to ₹500 on most accounts                                                                           |
| IndusInd Bank | [One digital account, from 1 November 2026](https://www.indusind.bank.in/content/dam/indusind-corporate/schedule-of-charges/savings-account/SOB-Indie-SA.pdf): 10%, ₹100 to ₹900 a quarter. A search summary gives a charge on its other accounts too |

## Independent wordings

<!-- counts:independent -->

The 72 wordings count as 46 independent ones. English and Hinglish together have 44. So even a tool that reads every one of those right gets an interval of 88.4% to 100%.

<!-- /counts -->

Not every family is an independent test. Some say the same in two or three languages, or nearly so, and in
nearly the same order. The families were compared side by side, and those got one **root**. Where it was a
close call, they share one, because that gives the wider interval.

<!-- counts:roots -->

| Root               | English                                      | Hinglish                                | Hindi                 |
| ------------------ | -------------------------------------------- | --------------------------------------- | --------------------- |
| `upi-lines`        | `en-upi-lines`                               | `hg-upi-lines`                          |                       |
| `upi-sent`         | `en-upi-qr`, `en-upi-party-credited`         | `hg-upi-sent`, `hg-upi-payment-debit`   | `hi-upi-sent`         |
| `upi-received`     | `en-upi-received`                            | `hg-upi-received`, `hg-upi-credit-mile` | `hi-upi-received`     |
| `upi-credit`       | `en-upi-received-terse`, `en-upi-credit-vpa` | `hg-credit-plain`                       |                       |
| `credit-card`      | `en-credit-card`, `en-card-spent-limit`      | `hg-credit-card`                        | `hi-debit-card`       |
| `atm`              | `en-atm`                                     | `hg-atm`                                | `hi-atm`              |
| `neft-out`         | `en-neft-out`                                | `hg-neft-out`                           |                       |
| `salary`           | `en-salary`                                  | `hg-salary`                             |                       |
| `autopay-done`     | `en-autopay-done`                            | `hg-autopay-done`, `hg-bill-paid`       | `hi-bill-autopay`     |
| `refund`           | `en-refund-card`                             | `hg-refund`                             |                       |
| `cash-deposit`     | `en-cash-deposit`                            |                                         | `hi-cash-deposit`     |
| `otp-shop`         | `en-otp-card`                                | `hg-otp`                                |                       |
| `declined`         | `en-declined-card`                           | `hg-declined-upi`                       |                       |
| `reversal-pending` | `en-reversal-pending`                        |                                         | `hi-reversal-pending` |
| `collect`          | `en-collect`                                 | `hg-collect`                            |                       |

The other 31 families each have a root of their own.

| Messages             | Families | Roots |
| -------------------- | -------- | ----- |
| English              | 44       | 41    |
| Hinglish             | 19       | 16    |
| Hindi                | 9        | 9     |
| English and Hinglish | 63       | 44    |
| All                  | 72       | 46    |

<!-- /counts -->

**Families that joined a root later**, because they give the same facts, some in
another order. Each makes intervals a little wider:

| Family                                                       | Root           |
| ------------------------------------------------------------ | -------------- |
| `en-upi-qr`, `en-upi-party-credited`, `hg-upi-payment-debit` | `upi-sent`     |
| `hg-bill-paid`, `hi-bill-autopay` (before: `bill-paid`)      | `autopay-done` |
| `hi-debit-card`, `en-card-spent-limit`                       | `credit-card`  |
| `en-upi-credit-vpa`                                          | `upi-credit`   |
| `hg-upi-credit-mile`                                         | `upi-received` |

Intervals count roots, and the code refuses to count families. A root may be in one of our sets only.

## Overlap between our own sets

Two sets may share no wording once values are masked. A message also counts as shared if 80% of its
five-word runs, or 85% of its words in order, are in the other set. The second limit is there because one
changed word in the middle of 20 breaks 5 of 16 runs, so the first limit alone would miss it. The same
test runs between the families here, and finds nothing.

**A person must still compare a new set with this one, in all three languages.** The check misses:

- a translation;
- three small word swaps in a message of 19 words or fewer, or a few more in a longer one;
- the same sentences in another order.

That is what roots are for. Whoever compares gives the same root to what is alike, and the check reports a
root that is in two sets.
