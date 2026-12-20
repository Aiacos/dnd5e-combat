/**
 * §130 : ce que l'effet d'un don doit savoir de son porteur (core/characters/feats.mjs, `effectHolds`) — l'armure portée (dnd5e la calcule :
 * `system.attributes.ac.equippedArmor`), les armes maniées (équipées, hors armes naturelles et Attaque à mains nues), le combat,
 * les valeurs de caractéristique.
 */

import { combatantFor, isOwnTurn, readBudget } from "../turn/turn.mjs";
import { isBloodiedHp } from "../../core/characters/feats.mjs";
import { identifierOf } from "../content/content.mjs";
import { lightAt } from "../vision/illumination.mjs";
import { LIGHT_NAMES } from "../../core/vision/illumination.mjs";
import { originItemOf } from "../engine/facts.mjs";
import { spellSchoolOf } from "../items/scrolls.mjs";

/** §135 : la lumière au centre du token du porteur (« dark », « dim », « bright »), ou null sans token ni canevas. */
export function lightOfActor(actor) {
  const token = actor?.getActiveTokens?.(false, true)?.[0];
  if ( !token?.parent ) return null;
  const size = token.parent.grid?.size ?? 100;
  const level = lightAt({ x: token._source.x + ((token.width ?? 1) * size) / 2, y: token._source.y + ((token.height ?? 1) * size) / 2,
    elevation: token._source.elevation ?? 0 })?.level;
  return Number.isInteger(level) ? (LIGHT_NAMES[level] ?? null) : null;
}

const RANGED = ["simpleR", "martialR"];

/** @returns {{armor: string|null, weapons: Array<{melee: boolean, twoHanded: boolean}>, inCombat: boolean, abilities: Record<string, number>}} */
/**
 * C12-c : les identifiants des items d'où viennent les effets actifs de l'acteur, transférés compris — `allApplicableEffects` du cœur :
 * `appliedEffects` ne garde que les effets qui changent quelque chose (« Starry Form » n'a aucun changement).
 */
function effectOrigins(actor) {
  const out = new Set();
  const all = (typeof actor?.allApplicableEffects === "function") ? [...actor.allApplicableEffects()] : (actor?.effects ?? []);
  for ( const effect of all ) {
    if ( effect.disabled || effect.isSuppressed ) continue;
    const item = (effect.parent?.documentName === "Item") ? effect.parent : (fromUuidSync(effect.origin ?? "", { strict: false }) ?? null);
    const id = (item?.documentName === "Item") ? identifierOf(item).id : null;
    if ( id ) out.add(id);
  }
  return out;
}

export function effectFacts(actor) {
  const armor = actor?.system?.attributes?.ac?.equippedArmor?.system?.type?.value ?? null;
  const weapons = (actor?.items ?? []).filter(i => (i.type === "weapon") && i.system.equipped && (i.system.type?.value !== "natural")
    && (identifierOf(i).id !== "unarmed-strike")).map(w => ({ melee: !RANGED.includes(w.system.type?.value), twoHanded: !!w.system.properties?.has?.("two") }));
  const abilities = Object.fromEntries(Object.entries(actor?.system?.abilities ?? {}).map(([k, v]) => [k, Number(v?.value) || 0]));
  // O7 (§343) : un bouclier équipé (Bracelets de défense).
  const shield = !!actor?.system?.attributes?.ac?.equippedShield;
  // Heroes of Faerun F7: Bloodied read on the Hit Points (the dnd5e status exists only when the world setting asks for it).
  const hp = actor?.system?.attributes?.hp;
  const bloodied = isBloodiedHp({ value: hp?.value, effectiveMax: hp?.effectiveMax, threshold: hp?.bloodied });
  return { armor, shield, bloodied, weapons, inCombat: !!combatantFor(actor)?.parent?.started, abilities, get light() { return lightOfActor(actor); },
    // C12-c : sous une Forme sauvage (l'acteur métamorphosé de dnd5e) ; les identifiants des items d'où viennent ses effets actifs.
    wildShaped: !!actor?.isPolymorphed,
    get disengaged() { const c = combatantFor(actor); return !!c && isOwnTurn(c) && (readBudget(c).disengaged === true); },
    get effectsFrom() { return effectOrigins(actor); },
    // Arcana lot 5 (F5): the schools of the spells the actor concentrates on.
    get concentrationSchools() { return concentrationSchools(actor); } };
}

/** Arcana lot 5 (F5): the spell schools of the concentrations the actor holds. */
function concentrationSchools(actor) {
  return Array.from(actor?.concentration?.effects ?? []).map(e => originItemOf(e)).filter(i => i?.type === "spell")
    .map(spellSchoolOf).filter(Boolean);
}

/**
 * Arcana lot 5 (F5): the ability the item's Ability Score Improvement step raised (as runtime/characters/feats.mjs `boostedAbility`), for
 * `effectWhile.if.boosted` (Conjuration Adept: three effects, one per ability the feat may raise).
 */
export function boostedAbilityOf(item) {
  for ( const adv of item?.system?.advancement ?? [] ) {
    const assigned = Object.entries(adv.value?.assignments ?? {}).find(([, n]) => n > 0);
    if ( (adv.type === "AbilityScoreImprovement") && assigned ) return assigned[0];
  }
  return null;
}
