/**
 * The command that reads a person's own messages: nothing may leave the Mac through it. All messages here are invented.
 * The tests of the lock need macOS. Elsewhere they are skipped, and named as skipped.
 */
import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import {
  answers,
  badPlace,
  countsFile,
  linesNeeded,
  messagesIn,
  noCounts,
  openWays,
  readPrivate,
  value,
  visible,
} from "../src/private/try.ts";
import { tools } from "../src/tools/registry.ts";

const ROOT = realpathSync(join(import.meta.dirname, ".."));
const MAC = process.platform === "darwin";
if (!MAC)
  console.warn(
    "Skipped, because they need macOS: the lock, starts only when locked, and a whole session.",
  );
/** Stands for everything private in a message. It may be in the file of messages and nowhere else. */
const MARKER = "ZZPRIVATEMARKERZZ";
const MESSAGES = [
  `Rs 120.00 debited from A/c XX4321 to ${MARKER} on 01-12-26.`,
  `Your OTP is 482913 for ${MARKER}. Do not share it.\x1b]52;c;AAAA\x07`,
].join("\n\n");

const made: string[] = [];
/** A new folder, which is removed after the tests. */
function scratch(start = join(tmpdir(), "private-")): string {
  const folder = realpathSync(mkdtempSync(start));
  made.push(folder);
  return folder;
}
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

/** A file of invented messages in a folder of its own, which only its owner can read. */
function setUp(text = MESSAGES) {
  const base = scratch();
  // Short, so that the script makes its folder here and not in /tmp.
  const temporary = scratch("/tmp/t-");
  const [home, folder] = ["home", "messages"].map((name) => join(base, name));
  for (const path of [home, folder] as string[]) mkdirSync(path, { mode: 0o700 });
  const file = join(folder as string, "messages.txt");
  writeFileSync(file, text, { mode: 0o600 });
  return {
    base,
    home: home as string,
    temporary,
    file,
    counts: join(folder as string, "messages.counts.json"),
  };
}

/** Every file below a folder. */
const filesIn = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => join(entry.parentPath, entry.name));

/**
 * Runs a command in a Terminal of its own and presses a key at each question, as a person would. "K" kills the
 * program that shows the messages, like a crash.
 */
const TERMINAL = `
import fcntl, os, pty, select, signal, struct, subprocess, sys, termios, time
keys, extra, columns, rows, command = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5:]
def resize(where, columns, rows):
    fcntl.ioctl(where, termios.TIOCSWINSZ, struct.pack("HHHH", rows, columns, 0, 0))
leak = os.open(os.environ["LEAK"], os.O_WRONLY | os.O_CREAT, 0o600) if extra else None
pid, fd = pty.fork()
if pid == 0:
    if extra:
        os.dup2(leak, 5)
    resize(0, columns, rows)
    os.execv(command[0], command)
output, asked, used, end = b"", 0, 0, time.time() + 60
while time.time() < end:
    if not select.select([fd], [], [], 0.2)[0]:
        continue
    try:
        data = os.read(fd, 65536)
    except OSError:
        break
    if not data:
        break
    output += data
    count = output.count(b"[r/w/n/q] ") + output.count(b"[s/q] ")
    if count > asked and used < len(keys):
        asked = count
        if keys[used] == "B":
            resize(fd, 100, 60)
        elif keys[used] == "K":
            listed = subprocess.run(["ps", "-axo", "pid=,ppid=,command="], capture_output=True, text=True).stdout
            for line in listed.splitlines():
                child, parent, what = line.split(None, 2)
                if int(parent) == pid and "try.ts" in what:
                    os.kill(int(child), signal.SIGKILL)
        else:
            os.write(fd, keys[used].encode())
        used += 1
if time.time() >= end:
    os.killpg(pid, signal.SIGKILL)
status = os.waitpid(pid, 0)[1]
sys.stdout.buffer.write(output)
sys.exit(os.waitstatus_to_exitcode(status) % 256)
`;

interface Run {
  keys?: string;
  env?: Record<string, string>;
  /** The copy of this repository to run. */
  root?: string;
  /** Leave a file open as number 5, as a caller could. */
  leak?: string;
  /** The size of the window. */
  columns?: number;
  rows?: number;
}

