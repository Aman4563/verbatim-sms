# Messages by other people

Which messages from other publishers the tools read, what we changed about their labels, and how much one
public dataset repeats itself. The rules for a right answer are in the [label guide](LABEL_GUIDE.md).

[**How each tool did on them**](../results/report.md#messages-by-other-people) is in the report. The text of these messages
isn't in this repository. We publish row IDs, counts and results. `npm run outside-sets` downloads the files to a folder
that Git ignores and refuses any whose SHA-256 differs from [`data/sources.lock.json`](../data/sources.lock.json).

## The sets

| Set                  | Rows | Left out | Used | Payments | Roots by wording alone | Roots | Of these, payments |
| -------------------- | ---- | -------- | ---- | -------- | ---------------------- | ----- | ------------------ |
| `paisaparse-test`    | 600  | 0        | 600  | 227      | 75                     | 16    | 3                  |
| `paisaparse-hard`    | 152  | 1        | 151  | 65       | 149                    | 51    | 16                 |
| `paisaparse-warning` | 60   | 0        | 60   | 0        | 60                     | 15    | 0                  |
| `payment-corpus`     | 172  | 16       | 156  | 102      | 33                     | 17    | 6                  |
| `scam-text`          | 797  | 7        | 790  | 0        | 775                    | 8     | 0                  |

**Only `paisaparse-hard` gets an interval for its payments.** The payments of the others have fewer than 10 roots, so we
give counts for them and no interval. The code refuses to make one. No conclusion rests on `paisaparse-test` alone: its
227 payments have 3 roots.

A [root](#independent-wordings) is a group of messages that counts as one. The IDs of all rows that are left out are in
[`data/outside-sets.json`](../data/outside-sets.json), with every other count on this page.

- **`paisaparse-test`, `paisaparse-hard` and `paisaparse-warning`** are the files `test`, `hard_test` and
  `warning_test` of [PaisaParse SMS](https://huggingface.co/datasets/Tokyo0412/paisaparse-sms). A quarter of each is
  in English, Hinglish, Hindi and Tamil.
- **`payment-corpus`** is the [Indian Payment SMS Corpus](https://github.com/skyaara/indian-payment-sms-dataset): 58
  messages, and 114 copies with other numbers. All are in English.
- **`scam-text`** is the part of
  [Indian Scam SMS](https://huggingface.co/datasets/Ridham115/indian-scam-sms-synthetic-audited) that is labelled
  `scam`, in English, Hindi and five mixtures with English.

**What is scored.** The first two and the payment corpus have labels for all four fields. The warnings contain no
payment, so only the direction counts. The labels of `scam-text` say nothing about payments, so it gives one figure only:
**how many scam messages a tool reads as a completed payment.** That says nothing about how well a tool
spots a scam.

**None of the PaisaParse and scam messages comes with a sender.** The results with and without a sender are the same
there. In 89 messages of `paisaparse-test` the text itself starts with the name of a sender, and we leave it there. No
bank is named beside these messages either, so there is no interval by bank. The
payment corpus names a sender, but without the usual start and ending, and 37 of its 172 rows have an invented bank. A
tool that trusts only banks it knows will refuse those.

## Where a tool is on home ground

The payment corpus says for each row which open projects informed it. Three of them are tools that we test. Their
results on this set may be better than on unfamiliar wording. Of the 156 messages used:

| Tool                   | Messages that its own examples informed |
| ---------------------- | --------------------------------------- |
| omoi-sms-parser        | 141                                     |
| PennyWise              | 72                                      |
| transaction-sms-parser | 3                                       |

One message may name several projects.

The two small models were trained on made-up texts, according to their authors:
[altslate small](https://huggingface.co/altslate/indian-sms-transaction-parser-small) on 22,397 messages that a larger model
wrote, and [IndicFin-Edge v2](https://github.com/anishpandey595/expenseflow-slm-finetune) on texts from 166 families of
templates. Neither author names one of these sets.

## Where the labels differ from our guide

Nobody's label is changed without a note here. The IDs of all changed rows are in
[`data/outside-sets.json`](../data/outside-sets.json), under `changes`, by reason. Each message also keeps its published
label, so results on the payment corpus can be given both ways: by our guide and as published.

**Payment corpus, changed to follow our guide:**

| Published label                                                 | Our label                  | Rows |
| --------------------------------------------------------------- | -------------------------- | ---- |
| The part of a payment ID before the "@"                         | The whole ID, as written   | 18   |
| The place of a cash machine, as who was paid                    | Nobody                     | 3    |
| A yearly card fee, as who was paid                              | Nobody                     | 3    |
| "Credit card payment", which is not in the message, as who paid | Nobody                     | 3    |
| The employer's name with the word "salary"                      | The name without that word | 3    |
| `reversal`, for a reversal that has reached the account         | `credit`                   | 6    |

In 3 rows a line break is written as a backslash and an "n". We turn it into a line break.
A tool can answer only debit, credit or none, so a `reversal` counts as a credit in results by the published label too.
Payments to come are labelled `future`, which is `none` here. Failed payments are `none` in all sets.

**Payment corpus, left out:**

| Reason                                                                                   | Rows |
| ---------------------------------------------------------------------------------------- | ---- |
| Labelled as no payment, but our guide says one was made: cashback that arrived           | 3    |
| The same: a debit of a very large sum, which the publisher rules out by its size         | 3    |
| The same: a card that was used, with no amount given                                     | 1    |
| Money between two accounts of the same customer: a debit for one, a credit for the other | 3    |
| A recharge that succeeded, without saying whose money paid for it                        | 3    |
| A private message from somebody who says they paid                                       | 3    |

The money between two accounts, `wallet-topup-033` and its two variants, was published as `credit`.

**Payment corpus, kept as published:** a false alert of a debit with a link to follow is labelled as no payment, in 3
rows. Our guide agrees, because the link gives it away.

**PaisaParse:**

- **1 row is left out:** a payment in US dollars. Our amounts are in paise.
- **Shops and people in Hindi or Tamil letters count only as written**, in 22 payments. For our own messages we also
  accept a brand's usual Latin spelling. So a tool that answers with one is wrong here.
- **A public scheme is given as the payer or payee** in 4 payments. We keep that, though a similar message about a
  subsidy has nobody.
- The published labels also give the amount and the shop of payments that failed. We don't score those.

**Scam messages: 7 rows are left out.** They read like a bank's alert about a debit and show nothing odd but a mobile
number to call. A real alert may read the same, and our guide gives no label to such a copy. They are the ones most
likely to be read as a payment, so without them the figure is lower. We found them by searching for words about money
that moved, mostly English and Hindi, and may have missed one in another language.

## Independent wordings

Messages with the same wording are right or wrong together, so an interval counts [roots](LABEL_GUIDE.md#how-sure-a-score-is),
not messages. The texts decide what belongs together, never what a tool answered:

1. **Same wording.** Two messages belong together if at least 60% of the longer one's words stand in the other in
   the same order. Amounts, dates, links and names count as one blank each, and so does the name that the publisher's
   label gives. Groups chain: if A is like B and B is like C, all three are one.
2. **The same in other words.** Messages that give the same facts in other words, or in another language, belong
   together too. No comparison of words can find those. This step only joins groups of the first one, and never splits any.
   - **`paisaparse-hard` and `payment-corpus`:** an AI assistant read them side by side. A second one named groups that
     the first had missed. A close call was joined. No person has checked this.
     [The list](../src/external/meaning.ts) holds IDs only.
   - **`paisaparse-test`:** the assistant read one message for each of the 84 templates. Each subject says nearly the
     same in its four languages, so the subject in the publisher's template ID stands for the group.
   - **`paisaparse-warning`:** 15 messages, each in four languages under one number.
   - **`scam-text`:** all messages of one kind of scam count as one, in every language. Models wrote them in batches by
     kind and language, and the publisher's file names the kind.
3. **Payments and other messages never share a root**, because an interval draws the two apart. Only this step uses
   the direction of a label. It split 1 group in `paisaparse-test` and 1 in `payment-corpus`.

**How much the 60% matters.** We chose it after seeing root counts, but before any tool had read a message. On its own
the first step splits none of the 84 templates and none of the copies in the payment corpus, though it doesn't see
which belong together. With 50% there would be fewer roots, and no set would have 10 for its payments:

| Set                  | Roots at 60% | Of these, payments | Roots at 50% | Of these, payments |
| -------------------- | ------------ | ------------------ | ------------ | ------------------ |
| `paisaparse-test`    | 16           | 3                  | 13           | 1                  |
| `paisaparse-hard`    | 51           | 16                 | 41           | 6                  |
| `paisaparse-warning` | 15           | 0                  | 15           | 0                  |
| `payment-corpus`     | 17           | 6                  | 15           | 6                  |
| `scam-text`          | 8            | 0                  | 3            | 0                  |

**Don't add the three PaisaParse sets together.** Their roots were made for each set alone, so a wording that is in two
of them would count twice.

## Does a public test set repeat its training set?

[FinnAI SLM Data v4](https://huggingface.co/datasets/finndot/finnai-slm-data-v4) is a public dataset for training models
to read bank messages. We compared the bank messages in two of its files: 20,000 in `train.jsonl` and 2,028 in
`test_sms.jsonl`. `npm run audit` repeats this and writes [`data/overlap-audit.json`](../data/overlap-audit.json).

| What a test message shares with a training message              | Messages | Share |
| --------------------------------------------------------------- | -------- | ----- |
| The template ID                                                 | 1,486    | 73.3% |
| The wording, with values and every bank name masked             | 1,494    | 73.7% |
| The wording, with values and only the bank names we know masked | 651      | 32.1% |
| The bank and the template ID                                    | 34       | 1.7%  |
| The dataset's own split key                                     | 0        | 0%    |
| The whole text                                                  | 5        | 0.2%  |

- **What the split keeps apart.** The dataset's
  [guide](https://huggingface.co/datasets/finndot/finnai-slm-data-v4/blob/29b2911d52d245cbae78f525964f20b0a5071f9a/FINETUNE_GUIDE.md)
  names bank and template together as the unit of the split. By those two columns, 34 test messages with 22 such pairs
  share theirs with training. The split key in the files also holds the shop for these templates, and by that key
  nothing is shared. The guide describes version 2 of the data, so version 4 may follow a finer rule.
- **What that means for a score.** Most test messages have a wording that is also in training, usually with another
  bank. So the test mostly shows how a model reads a known wording from another bank, and less how it reads
  unfamiliar wording.
- 19 of the 53 template IDs in the test file are also in the training file.
- The two counts of wording need an exact match after masking. They miss messages with a name that we don't know, so
  they are lower limits.
- **One line of code finds most amounts.** 1,632 test messages have a labelled amount. In 1,234 a number
  follows "Rs", "INR" or "₹", and one line of code that takes the first such number is right in 1,233.
  Another 125 write "Rupees", which that line doesn't know. The rest are mostly in other currencies.

We publish counts only, because we couldn't confirm the licence of every row. See
[data and tool terms](DATA_TERMS.md#messages).

## Licences

Read on 2026-12-23 at the pinned revisions.

| Source                    | Licence    | Where it says so                                                                                                                                                                       |
| ------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PaisaParse SMS            | CC BY 4.0  | [The dataset's card](https://huggingface.co/datasets/Tokyo0412/paisaparse-sms/blob/6c0394a403cda7798a7309e6e3731ab56ac7a0a2/README.md). It has no licence file                         |
| Indian Payment SMS Corpus | CC BY 4.0  | [LICENSE](https://github.com/skyaara/indian-payment-sms-dataset/blob/ef81c756ddd8c8f5ba09f1b00820700108f9c84c/LICENSE), for what its authors wrote. Credit: SplitEasy contributors     |
| Indian Scam SMS           | CC BY 4.0  | [The dataset's card](https://huggingface.co/datasets/Ridham115/indian-scam-sms-synthetic-audited/blob/45e92c38ba20e973ef3ff5d1893a0a710f622018/README.md). It has no licence file      |
| FinnAI SLM Data v4        | Apache-2.0 | [The dataset's card](https://huggingface.co/datasets/finndot/finnai-slm-data-v4/blob/29b2911d52d245cbae78f525964f20b0a5071f9a/README.md). It has no licence file. Used for counts only |

- **The scam messages have further terms.** Their card says that they were written with models from Google and with one
  that Groq hosts, whose terms still apply. We read both on 2026-12-23: [Google's](https://ai.google.dev/gemini-api/terms) and
  [Groq's](https://console.groq.com/docs/legal/services-agreement) rule out building something that competes with
  their services. We only test tools with these messages, and train nothing on them.
- **All four say that no message comes from a real person.** We read all of `paisaparse-hard` and `paisaparse-warning`, one
  message per template of `paisaparse-test`, the 58 originals of the payment corpus and about 110 of the scam
  messages, and saw nothing that contradicts it. We can't prove it.
- **Many scam messages show a mobile number in a valid Indian form**, invented by a model. One could belong to somebody by
  chance. That is one more reason why we publish none of the text.
- FinnAI's guide says that part of its data has the patterns of real messages with made-up values.
