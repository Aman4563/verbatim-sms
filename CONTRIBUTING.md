# Contributing

**Never post a real message**, yours or anyone else's, in an issue, a pull request or a test. Write an
invented one with the same shape instead. Use values that belong to nobody:

- phone numbers that start with 5, which Indian mobiles don't use;
- payment IDs that end in `@examplebank`. Most of those in our messages use real endings with
  invented names, such as `trivenitest4821@ybl`. They are not meant to belong to anyone. If a message tells
  the reader to send money to an ID, that ID has an invented ending;
- links and email addresses under `.example`.

## Running the checks

You need Node 26 or later, and [gitleaks](https://github.com/gitleaks/gitleaks) for the commit hook.

```sh
npm ci
git config core.hooksPath .githooks
npm run types
npm run lint
npm test
npm run scan
npm run dev-set -- --check
```

`npm run scan` looks for phone numbers, email addresses, card numbers and payment IDs in every file,
and for claims in public text that the results don't support. It can't recognise names, account numbers
or landline numbers, and it doesn't read commit messages or see what a picture shows. Check those yourself.

## Changing the messages

The public messages are built by code, so never edit `data/dev.jsonl` by hand. Change the wording in
`src/messages/families/dev`, then run `npm run dev-set` and `npm run copy-check`. The second command
downloads the tools' public files into `.cache/` and compares the wording with them. Never change a
wording because of what a tool made of it.

Each family needs a `root`, in lowercase with hyphens. If it says the same as another family, in any
language and in nearly the same order, give both the same one. Otherwise repeat its own ID. A root may be
in one set of messages only.

Then read the first message of the family and write its answer into `tests/readings.test.ts`, without
looking at the built label.
A new name also goes into `tests/names.test.ts`.

The wording is closed, because tools have read it. A run refuses messages with another hash than the one in
`data/dev.sha256`.

## Running the benchmark

```sh
npm run outside-sets
npm run jvm-image
npm run models
npm run bench
npm run bench -- --late
npm run report
```

The second command needs Docker. The third downloads 615 MB. `npm run bench` saves after every message, so it can be stopped and started again.
`--set`, `--tool` and `--limit` run a part of it. `--late` reads messages once more that failed only by the time limit, and
refuses on a busy computer. CI repeats the report with `npm run report -- --check`.

**After a change in `src/core`, `src/external` or a tool's own files, run `npm run report` and commit the page.** That takes a
few seconds and needs no new run. The page then says beside the figures that the code has changed since they were measured.

**The published figures come from GitHub's machines**, not from anybody's own computer. In a fork, a push to a branch
`runs/<name>` starts the jobs of [`runs.yml`](.github/workflows/runs.yml), and these commands take in what they gave:

```sh
gh run download RUN --dir .cache/run
npm run collect -- .cache/run
npm run report
```

[Where the figures come from](docs/method.md#where-the-figures-come-from) has the rules, also for speed and memory.

Read an answer only to compare it with the label guide. A mistake in an adapter may be fixed, and that tool then runs again
from the start with `--fresh`. Never change a message or a label because of what a tool made of it.

## The small models

The smaller copy of altslate small is made with Python 3.12, for example through [uv](https://docs.astral.sh/uv/):

```sh
npm run models
uv run --no-project --python 3.12 --with-requirements tools/requirements.txt \
  python tools/shrink_tagger.py .cache/models/altslate .cache/models/altslate-shrunk
```

A run refuses a copy whose SHA-256 differs from the one in `data/models.lock.json`. `npm run tool-examples -- --models` runs
the models on the examples of the original's card. `node scripts/check-models.ts` compares both adapters with their
authors' own code, and `node scripts/check-pieces.ts` does so for many more texts without running a model. Both need the
Python packages from above.

The tests of the shrinking need no download:

```sh
uv run --no-project --python 3.12 --with-requirements tools/requirements.txt python -m pytest tools
```

## Checking the labels

`npm run check -- dev` opens a page on your own computer that shows one message and its label at a time.
Enter means right, E fixes, U is unsure and Z undoes. You can close it at any time, and only one can run at
once. [labels/README.md](labels/README.md) explains the file it writes and when the labels count as checked. To try the page without leaving
answers in `labels/`, add `--folder .cache/try`.

`npm run test:page` tests that page in a browser. It needs `npx playwright install chromium` once.

An outside checker who should not see the labels gets `npm run label-sheet`: a shuffled table of senders and texts, without IDs, kinds or labels. The sender's last letter still hints at the direction, so judge by the text.

## Connecting a tool

A tool is a `Tool` from `src/core/tool.ts`, listed in `src/tools/registry.ts`. Its `read` gets a `ToolInput`, which
holds the sender and the text and nothing else. A runner calls it through `readBothWays`, with and without the
sender. Wrap the tool in `guarded` from `src/tools/guard.ts` first, so that a hang can't stop the run.

`npm run vendor-tools` packs the JavaScript tools from their pinned revisions. Never edit a file in
`src/tools/vendor` that ends in `.js`. `npm run tool-examples` runs the tools on the examples in their own files. Both
download from GitHub once and keep the files in `.cache/`. If that fails, `npm run vendor-tools -- --check` and
`npm run tool-examples` warn and leave the tool out, but a packed file with a wrong SHA-256 still fails.

To measure it, add an entry to `src/bench/tools.ts`: its facts, how it starts, and the files that decide what it answers.
That holds for a small model too. The report takes everything else from the results.

**Never run a tool on our messages to try something.** Test an adapter with the tool's documented examples and small
messages of your own. Write down in [docs/method.md](docs/method.md) what each answer is taken to mean. Two tests do show a
tool our messages, but only to check what the report says about results that are already known: `tests/results.test.ts` and
`tests/docker/pennywise-ways.test.ts`. Nothing may be chosen by them.

Pass on what the tool returns, even if it looks wrong. Scoring marks a value that can't be used as
wrong and adds a note, so it never stops a run.

Turn amounts in rupees into paise with `rupeesToPaise` from `src/core/normalise.ts`, never by
multiplying: in JavaScript `1.1 * 100` is not 110.

Convert a value only where the tool's own documentation gives its meaning, for example a minus sign for
money going out. Each conversion needs a test that names that source.
