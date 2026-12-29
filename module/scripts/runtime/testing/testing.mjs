/**
 * Test functions exposed to the MCP connector (`call-module-api`, connector ≥ 0.28.0) under
 * `game.modules.get("dnd5e-combat").api.mcp`: what scenarios (tools/scenarios/) cannot do
 * with the generic tools — make a token walk along the ENGINE path (A*, stairs,
 * budget), like a click. Arguments and results in JSON (ids, cells, points), never a document.
 *
 * GM client only (the one running the connector), on the scene it displays: the A* reads the
 * canvas (walls, region polygons).
 */

import { playerWaits } from "../../adapter/table/player-wait.mjs";
import { awaitingList } from "../../adapter/table/awaiting.mjs";
import { timedWait } from "../../adapter/table/dialogs.mjs";
import { hamperedBy } from "../engine/reactions.mjs";
import { scrollReadingFor, scrollReadOf } from "../../adapter/items/scrolls.mjs";
import { forceWait } from "../table/player-waits.mjs";
import { queue, forceLine, rollBlocked, answerLine } from "../table/gm-queue.mjs";
import { pickCandidates, upgradeOf } from "../../adapter/areas/pick-targets.mjs";
import { castOnPicked } from "../areas/pick-targets.mjs";
import { clockState } from "../table/clock.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { COMBAT_ENDED_HOOK, CREATURE_DEFEATED_HOOK } from "../turn/combat-outcome.mjs";
import { perfApi } from "../support/perf.mjs";
import { reports as itemReports } from "../../adapter/content/automation.mjs";
import { rollDamageFor } from "../../adapter/engine/messages.mjs";
import { reportsText } from "../../core/content/automation.mjs";
import { identifierOf, contentOf } from "../../adapter/content/content.mjs";
import { animationState } from "../engine/animations.mjs";
import { carriedLightState } from "../../adapter/vision/lights.mjs";
import { toggleCarriedLight, toggleHood } from "../vision/lights.mjs";
import { listBackups as diagBackups, repairTasks, restore as diagRestore, scanWorld } from "../diagnostic/index.mjs";
import { gmOnly, windows, viewedToken } from "./testing-shared.mjs";
import { exportSettings, previewImport, applyImport, transferModules } from "../support/settings-transfer.mjs";
import { blockerFor, tellGM } from "../summons/summon-permissions.mjs";
import { debugThrow, debugReport, debugClear, debugVerbose, connectionTest } from "./testing-debug.mjs";
import { diagnosticGuardTrial } from "./testing-diagnostic.mjs";
import { barrierBetween } from "../../adapter/areas/barriers.mjs";
import { climbEntries } from "../movement/climb.mjs";
import { atCostCandidates, dismissAtCost, offerAtCost, offerOnMessage, offerOnRow, rowCandidate, nativeCandidate } from "../rolls/success-at-cost.mjs";
import { groupRollView } from "../rolls/group-roll.mjs";
import { climbSystemOn } from "../../core/movement/climb-system.mjs";
import { flight, hoist, grab, jump, climb, climbState, climbHolds, climbToward, climbCeiling, climbDown, reachCheck, dropDown, rawMove, dash, door, lock, familiar, familiarPocket, familiarRecall, follow, followState, mount, move, movement, plan, stairs, stairsAt, takeStairs, teleport, teleportPick, threats, missedOpportunities, transpose, unfollow, view } from "./testing-moves.mjs";
import { visionMatrix, screenHere, setOwners, sightIssues, screenAfterUpdate, control as controlToken } from "./testing-vision.mjs";
import { range, ready, burning, actionEnd, attackReasons, budget, cover, coverPreview, effectOrigins, enchant, endings, factions, heal, hurt, identify, verdict, contentTable, itemData, issues, naturalOne, overrideContent, perceived, portent, rollCheck, rollSave, saveChance, potionOptionsOf, flammable, scatter, sees, skillAid, skillAids, stats, stealth, use, sheetUse, masteries, masteryWindow, etherealWalls, groupRoll, groupRollState, groupRollBreakdown, groupRollForce, groupRollMode, placeItemEffect, concentrate, upkeep, stand, fortified, catalyst, grappleState , rangeCheck, attacksThisTurn } from "./testing-rules.mjs";
import { placeRegionAt, rangedPlacement, chainCheck, tokenLight, damageTypes, owners, planning, storm, stormStrike, summonAt, wall, wallSide, castFromBar, summonCaptured, aimCone } from "./testing-areas.mjs";
import { logQuiet } from "../shared.mjs";
import { BOOTED_AT } from "./test-loader.mjs";

/** Closes a window (a closed dialog counts as "no": the move paused by the core ends). */
async function closeWindow({ id }) {
  gmOnly();
  const app = foundry.applications.instances.get(id);
  if ( !app ) return { closed: false };
  await app.close();
  return { closed: true };
}

/**
 * §391: clicks card no. `index` (greyed ones excluded) of an engine card window (`.dnd5e-combat-form`: the weapon of Elemental
 * Weapon, summoning form, Wild Shape…), like a player — the connector can fill a field and click a button, not a
 * card. Returns what was clicked.
 */
function clickCard({ id, index=0 }) {
  gmOnly();
  const app = foundry.applications.instances.get(id);
  const cards = [...(app?.element?.querySelectorAll(".dnd5e-combat-form:not(.refused)") ?? [])];
  const card = cards[index] ?? null;
  if ( !card ) return { clicked: false, cards: cards.length };
  card.click();
  return { clicked: true, cards: cards.length, uuid: card.dataset.uuid ?? card.dataset.profile ?? null };
}

/** The items partly reported by the GM (SPEC §9.2), for the summary reread by Claude. */
function reports() {
  return { entries: itemReports(), text: reportsText(itemReports()) };
}

/**
 * The click on "Damage" or "Healing" of a use card whose author's roll the engine is waiting for (healing, damage
 * left to the system): what the connector does not do alone (it only rolls the attacks). Same path as the engine
 * (adapter/engine/messages.mjs, `rollDamageFor`): the roll is attached to the card, on the targets of the resolution.
 */
async function rollCard({ messageId }) {
  gmOnly();
  const carrier = game.messages.get(messageId);
  if ( !carrier ) throw new Error(`message ${messageId} not found`);
  const resolution = carrier.getFlag(MODULE_ID, "resolution");
  if ( !resolution ) throw new Error(`message ${messageId}: no engine resolution`);
  const rolls = await rollDamageFor(carrier, resolution, false);
  return { rolled: !!rolls, step: resolution.step ?? null };
}

/**
 * §121: light or extinguish a carried source without going through its activity (the Torch has none), like the inventory menu;
 * returns the result and the source's state. `on` absent: the opposite.
 */
async function toggleLight({ actorId, itemId, on=null, force=false }) {
  gmOnly();
  const item = game.actors.get(actorId)?.items.get(itemId);
  if ( !item ) throw new Error("item not found");
  // §643: a scenario gets the refusal, not the « use anyway » window, unless it asks for it (`force: null`).
  const result = await toggleCarriedLight(item, on, { force });
  return { ...result, state: item.actor?.items.get(itemId) ? carriedLightState(item) : null };
}

