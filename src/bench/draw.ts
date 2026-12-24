/**
 * Which wrong answers of a tool we compare with the label guide, to find mistakes in our adapters. The rule was fixed
 * here and in docs/method.md before any tool had run on the messages, so that nobody picks what is looked at.
 */
import { createHash } from "node:crypto";
import type { BenchOutcome } from "./outcomes.ts";
import { countAll, isRightOnOffered } from "./report.ts";
import type { Indexed } from "./sets.ts";

export const DRAWN = 20;

type Wrong = Pick<Indexed, "id" | "root">;

/** By the hash of the tool and the ID. A second message with the same root comes after all roots had one. */
function inOrder(tool: string, items: readonly Wrong[]): Wrong[] {
  const sorted = items
    .map((item) => ({ item, key: createHash("sha256").update(`${tool} ${item.id}`).digest("hex") }))
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .map(({ item }) => item);
  const roots = new Set<string>();
  const first = new Set(
    sorted.filter(({ root }) => {
      const isNew = !roots.has(root);
      roots.add(root);
      return isNew;
    }),
  );
  return [...first, ...sorted.filter((item) => !first.has(item))];
}

/** Half from our own messages and half from other people's. If one half has too few, the other fills up. */
export function drawn(
  tool: string,
  { own, outside }: { own: readonly Wrong[]; outside: readonly Wrong[] },
  count = DRAWN,
): string[] {
  const fromOwn = Math.min(own.length, Math.max(count / 2, count - outside.length));
  return [
    ...inOrder(tool, own).slice(0, fromOwn),
    ...inOrder(tool, outside).slice(0, count - fromOwn),
  ].map(({ id }) => id);
}

/** Messages with a mistake in a field that the tool offers, by the label guide and with their sender. */
export function wrongOnOffered(index: Indexed[], outcomes: BenchOutcome[]): Indexed[] {
  return countAll(index, outcomes, { label: "guide", withSender: true })
    .filter(({ item, counted }) => counted && !isRightOnOffered(counted.outcome, item.payment))
    .map(({ item }) => item);
}
