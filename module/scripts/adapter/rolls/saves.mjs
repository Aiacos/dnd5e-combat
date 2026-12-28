/**
 * Activités à jet de sauvegarde de dnd5e 6.0 : lecture des messages, demandes de jet, effets.
 *
 * Vérifié dans dnd5e 6.0.3 :
 *  - ce qu'un message d'utilisation demande au moteur se lit dans adapter/engine/usage.mjs
 *  - le bouton « Sauvegarde » de la carte lance `actor.rollSavingThrow` avec
 *    `system.origin = id du message d'utilisation` (documents/activity/save.mjs:117-135)
 *  - le système sait demander un jet à un joueur : message `type: "request"`, `handler: "save"`,
 *    dont le résultat porte `flags.dnd5e.requestResult.requestId`
 *    (data/chat-message/request-message-data.mjs, documents/actor/actor.mjs:1272-1277).
 *    On le réutilise tel quel : un seul propriétaire de l'interface de demande de jet.
 *  - `SaveActivity#rollDamage` inscrit `system.onSave` sur le message de dégâts (save.mjs:86-91)
 */

import { isThinWall, touchesWallRegion } from "../areas/wall-side.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { fromTrusted } from "../../core/engine/requests.mjs";
import { rollerFor } from "../spells/concentration.mjs";
import { committedPosition, usageTokenOf, tokenCenter } from "../turn/turn.mjs";
import { areaOriginOf, reachesFromPoint, sphereOf, insideSphere, coneOf, insideCone, volumeOf, insideVolume, shapesReach, areaWallCut }
  from "../movement/space.mjs";
import { effectOfProfile } from "../engine/usage.mjs";
import { timedWait, closeRollDialogAfter, inLine, rollInWindow } from "../table/dialogs.mjs";
import { queryPlayer, waitLabel } from "../table/player-wait.mjs";
import { originItemOf, creatureTypeOf, comesFromItemEffect } from "../engine/facts.mjs";
import { contentOf, identifierOf, castItemOf } from "../content/content.mjs";
import { gmSaveWindow } from "../../core/engine/auto-roll.mjs";
import { disadvantagedByType } from "../../core/engine/eligibility.mjs";
import { hiddenFrom } from "../vision/stealth.mjs";
import { inescapableFor } from "../attack/grapple-rules.mjs";
import { fightingAdvantage } from "../../core/effects/conditions.mjs";
import { sizeAtLeast } from "../../core/content/enums.mjs";
import { cannotBeStruck } from "../movement/bodies.mjs";
import { usageMetamagic } from "../characters/metamagic.mjs";
import { foretellFor } from "../characters/portent.mjs";
import { foretoldRange } from "../../core/characters/portent.mjs";
import { isSpellCast } from "../items/scrolls.mjs";
import { normalizeTargetModes, saveModeFor } from "../../core/attack/target-modes.mjs";
import { areEnemies, sideOf, factionOf } from "../table/factions.mjs";
import { samePlane } from "../vision/plane.mjs";
import { coverFor } from "../attack/cover.mjs";
import { floorCover } from "../attack/cover-floor.mjs";
import { dexSaveTakesCover, coverSaveBonus } from "../../core/attack/save-cover.mjs";
import { isBreathWeapon, breathAdvantageHolds } from "../../core/monsters/breath.mjs";
import { saveDisadvantageAgainst } from "./save-against.mjs";
import { quietOr } from "../../quiet.mjs";
export { applyEffectsToToken, whyNotPlaced, applyMarkToToken, applyStatusToToken, removeEffects, splitPushes } from "../engine/apply-effects.mjs";
export { TARGETS_QUERY, handleTargetsQuery, showTargetsTo } from "../engine/show-targets.mjs";

/**
 * L'activité d'un plan, telle que le message porteur la voit (mise à l'échelle du sort comprise).
 * `uuid` peut désigner une autre activité du même item : la sauvegarde imposée par une attaque.
 */
export function activityFor(carrier, uuid=null) {
  const primary = carrier.getAssociatedActivity?.({ scaled: true }) ?? null;
  if ( !uuid || !primary || (primary.uuid === uuid) ) return primary;
  return primary.item?.system.activities?.find(a => a.uuid === uuid) ?? fromUuidSync(uuid) ?? null;
}

/**
 * Ce qu'une région posée par une activité (template-placement.mjs:150-163) permet de savoir.
 * @param {RegionDocument} region
 * @returns {Promise<object|null>}  null si la région ne vient pas d'une activité.
 */
/** Qui une zone affecte : `ally`, `enemy`, ou "" (tout le monde) ; une zone « au choix » épargne les alliés. */
export function areaAffects(activity) {
  // §86 : ce que le contenu dit de la zone de l'item prime (Présence royale de Yolande : les alliés épargnés).
  const declared = activity?.item ? contentOf(activity.item).entry?.zoneAffects : null;
  if ( declared ) return declared;
  const affects = activity?.target?.affects ?? {};
  const type = affects.type ?? "";
  if ( ["ally", "enemy"].includes(type) ) return type;
  return affects.choice ? "enemy" : type;
}

