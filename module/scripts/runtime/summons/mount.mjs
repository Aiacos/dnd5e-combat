/**
 * Mount and order to a companion (§490, brick B08). Pure rules: core/summons/mount.mjs; reads: adapter/summons/mount.mjs.
 *
 *  - Mount / Dismount: entries of the context menu (rider on its mount, or on itself once mounted). In combat, half
 *    the rider's Speed (budget `stood`, like standing up: Handbook 2024, "Mounting and Dismounting"). A rule refusal (not its
 *    rider, too big, not in contact, Prone, not enough movement left) is forced through the legality window; "already
 *    mounted" (rider), "already mounted" (mount) and "not a mount" stay blunt. The writes (flags, movements, Initiative):
 *    active GM, through the request `MOUNT_QUERY` (the sender must own the rider).
 *  - Common movement (active GM): the mount walks, the rider is put back at the center of its space; the rider moved (its
 *    player takes it in hand), the mount follows it by the same offset then it is seated again. `displace` step, taken cells
 *    ignored.
 *  - Draw order (active GM): the rider is drawn above its mount (its `sort` one above the mount's), so that a click at the centre of
 *    the pair reaches the rider. A mount larger than its rider stays reachable on the squares the rider does not cover; a mount no
 *    larger than its rider is wholly covered and is reached through the context menu's portraits. Set at each seat, corrected when
 *    someone changes either order by hand, put right for the pairs of an older world when it loads; the rider's own order comes back
 *    when it leaves the saddle. None of these writes enters Foundry's undo history.
 *  - Controlled mount: its Initiative is set just after its rider's (at mounting, at the start of the combat, when the
 *    rider's changes); without an order this round, it takes only Dash, Disengage, Dodge (runtime/turn/turn.mjs, issue
 *    `mountNotCommanded`).
 *  - Fall: the rider or the mount Prone, Incapacitated (or worse) or at 0 HP — the link drops, the rider is placed beside it,
 *    Prone.
 *  - Order (`commands`): at the use of the item, the designated companions within range are commanded for this round
 *    (`flags.dnd5e-combat.commanded`); none within range: the legality says so (issue `commandFar`, forceable) and the forced
 *    order counts for all the designated companions of the scene.
 * Each move: a floating text seen by all and a sound (`notice … all`, actions `mount`, `dismount`, `thrown`, `command` of the
 * hook `dnd5e-combat.feedback`, which darsh-animations can animate).
 */

import { MODULE_ID } from "../../constants.mjs";
import { actsFor } from "../../core/engine/requests.mjs";
import { isControlled, seatSort } from "../../core/summons/mount.mjs";
import { initiativeAfter, standUpCost, movementAllowance } from "../../core/turn/turn.mjs";
import { COMMANDED, MOUNTED_ON, RIDDEN, SEAT_SORT, bondBrokenFor, commandRuleOf, companionsOf, masterTokenOf, mountOf, mountProblemFor,
  mountRuleOf, riderOf, seatOf } from "../../adapter/summons/mount.mjs";
import { combatantFor, committedPosition, movementOf, readBudget, writeBudget } from "../../adapter/turn/turn.mjs";
import { dragDestination } from "../../adapter/movement/movement.mjs";
import { readUnitFactors } from "../../adapter/movement/units.mjs";
import { actorOfEffect } from "../../adapter/attack/grapple.mjs";
import { AFTER_ZERO_HP_MS } from "../../adapter/health/death.mjs";
import { askAnyway } from "../turn/turn.mjs";
import { route } from "../router.mjs";
import { isExecutor, loc, log, notice, viaActiveGM } from "../shared.mjs";
import { publicName, shownName } from "../table/shown-name.mjs";

