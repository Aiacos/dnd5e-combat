/**
 * Reads the Proof column of the engine's spec pages (private notes, `prive/specs/`) and checks that every proof it names exists.
 * Used by `tests/spec-proofs.test.mjs`; pure (files in, problem lines out), no Foundry.
 *
 * A requirement row is a table line `| XXX-NN | … | … | Proof |`; the last cell is the proof. In that cell:
 * - `tests/<file>` names a pure test file; every quoted text after it ("…" or « … ») up to the next citation is a test title
 *   that must appear in that file. A title shortened with "…" (or "...") is cut there: each piece must appear in the file.
 * - the word "scenario(s)" opens a list of bench scenarios: each backticked lowercase name outside parentheses, up to the next
 *   `tests/` citation or ";", must be a file `tools/scenarios/<name>.mjs` (not `to-fix/`).
 * - "see `PAGE.md`" (optionally followed by row ids) points to another page: accepted only if that page is locked too and the
 *   ids exist there, so the pointed rows are checked by the same guard.
 * - "partial:" and "**engine differs**" are allowed only for ids listed as exceptions; "none found" never is.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROW = /^\|\s*([A-Z]{3}-\d+)\s*\|/;
const SCENARIO_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Requirement rows of a page: `{ id, proof, line }` (line counted from 1). */
export function readRows(text) {
  const rows = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const m = ROW.exec(line);
    if (!m) return;
    const cells = line.trim().replace(/^\||\|$/g, "").split("|");
    rows.push({ id: m[1], proof: (cells.length >= 4 ? cells[cells.length - 1] : "").trim(), line: i + 1 });
  });
  return rows;
}

