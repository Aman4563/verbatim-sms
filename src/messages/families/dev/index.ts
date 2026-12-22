import type { Family } from "../../build.ts";
import { ENGLISH } from "./english.ts";
import { HINDI } from "./hindi.ts";
import { HINGLISH } from "./hinglish.ts";
import { OTHER } from "./other.ts";

export const DEV_FAMILIES: Family[] = [...ENGLISH, ...HINGLISH, ...HINDI, ...OTHER];
