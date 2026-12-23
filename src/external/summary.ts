/** What is published about an outside set: counts and row IDs. */
import { FIELDS, type Field } from "../core/types.ts";
import { type OutsideSet, SETS, toGroup } from "./load.ts";
import { CHANGES, REASONS } from "./map.ts";
import { groupByWording, rootsOf } from "./roots.ts";

const isPayment = ({ gold }: OutsideSet["messages"][number]) => gold.direction !== "none";

export function summarise({ name, rows, messages, leftOut, crossing }: OutsideSet) {
  const payments = messages.filter(isPayment);
  /** The roots if half of the words were enough, to show how much the limit matters. */
  const looser = rootsOf(name, toGroup(name, messages), 0.5).roots;
  const rootsIn = (some: typeof messages) => new Set(some.map(({ root }) => root)).size;
  const tally = (values: string[]) =>
    Object.fromEntries(
      [...new Set(values)].sort().map((value) => [value, values.filter((v) => v === value).length]),
    );
  /** How many payments have a value for the field. */
  const labelled = (field: Field) =>
    payments.filter(({ gold }) => {
      const value = gold[field];
      return Array.isArray(value) ? value.length > 0 : value !== null;
    }).length;
  return {
    rows,
    leftOut: Object.fromEntries(
      REASONS.map((reason) => [
        reason,
        leftOut.filter((row) => row.reason === reason).map(({ id }) => id),
      ]).filter(([, ids]) => ids?.length !== 0),
    ),
    messages: messages.length,
    payments: payments.length,
    /** The publisher's own groups: templates, variants of a row, or for scams the subject and language. */
    families: new Set(messages.map(({ family }) => family)).size,
    roots: {
      byWordingAlone: new Set(groupByWording(messages.map(({ text }) => text))).size,
      all: rootsIn(messages),
      payments: rootsIn(payments),
      crossing,
      ifHalfWereEnough: {
        all: new Set(looser).size,
        payments: new Set(looser.filter((_, i) => messages[i]?.gold.direction !== "none")).size,
      },
      largest: Math.max(...Object.values(tally(messages.map(({ root }) => root)))),
    },
    scored: SETS[name].fields,
    labelled: Object.fromEntries(FIELDS.map((field) => [field, labelled(field)])),
    languages: tally(messages.map(({ lang }) => lang)),
    withSender: messages.filter(({ sender }) => sender !== "").length,
    changes: Object.fromEntries(
      CHANGES.map((change) => [
        change,
        messages.filter(({ changes }) => changes.includes(change)).length,
      ]).filter(([, count]) => count !== 0),
    ),
    informedBy: tally(messages.flatMap(({ informedBy }) => informedBy)),
  };
}
