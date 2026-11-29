import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, it, expect } from "vitest";

const SRC = join(__dirname, "..", "..");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "generated" ? [] : files(p);
    return p.endsWith(".tsx") ? [p] : [];
  });
}

describe("list skeleton row count", () => {
  // A list's loading.tsx draws SKELETON_FILL_ROWS rows, then the page mounts
  // and the list's own "query pending" branch takes over. That branch drew a
  // fixed 8 or 10 rows, so the table shrank to the top of the screen and then
  // filled again when the data came - seen on staging (Received orders, My
  // products, Payouts), never locally, where the held server only ever showed
  // loading.tsx. Both states have to draw the same rows.
  it("draws the pending rows of a live list with SKELETON_FILL_ROWS, not a fixed count", () => {
    const offenders = files(SRC)
      .filter((f) => !/Skeleton[^/\\]*\.tsx$/.test(f))
      .filter((f) => /Array\.from\(\{ length: \d+ \}\)[\s\S]{0,120}Skeleton\w*Row/.test(readFileSync(f, "utf8")))
      .map((f) => relative(SRC, f).split(sep).join("/"));

    expect(offenders, `Use SKELETON_FILL_ROWS for the pending rows in:\n${offenders.join("\n")}`).toEqual([]);
  });
});
