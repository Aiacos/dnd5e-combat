/**
 * §53 : les potions (consommables `type.value === "potion"`, Guide du maître et Manuel des joueurs).
 *
 * Une potion « donne l'effet d'un sort » par une activité « cast » : dnd5e crée une copie du sort sur l'acteur, marquée
 * `flags.dnd5e.cachedFor` (uuid relatif de l'activité d'incantation, activity/cast.mjs), puis l'utilise. Boire n'est pas lancer
 * un sort : ni Contresort, ni rage, ni composante verbale, ni concentration (« no Concentration required », Guide du maître) —
 * et l'effet est pour le buveur.
 *
 * La potion est le plus souvent détruite en étant bue (dépense de son unique utilisation) AVANT que la copie du sort soit créée :
 * on ne peut pas la relire ensuite. D'où la marque posée sur la copie à sa création (`flags.dnd5e-combat.fromPotion`), d'après
 * l'incantation notée quand la potion existait encore (`notePotionCast`, au `dnd5e.preUseActivity` de son activité « cast »).
 */

import { MODULE_ID } from "../../constants.mjs";
import { foldRiderStatuses } from "../../core/effects/effect-riders.mjs";
import { contentOf, identifierOf } from "../content/content.mjs";
import { originItemOf, comesFromItemEffect } from "../engine/facts.mjs";

/** Est-ce une potion ? */
export const isPotion = item => (item?.type === "consumable") && (item.system?.type?.value === "potion");

/** « idItem.idActivité » d'un `cachedFor`, ou null. */
function castKey(cachedFor) {
  const m = (typeof cachedFor === "string") ? cachedFor.match(/Item.([A-Za-z0-9]{16}).Activity.([A-Za-z0-9]{16})$/) : null;
  return m ? `${m[1]}.${m[2]}` : null;
}

/** Incantations de potions en cours : clé → { identifier, name } de la potion. */
const pending = new Map();

/** L'activité « cast » d'une potion va être utilisée : on retient la potion, la copie du sort naîtra après sa destruction. */
export function notePotionCast(activity) {
  if ( (activity?.type !== "cast") || !isPotion(activity.item) ) return false;
  pending.set(`${activity.item.id}.${activity.id}`, { identifier: identifierOf(activity.item).id, name: activity.item.name });
  return true;
}

/** `preCreateItem` d'une copie de sort : si elle vient d'une potion notée, elle en porte la marque. */
export function stampCachedSpell(item, data) {
  const from = pending.get(castKey(data?.flags?.dnd5e?.cachedFor ?? item?.flags?.dnd5e?.cachedFor));
  if ( !from ) return false;
  item.updateSource({ [`flags.${MODULE_ID}.fromPotion`]: from });
  return true;
}

/**
 * La potion qui a lancé cette copie de sort — `{ identifier, name }` (la marque, ou la potion encore sur la fiche) —, ou null.
 */
export function potionOfCast(item) {
  const stamped = item?.flags?.[MODULE_ID]?.fromPotion;
  if ( stamped ) return stamped;
  const key = castKey(item?.flags?.dnd5e?.cachedFor);
  if ( !key ) return null;
  const source = item.actor?.items?.get(key.split(".")[0]) ?? null;
  if ( isPotion(source) ) return { identifier: identifierOf(source).id, name: source.name };
  return pending.get(key) ?? null;
}

/**
 * `preCreateActiveEffect` : un effet d'item que le contenu complète (`effectChanges` — Vol, Escalade : « une vitesse de vol / d'escalade
 * égale à votre Vitesse », que les données du Guide ne donnent pas). `@walk` : la vitesse au sol du porteur, lue à la pose.
 * Rend le nombre de changements ajoutés.
 */
/**
 * §96 : un effet d'item auquel le contenu ajoute des états (`effectStatuses` — Esprit couard : « Frightened » sans l'état dans la donnée).
 * Rend le nombre d'états ajoutés.
 */
export function completeEffectStatuses(effect) {
  if ( effect.parent?.documentName !== "Actor" ) return 0;
  const rules = contentOf(originItemOf(effect)).entry?.effectStatuses;
  const key = rules ? Object.keys(rules).find(id => comesFromItemEffect(effect, id)) : null;
  if ( !key ) return 0;
  const current = Array.from(effect._source.statuses ?? []);
  // §334 : `{ set }` remplace les états de la donnée.
  if ( Array.isArray(rules[key]?.set) ) {
    effect.updateSource({ statuses: [...rules[key].set] });
    return rules[key].set.length;
  }
  const added = rules[key].filter(s => !current.includes(s));
  if ( added.length ) effect.updateSource({ statuses: [...current, ...added] });
  return added.length;
}

/**
 * §526 (issue #255) : un effet d'item posé sur une créature — les conditions qu'il demande en cavaliers deviennent ses propres états
 * (core/effects/effect-riders.mjs), pour finir avec lui ; À terre reste à part. Rend les états repris.
 */
