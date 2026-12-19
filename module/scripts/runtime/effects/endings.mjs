/**
 * Fins de sorts (SPEC §42.2) : ce qui suit la fin d'un effet.
 *
 *  - `effectThen` (MJ actif) : quand un effet d'item cesse sur une créature — durée écoulée, concentration rompue, dissipation,
 *    retrait à la main —, un autre effet du même item y est posé. Hâte : « quand le sort prend fin, la cible est Neutralisée et sa
 *    Vitesse est de 0 jusqu'à la fin de son prochain tour » (l'effet « Lethargy », que `effectEnds` fait tomber à la fin du
 *    prochain tour du porteur, runtime/spells/cantrips.mjs).
 *  - §258 `endsWhen` (MJ actif) : les fins génériques relevées par l'audit CAT / CPR (core/effects/endings.mjs) — armure enfilée, porteur et
 *    lanceur trop éloignés, 0 PV, et la concentration qui tombe quand l'utilisation n'a affecté personne (réglage `endUnaffected`) ;
 *    the bearer who can neither see nor hear the caster (`unperceived`), a new use of the activity that placed the effect (`reused`).
 * Les autres fins vivent avec leur brique : sauvegarde répétée et dégâts au tour du porteur (runtime/engine/triggers.mjs), effet rompu
 * par ce que fait son porteur (`breaksOn`, runtime/effects/breaks.mjs), fin à un tour précis (`effectEnds`, runtime/spells/cantrips.mjs).
 */

import { MODULE_ID } from "../../constants.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { damagedByOriginSide } from "../../core/engine/triggers.mjs";
import { itemFacts } from "../../adapter/spells/antimagic.mjs";
import { areEnemies, sideOf } from "../../adapter/table/factions.mjs";
import { isSpellCast } from "../../adapter/items/scrolls.mjs";
import {
  ARMOR_WEIGHTS, armorEnds, healsMagically, isEndableEnchantment, isReplayUsage, nobodyAffected, reusedEnds, tooFarApart, unperceivedEnds,
  usesSpentEnds, zeroHpEnds
} from "../../core/effects/endings.mjs";
import { INCAPACITATING } from "../../core/effects/conditions.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { placeItemEffect } from "../../adapter/effects/effects.mjs";
import { originActivityIdOf, originItemOf } from "../../adapter/engine/facts.mjs";
import { canHear } from "../../adapter/vision/hearing.mjs";
import { canSee } from "../../adapter/vision/vision.mjs";
import { potionOfCast } from "../../adapter/items/potions.mjs";
import { risingAtZero } from "../../adapter/health/rise.mjs";
import { concentrationOn } from "../../adapter/summons/summons.mjs";
import { comesFromItemEffect } from "../../adapter/engine/triggers.mjs";
import { distanceBetween } from "../../adapter/turn/turn.mjs";
import { isInside } from "../../adapter/areas/areas.mjs";
import { leftHeldAreas } from "../../adapter/areas/held-areas.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log, locEsc, notice, say, sleep, logQuiet } from "../shared.mjs";

export const END_UNAFFECTED_SETTING = "endUnaffected";