export const MOUNT_QUERY = `${MODULE_ID}.mount`;
/** The reasons that cannot be forced: there is nothing to mount, or the place is taken. */
const HARD = ["notMount", "riding", "ridden"];
/** The options of a movement made by the mount itself (no loop between the two tokens). */
const SYNC = { [MODULE_ID]: { mountSync: true, cleared: true, dragged: true } };
/**
 * The options of a write that only keeps the pair in order: no loop through the listeners below, and `isUndo` keeps it out of the
 * layer's undo history (client/documents/scene.mjs:1567). An undo carries none of our options: recorded, the rider's re-raise would be
 * the next thing Ctrl+Z undoes, which raises the rider again — and nothing older could be undone while the pair is mounted.
 */
const QUIET = { [MODULE_ID]: { mountSync: true }, isUndo: true };

const tokenDoc = t => t?.document ?? t ?? null;
const scenesTokens = scene => scene?.tokens?.contents ?? [];

/* -------------------------------------------- */
/*  Monter, descendre                           */
/* -------------------------------------------- */

/** The movement the rider has left this turn (null out of combat) and what mounting or dismounting costs, or the issue. */
function halfSpeedCost(rider) {
  const combatant = combatantFor(rider.actor);
  if ( !combatant ) return { combatant: null, cost: 0, issue: null };
  const movement = movementOf(combatant, readUnitFactors());
  const remaining = movement ? movementAllowance(readBudget(combatant), movement.speed) - movement.spent : 0;
  const { cost, issue } = standUpCost({ speed: movement?.speed ?? 0, remaining });
  return { combatant, cost, issue: issue ? "mountNoMovement" : null };
}

/** The menu entry « Mount » / « Dismount » for `token` (in hand) on `target`, or null (MNU-109: the name this user may read). */
export function mountEntry(token, target) {
  const rider = tokenDoc(token), other = tokenDoc(target);
  if ( !rider?.isOwner || !other ) return null;
  if ( (rider === other) || (mountOf(rider) === other) ) {
    const mount = mountOf(rider);
    return mount ? { icon: "fa-solid fa-person-arrow-down-to-line", label: loc("Monture.Descendre", { name: shownName(mount) }), run: () => dismount(rider) } : null;
  }
  if ( !mountRuleOf(other.actor) ) return null;
  const problem = mountProblemFor(rider, other);
  if ( HARD.includes(problem) ) return null;
  return { icon: "fa-solid fa-horse", label: loc("Monture.Monter", { name: shownName(other) }),
    ...(problem ? { refused: loc(`Monture.Souci.${problem}`, { name: shownName(other) }) } : {}), run: () => mountUp(rider, other) };
}

/** The reasons (keys `Monture.Souci.*`) that refuse `rider` to mount `mount` now (empty: nothing wrong). */
export function mountIssues(riderToken, mountToken) {
  const rider = tokenDoc(riderToken), mount = tokenDoc(mountToken);
  return [mountProblemFor(rider, mount), halfSpeedCost(rider).issue].filter(Boolean);
}

/**
 * Mount `mount` (on the client of whoever owns the rider). Returns true if the rider is in the saddle. `force`: override with no
 * window (the test API, which does not answer windows).
 */
export async function mountUp(riderToken, mountToken, { force=false }={}) {
  const rider = tokenDoc(riderToken), mount = tokenDoc(mountToken);
  const problem = mountProblemFor(rider, mount);
  if ( HARD.includes(problem) ) { notice(rider, loc(`Monture.Souci.${problem}`, { name: shownName(mount) })); return false; }
  const { combatant, cost, issue } = halfSpeedCost(rider);
  const lines = [problem, issue].filter(Boolean).map(k => loc(`Monture.Souci.${k}`, { name: shownName(mount) }));
  if ( lines.length && !force && !(await askAnyway(loc("Monture.Titre", { name: rider.name }), lines,
    { actor: rider.actor, token: rider, targets: [mount.name] })) ) return false;
  if ( combatant && cost ) { const b = readBudget(combatant); await writeBudget(combatant, { ...b, stood: (Number(b.stood) || 0) + cost }); }
  const done = await viaActiveGM(MOUNT_QUERY, handleMountQuery, { action: "mount", rider: rider.uuid, mount: mount.uuid },
    { noGm: "Monture.SansMJ", fallback: false, label: "mount: request" });
  return done === true;
}

