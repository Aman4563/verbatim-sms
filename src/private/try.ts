/**
 * Shows what each tool reads in the messages of a file, lets a person mark it, and keeps counts and nothing else.
 * `run.sh` starts this inside the lock of `no-network.sb`. Nothing of a message is written anywhere, and no error
 * quotes one.
 */
import { spawnSync } from "node:child_process";
import { createSocket } from "node:dgram";
import { lookup } from "node:dns";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { connect, createServer, type NetConnectOpts } from "node:net";
import { dirname, join, resolve, sep } from "node:path";
import { cut } from "../../web/frame/message.ts";
import { forTools, hideCode } from "../../web/frame/password.ts";
import { FIELD_NAMES, shown } from "../../web/frame/words.ts";
import { readOrFail, toolInput } from "../core/tool.ts";
import { FIELDS, type Field, type Message, type Reading } from "../core/types.ts";
import { type GuardedTool, guarded } from "../tools/guard.ts";
import { type Tool, tools } from "../tools/registry.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const FEW = 20;
const BIGGEST = 1_000_000;

/** Why this stops, in words that never hold a part of a message. */
export class Refusal extends Error {}

// The lock

/** How the attempt to reach something ended: "connected", or the code of the error. */
function reach(where: NetConnectOpts): Promise<string> {
  return new Promise((done) => {
    const socket = connect(where);
    const end = (how: string) => {
      socket.destroy();
      done(how);
    };
    socket.setTimeout(3000, () => end("no answer"));
    socket.on("connect", () => end("connected"));
    socket.on("error", (error: NodeJS.ErrnoException) => end(error.code ?? "failed"));
  });
}

function sendPacket(port: number): Promise<string> {
  return new Promise((done) => {
    const socket = createSocket("udp4");
    const end = (error?: NodeJS.ErrnoException | null) => {
      socket.close();
      done(error ? (error.code ?? "failed") : "sent");
    };
    socket.on("error", end);
    socket.send("check", port, "127.0.0.1", end);
  });
}

function listen(): Promise<string> {
  return new Promise((done) => {
    const server = createServer();
    server.on("error", (error: NodeJS.ErrnoException) => done(error.code ?? "failed"));
    server.listen(0, "127.0.0.1", () => server.close(() => done("listening")));
  });
}

const nameFound = (name: string): Promise<boolean> =>
  new Promise((done) => lookup(name, (error) => done(!error)));

function fromChild(port: number): string {
  const code = `require("node:net").connect(${port},"127.0.0.1").on("connect",()=>{console.log("connected");process.exit()}).on("error",(e)=>console.log(e.code))`;
  const child = spawnSync(process.execPath, ["-e", code], { encoding: "utf8", timeout: 10_000 });
  return child.stdout?.trim() || "no child";
}

function writeElsewhere(folder: string): string {
  const path = join(folder, "probe");
  try {
    closeSync(openSync(path, "wx"));
    unlinkSync(path);
    return "written";
  } catch (error) {
    return (error as NodeJS.ErrnoException).code ?? "failed";
  }
}

const otherProgram = (): string =>
  (spawnSync("/usr/bin/true", { timeout: 10_000 }).error as NodeJS.ErrnoException | undefined)
    ?.code ?? "started";

export interface Targets {
  folder: string;
  port4: number;
  port6: number;
}

/**
 * Tries each way out. What is returned was not refused by the lock. Only "not permitted" counts as refused: any
 * other failure could be chance, such as a Mac that is offline.
 */
export async function openWays({ folder, port4, port6 }: Targets): Promise<string[]> {
  const tries: [string, string][] = [
    ["a connection to this computer", await reach({ port: port4, host: "127.0.0.1" })],
    ["a connection over IPv6", await reach({ port: port6, host: "::1" })],
    ["a connection to another program's socket", await reach({ path: join(folder, "s") })],
    ["the service that looks up names", await reach({ path: "/var/run/mDNSResponder" })],
    ["a single packet", await sendPacket(port4)],
    ["waiting for connections", await listen()],
    ["a connection from a second process", fromChild(port4)],
    ["a file in another place", writeElsewhere(folder)],
    ["another program", otherProgram()],
  ];
  const open = tries.filter(([, how]) => how !== "EPERM").map(([way, how]) => `${way} (${how})`);
  if (await nameFound("example.com")) open.push("the look-up of a name");
  return open;
}

