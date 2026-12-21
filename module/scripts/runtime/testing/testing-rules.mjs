/**
 * Fonctions de test (api.mcp) : règles du tour et de la résolution — fins d'effets, abri, perception, avantage, sauvegardes,
 * soins et dégâts, aides aux tests, budget, présage, utilisation, factions, furtivité. Extrait de runtime/testing/testing.mjs.
 */

import { potionOptions } from "../items/potion-choice.mjs";
import { potionChoiceActivity } from "../../adapter/items/potions.mjs";
import { masterySlots } from "../../core/attack/mastery.mjs";
import { baseWeapons, chosenMasteries, masterySourcesOf, restAllowanceOf } from "../../adapter/attack/mastery.mjs";
import { judgeMasteries } from "../attack/mastery-choices.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { selfSwitchOf } from "../spells/enchant.mjs";
import { naturalOneFor } from "../rolls/natural-one.mjs";
import { combatantFor, readBudget, rangeOf, currentTurnKey } from "../../adapter/turn/turn.mjs";
import { attacksLog, attackedDuring } from "../../adapter/attack/attacked-this-turn.mjs";
import { useIssues, legendaryIssues, rangeProblems } from "../turn/turn.mjs";
import { readUnitFactors } from "../../adapter/movement/units.mjs";
import { movementCap } from "../engine/actions.mjs";
import { ownEndingsOf, endingsOn, endFor } from "../effects/action-end.mjs";
import { escapeGrapple } from "../attack/grapple.mjs";
import { escapeDcOf, grappleEffectsOf, grappleFacts } from "../../adapter/attack/grapple.mjs";
import { reactionsBlocked, actionOrBonusOnly, reactionState } from "../../adapter/engine/reactions.mjs";
import { saveChanceOf } from "../../adapter/attack/hitchance.mjs";
import { identifierOf, contentOf, worldOverrides, setWorldOverride } from "../../adapter/content/content.mjs";
import { verdictOf } from "../../adapter/content/verdict.mjs";
import { unregisterTable } from "../../content/index.mjs";
import { registerExternal } from "../content/content.mjs";
import { originItemOf } from "../../adapter/engine/facts.mjs";
import { placeRemoteEffect } from "../../adapter/effects/effects.mjs";
import { attackContext, areAdjacent, coverAgainst } from "../../adapter/effects/conditions.mjs";
import { attackModifiers } from "../../core/effects/conditions.mjs";
import { flankingAttackBonus } from "../../core/attack/flanking.mjs";
import { portentDice, portentOf, rollPortent } from "../../adapter/characters/portent.mjs";
import { aidsFor, isGuided } from "../../adapter/rolls/skill-aid.mjs";
import { requestSkillAid } from "../rolls/skill-aid.mjs";
import { coverFor } from "../../adapter/attack/cover.mjs";
import { coverPreviewOf } from "../../adapter/attack/cover-preview.mjs";
import { areEnemies } from "../../adapter/table/factions.mjs";
import { factionsApi } from "../table/factions.mjs";
import { coneOf } from "../../adapter/vision/cone.mjs";
import { canSee as canSeeToken } from "../../adapter/vision/vision.mjs";
import { sightingOf, passiveObservers } from "../../adapter/vision/search.mjs";
import { setHidden, check as stealthCheck, stealthViews } from "../vision/stealth.mjs";
import { pickableNear, pickUp, scatterZones } from "../items/scatter.mjs";
import { unlitZones, ignitableNear, ignite, fireTargetAt, igniteWithActivity } from "../areas/flammable.mjs";
import { lastingRegions, readAreaState } from "../../adapter/areas/areas.mjs";
import { isHidden, spottedBy } from "../../adapter/vision/stealth.mjs";
import { lightAt as lightAtPoint, tokenPoint as stealthPoint } from "../../adapter/vision/illumination.mjs";
import { sleep } from "../shared.mjs";
import { setReadyPlan } from "../turn/ready.mjs";
import { extinguish } from "../effects/burning.mjs";
import { upkeepsOf, canMaintain, maintain as maintainSpell } from "../spells/control.mjs";
import { fortifiedExtra } from "../characters/feats.mjs";
import { armCatalyst } from "../characters/catalyst.mjs";
import { canStandUp, standUp } from "../movement/prone.mjs";
import { isBurning } from "../../adapter/effects/burning.mjs";
import { readyOptionsOf, slotsFor, heldEffectOf } from "../../adapter/turn/ready.mjs";
import { finite, gmOnly, viewedToken } from "./testing-shared.mjs";
import { etherealWallsOf, etherealWallBetween } from "../../adapter/vision/plane.mjs";
import { requestGroupRoll, groupRollView, rollsApi } from "../rolls/group-roll.mjs";
import { useDespiteAntimagic } from "../spells/antimagic.mjs";

/**
 * §43.2 : les effets auxquels une action met fin — ceux du token (`own`), ceux qu'un autre lui retire (`byOther`) ; et le
 * geste : sans `targetId`, le token prend « S'échapper » pour lui-même ; avec, il met fin au premier effet de la cible.
 */
export function endings({ tokenId }) {
  const token = viewedToken({ tokenId });
  const tell = e => ({ effect: e.effect.id, name: e.effect.name, item: e.item.name, by: e.rule.by, roll: e.rule.roll ?? null, dc: e.check?.dc ?? null });
  return { own: ownEndingsOf(token.actor).map(tell), byOther: endingsOn(token).map(tell) };
}

/** K4 (§325) : les empoignades que subit un token — DD d'évasion, allonge de la prise, prise tenue. */
export function grappleState({ tokenId }) {
  const token = viewedToken({ tokenId });
  const factors = readUnitFactors();
  return grappleEffectsOf(token.actor).map(e => {
    const f = grappleFacts(e, token, factors);
    return { effect: e.id, name: e.name, escapeDc: escapeDcOf(e), reach: f?.reach ?? null, withinReach: f?.withinReach ?? null, distance: f?.distance ?? null };
  });
}

/**
 * §43.2 : sans `targetId`, le token `tokenId` s'échappe de son agrippement ; avec, il met fin au premier effet de la cible que son action
 * termine → `{ done }`.
 */
