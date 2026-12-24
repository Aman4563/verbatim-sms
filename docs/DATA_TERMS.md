# Data and tool terms

This page lists the licence and revision that each source stated when we read it on **2026-12-22**.
At that point no dataset had been downloaded and no tool had been run, so the last column says what
this project intends to publish. The datasets were downloaded on **2026-12-23**, and the licences read again at the
pinned revisions: [what each one says](outside-sets.md#licences). The same revisions are in
[`data/sources.lock.json`](../data/sources.lock.json). The pages of the small models were read on **2026-12-24** and
**2026-12-25**.

## Messages

| Source                                                                                                                    | Licence                                                                                             | Pinned revision                            | Used for                                                 | Real people's data                                                         | What we publish                                                                          |
| ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Our own invented messages, [a public set](../data/dev.jsonl) so far                                                       | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)                                           | This repository                            | Main scores                                              | None: every value comes from a list or a random rule                       | All of them. One set stays closed until it is used once, and its hash is published first |
| [PaisaParse SMS](https://huggingface.co/datasets/Tokyo0412/paisaparse-sms), splits `test`, `hard_test` and `warning_test` | CC BY 4.0, stated on the card                                                                       | `6c0394a403cda7798a7309e6e3731ab56ac7a0a2` | Outside check                                            | None, per its card                                                         | Row IDs and outcomes. No message text                                                    |
| [Indian Payment SMS Corpus](https://github.com/skyaara/indian-payment-sms-dataset), 172 rows                              | CC BY 4.0 for the text its authors wrote. Credit: SplitEasy contributors, Indian Payment SMS Corpus | `ef81c756ddd8c8f5ba09f1b00820700108f9c84c` | Outside check                                            | None claimed: its readme calls every message a synthetic, redacted rewrite | Row IDs and outcomes. No message text                                                    |
| [Indian Scam SMS](https://huggingface.co/datasets/Ridham115/indian-scam-sms-synthetic-audited), `scam` rows               | CC BY 4.0, stated on the card                                                                       | `45e92c38ba20e973ef3ff5d1893a0a710f622018` | How often scam text is read as a transaction             | None, per its card, which calls the data synthetic                         | Row IDs and outcomes. No message text                                                    |
| [FinnAI SLM Data v4](https://huggingface.co/datasets/finndot/finnai-slm-data-v4)                                          | Apache-2.0, stated on the card. **Not confirmed for every part**, see below                         | `29b2911d52d245cbae78f525964f20b0a5071f9a` | Counting how much its test set overlaps its training set | None, per its card                                                         | Counts only                                                                              |
| Messages that a visitor or tester tries                                                                                   | Theirs                                                                                              | None                                       | Their own check                                          | Yes, so they never leave the person's device                               | Nothing                                                                                  |

**Not confirmed: the licence of some FinnAI rows.** The dataset's
[guide](https://huggingface.co/datasets/finndot/finnai-slm-data-v4/blob/29b2911d52d245cbae78f525964f20b0a5071f9a/FINETUNE_GUIDE.md)
says that part of it was extracted from JUnit tests in a package called `parser-core`. PennyWise,
which is AGPL-3.0, has a package of that name. We have not established where those tests came from, so
we count overlaps and publish no text.

**The payment corpus is not independent of the tools.** Its readme says that its messages were informed
by open-source projects under MIT, AGPL-3.0 and GPL-3.0. A tool may therefore do better on it than on
unfamiliar wording.

## Tools

| Source                                                                                             | Licence                        | Pinned revision                            | What it is                                                                                                                             |
| -------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| [transaction-sms-parser](https://github.com/saurabhgupta050890/transaction-sms-parser)             | MIT                            | `9626d168970dc1e5175d8e4682e8cd2cb8e198a4` | Rules, JavaScript                                                                                                                      |
| [omoi-sms-parser](https://github.com/abhirajsinha/omoi-sms-parser)                                 | MIT                            | `7a865eeae0f23abc826bdb783fc7ccc48ca95915` | Rules, JavaScript                                                                                                                      |
| [indian-bank-sms-parser](https://github.com/harshsingh-io/indian-bank-sms-parser)                  | MIT                            | `e5363133cb41d8bf5f0ddf2c1ab1231dade89bb3` | Rules, JavaScript                                                                                                                      |
| [smsledger](https://github.com/safwanpp/smsledger)                                                 | MIT                            | `4b15e490d5dac4c5f5f3535071b890b046dc74ee` | Rules, JavaScript                                                                                                                      |
| [txnparse](https://github.com/akshar2324/txnparse)                                                 | MIT                            | `0f23d6663f48b3411fc65689a455424279fe78aa` | Rules, Kotlin                                                                                                                          |
| [PennyWise](https://github.com/sarim2000/pennywiseai-tracker)                                      | AGPL-3.0                       | `158fa6ffb0894e8175aee6a653a579296ebc6c93` | Rules, Kotlin. Runs as a separate program, never in the page                                                                           |
| [altslate small](https://huggingface.co/altslate/indian-sms-transaction-parser-small)              | Apache-2.0, stated on the card | `d923e79aa6bf988ab02dbaf44741a39efdf9c872` | Small language model that marks the fields. We also measure [a smaller copy](method.md#the-shrunk-copy), which we changed              |
| [IndicFin-Edge v2](https://huggingface.co/anish595/indic-fin-edge-v2-onnx)                         | None stated                    | `01ac17b006096de993bf5db529f1af50b20e70a2` | Small language model that marks the fields. Measured [under the terms of Hugging Face](method.md#the-small-models), never hosted by us |
| [The demo page of IndicFin-Edge v2](https://huggingface.co/spaces/anish595/indic-fin-edge-v2-demo) | MIT, stated on the card        | `790205f3219c160ad2ff95842bcd611438b1374e` | The code that shows how its answers are decoded. We wrote the same in TypeScript                                                       |
| [Its training code](https://github.com/anishpandey595/expenseflow-slm-finetune)                    | None stated                    | `d050690a7d9c4c5a72ba8e7f6ce8532dbacac42e` | Read to see how its author cuts a text. We copied nothing from it: the demo page has the same pattern for words                        |
| [BERT base](https://huggingface.co/google-bert/bert-base-uncased)                                  | Apache-2.0, stated on the card | `86b5e0934494bd15c9632b12f734a8a67f723594` | Its vocabulary, which IndicFin-Edge v2 uses unchanged. 384 pieces of it are in one of our test files                                   |

**Four tools are included in this repository.** The JavaScript tools are in
[`src/tools/vendor`](../src/tools/vendor), one file each, packed from the pinned revision with its licence text at the
top. They keep their own licences. [How the tools are run](method.md) says how they were packed.

**No model is included.** `npm run models` downloads them, and
[`data/models.lock.json`](../data/models.lock.json) has the size and SHA-256 of each file. Our smaller copy of altslate
small keeps the Apache-2.0 licence and names its author, what we changed, and
[mmBERT-small](https://huggingface.co/jhu-clsp/mmBERT-small) (MIT), from which the original was made.

## Rules

- **The code licence covers the code only.** The [Apache License 2.0](../LICENSE) of this repository
  does not cover the messages or anything from the sources above.
- **Text from other people's datasets is never committed**, only row IDs, hashes and outcomes.
- **An automatic scan is only part of the protection.** It looks for phone numbers, email addresses,
  card numbers and payment IDs in every file. It can't recognise names, account numbers or landline
  numbers, and it doesn't read commit messages. For names and accounts we rely on how the messages are made: every value may come only from a list or a random rule in this
  repository, never from a real message.
- **Nobody's real messages are collected**, asked for or stored.
