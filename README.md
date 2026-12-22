# verbatim-sms

How well do existing tools read Indian bank and UPI SMS? A benchmark, and a page that runs them
privately.

> **Status:** early stage. Nothing has been measured yet, so there are no results here.

## The idea

Banks in India report payments by SMS, and many tools turn those messages into a record: money in or
out, how much, which account, and who was paid. Their published scores come from different tests, so
they can't be compared. This project aims to:

1. run existing tools on the same invented messages, with wording that repeats as little as possible;
2. count a message as right only if every part is right, and show how uncertain each score is;
3. let anyone try the tools on their own message in a page that sends it nowhere.

[The label guide](docs/LABEL_GUIDE.md) gives the rules for a right answer, including the hard cases.

If existing tools turn out to be good enough, this page will say so.

## What it can't show

All messages in the benchmark are invented. The scores will not say how a tool does on a real inbox.
Nobody's real messages are collected, asked for or stored.

## Licence

The code is under the [Apache License 2.0](LICENSE). Datasets and tools keep their own licences,
listed in [data and tool terms](docs/DATA_TERMS.md).
