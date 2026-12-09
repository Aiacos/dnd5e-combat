/**
 * Issue #370: Concentration across a Wild Shape. Shape-shifting does not break Concentration (PHB 2024), and dnd5e copies each
 * concentration effect onto the form under the same id. But a spell's dependents (its effects on targets, its summoned
 * creatures: `flags.dnd5e.dependentOn`, read through dnd5e's dependents registry) stay keyed on the original actor's effect uuid,
 * and the revert (`Actor5e#revertOriginalForm`) syncs only HP and spell slots back. So a concentration broken in the form left its
 * effects on the targets and came back on revert, and one started in the form was lost on revert while the deletion of the form
 * actor deleted its dependents. Here the dependents follow the actor that holds the concentration. Active GM.
 */

import { MODULE_ID } from "../../constants.mjs";
import { concentrationSync } from "../../core/characters/wildshape.mjs";
import { logQuiet } from "../../quiet.mjs";

const concentrations = actor => Array.from(actor?.concentration?.effects ?? []);

/** Move every dependent of the effect `from` onto the effect `to`. */
async function repointDependents(from, to) {
  if ( !from || !to || (from.uuid === to.uuid) ) return;
  const dependents = globalThis.dnd5e?.registry?.dependents?.get(from) ?? [];
  for ( const doc of dependents ) {
    await doc.update({ "flags.dnd5e.dependentOn": to.uuid }, { [MODULE_ID]: { wildShapeSync: true } }).catch(logQuiet);
  }
}

/** After the transformation: the dependents of each concentration held through it now hang on the form's copy. */
export async function concentrationToForm(original, form) {
  if ( !original || !form || (original === form) ) return;
  const copies = new Map(concentrations(form).map(e => [e.id, e]));
  for ( const effect of concentrations(original) ) await repointDependents(effect, copies.get(effect.id));
}

/**
 * Before the revert: the original actor takes the form's concentrations — those that ended in the form are removed, those started
 * in it are copied (same id, origin moved onto the original's item), and every dependent hangs on the original's effect again.
 */
export async function concentrationToOriginal(form) {
  const original = form?.isPolymorphed ? game.actors.get(form.getFlag("dnd5e", "originalActor")) : null;
  if ( !original || (original === form) ) return;
  const held = concentrations(form);
  const { remove, add } = concentrationSync(held.map(e => e.id), concentrations(original).map(e => e.id));
  const options = { [MODULE_ID]: { wildShapeSync: true } };
  if ( remove.length ) await original.deleteEmbeddedDocuments("ActiveEffect", remove, options).catch(logQuiet);
  if ( add.length ) {
    const data = held.filter(e => add.includes(e.id)).map(e => {
      const effect = e.toObject();
      if ( effect.origin?.startsWith(`${form.uuid}.`) ) effect.origin = original.uuid + effect.origin.slice(form.uuid.length);
      return effect;
    });
    await original.createEmbeddedDocuments("ActiveEffect", data, { ...options, keepId: true }).catch(logQuiet);
  }
  for ( const effect of held ) await repointDependents(effect, original.effects.get(effect.id));
}
