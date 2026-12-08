/**
 * Qui une action peut affecter (SPEC §16.8), lu dans Foundry pour le cœur (core/engine/eligibility.mjs) : le type de la
 * créature (`system.details.type.value`), ses immunités aux états (`system.traits.ci.value`), les états des effets
 * de l'action (`getEffect()`, dnd5e 6 : un effet peut être une référence de compendium), et ce que le contenu
 * déclare (`targets.types`, `targets.unaffectedIf`).
 */

import { MODULE_ID } from "../../constants.mjs";
import { typeAllowed, immuneToAll, castTargetRule } from "../../core/engine/eligibility.mjs";
import { holds } from "../../core/engine/triggers.mjs";
import { contentOf } from "../content/content.mjs";
import { factsFor, creatureTypeOf, conditionImmunitiesAgainst, originItemOf, enclosureBetween } from "./facts.mjs";
import { distanceBetween } from "../turn/turn.mjs";
import { readUnitFactors, lengthIn } from "../movement/units.mjs";
import { isSpellCast } from "../items/scrolls.mjs";
import { samePlane } from "../vision/plane.mjs";
import { inAntimagic, magicalUse, antimagicSourceName } from "../spells/antimagic.mjs";

/**
 * §161 : Globe d'invulnérabilité — « un sort de niveau 5 ou moins lancé de l'extérieur ne peut affecter quoi que ce soit dans
 * l'Émanation » (contenu `globe: { radius, units, maxLevel }`, tenu par un effet du lanceur du globe, concentration comprise). Rend le
 * globe qui protège la cible de ce sort, ou null. `castLevel` : le niveau auquel le sort est lancé.
 */
function globeAgainst(activity, token, castLevel) {
  if ( !isSpellCast(activity?.item) || !token?.parent ) return null;
  const caster = activity.actor?.getActiveTokens?.(false, true)?.find(t => t.parent === token.parent) ?? null;
  const factors = readUnitFactors();
  for ( const holder of token.parent.tokens ) {
    for ( const effect of holder.actor?.effects ?? [] ) {
      if ( effect.disabled || effect.isSuppressed ) continue;
      const item = originItemOf(effect);
      const rule = item ? contentOf(item).entry?.globe : null;
      if ( !rule || (castLevel > rule.maxLevel) ) continue;
      let radius = lengthIn(rule.radius, rule.units, token.parent.grid.units, factors);
      const inside = t => !!t && (distanceBetween(holder, t).value <= radius + 1e-6);
      // §163 : `everywhere` (Champ antimagie) — d'où que vienne le sort.
      if ( inside(token) && (rule.everywhere || !inside(caster)) ) return item;
    }
  }
  return null;
}

const effectKey = e => e._id ?? e.uuid;

/** Ce que le contenu dit des cibles de cette activité (`targets`), ou null. */
export function targetRuleOf(activity) {
  if ( !activity?.item ) return null;
  const own = contentOf(activity.item).entry?.targets ?? null;
  // La copie d'un sort qu'une activité « cast » a lancée (`flags.dnd5e.cachedFor`) : ce que l'item d'origine dit de ses cibles.
  const cached = activity.item.flags?.dnd5e?.cachedFor;
  const m = (typeof cached === "string") ? cached.match(/Item\.([A-Za-z0-9]{16})\.Activity\.([A-Za-z0-9]{16})$/) : null;
  const caster = m ? activity.item.actor?.items?.get(m[1]) : null;
  return caster ? castTargetRule(own, contentOf(caster).entry?.spellTargets, m[2]) : own;
}

/** Les types permis, si la créature n'en est pas ; sinon null. */
export function wrongTypeFor(activity, actor) {
  const types = targetRuleOf(activity)?.types;
  return typeAllowed(types, creatureTypeOf(actor)) ? null : types;
}

/**
 * §293 : la règle du contenu (`targets` : type exigé, `unaffectedIf`) écarte-t-elle cette créature ? Synchrone, sans plan ni immunités :
 * ce que la liste « créatures de votre choix » ne propose pas (Renvoi des morts-vivants : un humanoïde).
 */
export function excludedByRule(activity, token) {
  const actor = token?.actor;
  if ( !actor || !activity ) return false;
  if ( wrongTypeFor(activity, actor) ) return true;
  const rule = targetRuleOf(activity);
  return !!(rule?.unaffectedIf && holds(rule.unaffectedIf, factsFor({ source: activity.actor ?? null, target: actor, activity, targetToken: token })));
}

