/**
 * Ordre imposé (SPEC §16.59) : l'effet qui porte l'ordre sur la cible, et « Lâche » — ce que la créature tient : ses armes
 * et son bouclier équipés. Qui les pose au sol : un module voisin qui s'est proposé au hook `dnd5e-combat.dropItems`
 * (§40.3 — le moteur n'en connaît aucun) : ils tombent en tas à ses pieds et quittent sa fiche ; sans voisin, ils sont
 * seulement déséquipés (restés dans l'inventaire : « lâchés », à ramasser d'une action d'Utilisation d'un objet). Le repli
 * sur Item Piles a été retiré au §44.
 */

import { MODULE_ID } from "../../constants.mjs";
import { identifierOf } from "../content/content.mjs";
import { handsHeld } from "./hands.mjs";
import { traceOn, traceRuleOf } from "../effects/traces.mjs";
import { carriedLightEffect, setCarriedLight } from "../vision/carried-lights.mjs";

/** L'ordre qu'un acteur doit suivre : `{ effect, order, from }` (from : uuid du token du lanceur), ou null. */
export function orderOn(actor) {
  for ( const effect of actor?.effects ?? [] ) {
    const flag = effect.getFlag?.(MODULE_ID, "order");
    if ( flag?.order && !effect.disabled ) return { effect, order: flag.order, from: flag.from ?? null, done: flag.done === true };
  }
  return null;
}

/** L'effet qui porte l'ordre, à créer sur la cible. Il cesse à la fin de son prochain tour (contenu : `remove` à endOfTurn). */
export function orderEffectData({ item, activity, order, label, fromToken, message }) {
  return {
    name: game.i18n.format("DND5ECOMBAT.LabelValue", { label: item.name, value: label }),
    img: item.img,
    origin: item.uuid,
    system: { origin: { item: item.uuid, activity: activity?.uuid ?? null, message: message?.uuid ?? null } },
    flags: { [MODULE_ID]: { order: { order, from: fromToken ?? null } } }
  };
}

/**
 * Ce que la créature tient : armes et bouclier équipés — pas les armes naturelles (Coup, Morsure : type « natural »), ni la
 * Frappe à mains nues, qu'une classe pose équipée (Injonction « Lâche » ne fait pas lâcher ses poings).
 */
export function heldItemsOf(actor) {
  // §643: and what else takes a hand in the one list of what is held (adapter/spells/hands.mjs `handsHeld`) — a held focus, a lit light.
  const others = new Set(handsHeld(actor).filter(h => !h.spellWeapon && !h.grapple).map(h => h.id));
  return (actor?.items ?? []).filter(i => (i.system?.equipped === true)
    && (((i.type === "weapon") && (i.system.type?.value !== "natural") && (identifierOf(i).id !== "unarmed-strike"))
      || ((i.type === "equipment") && (i.system.type?.value === "shield"))
      || ((i.type !== "weapon") && (i.type !== "spell") && others.has(i.id))));
}

/** §643: the spell weapons in hand (Flame Blade, Produce Flame) — `{ item, trace }`. */
export function heldSpellWeaponsOf(actor) {
  return (actor?.items ?? []).filter(i => traceRuleOf(i)?.attack).map(item => ({ item, trace: traceOn(actor, item) })).filter(w => w.trace);
}

/**
 * §643: a spell weapon let go disappears — its trace ends, and the object it had made the creature put away stays away (`handedOver`:
 * nothing comes back in a hand that has just been told to open). The spell itself goes on (a concentration is kept). Resolves to names.
 */
async function letGoSpellWeapons(actor) {
  const gone = [];
  for ( const { item, trace } of heldSpellWeaponsOf(actor) ) {
    await trace.delete({ [MODULE_ID]: { handedOver: true } }).catch(() => {});   // silent: may already be deleted (another client, a cascade)
    gone.push(item.name);
  }
  return gone;
}

/**
 * §40.3 : un module voisin pose au sol ce qu'une créature lâche (Darsh Loot : un tas dans sa case). Le moteur appelle
 * `Hooks.callAll("dnd5e-combat.dropItems", takers, { token, items })` chez le MJ actif ; un module qui s'en charge pousse
 * dans `takers` une fonction `async () => boolean` — vrai : les objets ont quitté la fiche et sont au sol. La première qui
 * répond vrai l'emporte ; une erreur ou un refus laisse la suite (le simple déséquipement) faire. Sert aussi au familier qui
 * part dans sa poche dimensionnelle (§107).
 */
export async function droppedByNeighbour(token, items) {
  const takers = [];
  // §40.3 : chez le MJ actif, quand une créature lâche ce qu'elle tient (ordre « Lâche », familier qui part dans sa poche) : `(takers,
  // { token, items })`. Un module qui pose les objets au sol pousse dans `takers` une `async () => boolean` (vrai : c'est fait) ; sinon, simple déséquipement.
  Hooks.callAll(`${MODULE_ID}.dropItems`, takers, { token, items });
  for ( const take of takers ) {
    if ( typeof take !== "function" ) continue;
    try { if ( (await take()) === true ) return true; }
    catch(err) { console.warn(`${MODULE_ID} | dropped items: a neighbouring module failed`, err); }
  }
  return false;
}

/**
 * §643: `vanished` — the spell weapons let go (they disappear). A lit light that stays on the sheet is put out.
 * Lâche ce que la créature tient. Rend `{ items: [noms], pile: boolean, kept: [noms], vanished: [noms] }` — `items` : ce qui est au sol (avec un
 * voisin) ou lâché dans l'inventaire (sans) ; `kept` (§122) : avec un voisin, ce qui est resté sur la fiche (l'attaque d'une
 * créature, que Butin et commerce ne pose pas au sol), déséquipé.
 * @param {TokenDocument} token
 */
export async function dropHeld(token) {
  const actor = token?.actor;
  // Read before the spell weapons go: an object put away for one of them is not held, whatever comes back in hand afterwards.
  const held = heldItemsOf(actor);
  const vanished = await letGoSpellWeapons(actor);
  if ( !held.length ) return { items: [], pile: false, kept: [], vanished };
  const names = held.map(i => i.name);
  // Au sol, l'objet porte le nom de sa version « équipement » (dnd5e `gearPresentationData`, physical-item.mjs:413 : « Dague »
  // plutôt que la « Dague ombrale » du Familier vampire), comme la fiche PNJ de dnd5e l'affiche.
  const gearName = i => i.system?.gearPresentationData?.()?.name ?? i.name;
  if ( await droppedByNeighbour(token, held) ) {
    const stayed = held.filter(i => actor.items.has(i.id));
    const stillHeld = stayed.filter(i => actor.items.get(i.id)?.system?.equipped);
    if ( stillHeld.length ) await actor.updateEmbeddedDocuments("Item", stillHeld.map(i => ({ _id: i.id, "system.equipped": false })));
    for ( const i of stayed ) if ( carriedLightEffect(i) ) await setCarriedLight(i, false);
    return { items: held.filter(i => !actor.items.has(i.id)).map(gearName), pile: true, kept: stayed.map(i => i.name), vanished };
  }
  for ( const i of held ) if ( carriedLightEffect(i) ) await setCarriedLight(i, false);
  await actor.updateEmbeddedDocuments("Item", held.map(i => ({ _id: i.id, "system.equipped": false })));
  return { items: names, pile: false, kept: [], vanished };
}