// The file

const inside = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(folder + sep);

/** As macOS sees it: the disk doesn't tell capitals apart, and one folder has two beginnings. */
const plain = (path: string): string =>
  path
    .normalize("NFC")
    .toLowerCase()
    .replace(/^\/system\/volumes\/data(?=\/)/, "");

const real = (path: string): string => {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
};

/** Whether something is there. If macOS won't say, it is taken to be there. */
function there(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ENOENT";
  }
}

const SYNCED = /^(dropbox|onedrive|google ?drive|icloud ?drive|pcloud ?drive|megasync|box sync)\b/;

/** Why messages must not be in this place, or nothing. */
export function badPlace(path: string, home: string): string | undefined {
  const at = plain(path);
  const homes = [plain(home), plain(real(home))];
  const under = (...parts: string[]) => homes.some((h) => inside(at, plain(join(h, ...parts))));
  if (inside(at, plain(real(ROOT)))) return "inside this repository, where it could get published";
  for (let folder = dirname(path); folder !== dirname(folder); folder = dirname(folder)) {
    if (there(join(folder, "src", "private", "no-network.sb")))
      return "inside a copy of this repository, where it could get published";
  }
  if (under("Library", "Mobile Documents")) return "in iCloud Drive, which sends files to Apple";
  if (under("Library", "CloudStorage")) return "in a folder that is synced to a server";
  if (at.split(sep).some((part) => SYNCED.test(part)))
    return "in a folder that looks like a synced one";
  const cloud = join(home, "Library", "Mobile Documents", "com~apple~CloudDocs");
  for (const name of ["Desktop", "Documents"]) {
    if (under(name) && there(join(cloud, name)))
      return `in ${name}, which this Mac keeps in iCloud`;
  }
  return undefined;
}

/** The text of the file, if it is a safe one. `given` is the path as typed, `path` where it really is. */
export function readPrivate(given: string, path: string, home: string): string {
  if (realpathSync.native(resolve(given)) !== path) throw new Refusal("the file has moved.");
  for (const place of [resolve(given), path]) {
    const why = badPlace(place, home);
    if (why !== undefined)
      throw new Refusal(
        `the file is ${why}. Move it to a folder of its own, such as ~/private-sms.`,
      );
  }
  const file = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = fstatSync(file);
    if (!info.isFile()) throw new Refusal("that is not a file.");
    if (info.nlink > 1)
      throw new Refusal(
        "the file has a second name somewhere else (a hard link). Make a new file.",
      );
    if ((info.mode & 0o077) !== 0)
      throw new Refusal(
        `others on this Mac can read the file. Type this, then try again:\n  chmod 600 '${path.replaceAll("'", "'\\''")}'`,
      );
    if (info.size > BIGGEST) throw new Refusal("the file is larger than 1 MB.");
    const text = readFileSync(file, "utf8");
    if (text.includes("\0") || text.includes("\ufffd"))
      throw new Refusal("the file is not plain UTF-8 text.");
    return text;
  } finally {
    closeSync(file);
  }
}

export const messagesIn = (text: string): string[] =>
  text
    .replace(/^\ufeff/, "")
    .split(/\r?\n(?:[^\S\r\n]*\r?\n)+|\r\r+/)
    .map((message) => message.trim())
    .filter((message) => message !== "");

