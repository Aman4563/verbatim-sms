# Answers about the labels

`npm run check -- dev` opens a local page where somebody goes through the labels one at a time. It adds the
answers to `dev.checks.jsonl` in this folder. **If that file isn't here, nobody has started.**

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

- Every message has an answer, and at most 5% of them are `unsure`.
- At least 80% of the planted mistakes were caught. English with Hinglish is one part and Hindi the other,
  and each must reach this.
- A part that falls short gets one repeat: the blocks with a missed mistake come again with new mistakes. The
  earlier fixes and `unsure` answers are shown there. If 80% are caught in the repeat, the part counts.
- After a second failure nothing more is asked, and the set stays `partly`.

`npm run check -- dev --status` prints all of this. **The share to publish is the one of the first round**,
together with how many were caught only by `unsure` and whether there was a repeat.

## What the planted mistakes measure

They are wrong amounts, accounts and names in payment messages, in the same form as the family's other labels.
So the share says how closely those three were read. It says nothing about the direction of a payment, or about
messages without one, because a mistake there would stand out from the four labels beside it.
