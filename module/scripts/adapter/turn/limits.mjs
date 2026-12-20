/**
 * Limites d'utilisation d'une activité (SPEC §16.40, `usageLimits`), lues dans Foundry. « Déjà utilisée ce tour » : une marque
 * sur l'acteur (`flags["dnd5e-combat"].usedOnTurn.<id d'activité>` = clé du tour), posée après l'utilisation. La clé porte l'id
 * du combat (`currentTurnKey`) : la marque d'un combat précédent ne compte plus au même round et au même rang.
 */

import { MODULE_ID } from "../../constants.mjs";
import { usageLimitIssues, lowestSlotLevel, effectRefs } from "../../core/turn/limits.mjs";
import { resourceFeedback } from "../../core/table/feedback.mjs";
import { contentOf, identifierOf } from "../content/content.mjs";
import { carriesEffectFrom, comesFromItemEffect } from "../engine/facts.mjs";
import { combatantFor, movementOf, currentTurnKey, readBudget, writeBudget } from "./turn.mjs";
import { readUnitFactors, lengthIn } from "../movement/units.mjs";
import { movementAllowance } from "../../core/turn/turn.mjs";
import { lightOfActor } from "../characters/effect-while.mjs";

/**
 * Guide 3.0.0 : une activité qu'un enchantement ajoute à l'arme (« rider ») y reçoit un id tiré au hasard (dnd5e, `EnchantmentData`,
 * `randomID`) et `flags.dnd5e.dependentOn` = l'id de l'effet d'enchantement. Son id d'origine : l'activité de même type et de même nom de
 * l'objet qui a posé l'enchantement (`system.origin.activity` de l'effet), quand il est encore là (sur la fiche, en général). Sinon null.
 */
export function riderOriginId(activity) {
  const effectId = activity?.flags?.dnd5e?.dependentOn;
  const effect = effectId ? activity.item?.effects?.get?.(effectId) : null;
  const origin = effect?.system?.origin?.activity ?? null;
  if ( (typeof origin !== "string") || !origin ) return null;
  let source = null;
  try { source = fromUuidSync(origin.replace(/\.Activity\.[^.]+$/, ""), { strict: false }); } catch { source = null; }
  if ( !source || (source === activity.item) || (source.documentName !== "Item") ) return null;
  const match = source.system?.activities?.find?.(a => (a.type === activity.type) && (a.name === activity.name));
  return match?.id ?? null;
}

/**
 * La règle de limite de cette activité, ou null — sous son id, ou, pour une activité ajoutée par un enchantement, sous son id
 * d'origine. Pour la copie d'un sort qu'une activité « cast » a lancée (`flags.dnd5e.cachedFor`, dnd5e activity/cast.mjs), la
 * condition de lumière de cette activité-là vaut aussi : c'est la copie que dnd5e utilise, pas l'activité de l'aptitude (Ne faire
 * qu'un avec les ombres). Les autres limites restent celles de l'activité utilisée.
 */
export function usageLimitOf(activity) {
  if ( !activity?.item ) return null;
  const rules = contentOf(activity.item).entry?.usageLimits;
  const originId = (rules && !rules[activity.id]) ? riderOriginId(activity) : null;
  const own = rules?.[activity.id] ?? (originId ? (rules[originId] ?? null) : null);
  const light = castLightOf(activity.item);
  return light ? { ...(own ?? {}), light } : own;
}

/** `usageLimits.<activité>.light` de l'activité « cast » qui a lancé cette copie de sort, ou null. */
function castLightOf(item) {
  const cached = item?.flags?.dnd5e?.cachedFor;
  const m = (typeof cached === "string") ? cached.match(/Item\.([A-Za-z0-9]{16})\.Activity\.([A-Za-z0-9]{16})$/) : null;
  const caster = m ? item.actor?.items?.get(m[1]) : null;
  return caster ? (contentOf(caster).entry?.usageLimits?.[m[2]]?.light ?? null) : null;
}

/** Les utilisations restantes de l'item de cet identifiant chez l'acteur, ou null s'il n'en a pas. */
function remainingUses(actor, identifier) {
  const item = actor?.items?.find(i => identifierOf(i).id === identifier);
  const value = Number(item?.system?.uses?.value);
  return Number.isFinite(value) ? value : null;
}

