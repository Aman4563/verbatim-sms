/**
 * Every tool that is measured. To add one, add an entry here: its facts, how it is started and the files that decide
 * what it answers. The report needs no change, because it reads the facts from the results.
 */
import type { Tool } from "../core/tool.ts";
import { BANKS } from "../messages/values.ts";
import { type GuardedTool, guarded } from "../tools/guard.ts";
import { inContainer, jvmTools } from "../tools/jvm.ts";
import { tools as modelTools } from "../tools/models.ts";
import { tools } from "../tools/registry.ts";
import { ONLY_IN_REPOSITORY } from "../tools/smsledger.ts";

/** What the report says about a tool. It is written beside the results. */
export interface ToolInfo extends Omit<Tool, "read" | "load"> {
  /** Names from `BANKS` whose sender it knows. Null if it takes no sender. */
  knownBanks: string[] | null;
  /** Notes on an answer that are counted: the note, and our word for it. */
  marks?: Record<string, string>;
}

export interface Entry {
  info: ToolInfo;
  /** Must be safe against a crash and a hang, such as from `guarded`. */
  open(opts?: { silent?: boolean }): GuardedTool;
  /** Files and folders whose change makes earlier answers useless. */
  files: string[];
}

const HDFC_ICICI_SBI = ["HDFC Bank", "ICICI Bank", "State Bank of India"];
const NOT_IN_PENNYWISE = ["Bank of Maharashtra", "DCB Bank", "Karur Vysya Bank", "RBL Bank"];
/** With the ending -S or -T, whichever a tool accepts, because both are tried. Tests compare these with each tool. */
const KNOWN: Record<string, Pick<ToolInfo, "knownBanks" | "marks">> = {
  omoi: {
    knownBanks: [
      "AU Small Finance Bank",
      "Axis Bank",
      "Bank of Baroda",
      "Canara Bank",
      "Federal Bank",
      "HDFC Bank",
      "ICICI Bank",
      "IDFC FIRST Bank",
      "IndusInd Bank",
      "Kotak Mahindra Bank",
      "Punjab National Bank",
      "RBL Bank",
      "State Bank of India",
      "Union Bank of India",
      "Yes Bank",
    ],
  },
  "indian-bank": { knownBanks: HDFC_ICICI_SBI },
  smsledger: {
    knownBanks: ["Federal Bank", ...HDFC_ICICI_SBI],
    marks: { [ONLY_IN_REPOSITORY]: "repository-only" },
  },
  pennywise: {
    knownBanks: BANKS.map(({ name }) => name).filter((name) => !NOT_IN_PENNYWISE.includes(name)),
  },
  txnparse: {
    knownBanks: ["Axis Bank", ...HDFC_ICICI_SBI],
    marks: { "read with its general rules": "general-rules" },
  },
};

const infoOf = ({ read: _, load: __, ...info }: Tool): ToolInfo => ({
  knownBanks: null,
  ...info,
  ...KNOWN[info.id],
});

/** What a small model needs besides its own adapter. */
const MODEL_FILES = ["data/models.lock.json", "src/tools/models.ts", "src/tools/tagger.ts"];
const ALTSLATE_FILES = ["src/tools/altslate.ts", "src/tools/bpe.ts", ...MODEL_FILES];

/** The file of each JavaScript adapter and the packed tool that it calls, or what a small model needs. */
const FILES: Record<string, string[]> = {
  naive: ["src/tools/naive.ts"],
  "transaction-sms-parser": [
    "src/tools/transaction-sms-parser.ts",
    "src/tools/vendor/transaction-sms-parser.js",
  ],
  omoi: ["src/tools/omoi.ts", "src/tools/vendor/omoi-sms-parser.js"],
  "indian-bank": ["src/tools/indian-bank.ts", "src/tools/vendor/indian-bank-sms-parser.js"],
  smsledger: ["src/tools/smsledger.ts", "src/tools/vendor/smsledger.js"],
  altslate: ALTSLATE_FILES,
  "altslate-shrunk": [...ALTSLATE_FILES, "tools/shrink_tagger.py"],
  indicfin: ["src/tools/indicfin.ts", ...MODEL_FILES],
};

function filesOf(id: string): string[] {
  const files = FILES[id];
  if (files === undefined) throw new Error(`the files of ${id} aren't listed`);
  return files;
}

const MODELS = new URL("../tools/models.ts", import.meta.url);

export const ENTRIES: readonly Entry[] = [
  ...tools.map((tool) => ({
    info: infoOf(tool),
    open: (opts?: { silent?: boolean }) => guarded(tool, opts),
    files: filesOf(tool.id),
  })),
  ...jvmTools.map((info) => ({
    info: infoOf(info as Tool),
    open: () => inContainer(info),
    files: ["src/tools/jvm.ts", "adapters/jvm"],
  })),
  ...modelTools.map((tool) => ({
    info: infoOf(tool),
    open: (opts?: { silent?: boolean }) => guarded(tool, { module: MODELS, ...opts }),
    files: filesOf(tool.id),
  })),
];
