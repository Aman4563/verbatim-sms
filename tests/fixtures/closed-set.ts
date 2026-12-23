/** Two tiny sets for tests of the seal. Their wording is silly on purpose: nothing of it is in a real set. */
import type { Family } from "../../src/messages/build.ts";
import { credit, debit, nothing } from "../../src/messages/slots.ts";

const family = (over: Partial<Family> & Pick<Family, "id" | "template">): Family => ({
  root: over.id,
  split: "sealed",
  lang: "en",
  kind: "upi",
  banks: ["Yes Bank"],
  money: "food",
  gold: debit,
  ...over,
});

export const CLOSED: Family[] = [
  family({
    id: "fixture-pancake",
    template:
      "The purple giraffe {=swapped} Rs {amount} of pancakes with {shop} while account {acct.4} was humming",
  }),
  family({
    id: "fixture-kite",
    kind: "transfer",
    gold: credit,
    template:
      "Seven kites {=carried} Rs {amount} from {person} over the lake into a teapot marked {acct.4}",
  }),
  family({
    id: "fixture-owl",
    kind: "otp",
    gold: nothing,
    template: "Whisper {otp} to the third owl on the left and it will count to {amount} for you",
  }),
];

export const OPEN: Family[] = [
  family({
    id: "fixture-open-moon",
    split: "dev",
    template:
      "Our moon office {=posted} Rs {amount} worth of cheese to {shop} and told rocket {acct.4} about it",
  }),
];
