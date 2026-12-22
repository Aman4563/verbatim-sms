import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { OWNER_EMAILS } from "../scripts/authors.ts";

const ROOT = join(import.meta.dirname, "..");
const made: string[] = [];

afterEach(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true });
});

/** A new repository with one commit, inside this one's ignored folder. */
function repo(files: Record<string, string>, email = OWNER_EMAILS[0] ?? ""): string {
  mkdirSync(join(ROOT, ".cache"), { recursive: true });
  const folder = mkdtempSync(join(ROOT, ".cache", "small-repo-"));
  made.push(folder);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
  const person = ["-c", "user.name=Aman4563", "-c", `user.email=${email}`];
  const git = (...args: string[]) =>
    execFileSync("git", [...person, "-c", "commit.gpgsign=false", ...args], { cwd: folder });
  git("init", "--quiet");
  git("add", ".");
  git("commit", "--quiet", "--message", "Add files");
  return folder;
}

const run = (script: string, cwd: string) =>
  spawnSync("node", [join(ROOT, "scripts", script)], { cwd, encoding: "utf8" });

const GOOD = { "README.md": "# Example\n\nReads SMS.\n" };
const claim = ["The best", "parser"].join(" ");
const mobile = ["98765", "43210"].join("");

test("the author check reads merge commits too", () => {
  const folder = repo(GOOD);
  const as = (email: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.name=Aman4563", "-c", `user.email=${email}`, ...args], {
      cwd: folder,
      stdio: "pipe",
    });
  const owner = OWNER_EMAILS[0] ?? "";
  as(owner, "checkout", "--quiet", "-b", "side");
  as(owner, "commit", "--quiet", "--allow-empty", "--message", "Side");
  as(owner, "checkout", "--quiet", "-");
  expect(run("authors.ts", folder).status).toBe(0);
  as("other@example.com", "merge", "--quiet", "--no-ff", "--message", "Merge", "side");
  expect(run("authors.ts", folder).status).toBe(1);
});

test("labels count as unchecked until a person has checked them", () => {
  const claim = ["The labels are hand", "checked."].join("-");
  expect(run("public-text.ts", repo({ "README.md": `# Example\n\n${claim}\n` })).status).toBe(1);
});

describe("each check fails the build on a bad repository and passes a good one", () => {
  test.each([
    ["authors.ts", GOOD, "other@example.com", "other@example.com"],
    ["privacy-scan.ts", { "a.txt": `one\n${mobile}\n` }, undefined, "a.txt:2: mobile"],
    ["public-text.ts", { "README.md": `# ${claim}\n` }, undefined, "README.md:1:"],
    [
      "public-text.ts",
      { "package.json": JSON.stringify({ description: claim }) },
      undefined,
      "best",
    ],
  ])("%s", (script, files, email, message) => {
    const bad = run(script, repo(files as Record<string, string>, email));
    expect(bad.status).toBe(1);
    expect(bad.stdout).toContain(message);
    expect(bad.stdout).not.toContain(mobile);
    expect(run(script, repo(GOOD)).status).toBe(0);
  });

  test.each(["authors.ts", "privacy-scan.ts", "public-text.ts"])(
    "%s fails where there is nothing to check",
    (script) => {
      const folder = repo(GOOD);
      rmSync(join(folder, ".git"), { recursive: true });
      execFileSync("git", ["init", "--quiet"], { cwd: folder });
      rmSync(join(folder, "README.md"));
      expect(run(script, folder).status).not.toBe(0);
    },
  );
});