async function onDeleteEffect(effect) {
  const actor = effect.parent;
  if ( actor?.documentName !== "Actor" ) return;
  const item = originItemOf(effect);
  // §289 : la table que la fin de l'effet fait tirer (Ombre vivante : « Volonté de l'ombre »).
  const draws = item ? contentOf(item).entry?.drawsOnEnd : null;
  const drawn = draws ? Object.keys(draws).find(id => comesFromItemEffect(effect, id)) : null;
  if ( drawn && ((actor.system?.attributes?.hp?.value ?? 0) > 0) ) {
    enqueue(`drawsOnEnd:${actor.uuid}`, async () => {
      const table = await fromUuid(draws[drawn]).catch(logQuiet);
      if ( !table?.draw ) return;
      const token = actor.getActiveTokens?.(false, true)?.[0] ?? null;
      if ( token ) notice(token, { key: "Retour.TableTiree", data: { table: table.name } }, "refused", { all: true });
      await table.draw({ displayChat: true });
      log(`${item.name}: "${effect.name}" ends on ${actor.name}, table "${table.name}" drawn`);
    }).catch(err => console.error(`${MODULE_ID} | drawsOnEnd`, err));
  }
  // §367 : l'activité que la fin de l'effet fait utiliser autour de son porteur (Esprit de l'ombre).
  const ending = item ? contentOf(item).entry?.endActivity : null;
  const endKey = ending ? Object.keys(ending).find(id => comesFromItemEffect(effect, id)) : null;
  if ( endKey ) enqueue(`endActivity:${actor.uuid}`, () => useOnEnd(item, ending[endKey], actor, effect))
    .catch(err => console.error(`${MODULE_ID} | endActivity`, err));
  // §53 : le sort qu'une potion a fait lancer n'a pas de suite (Rapidité : « sans la vague de léthargie » de Hâte).
  const rules = (item && !potionOfCast(item)) ? contentOf(item).entry?.effectThen : null;
  if ( !rules ) return;
  const key = Object.keys(rules).find(id => comesFromItemEffect(effect, id));
  if ( !key ) return;
  // Une créature à 0 PV n'a plus rien à subir ; un acteur de token supprimé avec son token non plus.
  if ( (actor.system?.attributes?.hp?.value ?? 0) <= 0 ) return;
  if ( actor.isToken ? !actor.token?.parent?.tokens?.has(actor.token.id) : !game.actors.has(actor.id) ) return;
  return enqueue(`effectThen:${actor.uuid}`, async () => {
    const placed = await placeItemEffect(item, rules[key], actor, { scaling: effect.getFlag?.("dnd5e", "scaling") ?? 0 });
    if ( placed ) log(`${item.name}: "${effect.name}" ends on ${actor.name}, "${placed.name}" applied`);
  });
}

/**
 * §367 : `endActivity` — l'effet est tombé : l'activité de l'item, utilisée par son propriétaire (le lanceur) sur les créatures à `radius`
 * du porteur (lui exclu, vivantes, visibles sur la scène), sans gabarit et sans rien dépenser ; personne autour : rien.
 */
async function useOnEnd(item, rule, actor, effect) {
  const activity = item.system.activities?.get(rule.activity);
  const bearer = actor.isToken ? actor.token : (actor.getActiveTokens?.(false, true)?.[0] ?? null);
  if ( !activity || !bearer?.parent || (bearer.parent !== canvas.scene) ) return;
  const reach = lengthIn(rule.radius, rule.units, bearer.parent.grid.units);
  const around = bearer.parent.tokens.filter(t => t.actor && (t !== bearer) && !t.hidden && t.object
    && ((t.actor.system.attributes?.hp?.value ?? 0) > 0) && (distanceBetween(bearer, t).value <= reach + 1e-6));
  log(`${item.name}: "${effect.name}" ends on ${actor.name}, "${activity.name}" on ${around.map(t => t.name).join(", ") || "nobody"}`);
  if ( !around.length ) return;
  canvas.tokens.setTargets(around.map(t => t.id));
  // Pas de gabarit : les cibles du message (`givenTargets`, §104), comme une zone dont les cibles sont fournies.
  await activity.use({ consume: false, [MODULE_ID]: { confirmed: true }, create: { measuredTemplate: false } }, { configure: false },
    { data: { flags: { [MODULE_ID]: { givenTargets: true } } } });
}

/* -------------------------------------------- */
/*  §258 : fins génériques (`endsWhen`)          */
/* -------------------------------------------- */

const rulesOf = item => (item ? contentOf(item).entry?.endsWhen ?? null : null);

/** Les acteurs d'une scène : ceux du monde (liés) et ceux des tokens non liés. */
const actorsOf = scene => new Set([...game.actors, ...(scene?.tokens ?? []).filter(t => !t.actorLink && t.actor).map(t => t.actor)]);

/**
 * §527: only the actors with a token on the scene — for distance links (`apart`), judged only when bearer and caster are both there
 * (`apartTooFar`). Read on every step of a token: walking through every actor of the world cost for nothing (baileywiki's report,
 * 2026-11-24).
 */
const sceneActorsOf = scene => new Set((scene?.tokens ?? []).map(t => t.actor).filter(Boolean));

