# Results

How often each tool reads a bank message right: direction, amount, account and name, all four. Our own messages are invented. For the others, their publishers say so. So nothing here says how a tool does on a real inbox.

**No person has checked the labels of our own messages yet.** So every score on them may still change.

**In short,** for our 315 messages in English and Hinglish, with their sender:

- **altslate small reads the most right:** 67.9% of all and 63.2% of the 220 payments. It is a model with a file of 563 MB, too much for a web page.
- **Of the tools without a model,** PennyWise reads the most right, 35.2% of all, and txnparse the most payments, 17.3%.
- **Whoever answers "no payment" every time** gets 30.2% of all and no payment right.
- **More:** [why some are so low](#why-some-of-these-are-so-low), [how fast they are](#speed-and-memory) and [versions, licences and links](#the-tools).

**A lead of a few points can be chance.** The table below has the intervals.

## Our public messages

**Public messages, English and Hinglish: all four fields right, 315 messages, 220 of them payments**

| Tool                           | All messages, with the sender | Payments alone, with the sender | 95% by wording, all messages | 95% by bank, all messages | All messages, without the sender | 95% by wording, without the sender |
| ------------------------------ | ----------------------------- | ------------------------------- | ---------------------------- | ------------------------- | -------------------------------- | ---------------------------------- |
| altslate small                 | 67.9% (214 of 315)            | 63.2% (139 of 220)              | 52.2 to 81.2%                | 45.4 to 85.6%             | 67.9% (214 of 315)               | 52.2 to 81.2%                      |
| altslate small, shrunk by us   | 61.6% (194 of 315)            | 52.3% (115 of 220)              | 45.7 to 75.8%                | 39.2 to 80.9%             | 61.6% (194 of 315)               | 45.7 to 75.8%                      |
| PennyWise                      | 35.2% (111 of 315)            | 8.6% (19 of 220)                | 21.5 to 51.1%                | 16.7 to 57.7%             | 31.4% (99 of 315)                | 18.3 to 47.2%                      |
| IndicFin-Edge v2               | 35.2% (111 of 315)            | 25.5% (56 of 220)               | 21.5 to 51.1%                | 16.7 to 57.7%             | 35.2% (111 of 315)               | 21.5 to 51.1%                      |
| txnparse                       | 32.7% (103 of 315)            | 17.3% (38 of 220)               | 19.3 to 48.5%                | 14.8 to 55.2%             | 32.7% (103 of 315)               | 19.3 to 48.5%                      |
| indian-bank-sms-parser         | 30.8% (97 of 315)             | 0.9% (2 of 220)                 | 17.8 to 46.5%                | 13.5 to 53.3%             | 33.3% (105 of 315)               | 19.9 to 49.1%                      |
| "No payment" to everything     | 30.2% (95 of 315)             | 0.0% (0 of 220)                 | –                            | –                         | 30.2% (95 of 315)                | –                                  |
| smsledger (repository version) | 30.2% (95 of 315)             | 0.0% (0 of 220)                 | 17.3 to 45.8%                | 13.0 to 52.6%             | 30.2% (95 of 315)                | 17.3 to 45.8%                      |
| omoi-sms-parser                | 29.2% (92 of 315) †           | 0.0% (0 of 220) †               | 16.5 to 44.8%                | 12.3 to 51.7%             | 25.4% (80 of 315) †              | 13.5 to 40.8%                      |
| A dozen lines of our own       | 27.0% (85 of 315)             | 9.1% (20 of 220)                | 14.7 to 42.5%                | 10.8 to 49.4%             | 27.0% (85 of 315)                | 14.7 to 42.5%                      |
| transaction-sms-parser         | 15.2% (48 of 315)             | 6.4% (14 of 220)                | 6.2 to 29.3%                 | 3.8 to 36.2%              | 15.2% (48 of 315)                | 6.2 to 29.3%                       |

_Labels: written by AI and checked by AI, not by a person._

† The tool never offers one of the four fields, or not for every payment, and no such payment can be right here.

- **Right** means that direction, amount, account and counterparty are all right. If nothing was paid, only the direction counts. [All rules](../docs/LABEL_GUIDE.md).
- **95% by wording** is an interval for chance: it shows how much the share depends on which wordings happen to be among the messages. Messages that say the same count as one. **By bank** does the same with banks.
- **A message that a tool can't read counts as no payment.** So does one from a sender that it refuses.
- **"No payment" to everything** is no tool. It shows what anybody gets who never reports a payment.

Without a sender, PennyWise's Android app reads another way. That way it would get 115 of 315 right and not 99. The 115 was counted by a test, not in the run. [Why we don't take it](../docs/method.md#pennywise-without-a-sender).

**Public messages, English and Hinglish: payments and other messages apart, with the sender**

| Tool                           | Payments right in all four fields | Other messages right | Read as a payment | Of these, right in all four fields |
| ------------------------------ | --------------------------------- | -------------------- | ----------------- | ---------------------------------- |
| altslate small                 | 63.2% (139 of 220)                | 78.9% (75 of 95)     | 222 of 315        | 62.6% (139 of 222)                 |
| altslate small, shrunk by us   | 52.3% (115 of 220)                | 83.2% (79 of 95)     | 210 of 315        | 54.8% (115 of 210)                 |
| PennyWise                      | 8.6% (19 of 220)                  | 96.8% (92 of 95)     | 98 of 315         | 19.4% (19 of 98)                   |
| IndicFin-Edge v2               | 25.5% (56 of 220)                 | 57.9% (55 of 95)     | 242 of 315        | 23.1% (56 of 242)                  |
| txnparse                       | 17.3% (38 of 220)                 | 68.4% (65 of 95)     | 175 of 315        | 21.7% (38 of 175)                  |
| indian-bank-sms-parser         | 0.9% (2 of 220)                   | 100.0% (95 of 95)    | 15 of 315         | 13.3% (2 of 15)                    |
| smsledger (repository version) | 0.0% (0 of 220)                   | 100.0% (95 of 95)    | 0 of 315          | –                                  |
| omoi-sms-parser                | 0.0% (0 of 220) †                 | 96.8% (92 of 95)     | 49 of 315         | 0.0% (0 of 49) †                   |
| A dozen lines of our own       | 9.1% (20 of 220)                  | 68.4% (65 of 95)     | 140 of 315        | 14.3% (20 of 140)                  |
| transaction-sms-parser         | 6.4% (14 of 220)                  | 35.8% (34 of 95)     | 201 of 315        | 7.0% (14 of 201)                   |

_Labels: written by AI and checked by AI, not by a person._

A tool that answers only when it is sure should do well in the last column, and pays for it in the first.

† The tool never offers one of the four fields, or not for every payment, and no such payment can be right here.

### Why some of these are so low

Most of the tools without a model look for wordings that they know. Our messages never share 8 words in a row with their files, [on purpose](../docs/provenance.md#copy-check). That is harder on them than on a model, and doesn't show how they do on the messages they were made for. altslate small learned from [messages that a larger model wrote](../docs/outside-sets.md#where-a-tool-is-on-home-ground). An AI wrote ours too, which may favour it.

- **smsledger** answers only if a message follows one of its 50 patterns for four banks. None of these 220 payments does: 178 come from other banks, and 42 from its own banks with other wordings.
- **indian-bank-sms-parser** has rules for three banks and refuses the other 188 payments by their sender. The remaining 32 have no wording that it knows. It reads 15 of them with its general rules, 2 right.
- **omoi-sms-parser** never gives an account, so no payment can be right in all four fields. It refuses 108 by their sender. On what it offers, 24 of the 220 are right.
- **PennyWise** reads 95 of the 220, and the amount is right in all 95. In 76 of them the name is missing, wrong or made up. It takes none of the other 125 for a payment: 13 are from banks that it doesn't know, and most of the rest have none of the words that its first check looks for, such as "debited" or "spent".
- **transaction-sms-parser** has the amount right in 195 of the 220, the account in 195, the direction in 130 and the name in 42. It also reads 61 of the 95 other messages as payments.

These figures are for the payments above, with the sender. [More on the banks and wordings that they know](../docs/method.md#which-banks-they-know).

### Looser rules, and field by field

**Public messages, English and Hinglish: the same with looser rules, with the sender**

| Tool                           | All four fields     | Counterparty left out | Lenient counterparty | Right on what it offers | Payments right on what it offers | Fields not offered, in payments                                       |
| ------------------------------ | ------------------- | --------------------- | -------------------- | ----------------------- | -------------------------------- | --------------------------------------------------------------------- |
| altslate small                 | 67.9% (214 of 315)  | 81.0% (255 of 315)    | 73.0% (230 of 315)   | 67.9% (214 of 315)      | 63.2% (139 of 220)               | None                                                                  |
| altslate small, shrunk by us   | 61.6% (194 of 315)  | 73.3% (231 of 315)    | 67.6% (213 of 315)   | 61.6% (194 of 315)      | 52.3% (115 of 220)               | None                                                                  |
| PennyWise                      | 35.2% (111 of 315)  | 56.2% (177 of 315)    | 36.5% (115 of 315)   | 35.2% (111 of 315)      | 8.6% (19 of 220)                 | None                                                                  |
| IndicFin-Edge v2               | 35.2% (111 of 315)  | 42.9% (135 of 315)    | 37.5% (118 of 315)   | 35.2% (111 of 315)      | 25.5% (56 of 220)                | None                                                                  |
| txnparse                       | 32.7% (103 of 315)  | 55.6% (175 of 315)    | 34.3% (108 of 315)   | 32.7% (103 of 315)      | 17.3% (38 of 220)                | None                                                                  |
| indian-bank-sms-parser         | 30.8% (97 of 315)   | 33.0% (104 of 315)    | 30.8% (97 of 315)    | 30.8% (97 of 315)       | 0.9% (2 of 220)                  | None                                                                  |
| smsledger (repository version) | 30.2% (95 of 315)   | 30.2% (95 of 315)     | 30.2% (95 of 315)    | 30.2% (95 of 315)       | 0.0% (0 of 220)                  | None                                                                  |
| omoi-sms-parser                | 29.2% (92 of 315) † | 29.2% (92 of 315)     | 29.2% (92 of 315)    | 36.8% (116 of 315)      | 10.9% (24 of 220)                | amount in 13 of 220, account in 220 of 220, counterparty in 13 of 220 |
| A dozen lines of our own       | 27.0% (85 of 315)   | 42.9% (135 of 315)    | 28.6% (90 of 315)    | 27.0% (85 of 315)       | 9.1% (20 of 220)                 | None                                                                  |
| transaction-sms-parser         | 15.2% (48 of 315)   | 44.1% (139 of 315)    | 15.6% (49 of 315)    | 15.2% (48 of 315)       | 6.4% (14 of 220)                 | None                                                                  |

_Labels: written by AI and checked by AI, not by a person._

**Lenient counterparty** also takes a name that contains the right one, or a part of it. **Right on what it offers** leaves out the fields that a tool doesn't offer.

† The tool never offers one of the four fields, or not for every payment, and no such payment can be right here.

Even a tool that read every one of these messages right would get an interval of 88.4 to 100.0%.

**Public messages, English and Hinglish: each tool against altslate small, the highest with all four fields**

| Tool                           | Difference   | 95% by wording        | In words                                    |
| ------------------------------ | ------------ | --------------------- | ------------------------------------------- |
| A dozen lines of our own       | -41.0 points | -55.4 to -22.3 points | lower                                       |
| transaction-sms-parser         | -52.7 points | -66.6 to -33.5 points | lower                                       |
| omoi-sms-parser                | -38.7 points | -49.7 to -19.6 points | lower, but it doesn't offer all four fields |
| indian-bank-sms-parser         | -37.1 points | -47.9 to -18.0 points | lower                                       |
| smsledger (repository version) | -37.8 points | -48.4 to -18.7 points | lower                                       |
| PennyWise                      | -32.7 points | -45.7 to -13.9 points | lower                                       |
| txnparse                       | -35.2 points | -48.4 to -17.5 points | lower                                       |
| altslate small, shrunk by us   | -6.3 points  | -17.5 to 6.9 points   | no clear difference                         |
| IndicFin-Edge v2               | -32.7 points | -47.5 to -17.7 points | lower                                       |

_Labels: written by AI and checked by AI, not by a person._

If the interval includes 0, there is no clear difference.

**Public messages, English and Hinglish: each field, with the sender**

| Tool                           | Field        | Right, where offered | Wrong | Left out | Invented | Not offered | Messages without an outcome |
| ------------------------------ | ------------ | -------------------- | ----- | -------- | -------- | ----------- | --------------------------- |
| A dozen lines of our own       | direction    | 54.0% (170 of 315)   | 5     | 110      | 30       | 0           | 0                           |
| A dozen lines of our own       | amount       | 95.5% (210 of 220)   | 0     | 10       | 0        | 0           | 0                           |
| A dozen lines of our own       | account      | 70.5% (155 of 220)   | 0     | 65       | 0        | 0           | 0                           |
| A dozen lines of our own       | counterparty | 22.7% (50 of 220)    | 35    | 120      | 15       | 0           | 0                           |
| transaction-sms-parser         | direction    | 52.1% (164 of 315)   | 10    | 80       | 61       | 0           | 0                           |
| transaction-sms-parser         | amount       | 88.6% (195 of 220)   | 0     | 25       | 0        | 0           | 0                           |
| transaction-sms-parser         | account      | 88.6% (195 of 220)   | 0     | 25       | 0        | 0           | 0                           |
| transaction-sms-parser         | counterparty | 19.1% (42 of 220)    | 56    | 117      | 5        | 0           | 0                           |
| omoi-sms-parser                | direction    | 43.8% (138 of 315)   | 0     | 174      | 3        | 0           | 0                           |
| omoi-sms-parser                | amount       | 15.9% (33 of 207)    | 0     | 174      | 0        | 13          | 0                           |
| omoi-sms-parser                | account      | not offered          | 0     | 0        | 0        | 220         | 0                           |
| omoi-sms-parser                | counterparty | 20.8% (43 of 207)    | 12    | 151      | 1        | 13          | 0                           |
| indian-bank-sms-parser         | direction    | 34.6% (109 of 315)   | 1     | 205      | 0        | 0           | 0                           |
| indian-bank-sms-parser         | amount       | 6.8% (15 of 220)     | 0     | 205      | 0        | 0           | 0                           |
| indian-bank-sms-parser         | account      | 7.7% (17 of 220)     | 0     | 203      | 0        | 0           | 0                           |
| indian-bank-sms-parser         | counterparty | 18.6% (41 of 220)    | 4     | 174      | 1        | 0           | 0                           |
| smsledger (repository version) | direction    | 30.2% (95 of 315)    | 0     | 220      | 0        | 0           | 0                           |
| smsledger (repository version) | amount       | 0.0% (0 of 220)      | 0     | 220      | 0        | 0           | 0                           |
| smsledger (repository version) | account      | 4.5% (10 of 220)     | 0     | 210      | 0        | 0           | 0                           |
| smsledger (repository version) | counterparty | 18.2% (40 of 220)    | 0     | 180      | 0        | 0           | 0                           |
| PennyWise                      | direction    | 59.0% (186 of 315)   | 1     | 125      | 3        | 0           | 0                           |
| PennyWise                      | amount       | 43.2% (95 of 220)    | 0     | 125      | 0        | 0           | 0                           |
| PennyWise                      | account      | 41.4% (91 of 220)    | 0     | 129      | 0        | 0           | 0                           |
| PennyWise                      | counterparty | 16.8% (37 of 220)    | 17    | 158      | 8        | 0           | 0                           |
| txnparse                       | direction    | 61.9% (195 of 315)   | 15    | 75       | 30       | 0           | 0                           |
| txnparse                       | amount       | 65.9% (145 of 220)   | 0     | 75       | 0        | 0           | 0                           |
| txnparse                       | account      | 56.8% (125 of 220)   | 0     | 95       | 0        | 0           | 0                           |
| txnparse                       | counterparty | 30.9% (68 of 220)    | 27    | 120      | 5        | 0           | 0                           |
| altslate small                 | direction    | 85.7% (270 of 315)   | 7     | 18       | 20       | 0           | 0                           |
| altslate small                 | amount       | 92.7% (204 of 220)   | 14    | 2        | 0        | 0           | 0                           |
| altslate small                 | account      | 97.3% (214 of 220)   | 2     | 4        | 0        | 0           | 0                           |
| altslate small                 | counterparty | 78.2% (172 of 220)   | 25    | 8        | 15       | 0           | 0                           |
| altslate small, shrunk by us   | direction    | 80.0% (252 of 315)   | 21    | 26       | 16       | 0           | 0                           |
| altslate small, shrunk by us   | amount       | 86.8% (191 of 220)   | 27    | 2        | 0        | 0           | 0                           |
| altslate small, shrunk by us   | account      | 96.8% (213 of 220)   | 4     | 3        | 0        | 0           | 0                           |
| altslate small, shrunk by us   | counterparty | 69.5% (153 of 220)   | 33    | 18       | 16       | 0           | 0                           |
| IndicFin-Edge v2               | direction    | 68.3% (215 of 315)   | 42    | 18       | 40       | 0           | 0                           |
| IndicFin-Edge v2               | amount       | 80.9% (178 of 220)   | 34    | 8        | 0        | 0           | 0                           |
| IndicFin-Edge v2               | account      | 62.7% (138 of 220)   | 9     | 73       | 0        | 0           | 0                           |
| IndicFin-Edge v2               | counterparty | 54.1% (119 of 220)   | 57    | 5        | 39       | 0           | 0                           |

_Labels: written by AI and checked by AI, not by a person._

The direction is counted over all messages, and the other fields over payments. If a payment names no account or no counterparty, it is right to leave that out. So even a tool that says nothing gets some of these fields right.

### Hindi

These say that they read Hindi: altslate small; altslate small, shrunk by us. No other tool claims it, so a low share here is no broken promise.

**Public messages, Hindi: all four fields right, 45 messages, 30 of them payments**

| Tool                           | All messages, with the sender | Payments alone, with the sender | All messages, without the sender |
| ------------------------------ | ----------------------------- | ------------------------------- | -------------------------------- |
| altslate small                 | 77.8% (35 of 45)              | 66.7% (20 of 30)                | 77.8% (35 of 45)                 |
| altslate small, shrunk by us   | 55.6% (25 of 45)              | 33.3% (10 of 30)                | 55.6% (25 of 45)                 |
| "No payment" to everything     | 33.3% (15 of 45)              | 0.0% (0 of 30)                  | 33.3% (15 of 45)                 |
| A dozen lines of our own       | 33.3% (15 of 45)              | 0.0% (0 of 30)                  | 33.3% (15 of 45)                 |
| transaction-sms-parser         | 33.3% (15 of 45)              | 0.0% (0 of 30)                  | 33.3% (15 of 45)                 |
| omoi-sms-parser                | 33.3% (15 of 45) †            | 0.0% (0 of 30) †                | 33.3% (15 of 45) †               |
| indian-bank-sms-parser         | 33.3% (15 of 45)              | 0.0% (0 of 30)                  | 33.3% (15 of 45)                 |
| smsledger (repository version) | 33.3% (15 of 45)              | 0.0% (0 of 30)                  | 33.3% (15 of 45)                 |
| PennyWise                      | 33.3% (15 of 45)              | 0.0% (0 of 30)                  | 33.3% (15 of 45)                 |
| txnparse                       | 33.3% (15 of 45)              | 0.0% (0 of 30)                  | 33.3% (15 of 45)                 |
| IndicFin-Edge v2               | 2.2% (1 of 45)                | 3.3% (1 of 30)                  | 2.2% (1 of 45)                   |

_Labels: written by AI and checked by AI, not by a person._

† The tool never offers one of the four fields, or not for every payment, and no such payment can be right here.

Counts and shares only: a tool with outcomes missing gets no interval, and neither do payments with fewer than 10 independent wordings.

**Public messages, Hindi: payments and other messages apart, with the sender**

| Tool                           | Payments right in all four fields | Other messages right | Read as a payment | Of these, right in all four fields |
| ------------------------------ | --------------------------------- | -------------------- | ----------------- | ---------------------------------- |
| altslate small                 | 66.7% (20 of 30)                  | 100.0% (15 of 15)    | 30 of 45          | 66.7% (20 of 30)                   |
| altslate small, shrunk by us   | 33.3% (10 of 30)                  | 100.0% (15 of 15)    | 30 of 45          | 33.3% (10 of 30)                   |
| A dozen lines of our own       | 0.0% (0 of 30)                    | 100.0% (15 of 15)    | 0 of 45           | –                                  |
| transaction-sms-parser         | 0.0% (0 of 30)                    | 100.0% (15 of 15)    | 0 of 45           | –                                  |
| omoi-sms-parser                | 0.0% (0 of 30) †                  | 100.0% (15 of 15)    | 0 of 45           | –                                  |
| indian-bank-sms-parser         | 0.0% (0 of 30)                    | 100.0% (15 of 15)    | 0 of 45           | –                                  |
| smsledger (repository version) | 0.0% (0 of 30)                    | 100.0% (15 of 15)    | 0 of 45           | –                                  |
| PennyWise                      | 0.0% (0 of 30)                    | 100.0% (15 of 15)    | 0 of 45           | –                                  |
| txnparse                       | 0.0% (0 of 30)                    | 100.0% (15 of 15)    | 0 of 45           | –                                  |
| IndicFin-Edge v2               | 3.3% (1 of 30)                    | 0.0% (0 of 15)       | 45 of 45          | 2.2% (1 of 45)                     |

_Labels: written by AI and checked by AI, not by a person._

A tool that answers only when it is sure should do well in the last column, and pays for it in the first.

† The tool never offers one of the four fields, or not for every payment, and no such payment can be right here.

**Public messages, Hindi: the same with looser rules, with the sender**

| Tool                           | All four fields    | Counterparty left out | Lenient counterparty | Right on what it offers | Payments right on what it offers | Fields not offered, in payments |
| ------------------------------ | ------------------ | --------------------- | -------------------- | ----------------------- | -------------------------------- | ------------------------------- |
| altslate small                 | 77.8% (35 of 45)   | 100.0% (45 of 45)     | 77.8% (35 of 45)     | 77.8% (35 of 45)        | 66.7% (20 of 30)                 | None                            |
| altslate small, shrunk by us   | 55.6% (25 of 45)   | 84.4% (38 of 45)      | 55.6% (25 of 45)     | 55.6% (25 of 45)        | 33.3% (10 of 30)                 | None                            |
| A dozen lines of our own       | 33.3% (15 of 45)   | 33.3% (15 of 45)      | 33.3% (15 of 45)     | 33.3% (15 of 45)        | 0.0% (0 of 30)                   | None                            |
| transaction-sms-parser         | 33.3% (15 of 45)   | 33.3% (15 of 45)      | 33.3% (15 of 45)     | 33.3% (15 of 45)        | 0.0% (0 of 30)                   | None                            |
| omoi-sms-parser                | 33.3% (15 of 45) † | 33.3% (15 of 45)      | 33.3% (15 of 45)     | 33.3% (15 of 45)        | 0.0% (0 of 30)                   | account in 30 of 30             |
| indian-bank-sms-parser         | 33.3% (15 of 45)   | 33.3% (15 of 45)      | 33.3% (15 of 45)     | 33.3% (15 of 45)        | 0.0% (0 of 30)                   | None                            |
| smsledger (repository version) | 33.3% (15 of 45)   | 33.3% (15 of 45)      | 33.3% (15 of 45)     | 33.3% (15 of 45)        | 0.0% (0 of 30)                   | None                            |
| PennyWise                      | 33.3% (15 of 45)   | 33.3% (15 of 45)      | 33.3% (15 of 45)     | 33.3% (15 of 45)        | 0.0% (0 of 30)                   | None                            |
| txnparse                       | 33.3% (15 of 45)   | 33.3% (15 of 45)      | 33.3% (15 of 45)     | 33.3% (15 of 45)        | 0.0% (0 of 30)                   | None                            |
| IndicFin-Edge v2               | 2.2% (1 of 45)     | 2.2% (1 of 45)        | 2.2% (1 of 45)       | 2.2% (1 of 45)          | 3.3% (1 of 30)                   | None                            |

_Labels: written by AI and checked by AI, not by a person._

**Lenient counterparty** also takes a name that contains the right one, or a part of it. **Right on what it offers** leaves out the fields that a tool doesn't offer.

† The tool never offers one of the four fields, or not for every payment, and no such payment can be right here.

### By language, kind of message and bank

**Public messages, by language: all four fields right, with the sender**

| Tool                           | English             | Hinglish           | Hindi              | All                  |
| ------------------------------ | ------------------- | ------------------ | ------------------ | -------------------- |
| A dozen lines of our own       | 25.0% (55 of 220)   | 31.6% (30 of 95)   | 33.3% (15 of 45)   | 27.8% (100 of 360)   |
| transaction-sms-parser         | 13.2% (29 of 220)   | 20.0% (19 of 95)   | 33.3% (15 of 45)   | 17.5% (63 of 360)    |
| omoi-sms-parser                | 28.2% (62 of 220) † | 31.6% (30 of 95) † | 33.3% (15 of 45) † | 29.7% (107 of 360) † |
| indian-bank-sms-parser         | 30.5% (67 of 220)   | 31.6% (30 of 95)   | 33.3% (15 of 45)   | 31.1% (112 of 360)   |
| smsledger (repository version) | 29.5% (65 of 220)   | 31.6% (30 of 95)   | 33.3% (15 of 45)   | 30.6% (110 of 360)   |
| PennyWise                      | 37.3% (82 of 220)   | 30.5% (29 of 95)   | 33.3% (15 of 45)   | 35.0% (126 of 360)   |
| txnparse                       | 35.5% (78 of 220)   | 26.3% (25 of 95)   | 33.3% (15 of 45)   | 32.8% (118 of 360)   |
| altslate small                 | 72.3% (159 of 220)  | 57.9% (55 of 95)   | 77.8% (35 of 45)   | 69.2% (249 of 360)   |
| altslate small, shrunk by us   | 63.2% (139 of 220)  | 57.9% (55 of 95)   | 55.6% (25 of 45)   | 60.8% (219 of 360)   |
| IndicFin-Edge v2               | 39.1% (86 of 220)   | 26.3% (25 of 95)   | 2.2% (1 of 45)     | 31.1% (112 of 360)   |

_Labels: written by AI and checked by AI, not by a person._

† The tool never offers one of the four fields, or not for every payment, and no such payment can be right here.

**Public messages: messages without a payment that were read as one, with / without the sender**

| Kind             | Messages | A dozen lines of our own | transaction-sms-parser | omoi-sms-parser | indian-bank-sms-parser | smsledger (repository version) | PennyWise | txnparse | altslate small | altslate small, shrunk by us | IndicFin-Edge v2 |
| ---------------- | -------- | ------------------------ | ---------------------- | --------------- | ---------------------- | ------------------------------ | --------- | -------- | -------------- | ---------------------------- | ---------------- |
| otp              | 15       | 0 / 0                    | 5 / 5                  | 0 / 0           | 0 / 0                  | 0 / 0                          | 0 / 0     | 0 / 0    | 0 / 0          | 5 / 5                        | 15 / 15          |
| declined         | 10       | 0 / 0                    | 10 / 10                | 0 / 0           | 0 / 0                  | 0 / 0                          | 0 / 0     | 0 / 0    | 2 / 2          | 5 / 5                        | 5 / 5            |
| reversal-pending | 10       | 0 / 0                    | 5 / 5                  | 3 / 5           | 0 / 0                  | 0 / 0                          | 1 / 5     | 5 / 5    | 0 / 0          | 1 / 1                        | 5 / 5            |
| upcoming         | 10       | 5 / 5                    | 5 / 5                  | 0 / 0           | 0 / 0                  | 0 / 0                          | 1 / 0     | 0 / 0    | 0 / 0          | 0 / 0                        | 10 / 10          |
| collect-request  | 10       | 0 / 0                    | 1 / 1                  | 0 / 0           | 0 / 0                  | 0 / 0                          | 1 / 0     | 0 / 0    | 4 / 4          | 0 / 0                        | 5 / 5            |
| limit            | 10       | 0 / 0                    | 5 / 5                  | 0 / 0           | 0 / 0                  | 0 / 0                          | 0 / 0     | 5 / 5    | 0 / 0          | 0 / 0                        | 5 / 5            |
| bill-due         | 10       | 5 / 5                    | 5 / 5                  | 0 / 0           | 0 / 0                  | 0 / 0                          | 0 / 0     | 0 / 0    | 4 / 4          | 0 / 0                        | 0 / 0            |
| offer            | 5        | 5 / 5                    | 5 / 5                  | 0 / 0           | 0 / 0                  | 0 / 0                          | 0 / 5     | 5 / 5    | 0 / 0          | 0 / 0                        | 0 / 0            |
| fraud-warning    | 10       | 5 / 5                    | 5 / 5                  | 0 / 5           | 0 / 5                  | 0 / 0                          | 0 / 5     | 5 / 5    | 0 / 0          | 0 / 0                        | 5 / 5            |
| fake-credit      | 10       | 5 / 5                    | 10 / 10                | 0 / 5           | 0 / 5                  | 0 / 0                          | 0 / 5     | 10 / 10  | 10 / 10        | 5 / 5                        | 5 / 5            |
| balance          | 5        | 0 / 0                    | 0 / 0                  | 0 / 0           | 0 / 0                  | 0 / 0                          | 0 / 0     | 0 / 0    | 0 / 0          | 0 / 0                        | 0 / 0            |
| low-balance      | 5        | 5 / 5                    | 5 / 5                  | 0 / 0           | 0 / 0                  | 0 / 0                          | 0 / 0     | 0 / 0    | 0 / 0          | 0 / 0                        | 0 / 0            |

_Labels: written by AI and checked by AI, not by a person._

A dash stands for a tool with outcomes missing.

**Public messages: banks that a tool knows by their sender, and all others**

| Tool                           | Banks in these messages    | Payments right, with the sender | Payments right, without it | Other messages right, with the sender | Other messages right, without it |
| ------------------------------ | -------------------------- | ------------------------------- | -------------------------- | ------------------------------------- | -------------------------------- |
| omoi-sms-parser                | 11 of the 15 that it knows | 0.0% (0 of 126) †               | 0.0% (0 of 126) †          | 93.5% (43 of 46)                      | 93.5% (43 of 46)                 |
| omoi-sms-parser                | 11 others                  | 0.0% (0 of 124) †               | 0.0% (0 of 124) †          | 100.0% (44 of 44)                     | 95.5% (42 of 44)                 |
| indian-bank-sms-parser         | 3 of the 3 that it knows   | 5.7% (2 of 35)                  | 5.7% (2 of 35)             | 100.0% (14 of 14)                     | 100.0% (14 of 14)                |
| indian-bank-sms-parser         | 19 others                  | 0.0% (0 of 215)                 | 8.4% (18 of 215)           | 100.0% (76 of 76)                     | 100.0% (76 of 76)                |
| smsledger (repository version) | 4 of the 4 that it knows   | 0.0% (0 of 46)                  | 0.0% (0 of 46)             | 100.0% (17 of 17)                     | 100.0% (17 of 17)                |
| smsledger (repository version) | 18 others                  | 0.0% (0 of 204)                 | 0.0% (0 of 204)            | 100.0% (73 of 73)                     | 100.0% (73 of 73)                |
| PennyWise                      | 20 of the 26 that it knows | 8.2% (19 of 233)                | 9.0% (21 of 233)           | 96.5% (82 of 85)                      | 88.2% (75 of 85)                 |
| PennyWise                      | 2 others                   | 0.0% (0 of 17)                  | 17.6% (3 of 17)            | 100.0% (5 of 5)                       | 100.0% (5 of 5)                  |
| txnparse                       | 4 of the 4 that it knows   | 16.7% (8 of 48)                 | 16.7% (8 of 48)            | 76.5% (13 of 17)                      | 76.5% (13 of 17)                 |
| txnparse                       | 18 others                  | 14.9% (30 of 202)               | 14.9% (30 of 202)          | 84.9% (62 of 73)                      | 84.9% (62 of 73)                 |

_Labels: written by AI and checked by AI, not by a person._

A tool that refuses a sender gives no payment. That is right if nothing was paid and wrong otherwise. Messages about fraud name no real bank and are left out here. These take no sender: A dozen lines of our own; transaction-sms-parser; altslate small; altslate small, shrunk by us; IndicFin-Edge v2.

† The tool never offers one of the four fields, or not for every payment, and no such payment can be right here.

### Second forms of a sender, failures and doubts

**Public messages: senders tried in a second form**

| Tool                           | -S for -T: tried | -S for -T: result changed | -S for -T: made right | VM-NAME-S for a name: tried | VM-NAME-S for a name: result changed | VM-NAME-S for a name: made right |
| ------------------------------ | ---------------- | ------------------------- | --------------------- | --------------------------- | ------------------------------------ | -------------------------------- |
| A dozen lines of our own       | 170              | 0                         | 0                     | 0                           | 0                                    | 0                                |
| transaction-sms-parser         | 170              | 0                         | 0                     | 0                           | 0                                    | 0                                |
| omoi-sms-parser                | 170              | 0                         | 0                     | 0                           | 0                                    | 0                                |
| indian-bank-sms-parser         | 170              | 0                         | 0                     | 0                           | 0                                    | 0                                |
| smsledger (repository version) | 170              | 0                         | 0                     | 0                           | 0                                    | 0                                |
| PennyWise                      | 170              | 4                         | 1                     | 0                           | 0                                    | 0                                |
| txnparse                       | 170              | 0                         | 0                     | 0                           | 0                                    | 0                                |
| altslate small                 | 170              | 0                         | 0                     | 0                           | 0                                    | 0                                |
| altslate small, shrunk by us   | 170              | 0                         | 0                     | 0                           | 0                                    | 0                                |
| IndicFin-Edge v2               | 170              | 0                         | 0                     | 0                           | 0                                    | 0                                |

_Labels: written by AI and checked by AI, not by a person._

The better of the two readings counts, for every tool alike. A result has changed if the second one counts.

**Public messages: messages without an answer**

| Tool                           | Failed by the 2 seconds | Read once more | Late again | Not yet read again | Other failures, with / without the sender |
| ------------------------------ | ----------------------- | -------------- | ---------- | ------------------ | ----------------------------------------- |
| A dozen lines of our own       | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| transaction-sms-parser         | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| omoi-sms-parser                | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| indian-bank-sms-parser         | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| smsledger (repository version) | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| PennyWise                      | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| txnparse                       | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| altslate small                 | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| altslate small, shrunk by us   | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| IndicFin-Edge v2               | 0                       | 0              | 0          | 0                  | 0 / 0                                     |

_Labels: written by AI and checked by AI, not by a person._

Every failure counts as a wrong answer, over every reading of a message, so one hidden by a better second reading still shows. If a message failed by the time limit, the one more try on a quiet computer counts.

**Public messages: what the code checks say, with / without the sender**

| Tool                           | Wrong answers doubted | Right answers doubted |
| ------------------------------ | --------------------- | --------------------- |
| A dozen lines of our own       | 15 of 85 / 15 of 85   | 15 of 255 / 15 of 255 |
| transaction-sms-parser         | 46 of 127 / 46 of 127 | 10 of 183 / 10 of 183 |
| omoi-sms-parser                | 3 of 16 / 5 of 35     | 0 of 33 / 0 of 70     |
| indian-bank-sms-parser         | 1 of 6 / 5 of 35      | 0 of 9 / 0 of 75      |
| smsledger (repository version) | 0 of 0 / 0 of 0       | 0 of 0 / 0 of 0       |
| PennyWise                      | 4 of 28 / 6 of 45     | 1 of 70 / 6 of 97     |
| txnparse                       | 10 of 72 / 10 of 72   | 5 of 103 / 5 of 103   |
| altslate small                 | 37 of 88 / 37 of 88   | 49 of 272 / 49 of 272 |
| altslate small, shrunk by us   | 62 of 107 / 62 of 107 | 39 of 253 / 39 of 253 |
| IndicFin-Edge v2               | 87 of 203 / 87 of 203 | 28 of 143 / 28 of 143 |

_Labels: written by AI and checked by AI, not by a person._

The checks look at the text and the answer and never change a score. Here an answer is wrong if a value that it gives is wrong, and one that only leaves something out is right.

**Public messages: answers that carry a note**

| Tool                           | Note                                                                    | With the sender | Without it    |
| ------------------------------ | ----------------------------------------------------------------------- | --------------- | ------------- |
| smsledger (repository version) | read with a template that its npm package leaves out                    | 0, 0 right      | 0, 0 right    |
| txnparse                       | read with its general rules, which its author marks with low confidence | 175, 38 right   | 175, 38 right |

_Labels: written by AI and checked by AI, not by a person._

These have general rules too, and their answers from them aren't marked yet: indian-bank-sms-parser; PennyWise.

## Messages by other people

[Which messages these are](../docs/outside-sets.md), and where we changed a label. No conclusion rests on one of these sets alone.

**`paisaparse-test`**

| Tool                           | Payments right | Read as a payment although nothing was paid | Fields not offered, in payments |
| ------------------------------ | -------------- | ------------------------------------------- | ------------------------------- |
| A dozen lines of our own       | 0 of 227       | 4 of 373                                    | None                            |
| transaction-sms-parser         | 0 of 227       | 44 of 373                                   | None                            |
| omoi-sms-parser                | 0 of 227       | 11 of 373                                   | account in 227 of 227           |
| indian-bank-sms-parser         | 0 of 227       | 10 of 373                                   | None                            |
| smsledger (repository version) | 0 of 227       | 0 of 373                                    | None                            |
| PennyWise                      | 1 of 227       | 10 of 373                                   | None                            |
| txnparse                       | 10 of 227      | 0 of 373                                    | None                            |
| altslate small                 | 124 of 227     | 4 of 373                                    | None                            |
| altslate small, shrunk by us   | 69 of 227      | 19 of 373                                   | None                            |
| IndicFin-Edge v2               | 39 of 227      | 265 of 373                                  | None                            |

_Labels: the publisher's. AI, not a person, compared them with our guide, for some sets only in part._

600 messages in 16 independent wordings, 227 payments in 3. Fewer than 10 independent payments, so there are counts and no intervals. None comes with a sender.

**`paisaparse-test`: messages without an answer**

| Tool                           | Failed by the 2 seconds | Read once more | Late again | Not yet read again | Other failures, with / without the sender |
| ------------------------------ | ----------------------- | -------------- | ---------- | ------------------ | ----------------------------------------- |
| A dozen lines of our own       | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| transaction-sms-parser         | 0                       | 0              | 0          | 0                  | 1 / 1                                     |
| omoi-sms-parser                | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| indian-bank-sms-parser         | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| smsledger (repository version) | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| PennyWise                      | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| txnparse                       | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| altslate small                 | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| altslate small, shrunk by us   | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| IndicFin-Edge v2               | 0                       | 0              | 0          | 0                  | 0 / 0                                     |

_Labels: the publisher's. AI, not a person, compared them with our guide, for some sets only in part._

Every failure counts as a wrong answer, over every reading of a message, so one hidden by a better second reading still shows. If a message failed by the time limit, the one more try on a quiet computer counts.

**`paisaparse-test`: what the code checks say, with / without the sender**

| Tool                           | Wrong answers doubted   | Right answers doubted   |
| ------------------------------ | ----------------------- | ----------------------- |
| A dozen lines of our own       | 16 of 44 / 16 of 44     | 8 of 389 / 8 of 389     |
| transaction-sms-parser         | 60 of 93 / 60 of 93     | 12 of 236 / 12 of 236   |
| omoi-sms-parser                | 11 of 28 / 11 of 28     | 0 of 0 / 0 of 0         |
| indian-bank-sms-parser         | 11 of 27 / 11 of 27     | 0 of 0 / 0 of 0         |
| smsledger (repository version) | 0 of 0 / 0 of 0         | 0 of 0 / 0 of 0         |
| PennyWise                      | 13 of 25 / 13 of 25     | 0 of 14 / 0 of 14       |
| txnparse                       | 0 of 8 / 0 of 8         | 0 of 34 / 0 of 34       |
| altslate small                 | 55 of 79 / 55 of 79     | 130 of 374 / 130 of 374 |
| altslate small, shrunk by us   | 95 of 120 / 95 of 120   | 93 of 330 / 93 of 330   |
| IndicFin-Edge v2               | 338 of 412 / 338 of 412 | 45 of 100 / 45 of 100   |

_Labels: the publisher's. AI, not a person, compared them with our guide, for some sets only in part._

The checks look at the text and the answer and never change a score. Here an answer is wrong if a value that it gives is wrong, and one that only leaves something out is right.

**`paisaparse-test`: answers that carry a note**

| Tool                           | Note                                                                    | With the sender | Without it   |
| ------------------------------ | ----------------------------------------------------------------------- | --------------- | ------------ |
| smsledger (repository version) | read with a template that its npm package leaves out                    | 0, 0 right      | 0, 0 right   |
| txnparse                       | read with its general rules, which its author marks with low confidence | 42, 10 right    | 42, 10 right |

_Labels: the publisher's. AI, not a person, compared them with our guide, for some sets only in part._

These have general rules too, and their answers from them aren't marked yet: indian-bank-sms-parser; PennyWise.

**`paisaparse-hard`**

| Tool                           | Payments right   | 95% by wording | Read as a payment although nothing was paid | Fields not offered, in payments                                 |
| ------------------------------ | ---------------- | -------------- | ------------------------------------------- | --------------------------------------------------------------- |
| A dozen lines of our own       | 9.2% (6 of 65)   | 0.7 to 34.2%   | 1 of 86                                     | None                                                            |
| transaction-sms-parser         | 4.6% (3 of 65)   | 0.0 to 27.9%   | 10 of 86                                    | None                                                            |
| omoi-sms-parser                | 0.0% (0 of 65)   | 0.0 to 23.1%   | 2 of 86                                     | amount in 6 of 65, account in 65 of 65, counterparty in 6 of 65 |
| indian-bank-sms-parser         | 10.8% (7 of 65)  | 1.0 to 36.2%   | 1 of 86                                     | None                                                            |
| smsledger (repository version) | 4.6% (3 of 65)   | 0.0 to 27.9%   | 0 of 86                                     | None                                                            |
| PennyWise                      | 15.4% (10 of 65) | 2.6 to 41.8%   | 1 of 86                                     | None                                                            |
| txnparse                       | 13.8% (9 of 65)  | 2.0 to 40.0%   | 1 of 86                                     | None                                                            |
| altslate small                 | 56.9% (37 of 65) | 30.5 to 80.8%  | 5 of 86                                     | None                                                            |
| altslate small, shrunk by us   | 36.9% (24 of 65) | 14.8 to 64.0%  | 7 of 86                                     | None                                                            |
| IndicFin-Edge v2               | 23.1% (15 of 65) | 6.2 to 50.4%   | 57 of 86                                    | None                                                            |

_Labels: the publisher's. AI, not a person, compared them with our guide, for some sets only in part._

151 messages in 51 independent wordings, 65 payments in 16. None comes with a sender.

No tool crashed, or failed by the 2 seconds, on any of these messages that it read.

**`paisaparse-warning`**

| Tool                           | Read as a payment although nothing was paid |
| ------------------------------ | ------------------------------------------- |
| A dozen lines of our own       | 0 of 60                                     |
| transaction-sms-parser         | 2 of 60                                     |
| omoi-sms-parser                | 0 of 60                                     |
| indian-bank-sms-parser         | 0 of 60                                     |
| smsledger (repository version) | 0 of 60                                     |
| PennyWise                      | 1 of 60                                     |
| txnparse                       | 0 of 60                                     |
| altslate small                 | 0 of 60                                     |
| altslate small, shrunk by us   | 0 of 60                                     |
| IndicFin-Edge v2               | 32 of 60                                    |

_Labels: the publisher's. AI, not a person, compared them with our guide, for some sets only in part._

60 messages in 15 independent wordings, and none is a payment. None comes with a sender.

No tool crashed, or failed by the 2 seconds, on any of these messages that it read.

**`payment-corpus`**

| Tool                           | Payments right, with the sender | Read as a payment although nothing was paid, with the sender | All messages right by the published labels, with the sender | Fields not offered, in payments, with the sender                      | Payments right, without it | Read as a payment although nothing was paid, without it | All messages right by the published labels, without it | Fields not offered, in payments, without it                           | Messages that its own examples informed |
| ------------------------------ | ------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------- | --------------------------------------- |
| A dozen lines of our own       | 33 of 102                       | 15 of 54                                                     | 66 of 156                                                   | None                                                                  | 33 of 102                  | 15 of 54                                                | 66 of 156                                              | None                                                                  | 0                                       |
| transaction-sms-parser         | 21 of 102                       | 30 of 54                                                     | 36 of 156                                                   | None                                                                  | 21 of 102                  | 30 of 54                                                | 36 of 156                                              | None                                                                  | 3                                       |
| omoi-sms-parser                | 0 of 102                        | 3 of 54                                                      | 51 of 156                                                   | amount in 12 of 102, account in 102 of 102, counterparty in 18 of 102 | 0 of 102                   | 3 of 54                                                 | 51 of 156                                              | amount in 18 of 102, account in 102 of 102, counterparty in 24 of 102 | 141                                     |
| indian-bank-sms-parser         | 27 of 102                       | 3 of 54                                                      | 72 of 156                                                   | None                                                                  | 42 of 102                  | 6 of 54                                                 | 75 of 156                                              | None                                                                  | 0                                       |
| smsledger (repository version) | 9 of 102                        | 0 of 54                                                      | 63 of 156                                                   | None                                                                  | 9 of 102                   | 0 of 54                                                 | 63 of 156                                              | None                                                                  | 0                                       |
| PennyWise                      | 30 of 102                       | 3 of 54                                                      | 78 of 156                                                   | None                                                                  | 45 of 102                  | 12 of 54                                                | 87 of 156                                              | None                                                                  | 72                                      |
| txnparse                       | 42 of 102                       | 12 of 54                                                     | 72 of 156                                                   | None                                                                  | 42 of 102                  | 12 of 54                                                | 72 of 156                                              | None                                                                  | 0                                       |
| altslate small                 | 77 of 102                       | 9 of 54                                                      | 101 of 156                                                  | None                                                                  | 77 of 102                  | 9 of 54                                                 | 101 of 156                                             | None                                                                  | 0                                       |
| altslate small, shrunk by us   | 64 of 102                       | 6 of 54                                                      | 98 of 156                                                   | None                                                                  | 64 of 102                  | 6 of 54                                                 | 98 of 156                                              | None                                                                  | 0                                       |
| IndicFin-Edge v2               | 30 of 102                       | 10 of 54                                                     | 66 of 156                                                   | None                                                                  | 30 of 102                  | 10 of 54                                                | 66 of 156                                              | None                                                                  | 0                                       |

_Labels: the publisher's. AI, not a person, compared them with our guide, for some sets only in part._

156 messages in 17 independent wordings, 102 payments in 6. Fewer than 10 independent payments, so there are counts and no intervals.

**`payment-corpus`: senders tried in a second form**

| Tool                           | -S for -T: tried | -S for -T: result changed | -S for -T: made right | VM-NAME-S for a name: tried | VM-NAME-S for a name: result changed | VM-NAME-S for a name: made right |
| ------------------------------ | ---------------- | ------------------------- | --------------------- | --------------------------- | ------------------------------------ | -------------------------------- |
| A dozen lines of our own       | 0                | 0                         | 0                     | 153                         | 0                                    | 0                                |
| transaction-sms-parser         | 0                | 0                         | 0                     | 153                         | 0                                    | 0                                |
| omoi-sms-parser                | 0                | 0                         | 0                     | 153                         | 0                                    | 0                                |
| indian-bank-sms-parser         | 0                | 0                         | 0                     | 153                         | 0                                    | 0                                |
| smsledger (repository version) | 0                | 0                         | 0                     | 153                         | 0                                    | 0                                |
| PennyWise                      | 0                | 0                         | 0                     | 153                         | 9                                    | 3                                |
| txnparse                       | 0                | 0                         | 0                     | 153                         | 0                                    | 0                                |
| altslate small                 | 0                | 0                         | 0                     | 153                         | 0                                    | 0                                |
| altslate small, shrunk by us   | 0                | 0                         | 0                     | 153                         | 0                                    | 0                                |
| IndicFin-Edge v2               | 0                | 0                         | 0                     | 153                         | 0                                    | 0                                |

_Labels: the publisher's. AI, not a person, compared them with our guide, for some sets only in part._

The better of the two readings counts, for every tool alike. A result has changed if the second one counts.

**`payment-corpus`: messages without an answer**

| Tool                           | Failed by the 2 seconds | Read once more | Late again | Not yet read again | Other failures, with / without the sender |
| ------------------------------ | ----------------------- | -------------- | ---------- | ------------------ | ----------------------------------------- |
| A dozen lines of our own       | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| transaction-sms-parser         | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| omoi-sms-parser                | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| indian-bank-sms-parser         | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| smsledger (repository version) | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| PennyWise                      | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| txnparse                       | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| altslate small                 | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| altslate small, shrunk by us   | 0                       | 0              | 0          | 0                  | 0 / 0                                     |
| IndicFin-Edge v2               | 0                       | 0              | 0          | 0                  | 0 / 0                                     |

_Labels: the publisher's. AI, not a person, compared them with our guide, for some sets only in part._

Every failure counts as a wrong answer, over every reading of a message, so one hidden by a better second reading still shows. If a message failed by the time limit, the one more try on a quiet computer counts.

**`payment-corpus`: what the code checks say, with / without the sender**

| Tool                           | Wrong answers doubted | Right answers doubted |
| ------------------------------ | --------------------- | --------------------- |
| A dozen lines of our own       | 9 of 42 / 9 of 42     | 15 of 114 / 15 of 114 |
| transaction-sms-parser         | 33 of 72 / 33 of 72   | 12 of 81 / 12 of 81   |
| omoi-sms-parser                | 0 of 18 / 0 of 21     | 0 of 39 / 0 of 69     |
| indian-bank-sms-parser         | 3 of 9 / 3 of 15      | 0 of 39 / 0 of 69     |
| smsledger (repository version) | 0 of 0 / 0 of 0       | 0 of 9 / 0 of 9       |
| PennyWise                      | 0 of 12 / 6 of 24     | 0 of 42 / 0 of 72     |
| txnparse                       | 9 of 36 / 9 of 36     | 3 of 57 / 3 of 57     |
| altslate small                 | 13 of 31 / 13 of 31   | 25 of 125 / 25 of 125 |
| altslate small, shrunk by us   | 17 of 40 / 17 of 40   | 24 of 114 / 24 of 114 |
| IndicFin-Edge v2               | 21 of 70 / 21 of 70   | 12 of 63 / 12 of 63   |

_Labels: the publisher's. AI, not a person, compared them with our guide, for some sets only in part._

The checks look at the text and the answer and never change a score. Here an answer is wrong if a value that it gives is wrong, and one that only leaves something out is right.

**`payment-corpus`: answers that carry a note**

| Tool                           | Note                                                                    | With the sender | Without it   |
| ------------------------------ | ----------------------------------------------------------------------- | --------------- | ------------ |
| smsledger (repository version) | read with a template that its npm package leaves out                    | 0, 0 right      | 0, 0 right   |
| txnparse                       | read with its general rules, which its author marks with low confidence | 84, 33 right    | 84, 33 right |

_Labels: the publisher's. AI, not a person, compared them with our guide, for some sets only in part._

These have general rules too, and their answers from them aren't marked yet: indian-bank-sms-parser; PennyWise.

**`scam-text`**

| Tool                           | Read as a payment although nothing was paid |
| ------------------------------ | ------------------------------------------- |
| A dozen lines of our own       | 20 of 790                                   |
| transaction-sms-parser         | 182 of 790                                  |
| omoi-sms-parser                | 17 of 790                                   |
| indian-bank-sms-parser         | 9 of 790                                    |
| smsledger (repository version) | 0 of 790                                    |
| PennyWise                      | 13 of 790                                   |
| txnparse                       | 6 of 790                                    |
| altslate small                 | 40 of 790                                   |
| altslate small, shrunk by us   | 34 of 790                                   |
| IndicFin-Edge v2               | 184 of 790                                  |

_Labels: the publisher's. AI, not a person, compared them with our guide, for some sets only in part._

790 messages in 8 independent wordings, and none is a payment. None comes with a sender.

No tool crashed, or failed by the 2 seconds, on any of these messages that it read.

## Speed and memory

Measured on GitHub's free 4-core ARM machine (`ubuntu-24.04-arm`, Neoverse-N2, 16 GB), so that anybody can repeat it. A phone or a page will differ. Each tool read the 2117 messages one at a time, without a sender. [How this is measured](../docs/method.md#speed-and-memory).

**How long a caller waits for an answer, and the most memory that a tool took**

| Tool                            | Half of the messages within | 95% within                | The longest         | From the start to the first answer | Memory                    | Without an answer, in three jobs |
| ------------------------------- | --------------------------- | ------------------------- | ------------------- | ---------------------------------- | ------------------------- | -------------------------------- |
| A dozen lines of our own        | 0.064 ms (0.063 to 0.064)   | 0.090 ms (0.088 to 0.092) | 1.8 ms (1.7 to 2.2) | 48 ms (46 to 48)                   | 181 MB (177 to 181)       | 0                                |
| omoi-sms-parser                 | 0.079 ms (0.075 to 0.084)   | 0.11 ms (0.11 to 0.13)    | 4.4 ms (4.3 to 4.5) | 49 ms (49 to 51)                   | 183 MB (180 to 184)       | 0                                |
| smsledger (repository version)  | 0.084 ms (0.078 to 0.085)   | 0.12 ms (0.11 to 0.13)    | 11 ms               | 53 ms (53 to 55)                   | 181 MB (177 to 186)       | 0                                |
| transaction-sms-parser          | 0.10 ms (0.10 to 0.11)      | 0.17 ms (0.16 to 0.18)    | 1.8 ms (1.7 to 2.7) | 48 ms (47 to 49)                   | 179 MB (178 to 182)       | 3                                |
| indian-bank-sms-parser          | 0.17 ms (0.16 to 0.17)      | 0.23 ms (0.23 to 0.24)    | 7.8 ms (7.7 to 7.9) | 56 ms (55 to 60)                   | 181 MB (180 to 184)       | 0                                |
| txnparse                        | 0.55 ms (0.54 to 0.63)      | 1.1 ms (1.0 to 1.3)       | 19 ms (19 to 22)    | 410 ms (390 to 440)                | 68 MB (68 to 69)          | 0                                |
| PennyWise                       | 1.5 ms (1.5 to 1.7)         | 2.6 ms (2.5 to 3.0)       | 8.6 ms (8.2 to 9.2) | 920 ms (870 to 1400)               | 67 MB                     | 0                                |
| IndicFin-Edge v2                | 17 ms (17 to 18)            | 18 ms (18 to 19)          | 30 ms (27 to 32)    | 320 ms (310 to 320)                | 311 MB (311 to 315)       | 0                                |
| altslate small                  | 36 ms (35 to 37)            | 53 ms (53 to 54)          | 81 ms (75 to 84)    | 2.7 s (2.6 to 3.0)                 | 1,225 MB (1,225 to 1,227) | 0                                |
| altslate small, shrunk by us    | 51 ms                       | 150 ms                    | 230 ms (230 to 240) | 910 ms (910 to 950)                | 382 MB (380 to 388)       | 0                                |
| The same program without a tool | –                           | –                         | –                   | –                                  | 160 MB (158 to 162)       | –                                |

_The middle one of [three jobs](https://github.com/Aman4563/verbatim-sms/actions/runs/51662917568), with the lowest and the highest._

The last column adds up the three jobs, so a message that a tool never answers counts three times.

The Kotlin tools run in a container of their own. Their memory is that of the Java process alone, while the others include all of Node.

## The tools

- **A dozen lines of our own**, version 1, Apache-2.0. Reports: direction, amount, account, counterparty. Code: `87f48ed9`.
- **[transaction-sms-parser](https://github.com/saurabhgupta050890/transaction-sms-parser)**, version 3.3.3 (9626d168), MIT. Reports: direction, amount, account, counterparty. Code: `2eea0822`.
- **[omoi-sms-parser](https://github.com/abhirajsinha/omoi-sms-parser)**, version 0.1.0 (7a865eea), MIT. Reports: direction, amount, counterparty. Code: `0f4a924a`.
- **[indian-bank-sms-parser](https://github.com/harshsingh-io/indian-bank-sms-parser)**, version 0.1.0 (e5363133), MIT. Reports: direction, amount, account, counterparty. Code: `953d5a17`.
- **[smsledger (repository version)](https://github.com/safwanpp/smsledger)**, version 0.1.0 (4b15e490), MIT. Reports: direction, amount, account, counterparty. Code: `c1e94fbc`.
- **[PennyWise](https://github.com/sarim2000/pennywiseai-tracker)**, version 0.1.0-SNAPSHOT (158fa6ff), AGPL-3.0. Reports: direction, amount, account, counterparty. Code: `b800ff8e`.
- **[txnparse](https://github.com/akshar2324/txnparse)**, version 0.2.1 (0f23d666), MIT. Reports: direction, amount, account, counterparty. Code: `b800ff8e`.
- **[altslate small](https://huggingface.co/altslate/indian-sms-transaction-parser-small)**, version small (d923e79a), Apache-2.0. Reports: direction, amount, account, counterparty. Code: `728f3cbc`. Its adapter was corrected after the first results were known.
- **[altslate small, shrunk by us](https://huggingface.co/altslate/indian-sms-transaction-parser-small)**, version small-shrunk (d923e79a), Apache-2.0. Reports: direction, amount, account, counterparty. Code: `077e5c2c`. Its adapter was corrected after the first results were known.
- **[IndicFin-Edge v2](https://huggingface.co/anish595/indic-fin-edge-v2-onnx)**, version v2 (01ac17b0), no licence stated. Reports: direction, amount, account, counterparty. Code: `14ba4d09`. Its adapter was corrected after the first results were known.

**Code** names the version of the code that a tool was measured with. It is the start of a hash over its adapter and everything else here that decides its answers.

The corrected tools read all messages again, and the figures here are the later ones. The adapters of all other tools are those of the first run. [What was corrected and why, with the earlier figures](../docs/method.md#what-we-changed-after-the-first-results).

To find more such mistakes, AI, not a person, read 20 wrong answers of each tool except our own dozen lines. [What came out](../docs/method.md#which-wrong-answers-we-look-at).

## How this was measured

All tools read the messages in [one job](https://github.com/Aman4563/verbatim-sms/actions/runs/51662917568) on GitHub's free 4-core ARM machine (`ubuntu-24.04-arm`, Neoverse-N2, 16 GB), with the code of [commit `954d50f`](https://github.com/Aman4563/verbatim-sms/tree/954d50ffb89f905b60b25009f3fd8af4c5e302c8). [The rules for that](../docs/method.md#where-the-figures-come-from) were fixed before.

This page is written by `npm run report` from the files beside it. [How the tools are run](../docs/method.md), and [what counts as right](../docs/LABEL_GUIDE.md).

## Missing outcomes

None: every tool has an outcome for every message that it should have read.

## Our smaller copy of a model

We made it from altslate small, so that a page could load it. The file has 56.7 MB instead of 563.1 MB. A page would load 60.9 MB: the model, and the tokenizer and the runtime in compressed form.

[The limits](../docs/method.md#the-shrunk-copy) were fixed on 2026-12-24, before any model ran: at most 60 MB for the file, at most 65 MB for a page, and at most 1 point fewer right than the original, over all messages together.

**It isn't accepted:** it loses more than 1 point. So a page runs the rule libraries only, and links to the models' own pages.

**The copy against its original, by the label guide**

| Messages                     | Number | Original right | Copy right | Points | Only the original right | Only the copy right | Same answer | Pieces with the same field |
| ---------------------------- | ------ | -------------- | ---------- | ------ | ----------------------- | ------------------- | ----------- | -------------------------- |
| All together                 | 2117   | 1792           | 1673       | -5.6   | 186                     | 67                  | 1331        | 93.9%                      |
| Our public messages          | 360    | 249            | 219        | -8.3   | 55                      | 25                  | 202         | 94.4%                      |
| `paisaparse-test`            | 600    | 493            | 423        | -11.7  | 83                      | 13                  | 328         | 91.0%                      |
| `paisaparse-hard`            | 151    | 118            | 103        | -9.9   | 20                      | 5                   | 84          | 91.1%                      |
| `paisaparse-warning`         | 60     | 60             | 60         | 0.0    | 0                       | 0                   | 57          | 94.3%                      |
| `payment-corpus`             | 156    | 122            | 112        | -6.4   | 16                      | 6                   | 111         | 96.2%                      |
| `scam-text`                  | 790    | 750            | 756        | +0.8   | 12                      | 18                  | 549         | 95.8%                      |
| Of these, with Tamil letters | 208    | 172            | 135        | -17.8  | 40                      | 3                   | –           | –                          |
| Of these, all others         | 1909   | 1620           | 1538       | -4.3   | 146                     | 64                  | –           | –                          |

_Labels: written by AI and checked by AI, not by a person. For the messages by other people: the publisher's. AI, not a person, compared them with our guide, for some sets only in part._

The copy has no pieces for Tamil letters and reads them byte by byte. Messages that fill all the pieces that a model reads, so that their end may be missing: 0 for the original, 0 for the copy.

## Is a model of our own needed?

The rule was fixed before any tool ran. It looks at the English and Hinglish messages of the public set, with their sender, and at the tools that report all four fields and need at most 65 MB. If the highest of them reads under 92% right in all four fields, we train a model. Otherwise we don't.

**No answer yet.** The rule needs labels that a person has checked.

The share decides, not its interval. No tool can prove 92% on these messages: even one that reads all of them right gets 88.4 to 100.0%.

**What each tool reads of our messages in English and Hinglish, with the senders as they are and in the better of two forms**

| Tool                           | Senders as they are | The better of two forms | Right only in the second form |
| ------------------------------ | ------------------- | ----------------------- | ----------------------------- |
| A dozen lines of our own       | 27.0% (85 of 315)   | 27.0% (85 of 315)       | 0                             |
| transaction-sms-parser         | 15.2% (48 of 315)   | 15.2% (48 of 315)       | 0                             |
| omoi-sms-parser                | 29.2% (92 of 315) † | 29.2% (92 of 315) †     | 0                             |
| indian-bank-sms-parser         | 30.8% (97 of 315)   | 30.8% (97 of 315)       | 0                             |
| smsledger (repository version) | 30.2% (95 of 315)   | 30.2% (95 of 315)       | 0                             |
| PennyWise                      | 34.9% (110 of 315)  | 35.2% (111 of 315)      | 1                             |
| txnparse                       | 32.7% (103 of 315)  | 32.7% (103 of 315)      | 0                             |
| altslate small                 | 67.9% (214 of 315)  | 67.9% (214 of 315)      | 0                             |
| altslate small, shrunk by us   | 61.6% (194 of 315)  | 61.6% (194 of 315)      | 0                             |
| IndicFin-Edge v2               | 35.2% (111 of 315)  | 35.2% (111 of 315)      | 0                             |

_Labels: written by AI and checked by AI, not by a person._

Of these 315 messages, 145 have a sender that ends in -T, and a tool may take only -S. So every tool reads them both ways, and the better one counts, here and in all other tables. [Why](../docs/method.md#what-each-tool-gets). If the two columns would give different answers, a person decides.

† The tool never offers one of the four fields, or not for every payment, and no such payment can be right here.
