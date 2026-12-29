/**
 * Shows what each tool reads in the messages of a file, lets a person mark it, and shows the counts once. It keeps
 * nothing: `run.sh` closes whatever else was open and starts this in the lock of `no-network.sb`, which lets no file be
 * opened for writing. Only the Terminal is left. No error quotes a message.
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
} from "node:fs";
import { connect, createServer, type NetConnectOpts } from "node:net";
import { userInfo } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { cut } from "../../web/frame/message.ts";
import { forTools, hideCode } from "../../web/frame/password.ts";
import { FIELD_NAMES, shown } from "../../web/frame/words.ts";
import { readOrFail, toolInput } from "../core/tool.ts";
import { FIELDS, type Field, type Message, type Reading } from "../core/types.ts";
import { type GuardedTool, guarded } from "../tools/guard.ts";
import { type Tool, tools } from "../tools/registry.ts";

const ROOT = join(import.meta.dirname, "..", "..");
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

/** A service of macOS that knows the names of users. Other services, such as the clipboard, are asked the same way. */
function serviceAnswers(): boolean {
  try {
    userInfo();
    return true;
  } catch {
    return false;
  }
}

export interface Targets {
  folder: string;
  port4: number;
  port6: number;
}

/**
 * Tries each way out. What is returned was not refused by the lock. Of the connections, files and programs, only
 * "not permitted" counts as refused: any other failure could be chance, such as a Mac that is offline. A name and a
 * service of macOS can only be asked whether they answer.
 */