/**
 * Les effets portés qu'une règle `endsWhen` de leur item d'origine peut faire cesser (la concentration du lanceur exceptée : elle tombe
 * par le sort, pas comme un effet porté).
 * @returns {{actor: Actor, effect: ActiveEffect, item: Item, rule: object}[]}
 */
function endingEffects(actors) {
  const out = [];
  for ( const actor of actors ) {
    for ( const effect of actor?.effects ?? [] ) {
      if ( effect.statuses?.has?.("concentrating") ) continue;
      const item = originItemOf(effect);
      const rule = rulesOf(item);
      if ( rule ) out.push({ actor, effect, item, rule });
    }
    // §447 : un enchantement posé sur un de ses items (Courroux sauvage : « transformé » par un enchantement de l'aptitude elle-même) —
    // le porteur est le propriétaire de l'item enchanté ; le retirer retire ses effets compagnons (dnd5e). Seulement l'enchantement
    // posé : la définition que l'item porte pour son activité « enchant » n'est pas un effet en cours.
    for ( const enchanted of actor?.items ?? [] ) {
      for ( const effect of enchanted.effects ?? [] ) {
        const { type, disabled, isAppliedEnchantment: applied } = effect;
        // §525 : le profil de l'objet activé à sa place (Courroux sauvage) porte sa propre marque de profil (adapter/content/content.mjs).
        const ownProfile = effect.flags?.dnd5e?.enchantmentProfile === effect.id;
        if ( !isEndableEnchantment({ type, disabled, applied, ownProfile }) ) continue;
        const item = originItemOf(effect);
        const rule = rulesOf(item);
        if ( rule ) out.push({ actor, effect, item, rule });
      }
    }
  }
  return out;
}

/** Le token d'un acteur sur cette scène, ou null. */
function tokenIn(actor, scene) {
  if ( !actor || !scene ) return null;
  if ( actor.isToken ) return (actor.token?.parent === scene) ? actor.token : null;
  return scene.tokens.find(t => t.actorLink && (t.actorId === actor.id)) ?? null;
}

/**
 * §525 : éteint un profil de l'objet activé à la place d'un enchantement de soi (runtime/spells/enchant.mjs) — ce qu'il a ajouté (ses « riders »,
 * `flags.dnd5e.dependents`) est retiré comme dnd5e le ferait à la suppression d'un enchantement, puis le profil est désactivé et perd sa
 * marque : il redevient une définition que l'activité peut rallumer.
 * @param {ActiveEffect} effect
 */
export async function switchOffProfile(effect) {
  for ( const dependent of effect.getDependents?.() ?? [] ) {
    if ( dependent instanceof foundry.abstract.Document ) await dependent.delete().catch(() => null);   // silent: may already be deleted (another client, a cascade)
    else await dependent.item?.system?.activities?.get?.(dependent.id)?.delete?.().catch?.(() => null);   // silent: may already be deleted (another client, a cascade)
  }
  await effect.update({ disabled: true });
  await effect.unsetFlag("dnd5e", "enchantmentProfile");
  await effect.unsetFlag("dnd5e", "dependents");
}

/**
 * Met fin à l'effet — ou, `spell`, au sort entier : sa concentration (dnd5e retire alors les effets qui en dépendent), sinon ses
 * effets sur chaque créature de la scène. Une carte de chat le dit à toute la table.
 * @param {{actor, effect, item, rule}} entry
 * @param {"armor"|"apart"|"zeroHp"|"tempHpGone"|"unperceived"|"reused"|"leavesArea"|string} reason
 * @param {Set<string>} done  Les sorts déjà terminés pendant ce passage.
 */
