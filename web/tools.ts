/** The tools that run in the page, in its order. Each gets a worker of its own, so each is packed by itself. */
export interface ToolFile {
  /** From the top folder of this repository. */
  file: string;
  /** What the file exports. */
  name: string;
  /** For a tool that reads only the messages of banks that it knows: a file whose `knows` asks it about a sender. */
  knows?: string;
}

export const TOOLS: readonly ToolFile[] = [
  { file: "src/tools/transaction-sms-parser.ts", name: "transactionSmsParser" },
  { file: "src/tools/omoi.ts", name: "omoi", knows: "web/tool/knows/omoi.ts" },
  { file: "src/tools/indian-bank.ts", name: "indianBank", knows: "web/tool/knows/indian-bank.ts" },
  { file: "src/tools/smsledger.ts", name: "smsledger", knows: "web/tool/knows/smsledger.ts" },
  { file: "src/tools/naive.ts", name: "naive" },
];
