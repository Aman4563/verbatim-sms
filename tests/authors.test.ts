import { describe, expect, test } from "vitest";
import { authorProblems, OWNER_EMAILS, readLog } from "../scripts/authors.ts";

const [OWNER = ""] = OWNER_EMAILS;

function record(changes: Partial<Record<"an" | "ae" | "cn" | "ce" | "body", string>> = {}): string {
  const c = { an: "Aman4563", ae: OWNER, cn: "Aman4563", ce: OWNER, body: "Add it\n", ...changes };
  return `${["a".repeat(40), c.an, c.ae, c.cn, c.ce, c.body].join("\x1f")}\x1e\n`;
}

describe("authors", () => {
  test("the owner's commits pass", () => {
    expect(authorProblems(record() + record())).toEqual([]);
  });

  test("a merge made on the website passes", () => {
    const merge = record({ an: "Aman Yadav", cn: "GitHub", ce: "noreply@github.com" });
    expect(authorProblems(merge)).toEqual([]);
  });

  test("a foreign commit email is flagged", () => {
    const found = authorProblems(record() + record({ ae: "other@example.com" }));
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("other@example.com");
  });

  test.each([
    ["committer email", { ce: "other@example.com" }],
    ["author name", { an: "Someone Else" }],
    ["committer name", { cn: "Someone Else" }],
    ["committer name on a website merge", { cn: "Someone Else", ce: "noreply@github.com" }],
    ["website address as author", { an: "GitHub", ae: "noreply@github.com" }],
    ["co-author", { body: "Add it\n\nco-authored-by: X <x@example.com>\n" }],
    ["sign-off", { body: "Add it\n\nSigned-off-by: X <x@example.com>\n" }],
    ["reviewer", { body: "Add it\n\nreviewed-by: X <x@example.com>\n" }],
    ["co-author name", { body: `Add it\n\nCo-authored-by: Someone Else <${OWNER}>\n` }],
    ["co-author without an email", { body: "Add it\n\nCo-Authored-By: Aman4563\n" }],
  ])("a foreign %s is flagged", (_, changes) => {
    expect(authorProblems(record(changes))).toHaveLength(1);
  });

  test("the owner's own sign-off passes, and so does ordinary text", () => {
    const body = `Reviewed by hand\n\nSigned-off-by: Aman4563 <${OWNER}>\n`;
    expect(authorProblems(record({ body }))).toEqual([]);
  });

  test("the owner as co-author passes", () => {
    const body = `Add it\n\nCo-authored-by: Aman Yadav <${OWNER.toUpperCase()}>\n`;
    expect(authorProblems(record({ body }))).toEqual([]);
  });

  test("unreadable history is an error, not a pass", () => {
    expect(() => authorProblems("not a record\x1e")).toThrow("unparseable");
    expect(() => authorProblems("")).toThrow("no commits");
    expect(() => readLog(["no-such-revision"])).toThrow();
  });
});