function inTerminal(
  { home, temporary, file }: { home: string; temporary: string; file: string },
  { keys = "", env = {}, root = ROOT, leak, columns = 80, rows = 40 }: Run = {},
) {
  const node = join(process.execPath, "..");
  const { status, stdout } = spawnSync(
    "python3",
    [
      "-I",
      "-c",
      TERMINAL,
      keys,
      leak ? "1" : "0",
      `${columns}`,
      `${rows}`,
      join(root, "try-private"),
      file,
    ],
    {
      encoding: "utf8",
      timeout: 90_000,
      env: {
        PATH: `${node}:/usr/bin:/bin`,
        HOME: home,
        TMPDIR: temporary,
        TERM: "xterm",
        ...(leak ? { LEAK: leak } : {}),
        ...env,
      },
    },
  );
  return { status, screen: stdout };
}

/** A copy of what the command needs, so that a test can break one part of it. */
function copy(change: Record<string, (text: string) => string> = {}): string {
  const root = scratch();
  for (const part of ["try-private", "src", "web/frame"])
    cpSync(join(ROOT, part), join(root, part), { recursive: true });
  cpSync(join(ROOT, "package.json"), join(root, "package.json"));
  for (const [path, edit] of Object.entries(change)) {
    const file = join(root, path);
    const before = readFileSync(file, "utf8");
    const after = edit(before);
    if (after === before) throw new Error(`nothing changed in ${path}`);
    writeFileSync(file, after);
  }
  return root;
}

/** The last thing on the screen is that everything was wiped, also what can be scrolled back. */
const CLEARED = "\x1b[?1049l\x1b[H\x1b[2J\x1b[3J";
const afterClearing = (screen: string) => screen.slice(screen.lastIndexOf(CLEARED));

describe("the file of messages", () => {
  test("is split at blank lines", () => {
    expect(messagesIn("\ufeffone\nstill one\r\n \r\ntwo\n\n\n\nthree\n")).toEqual([
      "one\nstill one",
      "two",
      "three",
    ]);
  });

  test("can't steer the Terminal", () => {
    expect(visible("a\x1b]52;c;x\x07b\u202ec\u009b2Jd")).toBe(
      "a<U+001B>]52;c;x<U+0007>b<U+202E>c<U+009B>2Jd",
    );
    expect(visible("क्\u200dष\nx\ty")).toBe("क्\u200dष\nx y");
  });

  test("and neither can what a tool read", () => {
    const reading = { direction: "debit", amountPaise: null, accountTail: null } as const;
    const nasty = { ...reading, counterparty: "A\x1b[2J\nB", offered: ["counterparty" as const] };
    expect(value("counterparty", nasty)).toBe("A<U+001B>[2J B");
    expect(value("direction", nasty)).toBeNull();
    expect([
      ...answers("counterparty", [
        ["a", nasty],
        ["b", nasty],
      ]),
    ]).toEqual([["A<U+001B>[2J B", ["a", "b"]]]);
  });

  test.each([
    ["repo path refused", "repo", /inside this repository/],
    ["iCloud path refused", "Library/Mobile Documents/x/m.txt", /iCloud Drive/],
    ["a synced folder", "Library/CloudStorage/x/m.txt", /synced to a server/],
    ["another synced folder", "Dropbox/m.txt", /synced one/],
  ])("%s", (_name, place, why) => {
    const { home } = setUp();
    const path = place === "repo" ? join(ROOT, "docs", "m.txt") : join(home, place);
    expect(badPlace(path, home)).toMatch(why);
    expect(badPlace(path.toUpperCase(), home)).toMatch(why);
  });

  test("Desktop and Documents are refused only if iCloud keeps them", () => {
    const { home } = setUp();
    expect(badPlace(join(home, "Desktop", "m.txt"), home)).toBeUndefined();
    mkdirSync(join(home, "Library/Mobile Documents/com~apple~CloudDocs/Documents"), {
      recursive: true,
    });
    expect(badPlace(join(home, "Documents", "m.txt"), home)).toMatch(/iCloud/);
    expect(badPlace(join(home, "Desktop", "m.txt"), home)).toBeUndefined();
  });

  test("another copy of this repository is refused", () => {
    const root = copy();
    expect(badPlace(join(root, "docs", "m.txt"), scratch())).toMatch(/copy of this repository/);
  });

  test("readable by others refused, with the way to change it", () => {
    const { file, home } = setUp();
    chmodSync(file, 0o640);
    expect(() => readPrivate(file, file, home)).toThrow(`chmod 600 '${file}'`);
  });

  test("link refused: one that leads to a bad place, and a second name", () => {
    const { base, home, file } = setUp();
    const cloud = join(home, "Library", "Mobile Documents");
    mkdirSync(cloud, { recursive: true });
    writeFileSync(join(cloud, "m.txt"), "invented", { mode: 0o600 });
    symlinkSync(join(cloud, "m.txt"), join(base, "link.txt"));
    expect(() => readPrivate(join(base, "link.txt"), join(cloud, "m.txt"), home)).toThrow(/iCloud/);
    linkSync(file, join(base, "second.txt"));
    expect(() => readPrivate(file, file, home)).toThrow(/second name/);
  });

  test("a folder of iCloud is refused wherever HOME points", () => {
    const path = "/Users/somebody/Library/Mobile Documents/x/m.txt";
    expect(badPlace(path, "/var/empty")).toMatch(/iCloud Drive/);
    const other = "/Volumes/disk/Library/CloudStorage/x/m.txt";
    expect(badPlace(other, "/var/empty")).toMatch(/synced/);
  });

  test("text that isn't UTF-8 is refused", () => {
    const { file, home } = setUp();
    writeFileSync(file, Buffer.from([0x52, 0x73, 0x20, 0xff, 0xfe, 0x35]));
    expect(() => readPrivate(file, file, home)).toThrow("not plain UTF-8");
  });

  test("a sign that may be wide counts as two", () => {
    expect(linesNeeded("a".repeat(81), 80)).toBe(2);
    expect(linesNeeded(`${"漢".repeat(41)}\n\nx`, 80)).toBe(4);
  });

  test("the counts hold no text of a message", () => {
    const text = countsFile(noCounts(tools), 3, tools);
    expect(Object.keys(JSON.parse(text))).toEqual(["about", "messages", "versions", "tools"]);
    expect(text).not.toContain(MARKER);
  });
});

