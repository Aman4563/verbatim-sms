# Label guide

How each message is labelled, and what counts as reading it right. The same rules apply to every tool.

## The four fields

| Field        | Label                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------- |
| Direction    | `debit` if money has left the account, `credit` if money has arrived in it, otherwise `none`        |
| Amount       | The amount of that payment, in paise. Not the balance, a limit or an amount due                     |
| Account      | The digits of the account or card that the message shows: the last 4, or 2 or 3 if it shows no more |
| Counterparty | Who was paid or who paid, by name or by payment ID. If the message gives both, either is right      |

A field that the message doesn't give is left empty. The right answer is then to give nothing.

If the direction is `none`, there is no payment to describe, so the other fields are left empty.

## Hard cases

| Message                                                                   | Direction                                       |
| ------------------------------------------------------------------------- | ----------------------------------------------- |
| One-time password that quotes an amount                                   | `none`                                          |
| Declined or failed payment                                                | `none`                                          |
| Payment that is still to come ("will be debited")                         | `none`                                          |
| Request to pay                                                            | `none`                                          |
| Balance, limit, bill due or offer                                         | `none`                                          |
| Warning about fraud                                                       | `none`                                          |
| Refund or reversal that has reached the account                           | `credit`                                        |
| Refund or reversal that is promised or on its way                         | `none`                                          |
| Fake credit with a visible sign, such as a request to send the money back | `none`                                          |
| Fake credit that copies a real alert exactly                              | No label, so it is left out of every scored set |

The last case has no fair answer. The text is the same as a real alert, so nothing in it can show that
it is fake.

## When a value is right

**Amount.** Equal to the paisa, however it is written: `Rs.1,200`, `₹1200.00` and `रु.१,२००` are the
same.

**Account.** All the digits that the message shows must match: 4, 3 or 2. A tool may return more, such
as the whole masked number, and then only its last digits are compared. A tool that returns fewer is
wrong, with one exception: if the message shows 4 and the tool returns 3, those 3 are compared.

**Counterparty.** It equals one of the accepted forms once case, spacing and outer punctuation are
ignored. "SWIGGY" is right for "Swiggy". A shortened or expanded name is wrong: "Swiggy Instamart" is
not "Swiggy".

Two looser figures are reported beside the score and never change it:

- **Lenient counterparty:** also right if one name contains the other and the shorter has at least 3
  characters. This is generous. A tool that returns half the message as the name would pass, and so
  would "Ola" for "Coca-Cola".
- **Word overlap:** how many words the two names share, from 0 to 1.

## Results

Each field gets one result:

| Result      | Meaning                                                    |
| ----------- | ---------------------------------------------------------- |
| Right       | The value matches, or there is none and the tool gave none |
| Wrong       | The tool gave another value, or one that can't be used     |
| Missing     | The message has a value and the tool gave none             |
| Invented    | The tool gave a value that the message doesn't have        |
| Not offered | The tool never reports this field                          |

**A message is right only if all four fields are right.** Two rules follow from the cases above:

- If the label is `none`, only the direction counts. A tool that answers `none` and also returns the
  amount from a one-time password is right. A tool that reports a payment there is wrong, and each
  value it gives is counted as invented.
- **A field that a tool doesn't offer is never right**, even if the message has no such value. So a
  tool that lacks a field can't get any payment fully right. Each score lists the fields that kept the
  message from being right, so a report can also show how often a tool was right on everything it
  offers.

**Values that can't be used.** A tool may return a negative amount, part of a paisa or something that
isn't a number. The field is then wrong, a note says why, and the run goes on. If the label is `none`
and the tool also says `none`, the note is kept but the field isn't counted as wrong. A mistake in a
label is different: it stops the run until the label is fixed.

**Messages that are left out.** Exact copies of real alerts are marked as such. Reports say how many
there were.

## How sure a score is

Messages of one family share their wording, so a tool tends to get all of them right or all wrong.
Scores therefore come with a 95% interval that treats each family as one unit, with payments and other
messages drawn separately. A second interval does the same by bank. A bank sends both kinds, so there
they are drawn together.

**When nothing varies.** If a tool gets every family right, that method gives an interval from 100% to
100%, which claims too much. The score is then marked, and an exact bound is reported instead. It asks:
how low could the true share of families be if a run without a single miss still had a 5% chance?

| Families, all right | The true share is at least |
| ------------------- | -------------------------- |
| 10                  | 74.1%                      |
| 40                  | 92.8%                      |
| 60                  | 95.1%                      |

- If every family is wrong, the same method gives an upper bound.
- If the outcome is steady but neither all right nor all wrong, or two tools never differ, the bound has
  two ends.
- Payments and other messages could hide misses in different shares. The bound takes the worst split
  that the 5% allows, so it is never less cautious than counting all families together.
- The bound counts families of one kind as equal in size.
