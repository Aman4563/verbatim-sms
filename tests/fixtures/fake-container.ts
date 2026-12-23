/** Speaks like the container of adapters/jvm, and breaks when a message says so. For tests/jvm.test.ts. */
import { appendFileSync } from "node:fs";

const [log = "", ...args] = process.argv.slice(2);
appendFileSync(log, `${JSON.stringify(args)}\n`);
if (args.includes("broken")) {
  console.error("the image is missing");
  process.exit(125);
}
console.error("ready");
let read = 0;
/** Only "\n" ends a line. Our side sends one line at a time and waits for the answer. */
async function* lines(): AsyncGenerator<string> {
  let rest = "";
  for await (const part of process.stdin.setEncoding("utf8")) {
    const found = (rest + part).split("\n");
    rest = found.pop() ?? "";
    yield* found;
  }
}
for await (const line of lines()) {
  const { id, text, ...others } = JSON.parse(line) as { id: string; text: string };
  if (text === "die" || (text === "die if used" && read > 0)) process.exit(137);
  if (text === "stay silent") continue;
  read += 1;
  const say = (rest: object) => console.log(JSON.stringify({ id, tool: args.at(-1), ...rest }));
  if (text === "throw") say({ error: "threw IllegalStateException" });
  else if (text === "no json") console.log("oh dear");
  else if (text === "wrong id") console.log(JSON.stringify({ id: "x", tool: "pennywise" }));
  else {
    const amount = /^amount (.*)$/.exec(text)?.[1] ?? String(read);
    const note = text === "note" ? { note: JSON.stringify(others) } : {};
    say({
      reading: { direction: "debit", amount, accountTail: "12", counterparty: text, ...note },
    });
    if (text === "die later") process.exit(1);
  }
}
