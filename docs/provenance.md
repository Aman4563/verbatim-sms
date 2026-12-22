# How the messages were made

This page covers the 300 public messages in [`data/dev.jsonl`](../data/dev.jsonl).

## Wording

There are 60 wordings, called families. Each gives five messages that differ only in their values. They
are in [`src/messages/families/dev`](../src/messages/families/dev).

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

| Topic                      | Page                                                                                                                                                 |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| What an alert must state   | [Reserve Bank directions](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=13543)                                                         |
| UPI terms and mandates     | [NPCI circular](https://www.npci.org.in/uploads/UPI_Consolidated_Circular_f9c023a0ef.pdf)                                                            |
| Sender names of banks      | [Real Check on bank SMS](https://realcheck.in/blog/how-to-spot-fake-bank-sms-india)                                                                  |
| How sender names are built | [SMS Alert on the 2025 suffixes](https://kb.smsalert.co.in/knowledgebase/trai-mandates-header-suffixes-for-sms-new-rules-effective-from-may-6-2025/) |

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
- **Sender names** such as `VM-HDFCBK` are the usual short forms, written from general knowledge. We
  confirmed only some of them. Since May 2025 real ones also end in a letter, as in `-S`. Ours don't.

**Banks.** There are 30. The three that the Reserve Bank calls systemically important are in all our test
sets. A random draw from the other 27 set 8 apart for a closed test set and 4 for this one. The draw was
made once and is in the code.

## Copy check

The wording was fixed in commit
[`48e5287`](https://github.com/Aman4563/verbatim-sms/commit/48e528724be7ce00112300e83e38e298aeefc76b), with
the check itself. Only then were the tools' files downloaded, on 2026-12-23. **No tool has been run on
these messages.**

**Rule:** no message may share 8 or more words in a row with a public file of a tool that we test. The check is
stricter than it sounds. Values count as words, and one value may stand for up to six words of the other
text. So "debited from # a/c # on #" is already 8.

Changes since then, each made only to end a shared run:

| Family                | Reason                                                             |
| --------------------- | ------------------------------------------------------------------ |
| `en-card-lines`       | Same order of amount, card, shop and date                          |
| `en-imps-out`         | Same order of account, receiver, time and date. Changed twice      |
| `en-refund-card`      | Same order of amount, card and date                                |
| `en-upi-qr`           | Same order of account, amount and date, and a similar closing line |
| `en-upi-string`       | Same opening: amount, account, then the UPI string                 |
| `en-upcoming-autopay` | Same phrase around the account and date. Changed twice             |
| `en-fake-credit`      | Same order of amount, sender and date                              |

All seven moved away from an order of fields that some tool's files use, so this could count against those
tools. If only real words counted, and not values, two of the seven would still have needed a change:
`en-upi-qr` (10 words) and `en-upcoming-autopay` (8). In the wording now, no run has more than 5 real
words. The original wording is in the commit above.

One change was to values, not wording: cash deposits and cheques now fall only on days when a branch is
open. It moved the date of six messages.

**Result: no shared run of 8 words or more**, in any of these files:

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

- All text files count: source code, tests, data and pages. One file was skipped for its size, a
  generated Android profile that lists class names.
- For the two language models only the model pages could be compared. Their training messages are not
  part of the pinned files.
- While we worked on this, our test runner once started some of the downloaded projects' own test files.
  They never saw our messages, and the runner now ignores that folder.

`npm run copy-check` repeats the check.

## Overlap between our own sets

Two sets may share no wording once values are masked. A message also counts as shared if 80% of its
five-word runs, or 85% of its words in order, are in the other set. The second limit is there because one
changed word in the middle of 20 breaks 5 of 16 runs, so the first limit alone would miss it. The same
test runs between the 60 families here, and finds nothing.

**It can't see a translation.** Some Hinglish and Hindi families give the same facts in nearly the same
order as an English one, such as money received by UPI. So the 60 families are less varied than their
number suggests.