export async function readActivityRegion(region) {
  const uuid = region.getFlag("dnd5e", "activity");
  if ( !uuid ) return null;
  const activity = await fromUuid(uuid);
  const origin = region.getFlag("dnd5e", "origin") ?? null;
  const originToken = origin ? await fromUuid(origin) : null;
  // P2 : le point d'origine de la zone, pour la ligne d'effet (un plancher entre la zone et la créature).
  const areaOrigin = areaOriginOf(region, originToken);
  // P2 : une vraie sphère — la tranche de la région en fait un cylindre, ses coins sont hors de la sphère.
  const sphere = sphereOf(region, activity, originToken);
  // Issue #380: a true Cone — its band is a flat slab; above or below the cone near its point, a creature is spared.
  const cone = sphere ? null : coneOf(region, activity, originToken);
  // Issue #380 step 8: a true Line (as high as it is wide) or Emanation (within its size of its creature's space, in 3D).
  const volume = (sphere || cone) ? null : volumeOf(region, activity);
  const thinWall = isThinWall(region);
  // §286 : les `count` gabarits que dnd5e pose dans une seule région — pas les segments d'un mur (une forme par segment).
  const several = !thinWall && ((Number(activity?.target?.template?.count) || 1) > 1) && ((region.shapes?.length ?? 0) > 1);
  return {
    activity: uuid,
    origin,
    originDisposition: originToken?.disposition ?? null,
    originSide: originToken ? sideOf(originToken) : null,   // §181
    // O4 (§338) : `includesOrigin` — une zone sur soi qui prend aussi son origine (Poudre à éternuer, Sac de haricots magiques).
    // §462 / §463 : la zone d'une téléportation, au départ (son auteur est parti) ou à l'arrivée (émanation autour de lui) : pas lui.
    excludeOrigin: ((activity?.range?.units === "self") || !!(activity?.item && contentOf(activity.item).entry?.teleport?.area))
      && !(activity?.item && contentOf(activity.item).entry?.includesOrigin),
    // « Vous pouvez désigner des créatures qui ne sont pas affectées » (`affects.choice`, Esprits gardiens) : par défaut,
    // les alliés du lanceur sont épargnés — le moteur ne pose pas la question (§16.23).
    affects: areaAffects(activity),
    // §296 : le plafond de créatures de la zone (`zoneMax`), et la distance de chacune au centre pour le départager.
    max: (activity?.item ? contentOf(activity.item).entry?.zoneMax : null) ?? null,
    // Appartenance calculée par le cœur (TokenDocument#testInsideRegion, client/documents/token.mjs:3236).
    // §169, §173 : un mur fin, posé entre les cases — « dans sa zone » à l'apparition : l'espace touche le mur.
    candidates: region.parent.tokens.filter(t => t.actor && !cannotBeStruck(t)
      // Issue #380 step 9a: an area across levels is unrestricted; the engine cuts it by walls (`areaWallCut`, false otherwise).
      && (thinWall ? touchesWallRegion(region, t) : (t.testInsideRegion(region, committedPosition(t)) && !areaWallCut(region, t))))
    .map(t => ({
      token: t.uuid,
      actor: t.actor.uuid,
      name: t.name,
      disposition: t.disposition,
      faction: factionOf(t), stance: t.getFlag(MODULE_ID, "stance") ?? null,   // §181
      defeated: t.actor.statuses?.has(CONFIG.specialStatusEffects.DEFEATED) === true,
      // §286 : plusieurs formes (Nuée de météores, Tempête de feu) — chacune son origine ; prise une seule fois.
      ...(several ? shapesReach(region, activity, originToken, t) : { lineOfEffect: reachesFromPoint(areaOrigin, t), inVolume: insideSphere(sphere, t) ?? insideCone(cone, t) ?? insideVolume(volume, t) }),
      offPlane: originToken ? !samePlane(originToken, t) : false,   // §225 : la zone est sur le plan de son lanceur
      distance: areaOrigin ? Math.hypot(tokenCenter(t).x - areaOrigin.x, tokenCenter(t).y - areaOrigin.y) : null
    }))
  };
}

/**
 * @param {ChatMessage} message  Message de type "save".
 * @returns {{origin: string|null, request: string|null, actor: string|null, total: number}|null}
 */
export function readSaveMessage(message) {
  const roll = message.rolls?.[0];
  if ( !roll || (message.system?.type && (message.system.type !== "ability")) ) return null;   // ni concentration ni mort
  return {
    origin: message._source.system?.origin ?? null,
    request: message.getFlag("dnd5e", "requestResult")?.requestId ?? null,
    actor: message.getAssociatedActor?.()?.uuid ?? null,
    total: roll.total,
    // §231 : le mode du d20, pour le retour visuel (Avantage / Désavantage).
    mode: (roll.hasAdvantage === true) ? "advantage" : (roll.hasDisadvantage === true) ? "disadvantage" : null
  };
}

export const SAVE_QUERY = `${MODULE_ID}.rollSave`;
const SAVE_TIMEOUT = 40000;   // deux fenêtres possibles (choix, jet), chacune bornée par adapter/table/dialogs.mjs

