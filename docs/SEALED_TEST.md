# The sealed test

A second set of messages that nobody can tune a tool to. Its hash is public now. Its text stays closed until
the tools have run on it once, and is published after that, whatever the result.

**An AI wrote these messages, and no person has checked their labels.** All of them are invented.

| What                                       | Where                                                                         |
| ------------------------------------------ | ----------------------------------------------------------------------------- |
| SHA-256 over the families and the messages | [`data/sealed.sha256`](../data/sealed.sha256)                                 |
| Counts by language and kind                | [`data/sealed.json`](../data/sealed.json)                                     |
| The rules that every message meets         | [`scripts/seal-rules.ts`](../scripts/seal-rules.ts), run by `npm run seal`    |
| What has to be public before it is opened  | `Opening` in [`src/messages/seal.ts`](../src/messages/seal.ts), checked there |

## What it holds

940 messages in 188 wordings, five of each:

|          | Payments | Other messages |
| -------- | -------- | -------------- |
| English  | 350      | 180            |
| Hinglish | 180      | 90             |
| Hindi    | 90       | 50             |

- **The wordings count as 184 independent ones**, 157 of them in English and Hinglish. The writer read all three
  languages side by side and rewrote messages that were translations of each other. A second reader still found
  four pairs that say the same thing, so each of those pairs counts once. `data/sealed.json` was written before
  that and says 188 and 160.
- **Half of the wordings in each group use only banks that the public set doesn't have.** There are 8 such banks,
  chosen by a random draw.
- Labels follow the same [guide](LABEL_GUIDE.md) as the public set.

## How it was checked

- **It was written apart from the public set.** The writer was another run of an AI that was told not to read
  the public messages. It did see their IDs, their counts by kind and two short phrases quoted in our notes.
- **No wording is shared with the public set:** 0 of 188, by the rules in
  [`src/messages/overlap.ts`](../src/messages/overlap.ts). They compare words, so they can't see a translation.
- **50 wordings say the same as a public one in other words.** Another run of an AI read both sets for meaning and
  found them: 45 in English, 3 in Hinglish and 2 in Hindi. Bank messages are naturally alike. 49 more are close.
  See [below](#wordings-that-resemble-the-public-set) for what follows from this.
- **Labels read again:** two more runs of an AI labelled 752 of the messages from the text and the guide alone. They
  agreed with every direction, amount and account number. In 4 messages they accepted other spellings of a shop's name.
  They may share the writer's blind spots.
- **No copies found:** no message shares 8 or more real words in a row with the public files of the tools that the
  public set was compared with. `npm run copy-check -- sealed` repeats this.
- **No tool has read it.**

## Wordings that resemble the public set

A tool that was tuned on the public set has in effect seen those 50 wordings before. The rule was set before any tool
had run:

- Results are always given for all 188 wordings and for the 138 that no public one resembles.
- For a system that was tuned on the public set, the result on the 138 is the headline.
- The list stays closed with the messages and is published with them. Its SHA-256 is
  `87b0d2ffb1b744bbc7e11b1419955c28ae7fbc7c2b403d8a67ab60de16c68808`.

## How it opens

`openSealed()` gives the messages only if a committed `data/opening.json` names the tools and their versions, the
measure, the settings of the interval, the tool to beat and the hash of the checked labels, and only if the files
still have the published hash. This guards against a mistake, not against somebody who has the files and wants to
read them. Whoever has them can check them with `npm run seal -- --check`.

`npm run bench` never reads this test, and refuses it by name. `npm run bench -- --open-closed-test` is the one
command that does. It also needs the opening, exactly the tools and versions that the opening names, the labels with
the hash in the opening, and the list of alike wordings with the hash above.