/**
 * §486 : l'acteur porte-t-il cet effet ? `ref` : l'identifiant d'un item dont un effet actif est porté (Modification d'apparence),
 * ou l'id d'un effet (celui d'un item de l'acteur activé, ou sa copie posée par le plateau d'effets de dnd5e).
 */
function carriesRef(actor, ref) {
  if ( carriesEffectFrom(actor, ref) ) return true;
  return Array.from(actor?.appliedEffects ?? actor?.effects ?? []).some(e => !e.disabled && !e.isSuppressed && comesFromItemEffect(e, ref));
}

/** §486 : le nom à montrer pour cet effet — celui de l'effet de l'acteur ou de ses items, sinon de l'item, sinon la référence. */
function refName(actor, ref) {
  const effects = [...(actor?.effects ?? []), ...Array.from(actor?.items ?? []).flatMap(i => Array.from(i.effects ?? []))];
  const effect = effects.find(e => comesFromItemEffect(e, ref));
  if ( effect?.name ) return effect.name;
  return actor?.items?.find(i => identifierOf(i).id === ref)?.name ?? ref;
}

/**
 * Ce qui cloche pour cette utilisation (`notOwnTurn`, `oncePerTurn`, `notEmpty`, `moved`, `needsEffect`, `barredByEffect`),
 * l'item vide attendu et, §486, le nom de l'effet requis ou qui empêche.
 * @param {Activity} activity
 * @param {{inCombat: boolean, ownTurn: boolean}} turn
 */
export function usageLimitProblems(activity, { inCombat, ownTurn }) {
  const rule = usageLimitOf(activity);
  if ( !rule ) return { issues: [], item: null, effect: null };
  const key = currentTurnKey();
  const usedThisTurn = !!key && (activity.actor?.getFlag(MODULE_ID, `usedOnTurn.${activity.id}`) === key);
  const remaining = rule.whenEmpty ? remainingUses(activity.actor, rule.whenEmpty) : null;
  const item = rule.whenEmpty ? activity.actor?.items?.find(i => identifierOf(i).id === rule.whenEmpty)?.name ?? rule.whenEmpty : null;
  // §20 : « si vous ne vous êtes pas déplacé pendant ce tour » (Visée stable) — le déplacement dépensé ce tour, hors téléportation.
  const combatant = (rule.unmoved && inCombat) ? combatantFor(activity.actor) : null;
  const moved = !!combatant && ((movementOf(combatant, readUnitFactors())?.spent ?? 0) > 0);
  // §486 : seulement sous un effet (l'un de la liste), ou hors de ceux-là.
  const needed = effectRefs(rule.whileEffect);
  const barring = effectRefs(rule.unlessEffect);
  const underEffect = needed.length ? needed.some(r => carriesRef(activity.actor, r)) : null;
  const barredBy = barring.find(r => carriesRef(activity.actor, r)) ?? null;
  // La lumière là où se tient l'utilisateur, pour une activité qui n'est permise que dans la pénombre ou les ténèbres.
  const light = rule.light ? lightOfActor(activity.actor) : null;
  // Arcana lot 7 (F6): the movement the use costs, and what is left of the turn's (in the scene's units).
  const paid = (rule.movement && inCombat) ? movementCostOf(activity, rule) : null;
  const issues = usageLimitIssues(rule, { inCombat, ownTurn, usedThisTurn, remaining, moved, underEffect,
    barredByEffect: barring.length ? !!barredBy : null, light, movementLeft: paid?.left ?? null, movementCost: paid?.cost ?? null,
    armored: !!rule.noArmor && Array.from(activity.actor?.items ?? []).some(i => (i.type === "equipment") && i.system.equipped && ["light", "medium", "heavy", "shield"].includes(i.system.type?.value)) });
  const effect = issues.includes("needsEffect") ? needed.map(r => refName(activity.actor, r)).join(" / ")
    : (barredBy ? refName(activity.actor, barredBy) : null);
  return { issues, item, effect };
}

/**
 * §16.40 : `lowestSlot` — l'activité dépense un emplacement dont le niveau se règle par `scaling` (consommation « spellSlots »,
 * cible niveau 1, mise à l'échelle par niveau) ; on le fixe sur le plus bas disponible et la fenêtre de dnd5e ne s'ouvre pas.
 * Rend false s'il ne reste aucun emplacement (l'utilisation est alors annulée), true sinon (ou sans objet).
 */
