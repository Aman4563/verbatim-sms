/** What a failed download does: a warning that everybody sees, and no failed build. */
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { NotDownloaded, orWarn, toolSource } from "../scripts/tool-source.ts";
import { comparePacked } from "../scripts/vendor-tools.ts";

const CACHE = join(import.meta.dirname, "..", ".cache");
const made: string[] = [];
function emptyFolder(): string {
  mkdirSync(CACHE, { recursive: true });
  const path = mkdtempSync(join(CACHE, "tool-source-test-"));
  made.push(path);
  return path;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  for (const path of made.splice(0)) rmSync(path, { recursive: true });
});
const printed = () => {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line) => void lines.push(String(line)));
  return lines;
};
const failed = async () => {
  throw new NotDownloaded("503 for the archive");
};

describe("a tool's files", () => {
  test.each([
    ["the server refuses", async () => new Response("no", { status: 503 })],
    [
      "there is no network",
      async () => {
        throw new TypeError("fetch failed");
      },
    ],
    [
      "the download breaks off",
      async () =>
        new Response(new ReadableStream({ start: (stream) => stream.error(new Error("cut")) })),
    ],
  ])("not downloaded if %s", async (_, fetch) => {
    vi.stubGlobal("fetch", fetch);
    await expect(toolSource("smsledger", emptyFolder())).rejects.toThrow(NotDownloaded);
  });

  test("a file that arrives but is no archive is another error, and isn't kept", async () => {
    vi.stubGlobal("fetch", async () => new Response("not an archive"));
    const folder = emptyFolder();
    const error = await toolSource("smsledger", folder).catch((e: unknown) => e);
    expect(readdirSync(folder)).toEqual([]);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(NotDownloaded);
  });
});

describe("a warning in place of an error", () => {
  test("only for a download, and marked for GitHub", async () => {
    const lines = printed();
    vi.stubEnv("GITHUB_ACTIONS", "true");
    expect(await orWarn("smsledger: not compared", failed)).toBeNull();
    expect(lines).toEqual(["::warning::smsledger: not compared (503 for the archive)"]);
    vi.stubEnv("GITHUB_ACTIONS", "");
    expect(await orWarn("smsledger: not compared", failed)).toBeNull();
    expect(lines[1]).toBe("warning: smsledger: not compared (503 for the archive)");
    expect(await orWarn("x", async () => 5)).toBe(5);
    await expect(
      orWarn("x", async () => {
        throw new Error("a real fault");
      }),
    ).rejects.toThrow("a real fault");
  });
});

describe("the check of a packed file", () => {
  const packed = "packed";
  const recorded = createHash("sha256").update(packed).digest("hex");

  test("passes if the file, its hash and a new build agree", async () => {
    expect(await comparePacked("a", packed, recorded, async () => packed)).toBe("same");
  });

  test("warns without a download, but only if the hash is right", async () => {
    const lines = printed();
    expect(await comparePacked("a", packed, recorded, failed)).toBe("not compared");
    expect(lines).toHaveLength(1);
    expect(await comparePacked("a", "changed", recorded, failed)).toBe("differs");
    expect(await comparePacked("a", packed, "0".repeat(64), failed)).toBe("differs");
    expect(await comparePacked("a", packed, undefined, failed)).toBe("differs");
  });

  test("fails if a new build differs, or can't be made", async () => {
    expect(await comparePacked("a", packed, recorded, async () => "other")).toBe("differs");
    await expect(
      comparePacked("a", packed, recorded, async () => {
        throw new Error("no licence");
      }),
    ).rejects.toThrow("no licence");
  });
});
