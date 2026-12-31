/**
 * Issue #463: Polymorph read and written in Foundry. dnd5e brings the list of creatures (its compendium browser), the transformation
 * (`Actor5e#transformInto`, with the settings of the item's `transform` activity) and the return (`Actor5e#revertOriginalForm`); what it
 * lacks is here: the limit of the target instead of the caster's, the right target without a selection, the effect that ties the form to
 * the caster's Concentration, and Concentration kept across the return of an unlinked token. Written by the active GM.
 */
import { MODULE_ID } from "../../constants.mjs";
import { formLimit, polymorphRefusal } from "../../core/spells/polymorph.mjs";
import { concentrationSync } from "../../core/characters/wildshape.mjs";
import { concreteImage, profileLimits, revertForm, shapedFrom } from "../characters/wildshape.mjs";
import { concentrationToForm } from "../characters/wildshape-concentration.mjs";
import { formWithReaches } from "../content/data-fixes.mjs";
import { logQuiet } from "../../quiet.mjs";

const FLAG = "polymorph";

/** On the spell's Concentration: the creatures that failed and whose form is still to be chosen. */
const DUE = "formDue";

/** `{ level, targets: TokenDocument[] }`, or null: nothing left to choose, the spell over or its creatures gone. */
export function dueForms(concentration) {
  const due = concentration?.getFlag(MODULE_ID, DUE);
  const targets = (due?.targets ?? []).map(uuid => fromUuidSync(uuid, { strict: false })).filter(t => t?.actor);
  return targets.length ? { level: due.level ?? 0, targets } : null;
}

/** Notes that the token's form is still to be chosen, or no longer is. */
export async function noteDueForm(concentration, token, { due, level=0 }) {
  const targets = concentration?.getFlag(MODULE_ID, DUE)?.targets ?? [];
  if ( !concentration || (targets.includes(token.uuid) === due) ) return;
  await concentration.setFlag(MODULE_ID, DUE, { level, targets: due ? [...targets, token.uuid] : targets.filter(uuid => uuid !== token.uuid) });
}

/** The `transform` activity of the item, or null. */
export const transformActivityOf = item => item?.system?.activities?.find?.(a => a.type === "transform") ?? null;

/** What the target may become: `{ maxCr, types }`. */
export function polymorphLimits(actor, activity) {
  const { cr=null, level=null } = actor?.system?.details ?? {};
  return { maxCr: formLimit({ cr, level }), types: profileLimits(activity).types };
}

/** dnd5e's list of creatures, on this client, held to the limits. The uuid chosen, or null when closed. */
export function browseForms({ maxCr, types }) {
  const additional = { cr: { max: maxCr } };
  if ( types.length ) additional.type = Object.fromEntries(types.map(t => [t, 1]));
  return dnd5e.applications.CompendiumBrowser.selectOne({ filters: { locked: { documentClass: "Actor", types: new Set(["npc"]), additional } } });
}

const formLists = () => [...foundry.applications.instances.values()].filter(app => app.rendered && (app instanceof dnd5e.applications.CompendiumBrowser)
  && (app.options.filters?.locked?.additional?.cr?.max !== undefined));

/** The list already open on this client comes to the front. */
export const raiseFormList = () => formLists().forEach(app => app.bringToFront());

/** The list open on this client for a spell that is over is closed, as if by hand. */
export const closeFormList = () => formLists().forEach(app => app.close());

/** The creature behind a uuid and why the target may not take its form: `{ source, refusal }`, or null when it is not a creature. */
export async function readForm(uuid, limits) {
  const source = await fromUuid(uuid ?? "").catch(logQuiet);
  if ( (source?.documentName !== "Actor") || (source.type !== "npc") ) return null;
  const { cr, type } = source.system.details;
  return { source, refusal: polymorphRefusal({ cr, type: type?.value ?? null }, limits) };
}

/**
 * Gives the token's creature the form, and the effect that holds it: removed (Concentration broken, spell ended or dispelled, by hand),
 * the creature takes its true form back.
 * @param {TokenDocument} token
 * @param {Actor} source
 * @param {Activity} activity                  The item's `transform` activity.
 * @param {{concentration: ActiveEffect|null, level: number}} spell
 * @returns {Promise<Actor|null>}  The transformed actor.
 */
export async function polymorphToken(token, source, activity, { concentration=null, level=0 }={}) {
  const original = token.actor;
  await original.transformInto(formWithReaches(await concreteImage(source)), activity.settings, { renderSheet: false });
  const shaped = original.isToken ? token.actor : shapedFrom(original);
  if ( !shaped?.isPolymorphed ) return null;
  // A linked creature has a new sheet: what its own Concentration sustains follows it there (an unlinked one keeps the same uuids).
  if ( !original.isToken ) await concentrationToForm(original, shaped);
  // Cast on oneself: the Concentration that counts is the form's copy.
  const holder = (concentration?.parent === original) ? (shaped.effects.get(concentration.id) ?? concentration) : concentration;
  const { item } = activity;
  await shaped.createEmbeddedDocuments("ActiveEffect", [{
    name: item.name, img: item.img, origin: item.uuid, system: { origin: { item: item.uuid } },
    flags: { [MODULE_ID]: { [FLAG]: true }, dnd5e: { spellLevel: level, ...(holder ? { dependentOn: holder.uuid } : {}) } }
  }]);
  return shaped;
}

/** Is this the effect that holds a form given by `polymorphToken`? */
export const holdsForm = effect => (effect?.parent?.documentName === "Actor") && (effect.getFlag(MODULE_ID, FLAG) === true);

/** Does this actor still stand, in a form that is not its own? (A linked form is deleted by the return, an unlinked one's token replaced.) */
export function stillShaped(actor) {
  if ( !actor?.isPolymorphed ) return false;
  return actor.isToken ? !!actor.token?.parent?.tokens.has(actor.token.id) : game.actors.has(actor.id);
}

const concentrations = actor => Array.from(actor?.concentration?.effects ?? []);

/**
 * Back to the true form. An unlinked token is replaced by dnd5e with a new one, rebuilt from what it was before the transformation: the
 * Concentration it lost under the form is removed again, and what it still sustains (effects on other creatures) hangs on the new token.
 * @returns {Promise<Actor|null>}
 */
export async function takeTrueForm(actor) {
  if ( !actor.isToken ) return (await revertForm(actor)) ?? null;
  const held = concentrations(actor).map(e => ({ id: e.id, dependents: [...(dnd5e.registry.dependents.get(e) ?? [])] }));
  const token = await actor.revertOriginalForm({ renderSheet: false });
  const back = token?.actor ?? null;
  if ( !back ) return null;
  const { remove } = concentrationSync(held.map(e => e.id), concentrations(back).map(e => e.id));
  if ( remove.length ) await back.deleteEmbeddedDocuments("ActiveEffect", remove);
  for ( const { id, dependents } of held ) {
    const effect = back.effects.get(id);
    if ( effect ) for ( const doc of dependents ) await doc.update({ "flags.dnd5e.dependentOn": effect.uuid }).catch(logQuiet);
  }
  return back;
}
