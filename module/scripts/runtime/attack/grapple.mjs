/**
 * L'empoignade en jeu (SPEC §15.2, règles 2024, glossaire « Agrippé » et « Attaque à mains nues »).
 *
 * Sur le MJ actif :
 *  - l'agrippeur porte une marque visible « Agrippe : <victime> », liée à l'effet Agrippé de la victime :
 *    posée avec lui, retirée avec lui ; supprimer la marque libère la victime (lâcher prise) ;
 *  - « Déplaçable » : quand l'agrippeur marche (pas une téléportation), sa victime le suit, à sa place
 *    relative ou sur la case libre à son contact la plus proche — jamais dans une autre créature ; un pas
 *    `displace`, sans attaque d'opportunité. Le surcoût (déplacement doublé) est dans le plafond du tour
 *    (runtime/engine/actions.mjs) ;
 *  - l'empoignade cesse d'elle-même quand l'agrippeur est neutralisé ou que la distance dépasse sa
 *    portée (poussée, téléportation, victime qu'on n'a pas pu poser).
 * Pour toute créature agrippée : S'échapper (menu contextuel sur son token, ou item d'action de base) —
 * test d'Athlétisme ou d'Acrobaties, le meilleur, contre le DD de l'agrippeur, pour une action.
 * Vitesse 0 : dnd5e la pose déjà (`noMovement`, data/actor/templates/attributes.mjs:533-537) ; le moteur
 * refuse en plus le déplacement volontaire d'un agrippé avec un message clair (runtime/engine/actions.mjs).
 */

import { MODULE_ID } from "../../constants.mjs";
import { grappleHolds } from "../../core/effects/conditions.mjs";
import { spendUse } from "../../core/turn/turn.mjs";
import {
  grappleEffectsOf, grappleFacts, escapeDcOf, grapplerOf, grappleSceneOf,
  grapplingMarksOf, grapplingMarkData, grappledTokenOf, victimsOf, actorOfEffect, grapplesRuleOf
} from "../../adapter/attack/grapple.mjs";
import { originItemOf, conditionImmunitiesAgainst } from "../../adapter/engine/facts.mjs";
import { basicActionOf } from "../../adapter/turn/basics.mjs";
import { inescapableFor } from "../../adapter/attack/grapple-rules.mjs";
import { swallowerOf } from "../../adapter/monsters/swallow.mjs";
import { escapeSwallow } from "../monsters/swallow.mjs";
import { escapableRestraintsOf } from "../../adapter/effects/escape.mjs";
import { ownEndingsOf, endOwn } from "../effects/action-end.mjs";
import { timedWait } from "../../adapter/table/dialogs.mjs";
import { dragDestination } from "../../adapter/movement/movement.mjs";
import { combatantFor, readBudget, writeBudget, isOwnTurn, committedPosition } from "../../adapter/turn/turn.mjs";
import { readUnitFactors } from "../../adapter/movement/units.mjs";
import { CORE_SOUNDS } from "../../core/table/action-feedback.mjs";
import { alertGM } from "../table/gm-alert.mjs";
import { route } from "../router.mjs";
import { log, loc, notice, rolledAndShown, tokenOfActor } from "../shared.mjs";
import { shownName } from "../table/shown-name.mjs";

/* -------------------------------------------- */
/*  Tient-elle encore ?                         */
/* -------------------------------------------- */

/** Empoignades dont l'agrippeur est introuvable : signalées une fois, pas à chaque vérification. */
const unknownGrapplers = new Set();

/** Retire les empoignades qui ne tiennent plus, sur la scène donnée. */
async function releaseBrokenGrapples(scene) {
  if ( !scene ) return;
  const factors = readUnitFactors();
  for ( const token of scene.tokens ) {
    for ( const effect of grappleEffectsOf(token.actor) ) {
      // Acteur lié : ses effets suivent tous ses tokens ; on ne juge que dans la scène de l'empoignade.
      const where = grappleSceneOf(effect);
      if ( where && (where !== scene.id) ) continue;
      const facts = grappleFacts(effect, token, factors);
      if ( !facts ) {
        if ( !unknownGrapplers.has(effect.uuid) ) log(`grapple: grappler of ${token.name} not found on its scene (${scene.name}), nothing to judge`);
        unknownGrapplers.add(effect.uuid);
        continue;
      }
      if ( grappleHolds(facts) ) continue;
      await effect.delete();
      log(`grapple broken: ${token.name} is no longer grappled by ${facts.grappler.name}`
        + ` — distance ${facts.distance?.value} ${facts.distance?.units} (reach ${facts.reach?.value} ${facts.reach?.units}),`
        + ` grappler's statuses [${facts.grapplerStatuses.join(", ")}], ${facts.grapplerToken.name} ${facts.grapplerToken._source.x},${facts.grapplerToken._source.y}`
        + ` / ${token.name} ${token._source.x},${token._source.y}`);
      ui.notifications.info(loc("Empoignade.Rompue", { name: shownName(token), by: shownName(facts.grapplerToken) }));
    }
  }
}

