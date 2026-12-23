# How the tools are run

How each tool is connected, what we take its answers to mean, and what the code checks do. The rules for a right
answer are in the [label guide](LABEL_GUIDE.md).

**No tool has been run on the public messages.** Everything here was tested with the tools' own examples and a
few small messages in [`tests/adapters.test.ts`](../tests/adapters.test.ts).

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

## What each tool gets

Only the sender and the text, once with the sender and once without. The tools get no date.
indian-bank-sms-parser wants the time of arrival, but uses it only for the date of a payment, which we don't
score. It gets a fixed one.

A crash, or no answer within 2 seconds, is **a wrong answer**, also where "nothing was paid" would have been
right. The reason is recorded without any text of the message.

If a tool hangs or crashes after it has read other messages, it gets the message once more in a fresh start, because
something left over from an earlier one may be the cause. Only a second failure counts.

The 2 seconds are kept by running the tool in a thread of its own, which works in Node only. **A web page has no
protection against a hang:** a tool that never ends would block the page.

## Which banks they know

Of our 30 bank sender names, omoi-sms-parser knows 15, smsledger 4 and indian-bank-sms-parser 3. With a sender, each
refuses all other banks, as its author intends. So results with the sender mostly show which banks a tool covers,
and results without it show how well it reads. transaction-sms-parser takes no sender.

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
- The general rules stay on, which is the default.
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
