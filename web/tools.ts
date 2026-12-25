/** The tools that run in the page, in its order. Each gets a worker of its own, so each is packed by itself. */
export interface ToolFile {
  /** From the top folder of this repository. */
  file: string;
  /** What the file exports. */
  name: string;
}

export const TOOLS: readonly ToolFile[] = [
  { file: "src/tools/transaction-sms-parser.ts", name: "transactionSmsParser" },
  { file: "src/tools/omoi.ts", name: "omoi" },
  { file: "src/tools/indian-bank.ts", name: "indianBank" },
  { file: "src/tools/smsledger.ts", name: "smsledger" },
  { file: "src/tools/naive.ts", name: "naive" },
];