/** Splits a proof cell into what it cites: `{ tests: [{ file, titles }], scenarios, pointers: [{ page, ids }], partial, differs, issues, none }`. */
export function parseProof(cell) {
  const out = { tests: [], scenarios: [], pointers: [], issues: [], partial: /(^|\W)partial:/i.test(cell),
    differs: /\*\*engine differs\*\*/i.test(cell), none: /\bnone found\b/i.test(cell) };
  for (const m of cell.matchAll(/issue #(\d+)/g)) out.issues.push(Number(m[1]));
  for (const m of cell.matchAll(/\bsee `([A-Z][A-Z0-9-]*\.md)`((?:[ ,]+(?:and |to )?[A-Z]{3}-\d+)*)/g)) {
    out.pointers.push({ page: m[1], ids: [...m[2].matchAll(/[A-Z]{3}-\d+/g)].map((x) => x[0]) });
  }
  const token = /`([^`]+)`|"([^"]*)"|«\s*([^»]*?)\s*»|\b(scenarios?)\b|(;)|(\()|(\))/gi;
  let mode = null, test = null, depth = 0;
  for (const m of cell.matchAll(token)) {
    const [, code, dq, fq, word, semi, open, close] = m;
    if (open) depth++;
    else if (close) depth = Math.max(0, depth - 1);
    else if (semi) mode = null;
    else if (word) mode = "scenario";
    else if (code !== undefined) {
      if (code.startsWith("tests/")) { test = { file: code, titles: [] }; out.tests.push(test); mode = "test"; }
      else if (mode === "scenario" && depth === 0 && SCENARIO_NAME.test(code)) out.scenarios.push(code);
    } else if (mode === "test") test.titles.push(dq ?? fq);
  }
  return out;
}

/** Pieces of a title that must appear in the test file: the title cut at each "…" / "...". */
export function titlePieces(title) {
  return title.split(/…|\.\.\./).map((s) => s.trim()).filter(Boolean);
}

/**
 * Checks one page. `ctx` = { root (repo root: tests/ and tools/scenarios/), specs (spec folder), locked (page names),
 * exceptions ({ id: { kind: "partial" | "engine differs", issue?, reason } }) }. Returns problem lines, empty if all is well.
 */
export function checkPage(page, ctx) {
  const problems = [];
  const say = (id, what) => problems.push(`${page} ${id}: ${what}`);
  const rows = readRows(readFileSync(join(ctx.specs, page), "utf8"));
  if (!rows.length) return [`${page}: no requirement row found (| XXX-NN | … |) → check the page name or its table`];
  const seen = new Map();
  const fileText = new Map();
  const readTest = (file) => {
    if (!fileText.has(file)) fileText.set(file, existsSync(join(ctx.root, file)) ? readFileSync(join(ctx.root, file), "utf8") : null);
    return fileText.get(file);
  };
  for (const row of rows) {
    if (seen.has(row.id)) say(row.id, `id used twice (lines ${seen.get(row.id)} and ${row.line}) → give one of them a new number`);
    seen.set(row.id, row.line);
    const p = parseProof(row.proof);
    const ex = ctx.exceptions[row.id];
    if (!row.proof) { say(row.id, "Proof cell is empty → name a test or a scenario"); continue; }
    if (p.none) say(row.id, `Proof says "none found" → write the proof, or list ${row.id} as a "partial" exception with its reason`);
    if (p.partial && ex?.kind !== "partial") say(row.id, `proof is partial but ${row.id} is not in the exceptions (tests/spec-proofs.json) → finish the proof, or add it as "partial" with a reason`);
    if (p.differs && ex?.kind !== "engine differs") say(row.id, `the engine differs but ${row.id} is not in the exceptions (tests/spec-proofs.json) → add it as "engine differs" with its issue number`);
    if (p.differs && ex?.kind === "engine differs" && !p.issues.includes(ex.issue)) say(row.id, `exception names issue #${ex.issue} but the page cites ${p.issues.length ? p.issues.map((n) => `#${n}`).join(", ") : "no issue"} → make them agree`);
    if (!p.none && !p.tests.length && !p.scenarios.length && !p.pointers.length) say(row.id, "Proof names no test (`tests/…`), no scenario and no page (see `X.md`) → name the proof");
    for (const t of p.tests) {
      const text = readTest(t.file);
      if (text === null) { say(row.id, `test file \`${t.file}\` not found`); continue; }
      for (const title of t.titles) {
        const missing = titlePieces(title).filter((piece) => !text.includes(piece));
        if (missing.length) say(row.id, `title "${title}" not found in \`${t.file}\` (missing: "${missing.join('", "')}")`);
      }
    }
    for (const s of p.scenarios) {
      if (!existsSync(join(ctx.root, "tools/scenarios", `${s}.mjs`))) say(row.id, `scenario \`${s}\` not found in tools/scenarios`);
    }
    for (const ptr of p.pointers) {
      if (ptr.page === page) { for (const id of ptr.ids) if (!rows.some((r) => r.id === id)) say(row.id, `points to ${id}, which is not a row of this page`); continue; }
      if (!ctx.locked.includes(ptr.page)) { say(row.id, `points to \`${ptr.page}\`, which is not locked → lock that page too, or name the proof here`); continue; }
      const other = existsSync(join(ctx.specs, ptr.page)) ? readRows(readFileSync(join(ctx.specs, ptr.page), "utf8")).map((r) => r.id) : [];
      for (const id of ptr.ids) if (!other.includes(id)) say(row.id, `points to ${ptr.page} ${id}, which does not exist`);
    }
  }
  for (const [id, ex] of Object.entries(ctx.exceptions)) {
    const row = rows.find((r) => r.id === id);
    if (!row) { problems.push(`${page} ${id}: stale exception — the row no longer exists → remove it from tests/spec-proofs.json`); continue; }
    const p = parseProof(row.proof);
    const still = ex.kind === "partial" ? p.partial : ex.kind === "engine differs" ? p.differs : false;
    if (!still) problems.push(`${page} ${id}: stale exception "${ex.kind}" — the row no longer says so → remove it from tests/spec-proofs.json`);
  }
  return problems;
}