/**
 * §505 (B25) : la condition que le contenu exige de chaque cible (`targets.requires` : « une créature dans l'espace de la nuée ») est-elle
 * manquée pour ce token ? `origin` : le token de l'auteur.
 */
export function missesTargetRequirement(activity, token, origin=null) {
  const rule = targetRuleOf(activity)?.requires;
  if ( !rule || !token?.actor || !activity ) return false;
  return !holds(rule, factsFor({ source: activity.actor ?? null, target: token.actor, activity, sourceToken: origin, targetToken: token }));
}

/** « un humanoïde », « une bête ou un humanoïde » : les types en clair, par les libellés de dnd5e. */
export function typesLabel(types) {
  return (types ?? []).map(t => game.i18n.localize(CONFIG.DND5E.creatureTypes?.[t]?.label ?? t).toLowerCase())
    .join(` ${game.i18n.localize("DND5ECOMBAT.Ou")} `);
}

/** Les états d'un effet du plan (`{ id, activity }`, core/engine/action.mjs). */
async function statusesOfRef(ref) {
  const activity = await fromUuid(ref.activity ?? "");
  const profile = activity?.effects?.find(e => effectKey(e) === ref.id);
  const effect = await profile?.getEffect?.();
  return Array.from(effect?.statuses ?? []);
}

/**
 * Pourquoi l'action ne peut pas affecter la créature de ce token, ou null : type interdit, règle du contenu, ou
 * immunité à chacun de ses effets quand elle ne fait rien d'autre (core/engine/eligibility.mjs, `immuneToAll`).
 * §225 : d'abord le plan — une créature dans l'Éthéré n'est affectée que par ce qui vient de l'Éthéré, et inversement.
 * @returns {Promise<{reason: "plane"|"enclosed"|"antimagic"|"globe"|"type"|"content"|"immune", detail?: string}|null>}
 */
export async function unaffectedBy(activity, plan, token, { castLevel=null }={}) {
  const actor = token?.actor;
  if ( !actor || !activity ) return null;
  if ( activity.actor && !samePlane(activity.actor, actor) ) return { reason: "plane" };
  // §232 : une sphère d'Otiluke entre l'auteur et la cible — ni dedans vers dehors, ni dehors vers dedans.
  const sphere = enclosureBetween(activity.actor, actor);
  if ( sphere ) return { reason: "enclosed", detail: sphere.name };
  // §436 : le statut `antimagic` de dnd5e 6.1 — ni sort ni objet magique n'affecte qui se tient dans le champ, d'où qu'ils viennent.
  if ( inAntimagic(actor) && magicalUse(activity) ) return { reason: "antimagic", detail: antimagicSourceName(actor) };
  const globe = globeAgainst(activity, token, castLevel ?? Number(activity.item?.system?.level ?? 0));
  if ( globe ) return { reason: "globe", detail: globe.name };
  // Résistance supérieure à la magie : « les jets d'attaque des sorts la ratent automatiquement » (`spellAttacksMiss`) — la cible
  // est hors d'atteinte du sort, sous le nom du trait qui la protège.
  if ( plan.attack && (activity.item?.type === "spell") ) {
    const proof = Array.from(actor.items ?? []).find(i => contentOf(i).entry?.spellAttacksMiss === true);
    if ( proof ) return { reason: "globe", detail: proof.name };
  }
  const rule = targetRuleOf(activity);
  const types = wrongTypeFor(activity, actor);
  if ( types ) return { reason: "type", detail: types.join(",") };
  if ( rule?.unaffectedIf && holds(rule.unaffectedIf, factsFor({ source: activity.actor ?? null, target: actor, activity, targetToken: token })) ) {
    return { reason: "content" };
  }
  const effects = [];
  for ( const ref of plan.effects ?? [] ) effects.push(await statusesOfRef(ref));
  const immune = immuneToAll({ damage: !!plan.damage || !!plan.heal, steps: (plan.steps?.length ?? 0) > 0, effects }, conditionImmunitiesAgainst(actor, activity.actor ?? null));
  return immune ? { reason: "immune", detail: immune } : null;
}

/** Un effet que la créature ne peut pas recevoir (immunité à l'un de ses états) : ses états bloqués, sinon vide. */
export function blockedFor(effect, actor, source=null) {
  const immune = conditionImmunitiesAgainst(actor, source);
  const blocked = Array.from(effect?.statuses ?? []).filter(s => immune.includes(s));
  if ( blocked.length ) console.log(`${MODULE_ID} | "${effect.name}" not applied to ${actor.name}: immunity (${blocked.join(", ")})`);
  return blocked;
}