/** Dismount (on the client of whoever owns the rider). */
export async function dismount(riderToken, { force=false }={}) {
  const rider = tokenDoc(riderToken);
  const mount = mountOf(rider);
  if ( !mount ) return false;
  const { combatant, cost, issue } = halfSpeedCost(rider);
  if ( issue && !force && !(await askAnyway(loc("Monture.Titre", { name: rider.name }), [loc(`Monture.Souci.${issue}`, { name: shownName(mount) })],
    { actor: rider.actor, token: rider, targets: [mount.name] })) ) return false;
  if ( combatant && cost ) { const b = readBudget(combatant); await writeBudget(combatant, { ...b, stood: (Number(b.stood) || 0) + cost }); }
  const done = await viaActiveGM(MOUNT_QUERY, handleMountQuery, { action: "dismount", rider: rider.uuid },
    { noGm: "Monture.SansMJ", fallback: false, label: "dismount: request" });
  return done === true;
}

/** Active GM: the query of a player (or of the GM itself). The sender must own the rider. */
async function handleMountQuery({ action, rider: riderUuid, mount: mountUuid }={}, { user }={}) {
  const rider = fromUuidSync(riderUuid ?? "", { strict: false });
  if ( !rider || (rider.documentName !== "Token") || !actsFor(user, rider) ) return false;
  if ( action === "dismount" ) return unseat(rider, { reason: "dismount" });
  const mount = fromUuidSync(mountUuid ?? "", { strict: false });
  if ( (action !== "mount") || !mount || (mount.documentName !== "Token") || HARD.includes(mountProblemFor(rider, mount)) ) return false;
  // An order kept from a saddle the token did not leave by itself (it was created again elsewhere): not this mount's business.
  await ownSortBack(rider, { restore: false });
  await mount.setFlag(MODULE_ID, RIDDEN, rider.id);
  await rider.setFlag(MODULE_ID, MOUNTED_ON, mount.id);
  await seat(rider, mount);
  await followRider(mount);
  notice(rider, { key: "Monture.EnSelle", data: { name: publicName(mount) } }, "gain", { all: true, action: "mount", outcome: "success" });
  log(`${rider.name} mounts ${mount.name}`);
  return true;
}

/**
 * Active GM: draws the rider above its mount, and whoever rides that rider above it in turn. The order the rider had before is kept on
 * its token the first time, to be given back when it leaves the saddle.
 */
async function drawAbove(rider, mount) {
  for ( let low = mount, high = rider, depth = 0; low && high && (depth < 8); low = high, high = riderOf(high), depth++ ) {
    const sort = seatSort(low.sort, high.sort);
    if ( sort === null ) continue;
    const kept = Number.isFinite(high.getFlag(MODULE_ID, SEAT_SORT));
    await high.update({ sort, ...(kept ? {} : { [`flags.${MODULE_ID}.${SEAT_SORT}`]: high.sort ?? 0 }) }, QUIET);
  }
}

/**
 * Active GM: a rider that leaves the saddle gets back the draw order it had before it mounted, in one write. `restore: false` only
 * forgets the kept order (a token that rides nothing and still carries one).
 */
async function ownSortBack(rider, { restore=true }={}) {
  const before = rider.getFlag(MODULE_ID, SEAT_SORT);
  if ( before === undefined ) return;
  const sort = (restore && Number.isFinite(before) && (rider.sort !== before)) ? { sort: before } : {};
  await rider.update({ ...sort, [`flags.${MODULE_ID}.${SEAT_SORT}`]: new foundry.data.operators.ForcedDeletion() }, QUIET);
}

