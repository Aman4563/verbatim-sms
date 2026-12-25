# verbatim-sms

How well do existing tools read Indian bank and UPI SMS? A benchmark, and a page that runs them
privately.

> **Status:** early stage. The public messages, the program that runs the tools and [the results](results/report.md) are
> here. No person has checked the labels yet, so every score may still change.

## The idea

Banks in India report payments by SMS, and many tools turn those messages into a record: money in or
out, how much, which account, and who was paid. Their published scores come from different tests, so
they can't be compared. This project aims to:

1. run existing tools on the same invented messages, with wording that repeats as little as possible;
2. count a message as right only if every part is right, and show how uncertain each score is;
3. let anyone try the tools on their own message in a page that sends it nowhere.

[The label guide](docs/LABEL_GUIDE.md) gives the rules for a right answer, including the hard cases.

If existing tools turn out to be good enough, this page will say so.

## The public messages

<!-- counts:messages -->

[`data/dev.jsonl`](data/dev.jsonl) holds 360 invented messages in 72 wordings, five of each:

|          | Payments | Other messages |
| -------- | -------- | -------------- |
| English  | 155      | 65             |
| Hinglish | 65       | 30             |
| Hindi    | 30       | 15             |

<!-- /counts -->

"Other" means that no payment was made: one-time passwords, declined payments, requests to pay, bills,
offers, fraud warnings, fake credits and the like.

- **The wording was drafted with AI assistance**. It was not copied from any bank.
- **Every value comes from a list or a random rule** in [`src/messages`](src/messages). None comes from a
  real message. `npm run dev-set -- --check` rebuilds the file and compares it.
- **An AI wrote the messages and their labels, and no person has checked them.** Two further AI readers labelled
  all 360 from the text and the label guide, without seeing our labels or each other's answers. On direction,
  amount and account both agreed with ours in all 360. The readers are AI too, so they may share the writer's
  blind spots. [What they said about names](docs/provenance.md#two-further-readers).
- **The first 60 wordings were fixed before any tool's files were downloaded.** Twelve were added later by
  a writer who had not seen those files. All were then compared with the files, read again and corrected.
  No tool had been run on them.
  [How the messages were made](docs/provenance.md) lists every change and its reason.

<!-- counts:independent -->

The 72 wordings count as 46 independent ones. English and Hinglish together have 44. So even a tool that reads every one of those right gets an interval of 88.4% to 100%.

<!-- /counts -->

Some wordings say the same in two or three languages, or nearly so, and intervals count those once.

## The sealed test

A second set of 940 invented messages stays closed until the tools have run on it once. Its
[hash and counts](docs/SEALED_TEST.md) are public now. An AI wrote these messages too, and no person has checked
their labels.

## The tools

Four open JavaScript tools are connected:
[transaction-sms-parser](https://github.com/saurabhgupta050890/transaction-sms-parser),
[omoi-sms-parser](https://github.com/abhirajsinha/omoi-sms-parser),
[indian-bank-sms-parser](https://github.com/harshsingh-io/indian-bank-sms-parser) and
[smsledger](https://github.com/safwanpp/smsledger). All run in a browser.

Two Kotlin tools, [PennyWise](https://github.com/sarim2000/pennywiseai-tracker) and
[txnparse](https://github.com/akshar2324/txnparse), run in [a locked-down container](adapters/jvm) and not in the page.

Two small language models are connected as well: [altslate small](https://huggingface.co/altslate/indian-sms-transaction-parser-small)
and [IndicFin-Edge v2](https://huggingface.co/anish595/indic-fin-edge-v2-onnx). They label the pieces of a message and write
no text of their own. The first has 563 MB, which is too much for a page, so we also measure [a smaller copy](docs/method.md#the-shrunk-copy)
that we made from it.

[The results](results/report.md) show how often each one reads a message right, and how fast it is.
[How the tools are run](docs/method.md) says what each answer is taken to mean, which banks a tool knows, and
whether our invented values are fair to it. A message that a tool can't read counts as "no payment".

To show what little effort gets, this is measured too, in full:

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

## The page

`npm run page` opens a page on your own computer. Paste a message, and it shows what the four JavaScript tools and our dozen
lines make of it, next to each other. For six messages of ours it also marks what is right and what is wrong. The page isn't
online yet.

The page sends the message nowhere. [How that works and how we test it](docs/demo.md#how-a-message-is-kept-in) says which
ways out we tried, in three browsers, and what stays open.

## Your own messages

On a Mac, [`./try-private`](docs/try-your-own.md) shows what the tools read in your real bank messages and lets you mark
it. It runs inside a lock that denies the network, and it keeps counts and no message.

## Messages by other people

Our own messages may miss what others would think of, so the tools also read three sets that other people
published: [PaisaParse](https://huggingface.co/datasets/Tokyo0412/paisaparse-sms),
the [Indian Payment SMS Corpus](https://github.com/skyaara/indian-payment-sms-dataset) and the scam messages of
[Indian Scam SMS](https://huggingface.co/datasets/Ridham115/indian-scam-sms-synthetic-audited). All are under CC
BY 4.0 and invented, according to their publishers.
[How each tool did on them](results/report.md#messages-by-other-people) is in the report.

[Which messages we use, where their labels differ from our guide, and how many count as
independent](docs/outside-sets.md). The page also counts how much the test part of one public dataset shares
with its training part. Nobody's text is copied into this repository.

## What it can't show

All messages in the benchmark are invented. The scores will not say how a tool does on a real inbox.
Phone numbers and links have made-up forms, which is less realistic.

**Payment IDs use real endings with invented names**, such as `trivenitest4821@ybl`: they are not meant to
belong to anyone. If a message tells the reader to send money to an ID, that ID has an invented ending,
such as `@examplebank`. Before any tool ran on these messages, we tried the forms on the tools' own documented
examples. Made-up endings and some link names changed what some tools read, so we changed the forms for every
tool alike. [The full reason](docs/provenance.md#payment-ids-and-link-names-changed-later) is on record.

**The everyday wordings may resemble real alerts.** After the first 300 messages, and before any tool ran,
12 families were added with phrases that banks use all the time, such as "Avl Bal" and "Not you?". They follow the common style, so a real alert may read much the same.

**Senders are plausible, not verified.** We haven't checked the sender name of each bank.

<!-- counts:sender -->

**Sender endings follow one strict rule, so they hint at the direction:** guessing from the sender alone gets it right for 64% of messages. Results without a sender show how much a tool relies on it.

<!-- /counts -->

**Messages about fraud are easy for some tools.** They name no real bank, so their sender is a phone
number or an invented name. A tool that trusts only senders it knows gets these right without reading them.

**Every report will give the results with and without the sender.**

We don't collect, ask for or store anybody's real messages. [The command for your own](docs/try-your-own.md) reads them on your
Mac and keeps counts there.

## Licence

The code is under the [Apache License 2.0](LICENSE). The one exception is
[`adapters/jvm`](adapters/jvm), which is under [AGPL-3.0](adapters/jvm/LICENSE), because it links to PennyWise. Our messages, in `data/dev.jsonl` and
`src/messages/families`, are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Other
datasets and tools keep their own licences,
listed in [data and tool terms](docs/DATA_TERMS.md).
