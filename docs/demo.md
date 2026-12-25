# The page

A page where anybody can paste a bank message and see what each tool makes of it. This file says how it is made.

## Which six messages it offers

**The rule was written on 2026-12-25, before anybody looked at what a tool answers to one of these messages.** It uses the
labels alone:

- **Two in each language:** one payment, and one message where nothing was paid. The English and the Hindi payment are money
  out, and the Hinglish one is money in.
- **A payment shows all four fields:** direction, amount, account and name. So there is something to read in each.
- **One is a warning about fraud,** and it is the Hindi one. The other two without a payment are of any other kind.
- **No two are of the same kind,** such as a card payment. The groups choose in the order above, and a kind that is taken is
  passed over.
- **Within its group, the message whose ID has the lowest SHA-256 is taken.** So nobody picks one that looks good or bad.
- **The English payment is there when the page opens.**

[`web/samples.ts`](../web/samples.ts) does this each time the page is built. If a label or a wording changes, the choice
may change with it, and never because of an answer.