/** §346: lowers (`down: true`) or raises the hood of a lit source. */
async function hood({ actorId, itemId, down=null }) {
  gmOnly();
  const item = game.actors.get(actorId)?.items.get(itemId);
  if ( !item ) throw new Error("item not found");
  return toggleHood(item, down);
}

/** §346: removes an effect from an actor's item (an applied enchantment). */
async function removeItemEffect({ actorId, itemId, effectId }) {
  gmOnly();
  const effect = game.actors.get(actorId)?.items.get(itemId)?.effects.get(effectId);
  if ( !effect ) return false;
  await effect.delete();
  return true;
}

/** §121: the state of a carried source (lit, time left, fuel), or null if it is no longer there. */
function lightState({ actorId, itemId }) {
  const item = game.actors.get(actorId)?.items.get(itemId);
  return item ? carriedLightState(item) : null;
}

/** §121: make world time pass (seconds, negative to go back); returns the world time. */
/** §305: a Long Rest for the token, without a window or card (the `dnd5e.restCompleted` hook fires as on a player's rest). */
async function longRest({ tokenId }) {
  gmOnly();
  const actor = canvas.scene?.tokens.get(tokenId)?.actor;
  if ( !actor ) throw new Error("token not found on the viewed scene");
  const result = await actor.longRest({ dialog: false, chat: false, newDay: false });
  return { done: !!result };
}

/** C12-j: a Short Rest for the token, without a window (Hit Dice are not spent). */
async function shortRest({ tokenId }) {
  gmOnly();
  const actor = canvas.scene?.tokens.get(tokenId)?.actor;
  if ( !actor ) throw new Error("token not found on the viewed scene");
  const result = await actor.shortRest({ dialog: false, chat: false });
  return { done: !!result };
}

/** GM: advances world time by `seconds` seconds (`game.time.advance`) → `{ worldTime }`. */
async function advanceTime({ seconds }) {
  gmOnly();
  await game.time.advance(Number(seconds) || 0);
  return { worldTime: game.time.worldTime };
}

/**
 * Gives an item back to an actor under its original identifier (`keepId`), for a scenario that made it lose it ("Coward of
 * Command" dropped in a heap by a neighboring module): the connector always creates a new identifier, and the caster's safety net
 * removes the items it did not know.
 */
async function restoreItem({ actorId, itemData }) {
  gmOnly();
  const actor = game.actors.get(actorId);
  if ( !actor ) throw new Error(`actor ${actorId} not found`);
  if ( actor.items.has(itemData?._id) ) return { restored: false, id: itemData._id };
  const [item] = await actor.createEmbeddedDocuments("Item", [itemData], { keepId: true });
  return { restored: !!item, id: item?.id ?? null };
}

/** §98: the survey of the engine's timings on the GM's client (the `limit` costliest lines), and the long tasks. */
function perf({ limit=20, reset=false }={}) {
  const out = { hooks: perfApi.report().slice(0, limit), longTasks: perfApi.longTasks() };
  if ( reset ) perfApi.reset();
  return out;
}

// BOOTED_AT lives in test-loader.mjs, loaded with the engine: this file is loaded later, on the first test call.

/**
 * The state of the executing client (the connector's GM): engine version and load time, and whether it is the active GM
 * — the one running the engine (`game.users.activeGM`). `tools/reload.mjs` uses it to know that the F5 happened.
 */
function status() {
  return { version: game.modules.get(MODULE_ID)?.version ?? null, bootedAt: BOOTED_AT, ready: game.ready === true, hidden: document.hidden === true, worldTime: game.time?.worldTime ?? null,
    user: game.user.name, activeGM: game.users.activeGM?.id === game.user.id,
    // §389: the GM client's language (activity names without a proper name and Babele depend on it)
    // and the number of connected players.
    lang: game.i18n?.lang ?? null, players: game.users.filter(u => u.active && !u.isGM).length };
}

/**
 * Launches a macro (by its uuid: world or "GM Tools" compendium, §56) without waiting for its end: its windows are read and
 * answered afterwards through the connector's `list-dialogs` / `answer-dialog`. GM only.
 */
/** O8g (§350): a spell scroll made as dnd5e does it from a compendium (`createScrollFromSpell`), given to the token's actor. */
async function makeScroll({ tokenId, spellUuid, quantity=1 }) {
  gmOnly();
  const actor = canvas.scene?.tokens.get(tokenId)?.actor;
  const spell = await fromUuid(spellUuid);
  if ( !actor || !spell ) throw new Error("token or spell not found");
  const scroll = await CONFIG.Item.documentClass.createScrollFromSpell(spell, {}, { dialog: false });
  const data = scroll?.toObject?.() ?? scroll;
  foundry.utils.setProperty(data, "system.quantity", quantity);
  const [created] = await actor.createEmbeddedDocuments("Item", [data]);
  return { itemId: created?.id ?? null, name: created?.name ?? null, activities: Array.from(created?.system.activities ?? []).map(a => a.type) };
}

/** O8g (§350): what the engine judges of a scroll for its bearer (`scrollReadingFor`), activity by activity. */
function scrollReading({ tokenId, itemId }) {
  const actor = canvas.scene?.tokens.get(tokenId)?.actor;
  const item = actor?.items.get(itemId);
  if ( !item ) throw new Error("item not found");
  return Array.from(item.system.activities ?? []).map(a => ({ type: a.type, spell: a.spell?.uuid ?? null, reading: scrollReadingFor(a, actor),
    read: scrollReadOf(a), ready: globalThis.dnd5e?.registry?.spellLists?.ready ?? null, classes: Object.keys(actor.classes ?? {}) }));
}

/** O9g (§362): the item that gives Disadvantage to Opportunity Attacks against this token (Speedy, Boots of Speed), or null. */
/** O9h (§363): the barrier that stops this action from reaching its target (Antilife Shell, Scroll of Protection), or null. */
function barrier({ attackerId, targetId, itemId, activityType=null }) {
  const attacker = canvas.scene?.tokens.get(attackerId);
  const target = canvas.scene?.tokens.get(targetId);
  const activity = attacker?.actor?.items.get(itemId)?.system.activities.find(a => !activityType || (a.type === activityType)) ?? null;
  return barrierBetween(attacker, target, activity)?.item?.name ?? null;
}

/** §364: the GM alerts shown in this client's banner (texts). */
function gmAlerts() {
  return Array.from(document.querySelectorAll(".das-gm-alerts__line:not(.closing) .das-gm-alerts__text")).map(e => e.textContent);
}

/**
 * §542: what would happen if the user `userId` (a player) used this summon activity — the bench has no player client. Rights are read
 * for that user (`User#can` reads the role table for any user); with `tell: true` (default) the GM alert is posted as the player's
 * client would post it, whatever was told before. → `{ blocker, messageId }` (`blocker` null: nothing missing).
 */