export function foldEffectRiders(effect) {
  if ( (effect.parent?.documentName !== "Actor") || effect.transfer || !originItemOf(effect) ) return [];
  const src = effect._source;
  const riders = src.system?.rider?.statuses ?? src.flags?.dnd5e?.riders?.statuses ?? [];
  if ( !riders.length ) return [];
  const conditions = Object.keys(CONFIG.DND5E?.conditionTypes ?? {});
  const implied = Object.fromEntries(riders.map(r => [r, CONFIG.statusEffects?.find?.(e => e.id === r)?.statuses ?? []]));
  const out = foldRiderStatuses({ statuses: Array.from(src.statuses ?? []), riders, conditions, implied });
  if ( !out.folded.length ) return [];
  effect.updateSource({ statuses: out.statuses, "system.rider.statuses": out.riders,
    ...(src.flags?.dnd5e?.riders?.statuses ? { "flags.dnd5e.riders.statuses": out.riders } : {}) });
  return out.folded;
}

export function completeEffectChanges(effect) {
  const actor = effect.parent;
  if ( actor?.documentName !== "Actor" ) return 0;
  const rules = contentOf(originItemOf(effect)).entry?.effectChanges;
  const key = rules ? Object.keys(rules).find(id => comesFromItemEffect(effect, id)) : null;
  if ( !key ) return 0;
  const walk = actor.system?.attributes?.movement?.walk ?? 0;
  // §195 : `replace` retire d'abord le changement de même clé que l'effet porte déjà (Pattes d'araignée : sa formule ne donne pas la Vitesse).
  const replaced = new Set(rules[key].filter(c => c.replace).map(c => c.key));
  const current = (effect._source.system?.changes ?? []).filter(x => !replaced.has(x.key));
  // C12-e : `ifCaster` — un changement que seul un lanceur doté d'une aptitude donne (Maléfice occulte).
  const caster = originItemOf(effect)?.actor ?? null;
  const owns = id => !!caster?.items?.some?.(i => identifierOf(i).id === id);
  // §433 : `unlessKey` — un changement que la donnée porte déjà sous une autre clé (« Hamstrung » du SRD de dnd5e 6.1 : `movement.bonus`).
  const added = rules[key].filter(c => !current.some(x => (x.key === c.key) || (c.unlessKey && (x.key === c.unlessKey))) && (!c.ifCaster || owns(c.ifCaster)))
    .map(c => ({ key: c.key, type: c.type, value: String(c.value === "@walk" ? walk : c.value) }));
  if ( added.length ) effect.updateSource({ "system.changes": [...current, ...added] });
  return added.length;
}

/* -------------------------------------------- */
/*  Issue #31 : action Bonus ou action           */
/* -------------------------------------------- */

/**
 * Issue #31 : l'activité propose-t-elle le choix action Bonus / action ? Une potion (`isPotion`) dont l'activité est un soin qui coûte
 * une action Bonus (donnée 2024). Une copie ancienne qui coûte déjà une action (règle 2014) n'est pas concernée.
 * @param {Activity} activity
 * @returns {boolean}
 */
export function offersPotionChoice(activity) {
  return !!activity && (activity.type === "heal") && isPotion(activity.item) && (activity.activation?.type === "bonus");
}

/** L'activité de soin d'une potion qui propose le choix (la première), ou null. */
export function potionChoiceActivity(item) {
  if ( !isPotion(item) ) return null;
  return Array.from(item.system?.activities ?? []).find(a => offersPotionChoice(a)) ?? null;
}

/** Une potion de soins à faire boire (menu) : une potion avec une activité de soin, quel qu'en soit le coût. */
export function healingPotionActivity(item) {
  if ( !isPotion(item) || !((item.system?.quantity ?? 1) > 0) ) return null;
  return Array.from(item.system?.activities ?? []).find(a => a.type === "heal") ?? null;
}

/**
 * Les formules du soin d'une activité, et leur maximum (« ne lancez pas les dés ») : `{ formula, max }` ou null si la donnée n'en a pas.
 * `maximize` : la fonction pure qui met les dés à leur maximum (core/health/max-dice.mjs).
 */
export function healingFormulaOf(activity, maximize) {
  try {
    const config = activity.getDamageConfig({});
    const rolls = (config.rolls ?? []).filter(r => r.parts?.length);
    if ( !rolls.length ) return null;
    const data = rolls[0].data ?? activity.getRollData();
    const parts = rolls.map(r => r.parts.join(" + "));
    const formula = parts.join(" + ");
    const shown = new Roll(formula, data);
    const max = new Roll(maximize(formula), data).evaluateSync({ strict: false }).total;
    return { formula: shown.formula, max: Number.isFinite(max) ? max : null };
  } catch { return null; }
}