async function endEntry({ actor, effect, item, rule }, reason, scene, done) {
  if ( done.has(item.uuid) || done.has(effect.uuid) ) return;
  if ( rule.spell ) {
    done.add(item.uuid);
    const concentration = concentrationOn(item);
    if ( concentration ) await concentration.delete();
    else {
      for ( const other of endingEffects(actorsOf(scene)).filter(e => e.item === item) ) {
        if ( other.effect.parent?.effects?.has(other.effect.id) ) await other.effect.delete();
      }
    }
  }
  else {
    done.add(effect.uuid);
    if ( !effect.parent?.effects?.has(effect.id) ) return;
    // §525 : un profil de l'objet activé à sa place s'éteint — le retirer viderait l'objet de ce profil pour toujours.
    if ( effect.flags?.dnd5e?.enchantmentProfile === effect.id ) await switchOffProfile(effect);
    else await effect.delete();
  }
  log(`${item.name}: ends${rule.spell ? "" : ` on ${actor.name}`} (${reason})`);
  // §252 : un texte flottant chez chaque client, et un son.
  const token = tokenIn(actor, scene);
  if ( token ) notice(token, item.name, "effectOff", { all: true, action: "spellEnds", outcome: "success" });
  await say({ actor: item.actor ?? actor }, locEsc(`FinGenerique.${reason}`, { item: item.name, name: actor.name }),
    { ended: { item: item.uuid, actor: actor.uuid, reason } });
}

/** L'armure enfilée : Armure du mage (toute armure), Rage (armure lourde). */
async function onUpdateItem(item, changes) {
  if ( (item.type !== "equipment") || (foundry.utils.getProperty(changes, "system.equipped") !== true) ) return;
  const weight = item.system?.type?.value;
  const actor = item.parent;
  if ( !ARMOR_WEIGHTS.includes(weight) || (actor?.documentName !== "Actor") ) return;
  const entries = endingEffects([actor]).filter(e => e.rule.armor && armorEnds(e.rule.armor, weight));
  if ( !entries.length ) return;
  const scene = tokenIn(actor, canvas?.scene) ? canvas.scene : (actor.getActiveTokens?.(false, true)?.[0]?.parent ?? canvas?.scene);
  return enqueue(`endsWhen:${actor.uuid}`, async () => {
    const done = new Set();
    for ( const e of entries ) await endEntry(e, "armor", scene, done);
  });
}

/** §270 : un allié du lanceur (pas lui) vient de blesser le porteur (Duel forcé) — l'auteur noté par runtime/engine/triggers.mjs (`damagedBy`). */
function hurtByCasterAlly(actor, caster, scene) {
  const noted = actor.getFlag(MODULE_ID, "damagedBy");
  if ( !noted?.uuid || ((Date.now() - (noted.at ?? 0)) > 10000) ) return false;
  const damager = fromUuidSync(noted.uuid, { strict: false });
  if ( !damager || !caster || (damager === caster) ) return false;
  const dt = tokenIn(damager, scene), ct = tokenIn(caster, scene);
  return damagedByOriginSide({ damager: damager.uuid, origin: caster.uuid, damagerDisposition: dt?.disposition ?? null,
    originDisposition: ct?.disposition ?? null, damagerSide: dt ? sideOf(dt) : null, originSide: ct ? sideOf(ct) : null });
}

/**
 * §299 (repasse C4) : un état qui neutralise (Neutralisé, et ce qui le donne : Étourdi, Paralysé, Inconscient, mort…) vient d'être posé —
 * les effets dont la règle `endsWhen.incapacitated` vise ce porteur (`bearer` : Vol draconique, Forme d'effroi) ou ce lanceur (`caster` :
 * Renvoi des morts-vivants, Calcination ; « si vous avez l'état Neutralisé ou si vous mourez ») prennent fin.
 */
async function onIncapacitated(effect) {
  const actor = effect.parent;
  if ( (actor?.documentName !== "Actor") || !Array.from(effect.statuses ?? []).some(s => INCAPACITATING.includes(s)) ) return;
  const scene = actor.isToken ? actor.token?.parent : (actor.getActiveTokens?.(false, true)?.[0]?.parent ?? canvas?.scene);
  const entries = endingEffects(actorsOf(scene)).filter(e => {
    const who = e.rule.incapacitated;
    if ( !who ) return false;
    const bearer = (e.actor === actor) && ["bearer", "either"].includes(who);
    const caster = (e.item.actor === actor) && ["caster", "either"].includes(who);
    return bearer || caster;
  });
  if ( !entries.length ) return;
  return enqueue(`endsWhen:${actor.uuid}`, async () => {
    // §447 : tombé à 0 PV avec de quoi se relever (`atZero` : Courroux persistant, qui exige justement le Courroux sauvage) — la fin
    // attend la décision ; relevé, l'état qui neutralisait est parti et rien ne prend fin (« vos PV changent à la place »).
    if ( ((actor.system.attributes?.hp?.value ?? 1) <= 0) && risingAtZero(actor) ) {
      for ( let n = 0; (n < 240) && risingAtZero(actor); n++ ) await sleep(500);
      if ( !actor.effects.has(effect.id) ) { log(`${actor.name}: rose at 0 Hit Points, nothing ends`); return; }
    }
    const done = new Set();
    for ( const e of entries ) await endEntry(e, "incapacitated", scene, done);
  });
}