export async function actionEnd({ tokenId, targetId=null }) {
  const token = viewedToken({ tokenId });
  if ( !targetId ) { await escapeGrapple(token); return { done: true }; }
  const target = viewedToken({ tokenId: targetId });
  const ending = endingsOn(target)[0];
  return { done: ending ? await endFor(token, target, ending) : false };
}

/**
 * §62 : ce que le client voit à l'écran par les yeux d'un token — le MJ en prend le contrôle (sa vision devient celle de ce
 * token), on lit `isVisible` et le filtre de détection de chaque cible (le contour de l'ouïe, ou d'un mode spécial), puis le
 * contrôle d'avant est rendu.
 */
export async function perceived({ observerId, targetIds=[] }) {
  gmOnly();
  const observer = canvas.tokens.get(observerId);
  if ( !observer ) throw new Error(`token ${observerId} missing from the viewed scene`);
  const before = canvas.tokens.controlled.map(t => t.id);
  observer.control({ releaseOthers: true });
  canvas.perception.update({ initializeVision: true });
  await sleep(400);
  const out = {};
  for ( const id of targetIds ) {
    const token = canvas.tokens.get(id);
    if ( !token ) continue;
    const visible = token.isVisible;
    const color = token.detectionFilter?.uniforms?.outlineColor;
    out[id] = { name: token.name, visible, filter: visible && token.detectionFilter ? (color ? Array.from(color).map(c => Math.round(c * 100) / 100) : "autre") : null };
  }
  observer.release();
  for ( const id of before ) canvas.tokens.get(id)?.control({ releaseOthers: false });
  canvas.perception.update({ initializeVision: true });
  return out;
}

/** §172 : l'abri de la cible contre l'attaquant, tel que le verdict le calculera (`coverFor`), ou null. */
export function cover({ attackerId, targetId, itemId=null, effective=false }) {
  const attacker = canvas.scene?.tokens.get(attackerId);
  const target = canvas.scene?.tokens.get(targetId);
  if ( !attacker || !target ) throw new Error("token not found on the viewed scene");
  // §173 : avec l'attaque d'un item (une arme à distance devant le Mur de vent).
  const activity = itemId ? attacker.actor?.items.get(itemId)?.system.activities.find(a => a.type === "attack") ?? null : null;
  // §353 : `effective` — l'abri qui reste à l'attaque, une fois ôté ce que l'attaquant ignore (dons de tir, ennemi juré).
  if ( effective && activity ) return coverAgainst(attacker, target, activity, null, { quiet: true });
  return coverFor(attacker, target, { quiet: true, activity });
}

/** #33 : l'aperçu de l'abri (`api.ui.cover`) de la cible contre l'attaque d'un item de l'attaquant, sur ce client (le MJ : tout). */
export function coverPreview({ attackerId, targetId, itemId }) {
  const attacker = canvas.scene?.tokens.get(attackerId);
  const target = canvas.scene?.tokens.get(targetId);
  if ( !attacker || !target ) throw new Error("token not found on the viewed scene");
  const activity = attacker.actor?.items.get(itemId)?.system.activities.find(a => a.type === "attack") ?? null;
  if ( !activity ) throw new Error("attack activity not found");
  return coverPreviewOf(attacker, target, activity);
}

/**
 * Les valeurs calculées d'un token (données préparées par dnd5e, que le connecteur ne rend pas : il lit la source) : CA,
 * vitesses, PV, bonus aux attaques et aux sauvegardes — pour vérifier un effet passif sans passer par une attaque.
 */
export function stats({ tokenId }) {
  const tok = viewedToken({ tokenId });
  const actor = tok.actor;
  const a = actor?.system?.attributes ?? {};
  // dnd5e 6 range les bonus de jets sous `system.rolls` (`system.bonuses` ne garde que le DD de sort) et y traduit les
  // anciennes clés des effets (`system.bonuses.mwak.attack` → `system.rolls.attack.mwak.bonus`), vu en jeu le 2026-09-27.
  const rolls = actor?.system?.rolls ?? {};
  const attack = kind => rolls.attack?.[kind]?.bonus ?? "";
  return {
    ac: a.ac?.value ?? null, exhaustion: Number(a.exhaustion) || 0, hp: { value: a.hp?.value ?? null, max: a.hp?.max ?? null, tempmax: a.hp?.tempmax ?? 0 },
    speed: Object.fromEntries(Object.entries(a.movement ?? {}).filter(([, v]) => typeof v === "number")),
    // dnd5e 6 range les vitesses préparées sous `movement.speeds` (§295 : Forme gazeuse).
    speeds: { ...(a.movement?.speeds ?? {}) },
    bonuses: { mwak: attack("mwak"), rwak: attack("rwak"), msak: attack("msak"), rsak: attack("rsak"),
      save: rolls.ability?.save?.bonus ?? "" },
    size: actor?.system?.traits?.size ?? null,
    // §438 : les résistances préparées (effets à conditions de dnd5e 6.1 compris : Plénitude stellaire du Manuel 3.0.0).
    resistances: Array.from(actor?.system?.traits?.dr?.value ?? []),
    prof: a.prof ?? null,
    mods: Object.fromEntries(Object.entries(actor?.system?.abilities ?? {}).map(([k, v]) => [k, v.mod ?? null])),
    statuses: Array.from(actor?.statuses ?? []),
    // §494 (B14) : la limite de concentrations (préparée : effet tenu compris) et les sorts tenus.
    concentration: { limit: a.concentration?.limit ?? null, held: Array.from(actor?.concentration?.effects ?? []).map(e => e.id) },
    // K6 (§327) : Réactions perdues, action OU action Bonus (effets `noReactions`, `actionOrBonus`).
    reactionBlocked: reactionsBlocked(actor), actionOrBonus: actionOrBonusOnly(actor),
    // §501 (B21) : peut-elle réagir maintenant (budget du round, Neutralisé ou effet qui l'interdit, `reactions.loseOne`) ?
    reaction: actor ? reactionState(actor) : null,
    // §52 : la lumière du token telle que le cœur la rend (données préparées : effets `token.light.*` compris).
    light: (() => { const l = (tok?.document ?? tok)?.light ?? {}; return { bright: l.bright ?? 0, dim: l.dim ?? 0, angle: l.angle ?? 360,
      animation: l.animation?.type ?? null }; })()
  };
}

