/** The result of a tool on the payments of an outside set, with an interval only where one means something. */
import { clusterInterval, type Interval, intervalRows } from "../core/bootstrap.ts";
import { FEWEST_PAYMENT_ROOTS } from "./load.ts";
import type { OutsideMessage } from "./map.ts";

export interface PaymentResult {
  payments: number;
  right: number;
  roots: number;
  /** Null if the payments have fewer than 10 roots: then the counts are all that can be said. */
  interval: Interval | null;
}

/** Messages that are no payment are left aside. For a part of a set, the roots of that part count. */
export function paymentResult(items: { message: OutsideMessage; right: boolean }[]): PaymentResult {
  const payments = items.filter(({ message }) => message.gold.direction !== "none");
  const roots = new Set(payments.map(({ message }) => message.root)).size;
  const enough =
    roots >= FEWEST_PAYMENT_ROOTS && !payments.some(({ message }) => message.tooFewPayments);
  const rows = payments.map(({ message, right }) => ({ message, value: right ? 1 : 0 }));
  return {
    payments: payments.length,
    right: payments.filter(({ right }) => right).length,
    roots,
    interval: enough ? clusterInterval(intervalRows(rows, "root")) : null,
  };
}