export async function openWays({ folder, port4, port6 }: Targets): Promise<string[]> {
  const tries: [string, string][] = [
    ["a connection to this computer", await reach({ port: port4, host: "127.0.0.1" })],
    ["a connection over IPv6", await reach({ port: port6, host: "::1" })],
    ["a connection to another program's socket", await reach({ path: join(folder, "s") })],
    ["the service that looks up names", await reach({ path: "/var/run/mDNSResponder" })],
    // An address that is kept for examples. If the lock were open, nothing of a message would go there.
    ["a connection to another computer", await reach({ port: 443, host: "192.0.2.1" })],
    ["a single packet", await sendPacket(port4)],
    ["waiting for connections", await listen()],
    ["a connection from a second process", fromChild(port4)],
    ["a file in another place", writeElsewhere(folder)],
    ["another program", otherProgram()],
  ];
  const open = tries.filter(([, how]) => how !== "EPERM").map(([way, how]) => `${way} (${how})`);
  if (await nameFound("example.com")) open.push("the look-up of a name");
  if (serviceAnswers()) open.push("a service of macOS");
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
  // HOME can point elsewhere, so the folder of the user in the path counts too. The names are kept as they are
  // written, because not every disk takes capitals for small letters.
  const ofUser = /^(?:\/System\/Volumes\/Data)?\/Users\/[^/]+/i.exec(path)?.[0];
  const homes = [home, real(home), ...(ofUser === undefined ? [] : [ofUser])];
  if (inside(at, plain(real(ROOT)))) return "inside this repository, where it could get published";
  for (let folder = dirname(path); folder !== dirname(folder); folder = dirname(folder)) {
    if (there(join(folder, "src", "private", "no-network.sb")))
      return "inside a copy of this repository, where it could get published";
  }
  if (`${at}/`.includes("/library/mobile documents/"))
    return "in iCloud Drive, which sends files to Apple";
  if (`${at}/`.includes("/library/cloudstorage/")) return "in a folder that is synced to a server";
  if (at.split(sep).some((part) => SYNCED.test(part)))
    return "in a folder that looks like a synced one";
  for (const name of ["Desktop", "Documents"]) {
    for (const h of homes) {
      const cloud = join(h, "Library", "Mobile Documents", "com~apple~CloudDocs", name);
      if (inside(at, plain(join(h, name))) && there(cloud))
        return `in ${name}, which this Mac keeps in iCloud`;
    }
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
        `the file is ${why}. Move it to a folder of its own, such as ~/private-sms.noindex.`,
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

/** The counts as one screen: a line for each tool, small enough for a window of 80 by 24. */
export function table(counts: Counts, messages: number, label: (id: string) => string): string {
  const cells = (row: Record<Field, Record<Mark, number>>) =>
    FIELDS.map((field) => {
      const { right, wrong, notSure, notRead } = row[field];
      return `${right}/${wrong}/${notSure}/${notRead}`;
    });
  const rows = [
    ["", ...FIELDS.map((field) => FIELD_NAMES[field])],
    ...Object.entries(counts).map(([id, row]) => [label(id), ...cells(row)]),
  ];
  const widths = [0, 1, 2, 3, 4].map((at) => Math.max(...rows.map((row) => row[at]?.length ?? 0)));
  return [
    `${messages === 1 ? "1 message" : `${messages} messages`}. For each tool: right/wrong/not sure/not read`,
    "",
    ...rows.map((row) =>
      row
        .map((cell, at) => cell.padEnd(widths[at] ?? 0))
        .join("  ")
        .trimEnd(),
    ),
    "",
    "The counts say something about your messages, such as how many were payments.",
    "Nothing of this is saved. Write down what you want to keep, then press q.  [q] ",
  ].join("\n");
}

// The screen

const ENTER = "\x1b[?1049h\x1b[H\x1b[2J";
const NEXT = "\x1b[H\x1b[2J\x1b[3J";
const LEAVE = `${NEXT}\x1b[?1049l${NEXT}`;
const out = (text: string) => process.stdout.write(text);

/**
 * One key of those asked for, or "resize" if the window changed. Several signs at once are something pasted or an
 * arrow, and they mark nothing.
 */
function press(keys: readonly string[]): Promise<string> {
  return new Promise((done) => {
    const end = (what: string) => {
      process.stdin.off("data", take).pause();
      process.stdout.off("resize", resized);
      done(what);
    };
    const resized = () => end("resize");
    const take = (data: Buffer) => {
      const text = data.toString("utf8");
      const pressed = text.includes("\x03") ? "\x03" : text.toLowerCase();
      if (keys.includes(pressed)) end(pressed);
    };
    process.stdin.on("data", take).resume();
    process.stdout.on("resize", resized);
  });
}

/** Throws away what was typed before a question was there to see. Ctrl-C is kept. */
function typedAhead(): Promise<boolean> {
  return new Promise((done) => {
    let stop = false;
    const take = (data: Buffer) => {
      stop ||= data.includes(3);
    };
    process.stdin.on("data", take).resume();
    setTimeout(() => {
      process.stdin.off("data", take).pause();
      done(stop);
    }, 30);
  });
}

/** How many lines of a window a text takes. A sign that may be wide counts as two, so this is never too few. */
export function linesNeeded(text: string, columns: number): number {
  let lines = 0;
  for (const line of text.split("\n")) {
    let width = 0;
    for (const sign of line)
      width += sign > "\u2e7f" || /\p{Extended_Pictographic}/u.test(sign) ? 2 : 1;
    lines += Math.max(1, Math.ceil(width / columns));
  }
  return lines;
}

const size = () => ({ columns: process.stdout.columns || 80, rows: process.stdout.rows || 24 });

const NOT_HERE = `Not run: two Kotlin tools (their container would be outside the lock), two small
language models. No tool is told a sender.`;
/** The published comparison counts a message that a tool can't read as "no payment". */
const UNREAD = `"No payment" is also what a tool says that couldn't read the message, and it is
counted so, as in the published comparison.`;

/** A message as it is shown, and what each tool read in it. */
interface Item {
  heading: string;
  shownText: string;
  readings: [string, Reading][];
}

interface Question {
  field: Field;
  read: string;
  ids: string[];
  screen: string;
}

async function readMessage(text: string, heading: string, running: GuardedTool[]): Promise<Item> {
  const hidden = hideCode(cut(text));
  const message = { sender: "", text: forTools(hidden) } as Message;
  const readings: [string, Reading][] = [];
  for (const tool of running) readings.push([tool.id, await readOrFail(tool, toolInput(message))]);
  const isCut = text.length > hidden.length ? " (cut off, it is very long)" : "";
  return {
    heading: `${heading}${isCut}`,
    shownText: visible(hidden).replace(/^/gm, "  | "),
    readings,
  };
}

/** The questions about a message. Each screen holds the message, so that nothing is marked blind. */
function questionsOn(
  { heading, shownText, readings }: Item,
  label: (id: string) => string,
): Question[] {
  return FIELDS.flatMap((field) => {
    const all = [...answers(field, readings)];
    const list = all.map(([read, ids]) => `  ${read ?? "-"}   [${ids.map(label).join(", ")}]`);
    return all.flatMap(([read, ids]) => {
      if (read === null) return [];
      const screen = [
        heading,
        "",
        shownText,
        "",
        FIELD_NAMES[field],
        ...list,
        ...(field === "direction" ? [UNREAD] : []),
        "",
        "r right  w wrong  n not sure  q stop, show the counts  Ctrl-C stop at once",
        NOT_HERE,
        `${FIELD_NAMES[field]}: is "${read}" right?  [r/w/n/q] `,
      ].join("\n");
      return [{ field, read, ids, screen }];
    });
  });
}

const tooSmall = (needed: number, what: string) =>
  `Make this window larger: ${what} needs ${needed} lines, and it has ${size().rows}.
This goes away by itself. s = leave out what doesn't fit, q = stop  [s/q] `;

/**
 * Waits until the window is large enough for a screen. "fits" then, or else the key that was pressed: "s", "q" or
 * Ctrl-C.
 */
async function room(screens: readonly string[], what: string): Promise<string> {
  for (;;) {
    const { columns, rows } = size();
    const needed = Math.max(0, ...screens.map((screen) => linesNeeded(screen, columns)));
    if (needed <= rows) return "fits";
    out(`${NEXT}${tooSmall(needed, what)}`);
    const pressed = await press(["s", "q", "\x03"]);
    if (pressed !== "resize") return pressed;
  }
}

/** Shows a question and waits for its answer. "s" leaves out a message that doesn't fit. */
async function ask(screen: string, leaveOut: boolean): Promise<string> {
  if (await typedAhead()) return "\x03";
  for (;;) {
    // Somebody who chose at the start to leave out what doesn't fit isn't asked again.
    const { columns, rows } = size();
    if (leaveOut && linesNeeded(screen, columns) > rows) return "s";
    const fits = await room([screen], "this message with its question");
    if (fits !== "fits") return fits;
    out(`${NEXT}${screen}`);
    const pressed = await press(["r", "w", "n", "q", "\x03"]);
    if (pressed !== "resize") return pressed;
  }
}

/** Asks for the marks of one message. "q" stops and shows the counts of those that are done, Ctrl-C stops at once. */
async function markOne(
  item: Item,
  label: (id: string) => string,
  leaveOut: boolean,
): Promise<Marks | "s" | "q" | "\x03"> {
  const questions = questionsOn(item, label);
  const marks: Marks = [];
  let noPayment = false;
  for (const field of FIELDS) {
    for (const [read, ids] of answers(field, item.readings)) {
      let mark: Mark = "notRead";
      const question = questions.find((one) => one.field === field && one.read === read);
      if (question !== undefined) {
        const pressed = await ask(question.screen, leaveOut);
        if (pressed === "s" || pressed === "q" || pressed === "\x03") return pressed;
        mark = pressed === "r" ? "right" : pressed === "w" ? "wrong" : "notSure";
        if (field === "direction" && mark === "right" && read === "No payment") noPayment = true;
      }
      for (const tool of ids) marks.push({ tool, field, mark });
    }
    // As in the benchmark: if nothing was paid, only the direction counts.
    if (noPayment) break;
  }
  return marks;
}

/** Shows the counts until "q" is pressed. What was typed before they were there to see doesn't end it. */
async function showTable(screen: string): Promise<void> {
  if (await typedAhead()) return;
  for (;;) {
    if ((await room([screen], "the table of counts")) !== "fits") return;
    out(`${NEXT}${screen}`);
    if ((await press(["q", "\x03"])) !== "resize") return;
  }
}

async function main(args: string[]): Promise<void> {
  const [given, path, folder, port4, port6] = args;
  if (!given || !path || !folder || !port4 || !port6)
    throw new Refusal("start this with ./try-private.");
  const open = await openWays({ folder, port4: Number(port4), port6: Number(port6) });
  if (open.length > 0)
    throw new Refusal(`the lock does not hold. Not refused: ${open.join("; ")}.`);
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Refusal("this is not a Terminal.");

  const messages = messagesIn(readPrivate(given, path, process.env.HOME ?? ""));
  if (messages.length === 0) throw new Refusal("there is no message in the file.");

  const running = tools.map((tool) => guarded(tool, { silent: true }));
  const counts = noCounts(tools);
  let done = 0;
  let stopped: string | undefined;
  // The window was closed. Nobody can see or press anything any more, and the messages are still in memory.
  process.stdin.on("end", () => process.exit(3));
  process.stdin.setRawMode(true);
  out(ENTER);
  const label = (id: string) => running.find((tool) => tool.id === id)?.label ?? id;
  try {
    const items: Item[] = [];
    for (const [at, text] of messages.entries()) {
      current = at + 1;
      out(`${NEXT}Reading message ${current} of ${messages.length} ...`);
      const heading = `Message ${current} of ${messages.length}`;
      items.push(await readMessage(text, heading, running));
    }
    // Said before the first question, if one of them would not fit.
    const screens = items.flatMap((item) => questionsOn(item, label).map(({ screen }) => screen));
    current = 0;
    const first = await room(screens, "the longest message with its question");
    if (first === "q" || first === "\x03") stopped = first;
    for (const [at, item] of items.entries()) {
      if (stopped !== undefined) break;
      current = at + 1;
      const marks = await markOne(item, label, first === "s");
      if (marks === "s") continue;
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
    current = 0;
    if (stopped !== "\x03" && done > 0) await showTable(table(counts, done, label));
  } finally {
    leave();
  }
  await Promise.all(running.map((tool) => tool.close()));

  const why = stopped === "\x03" ? "Stopped. " : done === 0 ? "No message was marked. " : "";
  out(`${why}The screen was cleared. Nothing was saved.\n`);
  out("Delete your file of messages now if you don't need it any more, then close this window.\n");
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
    if (process.stdin.isRaw) leave();
    const kind = error instanceof Error ? error.name : typeof error;
    const code = (error as NodeJS.ErrnoException | null)?.code;
    const at = current > 0 ? ` at message ${current}` : "";
    out(`Something went wrong${at} (${kind}${code ? ` ${code}` : ""}). Nothing was saved.\n`);
  }
  process.exit(3);
}

if (import.meta.main) {
  process.on("uncaughtException", fail);
  process.on("unhandledRejection", fail);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => {
      leave();
      out("Stopped. The screen was cleared. Nothing was saved.\n");
      process.exit(3);
    });
  }
  await main(process.argv.slice(2)).catch(fail);
  process.exit(0);
}
