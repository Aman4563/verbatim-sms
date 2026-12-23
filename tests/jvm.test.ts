/**
 * Our side of the container with the two Kotlin tools, without Docker. A small script takes its place.
 * What the real container does is in tests/docker/jvm.test.ts.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import lock from "../data/sources.lock.json" with { type: "json" };
import { readBothWays, SetupError, type ToolInput } from "../src/core/tool.ts";
import { FIELDS, type Message } from "../src/core/types.ts";
import { dockerArguments, inContainer, jvmTools } from "../src/tools/jvm.ts";
import { tools } from "../src/tools/registry.ts";

const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const cache = join(import.meta.dirname, "..", ".cache");
const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const done of cleanup.splice(0).reverse()) await done();
});

function fake({ limitMs = 5000, extra = [] as string[] } = {}) {
  mkdirSync(cache, { recursive: true });
  const folder = mkdtempSync(join(cache, "jvm-test-"));
  cleanup.push(() => rmSync(folder, { recursive: true }));
  const log = join(folder, "starts");
  const script = join(import.meta.dirname, "fixtures", "fake-container.ts");
  const [info] = jvmTools;
  if (info === undefined) throw new Error("no tools");
  const command = [process.execPath, script, log, ...extra];
  const tool = inContainer(info, { command, limitMs });
  cleanup.push(() => tool.close());
  return {
    tool,
    read: (text: string) => tool.read({ sender: null, text } as ToolInput),
    /** From now on no container starts any more. */
    broken: () => command.push("broken"),
    starts: () => readFileSync(log, "utf8").trim().split("\n").length,
  };
}

describe("one container and many messages", () => {
  test("each gets its own answer, in order", async () => {
    const { read, starts } = fake();
    const texts = Array.from({ length: 50 }, (_, i) => `message ${i}`);
    const readings = await Promise.all(texts.map(read));
    expect(readings.map(({ counterparty }) => counterparty)).toEqual(texts);
    expect(readings.map(({ amountPaise }) => amountPaise)).toEqual(
      texts.map((_, i) => 100 * (i + 1)),
    );
    expect(starts()).toBe(1);
  });

  test("a container that dies costs only the message that kills it", async () => {
    const { read } = fake();
    const seen = [];
    for (const text of ["a", "die", "b", "c"]) seen.push((await read(text)).failed);
    expect(seen).toEqual([undefined, "crashed", undefined, undefined]);
  });

  test("if it dies on account of an earlier message, the present one is read in a new container", async () => {
    const { read, starts } = fake();
    await read("a");
    expect(await read("die if used")).toMatchObject({ direction: "debit" });
    expect(starts()).toBe(2);
    await read("die later");
    expect((await read("b")).failed).toBeUndefined();
  });

  test("a container that stays silent is stopped, and the next message is read", async () => {
    const { read } = fake({ limitMs: 300 });
    expect((await read("stay silent")).failed).toBe("gave no answer in 0.3 seconds");
    expect((await read("a")).failed).toBeUndefined();
  });

  test("a message that threw in the container is a failure, with its reason only", async () => {
    const { read } = fake();
    expect(await read("throw")).toEqual({
      direction: "none",
      amountPaise: null,
      accountTail: null,
      counterparty: null,
      offered: [...FIELDS],
      failed: "threw IllegalStateException",
    });
  });
});

describe("our own mistakes stop the run and never count against the tool", () => {
  const both = (tool: ReturnType<typeof inContainer>, text: string) =>
    readBothWays(tool, { sender: "VM-HDFCBK-T", text } as Message);
  test.each([
    ["a container that doesn't start", ["broken"], "a", "the image is missing"],
    ["an answer to another message", [], "wrong id", "another message"],
    ["an answer that isn't JSON", [], "no json", "not in JSON"],
  ])("%s", async (_, extra, text, reason) => {
    const reading = both(fake({ extra }).tool, text);
    await expect(reading).rejects.toThrow(reason);
    await expect(reading).rejects.toBeInstanceOf(SetupError);
  });
  test("Docker isn't there", async () => {
    const [info] = jvmTools;
    if (info === undefined) throw new Error("no tools");
    const tool = inContainer(info, { command: [join(cache, "no-such-program")] });
    await expect(both(tool, "a")).rejects.toBeInstanceOf(SetupError);
  });
  test("Docker stops in the middle of a run", async () => {
    const { tool, broken } = fake();
    expect((await both(tool, "a")).withSender.failed).toBeUndefined();
    broken();
    await expect(both(tool, "die")).rejects.toBeInstanceOf(SetupError);
  });
});

test("an unusual line break in an answer doesn't end the line", async () => {
  const { read } = fake();
  for (const text of ["a\u2028b", "a\u2029b", "a\u0085b", "a\nb"])
    expect((await read(text)).counterparty).toBe(text);
});

test("amounts come as text, and are never rounded", async () => {
  const { read } = fake();
  const amount = async (text: string) => (await read(`amount ${text}`)).amountPaise;
  expect(await amount("1.1")).toBe(110);
  expect(await amount("1234567.89")).toBe(123456789);
  // Not an amount in paise, so it counts as wrong.
  for (const odd of ["-5", "0.001", "1E+3"]) expect(await amount(odd)).toBeNaN();
});