/** Le bonus d'abri à la sauvegarde de Dextérité de `token` contre cette activité (0 : aucun), jugé depuis le token de l'auteur. */
function coverBonusForSave(activity, token, ability) {
  const area = !!activity?.target?.template?.type;
  const ignores = contentOf(activity?.item).entry?.saveIgnoresCover === true;
  // F8: a cover that is a floor (the mote) needs no origin point, so it also holds against an area.
  // dnd5e puts the cover status into the Dexterity save whatever the AC does (an overridden AC does not count it): `coverBonus` is what it holds.
  const actor = token?.actor ?? token?.document?.actor ?? null;
  if ( area && !ignores && (ability === "dex") ) return coverSaveBonus(floorCover(actor), actor?.coverBonus);
  if ( !dexSaveTakesCover({ ability, area, ignores }) ) return 0;
  const caster = usageTokenOf(activity);
  const target = token?.document ?? token;
  if ( !caster || !target || (caster === target) ) return 0;
  return coverSaveBonus(coverFor(caster.document ?? caster, target, { activity, quiet: true }), target.actor?.coverBonus);
}

/** La part « abri » ajoutée aux parts d'un jet de sauvegarde, sous sa propre clé de donnée. */
function withCoverPart(bonus, cover) {
  const part = `@${MODULE_ID.replace(/[^a-zA-Z]/g, "")}Cover`;
  const data = { [part.slice(1)]: cover };
  return bonus.parts.length ? { ...bonus, parts: [...bonus.parts, part], data: { ...bonus.data, ...data } } : { parts: [part], data };
}

/** Paramètres du jet, les mêmes que le bouton « Sauvegarde » de la carte (save.mjs:122-134). */
function saveRollArguments(activity, actor, token, usageMessage, { ability, dc, advantage=false, disadvantage=false, foretold=null }) {
  // Issue #183 : l'abri vaut aussi pour les sauvegardes de Dextérité (« +2 / +5 à la CA et aux jets de sauvegarde de Dextérité »).
  // Ici pour une sauvegarde qui vise sa cible, sans zone : l'abri se juge depuis l'auteur, comme pour une attaque.
  const cover = coverBonusForSave(activity, token, ability);
  if ( cover ) console.log(`${MODULE_ID} | ${actor?.name}: cover, +${cover} to the Dexterity saving throw`);
  let bonus = CONFIG.Dice.BasicRoll.constructParts({ activityBonus: activity.save?.bonus }, activity.getRollData());
  // L'abri entre seul, avec sa propre donnée : les données de jet de l'activité sont celles de l'AUTEUR (son `@mod`, son `@prof`) et
  // ne doivent pas remplacer celles de la créature qui sauvegarde.
  if ( cover ) bonus = withCoverPart(bonus, cover);
  const rollConfig = { ability, target: dc };
  // §16.25 : Ascendance féerique — l'avantage contre une activité qui pose un état que l'un de ses items désigne.
  if ( saveAdvantageAgainst(actor, activity) || fightingAdvantageFor(activity, token) || sizeAdvantageFor(actor, activity) ) rollConfig.advantage = true;
  // §32 : Sort intensifié (la cible choisie par requestSaves) ; §249 : le mode donné par cible dans le message d'utilisation.
  if ( advantage ) rollConfig.advantage = true;
  if ( disadvantage ) rollConfig.disadvantage = true;
  // §36 : Présage — le d20 remplacé par le jet noté (bornes du dé, adapter/characters/portent.mjs).
  if ( Number.isInteger(foretold) ) rollConfig.rolls = [{ ...bonus, options: foretoldRange(foretold) }];
  else if ( bonus.parts.length ) rollConfig.rolls = [bonus];
  return [rollConfig, {
    data: {
      speaker: ChatMessage.getSpeaker({ actor, scene: token.parent, token }),
      system: { ...activity.messageSources, origin: usageMessage.id }
    }
  }];
}

/**
 * §32 : Sort intensifié — « le Désavantage à une cible du sort » : parmi les cibles dont on demande la sauvegarde, la première hostile
 * au lanceur (uuid de token), ou null si la carte ne porte pas l'option.
 */
function heightenedTarget(activity, usageMessage, targets) {
  if ( !usageMetamagic(usageMessage).includes("heightened") ) return null;
  const caster = usageTokenOf(activity);
  for ( const t of targets ) {
    const token = fromUuidSync(t.token ?? "", { strict: false });
    if ( token && caster && areEnemies(caster, token) ) return token.uuid;
  }
  return null;
}

/**
 * C12-b : Sort intensifié sur la durée. Au lancement, la cible intensifiée reçoit une marque par item (`flags.dnd5e-combat.heightened`),
 * une autre cible du même lancement la perd ; une sauvegarde rejouée (carte `resave`) ou d'une zone qui agit de nouveau (`areaTick`) lit la marque. Rend vrai si cette sauvegarde a
 * le Désavantage du Sort intensifié. MJ actif.
 */
async function heightenedMark(usageMessage, activity, token, heightened) {
  const actor = token.actor;
  const key = activity.item?.uuid?.replaceAll(".", "_");
  if ( !actor || !key ) return token.uuid === heightened;
  // Sauvegarde rejouée, ou zone qui agit de nouveau (Esprits gardiens, Rayon de lune : carte `areaTick`).
  if ( usageMessage.getFlag(MODULE_ID, "resave") || usageMessage.getFlag(MODULE_ID, "areaTick") ) return !!actor.getFlag(MODULE_ID, `heightened.${key}`);
  const marked = !!actor.getFlag(MODULE_ID, `heightened.${key}`);
  if ( (token.uuid === heightened) && !marked ) await actor.setFlag(MODULE_ID, `heightened.${key}`, true);
  else if ( (token.uuid !== heightened) && marked ) await actor.unsetFlag(MODULE_ID, `heightened.${key}`);
  return token.uuid === heightened;
}