/** La chance d'échec de la sauvegarde que la pastille afficherait (§15.3), pour la comparer au vrai jet. */
export function saveChance({ casterId, targetId, itemId, activityId=null }) {
  const caster = viewedToken({ tokenId: casterId });
  const target = viewedToken({ tokenId: targetId });
  const item = caster.actor?.items.get(itemId);
  const activity = activityId ? item?.system.activities.get(activityId) : item?.system.activities.find(a => a.type === "save");
  const info = saveChanceOf(caster, target, activity);
  return info ? { ...info, dice: info.dice.map(d => ({ ...d })) } : null;
}

/**
 * Les raisons d'Avantage et de Désavantage que le moteur donnerait à cette attaque (core/effects/conditions.mjs), et les créatures
 * hostiles au contact de l'attaquant — pour comprendre un jet « normal » inattendu.
 */
export function attackReasons({ attackerId, targetId, itemId, attackMode=null }) {
  const origin = viewedToken({ tokenId: attackerId });
  const target = viewedToken({ tokenId: targetId });
  const activity = origin.actor?.items.get(itemId)?.system.activities.find(a => a.type === "attack");
  if ( !activity ) throw new Error("no attack on this item");
  const factors = readUnitFactors();
  const context = attackContext(origin, target, activity, attackMode, factors);
  const { advantage, disadvantage } = attackModifiers(context);
  const adjacentHostiles = origin.parent.tokens.filter(t => (t !== origin) && t.actor && !t.hidden
    && areEnemies(origin, t) && areAdjacent(origin, t, factors)).map(t => t.name);
  return { advantage: advantage.map(r => `${r.who}.${r.key}`), disadvantage: disadvantage.map(r => `${r.who}.${r.key}`), flankingBonus: flankingAttackBonus(context), adjacentHostiles };
}

/**
 * §27 : pose (ou retire, `entry: null`) l'entrée d'un identifiant dans la surcouche du monde, et rend celle qu'il y avait —
 * pour qu'un scénario la remette (Incantation puissante à la place d'Impact divin).
 */
export async function overrideContent({ identifier, entry=null }) {
  gmOnly();
  const before = worldOverrides()[identifier] ?? null;
  await setWorldOverride(identifier, entry);
  return { before };
}

/**
 * §29 : applique l'enchantement d'une activité (son premier profil, ou `profile`) à un item de l'acteur — ce que dnd5e fait par un
 * glisser-déposer sur la carte (Décharge répulsive sur la Décharge occulte). Rend l'id de l'effet posé.
 */
export async function enchant({ tokenId, itemId, activityId, targetItemId, profile=null }) {
  const actor = viewedToken({ tokenId }).actor;
  const activity = actor?.items.get(itemId)?.system.activities?.get(activityId);
  const target = actor?.items.get(targetItemId);
  if ( !activity || !target ) throw new Error("activity or item not found");
  const profileId = profile ?? activity.effects?.[0]?._id;
  // O9h (§363) : un enchantement de soi se pose sans les restrictions, comme dnd5e le fait (activity/enchant.mjs, `_triggerSubsequentActions`).
  let effect = await activity.applyEnchantment(profileId, target, { strict: !(activity.enchant?.self && (target === activity.item)) });
  // §435 : un objet qui s'enchante lui-même (Dague venimeuse, Courroux sauvage) — dnd5e ne crée rien, le moteur active le profil sur place
  // (runtime/spells/enchant.mjs) après le hook : l'attendre, et rendre ce profil ; ses riders sont déjà posés.
  if ( !effect ) {
    const switched = await selfSwitchOf(target);
    if ( switched ) return { effectId: switched.id, riders: 0, self: true };
  }
  // O8e (§348) : sans carte de chat, dnd5e ne crée pas les « riders » (activités et effets ajoutés par l'enchantement : « Swear Oath »
  // de l'Arc du serment) ; ils sont demandés ici comme la carte le ferait (`collectRiders`, chemin enchantmentProfile + activityId).
  // Arcana bench C2: dnd5e 6.x collects them itself when the enchantment is created (`ActiveEffect5e._onCreateOperation`, from the
  // effect's `origin.activity` / `origin.profile`) — asked again only when none came, else every rider activity was there twice.
  // Full pass 2026-12-05: the riders dnd5e made count too (Hammer of Thunderbolts read « 0 added » once dnd5e made them itself).
  const dependent = () => (target.system.activities?.filter(a => a.flags?.dnd5e?.dependentOn === effect.id).length ?? 0)
    + target.effects.filter(e => (e.id !== effect.id) && (e.flags?.dnd5e?.dependentOn === effect.id)).length;
  let made = effect ? dependent() : 0;
  for ( let n = 0; effect && !made && (n < 5); n++ ) {
    await new Promise(resolve => setTimeout(resolve, 200));
    made = dependent();
  }
  const riders = (effect && !made) ? (await effect.system?.collectRiders?.({ dnd5e: { enchantmentProfile: profileId, activityId } }) ?? []) : [];
  if ( riders.length ) await foundry.documents.modifyBatch(riders);
  return { effectId: effect?.id ?? null, riders: made || riders.length };
}

/** §23 : soigne un token comme le ferait un sort (`applyDamage` de type « healing ») ; rend ses PV avant et après. */
export async function heal({ tokenId, amount }) {
  const actor = viewedToken({ tokenId }).actor;
  const before = actor.system.attributes.hp.value;
  await actor.applyDamage([{ value: amount, type: "healing" }]);
  return { before, after: actor.system.attributes.hp.value };
}

/** §23 : des dégâts à un token, par `applyDamage` (résistances comprises) ; rend ses PV avant et après. */
export async function hurt({ tokenId, amount, type="bludgeoning", properties=[] }) {
  const actor = viewedToken({ tokenId }).actor;
  const before = actor.system.attributes.hp.value;
  // `properties` : celles du jet (« sil » : arme argentée, §78).
  await actor.applyDamage([{ value: amount, type, properties: new Set(properties) }]);
  return { before, after: actor.system.attributes.hp.value };
}

/** §23 : un jet de sauvegarde du token, sans fenêtre ; rend sa formule et son total. */
export async function rollSave({ tokenId, ability }) {
  const rolls = await viewedToken({ tokenId }).actor.rollSavingThrow({ ability }, { configure: false });
  return { formula: rolls?.[0]?.formula ?? null, total: rolls?.[0]?.total ?? null, d20: rolls?.[0]?.d20?.total ?? null };
}