/**
 * Vérification regroupée : les évènements arrivent en rafale (déplacement, effets d'aura, états de tour).
 * Les scènes à vérifier s'ACCUMULENT jusqu'au passage — la dernière demande ne remplace pas les autres.
 */
const pendingScenes = new Set();
let timer = null;
function scheduleCheck(scenes) {
  for ( const scene of scenes ) if ( scene ) pendingScenes.add(scene);
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const list = Array.from(pendingScenes);
    pendingScenes.clear();
    for ( const scene of list ) await releaseBrokenGrapples(scene).catch(err => console.error(`${MODULE_ID} | grapple`, err));
  }, 300);
}

/** Les scènes où un acteur a un token — toutes, pas seulement celle qu'affiche ce client (`Actor#getDependentTokens`). */
function scenesOf(actor) {
  if ( actor.isToken ) return [actor.token?.parent];
  return (actor.getDependentTokens?.({ concreteOnly: true }) ?? []).map(t => t.parent);
}

/* -------------------------------------------- */
/*  La marque de l'agrippeur                    */
/* -------------------------------------------- */

/** Un Agrippé posé avec un agrippeur connu : la marque « Agrippe : <victime> » sur l'agrippeur. */
async function markGrappler(effect) {
  if ( !effect.statuses?.has("grappled") ) return;
  const grappler = grapplerOf(effect);
  const victim = grappledTokenOf(effect);
  if ( !grappler || !victim ) return;
  if ( grapplingMarksOf(grappler).some(m => m.getFlag(MODULE_ID, "grappling").effect === effect.uuid) ) return;
  await grappler.createEmbeddedDocuments("ActiveEffect", [grapplingMarkData(loc("Empoignade.Marque", { name: victim.name }), victim, effect)]);
  log(`grapple: ${grappler.name} grapples ${victim.name} (mark placed)`);
}

/**
 * §502 (B22) : `grapples.one` — l'item n'agrippe qu'une créature à la fois. Un nouvel Agrippé venu de cet item relâche les autres
 * créatures qu'il tenait (leur effet Agrippé de cet item est retiré, la marque de l'agrippeur suit par `unlink`), avec un avis et un son
 * pour toute la table.
 */
async function onlyOneGrappled(effect) {
  if ( !effect.statuses?.has("grappled") ) return;
  const item = originItemOf(effect);
  if ( !grapplesRuleOf(item)?.one ) return;
  const victim = actorOfEffect(effect);
  const victimToken = grappledTokenOf(effect);
  const scene = victimToken?.parent ?? null;
  if ( !scene ) return;
  for ( const token of scene.tokens ) {
    const actor = token.actor;
    if ( !actor || (actor === victim) || (actor.uuid === victim?.uuid) ) continue;
    for ( const old of grappleEffectsOf(actor).filter(e => (e !== effect) && (originItemOf(e)?.uuid === item.uuid)) ) {
      if ( old._destroyed ) continue;
      try { await old.delete(); }
      catch(err) { if ( actor.effects.has(old.id) ) throw err; }
      log(`grapple: ${item.name} holds only one creature — ${token.name} released for ${victimToken.name}`);
      notice(token, { key: "Empoignade.UneSeule", data: { name: token.name, item: item.name } }, "info",
        { all: true, action: "grappleReleased", outcome: "success" });
    }
  }
}

/** #471: the creatures this item holds on a scene, a token by actor. A dead one no longer takes up a limb. */
function heldBy(item, scene) {
  const held = new Map();
  for ( const token of scene?.tokens ?? [] ) {
    const actor = token.actor;
    if ( !actor || actor.statuses.has("dead") ) continue;
    if ( grappleEffectsOf(actor).some(e => (originItemOf(e)?.uuid === item.uuid) && ((grappleSceneOf(e) ?? scene.id) === scene.id)) ) held.set(actor.uuid, token);
  }
  return held;
}

/**
 * #471: `grapples.max` — the item already holds as many creatures as it has limbs: of the effects about to be placed on `target`, those
 * that grapple are left out (with what they carry "until the grapple ends"), the rest goes through. The table sees and hears it, the GM is
 * told why and how to grapple anyway (the GM correction places the effects of an activity without this limit).
 * @param {Activity|null} activity
 * @param {TokenDocument|null} target
 * @param {Array<{id: string}>} refs   the effects to place
 * @returns {Promise<Array<{id: string}>>}
 */
