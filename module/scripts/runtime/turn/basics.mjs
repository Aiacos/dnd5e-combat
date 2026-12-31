/**
 * Base actions (SPEC §15.2): the active GM gives the base action items an actor lacks; nothing is ever removed.
 * - Every character (played by a player or by the GM): at world load, when created, when a combat starts, when it joins one.
 * - A familiar (§107: Find Familiar, Wild Companion, Pact of the Chain): the ones that do not attack, on its token's actor.
 * - Issue #420: an NPC, in the "combat" mode of the world setting `npcBasicActions`, when a combat starts with it and when it
 *   joins a running combat: on its token's actor when unlinked (the directory actor is never changed), on its actor when linked.
 * - Issue #420 (N2): in the "request" and "combat" modes, the GM's menu of an NPC token that lacks some offers them
 *   (`giveBasics`, `api.basics.give`).
 * - Issue #420 (N3): at the end of a combat, an unlinked NPC token loses the ones it got in that combat (flag `basicGiven`:
 *   "combat"), unless it is still in another combat; so does a token taken out of a running combat; those given on request
 *   ("request") stay.
 * Never an object (TRN-161): a trap, a piloted weapon, a group takes no Dash, Dodge or Search, in combat or on request.
 * Who gets what: core/turn/npc-basics.mjs. World setting `provideBasicActions` off: nobody.
 *
 * Also the off-hand attack's damage: dnd5e already drops the positive modifier in `offhand` mode
 * (data/activity/attack-data.mjs:426); the Two-Weapon Fighting style gives it back.
 */

import { MODULE_ID } from "../../constants.mjs";
import { basicActionData, missingBasicActions } from "../../adapter/turn/basics.mjs";
import { rangedFeatsOf } from "../../adapter/effects/conditions.mjs";
import { isFamiliarActor, isFamiliarToken } from "../../adapter/summons/familiar.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log, loc } from "../shared.mjs";
import { identifierOf } from "../../adapter/content/content.mjs";
import { NPC_CHOICES } from "../../core/engine/npc-choices.mjs";
import { BASIC_GIVEN_FLAG, NPC_BASICS_MODES, basicsGivenMark, basicsGrantFor } from "../../core/turn/npc-basics.mjs";
import { MENU_GROUPS } from "../../core/table/menu-groups.mjs";

const SETTING = "provideBasicActions";
const NPC_SETTING = "npcBasicActions";

/** @param {Actor[]} actors  @param {string} moment  One of BASICS_MOMENTS (core/turn/npc-basics.mjs). */
async function provide(actors, moment) {
  const enabled = game.settings.get(MODULE_ID, SETTING);
  if ( !enabled ) return;
  const npcMode = game.settings.get(MODULE_ID, NPC_SETTING);
  const seen = new Set();
  for ( const actor of actors ) {
    if ( !actor || seen.has(actor.uuid) || isObjectToken(actor.token ?? { actor }) ) continue;
    // Only a token's own actor (unlinked) or a linked actor: the base actor of an unlinked token is never changed.
    const onToken = actor.isToken || (actor.prototypeToken?.actorLink === true);
    const familiar = (actor.type !== "character") && onToken && isFamiliarActor(actor);
    const grant = basicsGrantFor({ enabled, npcMode, type: actor.type, familiar, onToken, moment });
    if ( !grant ) continue;
    seen.add(actor.uuid);
    const mark = basicsGivenMark({ type: actor.type, familiar, isToken: actor.isToken, moment });
    // Read what is missing then create it, one pass at a time per actor: two overlapping passes (two combatants of one actor,
    // the combat start while a combatant is added) both read "missing" and created the items twice.
    await enqueue(`basics:${actor.uuid}`, async () => {
      // Given on request: those a combat gave stay too (TRN-N07).
      if ( mark === "request" ) await remark(actor, "combat", "request");
      const missing = missingBasicActions(actor, { familiar: grant === "familiar" });
      if ( !missing.length ) return;
      const data = missing.map(basicActionData);
      if ( mark ) for ( const d of data ) d.flags[MODULE_ID][BASIC_GIVEN_FLAG] = mark;
      await actor.createEmbeddedDocuments("Item", data);
      log(`basic actions added to ${actor.name}: ${missing.join(", ")}`);
    });
  }
}

/** The actor's base action items the engine gave with this mark. */
const givenWith = (actor, mark) => actor.items.filter(i => i.getFlag(MODULE_ID, BASIC_GIVEN_FLAG) === mark);

/** Turns the mark `from` of an actor's given items into `to`. */
async function remark(actor, from, to) {
  const items = givenWith(actor, from);
  if ( items.length ) await actor.updateEmbeddedDocuments("Item", items.map(i => ({ _id: i.id, [`flags.${MODULE_ID}.${BASIC_GIVEN_FLAG}`]: to })));
}

