import { turnKeyOf, shouldTrigger, hitInGroup, markHit, entersArea, positionBeforeAreaMove, sliceOf, stepsInside, siblingFor, hitKey, pulseFor, pulseTargets, pickedAtPose } from "../../core/areas/area.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { spellRetypes } from "../../adapter/engine/messages.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { readAreaState, writeAreaState, lastingRegions, isInside, replayAgainst, noteExpiry, expiredRegions, pulseAll, zoneCenter, moveZoneTo, conditionalReplay } from "../../adapter/areas/areas.mjs";
import { payWithoutUse } from "../../adapter/engine/reactions.mjs";
import { concentrationOn, noteSummonExpiry, expiredSummons, replacedSummons } from "../../adapter/summons/summons.mjs";
import { placeAreaAt } from "../../adapter/areas/self-area.mjs";
import { positionOf as position, committedPosition, tokenCenter } from "../../adapter/turn/turn.mjs";
import { holdZoneEffects, holdDifficultTerrain, syncZoneEffects, refusesCarried, carrierOf, followsSave, CARRIERS } from "../../adapter/areas/zone-effects.mjs";
import { invalidateVision } from "../../adapter/vision/vision.mjs";
import { wallSideRuleOf, isThinWall, crossesWallRegion } from "../../adapter/areas/wall-side.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { announce } from "../engine/triggers.mjs";
import { log } from "../shared.mjs";
import { cannotBeStruck } from "../../adapter/movement/bodies.mjs";
import { sideOf, areEnemies } from "../../adapter/table/factions.mjs";
import { zoneChoiceMode, askZoneChoice } from "../../adapter/areas/zone-choice.mjs";
import { registerAreaVisibilitySetting, applyAreaVisibility } from "../../adapter/areas/area-visibility.mjs";
import { alliedSides } from "../../core/table/factions.mjs";
import { castLevelUsage } from "../../core/engine/usage.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { burnTick } from "./flammable.mjs";
import { arriving } from "../summons/arrival.mjs";
import { samePlane } from "../../adapter/vision/plane.mjs";
import { originItemOf } from "../../adapter/engine/facts.mjs";
import { tokenArt } from "../../adapter/support/token-art.mjs";
import { tieHeldRegions, removeHeldRegions, releaseHeldMark } from "../../adapter/areas/held-areas.mjs";
import { areaReachesAt } from "../../adapter/movement/space.mjs";
const currentTurnKey = () => turnKeyOf(game.combat?.started ? game.combat.round : null, game.combat?.turn);

/**
 * Issue #380, step 2: the creature is in the area's region (drawing, height band, level) AND the area reaches it as when it appeared
 * — true ball or Cone, no floor or ceiling in between (adapter/movement/space.mjs, `areaReachesAt`). The second test is made only
 * when the first holds.
 */
export const inArea = (token, region, at) => isInside(token, region, at) && areaReachesAt(region, token, at);

/** Le token peut-il subir la zone ? Pas celui qui l'a posée depuis lui-même, pas un mort. */
export function isAffectable(token, state) {
  if ( !token?.actor || (token.uuid === state.exclude) ) return false;
  if ( cannotBeStruck(token) ) return false;   // an object is no creature (§16.15, §16.60), unless marked attackable (AOE-221)
  if ( token.actor.statuses.has(CONFIG.specialStatusEffects.DEFEATED) ) return false;
  // §225 : une zone n'agit que sur son plan, celui de son lanceur.
  const caster = state.source ? fromUuidSync(state.source, { strict: false }) : null;
  if ( caster && !samePlane(caster, token) ) return false;
  // §401 : le choix du lanceur à la pose (« créatures de votre choix ») pour ceux qui étaient dedans.
  const picked = pickedAtPose(state, token.uuid);
  if ( picked !== null ) return picked;
  // §16.23 : même règle qu'à la pose (core/areas/area.mjs, selectAreaTargets) — alliés ou ennemis du lanceur seulement.
  if ( !["ally", "enemy"].includes(state.affects) || (state.originDisposition === null) || (state.originDisposition === undefined) ) return true;
  const sameSide = alliedSides(sideOf(token), state.originSide ?? { disposition: state.originDisposition });   // §181
  return state.affects === "ally" ? sameSide : !sameSide;
}