/** 0 HP: the bearer and/or the caster whose effects run on others, as `zeroHp` says (Warding Bond: the caster only, issue #150) ; §270 : blessé par un allié du lanceur. */
async function onUpdateActor(actor, changes) {
  const temp = foundry.utils.getProperty(changes, "system.attributes.hp.temp");
  if ( (temp !== undefined) && !(Number(temp) > 0) ) await onTempHpGone(actor);
  const hp = foundry.utils.getProperty(changes, "system.attributes.hp.value");
  if ( hp === undefined ) return;
  if ( hp > 0 ) return onHurt(actor);
  const scene = actor.isToken ? actor.token?.parent : (actor.getActiveTokens?.(false, true)?.[0]?.parent ?? canvas?.scene);
  const entries = endingEffects(actorsOf(scene)).filter(e => zeroHpEnds(e.rule.zeroHp, { isBearer: e.actor === actor, isCaster: e.item.actor === actor }));
  if ( !entries.length ) return;
  return enqueue(`endsWhen:${actor.uuid}`, async () => {
    const done = new Set();
    for ( const e of entries ) await endEntry(e, "zeroHp", scene, done);
  });
}

/** Arcana lot 4: the bearer's Temporary Hit Points ran out — its effects whose rule says `tempHpGone` end (Durable Summons; F2: only the listed effects when it names some). */
async function onTempHpGone(actor) {
  const entries = endingEffects([actor]).filter(e => (e.actor === actor) && ((e.rule.tempHpGone === true)
    || (Array.isArray(e.rule.tempHpGone) && e.rule.tempHpGone.some(id => comesFromItemEffect(e.effect, id)))));
  if ( !entries.length ) return;
  const scene = actor.isToken ? actor.token?.parent : (actor.getActiveTokens?.(false, true)?.[0]?.parent ?? canvas?.scene);
  return enqueue(`endsWhen:${actor.uuid}`, async () => {
    const done = new Set();
    for ( const e of entries ) await endEntry(e, "tempHpGone", scene, done);
  });
}

/** F8: the item's uses ran out — the effects its `endsWhen.usesSpent` names end on its owner (Elminster's Effulgent Spheres: no sphere left). */
async function onItemUsesSpent(item, changes) {
  const actor = item?.parent;
  const ids = rulesOf(item)?.usesSpent;
  if ( !ids || (actor?.documentName !== "Actor") || !foundry.utils.hasProperty(changes, "system.uses.spent") || !usesSpentEnds(item.system?.uses) ) return;
  const entries = endingEffects([actor]).filter(e => (e.item === item) && ids.some(id => comesFromItemEffect(e.effect, id)));
  if ( !entries.length ) return;
  const scene = actor.isToken ? actor.token?.parent : (actor.getActiveTokens?.(false, true)?.[0]?.parent ?? canvas?.scene);
  return enqueue(`endsWhen:${actor.uuid}`, async () => {
    const done = new Set();
    for ( const e of entries ) await endEntry(e, "usesSpent", scene, done);
  });
}

async function onHurt(actor) {
  const scene = actor.isToken ? actor.token?.parent : (actor.getActiveTokens?.(false, true)?.[0]?.parent ?? canvas?.scene);
  const entries = endingEffects([actor]).filter(e => e.rule.allyDamages && hurtByCasterAlly(actor, e.item.actor, scene));
  if ( !entries.length ) return;
  return enqueue(`endsWhen:${actor.uuid}`, async () => {
    const done = new Set();
    for ( const e of entries ) await endEntry(e, "allyDamages", scene, done);
  });
}

