/**
 * What an item owes to another item of its sheet — the advancement that granted the spell, the feature that improves it, the item that casts
 * it — and that its compendium version does not have. Any check that replaces an item puts it back (`keepGranted`, called by
 * `midiReplacement`): until §885 only `phb3-items` did, and the Midi and importer replacements removed the free castings of a species.
 */
import { hasFreeCasts, keepFreeCasts } from "../../core/diagnostic/free-casts.mjs";
import { keepAdvancementEnchantments, keepCastEnchantment } from "../../core/diagnostic/phb-update.mjs";

/** Issue #297: a spell dnd5e cached on the sheet for a "cast" activity of another item (cast.mjs:118-145). */
export const isCachedSpell = item => (item.type === "spell") && !!item.getFlag("dnd5e", "cachedFor");

/**
 * §469: the advancement that granted this spell, if it gives it settings (`configuration.spell`) — found by the flag
 * `dnd5e.advancementOrigin` ("itemId.advancementId", advancement.mjs:385-391) on the spell's sheet. Null otherwise.
 */
export function spellGrantOf(item) {
  if ( item.type !== "spell" ) return null;
  const [itemId, advancementId] = String(item.getFlag("dnd5e", "advancementOrigin") ?? "").split(".");
  const grant = item.parent?.items?.get(itemId)?.advancement?.byId?.[advancementId];
  return grant?.configuration?.spell?.applySpellChanges ? grant : null;
}

/** Is this spell cast for free, by a grant found on the sheet or by what an importer wrote? Its extra activity is no difference from the book. */
export const isGrantedSpell = item => !!spellGrantOf(item) || hasFreeCasts(item._source);

/** §469: has this spell lost the free uses its advancement gives it (replacement from before the fix)? */
export function lostSpellGrant(item) {
  const uses = spellGrantOf(item)?.configuration.spell.uses;
  return !!(uses?.max && uses?.per && !item._source.system?.uses?.max);
}

/** The spell's settings on the sheet that a grant sets again: the sheet's own win when they are written. */
const SHEET_STATE = ["method", "prepared", "ability", "sourceItem"];

/**
 * @param {object} data      The replacement's data (changed in place), the sheet state already carried over.
 * @param {Item} item        The replaced item, still on its sheet.
 * @param {object} old       Its source data, cleaned.
 * @param {object} official  The compendium version's source data, untouched.
 */
export function keepGranted(data, item, old, official) {
  keepAdvancementEnchantments(data, old);   // issue #361: ModifyItem enchantments and their riders
  if ( item.type !== "spell" ) return data;
  const grant = spellGrantOf(item);
  if ( grant ) {
    // §469: reapplied as dnd5e does when it grants the spell (spell-config.mjs:78-118, called by item-grant.mjs:119).
    grant.configuration.spell.applySpellChanges(data, { ability: grant.value?.ability });
    for ( const key of SHEET_STATE ) if ( ![undefined, null, ""].includes(old.system[key]) ) data.system[key] = old.system[key];
    if ( old.system.uses?.spent !== undefined ) foundry.utils.setProperty(data, "system.uses.spent", old.system.uses.spent);
  }
  keepFreeCasts(data, old, official);
  if ( isCachedSpell(item) ) {
    // Issue #297: a spell cast by an item or a feature keeps its "Spell Changes" enchantment, refreshed from its cast activity.
    let changes;
    try { changes = item.system.linkedActivity?.getSpellChanges?.(); } catch { changes = undefined; }
    keepCastEnchantment(data, old.effects, changes);
  }
  return data;
}
