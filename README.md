# verbatim-sms

How well do existing tools read the messages that Indian banks send about a payment?

<!-- results:answer -->

**Not well yet.** On our invented messages, a small language model of 563 MB reads **63.2% of the payments** fully right. The highest of the tools that work by rules reads 17.3%.

<!-- /results -->

No person has checked the labels yet, so every score may still change.

**[Open the page](https://verbatim-sms.vercel.app)**, or see how it looks:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/page-dark.png">
  <img src="docs/images/page-light.png" alt="The page: an SMS about a payment, with its direction, amount, account and name marked in four colours. Beside it a table with a row for each of five tools. Three don't know the bank, one gets two of the four fields right and one gets one.">
</picture>

_[The page](https://verbatim-sms.vercel.app) runs five of the tools on a message of ours or of yours, and sends it nowhere.
[One command](#try-it) opens it on your own computer instead._

## How it works

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 320}}}%%
flowchart TB
    messages["Invented messages,<br>with the right answer for each field"] --> js & jvm & models
    js["4 JavaScript tools,<br>each in a thread of its own"] --> score
    jvm["2 Kotlin tools,<br>in a container without a network"] --> score
    models["2 small models"] --> score
    score["Right only if direction, amount,<br>account and name are all right"] --> report["Results,<br>with an interval for chance"]
```

- **Half right counts as wrong.** The right amount in the wrong direction is no use. And a one-time password must not
  become an expense, so for it "no payment" is the right answer.
- **An interval counts independent wordings, not messages.** Five messages with the same wording are one test, not five. That
  makes the intervals wide.
- **The page treats the tools as if they were hostile.** Each runs in a worker inside a locked frame. We tried 64 ways to
  get a message out, in three browsers. Each of them works in at least one browser if the locks are off. With them on, we
  know of none that does. [What stops what](docs/demo.md#ways-out-and-what-stops-them).

## The results

<!-- results:table -->

| Tool                                                                                   | Kind        | Of 220 payments | Of all 315 messages | 95% interval, all |
| -------------------------------------------------------------------------------------- | ----------- | --------------- | ------------------- | ----------------- |
| [altslate small](https://huggingface.co/altslate/indian-sms-transaction-parser-small)  | Model       | 63.2%           | 67.9%               | 52.2 to 81.2%     |
| [PennyWise](https://github.com/sarim2000/pennywiseai-tracker)                          | Rules       | 8.6%            | 35.2%               | 21.5 to 51.1%     |
| [IndicFin-Edge v2](https://huggingface.co/anish595/indic-fin-edge-v2-onnx)             | Model       | 25.5%           | 35.2%               | 21.5 to 51.1%     |
| [txnparse](https://github.com/akshar2324/txnparse)                                     | Rules       | 17.3%           | 32.7%               | 19.3 to 48.5%     |
| [indian-bank-sms-parser](https://github.com/harshsingh-io/indian-bank-sms-parser)      | Rules       | 0.9%            | 30.8%               | 17.8 to 46.5%     |
| "No payment" to everything                                                             | –           | 0.0%            | 30.2%               | –                 |
| [smsledger (repository version)](https://github.com/safwanpp/smsledger)                | Rules       | 0.0%            | 30.2%               | 17.3 to 45.8%     |
| [omoi-sms-parser](https://github.com/abhirajsinha/omoi-sms-parser)                     | Rules       | 0.0% †          | 29.2% †             | 16.5 to 44.8%     |
| A dozen lines of our own                                                               | Rules, ours | 9.1%            | 27.0%               | 14.7 to 42.5%     |
| [transaction-sms-parser](https://github.com/saurabhgupta050890/transaction-sms-parser) | Rules       | 6.4%            | 15.2%               | 6.2 to 29.3%      |

_Labels: written by AI and checked by AI, not by a person._

† The tool never offers one of the four fields, or not for every payment, and no such payment can be right here.

<!-- /results -->

The shares are of messages read right in all four fields. The interval says how far chance in the choice of wordings could
move a share.

- **The rules look for wordings that they know**, and ours share no eight words in a row with the tools' own files. That is
  hard on them, and doesn't show how they do on the messages they were made for.
- **The highest one has an advantage too:** it learned from messages that a larger model wrote, and an AI wrote ours.
- **Always answering "no payment" beats some tools** over all messages. So the payments have a column of their own.
- **The goal was set before any tool ran:** if no tool small enough for a page reads 92% of all messages right, we train
  one. That decision waits until a person has checked the labels.

[The full report](results/report.md) has every field, speed, memory, messages by other people, and why some scores are low.

## Try it

You need [Node](https://nodejs.org) 26 or newer. No account, no key.

```sh
git clone https://github.com/Aman4563/verbatim-sms && cd verbatim-sms
npm ci
npm run page                # prints an address: open it, and stop with Ctrl-C
npm run report -- --check   # works all results out again from the stored answers
```

On a Mac, [`./try-private`](docs/try-your-own.md) shows what the tools read in your own bank messages, and you say what is
right. It runs in a lock that denies the network and all writing, so it keeps nothing.

## How it stays honest

- **An AI wrote the messages and their labels.** Two further AI readers labelled all of them without seeing ours, and agreed on
  every direction, amount and account. They [may share the writer's blind spots](docs/provenance.md#two-further-readers).
- **The first wordings were fixed before any tool's files were opened.** [Every later change](docs/provenance.md) is listed with
  its reason.
- **A second set stays closed** until the tools have run on it once. [Its hash and counts](docs/SEALED_TEST.md) are public.
- **Every answer of every tool is stored** in [`results`](results). Where we corrected how a tool is connected,
  [the earlier figures](docs/method.md#what-we-changed-after-the-first-results) are kept.

## Limits

- **The messages are invented.** The scores don't say how a tool does on a real inbox. Nobody's real messages are collected,
  asked for or stored.
- **Only English and Hinglish are in the table.** The Hindi messages are few, and no tool built on rules says it reads Hindi.
- **The senders are plausible, not verified,** and [their endings hint at the answer](docs/provenance.md#values). So the report
  also gives every score without the sender.
- **The page can't stop everything.** A browser extension or a keyboard app can still read what you type.
  [What stays open](docs/demo.md#what-stays-open).

## Licence and data

The code is under the [Apache License 2.0](LICENSE), except [`adapters/jvm`](adapters/jvm), which is under
[AGPL-3.0](adapters/jvm/LICENSE) because it links to PennyWise. Our messages are under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The tools and other people's datasets keep
[their own terms](docs/DATA_TERMS.md), and no text of those datasets is copied here.
[Contributing](CONTRIBUTING.md) starts with one rule: never post a real message.