/**
 * §270 : le lanceur vient d'utiliser une activité qui vise une autre créature que le porteur — un jet d'attaque contre elle, ou un sort sur
 * un ennemi (Duel forcé : « si vous effectuez un jet d'attaque contre une créature autre que la cible, si vous lancez un sort sur un
 * ennemi autre que la cible »). Le message d'utilisation porte ses cibles.
 */
async function onUsage(message) {
  if ( message.type !== "usage" ) return;
  const activity = message.getAssociatedActivity?.();
  const caster = activity?.actor;
  if ( caster && !replaysUse(message.flags?.[MODULE_ID]) ) await onReused(activity, caster);
  const targets = (message.system?.targets ?? []).map(t => fromUuidSync(t.token ?? "", { strict: false })).filter(Boolean);
  if ( !caster || !targets.length ) return;
  const scene = targets[0].parent;
  const entries = endingEffects(actorsOf(scene)).filter(e => e.rule.casterTargetsOther && (e.item.actor === caster) && (e.item !== activity.item));
  if ( !entries.length ) return;
  const casterToken = tokenIn(caster, scene);
  return enqueue(`endsWhen:${caster.uuid}`, async () => {
    const done = new Set();
    for ( const e of entries ) {
      const bearer = tokenIn(e.actor, scene);
      const others = targets.filter(t => t !== bearer);
      const breaks = (activity.type === "attack") ? others.length > 0
        : (isSpellCast(activity.item) && others.some(t => casterToken && areEnemies(casterToken, t)));
      if ( breaks ) await endEntry(e, "casterTargetsOther", scene, done);
    }
  });
}

/**
 * A replay of a former use — a repeated save, a zone tick, a recast under Concentration — is not a new use. A save the Core plays on a
 * hit (`hitRider`, `smite`: adapter/areas/areas.mjs `strikeAgainst`, flagged as a "cunningStrike" tick) is one: the option is used again.
 */
function replaysUse(flags) {
  return isReplayUsage(flags) && (flags?.areaTick?.event !== "cunningStrike");
}

/**
 * `reused`: the activity that placed the effect is used again by its owner — its former effects end, on every creature of the scene
 * (Grasping Shot: "…or until you use this option again"). Read on the new use's card, before that use places anything: only the
 * former effects are there.
 */
async function onReused(activity, caster) {
  const scene = tokenIn(caster, canvas?.scene) ? canvas.scene
    : (caster.getActiveTokens?.(false, true)?.[0]?.parent ?? canvas?.scene);
  const usedPlaces = (activity.effects?.length ?? 0) > 0;
  const entries = endingEffects(sceneActorsOf(scene)).filter(e => e.rule.reused && (e.item === activity.item) && (e.item.actor === caster)
    && reusedEnds({ placedBy: originActivityIdOf(e.effect, e.item), used: activity.id, usedPlaces }));
  if ( !entries.length ) return;
  return enqueue(`endsWhen:${caster.uuid}`, async () => {
    const done = new Set();
    for ( const e of entries ) await endEntry(e, "reused", scene, done);
  });
}

/**
 * `unperceived`: the bearer can neither see nor hear the caster (Hypnotic Presence). Sight: the Core's vision at committed positions
 * (adapter/vision/vision.mjs `canSee`: walls, light, senses, Invisible, Blinded); hearing: walls and surfaces that stop sound, Deafened,
 * Silence, a hidden caster (adapter/vision/hearing.mjs `canHear`). Caster off the scene, or a vision that can't tell: nothing is judged.
 */
function unperceivedBy({ actor, item }, scene) {
  const bearer = tokenIn(actor, scene);
  const caster = tokenIn(item.actor, scene);
  if ( !bearer || !caster || (bearer === caster) ) return false;
  return unperceivedEnds({ sees: canSee(bearer, caster), hears: canHear(bearer, caster) });
}

/** Porteur et lanceur sont-ils trop éloignés ? Lanceur absent de la scène : on ne juge pas. */
function apartTooFar({ actor, item, rule }, scene) {
  const bearer = tokenIn(actor, scene);
  const caster = tokenIn(item.actor, scene);
  if ( !bearer || !caster || (bearer === caster) ) return false;
  const { value, units } = distanceBetween(bearer, caster);
  return tooFarApart(value, lengthIn(rule.apart.distance, rule.apart.units, units));
}