/** Tries to reach each way out and says how each attempt ended. */
const ATTEMPTS = `
const net = require("node:net");
const { spawnSync } = require("node:child_process");
const [port4, port6, socket, file] = process.argv.slice(1);
const report = (name, how) => console.log(name + ": " + how);
const reach = (name, where) => new Promise((done) => {
  net.connect(where)
    .setTimeout(3000, function () { report(name, "no answer"); this.destroy(); done(); })
    .on("connect", function () { report(name, "connected"); this.destroy(); done(); })
    .on("error", (error) => { report(name, error.code); done(); });
});
const inChild = 'require("node:net").connect(' + port4 + ',"127.0.0.1").on("connect",()=>{console.log("connected");process.exit()}).on("error",(e)=>console.log(e.code))';
(async () => {
  await reach("Node", { port: Number(port4), host: "127.0.0.1" });
  await reach("by name", { port: Number(port4), host: "localhost" });
  await reach("IPv6", { port: Number(port6), host: "::1" });
  await reach("local socket", { path: socket });
  await reach("internet", { port: 9, host: "192.0.2.1" });
  report("child process", spawnSync(process.execPath, ["-e", inChild], { encoding: "utf8" }).stdout.trim());
  for (const program of ["/usr/bin/open", "/usr/bin/pbcopy", "/usr/bin/osascript", "/usr/bin/curl", "/bin/sh"])
    report(program, spawnSync(program, ["-h"], { timeout: 5000 }).error?.code ?? "started");
  const fs = require("node:fs");
  for (const [name, attempt] of [
    ["a file elsewhere", () => fs.writeFileSync(file, "x")],
    ["a link as the counts", () => fs.symlinkSync("anything", process.env.COUNTS)],
    ["the Terminal by its name", () => fs.openSync("/dev/tty", "w")],
    ["a signal to another program", () => process.kill(process.ppid, 0)],
  ]) {
    try { attempt(); report(name, "done"); } catch (error) { report(name, error.code); }
  }
})();
`;

