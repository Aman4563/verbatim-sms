# Answers about the labels

`npm run check -- dev` opens a local page where somebody goes through the labels one at a time. It adds the
answers to `dev.checks.jsonl` in this folder. **If that file isn't here, nobody has started,
and no person has checked the labels.** Two AI readers have, see
[how the messages were made](../docs/provenance.md#two-further-readers), but that doesn't count here.

Each line is one of these:

| Line                                                                              | Meaning                                                                                                  |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `messageId`, `labelHash`, `verdict`, `seconds`, `at`, maybe `fix`, maybe `repeat` | An answer: `right`, `fixed` with the new label, or `unsure`. `repeat` marks one from the repeat          |
| `undo`, `at`, maybe `repeat`                                                      | The answer to that message was taken back                                                                |
| `shown`, `rows`, `at`                                                             | The block with these messages was finished, and its planted mistakes were shown. Their answers are final |
| `again`, `at`                                                                     | Too many planted mistakes were missed, so these messages are asked again, once                           |

- **An answer counts only for the label it was about.** The hash covers the text and the label, so if either
  changes, the message is asked again.
- **IDs with `-planted-` are extra messages with a wrong label**, about one for every 20 real ones. They
  measure how closely somebody looked, and never become data.
- **A mistake is caught** if the wrong label would not have been used: the wrong field was put right, or the
  answer was `unsure`.
- **Messages marked `unsure` are left out** of every score and counted.

## When a set is `checked`

English with Hinglish is one part and Hindi the other. The whole set is `checked` only if both parts are, each
for itself:

- Every message has an answer, and at most 5% of them are `unsure`.
- At least 80% of the planted mistakes were caught.
- A part that falls short gets one repeat: the blocks with a missed mistake come again with new mistakes. The
  earlier fixes and `unsure` answers are shown there. If 80% are caught in the repeat, that is enough.
- After a second failure nothing more is asked, and the set stays `partly`.

`npm run check -- dev --status` prints all of this. **The share to publish is the one of the first round**,
together with how many were caught only by `unsure` and whether there was a repeat.

**Hindi's result is a weak test.** Only two mistakes are planted there, so one more or less changes everything.

## What the planted mistakes measure

They are wrong amounts and accounts in payment messages. The wrong value stands in the message and is marked
there, but it means something else: the balance or the limit as the amount, or the last digits of a reference
number as the account. So the share says how often somebody noticed that.

- **It says nothing about names, directions or messages without a payment.** No mistake is planted there,
  because we found no wrong value of these that wouldn't stand out from the four labels beside it.
- **Comparing doesn't find the mistakes.** `tests/planted-shape.test.ts` tries 28 simple rules that compare a
  label with the other four, or the sentence with the marked values. Over all mistakes none does better than
  chance. The few wrong amounts alone lie slightly nearer the middle of the family's amounts than real ones.
- **Looking at where the marks stand can.** The mark is at another place than in the four messages beside it,
  and often inside a longer number. Somebody could notice that without reading the words around it.