/** Un token a bougé : les liens à distance qui le concernent, porteur ou lanceur (`apart.at` : "move", par défaut). */
async function onMoveToken(tokenDoc) {
  const scene = tokenDoc.parent;
  const moved = tokenDoc.actor;
  if ( !moved ) return;
  const entries = endingEffects(sceneActorsOf(scene)).filter(e => ((e.rule.apart || e.rule.unperceived)
    && ((e.actor === moved) || (e.item.actor === moved))) || (e.rule.leavesArea && (e.actor === moved)));
  if ( !entries.length ) return;
  return enqueue(`endsWhen:apart:${scene.id}`, async () => {
    const done = new Set();
    for ( const e of entries ) {
      // `leavesArea`: the bearer now stands outside every area its mark holds (Tiny Hut), judged once the move is laid down.
      if ( e.rule.leavesArea && (e.actor === moved) && (tokenDoc.movement?.state !== "pending")
        && leftHeldAreas(e.effect, tokenDoc, isInside) ) await endEntry(e, "leavesArea", scene, done);
      else if ( e.rule.apart && ((e.rule.apart.at ?? "move") === "move") && apartTooFar(e, scene) ) await endEntry(e, "apart", scene, done);
      // Only when the bearer or the caster moves: walls stand still, and a creature in between blocks neither sight nor sound.
      else if ( e.rule.unperceived && unperceivedBy(e, scene) ) await endEntry(e, "unperceived", scene, done);
    }
  });
}

/** La fin du tour du lanceur : les liens jugés à ce moment (`apart.at: "casterTurnEnd"`, Duel forcé). */
async function onTurnChange(combat, prior) {
  const caster = combat.combatants.get(prior?.combatantId)?.actor ?? null;
  const scene = combat.scene ?? canvas?.scene;
  if ( !scene ) return;
  // `unperceived` is judged at every turn change, whoever's turn ends: the caster may have turned Invisible, a light gone out, a
  // Silence been cast, without anyone moving.
  const entries = endingEffects(sceneActorsOf(scene)).filter(e => ((e.rule.apart?.at === "casterTurnEnd") && (e.item.actor === caster))
    || e.rule.unperceived);
  if ( !entries.length ) return;
  return enqueue(`endsWhen:apart:${scene.id}`, async () => {
    const done = new Set();
    for ( const e of entries ) {
      if ( (e.rule.apart?.at === "casterTurnEnd") && (e.item.actor === caster) && apartTooFar(e, scene) ) await endEntry(e, "apart", scene, done);
      else if ( e.rule.unperceived && unperceivedBy(e, scene) ) await endEntry(e, "unperceived", scene, done);
    }
  });
}

/** L'utilisation est résolue et n'a affecté personne : la concentration du sort tombe (réglage `endUnaffected`). */
async function onResolution(resolution) {
  if ( ![STEPS.DONE, STEPS.MISSED].includes(resolution?.step) ) return;
  if ( !game.settings.get(MODULE_ID, END_UNAFFECTED_SETTING) ) return;
  // §275 : un rejeu (sauvegarde répétée, zone, relance) ne dit pas que le sort n'affecte plus personne.
  if ( isReplayUsage(game.messages.get(resolution.carrier)?.flags?.[MODULE_ID]) ) return;
  const item = fromUuidSync(resolution.activity ?? "", { strict: false })?.item;
  const rule = rulesOf(item);
  if ( !rule?.unaffected || !nobodyAffected(resolution, rule.unaffected) ) return;
  const concentration = concentrationOn(item);
  if ( !concentration ) return;
  await concentration.delete();
  log(`${item.name}: nobody affected, concentration ends`);
  const caster = item.actor.isToken ? item.actor.token : item.actor.getActiveTokens?.(false, true)?.[0];
  if ( caster ) notice(caster, item.name, "effectOff", { all: true, action: "spellEnds", outcome: "success" });
  await say({ actor: item.actor }, locEsc("FinGenerique.unaffected", { item: item.name, name: item.actor.name }),
    { ended: { item: item.uuid, actor: item.actor.uuid, reason: "unaffected" } });
}

