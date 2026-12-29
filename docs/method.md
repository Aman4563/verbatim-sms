# How the tools are run

How each tool is connected, what we take its answers to mean, and what the code checks do. The rules for a right
answer are in the [label guide](LABEL_GUIDE.md).

[**The results**](../results/report.md) are in a report of their own. Two adapters were
[corrected after the first results](#what-we-changed-after-the-first-results). No person has checked the labels of our own
messages yet, so every score on them may still change.

The adapters were tested with the tools' own examples and a few small messages in [`tests`](../tests). Before the first run,
the JavaScript tools had read the public messages in a trial of the program, and our own dozen lines had also read those by
other people. The only result that we saw of these trials was how our dozen lines read one message by other people. No
adapter, message or label was changed because of them.

## The JavaScript tools

| Tool                          | Version           | Licence    | Packed | Fields                          | Takes the sender |
| ----------------------------- | ----------------- | ---------- | ------ | ------------------------------- | ---------------- |
| transaction-sms-parser        | 3.3.3, `9626d168` | MIT        | 13 kB  | All four                        | No               |
| omoi-sms-parser               | 0.1.0, `7a865eea` | MIT        | 9 kB   | Direction, amount, counterparty | Yes              |
| indian-bank-sms-parser        | 0.1.0, `e5363133` | MIT        | 45 kB  | All four                        | Yes              |
| smsledger, repository version | 0.1.0, `4b15e490` | MIT        | 33 kB  | All four                        | Yes              |
| A dozen lines of ours         | 1                 | Apache-2.0 | 1 kB   | All four                        | No               |

- **All five run in a browser** and need nothing from Node. indian-bank-sms-parser uses the browser's hash
  function, which exists only on `https://` pages and on `localhost`.
- **None of them says that it reads Hindi.**
- **The tools are packed, not edited.** `npm run vendor-tools` takes the files at the pinned revision, joins them
  into one file per tool in [`src/tools/vendor`](../src/tools/vendor), and puts the licence text at the top. Types,
  comments and unused parts are dropped. `npm run vendor-tools -- --check` compares the result with a new build, and a
  test compares each file with its SHA-256 in [`data/sources.lock.json`](../data/sources.lock.json). If a tool can't
  be downloaded in CI, the run shows a warning instead of the new build. A wrong SHA-256 still fails.
- **We read their code before running it.** The parts that we use make no network calls. We never install
  their packages, so no install script runs.
- `npm run tool-examples` runs each tool on 303 examples from the tools' own readmes and tables of test messages.
  A few more that stand inside omoi's test code are left out. Every answer is as documented, except the amount in
  one readme, explained below.

**Our own dozen lines** show what little effort gets. This is all of it:

```ts
export function readNaively(text: string): Reading {
  const find = (pattern: RegExp) => pattern.exec(text)?.[1] ?? null;
  const out = find(/\b(debited|spent|sent|paid|withdrawn)\b/i);
  const into = find(/\b(credited|received|refunded|deposited)\b/i);
  return {
    direction: out ? "debit" : into ? "credit" : "none",
    amountPaise: rupeesToPaise(find(/(?:rs\.?|inr|₹)\s*(\d[\d,]*(?:\.\d{1,2})?)/i)),
    accountTail: find(/(?:a\/c|acct?|account|card)(?: no\.?)?[\s:]*[x*]*(\d{2,4})\b/i),
    counterparty: find(/\b(?:to|at|from)\s+(?!a\/c|your)([\w@.&' -]+?)(?=\s+on\b|[.,;(\n]|$)/i),
    offered: [...FIELDS],
  };
}
```

## What each tool gets

Only the sender and the text, once with the sender and once without. The tools get no date.
indian-bank-sms-parser wants the time of arrival, but uses it only for the date of a payment, which we don't
score. It gets a fixed one.

A crash, or no answer within 2 seconds, is **a wrong answer**, also where "nothing was paid" would have been
right. The reason is recorded without any text of the message.

If a tool hangs or crashes after it has read other messages, it gets the message once more in a fresh start, because
something left over from an earlier one may be the cause. Only a second failure counts.

The 2 seconds are measured by the clock, so a busy computer could fail a good message. **Messages that failed by this
limit are run once more on a quiet computer** before results are published, and we publish how many there were. The
second answer counts, whatever it is. A computer is quiet if at most half of its processors were busy in the last
minute. Other failures get no such try.

**If something of ours breaks, the run stops.** A tool that doesn't load, or a container that doesn't start, never counts
as an answer.

**The sender rule.** Our messages give the ending `-T` to payments that the customer starts, but we haven't checked which
ending each bank really uses, and a tool may accept only `-S`. So every reading with a sender that ends in `-T` is
repeated with `-S` in its place, for every tool, and **the better result counts**. This holds for our messages and for
other people's payment messages alike. A sender with the two letters at the start and no ending, such as `VM-BANDHN`,
stays as it is.

**A sender that is only a name**, such as `BANDHN`, is also read as `VM-BANDHN-S`, and again the better result counts. A
real phone always shows a start and an ending, so a refusal would be the fault of the data. All senders in the payment
corpus are like that.

**Which one is better:** a message that is right in all four fields, then one that is right with a lenient
counterparty, then one with the right direction, then the one with more right fields. If nothing was paid, only right or
wrong counts. On a tie the sender as given counts. It is always one whole answer, never fields of two. We publish for each
tool how often each rule changed a result.

The 2 seconds are kept by running the tool in a thread of its own, which works in Node only. **A web page has no
protection against a hang:** a tool that never ends would block the page.

## How a run works

`npm run bench` reads every message with every tool and writes to `results/`. `npm run report` works out all figures from
those files, without any tool.

- **Only outcomes are written:** the ID of a message and whether each field was right. No text, and no value that a tool
  gave. For each message there is also its root, its language and whether something was paid.
- **It saves after every message** and goes on from there, with the same files at the end. If the messages, a tool's
  version or the code have changed since, it refuses to go on. Each run records a hash of the code it used and of the
  file it wrote, so results from different code are never mixed and an edited file is caught.
- **The report names the version of the code that each tool was measured with.** If a tool's code has changed since, one
  sentence under every table says so. `npm run report` writes it without a new run, and CI fails as long as it is missing.
  This hash covers neither Node nor the runtime of the models. Their versions are in
  [`results/machine.json`](../results/machine.json).
- **The report trusts nothing it can work out.** Whether a reading was right is derived from the fields, not read from
  the file; a second sender form must fit the sender, and a one-more-try must follow a reading that was really late.
  A report built on impossible figures is refused. Against a forgery that is consistent throughout, the git history of
  `results/` is the last guard.
- **The public messages must have the hash** in [`data/dev.sha256`](../data/dev.sha256).
- **A missing outcome is listed.** The tool then gets counts and no share, because a share would be one of fewer messages.
- **A tool that doesn't offer a field** isn't wrong there. But it can't be right in all four, and the tables say how many
  payments that concerns. Such a tool is never the one that others are compared with.
- **Intervals** need at least 10 independent payments. In a set with fewer, all results are counts.

## Where the figures come from

**Decided on 2026-12-24, before any model ran:**

- **One type of machine for everything:** `ubuntu-24.04-arm`, which GitHub lends to public repositories for free. It has
  4 processors and 16 GB of memory. The JavaScript and Kotlin tools run there too, because the models are compared with
  them. No figure from another computer is put beside these. Where we [make an exception](#pennywise-without-a-sender),
  this page says so.
- **The processor is written down**, because GitHub's machines of this type don't all have the same one. The jobs whose times
  are put together must have the same. **We loosened this rule when the files of the first run came in**, before we had
  looked at any result. Until then the code asked for one processor in all four jobs, and it would have refused that run:
  the job that read the messages had a Neoverse-V3, and the three that time the tools a Neoverse-N2.
- **One job reads all messages with all tools**, one after the other. [The workflow](../.github/workflows/runs.yml)
  starts by hand or with a push to a branch `runs/<name>`, never on a pull request.
- **No result shows while it runs.** The logs only say how many messages were read. `npm run collect` takes in the files
  of all jobs, refuses them if a part is missing or a hash doesn't fit, and only then decides about
  [our smaller copy](#the-shrunk-copy).
- **Anybody can read the logs and download the files**, so they hold IDs, outcomes, counts, times and hashes, and never a
  message or a value. [`scripts/only-safe.ts`](../scripts/only-safe.ts) holds back every line of another form.
  [`scripts/pack-run.ts`](../scripts/pack-run.ts) refuses a file with any other word in it.
- **For each message the files also have some labels:** its language, the ending of its sender, whether something was paid
  and which messages it counts together with. Our own messages also have their wording group, their bank and their kind.
  The report needs these. They are labels of public messages, and no text.

### What we changed after the first results

[The first run](https://github.com/Aman4563/verbatim-sms/actions/runs/51620861631) was on 2026-12-24. When its results were
known, we compared our adapters with their authors' code once more and found two mistakes. Both can make a small model look
worse than it is. **They were corrected on 2026-12-25, and these two points were written before the corrected code read any
message:**

- **IndicFin-Edge v2 got other pieces of text than those it was trained with.** We had copied the way its author's demo page
  cuts words. The author's tokenizer and training code do it differently for 571 of the 2,117 messages, among them 541 of the
  546 with Hindi or Tamil letters. Now we do it as they do.
- **Our code refused three ordinary ways to write an amount:** "Rs 500/-", "ரூ. 500" and "Rs . 500". 23 of the 644 payments
  have one, and in 16 of them it is the payment's own amount. If a model marked such an amount, our code couldn't make a
  number of it. This concerns altslate small and our copy, because their answer is a piece of the message. **We corrected
  this count after the run.** Before, it said 32, because it also took in 9 payments with a reference number before a slash.

No message, no label and no limit was changed. Then [all tools read all messages
again](https://github.com/Aman4563/verbatim-sms/actions/runs/51662917568). **The later figures count, whichever way they
went:**

| Tool                         | Right of 2,117, first run | Right of 2,117, corrected | Of our 315 in English and Hinglish, first run | Corrected |
| ---------------------------- | ------------------------- | ------------------------- | --------------------------------------------- | --------- |
| altslate small               | 1,781                     | 1,792                     | 209                                           | 214       |
| altslate small, shrunk by us | 1,668                     | 1,673                     | 189                                           | 194       |
| IndicFin-Edge v2             | 1,020                     | 1,011                     | 111                                           | 111       |

_Labels: written by AI and checked by AI, not by a person. Those of messages by other people are their publishers'._

- **IndicFin-Edge v2 reads 9 fewer right than with its demo page's way of cutting words.** Of the 546 messages with Hindi or
  Tamil letters it now reads 43 right, and before it was 52. Of all others it reads 968 right, as before.
- **Our copy now loses 5.6 points against its original.** Before it was 5.3, and 1 is allowed.
- **The seven other tools have the same outcome for every message in both runs.** Their code is the same, and none of them
  gives an amount in one of the three forms. The first run had another processor, a Neoverse-V3 instead of a Neoverse-N2.
- **Every changed outcome is in a message that a correction touches.**

GitHub deletes the files of the first run on 2027-01-07. [`data/first-run.json`](../data/first-run.json) keeps its counts for
these three tools: by set, by language, by letters and by field.

### Speed and memory

Three more jobs time the tools, one after the other, with nothing else running. This was decided on the same day, before
any of them ran:

- **Each tool gets a program of its own.** It reads one small text, then 100 messages that aren't timed, and then all 2,117
  once. They come without a sender, because some tools refuse a sender that they don't know and stop early.
- **The time is what a caller waits**, including the way to the tool's thread or container and back. We give the time that
  half of the messages stay under, the time that 95% stay under, and the longest one.
- **The start** is the time from nothing to the answer to the small text. For a model that includes loading it.
- **Memory** is the most that the tool's process had at one time. For the JavaScript tools and the models that is all of
  Node with the messages in it, so we also give the same program without a tool. For the Kotlin tools it is the Java
  process alone, whose heap is limited to 64 MB.
- **We publish the middle one of the three jobs**, with the lowest and the highest. A phone or a page will differ.
- **Messages without an answer** are added up over the three jobs. So one that a tool never answers counts three times.

### Which wrong answers we look at

To find mistakes in our adapters, we compare 20 wrong answers of each tool with the label guide. **Nobody picks them.** The
rule was fixed on 2026-12-24, before any result:

- An answer is wrong if a field that the tool offers is wrong. It is read with the sender.
- Ten come from our messages and ten from those by other people. If one half has too few, the other fills up.
- Their order is that of the SHA-256 of the tool's short name and the message's ID. A second message with the same root
  comes after all roots had one.
- **A mistake in an adapter is fixed, and that tool reads everything again.** No message and no label changes because of a
  tool's answer. A doubt about a label goes on a list for the person who checks the labels, without naming the tool.

`npm run wrong-answers` writes them to `.cache/`, because they hold other people's texts.

**What came out.** AI, not a person, has read 180 wrong answers one by one: 20 for each tool except our own dozen lines. Those
of the four JavaScript tools come from the first run, and their outcomes are the same in the second. All others come from the
second run. None shows another mistake in an adapter, and none raised a doubt about one of our labels.
[The two mistakes that we corrected](#what-we-changed-after-the-first-results) had been found before, by comparing the
adapters with their authors' code.

**Two strict rules cost some tools right answers.** Both were written down before any result, so we changed nothing:

- **A name and its payment ID in one answer count as wrong**, as in "NAME (VPA ID)". The label guide accepts either, but not
  both together. **This treats two tools differently.** For one bank PennyWise itself writes "UPI - NAME (ID)", and there our
  adapter takes the name. With the sender, that gave PennyWise no right answer in our messages. The report's lenient figure
  counts such answers as right, from every tool.
- **An amount that begins inside the currency word counts as wrong**, such as "R 877.00" from "INR 877.00", although the
  number is complete. This happens to altslate small and, more often, to our copy.

**How much each of them costs can't be said yet.** The published files hold no answers, and they don't mark such a case. The
next run will, without any text, and the report will then count them.

## When we would train a model

The rule was fixed before any tool ran. It looks at the English and Hinglish public messages with their sender, and at
the tools that report all four fields and need at most 65 MB. If the highest of them reads **under 92%** right in all four
fields, we train a model. Otherwise we don't.

- **It gives no answer until a person has checked the labels** of these messages, or while an outcome is missing, or
  until every small model we mean to measure is itself a tool in the run (we measure such models as free tools; the
  rule only decides whether to train one of our own).
- **The share decides, not its interval.** No tool can prove 92% here: even one that reads everything right gets an
  interval that starts lower.
- **A sender may be read in two forms, and the better one counts**, [for every tool](#what-each-tool-gets). Beside that share,
  the report gives the one with the senders as they are, how many messages are right only in the second form, and how many
  senders end in `-T`. If the two shares would give different answers, a person decides.
- If the answer hangs on names alone, the report says so.

## Which banks they know

Of our 30 bank sender names, omoi-sms-parser knows 15, smsledger 4 and indian-bank-sms-parser 3. With a sender, each
refuses all other banks, as its author intends. So results with the sender mostly show which banks a tool covers,
and results without it show how well it reads. For PennyWise that depends on
[which of its two ways](#pennywise-without-a-sender) is taken. transaction-sms-parser takes no sender.

Only 22 of the 30 banks are in our public messages.
[The report](../results/report.md#by-language-kind-of-message-and-bank) says how many of them each tool knows, and
[why some tools score so low](../results/report.md#why-some-of-these-are-so-low).

**smsledger knows wordings, not only banks.** It reads a message only if that follows one of its 50 patterns for four banks,
and none of our 250 payments does. So it gives no payment for any of our messages, and its share there is that of an answer
"no payment" to everything. That shows how little of these messages it covers, and not how well it reads the ones it was
made for. It recognises 12 of the 394 payments by other people, all of them right in all four fields. In none of the 2,117
messages does it see a payment where there is none.

**A message that a tool can't read counts as `none`.** Two of them have an answer for "looks like a payment, but I
can't read it": `financial_unparsed` in omoi and `unparsed` in indian-bank. We count those the same way, because they
name no direction. So a tool that refuses a message is right if nothing was paid, and wrong if
something was.

## What the answers are taken to mean

Each choice follows the tool's own documentation. Where that leaves room, the choice is marked **ours**. All were
made before any tool saw our messages.

**transaction-sms-parser**

- `type: null` counts as `none`. **Ours:** the documentation allows null and doesn't explain it. The code returns
  it if it finds no verb of payment.
- It is meant to answer only if it finds two of three values: the balance, the amount and the account. But a value
  that is missing counts as found. So "Thank you for the payment" is a debit without an amount.
- **It removes every "x" and every "is " from a message** before it reads it. So a name that
  contains one comes back changed or not at all.
- **It throws an error on a text that ends in "Rs."**, which counts as a crash.
- The account is `account.number` and the counterparty is `transaction.merchant`.
- The readme gives the balance, 2343.23, as the amount of its example. Its table of test cases gives 2000 for the
  same message, and so does the code. We take the readme for a slip.

**omoi-sms-parser**

- **Sender given:** the readme lets only a bank that it knows record a payment. So any other sender, and every
  sender that ends in `-P`, gives `none`, whatever the text says.
- **No sender: ours.** The readme says that such a message is still read but may not be recorded without the user.
  We take what it read from the text, because a person who pastes a message sees that.
- `debit` gives all values.
- **`credit` offers only the direction.** The readme says that credits are only counted, so the tool returns no
  amount and no name for them. Those fields count as "not offered", not as wrong. The message as a whole still isn't
  right.
- `reversal` counts as `credit`. **Ours,** after its description, "a debit that came back". It offers the
  direction and the amount.
- Bills, payments to come, passwords and `financial_unparsed` count as `none`.
- It gives only the part of a payment ID before the "@". We don't add the rest. Under the label guide the short
  form is wrong unless it is also an accepted name, and the lenient figure shows how much that costs.

**indian-bank-sms-parser**

- **`requireKnownSender`** is `true` with a sender and `false` without one, as the readme asks. With a sender it
  refuses banks that it has no profile for. `false` for all might score better, but the readme warns against it.
- `ignored` and `unparsed` count as `none`.
- The general rules stay on, which is the default. The tool says which answers come from them. Our adapter doesn't pass that
  on yet, so the report can't count them apart.
- The counterparty is `payee_raw`, or `vpa` if there is no payee. **Ours:** the readme's example prints only the
  payee.

**smsledger**

- The sender is left out if there is none. An empty one would match no bank.
- `ok: false` counts as `none`.
- The counterparty is `counterparty`, the name as written. **Ours:** there is also `merchant`, a tidied name that
  may differ from the message, such as "Swiggy" for "swiggystores".
- **Its HDFC Bank templates are used. Ours:** they are in the repository at the pinned revision, but its author
  leaves them out of the npm package until they are checked against real messages. So the tool is listed as
  "repository version", and every answer that rests on such a template is marked, so that they can be counted.
- Its main file reads the templates from disk. We pass them in as data, as its own web page does.

**Senders.** The three that take a sender accept the endings `-T` and `-S`, and names without an ending. omoi
refuses `-P`; the other two ignore the letter.

## Are our invented values fair?

Our messages use invented payment IDs, phone numbers and links. `npm run tool-examples` puts them into the tools'
own examples and compares the answers. transaction-sms-parser documents no message with such values, so it got
small ones of ours in [`tests/adapters.test.ts`](../tests/adapters.test.ts), as did the others.

| Value                                                  | transaction-sms-parser | omoi-sms-parser | indian-bank-sms-parser | smsledger |
| ------------------------------------------------------ | ---------------------- | --------------- | ---------------------- | --------- |
| A name such as `trivenitest4821`, with any ending      | Same                   | Same            | Same                   | Same      |
| Ten real endings of payment IDs                        | **Fails on up to 3**   | Same            | Same                   | Same      |
| Invented endings, in messages that say "send money to" | Same direction         | Same            | Same                   | Same      |
| Phone numbers that start with 5                        | Same                   | Same            | Same                   | Same      |
| Helpline `1800 000 0000`                               | Same                   | Same            | Same                   | Same      |
| Links `account-check`, `service-desk`, `kyc-update`    | Same                   | Same            | Same                   | Same      |

**Nothing that we invented changes whether a message counts as right.**

- **Real endings that fail.** transaction-sms-parser reads `@okaxis` and `@axl` wrong, because it removes every "x".
  Without the word "VPA" it also misses `@apl`, which isn't on its list. It does the same with any name before
  them, so that counts against the tool.
- **One detail differs with an invented ending.** After `@exampleupi`, transaction-sms-parser can take the next word
  for a name, as it does after the real `@upi` and not after `@ybl`. In our test the message was already wrong,
  because the tool took it for a payment.

An earlier form of our values wasn't fair.
[What was changed](provenance.md#payment-ids-and-link-names-changed-later) is on record.

## The Kotlin tools

| Tool                                                          | Version                       | Licence  | Fields   | Takes the sender |
| ------------------------------------------------------------- | ----------------------------- | -------- | -------- | ---------------- |
| [PennyWise](https://github.com/sarim2000/pennywiseai-tracker) | parser-core 0.1.0, `158fa6ff` | AGPL-3.0 | All four | Yes              |
| [txnparse](https://github.com/akshar2324/txnparse)            | 0.2.1, `0f23d666`             | MIT      | All four | Yes              |

Both run in a container that is built from [`adapters/jvm`](../adapters/jvm), each with its author's own build file. The
container has no network, can't write to its disk and has 2 GB of memory. PennyWise's licence covers the small program
that calls it, so that folder is under AGPL-3.0. Neither tool is in the web page. Neither says that it reads Hindi.

They get the sender and the text, once with the sender and once without, like the others. PennyWise also asks for the
time of arrival. A test shows that no answer in our four fields depends on it.

**Crashes and hangs** count as for the JavaScript tools: 2 seconds for a message, and one more try in a fresh start if the
tool had read other messages before. After any failure the tool is started anew. Tests compare a long run in one
container with one container for each message, also with crashes and hangs in between. The answers are the same.

### Banks

Of our 30 bank sender names, PennyWise knows 26 with the ending `-S` and 24 with `-T`. It doesn't know Bank of
Maharashtra, DCB Bank, Karur Vysya Bank and RBL Bank. It knows Bandhan Bank and Yes Bank only with `-S` or without an
ending. txnparse has rules for 4: Axis Bank, HDFC Bank, ICICI Bank and State Bank of India.

- **The ending matters for two banks.** Our messages give `-T` to payments that the customer starts, as the regulator
  asks, so PennyWise refuses those from Bandhan Bank and Yes Bank. We haven't checked which endings these two banks
  really use, so [the sender rule](#what-each-tool-gets) repeats such readings with `-S`.

- **PennyWise with a sender** refuses a bank that it doesn't know, as its documentation says. Its app also makes a
  suggestion from general rules for such a message, but saves nothing until the user agrees. **Ours:** a suggestion isn't
  a reading, as with omoi. So with a sender these banks give `none`, and without one the general rules count.
- **txnparse** never refuses. For a bank without rules it tries its rules for all banks and then general ones. Its
  readme says of such answers to "treat those results with care", so they are counted and marked.

### What the answers are taken to mean

All choices were made before either tool saw our messages.

**PennyWise**

- **Sender given:** `BankParserFactory.parse`, which tries every parser that claims the sender, as documented. Senders
  that end in `-P`, for advertising, give `none`. **Ours:** the app's scan of the inbox does that, not parser-core. The
  scan drops `-G` too, but parser-core has samples from such senders, so we read them.
- **No sender:** the author's app looks for the bank in the text and then uses that bank's parser. If that gives nothing,
  we use the general rules. This code belongs to the iPhone app and not to parser-core. **Ours** to use it. Its Android app
  goes straight to the general rules. We compared the two on the
  272 payments in Indian rupees among its samples, without their senders. Looking for the bank gave the same four fields
  as with the sender for 251, and the general rules alone for 85.
  [On our messages it is the other way round](#pennywise-without-a-sender). The report doesn't count the answers from the
  general rules apart yet.
- `INCOME` is `credit`. `EXPENSE`, `CREDIT` (a purchase with a credit card) and `INVESTMENT` are `debit`, as the
  app counts them.
- `TRANSFER` has no direction of its own. **Ours:** it is `credit` if a card receives it, which is a paid card bill, and
  otherwise `debit`. That fits all ten Indian samples in its tests.
- `BALANCE_UPDATE` is `none`.
- **Labels that aren't names are left out. Ours.** If a message names nobody, many of its parsers write "ATM Withdrawal",
  "UPI Transaction" or the like in the field for the name. Taken as names, they would be wrong on every such message.
  A note on the answer keeps the label. In "UPI - NAME" and "NEFT - NAME" only the name is taken.
- **Indian Overseas Bank: ours.** For this bank its parser can write `UPI - NAME (payment ID)`, both in one. The label guide accepts either, but not both together, so we take the name.
- From a payment ID, some of its parsers give only the part before the "@", as omoi does. We don't add the rest.
- It drops "Pvt Ltd" and "Ltd" from the end of a name. We don't add them again.
- An amount in another currency counts by its number, with a note. **Ours:** all our amounts are in rupees.

**txnparse**

- The default options, as in its readme: the general rules stay on, and so does the filter for other messages.
- `Ignored` and `NotATransaction` are `none`.
- **It ignores payments of a card bill on purpose**, so that they aren't counted twice. In the label guide a bill payment
  that has reached the card is a `credit`, so these count as wrong. That is a difference of aim, not a mistake in reading.
- An answer from its general rules, which it marks with low confidence, counts like any other and has a note.
- The name is `merchant` and the account is `accountTail`.

### PennyWise without a sender

The author's two apps read such a message in two ways. We chose the one of the iPhone app before any tool saw our messages,
for the reason given above. **On our messages the other one reads more, and of the payments by other people fewer:**

| Right without a sender                   | As we read them | As its Android app does |
| ---------------------------------------- | --------------- | ----------------------- |
| Our 315 messages in English and Hinglish | 99              | 115                     |
| The 220 payments among them              | 24              | 40                      |
| The 394 payments by other people         | 56              | 51                      |

_Labels: written by AI and checked by AI, not by a person. Those of messages by other people are their publishers'._

- **We don't change the adapter**, because that would be choosing by the result. With a sender, both ways are the same.
- **The last column isn't from the run**, which is an exception to [our rule](#where-the-figures-come-from).
  [A test](../tests/docker/pennywise-ways.test.ts) counts it in the same container on another computer. There, the first
  way gives the same outcome for each of these messages as in the run.

### Are our invented values fair to them?

`npm run tool-examples -- --jvm` puts them into the tools' own examples, with and without the sender. For PennyWise it
leaves out samples in other currencies. Before that, it checks the examples as they are:

- **PennyWise:** all 853 messages in its table of samples are read as the table says. In 57 of the 272
  payments in rupees the table has one of PennyWise's own labels as the name, and we count leaving it out as the same. A
  test lists these labels, so that no real name can be left out unseen. For other currencies only the
  direction is compared. The table says "transfer" for ten without a direction, which a test of ours looks at.
- **txnparse:** all 182 as documented, from its readme, its rule files and its table of messages. Nine of them are
  payments that it doesn't read, which its own test allows. The other classes in that table, such
  as refunds and pending payments, are left out, because nothing says what the tool should answer.

| Value                                                  | PennyWise                          | txnparse |
| ------------------------------------------------------ | ---------------------------------- | -------- |
| A name such as `trivenitest4821`, with any ending      | Same, or it now names the ID       | Same     |
| Ten real endings of payment IDs                        | **Other name** for 2 QR code IDs   | Same     |
| Invented endings, in messages that say "send money to" | Same, or it now names the ID       | Same     |
| Phone numbers that start with 5                        | Same                               | Same     |
| Helpline `1800 000 0000`                               | Same                               | Same     |
| Links `account-check`, `service-desk`, `kyc-update`    | **Misses 1 of 50**, without sender | Same     |

- **Our names.** For six IDs (two shops, two QR codes, a phone number and a hidden name) PennyWise gives a shop, an app
  or only a label. With our name it gives the ID itself: all of it for two, and only the part before the "@" for four. Under the
  label guide that short form is wrong unless it is also an accepted name.
- **Two real endings point to a bank.** Without a sender, `@oksbi` and `@okicici` make PennyWise try the rules of those
  banks for four messages that it otherwise reads with its general rules. Three
  answers stay the same. In the fourth it takes the account for the name, as it does with the sender.
- **The endings** change the name for two IDs of QR codes, `paytmqr…` and `phonepeqr…`. There it names the payment app after
  the ending. Our IDs have no such names.
- **The link:** without a sender, one message of SBI Card is only recognised by the bank's address in its link, because the
  rest is in unusual letters. With any other link PennyWise reads nothing. In our public messages a link stands only in
  fake credits, where no payment was made.

txnparse's examples hold only two payment IDs and one link, each tried with and without the sender, so for those the
table says little about it.

## The small models

| Model                        | Version             | Licence     | Model file | Fields   | Takes the sender |
| ---------------------------- | ------------------- | ----------- | ---------- | -------- | ---------------- |
| altslate small               | `d923e79a`          | Apache-2.0  | 563 MB     | All four | No               |
| altslate small, shrunk by us | `d923e79a`, changed | Apache-2.0  | 57 MB      | All four | No               |
| IndicFin-Edge v2             | `01ac17b0`          | None stated | 34 MB      | All four | No               |

They write no text. Each piece of a message gets a label, such as "account", and the values are cut out of the message.
`npm run models` downloads them at the pinned revisions, and nothing is read whose SHA-256 differs from
[`data/models.lock.json`](../data/models.lock.json). They run on the processor with ONNX Runtime 1.31.1, one message at a
time, in a thread of their own and with the same limit of 2 seconds. Loading a model doesn't count.

- **They take no sender**, so the results with and without one are the same.
- **IndicFin-Edge v2 states no licence.** Its author made it public on Hugging Face, whose
  [terms](https://huggingface.co/terms-of-service) then grant each user a licence to "use, display, publish, reproduce,
  distribute, and make derivative works of" it through the site. On that basis we measure it, and publish its scores with a
  link to [its author's page](https://huggingface.co/anish595/indic-fin-edge-v2-onnx). Every run downloads it from there. We
  don't host it, keep it for a later job, pass it on or commit it. If the page is gone, or gets a licence that forbids this,
  we leave the model out and say so.
- **Hindi:** altslate small says that it reads it. The card of IndicFin-Edge v2 is filed under Hindi, but its text names
  only English and Hinglish in Latin letters, so we count it as not claimed.
- **Tables show each author's own model.** The shrunk copy has a row of its own.

### What their answers are taken to mean

**altslate small**

- The decoding is the one on its card, written again in TypeScript. The label of the first amount also says which way
  the money went: `debit`, `credit` or `none`.
- It reads the first 192 pieces of a message, as on its card.
- Values count as the message writes them. If the amount is cut off, as in "Rs 8" for "Rs 899.00" on its card, it stays
  cut off and counts as wrong. [Two such strict rules](#which-wrong-answers-we-look-at) cost it right answers.
- **Ours:** an amount may be written as "Rs 500/-", "ரூ. 500" or "Rs . 500" too. The model marks it in the message, and turning
  it into a number is our part. [Our code refused these three forms at first](#what-we-changed-after-the-first-results).

**IndicFin-Edge v2**

- **Its words and pieces are those that it was trained with.** They follow its
  [`tokenizer.json`](https://huggingface.co/anish595/indic-fin-edge-v2-onnx/blob/01ac17b006096de993bf5db529f1af50b20e70a2/tokenizer.json)
  and [its author's Python code](https://github.com/anishpandey595/expenseflow-slm-finetune/blob/d050690a7d9c4c5a72ba8e7f6ce8532dbacac42e/v2-mobile-encoder/src/bio_tagger.py).
  The author's demo page cuts most words in Hindi and Tamil letters in another way, and
  [we followed that page at first](#what-we-changed-after-the-first-results).
- Its card says nothing about decoding. There we follow the code of
  [the demo page](https://huggingface.co/spaces/anish595/indic-fin-edge-v2-demo/blob/790205f3219c160ad2ff95842bcd611438b1374e/app.js):
  every message is filled up to 128 pieces, and the first span of a kind counts. The Python code does the same.
- **An amount may have the digits of any script**, as in the author's Python code. The demo page reads only 0 to 9, and so
  did we in the first run. This changed no outcome: on our own computer we read all 2,117 messages both ways, and every
  answer was the same. Only 7 of them have such digits. In the checks below, the demo page gets plain digits.
- **Ours:** `EXPENSE` is `debit` and `INCOME` is `credit`. `BILL_OR_ORDER_ALERT` and `SPAM_PROMO_OTP` are `none`.
- As on that page, a message of the last kind gives no values.

**How this was checked without a model.** For all 2,117 messages and 3,321 other texts, both models get the pieces that the
Python package `tokenizers` 0.23.3 makes with their authors' files. The other texts are 300 published example messages of
other tools, 21 texts that we made up in every script of India and some others, and 3,000 strings put together at random.
With made-up labels, the decoding gives the same answers as the Python code on the card of altslate small and as the code
of the demo page, each in all 21,752 cases. [`scripts/check-pieces.ts`](../scripts/check-pieces.ts) repeats all of this and
prints only counts.

**And with the real models**, before the second run: both adapters give the same answers as their authors' own code for all
508 texts that we tried, which are 487 published examples and the 21 texts from above. altslate small also gives the six
answers on its card. Before the first run we had compared IndicFin-Edge v2 with its demo page alone, so that check couldn't
show our mistake.

### The shrunk copy

A page can't ask its visitors to load 563 MB. [`tools/shrink_tagger.py`](../tools/shrink_tagger.py) makes a smaller copy with 32,000 of the
256,000 pieces and with weights rounded to 8 bits. Nothing is trained. We don't pass the copy on: every job makes it again
from the original, and it must have the SHA-256 in [`data/models.lock.json`](../data/models.lock.json).

**Decided on 2026-12-24, before any model ran:**

- **Which pieces stay.** All special and byte pieces stay, and the single characters of four kinds: Latin, Devanagari,
  digits and symbols. Symbols are what Unicode calls punctuation, symbols and separators, with the tokenizer's own mark for
  a space, the tab, and the two joiners that Hindi uses. Then come the earliest merges made of these characters alone. A
  merge stays only if both its parts do.
- **Why not every single character.** 16,734 of them belong to other scripts. The merges are limited to the four kinds
  anyway, so it makes no sense to keep them. That is the reason for the choice, and not these figures: with the chosen
  pieces, 93.6% of the original's pieces come out unchanged, and with every single character 87.6%. They come from 300
  published example messages of other tools, and [`scripts/check-pieces.ts`](../scripts/check-pieces.ts) works them out
  again. Some of those tools informed one of the outside sets. None of our messages were used.
- **Other scripts are read byte by byte.** Their text comes back unchanged, but how well the copy reads them wasn't tested
  when the pieces were chosen. 208 of the messages by other people contain Tamil letters. They count like all others, and
  we also give them apart.
- **Its limit is 512 pieces**, because its pieces are shorter and one Tamil letter takes three.
- **When we accept it.** The model file has at most 60 MB. What a page downloads has at most 65 MB: the model, and the
  tokenizer and the runtime in compressed form. And over all public messages and all messages by other people together, it
  reads at most 1 point fewer right than the original. We publish each set too.
- **If it fails**, it isn't used in the page, and we don't try another set of pieces or train it.
- **How the pieces are compared.** A piece of the original agrees if all its characters have the same field in the copy. A
  character that a model didn't reach has none.

**Result: the copy isn't accepted, because it loses more than 1 point.** So a page runs the rule libraries only, and
links to the models' own pages. Of all 2117 messages the original reads 1792 right and the copy 1673, which is 5.6 points
fewer. 93.9% of the pieces get the same field, and 1331 messages the same answer. Of the 208 messages with Tamil letters,
the original reads 172 right and the copy 135. The file has 56.7 MB, and a page would load 60.9 MB. No person has checked
the labels yet.

It fails without the messages in Tamil letters too, by 4.3 points. We didn't test which of the two steps costs more, the
fewer pieces or the rounding. The figures for each set are in [`data/shrunk-model.json`](../data/shrunk-model.json), and
[one job](https://github.com/Aman4563/verbatim-sms/actions/runs/51662917568) made them. The copy failed
[the first time](#what-we-changed-after-the-first-results) too.

## The code checks

[`src/core/checks.ts`](../src/core/checks.ts) looks at a text and an answer, never at the label:

| Check           | Fails if                                                                                      |
| --------------- | --------------------------------------------------------------------------------------------- |
| `in-text`       | the amount, account or name isn't in the message                                              |
| `whole-amount`  | the amount is only a piece of a number, or stands only as a reference, an account or the like |
| `not-a-balance` | "balance", "limit", "due" or the like belongs to the amount, everywhere that it stands        |
| `completed`     | a payment is reported, but the message says that it failed, or has no word of completion      |

- **They never change a score.** How many wrong answers they catch, and how many right ones they doubt, are figures
  of their own.
- A check with nothing to look at is `skipped`, which counts as neither.
- The first check is loose on purpose: a cut-off "8" from "899.00" is in the message. The second catches it.
- A word such as "failed" counts only if it is about the payment itself. "Refunded for your failed order" is fine.
- They know English, common Hinglish and common Hindi words. **The word lists are closed.** They were written
  without looking at our messages, and before any tool ran on those.

They were tried on 70 messages written for them, in
[`tests/fixtures/check-messages.ts`](../tests/fixtures/check-messages.ts). The second group was run once, after the
lists were closed. One ending was added after that, for "will be withdrawn", which another test had missed. The
figures stayed the same. The same author wrote messages and checks, so expect worse on real alerts.

| Messages                  | Right answers doubted | Wrong answers missed |
| ------------------------- | --------------------- | -------------------- |
| Used while writing them   | 0 of 24               | 0 of 16              |
| Run once, after the lists | 0 of 16               | 0 of 14              |