/**
 * La zone agit sur un token, si ses règles le veulent et s'il n'a pas déjà été touché ce tour.
 * Les écritures de la mémoire « déjà touché » sont mises en série par région.
 */
/**
 * Arcana lot 7 (F11): the usage message id when the region is one of the areas of a cast declared `zoneGroup` (several templates, one
 * area), else null.
 */
function groupOf(region) {
  const usage = readAreaState(region)?.usage ?? null;
  const item = usage ? game.messages.get(usage)?.getAssociatedActivity?.()?.item : null;
  return (item && (contentOf(item).entry?.zoneGroup === true)) ? usage : null;
}

/** Arcana lot 7 (F11): the states of the other areas of the same cast. */
const groupSiblings = (region, usage) => (region.parent?.regions ?? []).filter(r => r !== region).map(r => readAreaState(r))
  .filter(s => s?.usage === usage);

function tick(region, token, event, turnKey=currentTurnKey(), { times=1 }={}) {
  // Arcana lot 7 (F11): the areas of one `zoneGroup` cast share one queue, so a creature in two of them is affected once.
  const group = groupOf(region);
  return enqueue(group ? `area-group:${group}` : `area:${region.id}`, async () => {
    const state = readAreaState(region);
    if ( !state?.usage || !isAffectable(token, state) ) return;
    // §187 : hors combat, chaque entrée sur des chausse-trapes compte (pas de « tour » qui remettrait la mémoire à zéro).
    // §188 : de même pour une zone en feu.
    if ( (state.scatter || state.burning) && !game.combat?.started ) turnKey = `free:${Date.now()}`;
    const context = { event, token: hitKey(state, event, token.uuid), turnKey };
    if ( !shouldTrigger(state, context) ) return;
    const usageMessage = game.messages.get(state.usage);
    if ( !usageMessage ) return;
    if ( group && hitInGroup(groupSiblings(region, state.usage), context) ) return;
    await writeAreaState(region, { ...state, ...markHit(state, context) });
    log(`${region.name}: ${token.name} (${event})`);
    announce(event, { actor: token.actor, target: token.actor, region: region.uuid, usage: state.usage });
    // §188 : une zone en feu brûle (ses dégâts de feu) au lieu de rejouer son activité.
    if ( state.burning ) return burnTick(region, token, state.burning);
    const chosen = conditionalReplay(usageMessage, event, token) ?? siblingFor(state, event);   // §164
    // §169 : après son apparition, le mur à face brûlante blesse sans sauvegarde (traversée, fin de tour du côté brûlant).
    const noSave = !!(wallSideRuleOf(region) || region.getFlag(MODULE_ID, "sideOf"));
    await replayAgainst(usageMessage, token, { region: region.uuid, event, ...(times > 1 ? { times } : {}), ...(noSave ? { noSave } : {}) }, { activity: chosen });
    // §75 : une zone à nombre de déclenchements (`zoneCharges` : Cordon de flèches, 4 projectiles) tombe au dernier.
    // §303 : ou une formule du niveau de lancement (Cordon de flèches : « 2 × niveau », données de l'activité mise à l'échelle).
    const declared = contentOf(usageMessage.getAssociatedActivity?.()?.item).entry?.zoneCharges;
    const scaled = (typeof declared === "string") ? usageMessage.getAssociatedActivity?.({ scaled: true }) : null;
    const charges = scaled ? (Number(Roll.safeEval(Roll.replaceFormulaData(declared, scaled.getRollData?.() ?? {}))) || 0) : declared;
    if ( charges ) {
      const fired = (Number(readAreaState(region)?.fired) || 0) + 1;
      if ( fired >= charges ) {
        log(`${region.name}: ${fired}/${charges} triggers, the area ends`);
        await region.delete();
      } else {
        await writeAreaState(region, { ...readAreaState(region), fired });
        log(`${region.name}: ${fired}/${charges} triggers`);
      }
    }
  });
}

/**
 * C12-b : la zone vient d'apparaître (`enterOnPose`) — chaque créature qu'elle recouvre y « entre » (Invocation de céleste : soignée ou
 * brûlée dès l'apparition du Cylindre, pas à sa première fin de tour). Une fois par tour, comme toute entrée.
 */
export function enterAllInside(region) {
  for ( const token of region.parent?.tokens ?? [] ) if ( inArea(token, region) ) tick(region, token, "enter");
}

