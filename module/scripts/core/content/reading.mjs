/**
 * What an item's text asks for and no layer covers: the verdict on an item (core/content/verdict.mjs: what the engine READS)
 * set beside a reading of its text (core/text/spell-text.mjs: what the text ASKS). A derived view, computed on demand only — never
 * in `contentOf`, never in play.
 *
 * Pure.
 */

/**
 * `automated`: everything the reader understood is resolved (by dnd5e's data or by a rule the engine reads).
 * `partial`: something is resolved, and something the text asks for is not (a mechanic with no rule yet, or with no brick).
 * `notAutomated`: nothing is resolved and the text asks for something.
 * `nothingRead`: the reader understood nothing in the text — no claim either way.
 */
export const READING_STATUSES = Object.freeze(["automated", "partial", "notAutomated", "nothingRead"]);

/**
 * @param {ReturnType<import("./verdict.mjs").verdictFrom>|null} verdict   the item's verdict
 * @param {ReturnType<import("../text/spell-text.mjs").readText>|null} reading  a reading of its text (made with the item's
 *        activities, effects and merged entry, so that each mechanic says whether data or a rule covers it)
 * @returns {{
 *   status: "automated"|"partial"|"notAutomated"|"nothingRead",
 *   covered: object[], proposals: object[], engineOnly: object[], noBrick: object[], native: object[],
 *   unread: object[], language: object|null, fingerprint: string, warnings: object[]
 * }}
 *   `covered`: mechanics the item's data or a rule already resolves. `proposals`: a recipe can write them and nothing covers
 *   them yet. `engineOnly`: the engine has a key for them, no recipe — to be written by hand or asked for. `noBrick`: nothing in
 *   the engine. `native`: statements dnd5e's data holds that the item does not carry yet. `unread`: sentences not understood.
 */
export function readingVerdict(verdict, reading) {
  const mechanics = reading?.mechanics ?? [];
  const covered = mechanics.filter(m => m.covered);
  const open = mechanics.filter(m => !m.covered);
  const proposals = open.filter(m => m.support === "recipe");
  const engineOnly = open.filter(m => m.support === "engine");
  const noBrick = open.filter(m => m.support === "none");
  const native = open.filter(m => m.support === "native");
  const resolved = covered.length > 0 || ["rules", "engine", "data"].includes(verdict?.status);
  const asks = proposals.length + engineOnly.length + noBrick.length;
  let status = "nothingRead";
  if ( mechanics.length ) status = asks ? (resolved ? "partial" : "notAutomated") : "automated";
  return { status, covered, proposals, engineOnly, noBrick, native, unread: reading?.unread ?? [], language: reading?.language ?? null,
    fingerprint: reading?.fingerprint ?? "", warnings: reading?.warnings ?? [] };
}