/** §93 : ce qu'un 1 naturel déclenche chez la créature (le jet lui-même ne se force pas) — sans l'attendre : le scénario répond. */
export function naturalOne({ tokenId }) {
  naturalOneFor(viewedToken({ tokenId }).actor, "test").catch(err => console.error(err));
  return { started: true };
}

/** §90 : un test de compétence (`skill`) ou de caractéristique (`ability`), sans fenêtre ; ce qui suit le jet (dé ajouté) n'est pas attendu. */
export async function rollCheck({ tokenId, skill=null, ability=null }) {
  const actor = viewedToken({ tokenId }).actor;
  const rolls = skill ? await actor.rollSkill({ skill }, { configure: false }) : await actor.rollAbilityCheck({ ability }, { configure: false });
  return { formula: rolls?.[0]?.formula ?? null, total: rolls?.[0]?.total ?? null, d20: rolls?.[0]?.d20?.total ?? null };
}

/** §113 : les aides que la fenêtre d'un test de compétence ou d'outil proposerait à ce token. */
export function skillAids({ tokenId, skill=null, tool=null }) {
  return aidsFor(viewedToken({ tokenId }).actor, { skill, tool }).map(a => ({ kind: a.kind, helper: a.helper.name, token: a.token.id, self: a.self }));
}

/** §113 : l'aide demandée comme le ferait le bouton de la fenêtre ; rend si elle est donnée, et si l'Assistance est posée (attendue 10 s). */
export async function skillAid({ tokenId, helperTokenId, kind, skill=null, tool=null }) {
  const tester = viewedToken({ tokenId });
  const helper = viewedToken({ tokenId: helperTokenId }).actor;
  const granted = await requestSkillAid({ kind, helper, tester, skill, tool });
  let guided = skill ? isGuided(tester.actor, skill) : false;
  for ( let waited = 0; granted && (kind === "guidance") && !guided && (waited < 10000); waited += 250 ) {
    await sleep(250);
    guided = isGuided(tester.actor, skill);
  }
  return { granted, guided };
}

/**
 * Ce qui cloche dans une utilisation (légalité du tour, états), sans l'utiliser ; `cost` force le coût (« bonus », « reaction »).
 * `attackMode`: dnd5e's attack mode, as chosen by the click (§532: `offhand`, the Light extra attack).
 */
export function issues({ tokenId, itemId, activityType=null, activityId=null, cost=null, attackMode=null }) {
  const item = viewedToken({ tokenId }).actor?.items.get(itemId);
  const activity = activityId ? item?.system.activities.get(activityId)
    : item?.system.activities.find(a => !activityType || (a.type === activityType));
  if ( !activity ) throw new Error("activity not found");
  const use = useIssues(activity, { cost, attackMode });
  // K5 (§326) : les soucis d'une action légendaire (son tour, plus d'action, une par tour).
  return [...use.lines, ...legendaryIssues(activity, use.combatant, use.own)];
}

/** §236 : la portée que le moteur applique à une activité (règles de contenu comprises : Sniper de sorts, Fureur élémentaire améliorée). */
export function range({ tokenId, itemId, activityType=null }) {
  const activity = viewedToken({ tokenId }).actor?.items.get(itemId)?.system.activities.find(a => !activityType || (a.type === activityType));
  if ( !activity ) throw new Error("activity not found");
  return rangeOf(activity);
}

/** O8h (§351) : les soucis de portée (hors de portée, portée longue, trop près) d'une activité contre ces cibles, désignées ici. */
export function rangeCheck({ tokenId, itemId, targetIds=[], activityType=null }) {
  const activity = viewedToken({ tokenId }).actor?.items.get(itemId)?.system.activities.find(a => !activityType || (a.type === activityType));
  if ( !activity ) throw new Error("activity not found");
  targetIds.forEach((id, i) => canvas.tokens.get(id)?.setTarget(true, { releaseOthers: i === 0 }));
  const { problems } = rangeProblems(activity);
  for ( const id of targetIds ) canvas.tokens.get(id)?.setTarget(false, { releaseOthers: false });
  return problems;
}

/** Issue #31 : ce que la Combat UI lirait pour la potion `itemId` du token (`api.ui.potion`), ou null. */
export function potionOptionsOf({ tokenId, itemId }) {
  const token = viewedToken({ tokenId });
  const item = token.actor?.items.get(itemId);
  return potionOptions(potionChoiceActivity(item));
}

/** §20 : le budget du tour d'un combattant (action, action Bonus, Foncer, Se désengager, Vitesse à 0, déplacement en plus). */
export function budget({ tokenId }) {
  const token = viewedToken({ tokenId });
  const combatant = token.actor ? combatantFor(token.actor) : null;
  return combatant ? { ...readBudget(combatant), combatantId: combatant.id, cap: finite(movementCap(token)) } : null;
}

/**
 * §492 : le registre « qui a attaqué qui ce tour » du combat en cours, et, entre deux tokens, les genres d'attaque de `sourceId` contre
 * `targetId` pendant ce tour.
 */
export function attacksThisTurn({ sourceId=null, targetId=null }={}) {
  const source = sourceId ? viewedToken({ tokenId: sourceId }).actor : null;
  const target = targetId ? viewedToken({ tokenId: targetId }).actor : null;
  return { turn: currentTurnKey(), log: attacksLog(), kinds: (source && target) ? attackedDuring(source, target) : null };
}

/**
 * §19.9 : sous quel identifiant le moteur reconnaît chaque item d'un token, d'où il le tient (item, source, compendium, nom) et
 * les clés de contenu qui s'y attachent — pour les items premium sans identifiant (Ravenloft), traduits par Babele.
 */
export function identify({ tokenId }) {
  const actor = viewedToken({ tokenId }).actor;
  return (actor?.items ?? []).map(item => {
    const { id, from, alias=null } = identifierOf(item);
    return { item: item.name, id: item.id, identifier: id, from, alias, rules: Object.keys(contentOf(item).entry ?? {}), triggers: contentOf(item).entry?.triggers ?? null };
  }).filter(r => r.rules.length || (r.from !== "item"));
}