/**
 * Au sol (Tremblement de terre : « au contact du sol ») : pas plus haut que le bas de son niveau (V14), 0 sur une scène sans niveaux.
 * La zone, elle, a reçu une tranche d'élévation (runtime/movement/space.mjs) qui descend sous le sol : son bas ne dit rien.
 */
function grounded(token) {
  const pos = committedPosition(token);
  const bottom = Number(token.parent?.levels?.get?.(pos.level)?.elevation?.bottom);
  return (Number(pos.elevation) || 0) <= ((Number.isFinite(bottom) ? bottom : 0) + 1e-6);
}

/**
 * §91 : la zone agit au tour de son lanceur (`casterPulse`) — le rejeu numéro n (1 = le premier tour après la pose), l'activité
 * de l'entrée qui le couvre, sur ce qui est dedans (au plus `max`, les ennemis d'abord), ou utilisée par le lanceur (`use`).
 */
function casterPulse(region, caster, at) {
  return enqueue(`area:${region.id}`, async () => {
    const state = readAreaState(region);
    if ( !state?.usage || (state.source !== caster.uuid) ) return;
    const usageMessage = game.messages.get(state.usage);
    const item = usageMessage?.getAssociatedActivity?.()?.item;
    const rule = item ? contentOf(item).entry?.casterPulse : null;
    if ( !rule || (rule.at !== at) ) return;
    const n = (Number(state.pulses) || 0) + 1;
    await writeAreaState(region, { ...state, pulses: n });
    // Ce qui ne vaut qu'à partir de ce tour du lanceur (`fromPulse`, Tempête vengeresse) : le terrain difficile se pose, la vue
    // se recalcule (la zone obscurcit désormais).
    const whole = contentOf(item).entry ?? {};
    if ( whole.difficultTerrain?.fromPulse === n ) await holdDifficultTerrain(region);
    if ( whole.obscures?.fromPulse === n ) invalidateVision();
    const entry = pulseFor(rule, n);
    const sibling = entry ? item.system.activities?.get(entry.activity) : null;
    // Tsunami : le mur s'éloigne du lanceur avant de frapper ; §158 : Brume mortelle, Nuage incendiaire ne font que dériver (les
    // créatures que la zone recouvre en arrivant y « entrent » : le rejeu de l'entrée suit).
    if ( rule.away ) await driftAway(region, caster, rule.away);
    if ( !sibling ) { if ( !rule.away ) log(`${region.name}: caster's turn ${n}, nothing to replay`); return; }
    if ( entry.pay ) await payWithoutUse(sibling);
    if ( entry.use ) {
      // §406 : au niveau du lancement (message d'utilisation de la zone), sans emplacement de plus.
      await sibling.use({ [MODULE_ID]: { confirmed: true }, create: { measuredTemplate: false }, consume: { spellSlot: false },
        ...castLevelUsage(item.system.level, usageMessage.system?.scaling) }, { configure: false }, { create: false });
      log(`${region.name}: caster's turn ${n}, "${sibling.name}" used`);
      return;
    }
    const inside = region.parent.tokens.filter(t => inArea(t, region) && isAffectable(t, state) && (!rule.ground || grounded(t)));
    let tokens = pulseTargets(inside.map(t => ({ ...sideOf(t), doc: t })), sideOf(caster), entry.max).map(t => t.doc);
    // §403 : « six éclairs… sur six créatures de votre choix sous le nuage » (Tempête vengeresse, tour 3) — plus de créatures que
    // d'éclairs, ou des alliés dessous : le lanceur choisit (fenêtre de zone au choix, cochée d'office comme avant).
    if ( Number.isInteger(entry.max) && (zoneChoiceMode() !== "never")
      && ((inside.length > tokens.length) || tokens.some(t => !areEnemies(caster, t)) || (zoneChoiceMode() === "always")) ) tokens = await pickPulseTargets(caster, item, entry.max, inside, tokens);
    if ( !tokens.length ) log(`${region.name}: caster's turn ${n}, nobody in the area`);
    if ( tokens.length ) {
      log(`${region.name}: caster's turn ${n}, "${sibling.name}" on ${tokens.map(t => t.name).join(", ")}`);
      await pulseAll(usageMessage, tokens, sibling, region);
    }
    // « Une fois que la hauteur du mur est de 0 m, le sort prend fin » : l'item n'a plus d'utilisation.
    if ( rule.untilSpent && !((Number(item.system.uses?.value) || 0) > 0) ) {
      log(`${region.name}: no uses left, the spell ends`);
      const effect = concentrationOn(item);
      // La concentration emporte sa zone (runtime/spells/concentration.mjs) ; sans elle, la zone est retirée ici.
      if ( effect ) await item.actor?.endConcentration?.(effect);
      else if ( region.parent?.regions.get(region.id) ) await region.delete().catch(() => {});   // silent: may already be deleted (another client, a cascade)
    }
  });
}

