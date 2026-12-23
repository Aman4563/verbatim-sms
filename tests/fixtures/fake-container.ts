/** Speaks like the container of adapters/jvm, and breaks when a message says so. For tests/jvm.test.ts. */
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const [log = "", ...args] = process.argv.slice(2);
appendFileSync(log, `${JSON.stringify(args)}\n`);
if (args.includes("broken")) {
  console.error("the image is missing");
  process.exit(125);
}
console.error("ready");
let read = 0;
for await (const line of createInterface({ input: process.stdin })) {
  const { id, text } = JSON.parse(line) as { id: string; text: string };
  if (text === "die" || (text === "die if used" && read > 0)) process.exit(137);
  if (text === "stay silent") continue;
  read += 1;
  const say = (rest: object) => console.log(JSON.stringify({ id, tool: args.at(-1), ...rest }));
  if (text === "throw") say({ error: "threw IllegalStateException" });
  else if (text === "wrong id") console.log(JSON.stringify({ id: "x", tool: "pennywise" }));
  else {
    const amount = /^amount (.*)$/.exec(text)?.[1] ?? String(read);
    const note = text === "note" ? { note: "a note" } : {};
    say({
      reading: { direction: "debit", amount, accountTail: "12", counterparty: text, ...note },
    });
    if (text === "die later") process.exit(1);
  }
}