/**
 * The verdict on each item of a token (`api.content.verdict`), or on the item `itemId` alone — beside the keys `contentOf` merges
 * for it (`read`), so that a scenario can hold the two readings equal — and the merged entry itself (`entry`), role selectors
 * resolved to the item's own ids.
 */
export function verdict({ tokenId, itemId=null }) {
  const actor = viewedToken({ tokenId }).actor;
  return Array.from(actor?.items ?? []).filter(item => !itemId || (item.id === itemId)).map(item => (
    { item: item.name, id: item.id, read: Object.keys(contentOf(item).entry ?? {}), entry: contentOf(item).entry, verdict: verdictOf(item) }));
}

/**
 * Registers a content table under `source` as another module would (`api.content.register`), or withdraws it (`table: null`) —
 * for a scenario that needs a registered layer, with its `sources` and `aliases` if any. Returns what the registration returned.
 */
export function contentTable({ source, table=null, sources={}, aliases={} }) {
  gmOnly();
  if ( table === null ) return { unregistered: unregisterTable(source) };
  return registerExternal(source, table, { sources, aliases });
}

/**
 * §335 : la donnée source d'un objet d'un token, aux chemins demandés (`effect:<id>:<chemin>` pour un effet de l'objet) — ce qu'une
 * correction de donnée premium a écrit.
 */
export function itemData({ tokenId, itemId, paths=[] }) {
  const item = viewedToken({ tokenId }).actor?.items.get(itemId);
  if ( !item ) throw new Error(`item ${itemId} not found`);
  const source = item.toObject();
  const read = path => {
    const m = path.match(/^effect:([^:]+):(.*)$/);
    if ( !m ) return foundry.utils.getProperty(source, path);
    const effect = source.effects.find(e => e._id === m[1]);
    return effect ? foundry.utils.getProperty(effect, m[2]) : undefined;
  };
  return Object.fromEntries(paths.map(p => [p, read(p) ?? null]));
}

/**
 * §36 : les jets notés du Présage d'un token — `roll: true` les lance comme au Repos long ; `rolls: [n…]` les fixe (scénario : des
 * valeurs connues) ; `clear: true` les efface. Rend le nombre de d20 du devin et son état.
 */
export async function portent({ tokenId, roll=false, rolls=null, clear=false }) {
  const actor = viewedToken({ tokenId }).actor;
  if ( !actor ) throw new Error("token without an actor");
  if ( clear ) await actor.unsetFlag(MODULE_ID, "portent");
  else if ( Array.isArray(rolls) ) await actor.setFlag(MODULE_ID, "portent", { rolls, turn: null });
  else if ( roll ) await rollPortent(actor);
  return { dice: portentDice(actor), ...portentOf(actor) };
}

/**
 * MJ : utilise l'item `itemId` du token comme un clic sur la fiche de dnd5e (`item.use({ event })`, sans le moteur ni la fenêtre
 * d'activité forcée), le MJ ayant désigné `targetIds` ; n'attend pas la suite → `{ started }`. §436 : dans un champ antimagie, dnd5e n'y trouve aucune activité permise.
 */
export function sheetUse({ tokenId, itemId, targetIds=null }) {
  gmOnly();
  const item = canvas.scene?.tokens.get(tokenId)?.actor?.items.get(itemId);
  if ( !item ) throw new Error("item not found");
  if ( Array.isArray(targetIds) ) {   // les cibles désignées du MJ, comme à la table avant le clic
    for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false });
    for ( const id of targetIds ) canvas.tokens.get(id)?.setTarget(true, { releaseOthers: false });
  }
  item.use({ event: null }).catch(err => console.error(`${MODULE_ID} | sheetUse`, err));
  return { started: true };
}

/**
 * Une activité utilisée comme au clic (§47) : pose de zone de dnd5e comprise — à la différence de `use-activity` du connecteur,
 * qui la coupe (`create.measuredTemplate: false`). Sans emplacement ; la fenêtre de dnd5e, si elle s'ouvre, est relevée puis validée ; réactions du MJ refusées. Rend la carte
 * d'utilisation et les régions nées de cette activité dans les 3 s (une pose interactive, elle, attendrait un clic : rien).
 * `slot` : l'emplacement choisi (`"spell5"`), pour un sort lancé à un niveau plus haut.
 */
export async function use({ tokenId, itemId, activityType=null, activityId=null, extra=null, consume=false, slot=null }) {
  gmOnly();
  const token = canvas.scene?.tokens.get(tokenId);
  const item = token?.actor?.items.get(itemId);
  // §438 : `activityId` — une activité nommée (Esprits gardiens du Manuel 3.0.0 : la zone est posée par « Cast Spell »).
  const activity = activityId ? item?.system.activities.get(activityId)
    : item?.system.activities.find(a => !activityType || (a.type === activityType));
  if ( !activity ) throw new Error("activity not found");
  const before = new Set(canvas.scene.regions.map(r => r.id));
  const mine = () => canvas.scene.regions.filter(r => !before.has(r.id) && (r.getFlag("dnd5e", "activity") === activity.uuid));
  // La fenêtre d'utilisation de dnd5e, si elle s'ouvre, est relevée (avec ou sans case « Placer le gabarit ») puis validée.
  let dialog = null;
  const hook = Hooks.on("renderActivityUsageDialog", (app, element) => {
    dialog = { templateBox: !!element.querySelector('[name="create.measuredTemplate"]') };
    setTimeout(() => element.querySelector('button[type="submit"], [data-action="use"]')?.click(), 100);
  });
  let used;
  // `consume` : comme un vrai clic, ressources dépensées (§77 : sans charge, la fenêtre « Plus de charge » du MJ).
  // §436 : comme un clic du moteur — sous le statut `antimagic`, sa fenêtre forçable avant le refus sec de dnd5e.
  try { used = await useDespiteAntimagic(activity, more => activity.use({ ...(consume ? {} : { consume: false }), ...(slot ? { spell: { slot } } : {}),
    [MODULE_ID]: { confirmed: true, autoReact: "none", ...(extra ?? {}), ...more } }, { configure: true })); }
  finally { Hooks.off("renderActivityUsageDialog", hook); }
  for ( let i = 0; (i < 30) && !mine().length; i++ ) await sleep(100);
  return {
    messageId: used?.message?.id ?? null,
    dialog,
    regions: mine().map(r => ({ id: r.id, shapes: r.shapes.map(s => s.type), attachedTo: r.attachment?.token?.id ?? r.attachment?.token ?? null,
      elevation: { bottom: r.elevation.bottom, top: r.elevation.top } }))
  };
}

