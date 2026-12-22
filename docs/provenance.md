# How the messages were made

This page covers the 300 public messages in [`data/dev.jsonl`](../data/dev.jsonl).

## Wording

There are 60 wordings, called families. Each gives five messages that differ only in their values. They
count as 42 independent ones ([below](#independent-wordings)). They are in [`src/messages/families/dev`](../src/messages/families/dev).

- **Drafted with AI assistance**, then every message was read by the same assistant and corrected. No
  person has checked the wording or the labels yet.
- **Starting point:** what the Reserve Bank asks an alert to state (account, amount, date, time, channel
  and who was paid), and the kinds of message in the [label guide](LABEL_GUIDE.md).
- **Written without looking at any tool.** No tool's files were opened, and pages on GitHub, Hugging Face
  and Kaggle were left out of the searches.
- **No bank's text was copied.** Bank alerts are widely quoted online, so an AI model has seen some. We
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
- **Recognisably invented:** phone numbers start with 5, the helpline is `1800 000 0000`, payment IDs end
  in `@examplebank`, `@exampleupi` or `@examplepay`, and links are under `.example`.
- **Messages about fraud name no real bank or shop**, not even as the sender. Their bank is "Unnamed
  bank", so all 20 count as one bank in an interval by bank.

**Senders.** One looks like `VM-HDFCBK-T`: two letters for the phone network and region, the bank's
name, and the kind of message.

- **The ending follows the public rule.** The telecom regulator's
  [amendment of 12 February 2025](https://www.trai.gov.in/sites/default/files/2025-02/Regulation_12022025.pdf)
  asks for `-P` for promotional, `-S` for service, `-T` for transactional and `-G` for government messages.
  It is also in the regulator's [consolidated text of May 2026](https://www.trai.gov.in/sites/default/files/2026-05/CA_21052026.pdf).
- **One-time passwords end in `-T`, offers in `-P`, and reminders, requests and warnings in `-S`.**
- **Alerts about a payment take `-T` or `-S` at random.** The rule calls them transactional within 30
  minutes, but service if they carry service information. We don't know how each bank files them.
- **Not verified per bank:** the bank's part, such as `HDFCBK`, is written from general knowledge, and we
  confirmed only some. The two letters at the start are drawn at random.
- **Messages about fraud** have the invented name `EXMPBK` or a phone number. So a tool that trusts only
  senders it knows gets all 20 right without reading them. Results without any sender will be published as
  well.

**Banks.** There are 30. The three that the Reserve Bank calls systemically important are in all our test
sets. A random draw from the other 27 set 8 apart for a closed test set and 4 for this one. The draw was
made once and is in the code.

## Copy check

The wording was fixed in commit
[`48e5287`](https://github.com/Aman4563/verbatim-sms/commit/48e528724be7ce00112300e83e38e298aeefc76b), with
the check itself. Only then were the tools' files downloaded, on 2026-12-23. **No tool has been run on
these messages.**

**Rule:** no message may share 8 or more real words in a row with a public file of a tool that we test.
Amounts, dates, names and other values may stand between the words, but don't count. One value may stand
for up to six words of the other text, so a name that we don't know can't hide a copy.

Two families broke the rule. Each got the smallest change that ends the run, so the order of its fields
is the original one:

| Family                | Reason                                                              |
| --------------------- | ------------------------------------------------------------------- |
| `en-upi-qr`           | 10 words in a row. Only the closing line was changed                |
| `en-upcoming-autopay` | 8 words in a row, with "A/c" counted as two. "towards" became "for" |

For a while the check also counted values as words, and five more families were reworded:
`en-card-lines`, `en-imps-out`, `en-refund-card`, `en-upi-string` and `en-fake-credit`. What they shared
was mainly an order of fields that banks commonly use. Moving away from it could have disadvantaged tools
that expect that order, so these five have their original wording again.

**Result: no shared run of 8 real words or more**, in any of these files:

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

None of these came from what a tool did, because no tool had been run.

| Where                                                  | Correction                                                                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `en-upi-qr`, `en-upcoming-autopay`                     | Reworded for the copy check, as above                                                                        |
| `hi-reversal-pending`                                  | Grammar: "खाता XX… से" is now "खाते XX… से"                                                                     |
| `hg-credit-plain`                                      | Grammar: "dwara UPI …" is now "UPI dwara … se"                                                               |
| "Anand Medical and General", "Laxmi Sweets and Farsan" | The Hindi names were shorter than the Latin ones, and now match. This changed one message, `hi-debit-card-1` |
| Cash deposits and cheques                              | Only on days when a branch is open. This moved the date of six messages                                      |
| All bank senders                                       | Now end in `-T`, `-S` or `-P`                                                                                |
| Labels of shops in Hindi letters                       | The Latin name is accepted too                                                                               |

## Independent wordings

Sixty families are not sixty independent tests. Some say the same in two or three languages, in nearly the
same order. We read them side by side and gave those one **root**. Where it was a close call, they share
one, because that gives the wider interval.

| Root               | English                 | Hinglish          | Hindi                 |
| ------------------ | ----------------------- | ----------------- | --------------------- |
| `upi-lines`        | `en-upi-lines`          | `hg-upi-lines`    |                       |
| `upi-received`     | `en-upi-received`       | `hg-upi-received` | `hi-upi-received`     |
| `upi-credit`       | `en-upi-received-terse` | `hg-credit-plain` |                       |
| `credit-card`      | `en-credit-card`        | `hg-credit-card`  |                       |
| `atm`              | `en-atm`                | `hg-atm`          | `hi-atm`              |
| `neft-out`         | `en-neft-out`           | `hg-neft-out`     |                       |
| `salary`           | `en-salary`             | `hg-salary`       |                       |
| `autopay-done`     | `en-autopay-done`       | `hg-autopay-done` |                       |
| `refund`           | `en-refund-card`        | `hg-refund`       |                       |
| `cash-deposit`     | `en-cash-deposit`       |                   | `hi-cash-deposit`     |
| `upi-sent`         |                         | `hg-upi-sent`     | `hi-upi-sent`         |
| `bill-paid`        |                         | `hg-bill-paid`    | `hi-bill-autopay`     |
| `otp-shop`         | `en-otp-card`           | `hg-otp`          |                       |
| `declined`         | `en-declined-card`      | `hg-declined-upi` |                       |
| `reversal-pending` | `en-reversal-pending`   |                   | `hi-reversal-pending` |
| `collect`          | `en-collect`            | `hg-collect`      |                       |

The other 26 families each have a root of their own.

| Messages             | Families | Roots |
| -------------------- | -------- | ----- |
| English              | 34       | 34    |
| Hinglish             | 17       | 17    |
| Hindi                | 9        | 9     |
| English and Hinglish | 51       | 39    |
| All                  | 60       | 42    |

Intervals count roots, and the code refuses to count families. A root may be in one of our sets only.

## Overlap between our own sets

Two sets may share no wording once values are masked. A message also counts as shared if 80% of its
five-word runs, or 85% of its words in order, are in the other set. The second limit is there because one
changed word in the middle of 20 breaks 5 of 16 runs, so the first limit alone would miss it. The same
test runs between the 60 families here, and finds nothing.

**It can't see a translation.** That is what roots are for: a person or program that writes a new set
has to compare its families with those here, in all three languages. If the same root is in two sets, the
check reports it.