/**
 * §16.47 : « avantage si vous ou vos alliés la combattez » (`advantageIfFighting` : Charme-personne) — la cible est dans un
 * combat commencé et hostile au lanceur.
 */
export function fightingAdvantageFor(activity, token) {
  if ( !token || (contentOf(activity?.item).entry?.advantageIfFighting !== true) ) return false;
  const caster = usageTokenOf(activity);
  const targetInCombat = game.combats.some(c => c.started && c.combatants.some(x => x.tokenId === token.id));
  return fightingAdvantage({ targetInCombat, hostile: !!caster && areEnemies(caster, token) });
}

/**
 * C12-e : le Désavantage qu'un lanceur impose à la sauvegarde contre son sort — rend le nom de la règle, ou null.
 *  - Embuscade magique (Roublard Arnaqueur arcanique 9) : « si vous avez l'état Invisible quand vous lancez un sort sur une créature, elle a
 *    le Désavantage à toute sauvegarde contre lui ce tour-ci » — Invisible, ou caché d'elle (la Furtivité du moteur) ; pas les
 *    sauvegardes rejouées les tours suivants.
 *  - Fragilisation occulte (Chevalier occulte 10) : « quand vous touchez une créature d'une attaque avec une arme, elle a le Désavantage
 *    à la prochaine sauvegarde qu'elle fait contre un de vos sorts avant la fin de votre prochain tour » — la marque posée au coup
 *    (runtime/characters/feats.mjs), consommée ici. MJ actif.
 *  - `spellSaveDisadvantage` (Focused Strike, Arcana Unleashed): the creature bears an effect the caster placed, which its item names —
 *    Disadvantage on every saving throw against the caster's spells while the effect lasts (not consumed).
 */
function casterImposedDisadvantage(activity, token) {
  const caster = activity?.actor;
  if ( !caster || (activity.item?.type !== "spell") || !token?.actor ) return null;
  if ( caster.items.some(i => identifierOf(i).id === "magical-ambush") ) {
    const casterToken = usageTokenOf(activity);
    if ( casterToken && (casterToken.hasStatusEffect?.("invisible") || hiddenFrom(token, casterToken)) ) return "Magical Ambush";
  }
  const round = game.combat?.round ?? null;
  const mark = token.actor.effects.find(e => {
    const m = e.getFlag(MODULE_ID, "eldritchStrike");
    return (m?.source === caster.uuid) && ((m.round === null) || (round === null) || (round - m.round <= 1));
  });
  if ( mark ) {
    mark.delete().catch(err => console.warn(`${MODULE_ID} | Eldritch Strike mark`, err));
    return "Eldritch Strike";
  }
  const marked = token.actor.effects.find(e => !e.disabled && !e.isSuppressed && spellSaveMarkFrom(e, caster));
  if ( marked ) return marked.name;
  // F8 C (Boon of the Furious Storm, Storm's Fury): the spell deals damage of one of the item's types.
  const storm = caster.items.find(i => spellDealsTypes(activity, contentOf(i).entry?.spellSaveDisadvantageTypes));
  return storm ? storm.name : null;
}

/** F8 C: does this activity's damage name one of these types (a part with a choice of types does not: the type is known only after the save)? */
function spellDealsTypes(activity, types) {
  if ( !Array.isArray(types) || !types.length ) return false;
  return (activity?.damage?.parts ?? []).some(p => (p.types?.size === 1) && types.includes([...p.types][0]));
}

/** Is this effect one the caster placed and that its item declares as `spellSaveDisadvantage`? */
function spellSaveMarkFrom(effect, caster) {
  const item = originItemOf(effect);
  const id = item ? contentOf(item).entry?.spellSaveDisadvantage : null;
  return !!id && !!item.actor && (item.actor.uuid === caster.uuid) && comesFromItemEffect(effect, id);
}

/**
 * §206 : « une créature de taille G ou supérieure a l'Avantage à ce jet » (`saveAdvantageSize` sur l'item de l'activité : Frappe
 * piégeuse). La taille est celle de la fiche (`system.traits.size`).
 */
export function sizeAdvantageFor(actor, activity) {
  const min = contentOf(activity?.item).entry?.saveAdvantageSize;
  return !!min && !!actor && sizeAtLeast(actor.system?.traits?.size, min);
}

/** Les états que posent les effets d'une activité (profils `activity.effects[]`, lus par `effectOfProfile`, §126). */
function statusesPosedBy(activity) {
  return new Set((activity?.effects ?? []).flatMap(ref => [...(effectOfProfile(ref, activity.item)?.statuses ?? [])]));
}

/**
 * « Sorts et autres effets magiques » (Résistance à la magie, §18.9) : un sort — y compris la copie qu'Incantation crée
 * (`flags.dnd5e.cachedFor`, de type « spell ») —, ou un item à la propriété Magique (`mgc`) de dnd5e.
 */