describe.skipIf(!MAC)("the lock (needs macOS)", { timeout: 90_000 }, () => {
  const listening = (where: { port: number; host: string } | { path: string }) =>
    new Promise<{ server: Server; heard: () => number }>((done) => {
      let count = 0;
      const server = createServer((socket) => {
        count += 1;
        socket.destroy();
      });
      server.listen(where, () => done({ server, heard: () => count }));
    });
  const port = ({ server }: { server: Server }) => (server.address() as { port: number }).port;

  async function attempts(locked: boolean) {
    const folder = scratch("/tmp/lock-");
    const socket = join(folder, "s");
    const all = [
      await listening({ port: 0, host: "127.0.0.1" }),
      await listening({ port: 0, host: "::1" }),
      await listening({ path: socket }),
    ] as const;
    const counts = join(folder, "counts.json");
    const node = realpathSync(process.execPath);
    const args = ["-e", ATTEMPTS, "--", `${port(all[0])}`, `${port(all[1])}`, socket];
    args.push(join(folder, "elsewhere"));
    const profile = join(ROOT, "src/private/no-network.sb");
    const sandbox = ["-D", `NODE=${node}`, "-D", `COUNTS=${counts}`, "-f", profile, node, ...args];
    const child = spawn(locked ? "/usr/bin/sandbox-exec" : node, locked ? sandbox : args, {
      env: { COUNTS: counts },
      timeout: 30_000,
    });
    let output = "";
    child.stdout.on("data", (data) => {
      output += data;
    });
    await new Promise((done) => child.on("close", done));
    const heard = all.map((one) => one.heard());
    for (const { server } of all) server.close();
    const results = Object.fromEntries(
      output
        .trim()
        .split("\n")
        .map((line) => line.split(": ")),
    );
    return { results, heard };
  }

  test("network is denied, and so is every other way out", async () => {
    const { results, heard } = await attempts(true);
    expect(Object.keys(results)).toHaveLength(15);
    for (const [way, how] of Object.entries(results))
      expect(`${way}: ${how}`).toBe(`${way}: EPERM`);
    expect(heard).toEqual([0, 0, 0]);
  });

  test("and without the lock the same attempts arrive, so they are real", async () => {
    const { results, heard } = await attempts(false);
    for (const way of ["Node", "by name", "IPv6", "local socket", "child process"])
      expect(results[way]).toBe("connected");
    for (const count of heard) expect(count).toBeGreaterThan(0);
  });

  test("without a lock the check finds every way open", async () => {
    const folder = scratch("/tmp/lock-");
    const tcp4 = await listening({ port: 0, host: "127.0.0.1" });
    const tcp6 = await listening({ port: 0, host: "::1" });
    const local = await listening({ path: join(folder, "s") });
    const open = await openWays({ folder, port4: port(tcp4), port6: port(tcp6) });
    for (const { server } of [tcp4, tcp6, local]) server.close();
    // The look-up of a name can only succeed with a network.
    expect(open.filter((way) => way !== "the look-up of a name")).toHaveLength(11);
  });

  test("the profile allows these things and no others", () => {
    const profile = readFileSync(join(ROOT, "src/private/no-network.sb"), "utf8");
    const rules = profile.split("\n").filter((line) => line.startsWith("("));
    expect(rules).toEqual([
      "(version 1)",
      "(deny default)",
      "(allow process-fork)",
      '(allow process-exec (literal (param "NODE")))',
      "(allow signal (target same-sandbox))",
      "(allow sysctl-read)",
      "(allow file-read*)",
      '(allow file-write-create (require-all (literal (param "COUNTS")) (vnode-type REGULAR-FILE)))',
      '(allow file-write-data (literal (param "COUNTS")))',
      '(allow file-ioctl (literal "/dev/tty") (regex #"^/dev/ttys[0-9]+$"))',
    ]);
  });
});

