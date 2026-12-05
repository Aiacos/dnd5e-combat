/**
 * §409 (issue #44, lot 2) : ce que la créature tient en main pour incanter, et le refus « pas de main libre » d'un sort à composante
 * somatique (règle pure : core/hands.mjs).
 *
 * En main : ce qui est **équipé** (darsh-dnd-ui équipe le jeu d'armes en main) — armes (hors armes naturelles et mains nues), boucliers,
 * sources de lumière allumées, focaliseurs tenus. Un focaliseur est une arme à la propriété « Focaliseur » (`foc`, dnd5e config.mjs :
 * le Bâton) ou un objet reconnu par dnd5e comme focaliseur (`CONFIG.DND5E.focusTypes`, par l'id de son document de compendium : cristal,
 * orbe, baguette, branche de gui…). L'amulette et l'emblème se portent : ils ne prennent pas de main.
 */

import { MODULE_ID } from "../constants.mjs";
import { contentOf, identifierOf } from "./content.mjs";
import { carriedLightOf, carriedLightEffect } from "./carried-lights.mjs";
import { pendingMetamagic } from "./metamagic.mjs";
import { isSpellCast } from "./scrolls.mjs";
import { waivedFor } from "./components.mjs";
import { somaticBlocked, handsCheckedFor, spellWeaponGrip, stackHands, weaponIsFocus } from "../core/hands.mjs";
import { spellClassOf } from "./spell-class.mjs";
import { traceRuleOf, spellWeapons } from "./traces.mjs";
import { grapplingMarksOf, grapplesByHand } from "./grapple.mjs";

/** Réglage de monde : à qui s'applique le contrôle des mains — "pc" (défaut), "all", "off". */
export const SOMATIC_HANDS_SETTING = "somaticHands";

/** Les focaliseurs portés, pas tenus (symbole sacré en amulette ou en emblème). */
const WORN_FOCUS = new Set(["amulet", "emblem"]);

/** Ids de document des focaliseurs tenus que dnd5e connaît (`CONFIG.DND5E.focusTypes.<type>.itemIds`). */
function heldFocusIds() {
  const ids = new Set();
  for ( const type of Object.values(CONFIG.DND5E?.focusTypes ?? {}) ) {
    for ( const [key, uuid] of Object.entries(type.itemIds ?? {}) ) {
      if ( !WORN_FOCUS.has(key) ) ids.add(String(uuid).split(".").pop());
    }
  }
  return ids;
}

/** L'id du document de compendium d'où vient l'item (« phbafcCrystal000 »), ou null. */
function sourceId(item) {
  const source = item?._stats?.compendiumSource ?? item?.flags?.core?.sourceId ?? null;
  return source ? String(source).split(".").pop() : null;
}

/**
 * §592: the item ids in the hands of Combat UI's weapon set in hand (`[mainId, offId]`, its api `heldHands`), or null without it.
 * @param {Actor5e} actor
 */
function uiHands(actor) {
  try { return game.modules.get("darsh-dnd-ui")?.api?.heldHands?.(actor) ?? null; } catch { return null; }
}

/**
 * Ce que l'acteur tient en main, pour incanter (core/hands.mjs `Held`). §592: a stack of two or more that Combat UI holds in both hands
 * takes both (`stackHands`).
 * @param {Actor5e} actor
 */
export function castingHands(actor) {
  const foci = heldFocusIds();
  const held = [];
  let inSet;   // read once, when a stack is met
  for ( const item of actor?.items ?? [] ) {
    if ( !item.system?.equipped ) continue;
    if ( item.type === "weapon" ) {
      if ( (item.system.type?.value === "natural") || (identifierOf(item).id === "unarmed-strike") ) continue;
      const props = item.system.properties;
      const twoHanded = !!props?.has?.("two");
      let hands = twoHanded ? 2 : 1;
      if ( !twoHanded && ((Number(item.system.quantity) || 0) >= 2) ) hands = stackHands(item.id, item.system.quantity, inSet ??= uiHands(actor));
      // #320: what a `weaponFocus` rule and a `weaponMaterial` spell read — Melee (dnd5e's `attackType`), Simple or Martial, proficiency.
      const kind = String(item.system.type?.value ?? "");
      held.push({ id: item.id, name: item.name, hands, twoHanded, focus: !!props?.has?.("foc"), armament: true, weapon: true,
        melee: (item.system.attackType ?? (kind.endsWith("M") ? "melee" : null)) === "melee", standard: /^(simple|martial)[MR]$/.test(kind),
        proficient: (Number(item.system.prof?.multiplier ?? item.system.proficiencyMultiplier) || 0) > 0 });
    }
    else if ( (item.type === "equipment") && (item.system.type?.value === "shield") ) held.push({ id: item.id, name: item.name, hands: 1, armament: true });
    else if ( carriedLightOf(item) && carriedLightEffect(item) ) held.push({ id: item.id, name: item.name, hands: 1 });
    else if ( foci.has(sourceId(item)) ) held.push({ id: item.id, name: item.name, hands: 1, focus: true });
  }
  return held;
}

/**
 * §149, §584: everything that takes a hand, for the grip of a Versatile weapon — what is held for casting (`castingHands`: weapons,
 * shield, lit light, held focus), plus a spell weapon in hand (Flame Blade, Produce Flame: its trace) and a creature grappled by hand.
 * The casting check keeps `castingHands` alone: a spell weapon recast takes no new hand (§567), and the casting rules were not asked to
 * change.
 * @param {Actor5e} actor
 */