export async function withinGrappleCap(activity, target, refs) {
  const item = activity?.item;
  const max = (target?.actor && refs.length) ? grapplesRuleOf(item)?.max : null;
  if ( !max ) return refs;
  const others = refs.filter(r => !item.effects.get(r.id)?.statuses?.has("grappled"));
  if ( (others.length === refs.length) || conditionImmunitiesAgainst(target.actor, activity.actor ?? null).includes("grappled") ) return refs;
  const held = heldBy(item, target.parent);
  // Already held by this attack (even a hold too many the GM forced): nothing new is grappled.
  if ( (held.size < max) || held.has(target.actor.uuid) ) return refs;
  const names = [...held.values()].map(t => t.name).join(", ");
  log(`grapple: ${item.name} already holds ${held.size} creature(s) of ${max} (${names}) — ${target.name} is not grappled`);
  notice(target, { key: "Empoignade.PrisesOccupees" }, "refused", { all: true, sound: CORE_SOUNDS.dull });
  await alertGM({ text: loc("Empoignade.PrisesOccupeesMJ", { name: target.name, item: item.name, n: max, held: names }), item, actor: activity.actor ?? null });
  return others;
}

/** Un effet supprimé : l'Agrippé emporte la marque ; la marque (lâcher prise) emporte l'Agrippé. */
async function unlink(effect) {
  const grappling = effect.getFlag?.(MODULE_ID, "grappling");
  if ( grappling ) {
    const grappled = fromUuidSync(grappling.effect);
    if ( grappled && !grappled._destroyed ) {
      await grappled.delete();
      log(`grapple: ${effect.parent?.name} lets go`);
    }
    return;
  }
  if ( !effect.statuses?.has("grappled") ) return;
  const grappler = grapplerOf(effect);
  const marks = grapplingMarksOf(grappler).filter(m => m.getFlag(MODULE_ID, "grappling").effect === effect.uuid);
  if ( marks.length ) await grappler.deleteEmbeddedDocuments("ActiveEffect", marks.map(m => m.id));
}

/** Les marques par lesquelles ce token agrippe cette victime (vide s'il ne l'agrippe pas). */
export function holdsOf(grapplerToken, victimToken) {
  return grapplingMarksOf(grapplerToken?.actor).filter(m => m.getFlag(MODULE_ID, "grappling").target === victimToken?.uuid);
}

/**
 * §18.23 : relâcher sa victime (règles 2024 : quand on veut, sans action). La marque retirée emporte l'Agrippé de la
 * victime (`unlink`, sur le MJ actif) : le propriétaire de l'agrippeur n'a besoin d'aucun droit sur elle.
 */
export async function releaseGrapple(grapplerToken, victimToken) {
  const marks = holdsOf(grapplerToken, victimToken);
  if ( !marks.length ) return;
  await grapplerToken.actor.deleteEmbeddedDocuments("ActiveEffect", marks.map(m => m.id));
  ui.notifications.info(loc("Empoignade.Relache", { name: grapplerToken.name, target: shownName(victimToken) }));
}

/* -------------------------------------------- */
/*  Traîner sa victime                          */
/* -------------------------------------------- */

/** L'agrippeur a marché : ses victimes suivent. Une téléportation ne traîne personne (l'empoignade cesse). */
async function dragVictims(token, movement, operation) {
  if ( operation?.[MODULE_ID]?.dragged ) return;
  const victims = victimsOf(token);
  if ( !victims.length ) return;
  const passed = movement.passed?.waypoints ?? [];
  if ( passed.some(w => CONFIG.Token.movement.actions[w.action]?.teleport || (w.action === "displace")) ) return;
  const from = movement.origin ?? passed[0];
  const to = committedPosition(token);
  if ( !from ) return;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = (to.elevation ?? 0) - (from.elevation ?? 0);
  for ( const victim of victims ) {
    // §18.17 : le Tertre errant « engloutit » en agrippant — sa victime est DANS son espace, l'avalement la fait suivre.
    if ( swallowerOf(victim)?.token === token ) continue;
    const pos = committedPosition(victim);
    const spot = dragDestination(victim, token, { x: pos.x + dx, y: pos.y + dy });
    if ( !spot ) { log(`grapple: ${victim.name} cannot be placed near ${token.name}`); continue; }
    await victim.move([{ x: spot.x, y: spot.y, elevation: (pos.elevation ?? 0) + dz, level: to.level, snapped: true, action: "displace" }],
      { [MODULE_ID]: { cleared: true, dragged: true } });
    log(`grapple: ${token.name} drags ${victim.name}`);
  }
}