test("the container gets no sender as null, and nothing but the sender and the text", async () => {
  const { withSender, withoutSender } = await readBothWays(fake().tool, {
    sender: "VM-HDFCBK-T",
    text: "note",
  } as Message);
  // The stand-in sends back what else it got, as a note.
  expect(withSender.note).toBe('{"sender":"VM-HDFCBK-T"}');
  expect(withoutSender.note).toBe('{"sender":null}');
});

test("the container is locked down", () => {
  const args = dockerArguments("txnparse", "an-image").join(" ");
  for (const part of [
    "--rm",
    "--network none",
    "--read-only",
    "--memory 2g --memory-swap 2g",
    "--cap-drop ALL",
    "--security-opt no-new-privileges",
    "--user 65532:65532",
    "--pids-limit 256",
    "--ipc none",
    // Without this Docker would keep a copy of every answer on disk.
    "--log-driver none",
    "--label verbatim-sms",
  ])
    expect(args).toContain(part);
  expect(args).toMatch(/ an-image txnparse$/);
  expect(args).not.toMatch(/--volume|-v |--mount|--privileged|--env|-e /);
});

describe("what is pinned", () => {
  const dockerfile = file("adapters/jvm/Dockerfile");
  test.each(jvmTools)("$label: the revision in the lock file is the one that is built", (tool) => {
    const source = lock.sources.find(({ name }) => name === tool.label);
    if (source === undefined) throw new Error(`${tool.label} isn't in the lock file`);
    expect(dockerfile).toContain(`${source.url}.git ${source.revision} `);
    expect(tool.version).toContain(`(${source.revision.slice(0, 8)})`);
    expect(tool.licence).toBe(source.licence);
    // Neither is for the page: one can't run there, and the other's licence must not reach it.
    expect(tool.hostable).toBe(false);
  });
  test("every image has a digest", () => {
    const images = [...dockerfile.matchAll(/^FROM (\S+)/gm)].map(([, image = ""]) => image);
    const stages = [...dockerfile.matchAll(/ AS (\S+)$/gm)].map(([, name]) => name);
    expect(images.length).toBeGreaterThan(1);
    for (const image of images)
      if (image !== "scratch" && !stages.includes(image))
        expect(image).toMatch(/@sha256:[0-9a-f]{64}$/);
  });
  test("the build compares the revision and the hash of the source, and stops if one is wrong", () => {
    const script = file("adapters/jvm/fetch.sh");
    expect(script).toMatch(/^set -eu$/m);
    expect(script).toMatch(/^\[ "\$\(git rev-parse HEAD\)" = "\$revision" \]$/m);
    expect(script).toMatch(/^\[ "\$actual" = "\$expected" \] \|\| \{ .*; exit 1; \}$/m);
  });
  test("the image holds the three licences", () => {
    const image = dockerfile.slice(dockerfile.lastIndexOf("\nFROM "));
    expect(image).toMatch(/^COPY --from=sources \/pennywise\/LICENSE \/licences\/PennyWise$/m);
    expect(image).toMatch(/^COPY --from=sources \/txnparse\/LICENSE \/licences\/txnparse$/m);
    expect(image).toMatch(/^COPY LICENSE \/licences\/runner$/m);
  });
  test("every package that a build downloads is compared with a SHA-256", () => {
    for (const name of ["parser-core", "txnparse", "runner"]) {
      const list = file(`adapters/jvm/verification/${name}.xml`);
      // Without the file in its place Gradle compares nothing.
      const stage = dockerfile
        .split(/^(?=FROM )/m)
        .find((part) => / AS (\S+)/.exec(part)?.[1] === name);
      expect(stage).toMatch(
        new RegExp(
          `^COPY verification/${name}\\.xml gradle/verification-metadata\\.xml$[^]*^RUN gradle `,
          "m",
        ),
      );
      expect(list).toContain("<verify-metadata>true</verify-metadata>");
      expect(list).toMatch(/<sha256 value="[0-9a-f]{64}"/);
      expect(list).not.toMatch(/<trust |<ignored-key|<sha1|<md5/);
    }
  });
});

test("the runner keeps its own licence, and nothing outside its folder uses its code", () => {
  expect(file("adapters/jvm/LICENSE")).toContain("GNU AFFERO GENERAL PUBLIC LICENSE");
  const files = execFileSync("git", ["ls-files"], { encoding: "utf8" }).trim().split("\n");
  const kotlin = files.filter((path) => /\.(kt|kts|java|jar|class)$/.test(path));
  expect(kotlin.length).toBeGreaterThan(0);
  for (const path of kotlin) {
    expect(path).toMatch(/^adapters\/jvm\//);
    if (path.endsWith(".kt"))
      expect(file(path)).toMatch(/^\/\/ SPDX-License-Identifier: AGPL-3\.0-only\n/);
  }
  // The page takes its tools from the registry.
  const ids = tools.map(({ id }) => id);
  for (const { id } of jvmTools) expect(ids).not.toContain(id);
});
