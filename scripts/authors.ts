/**
 * Fail unless every commit carries the repository owner's identity.
 *
 * Usage: node scripts/authors.ts [git log revision arguments, default HEAD]
 *
 * Authors, co-authors and people named in lines such as "Signed-off-by" must have the owner's name and
 * email. Committers may also be
 * "GitHub <noreply@github.com>", which GitHub writes on merges made on the website.
 * Unreadable or empty history is an error, not a pass.
 */
import { execFileSync } from "node:child_process";

export const OWNER_EMAILS: readonly string[] = [
  "amanyadavmhow2@gmail.com",
  "141989801+aman4563@users.noreply.github.com",
];
// The account name, and the profile name that GitHub writes on merges made on the website.
const OWNER_NAMES: readonly string[] = ["Aman4563", "Aman Yadav"];
const FORMAT = "%H%x1f%an%x1f%ae%x1f%cn%x1f%ce%x1f%B%x1e";

// Lines at the end of a commit message that credit a person.
const TRAILER =
  /^[ \t]*((?:co-authored|co-developed|signed-off|reviewed|acked|approved|tested|reported|suggested|helped)-by):(.*)$/gim;

const isOwner = (name: string, email: string) =>
  OWNER_NAMES.includes(name) && OWNER_EMAILS.includes(email.toLowerCase());

const isWebsite = (name: string, email: string) =>
  name === "GitHub" && email.toLowerCase() === "noreply@github.com";

export function readLog(revisions: string[]): string {
  return execFileSync("git", ["log", `--format=${FORMAT}`, ...revisions, "--"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 120_000,
  });
}

/** One line per person in the log who is not the owner. */
export function authorProblems(log: string): string[] {
  const records = log.split("\x1e").filter((record) => record.trim() !== "");
  if (records.length === 0) throw new Error("git log found no commits");
  return records.flatMap((record) => {
    const fields = record.trimStart().split("\x1f");
    if (fields.length !== 6) throw new Error("unparseable git log record");
    const [sha, authorName, author, committerName, committer, message] = fields as [
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    const commit = sha.slice(0, 12);
    const found: string[] = [];
    if (!isOwner(authorName, author)) {
      found.push(`${commit}: author ${authorName} <${author}> is not the owner`);
    }
    if (!isOwner(committerName, committer) && !isWebsite(committerName, committer)) {
      found.push(`${commit}: committer ${committerName} <${committer}> is not the owner`);
    }
    for (const [, role = "", person = ""] of message.matchAll(TRAILER)) {
      const [, name = "", email = ""] = /^\s*([^<>]*?)\s*<([^<>]*)>\s*$/.exec(person) ?? [];
      if (!isOwner(name, email)) {
        found.push(`${commit}: ${role}: ${person.trim()} is not the owner`);
      }
    }
    return found;
  });
}

if (import.meta.main) {
  const revisions = process.argv.slice(2);
  const problems = authorProblems(readLog(revisions.length > 0 ? revisions : ["HEAD"]));
  for (const problem of problems) console.log(problem);
  console.error(`authors: ${problems.length} problems`);
  if (problems.length > 0) process.exitCode = 1;
}