export function isMagical(activity) {
  const item = activity?.item;
  if ( !item ) return false;
  return (item.type === "spell") || (item.system?.properties?.has?.("mgc") === true);
}

/**
 * L'acteur réussit-il d'office la sauvegarde de cette activité (`saveAutoSuccessAgainst`) ? « magic » : contre un sort ou un effet
 * magique (Résistance supérieure à la magie). Rend l'identifiant du trait qui le donne, ou null.
 */
export function autoSaveAgainst(actor, activity) {
  if ( !actor || !isMagical(activity) ) return null;
  for ( const item of actor.items ?? [] ) {
    const content = contentOf(item);
    if ( (content.entry?.saveAutoSuccessAgainst ?? []).includes("magic") ) return content.identifier ?? item.name;
  }
  return null;
}

/** Les types d'objets que l'on porte (pas les aptitudes ni les sorts). */
const GEAR = new Set(["equipment", "weapon", "consumable", "tool", "loot", "container"]);
/** Équipé, et harmonisé s'il exige une harmonisation. */
const worn = item => (item.system?.equipped !== false) && ((item.system?.attunement !== "required") || (item.system?.attuned === true));

/** `breathAdvantage` : un objet porté donne l'Avantage contre le souffle (identifiant « …-breath ») d'une créature de ces types. */
function breathAdvantageFor(actor, activity) {
  if ( !isBreathWeapon(identifierOf(activity?.item).id) ) return false;
  const type = creatureTypeOf(activity?.actor);
  return (actor?.items ?? []).some(item => (!GEAR.has(item.type) || worn(item))
    && breathAdvantageHolds(contentOf(item).entry?.breathAdvantage, type));
}

/**
 * L'acteur a-t-il l'avantage à la sauvegarde de cette activité (`saveAdvantage`) ? Ce qui le donne : un item qu'il porte
 * (Ascendance féerique, Résistance à la magie), ou, pour un sort, un effet de ce sort posé sur lui (Protection contre le
 * poison) — le lanceur, qui a le sort sur sa fiche, n'en profite pas pour autant.
 */
export function saveAdvantageAgainst(actor, activity) {
  // Armure d'écailles de dragon : « l'Avantage aux jets de sauvegarde contre le souffle des Dragons » (`breathAdvantage`) — un
  // souffle n'est ni magique ni forcément porteur d'un état : jugé avant le reste.
  if ( breathAdvantageFor(actor, activity) ) return true;
  const posed = statusesPosedBy(activity);
  const magical = isMagical(activity);
  if ( !posed.size && !magical ) return false;
  // O2 (§336) : un effet qui porte `flags.dnd5e-combat.saveAdvantage.<état|magic>` (l'Antidote bu : sa fiole est souvent consommée).
  const flagged = actor?.flags?.[MODULE_ID]?.saveAdvantage ?? {};
  if ( [...posed].some(s => flagged[s]) || (magical && flagged.magic) ) return true;
  // §48 : ni un sort de sa fiche, ni un parchemin qu'il porte — c'est l'effet posé qui compte. O2 (§336) : un objet (anneau, manteau,
  // amulette) ne protège que porté, et harmonisé s'il l'exige.
  const owned = (actor?.items ?? []).filter(item => !isSpellCast(item) && (!GEAR.has(item.type) || worn(item)));
  const borne = (actor?.effects ?? []).filter(e => !e.disabled && !e.isSuppressed).map(originItemOf)
    .filter(item => isSpellCast(item));
  if ( [...owned, ...borne].some(item => (contentOf(item).entry?.saveAdvantage ?? [])
    .some(s => posed.has(s) || ((s === "magic") && magical))) ) return true;
  // §402 : `saveAdvantageFrom: { types, statuses }` — contre ces états posés par une créature de ces types (Protection contre le mal et
  // le bien : « une cible déjà Charmée ou Effrayée par l'une d'elles a l'Avantage à toute nouvelle sauvegarde contre cet effet »).
  const type = creatureTypeOf(activity?.actor);
  return !!type && borne.some(item => {
    const rule = contentOf(item).entry?.saveAdvantageFrom;
    return !!rule && rule.types.includes(type) && rule.statuses.some(s => posed.has(s));
  });
}

/**
 * §402 : Cercle de pouvoir — « si elle réussit une sauvegarde contre un sort ou un effet magique qui inflige la moitié des dégâts sur une
 * réussite, elle n'en subit aucun » : un effet porté qui vient d'un sort dont le contenu déclare `magicEvasion`, contre une activité
 * magique, quelle que soit la caractéristique (rendu « any », comme l'Esquive de monstre).
 */
export function magicEvasionAgainst(actor, activity) {
  if ( !actor || !isMagical(activity) ) return false;
  return (actor.effects ?? []).some(e => !e.disabled && !e.isSuppressed && (contentOf(originItemOf(e)).entry?.magicEvasion === true));
}

/**
 * Plusieurs caractéristiques au choix de la cible (Lutte / Bousculade : Force ou Dextérité) : la
 * meilleure sauvegarde pour elle — le choix de n'importe quel joueur. Le système, lui, met un bouton
 * par caractéristique sur la carte (documents/activity/save.mjs:55-71) ; la fenêtre du jet ne permet pas
 * d'en changer.
 */
