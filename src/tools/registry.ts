/** Every tool that runs in JavaScript. This file must also work in a browser. */
import type { Tool } from "../core/tool.ts";
import { indianBank } from "./indian-bank.ts";
import { naive } from "./naive.ts";
import { omoi } from "./omoi.ts";
import { smsledger } from "./smsledger.ts";
import { transactionSmsParser } from "./transaction-sms-parser.ts";

export type { Tool } from "../core/tool.ts";

export const tools: Tool[] = [naive, transactionSmsParser, omoi, indianBank, smsledger];
