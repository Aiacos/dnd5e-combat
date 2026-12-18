/**
 * Heroes of Faerun F5, brick 1: a reduction of one's own damage paid with a spell slot (`reduce.slot`) — Song of Defense (5 × the slot's
 * level), Backlash (the spell itself, cast with its Reaction: dice by the slot's level). One button per slot level the creature still
 * has, from a minimum; `@level` in the formula is the chosen level. A follow-up (`then`) may use another activity of the item, at the
 * same level, against the creature that dealt the damage.
 * Pure: reads dnd5e's `system.spells` (`spell1`…`spell9`, and `pact` with its own `level`).
 */

import { isId, isObject } from "../content/shared.mjs";
import { unknownFacts } from "../engine/triggers.mjs";

/**
 * The slots the creature can spend, one per level from `min`, lowest first. At a level with both a spell slot and a Pact Magic slot,
 * the spell slot is offered (the pact slot comes back on a Short Rest).
 * @param {Record<string, {value?: number, level?: number}>|null} spells   dnd5e `system.spells`.
 * @param {number} min   The lowest slot level that may pay.
 * @returns {{key: string, level: number, left: number}[]}
 */
export function slotChoices(spells, min=1) {
  const byLevel = new Map();
  for ( const [key, slot] of Object.entries(spells ?? {}) ) {
    const level = (key === "pact") ? Number(slot?.level) : Number(/^spell(\d)$/.exec(key)?.[1]);
    const left = Number(slot?.value) || 0;
    if ( !Number.isInteger(level) || (level < Math.max(1, min)) || !(left > 0) ) continue;
    const known = byLevel.get(level);
    if ( !known || (known.key === "pact") ) byLevel.set(level, { key, level, left });
  }
  return [...byLevel.values()].sort((a, b) => a.level - b.level);
}

/** The formula at the chosen slot level: `@level` becomes the number (`"(@level)d6"` → `"(5)d6"`). */
export function atSlotLevel(formula, level) {
  return String(formula ?? "").replace(/@level\b/g, String(Number(level) || 0));
}

/**
 * Validation of `slot` and `then` on a `reduce` step (core/content/steps.mjs). `slot`: `{ min: 1–9, cast?: activity id }` — with `cast`,
 * the slot is spent by casting that activity of the item (a spell); without it, the Core spends the slot itself. `then`: `{ activity,
 * target: "source", ask: true, if? }`, only with `slot`.
 * @returns {string[]}
 */
export function slotStepErrors(step, at, facts) {
  const errors = [];
  if ( ("slot" in step) || ("then" in step) ) {
    if ( (typeof step.formula !== "string") || !step.formula.trim() ) errors.push(`${at}.slot: a "reduce" step with a formula`);
  }
  if ( "slot" in step ) {
    const s = step.slot;
    if ( !isObject(s) || !Number.isInteger(s.min) || (s.min < 1) || (s.min > 9) ) errors.push(`${at}.slot.min: a slot level from 1 to 9`);
    else {
      if ( ("cast" in s) && !isId(s.cast) ) errors.push(`${at}.slot.cast: activity id (16 characters)`);
      const extra = Object.keys(s).filter(k => !["min", "cast"].includes(k));
      if ( extra.length ) errors.push(`${at}.slot: unknown key ${extra.join(", ")} (min, cast)`);
    }
  }
  if ( "then" in step ) {
    const t = step.then;
    if ( !("slot" in step) ) errors.push(`${at}.then: requires slot`);
    if ( !isObject(t) || !isId(t.activity) || (t.target !== "source") || (t.ask !== true) ) errors.push(`${at}.then: { activity: id, target: "source", ask: true, if? }`);
    else {
      for ( const key of unknownFacts(t.if ?? null, facts) ) errors.push(`${at}.then.if: unknown fact "${key}"`);
      const extra = Object.keys(t).filter(k => !["activity", "target", "ask", "if"].includes(k));
      if ( extra.length ) errors.push(`${at}.then: unknown key ${extra.join(", ")}`);
    }
  }
  return errors;
}
