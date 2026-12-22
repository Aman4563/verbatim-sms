# Answers about the labels

`npm run check -- dev` opens a local page where somebody goes through the labels one at a time. It adds the
answers to `dev.checks.jsonl` in this folder. **If that file isn't here, nobody has started.**

Each line is one of these:

| Line                                                              | Meaning                                                                                        |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `messageId`, `labelHash`, `verdict`, `seconds`, `at`, maybe `fix` | An answer: `right`, `fixed` with the new label, or `unsure`                                    |
| `undo`, `at`                                                      | The answer to that message was taken back                                                      |
| `shown`, `block`, `at`                                            | A block was finished, and its planted mistakes were shown. Their answers are final             |
| `again`, `at`                                                     | More than 20% of the planted mistakes were missed, so these blocks are asked again with others |

- **An answer counts only for the label it was about.** The hash covers the text and the label, so if either
  changes, the message is asked again.
- **IDs with `-planted-` are extra messages with a wrong label**, about one for every 20 real ones. They
  measure how closely somebody looked, and never become data.
- **A mistake is caught** if the wrong label would not have been used: the wrong field was put right, or the
  answer was `unsure`.
- **Messages marked `unsure` are left out** of every score and counted.

`npm run check -- dev --status` prints what the answers add up to. A set counts as `checked` only when every
message has an answer and at least 80% of the planted mistakes were caught. If blocks were asked again, their
last round counts, and the number of such blocks is printed too.