async function summonBlocked({ userId, tokenId, itemId, activityId=null, tell=true }={}) {
  gmOnly();
  const user = game.users.get(userId);
  if ( !user ) throw new Error(`user ${userId} not found`);
  const item = canvas.scene?.tokens.get(tokenId)?.actor?.items.get(itemId);
  const activity = item?.system.activities.get(activityId) ?? item?.system.activities.find(a => a.type === "summon");
  if ( activity?.type !== "summon" ) throw new Error(`no summon activity on item ${itemId}`);
  const blocker = blockerFor(activity, user);
  const messageId = (blocker && tell) ? await tellGM(activity, user, blocker, { once: false }) : null;
  return { blocker, messageId };
}

/** §134: Speedy — the name of the item that gives Disadvantage to Opportunity Attacks against token `tokenId`'s actor, or null. */
function hampered({ tokenId }) {
  return hamperedBy(canvas.scene?.tokens.get(tokenId)?.actor ?? null);
}

/** GM: runs the macro `uuid` without waiting for it (an error goes to the console) → `{ started }` (its name). */
async function runMacro({ uuid }={}) {
  gmOnly();
  const macro = await fromUuid(uuid);
  if ( !(macro instanceof Macro) ) throw new Error(`not a macro: ${uuid}`);
  Promise.resolve(macro.execute()).catch(err => console.error(`${MODULE_ID} | macro "${macro.name}"`, err));
  return { started: macro.name };
}

/**
 * The GM client's F5, so that it rereads the engine code after a change: the response goes out before the reload.
 * GM only; `call-module-api` exists only in a world where the connector's "Test tools" setting is enabled.
 */
function reload() {
  gmOnly();
  setTimeout(() => window.location.reload(), 300);
  return { reloading: true, bootedAt: BOOTED_AT };
}

/**
 * The inventory of the world's capabilities (world actors, not unlinked tokens): one line per identifier and item type,
 * with who carries it, what the engine knows of it (`rules`: the content keys), its activities, its effects and the start of its
 * original English text. `types` filters the item types (by default everything except basic equipment and loot).
 */
function inventory({ types=null, textLength=700 }={}) {
  const skip = new Set(["loot", "container", "class", "subclass", "background", "race"]);
  const rows = new Map();
  for ( const actor of game.actors ) {
    if ( !["character", "npc"].includes(actor.type) ) continue;
    for ( const item of actor.items ) {
      if ( types ? !types.includes(item.type) : skip.has(item.type) ) continue;
      const { id, from } = identifierOf(item);
      const key = `${item.type}|${id ?? item.name}`;
      let row = rows.get(key);
      if ( !row ) {
        const text = String(item.flags?.babele?.originalPayload?.description ?? item.system?.description?.value ?? "")
          .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        row = { identifier: id, from, type: item.type, names: [], actors: [], rules: Object.keys(contentOf(item).entry ?? {}),
          activities: Array.from(item.system.activities ?? []).map(a => a.type), effects: item.effects.size,
          level: item.system.level ?? null, source: item._stats?.compendiumSource ?? null, text: text.slice(0, textLength) };
        rows.set(key, row);
      }
      if ( !row.names.includes(item.name) ) row.names.push(item.name);
      row.actors.push(`${actor.name}${actor.hasPlayerOwner ? " (PC)" : ""}`);
    }
  }
  return Array.from(rows.values()).sort((a, b) => (b.actors.length - a.actors.length) || String(a.identifier).localeCompare(String(b.identifier)));
}

/**
 * §220, §224: the engine's buttons in the token toolbar (`present`, `active`) and, for a token, what climbing offers
 * in its menu (labels) — the climbing switch read by the `escalade-interrupteur` scenario.
 */
function controls({ tokenId=null }={}) {
  const tools = ui.controls?.controls?.tokens?.tools ?? {};
  const tool = name => ({ present: name in tools, active: tools[name]?.active === true });
  const token = tokenId ? viewedToken({ tokenId }) : null;
  return { theater: tool("das-theater"), climb: tool("das-climb"), climbSystem: climbSystemOn(),
    climbEntries: token ? climbEntries(token).map(e => e.label) : null };
}

/**
 * §240: the context menu entries of `targetId` for `tokenId` (taken over while reading; #470: without it, no token
 * is selected and the hook gets `token: null`), read through the public API
 * `api.ui.tokenMenu` — `runtime/` does not import `ui/`. `run`: launches the entry with this label without waiting for it
 * (a roll may open a window); the previous control comes back when it has finished.
 */
function menu({ tokenId=null, targetId, run=null }) {
  gmOnly();
  const token = tokenId ? viewedToken({ tokenId }) : null;
  const target = viewedToken({ tokenId: targetId });
  const before = canvas.tokens.controlled.map(t => t.document.id);
  const giveBack = () => {
    canvas.tokens.releaseAll();
    for ( const id of before ) canvas.tokens.get(id)?.control({ releaseOthers: false });
  };
  if ( token ) token.object.control({ releaseOthers: true });
  else canvas.tokens.releaseAll();
  let entries;
  try { entries = game.modules.get(MODULE_ID).api.ui.tokenMenu(target); }
  catch(err) { giveBack(); throw err; }
  const labels = entries.map(e => e.label);
  // §411: the greyed-out entries and their reason.
  const refused = Object.fromEntries(entries.filter(e => e.refused).map(e => [e.label, e.refused]));
  const entry = run ? entries.find(e => e.label === run) : null;
  if ( !entry ) {
    giveBack();
    if ( run ) throw new Error(`no menu entry « ${run} » (${labels.join(" | ")})`);
    return { labels, refused };
  }
  Promise.resolve(entry.run()).catch(err => console.error(`${MODULE_ID} | test menu`, err)).finally(giveBack);
  return { labels, refused, started: true };
}

/**
 * The GM's quick-conditions drawer of a token's context menu, driven as the GM does: the menu of `targetId` (absent: `tokenId`'s
 * own) is opened for `tokenId` through the public `api.ui.showTokenMenu` (kept open from one call to the next), then, in order:
 * `open` (true / false: the drawer's toggle), `picker` (true / false: the star), `click` (a status id: its button of the cover or
 * favourites row), `pick` (a status id: its button in the picker — favourite or not), `unfavourite` (a status id: right-click on
 * its favourite button). Returns what the drawer shows and what is stored; `close`: the menu is closed (Escape) before returning.
 */