export function bestSaveAbility(actor, abilities) {
  const bonus = a => actor.system.abilities?.[a]?.save?.value ?? actor.system.abilities?.[a]?.mod ?? -Infinity;
  return abilities.reduce((best, a) => (bonus(a) > bonus(best) ? a : best), abilities[0]);
}

/**
 * La cible choisit sa caractéristique (Lutte / Bousculade : « c'est elle qui choisit », glossaire du PHB) :
 * une fenêtre « Force (+x) / Dextérité (+y) » chez celui qui la contrôle — le joueur, ou le MJ pour un PNJ.
 * Fermée sans choix : la meilleure.
 * @returns {Promise<string>}
 */
export async function chooseSaveAbility(actor, abilities, { dc, item }) {
  const best = bestSaveAbility(actor, abilities);
  const signed = n => (n >= 0 ? `+${n}` : `${n}`);
  const buttons = abilities.map(a => ({
    action: a,
    label: `${game.i18n.localize(CONFIG.DND5E.abilities[a]?.label ?? a)} (${signed(actor.system.abilities?.[a]?.save?.value ?? 0)})`,
    default: a === best
  }));
  // Sans réponse dans le délai : la meilleure.
  const choice = await timedWait({
    window: { title: game.i18n.format("DND5ECOMBAT.ChoixSauvegarde.Titre", { name: actor.name }) },
    content: `<p>${game.i18n.format("DND5ECOMBAT.ChoixSauvegarde.Texte", { item, dc })}</p>`,
    buttons
  }, { fallback: best, awaiting: { actor, kind: "roll", token: actor.token ?? null } });
  return abilities.includes(choice) ? choice : best;
}

/**
 * Côté joueur : la fenêtre du jet de sauvegarde s'ouvre sur SON écran, ce sont ses dés. Le jet
 * n'est jamais lancé à sa place ; fenêtre fermée → false, et le MJ actif lui laisse la carte de
 * demande du système pour qu'il lance quand il veut. Plusieurs caractéristiques au choix : il choisit d'abord.
 */
export async function handleSaveQuery({ usage, token: tokenUuid, ability, abilities=null, ask=true, dc, item, activity: activityUuid=null, advantage=false, disadvantage=false, foretold=null }, { user=null }={}) {
  // §472 : seul le MJ envoie cette requête dans le jeu ; d'un joueur, elle tombe (refus de sécurité, non forçable).
  if ( !fromTrusted(user) ) { console.warn(`${MODULE_ID} | save query from ${user.name} refused: only a GM sends it`); return false; }
  const usageMessage = game.messages.get(usage);
  const token = await fromUuid(tokenUuid);
  const actor = token?.actor;
  const activity = usageMessage ? activityFor(usageMessage, activityUuid) : null;
  if ( !actor || !activity ) return false;
  ui.notifications.info(game.i18n.format("DND5ECOMBAT.DemandeSauvegardeJoueur", { name: actor.name, item }));
  if ( ask && (abilities?.length > 1) ) ability = await chooseSaveAbility(actor, abilities, { dc, item });
  // La fenêtre du jet se ferme au bout du délai ; le jet part alors seul (ses dés, sans dialogue).
  let timedOut = false;
  // §401 : la fenêtre du jet passe à son tour dans la file des fenêtres de ce poste ; son délai part à l'ouverture.
  let rolls = await inLine(async () => {
    const cancel = closeRollDialogAfter(actor, () => { timedOut = true; }, null, { awaiting: "roll" });
    const [rollConfig, messageConfig] = saveRollArguments(activity, actor, token, usageMessage, { ability, dc, advantage, disadvantage, foretold });
    try { return await actor.rollSavingThrow(rollConfig, { configure: true }, messageConfig); }
    finally { cancel(); }
  });
  if ( !rolls?.length && timedOut ) {
    const [again, againMessage] = saveRollArguments(activity, actor, token, usageMessage, { ability, dc, advantage, disadvantage, foretold });
    rolls = await actor.rollSavingThrow(again, { configure: false }, againMessage);
  }
  return !!rolls?.length;
}

/**
 * Fait lancer les sauvegardes attendues : le moteur lance pour les PNJ (et les PJ sans joueur
 * connecté) ; chaque joueur voit s'ouvrir chez lui la fenêtre de son jet (requête), et ne reçoit
 * la carte de demande du système que s'il l'a fermée ou n'a pas répondu. MJ actif uniquement.
 * @param {ChatMessage} usageMessage              Le porteur de la résolution.
 * @param {{ability: string, dc: number, activity: string}} save  La sauvegarde du plan.
 * @param {Array<{token: string, actor: string}>} targets  Cibles dont on attend le jet.
 * @param {object} [options]
 * @param {boolean} [options.askPlayers]  Plusieurs caractéristiques : le joueur choisit (sinon la meilleure).
 * @param {boolean} [options.askGM]       Idem pour une cible jetée par le MJ (PNJ, PJ sans joueur connecté).
 * @param {boolean} [options.askRolls]    #363: the roll window opens on the GM's client for the targets it rolls for.
 * @param {string|null} [options.auto]    L'outil de scénario `autoReact` (§36 : Présage — "none" : personne ; "first" : sans fenêtre).
 */