/* -------------------------------------------- */
/*  S'échapper                                  */
/* -------------------------------------------- */

/**
 * §16.54 : se libérer d'une entrave par le test que son item écrit (Enchevêtrement : Force (Athlétisme) contre le DD de
 * sauvegarde des sorts du lanceur). La réussite retire l'effet de la créature, pas le sort : les autres restent pris.
 */
async function escapeRestraint(actor, { effect, item, ability, skill, dc }) {
  const rolls = await rolledAndShown(() => skill
    ? actor.rollSkill({ skill, ...(ability ? { ability } : {}), target: dc }, { configure: false })
    : actor.rollAbilityCheck({ ability, target: dc }, { configure: false }));
  const total = rolls?.[0]?.total;
  if ( !Number.isFinite(total) ) return false;
  const free = total >= dc;
  escapeNotice(actor, free);
  log(`${actor.name} ${free ? "breaks free of" : "does not break free of"} ${item.name} (${total} vs DC ${dc})`);
  ui.notifications.info(loc(free ? "Entrave.Libere" : "Entrave.Rate", { name: actor.name, source: item.name }));
  if ( free ) await effect.delete();
  return free;
}

/** §252 : l'issue d'une évasion, chez tous (texte flottant et son), après les dés 3D. */
function escapeNotice(actor, free) {
  const token = tokenOfActor(actor);
  if ( token ) notice(token, { key: free ? "Retour.Action.Libere" : "Retour.Action.Retenu" }, free ? "gain" : "refused",
    { all: true, action: "escape", outcome: free ? "success" : "failure" });
}

/** Plusieurs choses dont s'échapper (une empoignade et une entrave…) : laquelle ? La première sans réponse. */
async function pickEscape(actor, options) {
  const answer = await timedWait({
    window: { title: loc("Menu.Echapper"), icon: "fa-solid fa-person-running" },
    content: `<p>${loc("Entrave.Choisir", { name: actor.name })}</p>`,
    buttons: options.map((o, i) => ({ action: String(i), label: o.label, default: i === 0 }))
  }, { fallback: "0", awaiting: { actor, kind: "choice" } });
  return (answer === null) ? null : options[Number(answer)] ?? null;
}

/** Le test d'évasion, sur le client de celui qui s'échappe. true si libre. */
async function attemptEscape(actor) {
  // §18.21 : avalé par un item qui porte son propre test d'évasion (Cube gélatineux, Tertre errant).
  const swallowed = await escapeSwallow(actor);
  if ( swallowed !== null ) return swallowed;
  const options = [
    ...grappleEffectsOf(actor).slice(0, 1).map(effect => ({ kind: "grapple", effect,
      label: loc("Entrave.Empoignade", { by: shownName(grapplerOf(effect)) || "?" }) })),
    ...escapableRestraintsOf(actor).map(r => ({ kind: "restraint", ...r, label: r.item.name })),
    // §43.2 : les effets auxquels une action du porteur met fin (contenu `actionEnds`) — par le test de l'item (comme une
    // entrave), par la sauvegarde du sort rejouée, ou sans jet.
    ...ownEndingsOf(actor).map(e => e.check
      ? { kind: "restraint", effect: e.effect, item: e.item, ...e.check, label: e.item.name }
      : { kind: "ending", ending: e, label: e.item.name })
  ];
  if ( !options.length ) { ui.notifications.info(loc("Entrave.Rien", { name: actor.name })); return false; }
  const chosen = (options.length === 1) ? options[0] : await pickEscape(actor, options);
  if ( !chosen ) return false;
  if ( chosen.kind === "restraint" ) return escapeRestraint(actor, chosen);
  if ( chosen.kind === "ending" ) return endOwn(chosen.ending);
  const effect = chosen.effect;
  const dc = escapeDcOf(effect);
  if ( dc === null ) { ui.notifications.warn(loc("Empoignade.DDInconnu", { name: actor.name })); return false; }
  const skills = actor.system.skills ?? {};
  const skill = ((skills.acr?.total ?? -Infinity) > (skills.ath?.total ?? -Infinity)) ? "acr" : "ath";
  // §281 : Inexorable — l'agrippeur impose le Désavantage aux tests contre sa prise.
  const disadvantage = await inescapableFor(grapplerOf(effect), actor.name);
  if ( disadvantage ) log(`${actor.name}: Disadvantage on the escape check (${grapplerOf(effect)?.name})`);
  // §304 (repasse C9) : Forte carrure du goliath — « Avantage aux tests pour mettre fin à l'état Agrippé » (drapeau de dnd5e posé par le trait).
  const advantage = actor.flags?.dnd5e?.powerfulBuild === true;
  if ( advantage ) log(`${actor.name}: Advantage on the escape check (Powerful Build)`);
  const rolls = await rolledAndShown(() => actor.rollSkill({ skill, target: dc, ...(disadvantage ? { disadvantage: true } : {}), ...(advantage ? { advantage: true } : {}) }, { configure: false }));
  const total = rolls?.[0]?.total;
  if ( !Number.isFinite(total) ) return false;
  escapeNotice(actor, total >= dc);
  if ( total >= dc ) {
    await effect.delete();
    log(`${actor.name} escapes (${total} vs DC ${dc})`);
    ui.notifications.info(loc("Empoignade.Echappe", { name: actor.name, by: shownName(grapplerOf(effect)) }));
    return true;
  }
  log(`${actor.name} does not escape (${total} vs DC ${dc})`);
  ui.notifications.info(loc("Empoignade.Rate", { name: actor.name }));
  return false;
}