/** Signs that steer a Terminal, or can't be seen, are shown by their number. Hindi needs the two joiners. */
export const visible = (text: string): string =>
  text
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    .replace(/(?![\n\u200c\u200d])[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, (sign) => {
      const number = (sign.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, "0");
      return `<U+${number}>`;
    });

// Marks and counts

export type Mark = "right" | "wrong" | "notSure" | "notRead";
type Counts = Record<string, Record<Field, Record<Mark, number>>>;
export type Marks = { tool: string; field: Field; mark: Mark }[];

export const noCounts = (all: readonly Tool[]): Counts =>
  Object.fromEntries(
    all.map(({ id }) => [
      id,
      Object.fromEntries(
        FIELDS.map((field) => [field, { right: 0, wrong: 0, notSure: 0, notRead: 0 }]),
      ) as Record<Field, Record<Mark, number>>,
    ]),
  );

/** What a tool read in a field, in words, or null if it gave nothing. */
export const value = (field: Field, reading: Reading): string | null => {
  if (reading.failed !== undefined || !reading.offered.includes(field)) return null;
  const text = shown(field, reading);
  return text === null ? null : visible(text).replaceAll("\n", " ");
};

/** The values that were read for a field, each with the tools that read it. */
export function answers(field: Field, readings: readonly [string, Reading][]) {
  const found = new Map<string | null, string[]>();
  for (const [tool, reading] of readings) {
    const text = value(field, reading);
    found.set(text, [...(found.get(text) ?? []), tool]);
  }
  return found;
}

export function countsFile(counts: Counts, messages: number, all: readonly Tool[]): string {
  return `${JSON.stringify(
    {
      about:
        "Counts only: no message, name, amount, bank, sender or date, and no order of messages.",
      messages,
      versions: {
        counts: 1,
        node: process.versions.node,
        tools: Object.fromEntries(all.map(({ id, version }) => [id, version])),
      },
      tools: counts,
    },
    null,
    2,
  )}\n`;
}

// The screen

const ENTER = "\x1b[?1049h\x1b[H\x1b[2J";
const NEXT = "\x1b[H\x1b[2J\x1b[3J";
const LEAVE = `${NEXT}\x1b[?1049l${NEXT}`;
const out = (text: string) => process.stdout.write(text);

/** One key. Several signs at once are something pasted or an arrow, and they mark nothing. */
function key(): Promise<string> {
  return new Promise((done) => {
    const take = (data: Buffer) => {
      const text = data.toString("utf8");
      const pressed = text.includes("\x03") ? "\x03" : text.toLowerCase();
      if (!["r", "w", "n", "q", "\x03"].includes(pressed)) return;
      process.stdin.off("data", take).pause();
      done(pressed);
    };
    process.stdin.on("data", take).resume();
  });
}

const NOT_HERE = `Not run here: the two Kotlin tools, which need a container that would run outside the lock, and the two
small language models. No sender is given to any tool, because your file has none.`;

/** Shows one message and asks for the marks. "q" stops and keeps what is done, Ctrl-C keeps nothing. */
async function markOne(
  text: string,
  heading: string,
  running: GuardedTool[],
): Promise<Marks | "q" | "\x03"> {
  const hidden = hideCode(cut(text));
  const message = { sender: "", text: forTools(hidden) } as Message;
  out(`${NEXT}Reading ${heading} ...\n`);
  const readings: [string, Reading][] = [];
  for (const tool of running) readings.push([tool.id, await readOrFail(tool, toolInput(message))]);

  const label = (id: string) => running.find((tool) => tool.id === id)?.label ?? id;
  const names = (ids: string[]) => ids.map(label).join(", ");
  out(`${NEXT}${heading}${text.length > hidden.length ? " (cut off, it is very long)" : ""}\n\n`);
  out(`${visible(hidden).replace(/^/gm, "  | ")}\n\n`);
  for (const field of FIELDS) {
    out(`${FIELD_NAMES[field]}\n`);
    for (const [read, ids] of answers(field, readings)) out(`  ${read ?? "-"}   [${names(ids)}]\n`);
  }
  out(
    `\n${NOT_HERE}\n\nr = right   w = wrong   n = not sure   q = stop and save   Ctrl-C = stop, save nothing\n\n`,
  );

  const marks: Marks = [];
  let noPayment = false;
  for (const field of FIELDS) {
    for (const [read, ids] of answers(field, readings)) {
      let mark: Mark = "notRead";
      if (read !== null) {
        out(`${FIELD_NAMES[field]}: ${read}  (${names(ids)})  [r/w/n/q] `);
        const pressed = await key();
        if (pressed === "q" || pressed === "\x03") return pressed;
        mark = pressed === "r" ? "right" : pressed === "w" ? "wrong" : "notSure";
        out(`${pressed}\n`);
        if (field === "direction" && mark === "right" && read === "No payment") noPayment = true;
      }
      for (const tool of ids) marks.push({ tool, field, mark });
    }
    // As in the benchmark: if nothing was paid, only the direction counts.
    if (noPayment) break;
  }
  return marks;
}

async function main(args: string[]): Promise<void> {
  const [given, path, countsPath, folder, port4, port6] = args;
  if (!given || !path || !countsPath || !folder || !port4 || !port6)
    throw new Refusal("start this with ./try-private.");
  const open = await openWays({ folder, port4: Number(port4), port6: Number(port6) });
  if (open.length > 0)
    throw new Refusal(`the lock does not hold. Not refused: ${open.join("; ")}.`);
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Refusal("this is not a Terminal.");

  const messages = messagesIn(readPrivate(given, path, process.env.HOME ?? ""));
  if (messages.length === 0) throw new Refusal("there is no message in the file.");
  if (countsPath !== `${path.replace(/\.txt$/, "")}.counts.json`)
    throw new Refusal("start this with ./try-private.");
  if (there(countsPath))
    throw new Refusal(`there are counts from before at ${countsPath}. Move or delete that file.`);

  const running = tools.map((tool) => guarded(tool, { silent: true }));
  const counts = noCounts(tools);
  let done = 0;
  let stopped: string | undefined;
  process.stdin.setRawMode(true);
  out(ENTER);
  try {
    for (const [at, text] of messages.entries()) {
      current = at + 1;
      const marks = await markOne(text, `Message ${current} of ${messages.length}`, running);
      if (typeof marks === "string") {
        stopped = marks;
        break;
      }
      for (const { tool, field, mark } of marks) {
        const of = counts[tool]?.[field];
        if (of) of[mark] += 1;
      }
      done += 1;
    }
  } finally {
    leave();
  }
  await Promise.all(running.map((tool) => tool.close()));

  if (stopped === "\x03" || done === 0) {
    out("Stopped. The screen was cleared. No counts were saved.\n");
    return;
  }
  writeFileSync(countsPath, countsFile(counts, done, tools), { flag: "wx", mode: 0o600 });
  out(`The screen was cleared. Counts of ${done} messages were saved to\n  ${countsPath}\n`);
  if (done < FEW)
    out(
      `With fewer than ${FEW} messages, counts say something about them. Think before you pass them on.\n`,
    );
  out("Delete your file of messages now if you don't need it any more.\n");
}

/** The number of the message at work, for errors. */
let current = 0;

function leave(): void {
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  out(LEAVE);
}

/** An error is named by its kind and the number of the message. Its own words could quote the message. */
function fail(error: unknown): never {
  if (error instanceof Refusal) {
    out(`Not started: ${error.message}\n`);
  } else {
    if (current > 0) leave();
    const kind = error instanceof Error ? error.name : typeof error;
    const code = (error as NodeJS.ErrnoException | null)?.code;
    const at = current > 0 ? ` at message ${current}` : "";
    out(`Something went wrong${at} (${kind}${code ? ` ${code}` : ""}). No counts were saved.\n`);
  }
  process.exit(3);
}

if (import.meta.main) {
  process.on("uncaughtException", fail);
  process.on("unhandledRejection", fail);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => {
      leave();
      out("Stopped. The screen was cleared. No counts were saved.\n");
      process.exit(3);
    });
  }
  await main(process.argv.slice(2)).catch(fail);
  process.exit(0);
}