/**
 * Arcana lot 9: the reaction windows before a saving throw (`allySaves`, `enemySaves`: Prescient Intervention), played by the runtime
 * (runtime/engine/reactions.mjs `askSaveReactions`, registered at start: an adapter does not import the runtime). Resolves to
 * `{ advantage, disadvantage, names }` or null.
 */
let saveReactions = null;
export function setSaveReactions(fn) { saveReactions = fn; }

export async function requestSaves(usageMessage, save, targets, { askPlayers=true, askGM=false, askRolls=false, auto=null }={}) {
  const activity = activityFor(usageMessage, save.activity);
  if ( !activity ) return;
  const { dc } = save;
  const heightened = heightenedTarget(activity, usageMessage, targets);
  // §249 : l'Avantage ou le Désavantage donné par cible par celui qui a utilisé l'activité (le MJ devant un piège).
  const given = normalizeTargetModes(usageMessage.getFlag(MODULE_ID, "targetModes"));
  const requested = [];
  const asked = [];
  // #363: the GM's rolls that open a window, played once every player has been asked — a player never waits for the GM's answers.
  const windows = [];
  // §36 : un devin qui décline le Présage pour une cible n'est plus consulté pour les autres (Boule de feu : une question, pas cinq).
  const declined = new Set();
  // Arcana lot 9: likewise, a reactor that lets one save go is not asked again for the others of this request.
  const declinedReactors = new Set();
  let ability = save.ability;

  for ( const target of targets ) {
    const token = await fromUuid(target.token);
    const actor = token?.actor;
    if ( !actor ) continue;
    const abilities = save.abilities ?? [save.ability];
    ability = bestSaveAbility(actor, abilities);
    // §157 : « une Créature artificielle a le Désavantage au jet de sauvegarde » (Fracassement) — `saveDisadvantageFor` du contenu.
    // Arcana bench C2: also what the item that cast this spell's copy declares (Arcanist's Bestiary).
    const castBy = castItemOf(activity.item);
    const byType = disadvantagedByType([contentOf(activity.item).entry, castBy ? contentOf(castBy).entry : null], creatureTypeOf(actor));
    // §281 : Inexorable — les sauvegardes contre la Lutte et la Bousculade d'un agrippeur qui l'a (Frappe à mains nues) ont le Désavantage.
    const inescapable = unarmedSave(activity) && await inescapableFor(activity.actor, token.name);
    if ( inescapable ) console.log(`${MODULE_ID} | ${activity.item.name}: ${token.name} has Disadvantage against the grapple or shove`);
    const mode = saveModeFor(given, token.uuid);
    // C12-e : Embuscade magique, Fragilisation occulte — le Désavantage que le lanceur impose.
    const imposed = usageMessage.getFlag(MODULE_ID, "resave") ? null : casterImposedDisadvantage(activity, token);
    if ( imposed ) console.log(`${MODULE_ID} | ${imposed}: ${token.name} has Disadvantage on its saving throw against ${activity.item.name}`);
    // C12-b : le Sort intensifié vaut pour toutes les sauvegardes du sort, rejouées comprises (Immobilisation de personne) — la cible est
    // notée sur son acteur au lancement (par item), lue à chaque sauvegarde rejouée, oubliée au lancement suivant sans l'option.
    const heightenedNow = await heightenedMark(usageMessage, activity, token, heightened);
    // Armure démoniaque : un objet porté donne le Désavantage contre les sauvegardes d'une créature d'un sous-type.
    const cursed = saveDisadvantageAgainst(actor, activity.actor);
    if ( cursed ) console.log(`${MODULE_ID} | ${cursed.name}: ${token.name} has Disadvantage against ${activity.item.name}`);
    // Arcana lot 9: a creature that sees the one saving may react before the roll (Prescient Intervention: Advantage to an ally,
    // Disadvantage to an enemy). Not for a scenario that declines every reaction.
    const reacted = (saveReactions && (auto !== "none"))
      ? await saveReactions(token, activity, { auto, declined: declinedReactors }).catch(err => { console.error(`${MODULE_ID} | reactions before a save`, err); return null; })
      : null;
    if ( reacted ) console.log(`${MODULE_ID} | ${reacted.names.join(", ")}: ${token.name}'s saving throw has ${reacted.advantage ? "Advantage" : ""}${reacted.advantage && reacted.disadvantage ? " and " : ""}${reacted.disadvantage ? "Disadvantage" : ""}`);
    const disadvantage = heightenedNow || byType || inescapable || !!imposed || !!cursed || mode.disadvantage || (reacted?.disadvantage === true);
    const advantage = mode.advantage || (reacted?.advantage === true);
    if ( given?.[token.uuid] ) console.log(`${MODULE_ID} | ${activity.item.name}: ${token.name} has ${given[token.uuid]} on its saving throw (given by the user)`);
    if ( heightenedNow ) console.log(`${MODULE_ID} | Heightened Spell: ${token.name} has Disadvantage on its saving throw`);
    else if ( byType ) console.log(`${MODULE_ID} | ${activity.item.name}: ${token.name} (${creatureTypeOf(actor)}) has Disadvantage on its saving throw`);
    // §36 : Présage — « à décider avant le jet » : un devin qui voit la cible peut remplacer son d20 par un jet noté. La question
    // retient la demande (jusqu'à la réponse ou au délai de la fenêtre) : c'est le prix de « avant le jet ».
    const foretold = (await foretellFor(token, { kind: "save", item: activity.item.name, auto, declined }))?.value ?? null;
    if ( foretold !== null ) console.log(`${MODULE_ID} | Portent: ${token.name}'s saving throw will use ${foretold} on the d20`);
    const userId = rollerFor(actor);
    if ( userId ) {
      // Sans attendre : les joueurs lancent en parallèle, les PNJ n'attendent personne.
      asked.push(queryPlayer(game.users.get(userId), SAVE_QUERY,
        { usage: usageMessage.id, token: token.uuid, ability, abilities, ask: askPlayers, dc, item: activity.item.name, activity: activity.uuid, advantage, disadvantage, foretold },
        { timeout: SAVE_TIMEOUT, actor, label: waitLabel("Sauvegarde", { item: activity.item.name }) })
        .catch(quietOr(false))
        .then(rolled => { if ( !rolled ) requested.push({ actor: actor.uuid, user: userId }); }));
      continue;
    }
    const choose = askGM && (abilities.length > 1);
    const roll = (withAbility, configure) => {
      const [rollConfig, messageConfig] = saveRollArguments(activity, actor, token, usageMessage, { ability: withAbility, dc, advantage, disadvantage, foretold });
      return actor.rollSavingThrow(rollConfig, { configure }, messageConfig);
    };
    // #363: `askPlayers` is off only under a scenario tool (`saveChoice: "best"`).
    if ( gmSaveWindow({ ask: askRolls, scripted: !askPlayers || !!auto, foretold }) ) {
      const best = ability;   // this target's own: `ability` changes with the next one
      windows.push(async () => {
        const own = choose ? await chooseSaveAbility(actor, abilities, { dc, item: activity.item.name }) : best;
        return rollInWindow(actor, configure => roll(own, configure));
      });
      continue;
    }
    if ( choose ) ability = await chooseSaveAbility(actor, abilities, { dc, item: activity.item.name });
    await roll(ability, false);
  }

  // Sans bloquer la file du moteur : un joueur peut prendre son temps devant sa fenêtre.
  Promise.all(asked).then(() => {
    if ( !requested.length ) return null;
    return ChatMessage.implementation.create({
      type: "request",
      content: `<p>${game.i18n.format("DND5ECOMBAT.DemandeSauvegarde", { item: activity.item.name })}</p>`,
      speaker: usageMessage.speaker,
      system: { handler: "save", data: { ability, target: dc }, targets: requested },
      flags: { [MODULE_ID]: { requestFor: usageMessage.id } }
    });
  }).catch(err => console.error(`${MODULE_ID} | saving throw request card not created`, err));

  for ( const open of windows ) await open();
}