/** Active GM: someone changed the draw order of a rider or of a mount by hand — the rider goes back above. */
function onSort(token, changes, options) {
  if ( !("sort" in (changes ?? {})) || options?.[MODULE_ID]?.mountSync ) return;
  const mount = mountOf(token);
  if ( mount ) return drawAbove(token, mount);
  const rider = riderOf(token);
  if ( rider ) return drawAbove(rider, token);
}

/**
 * Active GM, when the world loads: the pairs mounted before riders were drawn above their mounts, on every scene; and a kept order
 * left on a token that rides nothing is forgotten.
 */
async function seatedRiders() {
  for ( const scene of game.scenes ) {
    for ( const rider of scenesTokens(scene) ) {
      const mount = mountOf(rider);
      if ( mount ) await drawAbove(rider, mount);
      else await ownSortBack(rider, { restore: false });
    }
  }
}

/** Assied le cavalier au centre de l'espace de sa monture (MJ actif). */
async function seat(rider, mount) {
  await drawAbove(rider, mount);
  const at = committedPosition(mount);
  const { x, y } = seatOf(rider, mount, at);
  const here = committedPosition(rider);
  if ( (Math.abs(here.x - x) < 0.5) && (Math.abs(here.y - y) < 0.5) && ((here.elevation ?? 0) === (at.elevation ?? 0))
    && ((here.level ?? null) === (at.level ?? null)) ) return;
  await rider.move([{ x, y, elevation: at.elevation ?? 0, ...(at.level ? { level: at.level } : {}), snapped: false, action: "displace" }],
    { constrainOptions: { ignoreTokens: true, ignoreWalls: true }, ...SYNC });
}

/**
 * Undoes the link (active GM) and places the rider on a free cell in contact with the mount. `reason`: "dismount" (dismounting),
 * "thrown" (fall: Prone). Returns true.
 */
async function unseat(rider, { reason="dismount", status=null }={}) {
  const mount = mountOf(rider);
  if ( rider.getFlag(MODULE_ID, MOUNTED_ON) ) await rider.unsetFlag(MODULE_ID, MOUNTED_ON);
  if ( mount?.getFlag(MODULE_ID, RIDDEN) ) await mount.unsetFlag(MODULE_ID, RIDDEN);
  await ownSortBack(rider);
  if ( mount ) {
    const m = committedPosition(mount);
    const spot = dragDestination(rider, mount, { x: m.x - (rider.width * rider.parent.grid.sizeX), y: m.y });
    if ( spot ) await rider.move([{ x: spot.x, y: spot.y, elevation: m.elevation ?? 0, snapped: true, action: "displace" }], SYNC);
  }
  const thrown = reason === "thrown";
  if ( thrown && rider.actor ) {
    // #411: a rider dropped to 0 HP in combat is downed by dnd5e on the same write (Unconscious and its Prone rider, fixed ids): let
    // it land first, or the second Prone is refused ("already exists") and the fall below is never announced.
    if ( (rider.actor.system.attributes?.hp?.value ?? 1) <= 0 ) await new Promise(resolve => setTimeout(resolve, AFTER_ZERO_HP_MS));
    if ( !rider.actor.statuses.has("prone") ) await rider.actor.toggleStatusEffect("prone", { active: true });
  }
  const key = thrown ? "Monture.Chute" : "Monture.PiedATerre";
  notice(rider, { key, data: { name: publicName(mount), status: status ? loc(`Monture.Etat.${status}`) : "" } }, thrown ? "refused" : "gain",
    { all: true, action: thrown ? "thrown" : "dismount", outcome: thrown ? "failure" : "success" });
  log(`${rider.name} ${thrown ? `falls from ${mount?.name ?? "?"} (${status})` : `dismounts ${mount?.name ?? "?"}`}`);
  return true;
}

/* -------------------------------------------- */
/*  Initiative of the controlled mount          */
/* -------------------------------------------- */