async function quickConditions({ tokenId, targetId=null, open=null, picker=null, click=null, pick=null, unfavourite=null, close=false }) {
  gmOnly();
  const token = viewedToken({ tokenId });
  const target = targetId ? viewedToken({ tokenId: targetId }) : token;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  let menu = document.querySelector(".dnd5e-combat-menu");
  if ( !menu ) {
    token.object.control({ releaseOthers: true });
    menu = game.modules.get(MODULE_ID).api.ui.showTokenMenu(target);
  }
  const drawer = menu?.querySelector(".quick-conditions") ?? null;
  const shut = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  if ( !drawer ) {
    const out = { menu: !!menu, drawer: false, entries: menu ? menu.querySelectorAll(":scope > button").length : 0 };
    if ( close && menu ) shut();
    return out;
  }
  const settle = async () => {
    await wait(30);
    for ( const end = Date.now() + 8000; drawer.classList.contains("pending") && (Date.now() < end); ) await wait(50);
    await wait(30);
  };
  const button = (rows, id) => {
    const found = drawer.querySelector(`:is(${rows}) button[data-status="${CSS.escape(id)}"]`);
    if ( !found ) throw new Error(`no drawer button for « ${id} » in ${rows}`);
    return found;
  };
  if ( (open !== null) && (drawer.classList.contains("open") !== open) ) { drawer.querySelector(".drawer-toggle").click(); await settle(); }
  if ( picker !== null ) {
    const edit = drawer.querySelector("button[data-edit]");
    if ( !edit ) throw new Error("the drawer is closed: no star");
    if ( (edit.getAttribute("aria-expanded") === "true") !== picker ) { edit.click(); await settle(); }
  }
  if ( click ) { button(".condition-row.cover, .condition-row.favourites", click).click(); await settle(); }
  if ( pick ) { button(".condition-row.all", pick).click(); await settle(); }
  if ( unfavourite ) {
    button(".condition-row.favourites", unfavourite).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }));
    await settle();
  }
  const rows = kind => Array.from(drawer.querySelectorAll(`.condition-row.${kind} button[data-status]`), b => ({ id: b.dataset.status,
    name: b.getAttribute("aria-label"), pressed: b.getAttribute("aria-pressed") === "true", img: b.querySelector("img")?.getAttribute("src") ?? null }));
  const rect = menu.getBoundingClientRect();
  const toggle = drawer.querySelector(".drawer-toggle");
  const out = {
    menu: true, drawer: true, open: drawer.classList.contains("open"), expanded: toggle.getAttribute("aria-expanded"),
    title: toggle.textContent.trim(), entries: menu.querySelectorAll(":scope > button").length,
    last: menu.lastElementChild === drawer,
    cover: rows("cover"), favourites: rows("favourites"), picker: !!drawer.querySelector(".picker"), all: rows("all"),
    star: drawer.querySelector("button[data-edit]")?.getAttribute("aria-label") ?? null,
    statuses: Array.from(target.actor?.statuses ?? []),
    stored: { open: game.settings.get(MODULE_ID, "quickConditionsOpen"), favourites: game.settings.get(MODULE_ID, "quickConditionFavourites") },
    classes: Array.from(menu.classList),
    rect: { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) },
    inside: (rect.left >= 0) && (rect.top >= 0) && (rect.right <= window.innerWidth) && (rect.bottom <= window.innerHeight)
  };
  if ( close ) { shut(); await wait(30); out.closed = !document.querySelector(".dnd5e-combat-menu"); }
  return out;
}

/**
 * §243, §247: the menu entries of a door (`wallId`) or a cell (`x`, `y`) for `tokenId`, read through the public API
 * (`api.ui.doorMenu`, `api.ui.groundMenu`), with those of the neighbors. `probe`: a trial entry added for the time of the read by
 * the menu hook (`doorMenu` / `groundMenu`), to check that a neighbor is heard there; the received context is returned.
 * #470: without `tokenId`, no token is in hand (the GM's menu of a cell or a door, `token: null`).
 */
function placeMenu({ tokenId=null, wallId=null, x=null, y=null, probe=null }) {
  gmOnly();
  const token = tokenId ? viewedToken({ tokenId }) : null;
  const before = canvas.tokens.controlled.map(t => t.document.id);
  const hook = wallId ? `${MODULE_ID}.doorMenu` : `${MODULE_ID}.groundMenu`;
  const seen = [];
  const listener = probe ? Hooks.on(hook, (entries, context) => {
    seen.push({ token: context.token?.id ?? null, wall: context.wall?.id ?? null, point: context.point ?? null });
    entries.push({ icon: "fa-solid fa-flask", label: probe, run: () => {} });
  }) : null;
  if ( token ) token.object.control({ releaseOthers: true });
  else canvas.tokens.releaseAll();
  try {
    const api = game.modules.get(MODULE_ID).api.ui;
    const entries = wallId ? api.doorMenu(wallId) : api.groundMenu({ x, y });
    return { labels: entries.map(e => e.label), seen };
  } finally {
    if ( listener !== null ) Hooks.off(hook, listener);
    canvas.tokens.releaseAll();
    for ( const id of before ) canvas.tokens.get(id)?.control({ releaseOthers: false });
  }
}

/**
 * A setting of the engine (and of it alone): returns the previous value, so a scenario can restore it; `value` absent: read-only.
 * GM only (§38.4: the `presage` scenario disables Portent for the length of a game).
 */
async function setting({ key, value }) {
  gmOnly();
  if ( !game.settings.settings.has(`${MODULE_ID}.${key}`) ) throw new Error(`unknown setting: ${key}`);
  const before = game.settings.get(MODULE_ID, key);
  if ( value !== undefined ) await game.settings.set(MODULE_ID, key, value);
  return { key, before, now: game.settings.get(MODULE_ID, key) };
}

/**
 * Core#26 (test only): the next `count` dice rolled on the GM client show `face` — a d20 attack roll that must be a natural 1 (or a 20),
 * instead of trying until chance gives it. Through the core's own PRNG hook (`CONFIG.Dice.randomUniform`, client/config.mjs; a face is
 * `ceil((1 - u) * faces)`, client/dice/terms/dice.mjs:412), put back after `count` dice or `ms` milliseconds, whichever comes first.
 * Every die consumes one draw: rig only a roll whose dice are known (one d20 without advantage). Returns `{ face, count }`.
 */
function rigD20({ face=1, count=1, ms=20000, sequence=null }={}) {
  gmOnly();
  const faces = 20;
  const uniform = f => 1 - ((Math.min(faces, Math.max(1, Math.round(Number(f) || 1))) - 0.5) / faces);
  const wanted = Math.min(faces, Math.max(1, Math.round(Number(face) || 1)));
  const u = uniform(wanted);
  // A rig that already ended (its dice used up or its timer passed) is never put back by a later rig: it would hand its leftover forced
  // dice to whoever rolls next. Walk past every spent rig down to the generator underneath.
  const unspent = fn => { while ( fn?.rigSpent ) fn = fn.rigOriginal; return fn; };
  const original = unspent(CONFIG.Dice.randomUniform);
  // `sequence` (Heroes of Faerun F1): the faces of the next dice, in the order they are drawn (two d20s with Advantage that must differ,
  // an attack roll then damage dice that must all be low). A die of another size takes the same position on its own faces: 1 is
  // always its lowest face, 20 its highest.
  const queue = Array.isArray(sequence) ? sequence.map(uniform) : null;
  let left = queue ? queue.length : Math.max(1, Math.round(Number(count) || 1));
  const restore = () => {
    rigged.rigSpent = true;
    if ( CONFIG.Dice.randomUniform === rigged ) CONFIG.Dice.randomUniform = unspent(original);
  };
  const rigged = () => {
    if ( --left <= 0 ) restore();
    return queue ? queue.shift() : u;
  };
  rigged.rigOriginal = original;
  rigged.rigSpent = false;
  CONFIG.Dice.randomUniform = rigged;
  setTimeout(restore, ms);
  return queue ? { sequence: sequence.length } : { face: wanted, count: left };
}