/**
 * Applique des effets de l'activité à une cible, exactement comme le plateau d'effets du système
 * (mise à l'échelle, dépendance à la concentration, origine). On passe par son élément
 * `<effect-application>`, dont `_applyEffectToActor` est protégée et non privée
 * (applications/components/effect-application.mjs:216) : pas de patch, mais une méthode non
 * documentée — à revérifier à chaque version du système. MJ actif uniquement.
 * @param {ChatMessage} usageMessage  Le porteur de la résolution.
 * @param {string} tokenUuid
 * @param {Array<{id: string, activity: string}>} refs  Effets du plan (core/engine/action.mjs).
 * @returns {Promise<string[]>}  UUID des effets posés sur la cible.
 */
/**
 * Répare une activité de sauvegarde dont la caractéristique est vide, en la relisant dans le
 * compendium d'où vient l'item. Vu en jeu le 2026-09-20 : les personnages prétirés du module
 * premium PHB embarquent un *Mains brûlantes* dont `save.ability` vaut `[""]`, alors que le sort
 * du compendium porte `["dex"]`. Sans caractéristique, ni le moteur ni le bouton « Sauvegarde »
 * du système ne savent quoi lancer. La correction est écrite sur l'item : elle ne se refait pas.
 * MJ actif uniquement.
 * @returns {Promise<boolean>}  true si l'item a été réparé.
 */
export async function repairSaveAbility(message) {
  const activity = message.getAssociatedActivity?.();
  if ( (activity?.type !== "save") || activity.save?.ability?.first?.() ) return false;
  const item = activity.item;
  const sourceUuid = item?._stats?.compendiumSource;
  const source = sourceUuid ? await fromUuid(sourceUuid) : null;
  const twin = source?.system?.activities?.get(activity.id)
    ?? source?.system?.activities?.find(a => a.type === "save");
  const abilities = Array.from(twin?.save?.ability ?? []).filter(a => a in CONFIG.DND5E.abilities);
  if ( !abilities.length || !item.isOwner || item.inCompendium ) return false;
  await item.update({ [`system.activities.${activity.id}.save.ability`]: abilities });
  console.log(`${MODULE_ID} | ${item.name} (${item.actor?.name}): saving throw ability repaired from the compendium -> ${abilities.join(", ")}`);
  return true;
}

/** §281 : une sauvegarde de Lutte ou de Bousculade — celle d'un item dont une attaque est une frappe à mains nues (Frappe à mains nues). */
function unarmedSave(activity) {
  return (activity?.type === "save") && !!activity.item?.system?.activities?.some?.(a => a.attack?.type?.classification === "unarmed");
}