/** Active GM: this rider's controlled mount goes right after them in the Initiative (if it is in it). */
async function followRider(mount) {
  const rider = riderOf(mount);
  const combat = game.combat;
  if ( !rider || !combat || !isControlled(mountRuleOf(mount.actor)) ) return;
  const mine = combat.combatants.find(c => c.tokenId === rider.id);
  const its = combat.combatants.find(c => c.tokenId === mount.id);
  if ( !Number.isFinite(mine?.initiative) || !its ) return;
  const others = combat.combatants.filter(c => (c !== mine) && (c !== its)).map(c => c.initiative);
  const value = initiativeAfter(mine.initiative, others);
  if ( its.initiative === value ) return;
  await its.update({ initiative: value }, { [MODULE_ID]: { mountSync: true } });
  log(`${mount.name} acts right after ${rider.name} (initiative ${value})`);
}

/** The mounted mounts of a combat. */
const riddenIn = combat => scenesTokens(combat?.scene ?? canvas?.scene).filter(t => riderOf(t));

function onCombatant(combatant, changes, options) {
  if ( !("initiative" in (changes ?? {})) || options?.[MODULE_ID]?.mountSync ) return;
  const token = combatant.token;
  if ( !token ) return;
  const mount = mountOf(token) ?? (riderOf(token) ? token : null);
  if ( mount ) return followRider(mount);
}

/* -------------------------------------------- */
/*  Joint movement                              */
/* -------------------------------------------- */

async function onMoveToken(token, movement, operation) {
  if ( operation?.[MODULE_ID]?.mountSync ) return;
  const rider = riderOf(token);
  if ( rider ) return seat(rider, token);
  const mount = mountOf(token);
  if ( !mount ) return;
  // The rider moved alone: the mount follows by the same offset, then they sit back down.
  const from = movement?.origin ?? movement?.passed?.waypoints?.[0];
  if ( !from ) return;
  const to = committedPosition(token);
  const m = committedPosition(mount);
  await mount.move([{ x: m.x + (to.x - from.x), y: m.y + (to.y - from.y), elevation: (m.elevation ?? 0) + ((to.elevation ?? 0) - (from.elevation ?? 0)),
    ...(to.level ? { level: to.level } : {}), snapped: false, action: "displace" }], { constrainOptions: { ignoreTokens: true }, ...SYNC });
  await seat(token, mount);
}

/* -------------------------------------------- */
/*  Chute                                        */
/* -------------------------------------------- */

/** Active GM: a condition or HP changed on this actor — does the link of its pairs drop? */
async function checkBond(actor) {
  if ( !actor ) return;
  for ( const token of actor.getActiveTokens?.(false, true) ?? [] ) {
    const rider = mountOf(token) ? token : riderOf(token);
    const mount = rider ? mountOf(rider) : null;
    if ( !rider || !mount ) continue;
    const broken = bondBrokenFor(rider, mount);
    if ( broken ) await unseat(rider, { reason: "thrown", status: broken.status });
  }
}

/** Active GM: a token removed from the scene — its partner is freed (no fall). */
async function onDeleteToken(token) {
  for ( const other of scenesTokens(token.parent) ) {
    if ( other.getFlag(MODULE_ID, MOUNTED_ON) === token.id ) { await other.unsetFlag(MODULE_ID, MOUNTED_ON); await ownSortBack(other); }
    if ( other.getFlag(MODULE_ID, RIDDEN) === token.id ) await other.unsetFlag(MODULE_ID, RIDDEN);
  }
}

/* -------------------------------------------- */
/*  Command to a companion                      */
/* -------------------------------------------- */

/** The companions this activity's command would affect: in range, or all if there are none (forced command). */
export function commandTargets(activity) {
  const rule = commandRuleOf(activity?.item);
  const master = rule ? masterTokenOf(activity.actor) : null;
  if ( !master ) return { rule, master, inRange: [], all: [] };
  const all = companionsOf(tokenDoc(master), rule);
  return { rule, master: tokenDoc(master), inRange: all.filter(c => c.inRange).map(c => c.token), all: all.map(c => c.token) };
}