/** §403 : le lanceur choisit au plus `max` créatures dans la zone ; sans réponse, le choix d'office. */
async function pickPulseTargets(caster, item, max, inside, chosen) {
  const checked = new Set(chosen.map(t => t.uuid));
  const candidates = inside.map(t => ({ token: t.uuid, name: t.name, img: tokenArt(t), checked: checked.has(t.uuid), enemy: areEnemies(caster, t) }));
  const answer = await askZoneChoice(caster.actor, { item: item.name, max, candidates });
  if ( !answer ) return chosen;
  const keep = new Set(answer.tokens.slice(0, max));
  log(`${item.name}: the caster chose ${keep.size} creature(s) of ${inside.length}`);
  return inside.filter(t => keep.has(t.uuid));
}

/** §91 : la zone s'éloigne du lanceur de `distance` (Tsunami : 15 m à chacun de ses tours). */
async function driftAway(region, caster, { distance, units }) {
  const center = zoneCenter(region);
  if ( !center ) return;
  const scene = region.parent;
  const from = tokenCenter(caster);
  const dx = center.x - from.x, dy = center.y - from.y;
  const length = Math.hypot(dx, dy);
  if ( !(length > 0) ) return;
  let gridDistance = lengthIn(distance, units, scene.grid.units);
  const px = gridDistance * (scene.grid.size / scene.grid.distance);
  await moveZoneTo(region, { x: center.x + (dx / length) * px, y: center.y + (dy / length) * px });
  log(`${region.name}: moves away by ${distance} ${units}`);
}

/**
 * §91 : la zone qui dure d'un item à `zoneEnd` vient de tomber (concentration rompue, durée écoulée, retirée) — le lanceur utilise
 * l'activité (sans rien consommer ni fenêtre), puis sa zone est posée au centre de celle qui tombe ; la résolution de zone habituelle
 * suit. MJ actif.
 */
async function onZoneEnd(region) {
  const state = readAreaState(region);
  const usageMessage = state?.usage ? game.messages.get(state.usage) : null;
  const item = usageMessage?.getAssociatedActivity?.()?.item;
  const rule = item ? contentOf(item).entry?.zoneEnd : null;
  const activity = rule ? item.system.activities?.get(rule.activity) : null;
  const caster = state?.source ? fromUuidSync(state.source, { strict: false }) : null;
  const point = zoneCenter(region);
  if ( !activity || !caster?.parent || !point ) return;
  log(`${region.name}: the area ends, "${activity.name}"`);
  // §406 : au niveau du lancement — la concentration est tombée avec la zone, rien d'autre ne garde la montée (Boule de feu à
  // retardement lancée au niveau 9 : 12d6 + 2d6, pas 12d6).
  const used = await activity.use({ [MODULE_ID]: { confirmed: true }, create: { measuredTemplate: false }, consume: false,
    ...castLevelUsage(item.system.level, usageMessage.system?.scaling) }, { configure: false });
  if ( !used ) return;
  await placeAreaAt(activity, caster, point);
}

/** Fin du tour de l'un, début du tour de l'autre. */
function onTurnChange(combat, prior, current) {
  const scene = combat.scene ?? canvas.scene;
  const ended = combat.combatants.get(prior?.combatantId)?.token;
  const started = combat.combatants.get(current?.combatantId)?.token;
  for ( const region of lastingRegions(scene) ) {
    // La fin d'un tour appartient au tour qui s'achève : une créature déjà touchée pendant ce
    // tour-là (à la pose, en entrant) ne l'est pas de nouveau en le terminant. Vu en jeu.
    if ( ended && (ended.parent === scene) && inArea(ended, region) ) {
      tick(region, ended, "turnEnd", turnKeyOf(prior.round, prior.turn));
    }
    if ( started && (started.parent === scene) && inArea(started, region) ) tick(region, started, "turnStart");
    if ( ended && (readAreaState(region)?.source === ended.uuid) ) casterPulse(region, ended, "turnEnd");
    if ( started && (readAreaState(region)?.source === started.uuid) ) casterPulse(region, started, "turnStart");
  }
}