describe.skipIf(!MAC)("starts only when locked (needs macOS)", { timeout: 90_000 }, () => {
  const PROFILE = "src/private/no-network.sb";
  const added = (rule: string) => (text: string) => `${text}\n${rule}\n`;

  test.each([
    [
      "a profile that locks nothing",
      () => "(version 1)\n(allow default)\n",
      "a connection to this",
    ],
    [
      "a connection to this computer",
      added('(allow network-outbound (remote ip "localhost:*"))'),
      "a connection to this",
    ],
    [
      "a local socket",
      added('(allow network-outbound (remote unix-socket (path-regex #"/s$")))'),
      "another program's socket",
    ],
    [
      "the look-up of names",
      added('(allow network-outbound (literal "/private/var/run/mDNSResponder"))'),
      "looks up names",
    ],
    [
      "waiting for connections",
      added('(allow network-bind network-inbound (local ip "localhost:*"))'),
      "waiting for connections",
    ],
    [
      "writing elsewhere",
      added('(allow file-write* (regex #"/probe$"))'),
      "a file in another place",
    ],
    [
      "another program",
      added('(allow process-exec (literal "/usr/bin/true"))'),
      "another program \\(started",
    ],
    ["the services of macOS", added("(allow mach-lookup)"), "a service of macOS"],
  ])("with %s it refuses", (_name, edit, named) => {
    const place = setUp();
    // If the file were looked at first, the refusal would be about this.
    chmodSync(place.file, 0o644);
    const { status, screen } = inTerminal(place, { root: copy({ [PROFILE]: edit }) });
    expect(screen).toContain("Not started: the lock does not hold.");
    expect(screen).toMatch(new RegExp(named));
    expect(screen).not.toContain("chmod");
    expect(status).toBe(3);
  });

  test("with an empty profile it refuses", () => {
    const { status, screen } = inTerminal(setUp(), {
      root: copy({ [PROFILE]: () => "(version 1)\n" }),
    });
    expect(screen).not.toContain(MARKER);
    expect(status).not.toBe(0);
  });

  test("without sandbox-exec it refuses", () => {
    const root = copy({
      "src/private/run.sh": (text) =>
        text.replace("=/usr/bin/sandbox-exec", "=/nowhere/sandbox-exec"),
    });
    const { status, screen } = inTerminal(setUp(), { root });
    expect(screen).toContain("the lock is missing");
    expect(status).toBe(3);
  });

  test("what the caller left open, and settings for Node, don't get in", () => {
    const place = setUp();
    const [leak, trace] = [join(place.base, "leak"), join(place.base, "trace")];
    const hook = join(place.base, "hook.cjs");
    writeFileSync(hook, `require("node:fs").writeFileSync(${JSON.stringify(trace)}, "ran")`);
    // Writes to number 5, which the caller opened on a file. Inside, it must no longer lead there.
    const root = copy({
      "src/private/try.ts": (text) =>
        text.replace(
          "async function main(args: string[]): Promise<void> {",
          `$&\n  try { writeFileSync(5, "leak"); } catch {}`,
        ),
    });
    const env = { NODE_OPTIONS: `--require=${hook}` };
    const { screen } = inTerminal(place, { root, leak, keys: "q", env });
    expect(screen).toContain("Message 1 of 2");
    expect(readFileSync(leak, "utf8")).toBe("");
    expect(existsSync(trace)).toBe(false);
  });

  test.each([
    ["the file itself", false],
    ["its folder, from which the file took it", true],
  ])("an access list on %s is refused", (_name, onFolder) => {
    const place = setUp();
    const rule = `everyone allow read${onFolder ? ",file_inherit" : ""}`;
    const target = onFolder ? join(place.file, "..") : place.file;
    expect(spawnSync("/bin/chmod", ["+a", rule, target]).status).toBe(0);
    if (onFolder) {
      rmSync(place.file);
      writeFileSync(place.file, MESSAGES, { mode: 0o600 });
    }
    const { status, screen } = inTerminal(place);
    expect(screen).toContain(
      "an access list lets others at the file. Make it clean with: chmod -N",
    );
    expect(screen).not.toContain(MARKER);
    expect(status).toBe(3);
    expect(spawnSync("/bin/chmod", ["-N", place.file]).status).toBe(0);
    expect(inTerminal(place, { keys: "q" }).screen).toContain(MARKER);
  });

  test("without HOME it says so", () => {
    const { status, screen } = inTerminal(setUp(), { env: { HOME: "" } });
    expect(screen).toContain("HOME is not set");
    expect(status).toBe(3);
  });

  test("assistant refused", () => {
    const place = setUp();
    for (const name of ["CLAUDECODE", "CODEX_SANDBOX", "GEMINI_CLI"]) {
      const { status, screen } = inTerminal(place, { env: { [name]: "1" } });
      expect(screen).toContain("a coding assistant seems to be running this command");
      expect(screen).not.toContain(MARKER);
      expect(status).toBe(3);
    }
  });

  test("without a Terminal it refuses", () => {
    const { home, file } = setUp();
    const { status, stdout, stderr } = spawnSync(join(ROOT, "try-private"), [file], {
      encoding: "utf8",
      env: { PATH: "/usr/bin:/bin", HOME: home },
      timeout: 30_000,
    });
    expect(stderr).toContain("not a Terminal");
    expect(stdout).toBe("");
    expect(status).toBe(3);
  });
});