/** This master's command activities (`commands`) that designate this companion: for the latter's menu. */
export function commandActivitiesFor(masterToken, companionToken) {
  const master = tokenDoc(masterToken), companion = tokenDoc(companionToken);
  if ( !master?.actor || !companion || (master === companion) ) return [];
  const out = [];
  for ( const item of master.actor.items ) {
    const rule = commandRuleOf(item);
    if ( !rule || !companionsOf(master, rule).some(c => c.token === companion) ) continue;
    const activity = item.system?.activities?.contents?.[0] ?? Array.from(item.system?.activities ?? [])[0];
    if ( activity ) out.push(activity);
  }
  return out;
}

/** On the author's client: the command given, passed on to the active GM (who writes on the companion). */
async function onPostUse(activity) {
  const { rule, master, inRange, all } = commandTargets(activity);
  if ( !rule || !master ) return;
  const targets = inRange.length ? inRange : all;
  if ( !targets.length ) { notice(master, loc("Monture.Souci.commandNone")); return; }
  await viaActiveGM(MOUNT_QUERY, handleCommandQuery, { action: "command", master: master.uuid, companions: targets.map(t => t.uuid),
    round: game.combat?.round ?? null }, { noGm: "Monture.SansMJ", fallback: false, label: "command: request" });
}

/** Active GM: marks the companions commanded for this round. The sender must own the master. */
async function handleCommandQuery({ master: masterUuid, companions=[], round=null }={}, { user }={}) {
  const master = fromUuidSync(masterUuid ?? "", { strict: false });
  if ( !master || !actsFor(user, master) ) return false;
  for ( const uuid of companions ) {
    const token = fromUuidSync(uuid, { strict: false });
    if ( !token?.actor || (token.parent !== master.parent) ) continue;
    await token.actor.setFlag(MODULE_ID, COMMANDED, round);
    notice(token, { key: "Monture.Commande", data: { name: publicName(master) } }, "gain", { all: true, action: "command", outcome: "success" });
    log(`${master.name} commands ${token.name} (round ${round})`);
  }
  return true;
}

/** The single query: mount, dismount, command. */
function handleQuery(payload, context) {
  return (payload?.action === "command") ? handleCommandQuery(payload, context) : handleMountQuery(payload, context);
}

export function registerMount() {
  CONFIG.queries[MOUNT_QUERY] = handleQuery;
  const executor = { executor: true };
  route("moveToken", onMoveToken, { ...executor, label: "mount: rider and mount don't move together" });
  route("deleteToken", onDeleteToken, { ...executor, label: "mount: bond not cleared" });
  route("updateToken", onSort, { ...executor, label: "mount: rider not drawn above its mount" });
  route("ready", seatedRiders, { ...executor, label: "mount: riders of an older world not drawn above their mounts" });
  route("updateActor", (actor, changes) => (foundry.utils.hasProperty(changes, "system.attributes.hp") ? checkBond(actor) : null),
    { ...executor, label: "mount: fall at 0 HP not checked" });
  route("createActiveEffect", effect => checkBond(actorOfEffect(effect)), { ...executor, label: "mount: fall on a condition not checked" });
  route("updateCombatant", onCombatant, { ...executor, label: "mount: controlled mount initiative not set" });
  route("combatStart", combat => Promise.all(riddenIn(combat).map(followRider)), { ...executor, label: "mount: controlled mount initiative not set" });
  route("dnd5e.postUseActivity", activity => onPostUse(activity), { label: "command: companion not commanded" });
}

/** For the test API: the state of this token's pair. */
export function mountState(token) {
  const t = tokenDoc(token);
  return { mountedOn: mountOf(t)?.id ?? null, ridden: riderOf(t)?.id ?? null, rule: mountRuleOf(t?.actor) ?? null,
    commanded: t?.actor?.getFlag(MODULE_ID, COMMANDED) ?? null, statuses: Array.from(t?.actor?.statuses ?? []), executor: isExecutor() };
}
