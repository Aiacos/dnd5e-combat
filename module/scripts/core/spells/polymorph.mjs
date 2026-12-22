/**
 * Issue #463: Polymorph, the part that computes without Foundry. Content key `transformsOnFail: true` (Polymorph): each target that
 * fails the spell's save takes the form its caster chooses, by the item's own `transform` activity, and takes its true form back when the
 * spell ends (runtime/spells/polymorph.mjs). SRD 5.2: the form is a Beast whose Challenge Rating is at most the target's, or its level
 * if it has no Challenge Rating.
 */
import { formRefusal } from "../characters/wildshape.mjs";

const number = value => ((value === null) || (value === undefined) || (value === "") || !Number.isFinite(Number(value))) ? null : Number(value);

/** The highest Challenge Rating the target may take: its own, else its level. */
export function formLimit({ cr=null, level=null }={}) {
  return number(cr) ?? number(level) ?? 0;
}

/**
 * Why the target may not take this form, or null. dnd5e's list lets creatures without a Challenge Rating through (summoned ones).
 * @param {{cr: number|null, type: string|null}} form
 * @param {{maxCr: number, types?: string[]}} limits
 * @returns {"noCr"|"cr"|"type"|null}
 */
export function polymorphRefusal(form, { maxCr, types=[] }) {
  const cr = number(form?.cr);
  if ( cr === null ) return "noCr";
  return formRefusal({ ...form, cr }, { maxCr, types });
}

/** The targets of a finished resolution that failed the save (rolled or not) and are affected. */
export function polymorphedTargets(resolution) {
  return (resolution?.targets ?? []).filter(t => (t.save?.success === false) && !t.unaffected);
}

/** @returns {string[]} The errors of the content key. */
export function validateTransformsOnFail(entry, at) {
  return (("transformsOnFail" in entry) && (entry.transformsOnFail !== true)) ? [`${at}transformsOnFail: true or absent`] : [];
}