export function handsHeld(actor) {
  const held = castingHands(actor);
  for ( const w of spellWeapons(actor) ) held.push({ id: w.itemId, name: w.name, hands: 1 });
  for ( const mark of grapplingMarksOf(actor) ) {
    if ( grapplesByHand(mark) ) held.push({ id: mark.id, name: mark.name, hands: 1 });
  }
  return held;
}

/**
 * #320: the held weapons a feature of the caster makes a Spellcasting Focus for this spell (content key `weaponFocus`: Valor Bard's
 * Martial Training, the Bladesinger's Training in War and Song, the Battle Smith's Battle Ready). The spell's class is the one it is
 * filed under (`spellClassOf`), or the rule's own when the spell names none and the caster has that class (as `spellRetypeOffers`).
 * @param {Actor5e} actor
 * @param {Item5e} spell
 * @param {import("../core/hands.mjs").Held[]} held
 */
export function withWeaponFoci(actor, spell, held) {
  const declared = Array.from(actor?.items ?? []).flatMap(i => [contentOf(i).entry?.weaponFocus ?? []].flat());
  if ( !declared.length ) return held;
  const filed = spellClassOf(spell);
  const rules = declared.filter(rule => !rule.class || (filed ? (filed === rule.class) : !!actor.classes?.[rule.class]))
    .map(rule => ({ ...rule, class: undefined }));
  return held.map(h => (!h.focus && weaponIsFocus(rules, h)) ? { ...h, focus: true } : h);
}

function settingOf() {
  try { return game.settings.get(MODULE_ID, SOMATIC_HANDS_SETTING) ?? "pc"; } catch { return "pc"; }
}

/**
 * Le refus « pas de main libre » de cette utilisation, ou null. Lancer un sort par un objet qui en dispense : la copie « cast » de dnd5e
 * ne garde que les composantes restantes (`spell.properties`, dnd5e.mjs:21874, :22118) — elle n'a plus `somatic`.
 * §567: `setAside` — the id of an object put away for a spell weapon (chosen before the cast): it no longer takes a hand.
 * @param {Activity} activity
 * @param {{setAside?: string|null, usageConfig?: object|null}} [options]  `usageConfig`: whether this use spends a slot (lot 6).
 * @returns {{items: string[]}|null}
 */
export function somaticBlockOf(activity, { setAside=null, usageConfig=null }={}) {
  const item = activity?.item;
  const actor = activity?.actor;
  if ( !actor || !isSpellCast(item) ) return null;
  if ( !handsCheckedFor(settingOf(), actor.type === "character") ) return null;
  const props = item.system?.properties;
  return somaticBlocked({
    spell: true,
    somatic: !!props?.has?.("somatic"),
    material: !!props?.has?.("material"),
    weaponMaterial: contentOf(item).entry?.weaponMaterial ?? null,
    held: withWeaponFoci(actor, item, castingHands(actor).filter(h => !setAside || (h.id !== setAside))),
    freeSomatic: (actor.items ?? []).some(i => contentOf(i).entry?.freeSomatic === true),
    // Sort subtil : « sans composante verbale, somatique ni matérielle » (Métamagie, retenue sur l'ensorceleur jusqu'au sort suivant).
    waived: ((item.type === "spell") && pendingMetamagic(actor).includes("subtle"))
      // Arcana lot 6: a rule of the caster waives the Somatic component (`spellComponents`: Spell Duelist's Trophy with a slot).
      || waivedFor(activity, usageConfig).has("somatic")
  });
}

/**
 * §567: is this use the cast of a spell weapon (Flame Blade, Produce Flame: a trace that offers an attack, §554), not its attack?
 * @param {Activity} activity
 */
export function castsSpellWeapon(activity) {
  const rule = traceRuleOf(activity?.item);
  if ( !rule?.attack || !activity?.id || (activity.id === rule.attack) ) return false;
  return !rule.activity || (activity.id === rule.activity);
}

/**
 * §567: the hand question before a spell weapon is cast — null when nothing is to be asked (not a spell weapon, the hands rule off for
 * this actor, a hand already free), else `{ choices }`: the held objects that can be put away for the blade, `{ id, name }`. A spell
 * weapon of the same spell already in hand (cast again) takes no new hand: nothing is asked.
 * @param {Activity} activity
 * @returns {{choices: {id: string, name: string}[]}|null}
 */
export function spellWeaponHandOf(activity) {
  const actor = activity?.actor;
  if ( !actor || !castsSpellWeapon(activity) ) return null;
  if ( !handsCheckedFor(settingOf(), actor.type === "character") ) return null;
  const grip = spellWeaponGrip(castingHands(actor));
  return grip.free ? null : { choices: grip.choices.map(h => ({ id: h.id, name: h.name })) };
}

export function registerSomaticHandsSetting() {
  game.settings.register(MODULE_ID, SOMATIC_HANDS_SETTING, { scope: "world", config: true, type: String, default: "pc",
    choices: { pc: `DND5ECOMBAT.Reglage.${SOMATIC_HANDS_SETTING}.Pj`, all: `DND5ECOMBAT.Reglage.${SOMATIC_HANDS_SETTING}.Tous`,
      off: `DND5ECOMBAT.Reglage.${SOMATIC_HANDS_SETTING}.Non` },
    name: `DND5ECOMBAT.Reglage.${SOMATIC_HANDS_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${SOMATIC_HANDS_SETTING}.Aide` });
}