/**
 * §100 bis : les cases parcourues dans une zone `moves`, par token, le temps d'un déplacement que le cœur découpe en morceaux
 * (points de contrôle d'une marche du moteur, §99 ; régions) : un seul rejeu à la fin, pas un par morceau.
 * @type {Map<TokenDocument, {chain: string, counts: Map<RegionDocument, number>}>}
 */
const crossings = new Map();

/** Le rejeu des cases notées pour ce token (fin du déplacement, ou déplacement arrêté). */
function settleCrossings(token) {
  const pending = crossings.get(token);
  if ( !pending ) return;
  crossings.delete(token);
  for ( const [region, n] of pending.counts ) {
    if ( (n > 0) && region.parent ) tick(region, token, "moves", currentTurnKey(), { times: n });
  }
}

/** Un token se déplace : entre-t-il dans une zone, la traverse-t-il, et combien de cases y parcourt-il ? */
function onMoveToken(token, movement) {
  const chain = movement.chain?.[0] ?? movement.id;
  if ( crossings.get(token)?.chain !== chain ) settleCrossings(token);   // un autre déplacement : le précédent est clos
  const regions = lastingRegions(token.parent);
  if ( regions.length ) {
    const waypoints = [...(movement.passed?.waypoints ?? []), movement.destination].filter(Boolean).map(position);
    let steps = null;
    for ( const region of regions ) {
      // §169, §173 : un mur fin — on « y entre » aussi en le traversant (un anneau peut passer par des centres de case).
      if ( isThinWall(region) ) {
        steps ??= passedCells(token, movement);
        if ( steps.length && crossesWallRegion(region, token, [position(movement.origin), ...steps]) ) tick(region, token, "enter");
      }
      const before = inArea(token, region, position(movement.origin));
      if ( entersArea(before, waypoints.map(w => inArea(token, region, w))) ) tick(region, token, "enter");
      // §16.20 : « pour chaque tranche de 1,50 m parcourue » dans la zone — case par case le long du trajet réellement
      // parcouru (téléportation exclue), un seul rejeu aux dés multipliés.
      if ( !readAreaState(region)?.on?.includes("moves") ) continue;
      steps ??= passedCells(token, movement);
      const n = stepsInside(steps.map(p => inArea(token, region, p)));
      if ( !(n > 0) ) continue;
      const entry = crossings.get(token) ?? { chain, counts: new Map() };
      entry.counts.set(region, (entry.counts.get(region) ?? 0) + n);
      crossings.set(token, entry);
    }
  }
  // Le cœur enchaînera un autre morceau (`pending`) : on attend la fin pour rejouer.
  if ( (token.movement?.id === movement.id) && (token.movement.state === "pending") ) return;
  settleCrossings(token);
}

/** Les cases d'arrivée du trajet parcouru par ce segment, départ exclu (vides pour une téléportation). */
function passedCells(token, movement) {
  const passed = movement.passed?.waypoints ?? [];
  if ( !passed.length || passed.every(w => CONFIG.Token.movement.actions[w.action]?.teleport) ) return [];
  const origin = position(movement.origin);
  return token.getCompleteMovementPath([origin, ...passed.map(position)]).slice(1).map(position);
}

/**
 * Dés multipliés (§16.20) : un rejeu `moves` porte `times` dans sa configuration de jet (adapter/engine/messages.mjs) ; chaque
 * terme « XdY » devient « (X × n)dY » — « 2d4 par tranche » parcourue.
 */
