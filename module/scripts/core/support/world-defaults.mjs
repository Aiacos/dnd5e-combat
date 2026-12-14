/**
 * §713 (#358): when a registered default changes, a world that was already using the Core must not change behaviour at its table.
 * The sign that a world is not new is the version the active GM saw (`welcomeSeen`, ui/welcome.mjs): empty at the very first `ready`
 * of a world (the welcome screen opens then, and fills it when the GM closes it), filled in every world that had been opened before.
 * That sign only holds at the first `ready` after the change, so the decision is taken once and recorded (a world setting): a brand-new
 * world, whose `welcomeSeen` is filled from its second opening on, must not be mistaken for an old one. Pure: no Foundry global.
 */

/**
 * What to do at `ready`, for the active GM, with a setting whose registered default changed.
 *  - already decided: nothing;
 *  - not decided, a value is stored (whichever): keep it, record the decision;
 *  - not decided, no value stored, the welcome screen was seen before: the world was in use, write the old default once, record;
 *  - not decided, no value stored, never seen: a world that meets the Core now, the new registered default applies, record.
 * @param {{ settled: boolean, seen: unknown, stored: unknown }} world   `settled`: the decision was taken; `seen`: the stored
 *   `welcomeSeen`; `stored`: the raw stored value of the setting (null when none).
 * @returns {{ write: boolean, settle: boolean }}
 */
export function oldDefaultStep({ settled, seen, stored }) {
  if ( settled ) return { write: false, settle: false };
  const unset = (stored === null) || (stored === undefined);
  return { write: unset && (typeof seen === "string") && (seen !== ""), settle: true };
}