/**
 * §288 : « vous pouvez mettre un terme prématuré au sort en recourant à l'une des fonctions spéciales » (Dissipation du mal et du bien :
 * Renvoi, Rupture d'enchantement) — l'utilisation faite, la concentration du lanceur sur l'item tombe (dnd5e retire ce qui en dépend).
 */
async function onUsedEnding(activity) {
  const ids = contentOf(activity?.item).entry?.endsOnUse;
  if ( !ids?.includes(activity.id) || !activity.actor?.isOwner ) return;
  const concentration = concentrationOn(activity.item);
  if ( !concentration ) return;
  await activity.actor.endConcentration(concentration);
  const token = activity.actor.getActiveTokens?.(false, true)?.[0] ?? null;
  if ( token ) notice(token, activity.item.name, "effectOff", { all: true, action: "spellEnds", outcome: "success" });
  log(`${activity.item.name}: ${activity.name || activity.id} used, the spell ends`);
}

/**
 * §495 (brique B15) : un soin magique reçu — les effets dont la règle `endsWhen.healedByMagic` vise ce porteur prennent fin.
 * `dnd5e.applyDamage` ne tourne que chez le client qui applique, lequel possède l'acteur (dnd5e l'exige pour écrire ses PV) :
 * la fin est jouée là. La source : la carte d'origine que le moteur passe (`origin`, adapter/engine/messages.mjs) ou celle du bouton
 * « Appliquer » de dnd5e (`originatingMessage`).
 */
async function onHealed(actor, amount, options) {
  if ( !(amount < 0) || !actor?.isOwner ) return;
  const entries = endingEffects([actor]).filter(e => e.rule.healedByMagic);
  if ( !entries.length ) return;
  const message = [options?.originatingMessage, options?.origin].find(m => m?.getAssociatedActivity) ?? null;
  const activity = message?.getAssociatedActivity?.() ?? null;
  const use = activity?.item ? { spellCast: isSpellCast(activity.item), item: itemFacts(activity.item), activityType: activity.type } : null;
  if ( !healsMagically(amount, use) ) {
    log(`${actor.name}: healed (${-amount}) without magic${activity ? ` (${activity.item.name})` : ""}, ${entries.map(e => e.effect.name).join(", ")} remains`);
    return;
  }
  const scene = actor.isToken ? actor.token?.parent : (actor.getActiveTokens?.(false, true)?.[0]?.parent ?? canvas?.scene);
  return enqueue(`endsWhen:${actor.uuid}`, async () => {
    const done = new Set();
    for ( const e of entries ) await endEntry(e, "healedByMagic", scene, done);
  });
}

export function registerEndings() {
  game.settings.register(MODULE_ID, END_UNAFFECTED_SETTING, {
    name: `DND5ECOMBAT.Reglage.${END_UNAFFECTED_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${END_UNAFFECTED_SETTING}.Aide`,
    scope: "world", config: true, type: Boolean, default: true
  });
  route("deleteActiveEffect", onDeleteEffect, { executor: true, label: "effect end: next effect not applied" });
  route("updateItem", onUpdateItem, { executor: true, label: "effect end on armor: not played" });
  route("updateItem", onItemUsesSpent, { executor: true, label: "effect end when the item's uses ran out: not played" });
  route("updateActor", onUpdateActor, { executor: true, label: "effect end at 0 HP: not played" });
  route("dnd5e.applyDamage", onHealed, { label: "effect end on magical healing: not played" });
  route("createActiveEffect", onIncapacitated, { executor: true, label: "effect end when Incapacitated: not played" });
  route("createChatMessage", onUsage, { executor: true, label: "effect end when the caster targets another creature: not judged" });
  route("moveToken", onMoveToken, { executor: true, label: "effect end by distance: not judged" });
  route("combatTurnChange", onTurnChange, { executor: true, label: "effect end by distance at turn end: not judged" });
  route("dnd5e.postUseActivity", activity => onUsedEnding(activity), { label: "spell ended by a special function: not ended" });
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`endsWhen:resolution:${resolution?.id}`, () => onResolution(resolution)),
    { executor: true, label: "concentration end when nobody is affected: not played" });
}