function onPreRollDamage(config) {
  // §16.27 : le type de dégâts choisi par l'auteur (Orbe chromatique), pour chaque jet qui le permet.
  const damageType = config?.[MODULE_ID]?.damageType;
  // Relevé des trous : Sorts psychiques — le type en plus remplace celui des parts du sort (pas des dégâts bonus ajoutés ensuite).
  const retyped = damageType && spellRetypes(config.subject).includes(damageType);
  if ( damageType ) for ( const roll of config.rolls ?? [] ) {
    // Core#321: a bonus part (runtime/engine/triggers.mjs) keeps its own type — Conjure Minor Elementals' 2d8 is chosen apart from the spell's.
    if ( roll.options?.[MODULE_ID]?.bonusPart ) continue;
    const types = roll.options?.types ?? [];
    if ( retyped && !types.includes(damageType) ) roll.options.types = [...types, damageType];
    if ( retyped || types.includes(damageType) ) roll.options.type = damageType;
  }
  const times = config?.[MODULE_ID]?.times;
  if ( !(times > 1) ) return true;
  for ( const roll of config.rolls ?? [] ) {
    roll.parts = (roll.parts ?? []).map(part => String(part).replace(/(\d*)d(\d+)/g, (_, n, faces) => `${(Number(n) || 1) * times}d${faces}`));
  }
  return true;
}

/**
 * La zone elle-même se déplace (Rayon de lune) : elle « entre » sur ceux qu'elle recouvre désormais.
 * §300 (repasse C5) : pas sur ceux qu'elle recouvrait déjà — Esprits gardiens suit son lanceur : à chaque pas, toute créature restée dans
 * l'émanation refaisait sa sauvegarde (« quand l'émanation entre dans l'espace d'une créature »). Le centre de la zone est noté dans son
 * état (`at`) ; un token qui, ramené du même déplacement, était déjà dedans n'y entre pas. Sans centre noté (zone d'avant), comme avant.
 * §551: the elevation slice is noted too (`slice`), and the shift is `positionBeforeAreaMove` (core/areas/area.mjs), which also fixes its
 * direction (a step towards a creature at the edge now makes it enter).
 */
function onUpdateRegion(region, changes) {
  const state = readAreaState(region);
  // §551: the core moves an attached Emanation's elevation slice with its token (client/documents/token.mjs:2525-2545) — a vertical
  // move of the caster is a move of the area too.
  if ( !state?.usage || !(("shapes" in changes) || ("attachment" in changes) || ("elevation" in changes)) ) return;
  const now = zoneCenter(region);
  const sliceNow = sliceOf(region._source.elevation);
  const move = { at: state.at ?? null, now, sliceBefore: ("slice" in state) ? state.slice : null, sliceNow };
  for ( const token of region.parent.tokens ) {
    if ( !inArea(token, region) ) continue;
    const before = positionBeforeAreaMove(committedPosition(token), move);
    if ( before && inArea(token, region, before) ) continue;   // already inside before the area moved
    tick(region, token, "enter");
  }
  enqueue(`area:${region.id}`, async () => {
    const current = readAreaState(region);
    if ( current?.usage ) await writeAreaState(region, { ...current, ...(now ? { at: now } : {}), slice: sliceNow });
  });
  releaseZoneBound(region.parent);
}

/**
 * §300 (repasse C5) : un effet d'un item `zoneBound` ne tient que dans une zone de cet item — Esprits gardiens : « la Vitesse d'une
 * créature est divisée par deux dans l'émanation ». L'effet posé par la sauvegarde est retiré à la créature qui n'est plus dans aucune
 * zone de l'item (elle sort, la zone s'éloigne, la zone finit) ; y revenir rejoue la zone, qui le repose. MJ actif.
 */
function releaseZoneBound(scene, tokens=null) {
  if ( !scene ) return;
  return enqueue(`zone-bound:${scene.id}`, async () => {
    const zones = lastingRegions(scene).map(r => ({ region: r, item: game.messages.get(readAreaState(r).usage)?.getAssociatedActivity?.()?.item?.uuid }));
    for ( const token of tokens ?? scene.tokens ) {
      const actor = token.actor;
      if ( !actor ) continue;
      const gone = [];
      for ( const effect of actor.effects ) {
        const item = originItemOf(effect);
        // Pas l'item du lanceur sur lui-même (sa Concentration), seulement ce que la zone a posé sur une autre créature.
        if ( !item || (item.actor === actor) || (contentOf(item).entry?.zoneBound !== true) ) continue;
        // §438 : un effet posé par un comportement de zone de dnd5e (`system.origin.behavior` : la Vitesse divisée par deux des Esprits
        // gardiens du Manuel 3.0.0) — dnd5e le retire lui-même à la sortie ; le retirer aussi faisait une erreur du serveur.
        if ( effect.system?.origin?.behavior ) continue;
        if ( zones.some(z => (z.item === item.uuid) && isInside(token, z.region)) ) continue;
        gone.push(effect.id);
      }
      if ( !gone.length ) continue;
      const left = gone.filter(id => actor.effects.has(id));
      // Un à un : un effet retiré entre-temps (par dnd5e, par un autre client) ne fait pas échouer les autres.
      for ( const id of left ) if ( actor.effects.has(id) ) await actor.deleteEmbeddedDocuments("ActiveEffect", [id]).catch(() => null);   // silent: may already be deleted (another client, a cascade)
      log(`${token.name}: out of the area, ${left.length} effect(s) bound to it removed`);
    }
  });
}

