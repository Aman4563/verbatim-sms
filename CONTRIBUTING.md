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
or landline numbers, and it doesn't read commit messages. Check those yourself.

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

**Never run a tool on our messages to try something.** Test an adapter with the tool's documented examples and small
messages of your own. Write down in [docs/method.md](docs/method.md) what each answer is taken to mean.

Pass on what the tool returns, even if it looks wrong. Scoring marks a value that can't be used as
wrong and adds a note, so it never stops a run.

Turn amounts in rupees into paise with `rupeesToPaise` from `src/core/normalise.ts`, never by
multiplying: in JavaScript `1.1 * 100` is not 110.

Convert a value only where the tool's own documentation gives its meaning, for example a minus sign for
money going out. Each conversion needs a test that names that source.