/**
 * #420 (TRN-N07): the token of a combatant leaves the combat `combat` (the combat ended, or it was taken out of it) — when unlinked and
 * in no other combat, it loses the base actions a combat gave it. Never an item without the "combat" mark (given on request, by hand,
 * a character's, a familiar's, a linked NPC's). A token deleted from the scene has no token here: its items went with it.
 */
async function takeBackFrom(token, combat) {
  const actor = token?.actor;
  if ( !actor?.isToken ) return;
  const elsewhere = game.combats.some(other => (other.id !== combat?.id) && other.combatants.some(c => c.token === token));
  if ( elsewhere ) return;
  await enqueue(`basics:${actor.uuid}`, async () => {
    const ids = givenWith(actor, "combat").map(i => i.id);
    if ( !ids.length ) return;
    await actor.deleteEmbeddedDocuments("Item", ids);
    log(`basic actions taken back from ${actor.name} out of the combat: ${ids.length}`);
  });
}

/** A combat ended: each of its tokens. */
async function takeBackCombatBasics(combat) {
  for ( const combatant of combat.combatants ) await takeBackFrom(combatant.token, combat);
}

/** The world settings that rule who gets base actions. */
const modes = () => ({ enabled: game.settings.get(MODULE_ID, SETTING), npcMode: game.settings.get(MODULE_ID, NPC_SETTING) });

/** #420 (TRN-N05): may the GM give the base actions to this token's actor now (an NPC, not a familiar, something missing)? */
function canGiveBasics(tokenDoc) {
  const actor = tokenDoc?.actor;
  if ( !actor || (actor.type !== "npc") || isFamiliarToken(tokenDoc) || isObjectToken(tokenDoc) ) return false;
  const onToken = actor.isToken || (actor.prototypeToken?.actorLink === true);
  if ( basicsGrantFor({ ...modes(), type: actor.type, onToken, moment: "request" }) !== "all" ) return false;
  return missingBasicActions(actor).length > 0;
}

/**
 * #420 (TRN-N05): the GM gives the base actions an NPC token lacks (its token's actor when unlinked). Only a GM: a call from a
 * player's client (`api.basics.give`) is refused with a warning, nothing is sent. Resolves true when something was given.
 * @param {TokenDocument|Token} token
 */
export async function giveBasics(token) {
  const doc = token?.document ?? token;
  if ( !game.user.isGM ) { ui.notifications.warn(loc("ActionsBase.MJSeul")); return false; }
  if ( !canGiveBasics(doc) ) return false;
  await provide([doc.actor], "request");
  return true;
}

/** `dnd5e-combat.tokenMenu` on the GM's client: the entry on an NPC token that lacks base actions. */
function onTokenMenu(entries, { target }={}) {
  const doc = target?.document ?? target;
  if ( !game.user.isGM || !canGiveBasics(doc) ) return;
  entries.push({ icon: "fa-solid fa-person-running", label: loc("Menu.DonnerActionsBase"), run: () => giveBasics(doc), group: MENU_GROUPS.GM });
}

/** §107: the actors of familiars placed on scenes (summoned before this version). */
function familiarActorsOnScenes() {
  const out = [];
  for ( const scene of game.scenes ) for ( const token of scene.tokens ) if ( isFamiliarToken(token) && token.actor ) out.push(token.actor);
  return out;
}

/** Two-Weapon Fighting: the modifier returns to the off-hand damage (on the author's client). */
function onPreRollDamage(config) {
  const actor = config.subject?.actor;
  const roll = config.rolls?.[0];
  if ( !config.attackMode?.endsWith?.("offhand") || !roll || !actor ) return true;
  // §131: Crossbow Expert — "the extra attack of the Light property with a Light crossbow".
  const crossbow = rangedFeatsOf(actor, config.subject, config.attackMode).offhandModifier;
  if ( !crossbow && !actor.items.some(i => identifierOf(i).id === "two-weapon-fighting") ) return true;
  if ( !((roll.data?.mod ?? 0) > 0) || roll.parts?.includes("@mod") ) return true;
  roll.parts = [...(roll.parts ?? []), "@mod"];
  log("off hand: Two-Weapon Fighting, modifier restored to damage");
  return true;
}