/** §53 : pour chaque effet d'un token, l'item d'origine que le moteur retrouve (item détruit : relu dans le message). */
export function effectOrigins({ tokenId }) {
  const actor = viewedToken({ tokenId }).actor;
  return (actor?.effects ?? []).map(e => {
    const item = originItemOf(e);
    return { id: e.id, effect: e.name, origin: e.origin ?? null, systemOrigin: e.system?.origin ?? null, item: item?.name ?? null,
      identifier: item ? identifierOf(item).id : null, statuses: Array.from(e.statuses ?? []), disabled: !!e.disabled,
      // §436 : suspendu (antimagie de dnd5e 6.1 : `system.magical` sous le statut `antimagic`), marqué magique.
      suppressed: !!e.isSuppressed, magical: !!e.system?.magical };
  });
}

/**
 * §181 : les factions, pour un scénario. `op` : `state` (réglage, rancunes, factions des tokens donnés), `snapshot` / `restore`
 * (le réglage entier, `value`), `add` ({ name } → id), `relation` ({ a, b } faction ids, `relation` ou null), `assign`
 * ({ tokenIds, faction|null, actor }), `between` ({ aId, bId } tokens → relation), `grudges` ({ clear }), `stance`,
 * `window` (#275: the Factions window opened through the public API, its edit table unfolded and scrolled to the bottom → its
 * size against the viewport and whether the Save button can be reached; closed again unless `keepOpen`).
 */
export async function factions({ op="state", tokenIds=[], faction=null, actor=false, a, b, relation=null, aId, bId, name, value, clear=false, stance=null, keepOpen=false }={}) {
  const scene = canvas.scene;
  const tokens = tokenIds.map(id => viewedToken({ tokenId: id }));
  switch ( op ) {
    case "snapshot": return { value: foundry.utils.deepClone(game.settings.get(MODULE_ID, "factions")), grudges: scene.getFlag(MODULE_ID, "grudges") ?? [] };
    case "restore":
      await game.settings.set(MODULE_ID, "factions", value);
      if ( clear ) await scene.unsetFlag(MODULE_ID, "grudges");
      return { restored: true };
    case "add": return { id: await factionsApi.add({ name }) };
    case "relation": await factionsApi.setRelation(a, b, relation); return { relations: factionsApi.relations() };
    case "assign": await factionsApi.assign(tokens.map(t => (actor ? t.baseActor : t)), faction); return { factions: tokens.map(t => factionsApi.of(t)) };
    case "between": return { relation: factionsApi.relation(viewedToken({ tokenId: aId }), viewedToken({ tokenId: bId })) };
    case "grudges": if ( clear ) await factionsApi.grudge(null, null, { clear: true, scene }); return { grudges: factionsApi.grudges(scene) };
    case "stance": for ( const t of tokens ) await factionsApi.stance(t, stance); return { stances: tokens.map(t => t.getFlag(MODULE_ID, "stance") ?? null) };
    case "window": return factionsWindow({ keepOpen });
    default: return {
      relations: factionsApi.relations(), grudges: factionsApi.grudges(scene),
      tokens: tokens.map(t => ({ name: t.name, faction: factionsApi.of(t), disposition: t.disposition }))
    };
  }
}

/** #275: the Factions window's layout — see `factions({ op: "window" })`. */
async function factionsWindow({ keepOpen=false }={}) {
  gmOnly();
  const app = await game.modules.get(MODULE_ID).api.factions.open();
  try {
    await sleep(300);
    const root = app.element;
    const details = root.querySelector(".das-factions__edit");
    if ( details ) details.open = true;
    await sleep(200);
    const content = root.querySelector(".window-content");
    const header = root.querySelector(".window-header");
    const save = root.querySelector("[data-action=save]");
    const box = el => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) }; };
    const before = { scrollHeight: content.scrollHeight, clientHeight: content.clientHeight };
    content.scrollTop = content.scrollHeight;
    await sleep(150);
    const contentBox = box(content);
    const saveBox = box(save);
    return {
      viewport: window.innerHeight, window: box(root), header: box(header), content: contentBox, save: saveBox, ...before,
      overflowY: getComputedStyle(content).overflowY, scrollTop: Math.round(content.scrollTop),
      rows: root.querySelectorAll("tr.das-faction-row").length, editRows: root.querySelectorAll("tr[data-edit]").length,
      saveReachable: (saveBox.height > 0) && (saveBox.top >= contentBox.top - 1) && (saveBox.bottom <= contentBox.bottom + 1)
    };
  } finally { if ( !keepOpen ) await app.close(); }
}

/** §182 : l'observateur voit-il la cible (vision du moteur), et son cône. */
export function sees({ observerId, targetId }) {
  const observer = viewedToken({ tokenId: observerId });
  const target = viewedToken({ tokenId: targetId });
  return { sees: canSeeToken(observer, target), cone: coneOf(observer), sighting: sightingOf(observer, target) };
}

/**
 * §211 : Se tenir prêt, pour un scénario — sans `name`, ce que le token peut préparer et son plan ; avec, le plan rangé (l'option dont
 * le nom contient `name`, le déclencheur, la créature `targetId`, l'emplacement le plus bas pour un sort), sans la fenêtre.
 */
export async function ready({ tokenId, name=null, trigger="enters", targetId=null }={}) {
  gmOnly();
  const token = viewedToken({ tokenId });
  const actor = token.actor;
  const options = readyOptionsOf(actor);
  const state = () => {
    const combatant = combatantFor(actor);
    const held = heldEffectOf(actor);
    return { options: options.map(o => ({ name: o.name, spell: o.spell, level: o.level, reach: o.reach })),
      plan: combatant ? (readBudget(combatant).readied ?? null) : null, held: held ? { id: held.id, name: held.name } : null,
      slots: Object.fromEntries(Object.entries(actor.system.spells ?? {}).map(([k, v]) => [k, v?.value ?? 0])) };
  };
  if ( !name ) return state();
  const option = options.find(o => o.name.toLowerCase().includes(String(name).toLowerCase()));
  if ( !option ) throw new Error(`nothing to ready named "${name}"`);
  const slot = (option.spell && (option.level > 0)) ? (slotsFor(actor, option.level)[0]?.key ?? null) : null;
  const target = targetId ? token.parent.tokens.get(targetId)?.uuid ?? null : null;
  const plan = await setReadyPlan(actor, { option, trigger, target, slot });
  return { set: !!plan, ...state() };
}