/** A summon sent away: its token (the core removes its combatant). Active GM. */
async function dismissSummon(token, why) {
  const name = token.name;
  await token.delete();
  log(`${name}: ${why}, dismissed`);
}

/** §16.37 : l'heure du monde avance (repos, voyage, rounds de combat) — les zones échues disparaissent. MJ actif. */
async function onWorldTime(worldTime) {
  // §16.39 : les créatures invoquées pour une durée (Compagnon sauvage) — et leurs combattants.
  for ( const token of expiredSummons(worldTime) ) await dismissSummon(token, "duration elapsed");
  const gone = expiredRegions(worldTime);
  for ( const region of gone ) {
    const name = region.name;
    await region.delete();
    log(`area "${name}": duration elapsed, removed`);
  }
}

/**
 * #476: creatures that may have changed side: the effects carried by an area that spares a side are judged again. One at a time (one change
 * of faction calls both hooks: two at once would lay the effect twice). Active GM.
 */
function resyncSides(tokens) {
  const concerned = Array.from(tokens).filter(t => t.actor && t.parent?.regions.some(r => r.tokens?.has(t) && followsSave(r)));
  if ( !concerned.length ) return;
  return enqueue("carried-sides", async () => {
    for ( const token of concerned ) {
      const n = await syncZoneEffects(token, { sides: true });
      if ( n ) log(`${token.name}: area effects realigned with its side (${n})`);
    }
  });
}

