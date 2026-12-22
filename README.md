# verbatim-sms

How well do existing tools read Indian bank and UPI SMS? A benchmark, and a page that runs them
privately.

> **Status:** early stage. The public messages are here. Nothing has been measured yet, so there are no
> results.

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
- **The labels were generated together with the messages** and have not yet been checked by a person.
- **The wording was drafted before any tool's files were downloaded.** It was then compared with those
  files, read again and corrected. No tool had been run on it.
  [How the messages were made](docs/provenance.md) lists every change and its reason.

<!-- counts:independent -->

The 72 wordings count as 49 independent ones. English and Hinglish together have 47. So even a tool that reads every one of those right gets an interval of 90.0% to 100%.

<!-- /counts -->

Some wordings say the same in two or three languages, or nearly so, and intervals count those once.

## What it can't show

All messages in the benchmark are invented. The scores will not say how a tool does on a real inbox.
Payment IDs, phone numbers and links have made-up endings, which is less realistic.

**The everyday wordings may resemble real alerts.** After the first 300 messages, and before any tool ran,
12 families were added with phrases that banks use all the time, such as "Avl Bal" and "Not you?". Their
writer hadn't seen the tools. They follow the common style, so a real alert may read much the same.

**Senders are plausible, not verified.** We haven't checked the sender name of each bank.

**Messages about fraud are easy for some tools.** They name no real bank, so their sender is a phone
number or an invented name. A tool that trusts only senders it knows gets these right without reading them.
Results without any sender will be published as well.

Nobody's real messages are collected, asked for or stored.

## Licence

The code is under the [Apache License 2.0](LICENSE). Our messages, in `data/dev.jsonl` and
`src/messages/families`, are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Other
datasets and tools keep their own licences,
listed in [data and tool terms](docs/DATA_TERMS.md).