/** §212 : En feu, pour un scénario — l'état, et `extinguish` : éteindre ses flammes comme l'entrée du menu. */
export async function burning({ tokenId, extinguish: put=false }={}) {
  gmOnly();
  const token = viewedToken({ tokenId });
  const out = { burning: isBurning(token.actor) };
  if ( put ) out.extinguished = await extinguish(token);
  return { ...out, after: isBurning(token.actor), statuses: Array.from(token.actor?.statuses ?? []) };
}

/** §184 : la Furtivité BG3, pour un scénario. `op` : `state` | `set` ({ on }) | `check` | `forget`. */
export async function stealth({ op="state", tokenId, on=true }={}) {
  const token = viewedToken({ tokenId });
  if ( op === "set" ) await setHidden(token, on);
  if ( op === "check" ) await stealthCheck(token.parent);
  // O9g (§361) : la Perception passive de chaque ennemi contre ce token (Cape elfique : −5).
  if ( op === "observers" ) return passiveObservers(token.document ?? token).map(o => ({ name: o.token.name, passive: o.passive }));
  const point = lightAtPoint(stealthPoint(token));
  // Par nom ; deux observateurs du même nom (deux Bandits) se distinguent par leur id, sinon l'un cacherait l'autre.
  const names = token.parent.tokens.contents.map(t => t.name);
  const label = id => {
    const name = token.parent.tokens.get(id)?.name;
    if ( !name ) return id;
    return (names.filter(n => n === name).length > 1) ? `${name}#${id}` : name;
  };
  return { hidden: isHidden(token), sneaking: isHidden(token), spottedBy: spottedBy(token).map(label),
    views: Object.fromEntries(Object.entries(stealthViews(token.id)).map(([id, v]) => [label(id), v])),
    light: point?.level ?? null };
}

/**
 * §187 : les objets répandus de la scène (chausse-trapes, billes) et ceux que ce token peut ramasser ; `pickUp` : ramasse le premier,
 * comme l'entrée « Ramasser » du menu.
 */
export async function scatter({ tokenId, pickUp: take=false }) {
  const token = viewedToken({ tokenId });
  const tell = r => ({ id: r.id, item: readAreaState(r).scatter.item?.name ?? null, tile: readAreaState(r).scatter.tile ?? null });
  const near = pickableNear(token);
  const out = { zones: scatterZones(token.parent).map(tell), near: near.map(tell) };
  if ( take && near.length ) out.picked = await pickUp(token, near[0]);
  return out;
}

/**
 * §188 : les zones inflammables de la scène (en feu ou non) et celles que ce token peut allumer ; `ignite` : embrase la première qu'il
 * peut allumer (ou `regionId`), comme l'entrée « Allumer » du menu.
 */
export async function flammable({ tokenId, ignite: light=false, regionId=null, fireAt=null }) {
  gmOnly();
  const token = viewedToken({ tokenId });
  const tell = r => ({ id: r.id, burning: readAreaState(r)?.burning ?? null, on: readAreaState(r)?.on ?? [] });
  const zones = lastingRegions(token.parent).filter(r => readAreaState(r)?.flammable || readAreaState(r)?.burning
    || unlitZones(token.parent).includes(r));
  const near = ignitableNear(token);
  const out = { zones: zones.map(tell), near: near.map(tell) };
  const target = regionId ? token.parent.regions.get(regionId) : near[0];
  if ( light && target ) out.lit = await ignite(target, "test");
  // §189 : viser ce point avec une activité de feu, comme un clic au sol pendant la visée (`{ itemId, activityId?, x, y }`).
  if ( fireAt ) {
    const item = token.actor.items.get(fireAt.itemId);
    const activity = fireAt.activityId ? item?.system.activities.get(fireAt.activityId) : item?.system.activities.find(a => a.type === "attack");
    const aim = activity ? fireTargetAt(token, activity, { x: fireAt.x, y: fireAt.y }) : null;
    out.aim = aim ? { zone: aim.zone.id, refused: aim.refused ?? null } : null;
    if ( aim && !aim.refused ) out.fired = await igniteWithActivity(token, activity, [{}, {}, {}], aim.zone);
  }
  return out;
}

/**
 * §222 : les bottes choisies d'un acteur — sources, places, choix enregistré, ce que le Repos long laisse changer, et le verdict
 * de la règle pour `keys` s'il est donné.
 */
export async function masteries({ actorId, keys=null }) {
  const actor = game.actors.get(actorId);
  if ( !actor ) throw new Error(`no actor ${actorId}`);
  await baseWeapons();
  const sources = masterySourcesOf(actor);
  return { sources, slots: masterySlots(sources), chosen: chosenMasteries(actor), allowance: restAllowanceOf(actor),
    verdict: keys ? judgeMasteries(actor, keys) : null };
}

/**
 * §510 : la fenêtre des bottes de l'acteur, ouverte sur ce client (MJ) par l'API publique (`api.mastery.open`), le choix en cours
 * remplacé par `keys` s'il est donné (rien n'est enregistré) → `{ rest }` : le texte de la ligne verte du Repos long, ou null. Refermée.
 */
export async function masteryWindow({ actorId, keys=null }) {
  gmOnly();
  const actor = game.actors.get(actorId);
  if ( !actor ) throw new Error(`no actor ${actorId}`);
  const app = await game.modules.get(MODULE_ID).api.mastery.open(actor);
  try {
    if ( keys ) { app.selection = new Set(keys); await app.render(); }
    await sleep(300);
    return { rest: app.element?.querySelector(".das-mastery__rest")?.textContent?.trim() ?? null };
  } finally { await app.close(); }
}

/** §225, lot 3 : les murs qui arrêtent le voyage éthéré, vus du token, et si un pas de son centre à `point` en franchit un. */
export function etherealWalls({ tokenId, point }) {
  const token = viewedToken({ tokenId });
  const scene = token.parent;
  const marked = scene.walls.filter(w => w.flags?.[MODULE_ID]?.ethereal === true);
  return { marked: marked.map(w => ({ id: w.id, c: w.c, levels: Array.from(w.levels ?? []) })), level: token._source.level,
    walls: etherealWallsOf(scene, token._source.level).length, crosses: etherealWallBetween(scene, token.object.center, point, token._source.level) };
}


