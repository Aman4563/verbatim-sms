# How the tools are run

How each tool is connected, what we take its answers to mean, and what the code checks do. The rules for a right
answer are in the [label guide](LABEL_GUIDE.md).

**No tool has been run on the public messages yet.** Everything here was tested with the tools' own examples and a
few small messages in [`tests/adapters.test.ts`](../tests/adapters.test.ts).

## The JavaScript tools

| Tool                   | Version           | Licence    | Packed | Fields                          | Takes the sender |
| ---------------------- | ----------------- | ---------- | ------ | ------------------------------- | ---------------- |
| transaction-sms-parser | 3.3.3, `9626d168` | MIT        | 13 kB  | All four                        | No               |
| omoi-sms-parser        | 0.1.0, `7a865eea` | MIT        | 9 kB   | Direction, amount, counterparty | Yes              |
| indian-bank-sms-parser | 0.1.0, `e5363133` | MIT        | 45 kB  | All four                        | Yes              |
| smsledger              | 0.1.0, `4b15e490` | MIT        | 33 kB  | All four                        | Yes              |
| A dozen lines of ours  | 1                 | Apache-2.0 | 1 kB   | All four                        | No               |

- **All five run in a browser** and need nothing from Node. indian-bank-sms-parser uses the browser's hash
  function, which exists only on `https://` pages and on `localhost`.
- **None of them says that it reads Hindi.**
- **The tools are packed, not edited.** `npm run vendor-tools` takes the files at the pinned revision, joins them
  into one file per tool in [`src/tools/vendor`](../src/tools/vendor), and puts the licence text at the top. Types,
  comments and unused parts are dropped. `npm run vendor-tools -- --check` compares the result with a new build.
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

## What the answers are taken to mean

Each choice follows the tool's own documentation. Where that leaves room, the choice is marked **ours**. All were
made before any tool saw our messages.

**transaction-sms-parser**

- `type: null` counts as `none`. **Ours:** the documentation allows null and doesn't explain it. The code returns
  it if it finds no verb of payment or too few values.
- The account is `account.number` and the counterparty is `transaction.merchant`.
- The readme gives the balance, 2343.23, as the amount of its example. Its table of test cases gives 2000 for the
  same message, and so does the code. We take the readme for a slip.

**omoi-sms-parser**

- **Sender given:** the readme lets only a bank that it knows record a payment. So any other sender, and every
  sender that ends in `-P`, gives `none`, whatever the text says.
- **No sender: ours.** The readme says that such a message is still read but may not be recorded without the user.
  We take what it read from the text, because a person who pastes a message sees that.
- `debit` gives all values. `credit` gives only the direction: the tool counts credits and returns no amount.
- `reversal` counts as `credit` with its amount. **Ours,** after its description, "a debit that came back".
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
  leaves them out of the npm package until they are checked against real messages.
- Its main file reads the templates from disk. We pass them in as data, as its own web page does.

**Senders.** The three that take a sender accept the endings `-T` and `-S`, and names without an ending. omoi
refuses `-P`; the other two ignore the letter.

## Are our invented values fair?

Our messages use payment IDs, phone numbers and links that belong to nobody. We put them into the tools' own
examples and compared the answers. transaction-sms-parser documents no message with such values, so it got small
ones of ours.

| Value                                  | transaction-sms-parser | omoi-sms-parser         | indian-bank-sms-parser | smsledger |
| -------------------------------------- | ---------------------- | ----------------------- | ---------------------- | --------- |
| Payment ID, such as `asha@examplebank` | **Reads it wrong**     | Same                    | Same                   | Same      |
| Phone number that starts with 5        | Same                   | Same                    | Same                   | Same      |
| Helpline `1800 000 0000`               | Same                   | Same                    | Same                   | Same      |
| Link `claim-reward.example`            | Same                   | Same                    | Same                   | Same      |
| Link `cashback-desk.example`           | Same                   | **No payment any more** | Same                   | Same      |
| Link `kyc-refund.example`              | **Reads a credit**     | **Reads a credit**      | **Reads a credit**     | Same      |

- **Payment IDs.** transaction-sms-parser removes every "x" from a message, and "example" has one. So the ending
  comes back as "eamplebank". Unless the message says "VPA", it also finds only endings on its own list of real ones.
  Real endings with an "x" fail in the same way.
- **Links.** Three tools read the word "refund" as money received, and omoi takes "cashback" for an advertisement.
  A real link with such a word would do the same.

**This is not settled.** The messages still hold these values, and no tool may run on them until it is.

## The code checks

[`src/core/checks.ts`](../src/core/checks.ts) looks at a text and an answer, never at the label:

| Check           | Fails if                                                                                  |
| --------------- | ----------------------------------------------------------------------------------------- |
| `in-text`       | the amount, account or name isn't in the message                                          |
| `whole-amount`  | the amount is only a piece of a number in the message, or a multiple of it                |
| `not-a-balance` | "balance", "limit", "due" or the like stands beside the amount, everywhere that it stands |
| `completed`     | a payment is reported, but the message says that it failed, or has no word of completion  |

- **They never change a score.** Reports will show how many wrong answers they catch, and how many right ones they
  doubt.
- A check with nothing to look at is `skipped`, which counts as neither.
- The first check is loose on purpose: a cut-off "8" from "899.00" is in the message. The second catches it.
- They know English, common Hinglish and common Hindi words. The lists were written without looking at our
  messages for them.