/** The engine's world settings that are not at their default value (read-only): what the table chose. */
function settingsChanged() {
  gmOnly();
  const out = {};
  for ( const [id, config] of game.settings.settings ) {
    if ( (config.namespace !== MODULE_ID) || (config.scope !== "world") || !config.config && (config.type === Object) ) continue;
    let value;
    try { value = game.settings.get(MODULE_ID, config.key); } catch { continue; }
    const def = (typeof config.default === "function") ? undefined : config.default;
    if ( (def !== undefined) && (JSON.stringify(value) !== JSON.stringify(def)) ) out[config.key] = { value, default: def };
  }
  return out;
}

/**
 * Displays a scene for the GM (`Scene#view`): activating an already active scene does not change what the GM is looking at
 * (seen on 2026-10-22: a sweep played against the Test Arena, displayed, while the Spell Arena was active).
 * Returns the displayed scene.
 */
async function viewScene({ sceneId }) {
  gmOnly();
  const scene = game.scenes.get(sceneId);
  if ( !scene ) throw new Error(`scene ${sceneId} not found`);
  if ( canvas.scene?.id !== sceneId ) await scene.view();
  return { viewed: canvas.scene?.id ?? null };
}

/**
 * A WORLD setting of another module, read and changed for the length of a scenario pass (survey of gaps, 2026-10-22): a clock
 * that advances world time outside combat ("Simple Timekeeping" from `dnd-6`: 600 s per interval, `paused` setting) makes any
 * one-minute duration expire within seconds — Concentration included, which dnd5e then removes outside combat
 * (`_onUpdate`, expired effect). Returns `{ absent: true }` if the setting does not exist (module absent or inactive).
 */
/** §251: the state of the engine's real-time clock (null: it is running) and the world time. */
const clock = () => ({ halt: clockState(), worldTime: game.time.worldTime });

/**
 * GM: reads a world setting of another namespace (`namespace.key`) and, with `value`, writes it → `{ key, before, now }`, or
 * `{ absent: true }`.
 */
async function foreignSetting({ namespace, key, value }) {
  gmOnly();
  const config = game.settings.settings.get(`${namespace}.${key}`);
  if ( !config ) return { absent: true };
  if ( config.scope !== "world" ) throw new Error(`${namespace}.${key}: not a world setting`);
  const before = game.settings.get(namespace, key);
  if ( value !== undefined ) await game.settings.set(namespace, key, value);
  return { key, before, now: game.settings.get(namespace, key) };
}

/**
 * The running Sequencer effects and sounds (third-party module: Boss Loot / BLFX animations), and the ending of those designated —
 * so that the scenario runner finishes what a scenario spawned (seen on 2026-09-29: the looping sound of Acid Splash
 * stayed after the `presage` scenario). `Sequencer.EffectManager.effects` / `.endEffects({ effects: [ids] })`,
 * `Sequencer.SoundManager.sounds` / `.endSounds({ sounds: [ids] })` (sequencer.js 4.2.3: 10723, 10842, 11538, 11626, 30899-30900);
 * the other clients are notified by Sequencer. Without Sequencer: nothing.
 */
async function sequencer({ end=null }={}) {
  const S = globalThis.Sequencer;
  if ( !S?.EffectManager || !S?.SoundManager ) return { available: false, effects: [], sounds: [] };
  if ( end?.effects?.length ) await S.EffectManager.endEffects({ effects: end.effects }).catch(logQuiet);
  if ( end?.sounds?.length ) await S.SoundManager.endSounds({ sounds: end.sounds });
  return {
    available: true,
    effects: (S.EffectManager.effects ?? []).map(e => ({ id: e.id, name: e.data?.name ?? null, file: String(e.data?.file ?? "") })),
    sounds: (S.SoundManager.sounds ?? []).map(s => ({ id: s.data?._id ?? s.id, name: s.data?.name ?? null }))
  };
}

/**
 * §58: the latest log cards as the GM sees them — type, collapsed or not (`display` computed), summary of the rolls
 * of the single card and verdict. Read-only.
 */
function chatCards({ count=6 }={}) {
  return game.messages.contents.slice(-count).map(m => {
    const li = document.querySelector(`#chat .chat-message[data-message-id="${m.id}"]`);
    return { id: m.id, type: m.type, origin: m._source.system?.origin ?? null, inLog: !!li,
      hidden: li ? (getComputedStyle(li).display === "none") : null,
      rolls: li ? [...li.querySelectorAll(".dnd5e-combat-rolls p")].map(p => p.textContent) : [],
      details: li?.querySelector(".dnd5e-combat-details")?.textContent ?? null,
      verdict: li ? [...li.querySelectorAll(".dnd5e-combat-result:not(.dnd5e-combat-rolls) p")].map(p => p.textContent) : [] };
  });
}

/* -------------------------------------------- */

const plainTask = t => ({ id: t.id, check: t.check, root: t.root ?? null, fixable: typeof t.apply === "function", preselect: !!t.preselect,
  where: String(t.where ?? "").replace(/<[^>]+>/g, ""), text: String(t.text ?? "").replace(/<[^>]+>/g, "") });

/** Analysis (nothing is written): the tasks, without their functions. */
async function diagnosticScan({ checks=null }={}) {
  const scan = await scanWorld(checks);
  return Object.fromEntries(Object.entries(scan).map(([id, tasks]) => [id, tasks.map(plainTask)]));
}

/**
 * Repairs the repairable tasks of these checks whose root is one of these uuids (all if `roots` is absent), with these check
 * options (`{ [checkId]: { [optionId]: valeur } }`). `preselected`: only the tasks the window ticks by default.
 */
async function diagnosticRepair({ checks=null, roots=null, options={}, preselected=false, guard=true }={}) {
  const scan = await scanWorld(checks);
  const tasks = Object.values(scan).flat().filter(t => t.apply && (!roots || roots.includes(t.root?.uuid)) && (!preselected || t.preselect));
  const start = performance.now();
  const { backup, results } = await repairTasks(tasks, options, { guard });
  // §729: `guard` is set on a task the before/after guard put back; `ms` measures the repairs (guard on or off).
  return { backup, ms: Math.round(performance.now() - start), results: results.map(r => ({ ...plainTask(r.task), ok: r.ok,
    line: String(r.line).replace(/<[^>]+>/g, ""), guard: r.guard ?? null })) };
}

/** The world diagnostic's backups, most recent first: `[{ id, uuid, name, date, roots, checks }]`. */
const diagnosticBackups = () => diagBackups();