/** §242 : le point d'une demande, en JSON (sans documents). */
function plainRoll(view) {
  if ( !view ) return null;
  return { id: view.id, request: view.request, done: view.done, success: view.success, successes: view.successes, cancelled: !!view.cancelled,
    entries: view.entries.map(e => ({ name: e.name, total: e.total, d20: e.d20, status: e.status, success: e.success, user: e.user, atCost: e.atCost ?? null })) };
}

/**
 * §242 : une demande de jets aux tokens donnés, comme le bouton « Demander » ; `wait: false` rend la carte tout de suite (les joueurs
 * peuvent prendre leur temps), sinon le point final.
 */
export async function groupRoll({ tokenIds=[], wait=true, ...request }) {
  const actors = tokenIds.map(tokenId => viewedToken({ tokenId }).actor).filter(Boolean);
  const before = new Set(game.messages.keys());
  const done = requestGroupRoll({ actors, ...request });
  if ( wait ) return plainRoll(await done);
  for ( let waited = 0; waited < 5000; waited += 100 ) {
    const card = game.messages.find(m => !before.has(m.id) && (m.type === "request"));
    if ( card ) return plainRoll(groupRollView(card.id));
    await sleep(100);
  }
  return null;
}

/** §242 : le point d'une carte de demande, et les tuiles de bonus d'un token pour une demande. */
export function groupRollState({ id }) {
  return plainRoll(groupRollView(id));
}
/** §242 : les tuiles du bonus de l'acteur du token `tokenId` pour la demande donnée (comme `api.rolls.breakdown`). */
export function groupRollBreakdown({ tokenId, ...request }) {
  return rollsApi.breakdown(viewedToken({ tokenId }).actor, request);
}
/** §242 : « Lancer pour lui » sur une ligne de la carte (refusé si elle a déjà un jet), et le mode du système pour une demande. */
export async function groupRollForce({ id, tokenId }) {
  return rollsApi.force(id, viewedToken({ tokenId }).actor.uuid);
}
/** §242 : l'Avantage / le Désavantage que dnd5e donnera à l'acteur du token `tokenId` pour la demande (comme `api.rolls.mode`). */
export function groupRollMode({ tokenId, ...request }) {
  return rollsApi.mode(viewedToken({ tokenId }).actor, request);
}

/**
 * §285 : pose sur un token l'effet `effectId` de l'item `itemId` du lanceur `casterId`, avec son id (comme l'application de dnd5e) et
 * l'item pour origine — ce que l'échec de la sauvegarde aurait posé, sans le hasard du jet. Rend l'id.
 */
export async function placeItemEffect({ tokenId, casterId, itemId, effectId, uuid=null }) {
  gmOnly();
  const item = viewedToken({ tokenId: casterId }).actor?.items.get(itemId);
  // §438 : un effet du compendium d'effets (Manuel des joueurs 3.0.0 : Cercle de pouvoir, posé par un comportement de zone de dnd5e),
  // copié avec l'item pour origine (adapter/effects/effects.mjs, `placeRemoteEffect`).
  if ( uuid ) {
    if ( !item ) throw new Error("item not found");
    const created = await placeRemoteEffect(item, uuid, viewedToken({ tokenId }).actor);
    if ( !created ) throw new Error("remote effect not found");
    return { effectId: created.id };
  }
  const source = item?.effects.get(effectId);
  if ( !source ) throw new Error("item effect not found");
  const actor = viewedToken({ tokenId }).actor;
  // §438 : `system.origin.item` aussi (les effets du Manuel 3.0.0 y portent l'item du compendium), comme adapter/effects/effects.mjs.
  const data = foundry.utils.mergeObject(source.toObject(), { origin: item.uuid, transfer: false, disabled: false, system: { origin: { item: item.uuid } } });
  const [created] = await actor.createEmbeddedDocuments("ActiveEffect", [data], { keepId: true });
  return { effectId: created?.id ?? null };
}

/** §285 : le lanceur se concentre sur la première activité de l'item (l'effet de concentration de dnd5e), sans rien lancer. */
export async function concentrate({ tokenId, itemId }) {
  gmOnly();
  const actor = viewedToken({ tokenId }).actor;
  const activity = actor?.items.get(itemId)?.system.activities.contents[0];
  if ( !activity ) throw new Error("activity not found");
  const effect = await actor.beginConcentrating(activity);
  return { effectId: effect?.id ?? null };
}

/** §285 : l'entretien d'un sort (Couronne du dément) — l'état, l'entrée du menu offerte, et `maintain` : l'action Magie prise. */
export async function upkeep({ tokenId, maintain=false }) {
  gmOnly();
  const token = viewedToken({ tokenId });
  const doc = token.document ?? token;
  const list = upkeepsOf(doc.actor);
  const out = list.map(({ effect, item }) => ({ item: item.name, flag: effect.getFlag(MODULE_ID, "upkeep") ?? null, offered: canMaintain(doc, effect) }));
  if ( maintain && list[0] ) out[0].maintained = await maintainSpell(doc, list[0].effect, list[0].item);
  return out;
}

/** §285 : se relever (`standUp`), pour un scénario — rend s'il s'est relevé et si l'entrée du menu est offerte. */
export async function stand({ tokenId }) {
  gmOnly();
  const token = viewedToken({ tokenId });
  const doc = token.document ?? token;
  return { offered: canStandUp(doc), stood: await standUp(doc) };
}

/** §289 : Faveur de vigueur — le bonus de Constitution accordé maintenant à un soin (0 s'il est déjà pris depuis le début de son tour). */
export async function fortified({ tokenId }) {
  gmOnly();
  const actor = viewedToken({ tokenId }).actor;
  return { extra: await fortifiedExtra(actor), con: Number(actor.system.abilities?.con?.mod) || 0 };
}

/** §289 : Seconde peau — le MJ déclare le catalyseur vécu (menu du token). */
export async function catalyst({ tokenId }) {
  gmOnly();
  const actor = viewedToken({ tokenId }).actor;
  return (await armCatalyst(actor)) ?? null;
}
