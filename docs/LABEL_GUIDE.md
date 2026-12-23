# Label guide

How each message is labelled, and what counts as reading it right. The same rules apply to every tool.

## The four fields

| Field        | Label                                                                                                                                                                                                                                                           |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Direction    | `debit` if money has left the account, `credit` if money has arrived in it, otherwise `none`                                                                                                                                                                    |
| Amount       | The amount of that payment, in paise. Not the balance, a limit or an amount due                                                                                                                                                                                 |
| Account      | The digits of the account or card that the message shows: the last 4, or 2 or 3 if it shows no more. If it shows a card and an account that are both the customer's, as some ATM messages do, either is right, even if it doesn't say that they belong together |
| Counterparty | Who was paid or who paid, by name or by payment ID. If the message gives both, either is right                                                                                                                                                                  |

If the message also shows the other person's account, that is no answer for the account field.

Payment IDs in our messages use real endings with invented names, such as `trivenitest4821@ybl`: they are not
meant to belong to anyone, and have real endings because made-up ones changed what some tools read. Only an ID
that a fraud message tells the reader to send money to has an invented ending. A request to pay may show a real
one.

A field that the message doesn't give is left empty. The right answer is then to give nothing.

If the direction is `none`, there is no payment to describe, so the other fields are left empty.

## Hard cases

| Message                                                                                                  | Direction                                        |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| One-time password that quotes an amount                                                                  | `none`                                           |
| Declined or failed payment                                                                               | `none`                                           |
| Payment that is still to come ("will be debited")                                                        | `none`                                           |
| Request to pay                                                                                           | `none`                                           |
| Balance, limit, bill due or offer                                                                        | `none`                                           |
| Warning about fraud                                                                                      | `none`                                           |
| Refund or reversal that has reached the account                                                          | `credit`                                         |
| Refund or reversal that is promised or on its way                                                        | `none`                                           |
| Failed payment that says money will come back if it was taken                                            | `none`                                           |
| Refund that has reached a credit card                                                                    | `credit`                                         |
| Payment of a card bill that has reached the card                                                         | `credit`                                         |
| Money sent by NEFT that may take time to arrive, with no mention that the customer's account was debited | `debit`. The money has left                      |
| Charge that the bank has taken                                                                           | `debit`                                          |
| Charge that the bank will take unless something is done                                                  | `none`                                           |
| "Your account is debited and NAME is credited"                                                           | `debit`. It is one payment, seen from both sides |
| Fake credit with a visible sign, such as a request to send the money back                                | `none`                                           |
| Fake credit that copies a real alert exactly                                                             | No label, so it is left out of every scored set  |
| Two payments in one message                                                                              | No label, so it is left out too                  |

An exact copy has no fair answer. The text is the same as a real alert, so nothing in it can show that
it is fake. A message with two payments has two right answers, and a label holds one.
"Your account is debited and NAME is credited" isn't such a message: the same money leaves one account and
reaches the other.