/** After a scenario: removes these backup entries, and the compendium if it is empty and the scenario created it (`dropPack`). */
async function diagnosticForget({ uuids=[], dropPack=false, actors=[] }={}) {
  for ( const uuid of uuids ) await (await fromUuid(uuid).catch(logQuiet))?.delete();
  // The actors the scenario created (marked `flags.dnd5e-combat.scenario`), never any other.
  for ( const id of actors ) { const a = game.actors.get(id); if ( a?.getFlag(MODULE_ID, "scenario") ) await a.delete(); }
  const pack = game.packs.get("world.das-backups");
  const left = pack ? (await pack.getIndex()).size : 0;
  if ( pack && dropPack && !left ) await pack.deleteCompendium();
  return { left, dropped: !!(pack && dropPack && !left) };
}
/** GM: restores the diagnostic backup `uuid`, after saving the current state of the same documents → `{ lines, before }`. */
const diagnosticRestore = ({ uuid }) => diagRestore(uuid);


/** §293: the activity of an item of a token in the viewed scene. */
function activityOn({ tokenId, itemId, activityId }) {
  const item = canvas.scene?.tokens.get(tokenId)?.actor?.items.get(itemId);
  return item?.system?.activities?.get(activityId) ?? null;
}

/** §293: the "creatures of your choice within a radius" list the window would have (without what the user sees). */
function pickTargets(args) {
  const activity = activityOn(args);
  if ( !activity ) return { error: "activity not found" };
  const { radius, units, creatures, max, centers=[] } = pickCandidates(activity);
  return { radius, units, max: max ?? null, upgrade: upgradeOf(activity)?.item?.name ?? null, centers: centers.map(t => t.name),
    creatures: creatures.map(c => ({ id: c.token.id, name: c.token.name, enemy: c.enemy, checked: !!c.checked, distance: c.distance })) };
}

/** §293: what the window's "Use" does — checked `targetIds`, `upgrade`: the checkbox of the activity that replaces it. */
async function castPicked({ targetIds=[], upgrade=false, ...args }) {
  const activity = activityOn(args);
  if ( !activity ) return { error: "activity not found" };
  const tokens = targetIds.map(id => canvas.scene.tokens.get(id)).filter(Boolean);
  const results = await castOnPicked(activity, [{ [MODULE_ID]: { confirmed: true } }, { configure: false }, {}], { tokens, upgrade: upgrade ? upgradeOf(activity) : null });
  return { used: !!results, usageMessageId: results?.message?.id ?? null };
}

/** Ce que `api.mcp` expose. */
/**
 * §421: the GM Queue — `{ mine, players, blocked, count, window, faded }` (`window`: is the panel open? `faded` (§568): open,
 * empty, hence faded).
 */
function gmQueueState() {
  return { ...queue(), ...panelState() };
}
/** §568: is the GM queue panel open, and is it faded (open and empty)? */
function panelState() {
  const el = foundry.applications.instances.get("das-player-waits")?.element;
  return { window: !!el, faded: !!el?.classList.contains("das-queue-empty") };
}
/** §421: the GM forces the row `id` of "I'm waiting for a player". */
const gmQueueForce = ({ id }) => forceLine(id);
/** §421: the GM rolls, in place of an absent author, the roll of the row `id` of "Blocked". */
const gmQueueRoll = ({ id }) => rollBlocked(id);
/** §422: the GM answers from their queue — the `action` button of the window of the row `id` of "Up to me to decide". */
const gmQueueAnswer = ({ id, action }) => answerLine(id, action);

/** §290: the GM's waits (combat windows without delay) — `{ waits: [...], window: bool, faded: bool }` (§568). */
function waits() {
  return { waits: playerWaits(), ...panelState() };
}

/**
 * §381 (issue #35): who the table is waiting for, for scenarios — `list` (this client's known waits), `open` (opens here a
 * button window marked for token `tokenId`, of kind `kind`, delay `seconds` or the setting's; returns right away, the window stays
 * open until `answer-dialog` or the delay), `result` (what the last opened window returned, `undefined` while it is open).
 */
let awaitingProbe = { done: true, value: undefined };
/**
 * §381: `action` "list" (this client's known waits), "open" (a probe window marked for `tokenId`) or "result" (its
 * answer).
 */
function awaiting({ action="list", tokenId=null, kind="reaction", seconds=null }={}) {
  if ( action === "list" ) return awaitingList();
  if ( action === "result" ) return { done: awaitingProbe.done, value: awaitingProbe.value ?? null };
  if ( action === "open" ) {
    const actor = canvas.tokens.get(tokenId)?.actor ?? null;
    if ( !actor ) throw new Error(`no token ${tokenId}`);
    const probe = awaitingProbe = { done: false, value: undefined };
    timedWait({ window: { title: "DAS awaiting probe" }, content: "<p>probe</p>",
      buttons: [{ action: "yes", label: "Yes", default: true }, { action: "no", label: "No" }] },
    { fallback: "timeout", awaiting: { actor, kind }, ...(Number(seconds) > 0 ? { seconds: Number(seconds) } : {}) })
      .then(value => { probe.value = value; }, () => { probe.value = "error"; }).finally(() => { probe.done = true; });
    return { opened: true };
  }
  throw new Error(`unknown action: ${action}`);
}

/** §290: force a wait (`{ id }`, or the oldest). */
async function forcePlayerWait({ id=null }={}) {
  const target = id ?? playerWaits()[0]?.id;
  return { forced: target ? await forceWait(target) : false };
}

/**
 * Issue #32: successes at a cost, for scenarios — `list` (the pauses open on the active GM), `offer` (a pause taken; `cost`
 * given: without the GM's window), `dismiss`, `row` (a row of a requested roll, `card` + `tokenId`),
 * `message` (a native roll with a DC).
 */
async function atCost({ action="list", id=null, cost, card=null, tokenId=null, message=null }={}) {
  if ( action === "list" ) return atCostCandidates();
  if ( action === "offer" ) return { accepted: await offerAtCost(id, { cost }) };
  if ( action === "dismiss" ) { dismissAtCost(id); return { ok: true }; }
  if ( action === "row" ) {
    const view = groupRollView(card);
    const actor = canvas.tokens.get(tokenId)?.actor;
    const entry = view?.entries.find(e => e.uuid === actor?.uuid);
    const row = rowCandidate(entry ? { ...entry, actor } : null, view?.request);
    if ( !row ) return { candidate: false, total: entry?.total ?? null, dc: view?.request?.dc ?? null };
    return { candidate: true, accepted: await offerOnRow(card, { ...row, what: "test" }, { cost }) };
  }
  if ( action === "message" ) {
    const m = game.messages.get(message);
    if ( !nativeCandidate(m) ) return { candidate: false };
    return { candidate: true, accepted: await offerOnMessage(message, { what: "test", cost }) };
  }
  throw new Error(`unknown action: ${action}`);
}

