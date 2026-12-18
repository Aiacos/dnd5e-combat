/**
 * Spec proof lock: a spec page that is fully proved cannot silently lose a proof.
 *
 * The spec pages live in the maintainer's private notes (`prive/specs/`, not in this repo). When that folder is absent (CI, a
 * contributor's clone) the test is skipped. For each page listed in `tests/spec-proofs.json` → `locked`, every requirement row
 * must name a proof that exists: a test file and its quoted titles, a scenario in `tools/scenarios/`, or a pointer to another
 * locked page. "partial" and "engine differs" rows are allowed only when listed in `exceptions` (with the issue number for
 * "engine differs"); an exception that no longer matches its row fails. Parsing rules: `tools/spec-proofs.mjs`.
 *
 * Adding a page: one line in `locked`, plus its exceptions if any.
 * Check-only overrides (never set in CI): SPEC_LOCK_ROOT (repo whose tests/ and tools/scenarios/ are read),
 * SPEC_LOCK_SPECS (spec folder), SPEC_LOCK_PAGES (comma-separated pages to lock instead of the list).
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkPage } from "../tools/spec-proofs.mjs";

const REPO = join(import.meta.dirname, "..");
const ROOT = process.env.SPEC_LOCK_ROOT || REPO;
const SPECS = process.env.SPEC_LOCK_SPECS || join(REPO, "prive", "specs");
const CONFIG = JSON.parse(readFileSync(join(import.meta.dirname, "spec-proofs.json"), "utf8"));
const LOCKED = process.env.SPEC_LOCK_PAGES ? process.env.SPEC_LOCK_PAGES.split(",").map((s) => s.trim()) : CONFIG.locked;

if (!existsSync(SPECS)) {
  describe("spec proof lock", () => {
    it.skip("skipped: no prive/specs/ here (CI or contributor clone) — the lock runs on the maintainer's machine", () => {});
  });
} else {
  describe("spec proof lock", () => {
    it("every exception names a known kind and a reason", () => {
      const bad = [];
      for (const [page, list] of Object.entries(CONFIG.exceptions)) {
        for (const [id, ex] of Object.entries(list)) {
          if (!["partial", "engine differs"].includes(ex.kind)) bad.push(`${page} ${id}: kind "${ex.kind}" → "partial" or "engine differs"`);
          if (!ex.reason) bad.push(`${page} ${id}: no reason`);
          if (ex.kind === "engine differs" && !Number.isInteger(ex.issue)) bad.push(`${page} ${id}: "engine differs" needs its GitHub issue number`);
        }
      }
      expect(bad, bad.join("\n")).toEqual([]);
    });

    for (const page of LOCKED) {
      it(`${page}: every requirement has an existing proof`, () => {
        if (!existsSync(join(SPECS, page))) throw new Error(`${page}: page not found in ${SPECS} → fix its name in tests/spec-proofs.json`);
        const problems = checkPage(page, { root: ROOT, specs: SPECS, locked: LOCKED, exceptions: CONFIG.exceptions[page] ?? {} });
        expect(problems, `\n${problems.join("\n")}\n`).toEqual([]);
      });
    }
  });
}