/**
 * S'échapper, pour toute créature agrippée (menu contextuel) : par son item d'action de base s'il en a un
 * (légalité et budget comme n'importe quel item), sinon — un PNJ — le test directement, et l'action
 * débitée du budget du tour.
 * @param {TokenDocument} token
 * @param {{event?: Event}} [options]
 */
export async function escapeGrapple(token, { event=null }={}) {
  const actor = token?.actor;
  if ( !actor ) return;
  const item = actor.items.find(i => basicActionOf(i) === "escape");
  const activity = item?.system.activities?.contents?.[0];
  if ( activity ) return activity.use({ event });
  const combatant = combatantFor(actor);
  if ( combatant ) {
    const before = readBudget(combatant);
    await writeBudget(combatant, spendUse(before, { cost: "action", weaponAttack: false, usesSpellSlot: false },
      { isOwnTurn: isOwnTurn(combatant), attacksPerAction: 1 }));
  }
  await attemptEscape(actor);
}

/** S'échapper par l'item, sur le client de l'auteur, après l'utilisation (la carte et le budget sont faits). */
async function onPostUse(activity) {
  if ( basicActionOf(activity.item) !== "escape" ) return;
  await attemptEscape(activity.actor);
}

export function registerGrapple() {
  const check = { executor: true, label: "grapple: does it still hold?" };
  route("updateToken", (token, changes) => {
    if ( ["x", "y", "elevation", "level"].some(k => k in changes) ) scheduleCheck([token.parent]);
  }, check);
  // §502 : un token retiré (la liane invoquée qui tenait une empoignade, `grapples.by: "summon"`) — l'empoignade se rejuge.
  route("deleteToken", token => scheduleCheck([token.parent]), check);
  for ( const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) {
    route(hook, effect => {
      const actor = actorOfEffect(effect);   // un token non lié : l'effet est dans son ActorDelta
      if ( actor ) scheduleCheck(scenesOf(actor));
    }, check);
  }
  const marks = { executor: true, label: "grapple: grappler's mark" };
  route("createActiveEffect", effect => markGrappler(effect), marks);
  // §504 : un état posé par le moteur (étape `status` : empoignade au lieu des dégâts, Main agrippante) reçoit son origine APRÈS sa création
  // (adapter/engine/apply-effects.mjs `applyStatusToToken`, le modèle `condition` n'en a pas) : la marque se pose à ce moment-là. Le diff que
  // reçoit le hook ne porte pas la clé `origin` pour un effet `condition` (vu au banc, dnd5e 6.1.1 : seulement `flags`, `_stats`) : on
  // regarde tout Agrippé mis à jour — `markGrappler` ne fait rien sans agrippeur connu ni si la marque existe déjà.
  route("updateActiveEffect", effect => (effect.statuses?.has?.("grappled") ? markGrappler(effect) : null), marks);
  route("createActiveEffect", effect => onlyOneGrappled(effect), { executor: true, label: "grapple: only one creature at a time not enforced" });
  route("deleteActiveEffect", effect => unlink(effect), marks);
  route("moveToken", (token, movement, operation) => dragVictims(token, movement, operation),
    { executor: true, label: "grapple: the victim follows the grappler" });
  route("dnd5e.postUseActivity", activity => { onPostUse(activity).catch(err => console.error(`${MODULE_ID} | escape`, err)); },
    { label: "escape" });
}