| Message                                                        | Counterparty                                                                                      |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Cash withdrawal at an ATM                                      | None. The machine or its place is not who was paid                                                |
| Interest paid by the bank                                      | None                                                                                              |
| Charge taken by the bank                                       | None. The bank only signs the message                                                             |
| Payment of a card bill that has reached the card               | None. The payer is the customer                                                                   |
| "Your account is debited and NAME is credited"                 | NAME                                                                                              |
| Cash paid in at a branch                                       | None. The branch is not who paid                                                                  |
| Failed payment put back, with no name in the message           | None                                                                                              |
| A shop or brand in Hindi letters, such as "स्विगी"              | As written, or an [accepted Latin name](#accepted-latin-names): "Swiggy". Both name the same shop |
| A person in Hindi letters                                      | Only as written                                                                                   |
| A bank's own string, such as `UPI/DR/412345678901/SWIGGY/food` | The name inside, "SWIGGY". The whole string is wrong                                              |

### Accepted Latin names

If a message writes a shop or brand in Hindi letters, these Latin forms are right:

- **The brand's own usual spelling**, joined or separate as the brand writes it. For "जियो फाइबर" that is
  "JioFiber", and "Jio Fiber" is the same because spacing never counts.
- **The name without its product word, if the brand is known by it alone:** "Indane" beside "Indane Gas",
  "Airtel" beside "Airtel Postpaid", "More" beside "More Supermarket". This doesn't hold if the
  brand writes it as one name, so not "Jio" for "JioFiber", or if the shorter name can mean another business, so
  not "Apollo" for "Apollo Pharmacy".
- **"and" or "&"**, which count as the same in every name.

The forms are in the list of shops in [`values.ts`](../src/messages/values.ts), so every message with that shop
accepts the same ones. A shop that the message writes in Latin letters counts only as written there.

## When a value is right

**Amount.** Equal to the paisa, however it is written: `Rs.1,200`, `₹1200.00` and `रु.१,२००` are the
same.

**Account.** The digits must be the ones that the message shows. If it shows 2, "21" is right, and
"4521" is wrong because two digits are invented. If it shows more than 4, only the last 4 are compared.
Masks such as "XX" don't matter.

Fewer digits than the message shows are wrong, with one exception. If the message shows 4 or more and
the tool returns 3, those 3 are compared with the last 3. A match is right, with a note that it is
shorter.

Text after the digits, such as "(Savings)" or "-SB", is ignored. If a mask follows them, as in
"4521XX", the last digits are hidden and the account is wrong.

A label of 4 digits doesn't record whether the message showed more. So if a message shows 4 and a tool
returns a longer number with the same ending, the extra digits go unnoticed.

**Counterparty.** It equals one of the accepted forms once case, spacing and outer punctuation are
ignored. Straight and curly apostrophes are the same, and so are all kinds of dash. The word "and" between two others is the same as "&", but not the
end of a word, as in "Anand". "SWIGGY" is right for "Swiggy". A shortened or expanded name is wrong: "Swiggy Instamart" is
not "Swiggy".

Two looser figures are reported beside the score and never change it:

- **Lenient counterparty:** also right if one name contains the other as whole words, with at most three
  words more. The shorter name needs at least 3 characters and a word that isn't generic, so "Pvt Ltd"
  or "Bank" alone matches nothing. The part of a payment ID after "@" is ignored. "Swiggy Instamart"
  passes for "Swiggy", and so does "Swiggy" for `swiggy@examplebank`. In our own messages the ID has more
  letters and digits after the name, so there the name alone doesn't pass for the ID. "Ola" doesn't pass for
  "Coca-Cola". **Known weakness:** it doesn't understand the words. "not Swiggy but Zomato" passes for
  "Swiggy".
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

**A blank direction.** If a tool leaves the direction blank and gives nothing else, that counts as
`none`. If it gives any other value, the direction is wrong, with a note.

**Values that can't be used.** A tool may return a negative amount, part of a paisa or something that
isn't a number. The field is then wrong, a note says why, and the run goes on. If the label is `none`
and the tool also says `none`, the note is kept but the field isn't counted as wrong. A mistake in a
label is different: it stops the run until the label is fixed.

**Messages that are left out.** Exact copies of real alerts and messages with two payments are marked as
such. Reports say how many there were.

## How sure a score is

Messages of one family share their wording, so a tool tends to get all of them right or all wrong. And
some families say the same in two or three languages, or nearly so. Those share a **root**.
What counts is therefore the number of roots, not of families or messages. A second interval counts banks
instead. The code offers no interval by family.

**One tool.** The 95% interval is the widest of three:

- a bootstrap, which redraws whole roots, separately for payments and other messages. A bank sends
  both kinds, so by bank they are drawn together;
- the exact interval for a share (Clopper and Pearson), as if each root were one try;
- an exact bound that allows for large roots: how far could the score fall if some roots behave
  unlike what they showed?

The bootstrap alone claims too much for a very good or very bad tool. With every root right it gives
100% to 100%.

| Roots, all right | Interval      | In one sentence |
| ---------------- | ------------- | --------------- |
| 10               | 69.2% to 100% | At least 74.1%  |
| 40               | 91.2% to 100% | At least 92.8%  |
| 60               | 94.0% to 100% | At least 95.1%  |

The sentence is a one-sided 95% bound, so it is a little higher than the interval's lower end. It holds
for roots of equal size. If one root has 100 messages and nine have 1, all right gives only "at
least 12.8%".

This interval is cautious. In simulations with roots that partly agree, each end missed the true
score less than 1% of the time, where 2.5% is the aim.

**Two tools.** The interval for a difference uses Student's t on the differences per root, and is never
narrower than the exact bound. We simulated our two test layouts with tools that differ in a similar way
on most roots, all of equal size. There the lower end was above the true difference at most 2.6% of the time. The upper
end was too low more often, up to 6.3%, when one tool was never worse than the other.

**The public set has roots of unequal size**: 5 to 25 messages. We repeated both simulations for it,
and there each end missed the true value at most 1.2% of the time.

**A lopsided case is worse.** Suppose one tool rarely wins, but then wins whole roots, while the other
often wins single messages. With no true difference, the second tool looked better up to 6.1% of the
time. So if the wins of two tools are spread this differently, a narrow lead is weaker evidence than the
interval suggests.