export function registerAreas() {
  const trigger = { executor: true, label: "area: trigger interrupted" };
  // §530: who sees an area placed from an activity (world setting), set on the client that creates it.
  registerAreaVisibilitySetting();
  route("preCreateRegion", (region, data) => { applyAreaVisibility(region, data); }, { label: "area: visibility setting not applied" });
  route("createRegion", async region => {
    const at = await noteExpiry(region);
    if ( at !== null ) log(`area "${region.name}": ends at world time ${at} (in ${at - game.time.worldTime} s)`);
  }, { executor: true, label: "area: duration not recorded" });
  // §37.4 : effets portés dans la zone (Silence) — le comportement du cœur, qui pose et retire seul.
  route("createRegion", async region => {
    const held = await holdZoneEffects(region);
    if ( held ) log(`area "${region.name}": ${held.effects.join(", ")} carried inside`);
  }, { executor: true, label: "area: carried effects not applied" });
  // #476: the effect carried by a « creatures of your choice » area (Spirit Guardians' halved Speed) spares whom its save spares.
  route("preCreateActiveEffect", effect => {
    if ( !refusesCarried(effect) ) return true;
    log(`${effect.parent.name}: spared by the area, "${effect.name}" not applied`);
    return false;
  }, { cancellable: true, label: "area: carried effect not checked against whom the area spares" });
  // #476: a creature that changes side inside the area (its disposition, its faction, a grudge) — its next save follows, so does the effect.
  route("updateToken", (token, changes) => {
    const own = changes?.flags?.[MODULE_ID] ?? {};
    if ( ("disposition" in (changes ?? {})) || ["faction", "-=faction", "stance", "-=stance"].some(k => k in own) ) return resyncSides([token]);
  }, { executor: true, label: "area: carried effects not realigned with a changed side" });
  route(`${MODULE_ID}.factionsChanged`, ({ scene }={}) => resyncSides(scene?.tokens ?? []), { executor: true, label: "area: carried effects not realigned with the factions" });
  // #380 step 2 (AOE-V04): a region behavior gives its effect to a creature it counts inside (at the area's birth, on entering): the
  // sync takes it back at once when the area does not reach that creature (a floor in between, outside the true ball).
  route("createActiveEffect", async effect => {
    if ( !carrierOf(effect) ) return;
    for ( const token of effect.parent?.getActiveTokens?.(false, true) ?? [] ) {
      const n = await syncZoneEffects(token);
      if ( n ) log(`${token.name}: area effects realigned with the area's reach (${n})`);
    }
  }, { executor: true, label: "area: carried effects not realigned with the area's reach" });
  // §69 : terrain difficile perdu par les données (Enchevêtrement du Manuel des joueurs premium…).
  route("createRegion", async region => {
    const behavior = await holdDifficultTerrain(region);
    if ( behavior ) log(`area "${region.name}": difficult terrain applied`);
  }, { executor: true, label: "area: difficult terrain not applied" });
  route("updateWorldTime", onWorldTime, { executor: true, label: "area: duration elapsed, not removed" });
  route("deleteRegion", onZoneEnd, { executor: true, label: "area: ended without its activity (zoneEnd)" });
  // §300 : les effets tenus par une zone (`zoneBound`) tombent hors d'elle.
  route("deleteRegion", region => releaseZoneBound(region.parent), { executor: true, label: "area: bound effects not removed" });
  // Areas held by a caster mark, without concentration (Tiny Hut): the mark holds them, the mark going takes them, the last of them
  // going takes the mark (adapter/areas/held-areas.mjs).
  route("createActiveEffect", async effect => {
    const tied = await tieHeldRegions(effect);
    if ( tied.length ) log(`${effect.parent?.name ?? "?"}: ${tied.length} area(s) held by "${effect.name}"`);
  }, { executor: true, label: "area: not tied to its caster's mark" });
  route("deleteActiveEffect", async effect => {
    const removed = await removeHeldRegions(effect);
    if ( removed ) log(`${effect.parent?.name ?? "?"}: ${removed} area(s) removed with "${effect.name}"`);
  }, { executor: true, label: "area: not removed with its caster's mark" });
  route("deleteRegion", async region => {
    const mark = await releaseHeldMark(region);
    if ( mark ) log(`area "${region.name}" gone: "${mark.name}" ends on ${mark.parent?.name ?? "?"}`);
  }, { executor: true, label: "area: its caster's mark not removed" });
  route("moveToken", token => {
    if ( (token.movement?.state === "pending") || !lastingRegions(token.parent).length ) return;
    // Comme `syncZoneEffects` : une seconde plus tard, le déplacement est tout à fait posé.
    setTimeout(() => releaseZoneBound(token.parent, [token])?.catch(err => console.error(`${MODULE_ID} | bound effects`, err)), 1000);
  }, { executor: true, label: "area: bound effects not removed" });
  route("createToken", arriving(async tokenDoc => {
    const at = await noteSummonExpiry(tokenDoc);
    if ( at !== null ) log(`${tokenDoc.name}: dismissed at world time ${at} (in ${at - game.time.worldTime} s)`);
  }), { executor: true, label: "summon: duration not recorded" });
  // §230 : Appel de destrier — le nouveau destrier remplace l'ancien.
  route("createToken", async tokenDoc => {
    for ( const token of replacedSummons(tokenDoc) ) await dismissSummon(token, `replaced by ${tokenDoc.name}`);
  }, { executor: true, label: "summon: previous one not replaced" });
  route("combatTurnChange", onTurnChange, trigger);
  route("moveToken", onMoveToken, trigger);
  // §191 : les effets portés par une zone (Silence, Tempête radieuse) suivent la position, téléportation comprise — après le
  // comportement du cœur, qui agit à l'entrée et à la sortie qu'il voit (une seconde plus tard : sa création ou son retrait est fait).
  route("moveToken", token => {
    if ( !token.parent?.regions.some(r => r.behaviors.some(b => CARRIERS.includes(b.type))) ) return;
    setTimeout(() => {
      syncZoneEffects(token).then(n => { if ( n ) log(`${token.name}: area effects realigned with its position (${n})`); })
        .catch(err => console.error(`${MODULE_ID} | area effects`, err));
    }, 1000);
  }, { executor: true, label: "area: carried effects not realigned" });
  // Un déplacement arrêté entre deux morceaux (`stopMovement`, appelé sur tous les clients, documents/token.mjs:792) : les cases
  // déjà parcourues comptent.
  route("stopToken", settleCrossings, trigger);
  route("updateRegion", onUpdateRegion, trigger);
  route("dnd5e.preRollDamageV2", onPreRollDamage, { cancellable: true, label: "damage: dice multiplied (area), type chosen" });
}