export function registerBasics() {
  // Combat windows (reaction, choice, saving throw): resolved by themselves at the end of this timeout (adapter/table/dialogs.mjs).
  game.settings.register(MODULE_ID, "combatWindowSeconds", {
    name: "DND5ECOMBAT.Reglage.combatWindowSeconds.Nom", hint: "DND5ECOMBAT.Reglage.combatWindowSeconds.Aide",
    scope: "world", config: true, type: Number, default: 10, range: { min: 3, max: 60, step: 1 }
  });
  // Save with several abilities at the target's choice (Grapple, Shove): for a target rolled
  // by the GM, ask (window on the GM) or take the best. A player always chooses.
  game.settings.register(MODULE_ID, "npcSaveChoice", {
    name: "DND5ECOMBAT.Reglage.npcSaveChoice.Nom", hint: "DND5ECOMBAT.Reglage.npcSaveChoice.Aide",
    scope: "world", config: true, type: String, default: "ask",
    choices: { ask: "DND5ECOMBAT.Reglage.npcSaveChoice.ask", best: "DND5ECOMBAT.Reglage.npcSaveChoice.best" }
  });
  // #358 step 3b: what a creature played by the GM chooses where the rule says "you can": the strongest option without asking (default), or
  // ask the GM. Governs the "up to" distances only for now (core/engine/npc-choices.mjs).
  game.settings.register(MODULE_ID, "npcChoices", {
    name: "DND5ECOMBAT.Reglage.npcChoices.Nom", hint: "DND5ECOMBAT.Reglage.npcChoices.Aide",
    scope: "world", config: true, type: String, default: NPC_CHOICES[0],
    choices: Object.fromEntries(NPC_CHOICES.map(v => [v, `DND5ECOMBAT.Reglage.npcChoices.${v}`]))
  });
  // §18.9: Legendary Resistance of an NPC that fails a save — ask the GM, always spend it, or never.
  game.settings.register(MODULE_ID, "legendaryResistance", {
    name: "DND5ECOMBAT.Reglage.legendaryResistance.Nom", hint: "DND5ECOMBAT.Reglage.legendaryResistance.Aide",
    scope: "world", config: true, type: String, default: "ask",
    choices: { ask: "DND5ECOMBAT.Reglage.legendaryResistance.ask", always: "DND5ECOMBAT.Reglage.legendaryResistance.always",
      never: "DND5ECOMBAT.Reglage.legendaryResistance.never" }
  });
  // The legendary actions of the creatures the GM plays: taken by hand, or the GM is asked when another creature's turn ends, and
  // the turn waits for the answer and the action (runtime/turn/legendary-ask.mjs).
  game.settings.register(MODULE_ID, "legendaryActions", {
    name: "DND5ECOMBAT.Reglage.legendaryActions.Nom", hint: "DND5ECOMBAT.Reglage.legendaryActions.Aide",
    scope: "world", config: true, type: String, default: "auto",
    choices: { auto: "DND5ECOMBAT.Reglage.legendaryActions.auto", ask: "DND5ECOMBAT.Reglage.legendaryActions.ask" }
  });
  game.settings.register(MODULE_ID, SETTING, {
    name: `DND5ECOMBAT.Reglage.${SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${SETTING}.Aide`,
    scope: "world", config: true, type: Boolean, default: true
  });
  // Issue #420: when NPCs and monsters get the base actions — never (as before), on request (token menu), in combat.
  game.settings.register(MODULE_ID, NPC_SETTING, {
    name: `DND5ECOMBAT.Reglage.${NPC_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${NPC_SETTING}.Aide`,
    scope: "world", config: true, type: String, default: NPC_BASICS_MODES[0],
    choices: Object.fromEntries(NPC_BASICS_MODES.map(m => [m, `DND5ECOMBAT.Reglage.${NPC_SETTING}.${m}`]))
  });
  const placed = { executor: true, label: "basic actions added" };
  route("ready", () => provide([...game.actors, ...familiarActorsOnScenes()], "load").catch(err => console.error(`${MODULE_ID} | basic actions`, err)), placed);
  route("createActor", actor => provide([actor], "create"), placed);
  // §107: a familiar summoned (or recalled from its pocket) — the actor of its token.
  route("createToken", tokenDoc => (isFamiliarToken(tokenDoc) ? provide([tokenDoc.actor], "token") : null), placed);
  route("combatStart", combat => provide(combat.combatants.map(c => c.actor), "combat"), placed);
  // Added before the start: a character's moment only, an NPC gets them when the combat starts (#420).
  route("createCombatant", combatant => provide([combatant.actor], combatant.combat?.started ? "combat" : "create"), placed);
  route("deleteCombat", takeBackCombatBasics, { executor: true, label: "base actions: not taken back at the end of the combat" });
  route("deleteCombatant", combatant => takeBackFrom(combatant.token, combatant.combat),
    { executor: true, label: "base actions: not taken back from a token taken out of the combat" });
  route(`${MODULE_ID}.tokenMenu`, onTokenMenu, { label: "base actions: token menu entry" });
  route("dnd5e.preRollDamageV2", onPreRollDamage, { cancellable: true, label: "off hand: Two-Weapon Fighting" });
}