/**
 * Discord (Fanarie, 2026-11-18): the "Bright Light" checkbox put back in the displayed scene's configuration
 * (ui/scene-bright.mjs). Opens the window, reads the checkbox; `check`: ticks or unticks it and saves the form.
 * Returns the checkbox and the saved value.
 */
async function sceneBright({ check=null }={}) {
  gmOnly();
  const scene = canvas.scene;
  const app = scene.sheet;
  await app.render({ force: true });
  await new Promise(resolve => setTimeout(resolve, 300));
  const input = app.element?.querySelector('[name="environment.globalLight.bright"]');
  const shown = { present: !!input, checked: input?.checked ?? null };
  if ( input && (check !== null) ) {
    input.checked = !!check;
    await app.submit();
  }
  await app.close();
  return { ...shown, saved: scene._source.environment.globalLight.bright };
}

/**
 * §630: the export / import of the DAS settings, by the window's own path (runtime/support/settings-transfer.mjs) without its file dialog and
 * confirmation window. `action`: « keys » (the keys that travel, per module and scope), « export » (`{ file, name }`), « import »
 * (`json`: the file, as text or object — reads it, plans, and with `apply` (default true) writes the plan: `{ error }` or `{ plan,
 * applied, failed, reload }`).
 */
async function settingsTransfer({ action="keys", includeClient=false, json=null, apply=true }={}) {
  gmOnly();
  if ( action === "keys" ) {
    return Object.fromEntries(Object.entries(transferModules()).map(([ns, m]) => [ns, { version: m.version,
      world: Object.keys(m.settings).filter(k => m.settings[k].scope === "world"),
      client: Object.keys(m.settings).filter(k => m.settings[k].scope !== "world") }]));
  }
  if ( action === "export" ) return exportSettings({ includeClient });
  if ( action === "import" ) {
    const preview = previewImport(json, { includeClient });
    if ( preview.error ) return { error: preview.error };
    const result = apply ? await applyImport(preview.plan) : { applied: 0, failed: [], reload: false };
    return { plan: preview.plan, ...result };
  }
  throw new Error(`unknown action: ${action}`);
}

const outcomeWatch = { ids: null, heard: [] };
/**
 * §555: records the `combatEnded` / `creatureDefeated` hooks on this client. `action`: "watch" (starts, clears), "read" (what was
 * heard), "stop" (stops, returns what was heard), "tracker" (ticks "defeated" for `tokenId` in `combatId`), "unstarted" (a combat
 * with `tokenId`, deleted before it began).
 */
async function combatOutcome({ action="read", combatId=null, tokenId=null }={}) {
  if ( action === "tracker" ) {
    gmOnly();
    const combatant = game.combats.get(combatId)?.combatants.find(c => c.tokenId === tokenId);
    if ( !combatant ) throw new Error(`no combatant for token ${tokenId} in combat ${combatId}`);
    await combatant.update({ defeated: true });
    return { defeated: combatant.defeated };
  }
  if ( action === "unstarted" ) {
    gmOnly();
    const [combat] = await Combat.implementation.createDocuments([{ scene: canvas.scene.id }]);
    await combat.createEmbeddedDocuments("Combatant", [{ tokenId, sceneId: canvas.scene.id }]);
    await combat.delete();
    return { id: combat.id };
  }
  if ( action === "watch" ) {
    if ( !outcomeWatch.ids ) outcomeWatch.ids = [
      [COMBAT_ENDED_HOOK, Hooks.on(COMBAT_ENDED_HOOK, ({ combat, round, combatants, defeated }) => outcomeWatch.heard.push({ hook: "combatEnded",
        combat: combat?.id ?? null, round, combatants: combatants.map(c => ({ token: c.token?.id ?? null, defeated: c.defeated })),
        defeated: defeated.map(t => t.id) }))],
      [CREATURE_DEFEATED_HOOK, Hooks.on(CREATURE_DEFEATED_HOOK, ({ token, combat, cause }) => outcomeWatch.heard.push({ hook: "creatureDefeated",
        token: token?.id ?? null, combat: combat?.id ?? null, cause }))]
    ];
    outcomeWatch.heard = [];
    return { watching: true };
  }
  const heard = [...outcomeWatch.heard];
  if ( action === "stop" ) {
    for ( const [name, id] of outcomeWatch.ids ?? [] ) Hooks.off(name, id);
    outcomeWatch.ids = null;
    outcomeWatch.heard = [];
  }
  return { heard };
}

/**
 * §628 — The GM's effect applier, driven as the GM does through its window (opened by the public `api.ui.effectApplier`, kept open
 * from one call to the next). `open`: a new window on `tokenIds`; then, in order: `refresh`, `search` (the text typed), `kind` (a
 * chip: a kind of `ROW_KINDS`, null for « All »), `passive` and `creatures` (the checkboxes: passive effects, bestiaries), `pick` (a row: its key, its name, or `{ name, from }`
 * where `from` is part of its source line), `preset` (a duration button), `custom` (`{ value, units, expiry }` typed for the preset
 * `custom`), `force` (the immune checkbox), `doubleClick` (a row, as `pick`: applies it with its own duration), `apply`, `undo`,
 * `star` (a row, as `pick`, or the key of a favourite whose source is gone: its star is clicked).
 * Returns what the window shows; `close`: it is closed before returning.
 */
