# Label guide

How each message is labelled, and what counts as reading it right. The same rules apply to every tool.

## The four fields

| Field        | Label                                                                                          |
| ------------ | ---------------------------------------------------------------------------------------------- |
| Direction    | `debit` if money has left the account, `credit` if money has arrived in it, otherwise `none`   |
| Amount       | The amount of that payment, in paise. Not the balance, a limit or an amount due                |
| Account      | The last 4 digits of the account or card, or 3 if the message shows only 3                     |
| Counterparty | Who was paid or who paid, by name or by payment ID. If the message gives both, either is right |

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

**Account.** The last 4 digits match, or the last 3 if either side has only 3. A tool may return the
whole masked number. Two digits are too few to tell accounts apart, so they are never right.

**Counterparty.** It equals one of the accepted forms once case, spacing and outer punctuation are
ignored. "SWIGGY" is right for "Swiggy". A shortened or expanded name is wrong: "Swiggy Instamart" is
not "Swiggy". How many words the two share is reported beside the score and doesn't change it.

## Results

Each field gets one result:

| Result      | Meaning                                                    |
| ----------- | ---------------------------------------------------------- |
| Right       | The value matches, or there is none and the tool gave none |
| Wrong       | The tool gave another value                                |
| Missing     | The message has a value and the tool gave none             |
| Invented    | The tool gave a value that the message doesn't have        |
| Not offered | The tool never reports this field                          |

**A message is right only if all four fields are right.** Two rules follow from the cases above:

- If the label is `none`, only the direction counts. A tool that answers `none` and also returns the
  amount from a one-time password is right. A tool that reports a payment there is wrong, and each
  value it gives is counted as invented.
- A field that a tool doesn't offer is never right, even if the message has no such value. So a tool
  that lacks a field can't get any payment fully right. Its other fields are still scored.