describe.skipIf(!MAC)("a whole session (needs macOS)", { timeout: 90_000 }, () => {
  /** Only the file of messages holds the marker. */
  const holders = (base: string) =>
    filesIn(base).filter(
      (path) => statSync(path).isFile() && readFileSync(path, "latin1").includes(MARKER),
    );

  test("shows, takes marks, clears the screen and keeps only counts", () => {
    const place = setUp();
    const { status, screen } = inTerminal(place, { keys: `rwrrr${"r".repeat(20)}` });
    expect(screen).toContain(MARKER);
    expect(screen).toContain("Your OTP is ●●●●●●");
    // The messages stand on a screen of their own, which leaves nothing to scroll back to.
    expect(screen.indexOf("\x1b[?1049h")).toBeLessThan(screen.indexOf(MARKER));
    expect(screen.indexOf("\x1b[?1049h")).toBeGreaterThanOrEqual(0);
    expect(screen).not.toContain("482913");
    expect(screen).not.toContain("\x1b]52");
    expect(screen).toContain("<U+001B>]52");
    expect(screen).toContain("Not run: two Kotlin tools");
    expect(screen).toContain("Counts say something about your messages");
    expect(afterClearing(screen)).not.toContain(MARKER);
    expect(status).toBe(0);
    const counts = JSON.parse(readFileSync(place.counts, "utf8"));
    expect(counts.messages).toBe(2);
    expect(counts.tools.naive.direction).toEqual({ right: 2, wrong: 0, notSure: 0, notRead: 0 });
    // The second message has no payment, so only its direction counts.
    expect(counts.tools.naive.amountPaise).toEqual({ right: 1, wrong: 0, notSure: 0, notRead: 0 });
    expect(counts.tools.omoi.accountTail.notRead).toBe(1);
    expect(statSync(place.counts).mode & 0o777).toBe(0o600);
    expect(filesIn(place.base).sort()).toEqual([place.file, place.counts].sort());
    expect(holders(place.base)).toEqual([place.file]);
    expect(readdirSync(place.temporary)).toEqual([]);
  });

  test.each([
    ["Ctrl-C", "r\x03", 0, "Stopped."],
    ["a crash", "rK", 137, "Stopped before the end."],
  ])("after %s the screen is cleared and nothing is kept", (_name, keys, status, words) => {
    const place = setUp();
    const run = inTerminal(place, { keys });
    expect(run.screen).toContain(MARKER);
    expect(afterClearing(run.screen)).toContain(words);
    expect(afterClearing(run.screen)).not.toContain(MARKER);
    expect(run.status).toBe(status);
    expect(filesIn(place.base)).toEqual([place.file]);
    expect(readdirSync(place.temporary)).toEqual([]);
  });

  test("an error names the number of the message and not its text", () => {
    const place = setUp();
    const root = copy({
      "src/private/try.ts": (text) =>
        text.replace(
          "for (const { tool, field, mark } of marks) {",
          `if (current === 2) throw new TypeError(item.shownText);\n      $&`,
        ),
    });
    const { status, screen } = inTerminal(place, { keys: "r".repeat(40), root });
    expect(afterClearing(screen)).toContain("Something went wrong at message 2 (TypeError)");
    expect(afterClearing(screen)).not.toContain(MARKER);
    expect(status).toBe(3);
    expect(filesIn(place.base)).toEqual([place.file]);
  });

  test("q keeps the counts of the messages that are done", () => {
    const place = setUp(`${MESSAGES}\n\nRs 5.00 debited.`);
    const { screen } = inTerminal(place, { keys: "rwrrrq" });
    expect(screen).toContain("Counts of 1 message were saved");
    expect(JSON.parse(readFileSync(place.counts, "utf8")).messages).toBe(1);
  });

  /** What was on the screen at each question. */
  const asked = (screen: string) =>
    screen
      .split("\x1b[H\x1b[2J\x1b[3J")
      .filter((part) => part.includes("[r/w/n/q] "))
      .map((part) => part.slice(0, part.indexOf("[r/w/n/q] ")).replaceAll("\r\n", "\n"));

  const EIGHT = Array.from(
    { length: 8 },
    (_, at) => `Rs ${at + 10}.00 debited from A/c XX4321 to ${MARKER} on 01-12-26.`,
  ).join("\n\n");

  test("the message stands above every question, in a window of 80 by 24", () => {
    const { screen } = inTerminal(setUp(EIGHT), { keys: "w".repeat(60), rows: 24 });
    const screens = asked(screen);
    expect(screens.length).toBeGreaterThan(16);
    for (const one of screens) {
      expect(one).toContain(`  | Rs `);
      expect(one).toContain(MARKER);
      expect(linesNeeded(one, 80)).toBeLessThanOrEqual(24);
    }
    expect(screen).not.toContain("Make this window larger");
    expect(screens[0]).toContain("couldn't read the message");
  });

  test("a window that is too small is named before the first question", () => {
    const { screen } = inTerminal(setUp(), { keys: "Bq", rows: 12 });
    const before = screen.slice(0, screen.indexOf("[r/w/n/q] "));
    expect(before).toContain(
      "Make this window larger: the longest message with its question needs",
    );
    expect(asked(screen)[0]).toContain(MARKER);
  });

  test("a message that fits no window can be left out", () => {
    const long = `Rs 7.00 debited.\n${"line\n".repeat(100)}end`;
    const place = setUp(`${long}\n\nRs 5.00 debited.`);
    const { screen } = inTerminal(place, { keys: `s${"r".repeat(20)}` });
    expect(screen).toContain("Counts of 1 message were saved");
  });

  test("what is typed before a question is there marks nothing", () => {
    const root = copy({
      "src/private/try.ts": (text) =>
        text.replace(
          "if (await typedAhead()) return",
          'process.stdin.unshift(Buffer.from("r"));\n  $&',
        ),
    });
    const place = setUp();
    inTerminal(place, { root, keys: "q" });
    expect(existsSync(place.counts)).toBe(false);
  });

  test("what a tool prints doesn't reach the Terminal", () => {
    const root = copy({
      "src/tools/naive.ts": (text) =>
        text.replace("const out = find", 'console.log("PRINTED-BY-A-TOOL");\n  $&'),
    });
    const { screen } = inTerminal(setUp(), { root, keys: "q" });
    expect(screen).not.toContain("PRINTED-BY-A-TOOL");
    expect(screen).toContain("[r/w/n/q] ");
  });

  test("a tool gets zeros in place of a password", () => {
    const root = copy({
      "src/tools/naive.ts": (text) =>
        text.replace(
          "const out = find",
          'const got = /\\d{6}/.exec(text)?.[0];\n  if (got) return { direction: "debit", amountPaise: null, accountTail: null, counterparty: "GOT".concat(got), offered: [...FIELDS] };\n  $&',
        ),
    });
    // "Wrong" each time: after "No payment" is right, there would be no question about the name.
    const { screen } = inTerminal(setUp(), { root, keys: "w".repeat(30) });
    expect(screen).toContain("GOT000000");
    expect(screen).not.toContain("482913");
  });

  test('a tool that fails is not shown as "No payment"', () => {
    const root = copy({
      "src/tools/naive.ts": (text) =>
        text.replace("const out = find", 'throw new Error("broken");\n  $&'),
    });
    const place = setUp("Your OTP is 482913. Do not share it.");
    const { screen } = inTerminal(place, { root, keys: "r" });
    expect(screen).toContain("-   [A dozen lines of our own]");
    const { naive } = JSON.parse(readFileSync(place.counts, "utf8")).tools;
    expect(naive.direction).toEqual({ right: 0, wrong: 0, notSure: 0, notRead: 1 });
  });

  test("not sure is counted as not sure", () => {
    const place = setUp("Rs 5.00 debited.");
    inTerminal(place, { keys: "n".repeat(10) });
    const { naive } = JSON.parse(readFileSync(place.counts, "utf8")).tools;
    expect(naive.direction).toEqual({ right: 0, wrong: 0, notSure: 1, notRead: 0 });
    expect(naive.amountPaise).toEqual({ right: 0, wrong: 0, notSure: 1, notRead: 0 });
  });

  test("a message that was cut is called cut", () => {
    const { screen } = inTerminal(setUp(`Rs 5.00 debited. ${"word ".repeat(500)}`), {
      keys: "q",
      rows: 60,
    });
    expect(screen).toContain("Message 1 of 1 (cut off, it is very long)");
  });

  test("counts from before are not written over", () => {
    const place = setUp();
    writeFileSync(place.counts, "before");
    const { screen, status } = inTerminal(place);
    expect(screen).toContain("there are counts from before");
    expect(screen).not.toContain(MARKER);
    expect(readFileSync(place.counts, "utf8")).toBe("before");
    expect(status).toBe(3);
  });
});