async function effectApplier({ tokenIds=null, open=false, refresh=false, search=null, kind, passive=null, creatures=null, pick=null, preset=null, custom=null,
  force=null, doubleClick=null, apply=false, undo=false, star=null, close=false }={}) {
  gmOnly();
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (test, what) => {
    for ( const end = Date.now() + 20000; Date.now() < end; ) { if ( test() ) return; await wait(40); }
    throw new Error(`effect applier: ${what} did not happen`);
  };
  let app = foundry.applications.instances.get("das-effect-applier") ?? null;
  if ( open || !app ) app = game.modules.get(MODULE_ID).api.ui.effectApplier((tokenIds ?? []).map(id => viewedToken({ tokenId: id })));
  if ( !app ) return { window: false };
  await until(() => app.rendered && (app.state.rows !== null), "the index");
  const root = app.element.querySelector(".das-effect-applier__body");
  const idle = async () => { await wait(30); await until(() => !app.state.busy && (app.state.rows !== null), "the end of the gesture"); await wait(30); };
  const rowOf = wanted => {
    const rows = Array.from(root.querySelectorAll(".das-effect-applier__row"));
    const name = el => el.querySelector(".name").firstChild?.textContent ?? "";
    const from = el => el.querySelector(".name small")?.textContent ?? "";
    const found = (typeof wanted === "string")
      ? (rows.find(el => el.dataset.key === wanted) ?? rows.find(el => name(el) === wanted))
      : rows.find(el => (name(el) === wanted.name) && from(el).includes(wanted.from ?? ""));
    if ( !found ) throw new Error(`effect applier: no row for ${JSON.stringify(wanted)} among ${rows.length}`);
    return found;
  };
  const type = (input, value) => { input.value = String(value); input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); };
  if ( refresh ) { root.querySelector("[data-do=refresh]").click(); await idle(); }
  if ( search !== null ) type(root.querySelector("input[name=query]"), search);
  if ( kind !== undefined ) root.querySelector(`[data-kind="${kind ?? ""}"]`).click();
  if ( passive !== null ) { const box = root.querySelector("input[name=passive]"); if ( box.checked !== passive ) box.click(); }
  if ( creatures !== null ) { const box = root.querySelector("input[name=creatures]"); if ( box.checked !== creatures ) { box.click(); await idle(); } }
  if ( pick ) { rowOf(pick).click(); await until(() => app.state.read, "the reading of the picked effect"); }
  if ( preset ) root.querySelector(`[data-preset="${preset}"]`).click();
  if ( custom ) {
    if ( "units" in custom ) type(root.querySelector("select[name=customUnits]"), custom.units);
    if ( "expiry" in custom ) type(root.querySelector("select[name=customExpiry]"), custom.expiry);
    if ( "value" in custom ) type(root.querySelector("input[name=customValue]"), custom.value);
  }
  if ( force !== null ) { const box = root.querySelector("input[name=force]"); if ( box && (box.checked !== force) ) box.click(); }
  let applyRefused = false;
  if ( doubleClick ) {
    const before = app.state.last;
    rowOf(doubleClick).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    await until(() => (app.state.last !== before) && !app.state.busy, "the application by double-click");
  }
  if ( apply ) {
    const button = root.querySelector("[data-do=apply]");
    if ( !button || button.disabled ) applyRefused = true;
    else { button.click(); await idle(); }
  }
  if ( undo ) { root.querySelector("[data-do=undo]").click(); await idle(); }
  if ( star ) {
    const button = ((typeof star === "string") ? root.querySelector(`[data-star="${CSS.escape(star)}"]`) : null) ?? rowOf(star).querySelector("[data-star]");
    const before = button.getAttribute("aria-pressed");
    button.click();
    await until(() => root.querySelector(`[data-star="${CSS.escape(button.dataset.star)}"]`)?.getAttribute("aria-pressed") !== before, "the star");
  }
  const list = root.querySelector(".das-effect-applier__list");
  const button = root.querySelector("[data-do=apply]");
  const state = app.state;
  // The section a row sits in: the last section title before it (none while the GM searches).
  const sectionOf = el => { for ( let p = el.previousElementSibling; p; p = p.previousElementSibling ) if ( p.dataset.section ) return p.dataset.section; return null; };
  const out = {
    window: true, title: app.title, classes: Array.from(app.element.classList), targets: root.querySelector(".das-effect-applier__targets").textContent.trim(),
    indexed: state.rows, info: state.info, total: Number(list.dataset.total ?? 0),
    rows: Array.from(list.querySelectorAll(".das-effect-applier__row"), el => ({ key: el.dataset.key ?? el.querySelector("[data-star]")?.dataset.star ?? null, name: el.querySelector(".name").firstChild?.textContent ?? "",
      from: el.querySelector(".name small")?.textContent ?? "", duration: el.querySelector(".duration").textContent, on: el.classList.contains("on"),
      star: el.querySelector("[data-star]")?.getAttribute("aria-pressed") === "true", starLabel: el.querySelector("[data-star]")?.getAttribute("aria-label") ?? null,
      missing: el.classList.contains("missing"), section: sectionOf(el) })).slice(0, 40),
    sections: Array.from(list.querySelectorAll(".das-effect-applier__section"), el => ({ id: el.dataset.section, title: el.textContent.trim() })),
    stored: { favourites: game.settings.get(MODULE_ID, "effectApplierFavourites"), recents: game.settings.get(MODULE_ID, "effectApplierRecent"),
      statuses: game.settings.get(MODULE_ID, "quickConditionFavourites") },
    kind: state.kind, passive: state.passive, creatures: state.creatures, chips: Array.from(root.querySelectorAll("[data-kind]")).filter(el => !el.hidden).map(el => el.dataset.kind),
    selected: state.selected, preset: state.preset, custom: state.custom, force: state.force,
    warnings: Array.from(root.querySelectorAll(".das-effect-applier__warning"), el => el.textContent.trim()),
    forceBox: !!root.querySelector("input[name=force]"),
    presets: Array.from(root.querySelectorAll("[data-preset]"), el => ({ id: el.dataset.preset, label: el.textContent.trim(), on: el.classList.contains("on") })),
    apply: button ? { label: button.textContent.trim(), disabled: button.disabled } : null, applyRefused,
    last: state.last ? { name: state.last.row.name, applied: state.last.applied, skipped: state.last.skipped } : null,
    lastLine: root.querySelector(".das-effect-applier__last")?.textContent.replace(/\s+/g, " ").trim() ?? null
  };
  if ( close ) await app.close();
  return out;
}

export const testApi = Object.freeze({ effectApplier, combatOutcome, rigD20, summonBlocked, gmQueue: gmQueueState, gmQueueForce, gmQueueRoll, gmQueueAnswer, atCost, barrier, gmAlerts, controls, menu, quickConditions, wall, wallSide, cover, coverPreview, issues, planning, stormStrike, storm, placeRegionAt, effectOrigins, enchant, overrideContent, heal, hurt, rollSave, rollCheck, range, rangeCheck, naturalOne, perf, threats, missedOpportunities, attackReasons, perceived, inventory, budget, potionOptions: potionOptionsOf, identify, verdict, contentTable, itemData, stairs, plan, movement, move, windows, closeWindow, view, reports, rollCard, status, reload, clickCard, summonAt, castFromBar, summonCaptured, owners, makeScroll, scrollReading, hampered, stats, teleport, teleportPick, restoreItem, runMacro, saveChance, portent, transpose, dash, chatCards, setting, foreignSetting, viewScene, sequencer, stairsAt, takeStairs, follow, unfollow, followState, mount, endings, actionEnd, use, sheetUse, familiar, familiarPocket, familiarRecall, skillAids, skillAid, animations: animationState, toggleLight, hood, removeItemEffect, lightState, advanceTime, longRest, shortRest, clock, door, lock, diagnosticScan, diagnosticRepair, diagnosticBackups, diagnosticRestore, diagnosticForget, diagnosticGuardTrial, factions, sees, stealth, scatter, flammable, climb, climbState, climbHolds, climbToward, climbCeiling, climbDown, reachCheck, dropDown, rawMove, jump, hoist, grab, ready, burning, masteries, masteryWindow, etherealWalls, flight, groupRoll, groupRollState, groupRollBreakdown, groupRollForce, groupRollMode, placeMenu, settingsChanged, placeItemEffect, concentrate, upkeep, stand, rangedPlacement, aimCone, chainCheck, tokenLight, damageTypes, fortified, catalyst, grappleState, attacksThisTurn, waits, awaiting, forcePlayerWait, pickTargets, castPicked , debugThrow, debugReport, debugClear, debugVerbose, connectionTest, visionMatrix, screenHere, setOwners, sightIssues, screenAfterUpdate, controlToken, sceneBright, settingsTransfer });
