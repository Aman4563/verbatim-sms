# Contributing

**Never post a real message**, yours or anyone else's, in an issue, a pull request or a test. Write an
invented one with the same shape instead. Use values that belong to nobody:

- phone numbers that start with 5, which Indian mobiles don't use;
- payment IDs that end in `@examplebank`;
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
```

`npm run scan` looks for phone numbers, email addresses, card numbers and payment IDs in every file,
and for claims in public text that the results don't support. It can't recognise
names, account numbers or landline numbers, and it doesn't read commit messages. Check those yourself.