export function applyLowestSlot(activity, usageConfig, dialogConfig) {
  const rule = usageLimitOf(activity);
  // `cost` : le coût de la règle 2024 (Flammes, Crosse des druides : action Bonus ; les données disent « action »), sauf si
  // l'intention en a fixé un (Taille, commande d'objet piloté).
  if ( rule?.cost && !usageConfig[MODULE_ID]?.cost ) usageConfig[MODULE_ID] = { ...(usageConfig[MODULE_ID] ?? {}), cost: rule.cost };
  // `noDialog` : rien à choisir (Regain d'emplacement de sort : tout se consomme tel que déclaré).
  if ( rule?.noDialog && dialogConfig ) dialogConfig.configure = false;
  if ( !rule?.lowestSlot ) return true;
  const spells = activity.actor?.system?.spells ?? {};
  const available = {};
  for ( let level = 1; level <= 9; level++ ) available[level] = Number(spells[`spell${level}`]?.value) || 0;
  const level = lowestSlotLevel(available);
  if ( level === null ) return false;
  const base = Number(activity.consumption?.targets?.find(t => t.type === "spellSlots")?.target) || 1;
  usageConfig.scaling = Math.max(0, level - base);
  if ( dialogConfig ) dialogConfig.configure = false;
  return true;
}

/**
 * §16.40 : ce qu'une carte d'utilisation a rendu ou dépensé (consommations de son activité, au niveau lancé), pour le retour
 * au-dessus du token (ui/feedback.mjs). Vide pour une activité qui ne rend rien.
 * @param {ChatMessage} message
 */
export function resourceChangesOf(message) {
  const activity = message?.getAssociatedActivity?.();
  if ( !activity?.consumption?.targets?.length ) return [];
  const actor = activity.actor;
  const scaling = Number(message.system?.scaling) || 0;
  const itemFor = target => {
    if ( !target ) return activity.item;
    return actor?.items?.get(target) ?? actor?.items?.find(i => (i._stats?.compendiumSource === target) || (identifierOf(i).id === target)) ?? null;
  };
  const targets = activity.consumption.targets.map(t => {
    const value = Number(t.value);
    if ( t.type === "itemUses" ) return { type: t.type, value, name: itemFor(t.target)?.name ?? "" };
    if ( t.type === "spellSlots" ) {
      const base = Number(t.target) || 1;
      return { type: t.type, value, level: base + ((t.scaling?.mode === "level") ? scaling : 0) };
    }
    return { type: t.type, value };
  });
  return resourceFeedback(targets);
}

/**
 * Arcana lot 7 (F6): `usageLimits.movement` — `{ combatant, cost, left }`: what the use costs and what is left of the turn's movement,
 * in the units of the token's scene; null out of combat or without a token.
 */
function movementCostOf(activity, rule) {
  const combatant = combatantFor(activity.actor);
  const scene = combatant?.token?.parent;
  if ( !combatant || !scene ) return null;
  const movement = movementOf(combatant, readUnitFactors());
  if ( !movement ) return null;
  const cost = lengthIn(rule.movement.distance, rule.movement.units, scene.grid.units);
  return { combatant, cost, left: movementAllowance(readBudget(combatant), movement.speed) - movement.spent };
}

/**
 * Après l'utilisation : la marque « utilisée ce tour » (sur le client de l'utilisateur, qui possède l'acteur). Arcana lot 7 (F6): and the
 * movement the use costs, spent from the turn's (budget `stood`, the movement spent outside the token's path, as standing up).
 */
export async function markUsedThisTurn(activity) {
  const rule = usageLimitOf(activity);
  if ( !rule || !activity.actor?.isOwner ) return false;
  if ( rule.movement ) {
    const paid = movementCostOf(activity, rule);
    if ( paid?.cost > 0 ) {
      const budget = readBudget(paid.combatant);
      await writeBudget(paid.combatant, { ...budget, stood: (Number(budget.stood) || 0) + paid.cost });
    }
  }
  const key = currentTurnKey();
  if ( !rule.oncePerTurn || !key ) return !!rule.movement;
  await activity.actor.setFlag(MODULE_ID, `usedOnTurn.${activity.id}`, key);
  return true;
}
