/**
 * Reactions: who can react, how to ask them, and what their choice triggers.
 *
 * Verified:
 *  - the core's queries between clients: `CONFIG.queries[nom] = (données, {timeout}) => résultat`,
 *    called by `user.query(nom, données, {timeout})` (client/config.mjs:2964, user.mjs:289).
 *    The answer is the signal; the delay is only a safety net (SPEC §5.3).
 *  - what an item declares (window, target) comes from the registry: content/triggers.mjs, or
 *    `flags["dnd5e-combat"].triggers` on the item (adapter/engine/triggers.mjs)
 *  - official Shield (packs/_source/spells24/1st-level/shield.yml): identifier `shield`,
 *    utility activity, activation "reaction", target "self", effect AC +5 until the start of the
 *    caster's next turn (`expiry: sourceStart`, native in 6.0).
 *  - using an attack activity chains its attack roll (activity/attack.mjs:68-70).
 */

import { MODULE_ID } from "../../constants.mjs";
import { levelHidden } from "./level-gate.mjs";
import { offersReaction } from "../../core/engine/flow.mjs";
import { reactionAvailable } from "../../core/turn/turn.mjs";
import { reactionAvailableAt } from "../../core/turn/reaction-renewal.mjs";
import { eligibleReactions, attributeTargetsAffordable, costsNoReaction } from "../../core/engine/reaction.mjs";
import { stepsOf } from "../../core/engine/triggers.mjs";
import { rollerFor } from "../spells/concentration.mjs";
import { timedWait, answerWaitMs } from "../table/dialogs.mjs";
import { queryPlayer, waitLabel, lateAnswer } from "../table/player-wait.mjs";
import { contentOf, identifierOf } from "../content/content.mjs";
import { summonItemOfActor } from "../summons/summon-item.mjs";
import { chosenMeleeAttack } from "./weapon-choice.mjs";
import { markReactionAdvantage, markReactionDamage, markReactionDisadvantage } from "./marks.mjs";
import { combatantFor, readBudget, currentTurnKey, losesOnlyOneReaction } from "../turn/turn.mjs";
import { cannotReact } from "../../core/turn/reaction-loss.mjs";
import { borneItemOf, comesFromItemEffect } from "./facts.mjs";
import { resolveCounter } from "../spells/counter.mjs";
import { polearmFits } from "../../core/characters/feats.mjs";
import { spendItemUses } from "../turn/uses.mjs";
import { victimsOf } from "../attack/grapple.mjs";
import { attunedReach } from "../characters/attunement.mjs";
import { isSpellCast } from "../items/scrolls.mjs";
import { needsCheck, plainReaction } from "../../core/engine/requests.mjs";
import { logQuiet } from "../../quiet.mjs";
import { slotReactionOptions, slotFollowUp, spendReactionSlot } from "./slot-reactions.mjs";

export const REACTION_QUERY = `${MODULE_ID}.reaction`;

/** §16.47: does the actor carry a spell effect that forbids Reactions (`noReactions`: Arms of Hadar)? */
export function reactionsBlocked(actor) {
  return (actor?.effects ?? []).some(blocksReactions);
}

/** §501: does this Active Effect forbid Reactions (`noReactions` of its origin item)? */
export function blocksReactions(e) {
  return !!e && !e.disabled && !e.isSuppressed && effectRule(e, contentOf(borneItemOf(e))?.entry?.noReactions);
}

/** §334: an effect rule true for all of the item's effects (`true`), or for those in the list (Ray of Slowing). */
const effectRule = (e, rule) => (rule === true) || (Array.isArray(rule) && rule.some(id => comesFromItemEffect(e, id)));

/** §77: does the actor carry an effect that leaves only an action OR a Bonus Action per turn (`actionOrBonus`: Stinking Cloud)? */
export function actionOrBonusOnly(actor) {
  return (actor?.effects ?? []).some(e => !e.disabled && !e.isSuppressed && effectRule(e, contentOf(borneItemOf(e))?.entry?.actionOrBonus));
}

/** §23: the bearer of an item effect `noOpportunityAttacks` (Shocking Grasp) makes no Opportunity Attack. */
export function opportunityBlocked(actor) {
  // C12-e: a list of the item's effects — only those (Staggering Strike, not Cleaving Strike).
  return (actor?.effects ?? []).some(e => {
    if ( e.disabled || e.isSuppressed ) return false;
    const rule = contentOf(borneItemOf(e))?.entry?.noOpportunityAttacks;
    return (rule === true) || (Array.isArray(rule) && rule.some(id => comesFromItemEffect(e, id)));
  });
}

/** Outside combat the Reaction is always available; in combat, the budget says so. `moment` (#531): at the end of a turn, not now. */
export function reactionState(actor, { moment=null }={}) {
  const combatant = combatantFor(actor);
  const budget = combatant ? readBudget(combatant) : null;
  return {
    reactionAvailable: !budget || (moment ? reactionAvailableAt(budget, moment) : reactionAvailable(budget, currentTurnKey())),
    // "Cannot react": Incapacitated, dead, or an effect that forbids it. §501: `reactions.loseOne` — Incapacitated or the effect
    // took only one reaction from it (runtime/turn/reaction-loss.mjs); dead, Unconscious or Petrified, it does not react.
    incapacitated: cannotReact({ statuses: Array.from(actor.statuses ?? []), blocked: reactionsBlocked(actor), loseOne: losesOnlyOneReaction(actor) })
  };
}

/**
 * The reactions an actor can offer, among declarations already retained for the window
 * (runtime/engine/triggers.mjs). One option per `use` step: the item's reaction activity, or the one
 * the step names; `targetSource` = the reaction targets whoever caused the window. `moment` (#531): the turn end the window is about.
 */
export function reactionOptions(actor, window, declarations, { moment=null }={}) {
  const eligible = eligibleReactions(declarations, window, reactionState(actor, { moment }));
  // Arcana lot 9 (6b): a reduction rolled from a formula, without an activity, paid with the Reaction alone (Heat Tolerant, carried by an
  // effect: the effect's item has no activity of its own for it).
  // Heroes of Faerun F5: a `passive` reduction is no reaction: runtime/damage/passive-reductions.mjs takes it off before the window.
  const rolled = eligible.filter(d => !d.passive && !stepsOf(d, "use").length && stepsOf(d, "reduce").some(s => s.formula && !s.slot)).map(d => ({
    activity: null, name: d.name, img: d.img, reduce: true, reduceFormula: stepsOf(d, "reduce").find(s => s.formula && !s.slot).formula,
    damageTypes: d.damageTypes ?? null, free: d.free === true, consume: false, payer: null
  }));
  // Arcana lot 9 (6c): an explosion without a paying activity (Death's Master on an Undead the reactor controls: free).
  const exploding = eligible.filter(d => !stepsOf(d, "use").length && stepsOf(d, "explode").length).map(d => ({
    activity: null, name: d.name, img: d.img, explode: explodeOf(d), free: d.free === true, consume: false, payer: null
  })).filter(o => o.explode);
  // Heroes of Faerun F5 brick 1: a reduction paid with a spell slot, one option per slot level (adapter/engine/slot-reactions.mjs).
  return [...rolled, ...slotReactionOptions(actor, eligible), ...exploding, ...reactionOptionsOf(actor, eligible)];
}

/** Arcana lot 9 (6c): the activity (uuid) the declaration's `explode` step plays around the source, or null. */
function explodeOf(d) {
  const step = stepsOf(d, "explode")[0];
  return (step?.activity && d.item) ? `${d.item}.Activity.${step.activity}` : null;
}

function reactionOptionsOf(actor, eligible) {
  return eligible.flatMap(d => stepsOf(d, "use").map(step => ({
    activity: step.activity ? `${d.item}.Activity.${step.activity}` : d.activity,
    // §72: a named activity of the item (Bracelet of Charm: one spell per activity) — the button carries its name.
    name: activityLabel(d, step), img: d.img, targetSource: step.target === "source", targetSelf: step.target === "self",
    targetTarget: step.target === "target",   // §133: Protection
    halve: stepsOf(d, "halve").length > 0,
    resistEffects: stepsOf(d, "resist")[0]?.effects ?? null,   // F8: before one's own damage, the effect of the item to place per damage type
    resist: stepsOf(d, "resist").length > 0,   // Hunter's Superior Defense: Resistance to the types of the hit, this turn
    endCondition: stepsOf(d, "endCondition").length > 0,
    uncrit: stepsOf(d, "uncrit").length > 0,
    reduce: stepsOf(d, "reduce").length > 0,
    cancel: stepsOf(d, "cancel").length > 0,   // §301: Feather Fall
    // §493 (B13): Insect Shield — the area's damage spares the reactor (if the source fails its save).
    cancelForSelf: stepsOf(d, "cancelForSelf").length ? { ifSourceFails: stepsOf(d, "cancelForSelf")[0].ifSourceFails === true } : null,
    intercept: stepsOf(d, "intercept").length > 0,   // O8d (§347): Arrow-Catching Shield
    reduceBonus: stepsOf(d, "reduce")[0]?.bonus ?? null,
    miss: stepsOf(d, "miss").length > 0,
    // Arcana family 4: the miss holds only if the attacker fails the reaction's save; the attack then lands on another creature.
    missIfSourceFails: stepsOf(d, "miss")[0]?.ifSourceFails === true,
    deflect: stepsOf(d, "deflect").length > 0,
    // Arcana family 4: after a reaction to a miss, a move away from the source (share of the Speed), then a weapon attack against it.
    withdraw: stepsOf(d, "withdraw")[0]?.fraction ?? null,
    strike: stepsOf(d, "strike")[0]?.attack ?? null,
    // Heroes of Faerun F8 (B1): after the use, an ally in reach receives Heroic Inspiration (Inspiring Strike).
    inspire: stepsOf(d, "inspire")[0] ? { within: stepsOf(d, "inspire")[0].within, units: stepsOf(d, "inspire")[0].units, perceives: stepsOf(d, "inspire")[0].perceives === true } : null,
    reroll: stepsOf(d, "reroll").length > 0,   // §489: a monster's Parry — the attacker rerolls
    // Heroes of Faerun F3: a silent declaration plays without a window (core/engine/triggers.mjs, SILENT_MOMENTS).
    silent: d.silent === true,
    free: costsNoReaction(d, step),   // §489, Core#465
    acBonus: step.acBonus ?? null,   // Core#452: the AC it gives (Shield) — runtime/engine/reaction-verdict.mjs adds `stops`
    penalty: stepsOf(d, "penalty")[0]?.formula ?? null,
    bonus: stepsOf(d, "bonus")[0]?.formula ?? null,
    disadvantage: stepsOf(d, "disadvantage").length > 0,
    // Arcana lot 9: Advantage given to the roll the window comes before (an ally's attack or save, one's own attack).
    grantsAdvantage: stepsOf(d, "advantage").length > 0,
    // Arcana lot 9: the reroll forced on a hit keeps the lower of the two rolls (Defensive Divination).
    rerollKeep: stepsOf(d, "reroll")[0]?.keep ?? null,
    absorb: stepsOf(d, "absorb").length > 0,
    interpose: stepsOf(d, "interpose").length > 0,
    redirect: stepsOf(d, "redirect").length > 0,   // §375: Flesh Shield
    // Arcana lot 8 (F12): the missed attack again, against another creature (Curving Shot); a use paid with a Bonus Action.
    retarget: stepsOf(d, "retarget")[0] ? { within: stepsOf(d, "retarget")[0].within, units: stepsOf(d, "retarget")[0].units } : null,
    cost: step.cost ?? null,
    // §485: Indomitable — after the reaction, the save of an effect borne, by choice (runtime/rolls/resave-choice.mjs).
    resave: ownResave(d),
    consume: step.consume !== false,
    // Arcana lot 9 (6b): the summoner whose activity a summon uses as its own reaction (`reactor`); the summon's Reaction is spent.
    payer: d.payer ?? null,
    damageTypes: d.damageTypes ?? null,
    approach: step.approach === true,
    advantage: step.advantage === true,
    // §88: the attack is made with a melee weapon of the actor; the item's activity pays and gives the die (Riposte).
    weapon: step.weapon === true,
    chooseWeapon: step.choose === true,
    // Arcana lot 9 (6c): after the use, the declaration's explosion around the source (Death's Master, paid with a Reaction and a slot).
    explode: explodeOf(d)
  // §133: a weapon attack as a Reaction needs no item activity to pay (Sentinel has none).
  })).filter(o => (o.activity || o.weapon) && (!o.activity || affordable(o.activity)) && (!o.weapon || meleeAttacksOf(actor).options.length)
    // §375: an attack to redirect to… nobody — only if the reactor grapples a creature.
    && (!o.redirect || victimsOf(actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null).length)));
}

/** §485: the `resave` step at `own` of a declaration, reduced to what the window carries; null without it. */
function ownResave(d) {
  const step = stepsOf(d, "resave").find(s => "own" in s);
  return step ? { own: step.own, advantage: step.advantage === true } : null;
}

/**
 * §28: a Reaction that cannot be paid for is not offered (Shield without a slot, Illusory Double already used). Spell
 * cast through a slot (`method` "spell" or "pact"): a free slot of its level or higher. Activity that consumes
 * the uses of its own item: one is left.
 * §66: the copy of a spell that a feature casts ("cast" activity, `flags.dnd5e.cachedFor`: the Mage's Protective Magic in
 * the Monster Manual 2024, which casts Counterspell or Shield) takes no slot — dnd5e makes the activity that casts it pay
 * (activity/mixin.mjs:609, `spellSlot: false`): it is ITS uses that count.
 */
export function affordable(activityUuid) {
  const activity = fromUuidSync(activityUuid, { strict: false });
  if ( levelHidden(activity) ) return false;
  // §301: a named activity the item does not have (two items with the same identifier: the fighter's and rogue's Psionic Energy).
  if ( !activity && /\.Activity\./.test(activityUuid ?? "") && fromUuidSync(activityUuid.split(".Activity.")[0], { strict: false }) ) return false;
  const item = activity?.item;
  if ( !item ) return true;
  const linked = (item.type === "spell") ? (item.system.linkedActivity ?? null) : null;
  if ( linked ) return linkedAffordable(linked);
  const spells = item.actor?.system?.spells ?? {};
  const level = Number(item.system.level) || 0;
  if ( (item.type === "spell") && (level > 0) && ["spell", "pact", undefined, ""].includes(item.system.method) ) {
    const slot = Object.entries(spells).some(([key, v]) => {
      const lvl = (key === "pact") ? Number(v?.level) : Number(key.replace("spell", ""));
      return (lvl >= level) && ((Number(v?.value) || 0) > 0);
    });
    if ( !slot ) return false;
  }
  // Arcana bench C2: an attribute the activity spends (Vestige Recovery: a Pact Magic slot, `spells.pact.value`) — none left, not offered.
  if ( !attributeTargetsAffordable(activity.consumption?.targets, path => foundry.utils.getProperty(item.actor?.system ?? {}, path)) ) return false;
  const ownUses = (activity.consumption?.targets ?? []).some(t => (t.type === "itemUses") && !t.target);
  if ( ownUses && Number(item.system.uses?.max) && !((Number(item.system.uses.value) || 0) > 0) ) return false;
  // §94: the activity's own uses (Supernatural Cry: proficiency bonus per Long Rest).
  const activityUses = (activity.consumption?.targets ?? []).some(t => t.type === "activityUses");
  if ( activityUses && Number(activity.uses?.max) && !((Number(activity.uses.value) || 0) > 0) ) return false;
  // §88: the uses of ANOTHER item (the maneuvers: Martial Superiority; dnd5e has already mapped the target, compendium uuid or
  // identifier, to the actor's item id — data/activity/base-activity.mjs, `_remapConsumptionTarget`).
  for ( const t of activity.consumption?.targets ?? [] ) {
    if ( (t.type !== "itemUses") || !t.target ) continue;
    const other = item.actor?.items.get(t.target);
    if ( other && Number(other.system.uses?.max) && !((Number(other.system.uses.value) || 0) > 0) ) return false;
  }
  return true;
}

/** §66: does the "cast" activity that casts a spell copy still have what it takes to pay (its item's uses or its own)? */
function linkedAffordable(linked) {
  for ( const target of linked.consumption?.targets ?? [] ) {
    if ( target.type === "itemUses" ) {
      const source = (target.target ? linked.actor?.items.get(target.target) : null) ?? linked.item;
      if ( Number(source?.system.uses?.max) && !((Number(source.system.uses.value) || 0) > 0) ) return false;
    }
    if ( (target.type === "activityUses") && Number(linked.uses?.max) && !((Number(linked.uses.value) || 0) > 0) ) return false;
  }
  return true;
}

/** The melee attacks an actor has for an Opportunity Attack, and their best reach. */
export function meleeAttacksOf(actor) {
  const options = [];
  let reach = 0;
  let units = "ft";
  for ( const item of actor.items ) {
    // "A melee attack with a weapon or an Unarmed Strike" (PHB 2024, Opportunity Attacks):
    // for a character, only their equipped weapon items (the Unarmed Strike is one) — no spell (Shillelagh,
    // Thorn Whip), no feature (Pact of the Blade), no consumable (scroll); for a monster, its weapons and its
    // natural attacks (feature with a weapon attack: Claws, Bite).
    const weaponItem = item.type === "weapon";
    // §428: the Unarmed Strike is not "held" — it always counts, equipped or not. The one the engine places on
    // characters is created unequipped (adapter/turn/basics.mjs): a character who only had a bow in hand had no melee
    // attack, hence no Opportunity Attack (seen in play by the user, on 2026-11-12).
    const held = item.system.equipped || (identifierOf(item).id === "unarmed-strike");
    if ( actor.type === "character" ? (!weaponItem || !held) : !(weaponItem || (item.type === "feat")) ) continue;
    for ( const activity of item.system.activities ?? [] ) {
      if ( (activity.type !== "attack") || (activity.attack?.type?.value !== "melee") ) continue;
      if ( !["weapon", "unarmed"].includes(activity.attack?.type?.classification) ) continue;
      options.push({ activity: activity.uuid, name: item.name, img: item.img });
      const own = attunedReach(activity, { value: activity.range?.reach ?? item.system.range?.reach ?? 5, units: activity.range?.units ?? item.system.range?.units ?? "ft" });
      if ( own.value > reach ) ({ value: reach, units } = own);
    }
  }
  return { options, reach, units };
}

/**
 * §136: Polearm Master, Reactive Strike — the melee attacks of held weapons that allow it (quarterstaff, spear, Heavy weapon
 * with Reach), and the greatest reach they give; nothing without a `reactiveStrike` item.
 */
export function reactiveStrikesOf(actor) {
  const out = { options: [], reach: 0, units: "ft" };
  if ( !actor?.items.some(i => contentOf(i).entry?.reactiveStrike === true) ) return out;
  for ( const item of actor.items ) {
    if ( (item.type !== "weapon") || !item.system.equipped ) continue;
    if ( !polearmFits({ baseItem: item.system.type?.baseItem, properties: item.system.properties }) ) continue;
    for ( const activity of item.system.activities ?? [] ) {
      if ( (activity.type !== "attack") || (activity.attack?.type?.value !== "melee") ) continue;
      out.options.push({ activity: activity.uuid, name: item.name, img: item.img });
      const r = activity.range?.reach ?? item.system.range?.reach ?? 5;
      if ( r > out.reach ) { out.reach = r; out.units = activity.range?.units ?? item.system.range?.units ?? "ft"; }
    }
  }
  return out;
}

/**
 * Arcana family 2: the reactions an actor's items offer when a hostile creature comes within a distance of it (`onApproach`:
 * Dissuader, Repel) — worn items only (equipped, and attuned when required), activities it can still pay for. One entry per item,
 * with its distance; the option poses the activity's area (an Emanation on the bearer).
 * @returns {Array<{distance: number, units: string, option: object}>}
 */
export function approachReactionsOf(actor) {
  const out = [];
  for ( const item of actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.onApproach;
    if ( !rule ) continue;
    if ( (item.system?.equipped === false) || ((item.system?.attunement === "required") && (item.system?.attuned !== true)) ) continue;
    const activity = item.system.activities?.get?.(rule.activity);
    if ( !activity || !affordable(activity.uuid) ) continue;
    out.push({ distance: rule.distance, units: rule.units ?? "ft",
      option: { activity: activity.uuid, name: activity.name ? `${item.name} : ${activity.name}` : item.name, img: item.img, template: true } });
  }
  return out;
}

/**
 * §16.26: Reactive Spell (War Mage) — the spells an actor can cast in place of an Opportunity Attack, if they
 * carry a `reactiveSpell` item: a casting action, a single targeted creature, no area, that does something to
 * the target (attack, save, damage), with a range other than self; prepared, or always available (cantrip, pact, innate, at will).
 */
/** §418: the "Reactions" world setting (declared by runtime/engine/flow.mjs). */
function reactionMode() {
  try { return game.settings.get(MODULE_ID, "reactionPrompts"); } catch { return "level"; }
}

export function reactiveSpellsOf(actor) {
  if ( !actor?.items.some(i => contentOf(i).entry?.reactiveSpell === true) ) return [];
  const options = [];
  for ( const item of actor.items ) {
    if ( item.type !== "spell" ) continue;
    const level = item.system.level ?? 0;
    const ready = (level === 0) || item.system.prepared || ["pact", "innate", "atwill", "always"].includes(item.system.method);
    if ( !ready ) continue;
    // "Target only that creature": not a spell that places an area or summons (even through a sibling activity), nor a
    // personal spell (Shillelagh, Flame Blade).
    // "A casting time of one action": the spell's (Flames, Flame Blade are cast as a Bonus Action, their attack
    // only comes afterwards).
    if ( (item.system.activation?.type ?? "action") !== "action" ) continue;
    const activities = [...(item.system.activities ?? [])];
    if ( item.system.target?.template?.type || activities.some(x => x.target?.template?.type || (x.type === "summon")) ) continue;
    for ( const activity of activities ) {
      if ( !["attack", "save", "damage"].includes(activity.type) ) continue;
      if ( activity.range?.units === "self" ) continue;
      const count = Number(activity.target?.affects?.count || 1);
      if ( (count !== 1) || ["self", "space", "area"].includes(activity.target?.affects?.type) ) continue;
      options.push({ activity: activity.uuid, name: game.i18n.format("DND5ECOMBAT.SortReactif", { name: item.name }), img: item.img });
      break;   // one option per spell
    }
  }
  return options;
}

/**
 * Asks whoever controls the actor whether they react: their player if connected, otherwise the active GM — from any client:
 * the gates before the attack and of Counterspell run on the attacker's client, and without this relay an NPC's Reaction
 * window opened on the attacking PLAYER's client (fixed on 2026-09-29, §38.6). Never throws: no answer = no Reaction.
 * @param {Actor} actor
 * @param {object} payload  { actor, prompt: {key, data}, options: [{activity, name, img}], target? }
 * @returns {Promise<{used: string, message: string|null}|null>}
 */
export async function askReaction(actor, payload) {
  // §418: the "Reactions" setting ("Flow" frame) — not offered, not taken: whoever wants it uses it themselves. The
  // scenario tool (`auto`, the first option without a window) is not a question: it passes.
  if ( !payload?.auto && !offersReaction(reactionMode(), { playerOwned: actor?.hasPlayerOwner === true }) ) {
    console.debug(`${MODULE_ID} | reaction of ${actor?.name}: not offered (setting)`);
    return null;
  }
  const userId = rollerFor(actor) ?? game.users.activeGM?.id ?? null;
  try {
    if ( userId && (userId !== game.user.id) ) return await queryPlayer(game.users.get(userId), REACTION_QUERY, payload,
      { timeout: answerWaitMs(), actor, label: waitLabel("Reaction") });
    return await handleReactionQuery(payload);
  } catch(err) {
    console.warn(`${MODULE_ID} | reaction of ${actor.name}: no answer`, err);
    return null;
  }
}

/**
 * On the side of whoever reacts: the choice window, then the use of the chosen activity. They are
 * the one who uses it: their resources, their dice.
 */
/**
 * §67: reaching the source before the reaction (`use … approach`). The path and the walk are in the runtime
 * (runtime/engine/actions.mjs, `reactionApproach`), which registers here: the adapter does not import the runtime.
 */
/** An option's button name: the item, followed by the targeted activity's name when it has one ("Bracelet of Charm: Blindness/Deafness"). */
function activityLabel(d, step) {
  if ( !step.activity ) return d.name;
  const activity = fromUuidSync(`${d.item}.Activity.${step.activity}`, { strict: false });
  // The spell of a "cast" activity: its copy on the sheet (translated by Babele), else the compendium (index maybe in English).
  const own = activity?.name || (activity?.type === "cast"
    ? (activity.cachedSpell?.name ?? fromUuidSync(activity.spell?.uuid ?? "", { strict: false })?.name) : null);
  return own ? `${d.name} : ${own}` : d.name;
}

/** Core#452: the button of a reaction that raises the AC — its name, and whether this hit will miss (`stops`), in this client's language. */
function verdictLabel(option) {
  if ( typeof option.stops !== "boolean" ) return option.name;
  return game.i18n.format(`DND5ECOMBAT.${option.stops ? "ReactionCoupArrete" : "ReactionCoupPasse"}`, { item: option.name, n: option.acBonus });
}

let approachSource = null;

/** The targets of an attack roll, as dnd5e writes them (data/chat-message/fields/targets-field.mjs:32); null without a token. */
function targetDescriptors(tokenDoc) {
  const token = tokenDoc?.document ?? tokenDoc;
  const actor = token?.actor;
  if ( !actor ) return null;
  const ac = actor.statuses?.has("coverTotal") ? null : actor.system.attributes?.ac?.value;
  return [{ actor: actor.uuid, ac: ac ?? null, img: token.texture?.src, name: token.name, token: token.uuid }];
}
export function setReactionApproach(fn) { approachSource = fn; }

/** §403: the counter-Counterspell — the gate (runtime/engine/gates.mjs) a spell cast in reaction passes before leaving; false: countered. */
let reactionSpellGate = null;
export function setReactionSpellGate(fn) { reactionSpellGate = fn; }
/** Core#475: the range question of a reaction attack (runtime/engine/reaction-range.mjs); false: given up, nothing spent. */
let reactionRangeGate = null; export function setReactionRangeGate(fn) { reactionRangeGate = fn; }

export async function handleReactionQuery(payload, { user=null, timeout=null }={}) {
  const late = lateAnswer(timeout);   // the asking side gave up: nothing is used
  // §471: from a client other than a GM, this client only answers for
  // a creature it controls and the sender does not control (otherwise the sender would have asked itself the question,
  // `askReaction`), the window is always shown, and the use only keeps the legitimate shapes (core/engine/requests.mjs).
  // Security refusal: not forceable.
  const untrusted = needsCheck(user);
  const { actor: actorUuid, prompt, options, target, auto=false, castLevel=null } = untrusted ? plainReaction(payload) : payload;
  const actor = await fromUuid(actorUuid);
  if ( untrusted && (!actor?.isOwner || actor.testUserPermission?.(user, "OWNER")) ) {
    console.warn(`${MODULE_ID} | reaction query from ${user.name} refused: ${actor?.name ?? actorUuid} is not answered here`);
    return null;
  }
  // Core#452: a reaction the hit lands through (`stops: false`) is never the default, so that Enter does not spend a slot: the first other
  // one, as when it was not offered, else not to react.
  const first = options.findIndex(o => o.stops !== false);
  const buttons = options.map((o, i) => ({ action: `use${i}`, label: o.label ?? verdictLabel(o), icon: "fa-solid fa-bolt", default: i === first }));
  buttons.push({ action: "none", label: game.i18n.localize("DND5ECOMBAT.NePasReagir"), default: first < 0 });
  // With no answer within the timeout: no Reaction (it is not spent without consent).
  // `auto` (scenario tool, `usageConfig["dnd5e-combat"].autoReact`): the first option, without a window.
  const choice = auto ? "use0" : await timedWait({
    window: { title: game.i18n.format("DND5ECOMBAT.ReactionTitre", { name: actor?.name ?? "" }) },
    classes: ["dnd5e-combat-reaction"],
    position: { width: 520 },
    content: `<p>${game.i18n.format(`DND5ECOMBAT.${prompt.key}`, prompt.data)}</p>`,
    buttons
  }, { fallback: "none", awaiting: { actor, kind: "reaction" } });
  const option = options[Number(String(choice ?? "").replace("use", ""))];
  if ( !choice?.startsWith?.("use") || !option || late(option.name) ) return null;

  // §72: a Reaction that targets the reactor itself; otherwise the source, if the window has one.
  const selfToken = option.targetSelf ? (actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null) : null;
  if ( selfToken ) (selfToken.object ?? selfToken).setTarget?.(true, { releaseOthers: true });
  else if ( target ) {
    const token = (await fromUuid(target))?.object;
    token?.setTarget(true, { releaseOthers: true });
  }
  // Arcana lot 9 (6b): a reduction rolled from a formula, without an activity (Heat Tolerant) — the die in clear, nothing used; the asking
  // side spends the Reaction (runtime/engine/reactions.mjs, `askOwnDamageReactions`).
  if ( !option.activity && option.reduceFormula ) {
    if ( option.slot && !(await spendReactionSlot(actor, option.slot)) ) return null;
    const reduce = Math.max(0, await rollInClear(actor, option.reduceFormula, "DND5ECOMBAT.Reduction", option.name));
    return { reduce, reduceTypes: option.damageTypes ?? null, formulaOnly: true, free: option.free === true, name: option.name, used: null, message: null };
  }
  // Arcana lot 9 (6c): an explosion with nothing to use first (free, or paid with the Reaction alone by the asking side).
  if ( !option.activity && option.explode ) {
    return { explode: option.explode, formulaOnly: true, free: option.free === true, name: option.name, used: null, message: null };
  }
  let activity = option.activity ? await fromUuid(option.activity) : null;
  // Arcana lot 9 (6b): a summon reacting with its summoner's activity (`payer`) — only if this actor really is that summoner's summon.
  const payer = (activity && option.payer && (activity.actor?.uuid === option.payer) && summonedBy(actor, option.payer)) ? activity.actor : null;
  // §471: the activity is the reactor's (their resources, their dice), wherever the question comes from.
  if ( activity && !payer && (activity.actor?.uuid !== actor?.uuid) ) {
    console.warn(`${MODULE_ID} | reaction of ${actor?.name}: activity ${option.activity} is not theirs, refused`);
    return null;
  }
  // §88, §133: a reaction attack with a melee attack of the actor, picked when `choose` (weapon-choice.mjs). Core#475: range confirmed first.
  if ( option.weapon ) {
    const attacks = meleeAttacksOf(actor).options;
    const weapon = await fromUuid((option.chooseWeapon ? await chosenMeleeAttack(actor, attacks, option.name, { auto }) : attacks[0]?.activity) ?? "");
    if ( !weapon ) return null;
    if ( !option.approach && reactionRangeGate && (!(await reactionRangeGate(weapon, target, () => late(option.name))) || late(option.name)) ) return null;
    if ( activity ) {
      await payWithoutUse(activity);
      const formula = riderFormula(activity);
      if ( formula ) markReactionDamage(weapon.uuid, formula, option.name);
    }
    activity = weapon;
  }
  if ( !activity ) return null;
  if ( option.approach && target && approachSource ) {
    const reached = await approachSource(actor, await fromUuid(target), activity).catch(err => console.error(`${MODULE_ID} | reaction approach`, err));
    if ( reached === null ) return null;   // the walk was given up or refused: nothing used, nothing spent
  }
  // §19.6: "… against that enemy, with Advantage" (Riposte) — mark read at the next roll, on this client.
  if ( option.advantage ) markReactionAdvantage(option.activity, option.name);
  // §134: Quick — the Opportunity Attack against this bearer has Disadvantage (mark read at the roll, like the Advantage above).
  if ( option.hampered && activity?.uuid ) markReactionDisadvantage(activity.uuid, option.hampered);
  // Marked confirmed (the question has just been asked) and paid by the Reaction, whatever
  // its activation type: an Opportunity Attack is a weapon action used as a Reaction.
  // §34: a Reaction does not place a template in the middle of a window (Warding Flare: "a 30-foot Emanation to spot",
  // `prompt: true`) — dnd5e would wait for the placement click (activity/mixin.mjs:451, 833) and the window would stay blocked.
  // §38: `consume: false` — the Reaction consumes nothing by itself (Projected Aegis: the pool pays the damage).
  // §67 bis: an attack against the source — dnd5e rolls the attack roll right after the use (attack.mjs:68,
  // `_triggerSubsequentActions`) reading the user's targets at that moment (attack.mjs:84); the resolution of the action
  // that opened the window may have released them in the meantime, and the roll went off with no target (nothing to
  // resolve). The roll is therefore made here, its target written in the message.
  const aimed = (activity?.type === "attack") ? targetDescriptors(target ? await fromUuid(target) : null) : null;
  // §211: a readied action (Ready) — the concentration effect that held the spell falls before it goes off; the spell goes off
  // without a slot, at the level spent (`usage`), and its area is placed (`template`: the window does not wait for a resolution).
  // §471: only an effect of the reactor itself (the concentration effect that held the spell), never another document.
  for ( const uuid of option.drop ?? [] ) {
    const held = await fromUuid(uuid);
    if ( (held?.documentName === "ActiveEffect") && actor && (held.parent?.uuid === actor.uuid) ) await held.delete();
    else console.warn(`${MODULE_ID} | reaction of ${actor?.name}: ${uuid} is not one of their effects, not removed`);
  }
  // §403: a spell cast as a Reaction (Counterspell, Shield) can itself be countered — the gate consults the enemies who see
  // it; countered, it does not go off (the Reaction is lost, the slot is not) and the window that opened it goes on as if
  // without a Reaction.
  if ( reactionSpellGate && isSpellCast(activity.item) ) {
    const goes = await reactionSpellGate(activity, actor).catch(err => { console.error(`${MODULE_ID} | counter-counterspell`, err); return true; });
    if ( (goes === false) || late(option.name) ) return null;
  }
  // REA-77 (#443): an area with no template placed (REA-17) acts on the creature the reaction is aimed at — the message carries it as
  // its only target (`givenTargets`, §104) instead of waiting for a template that never comes. No creature designated: unchanged.
  const given = (!option.template && activity.target?.template?.type) ? (selfToken ?? (target ? await fromUuid(target) : null)) : null;
  const givenTargets = targetDescriptors(given);
  const results = await activity.use({ [MODULE_ID]: { confirmed: true }, ...(option.template ? {} : { create: { measuredTemplate: false } }),
    ...(option.consume === false ? { consume: false } : {}), ...(option.usage ?? {}),
    ...(aimed ? { subsequentActions: false } : {}) }, { configure: false }, {
    data: { ...(givenTargets ? { system: { targets: givenTargets } } : {}),
      flags: { [MODULE_ID]: { cost: option.free ? "free" : (option.cost ?? "reaction"), reaction: !option.cost, ...(option.reduce ? { reduceOnly: true } : {}),
      ...(payer ? { reactor: actor.uuid } : {}), ...(givenTargets ? { givenTargets: true } : {}), ...(option.flags ?? {}) } } }
  });
  if ( results && aimed ) activity.rollAttack({}, {}, { data: { system: { origin: results.message?.id, targets: aimed } } });
  // §24: Parry — the activity's roll (a heal in the data, which the engine does not apply: `reduceOnly`) is the amount removed
  // from the attack's damage. dnd5e rolls it by itself on use (heal.mjs:60); we wait for it a little.
  // Heroes of Faerun F5 brick 1: a spell cast with a slot whose reduction the Core rolls (Backlash), then its follow-up question.
  let reduce = (results && option.reduceFormula) ? Math.max(0, await rollInClear(actor, option.reduceFormula, "DND5ECOMBAT.Reduction", option.name)) : 0;
  if ( results && option.then ) await slotFollowUp(actor, option, target);
  if ( results && option.reduce && !option.reduceFormula ) {
    const usage = results.message?.id;
    for ( let waited = 0; usage && !reduce && (waited < 8000); waited += 200 ) {
      const roll = game.messages.contents.findLast(m => ["healing", "damage"].includes(m.type) && (m._source.system?.origin === usage));
      reduce = Math.max(0, (roll?.rolls ?? []).reduce((sum, r) => sum + (r.total ?? 0), 0));
      if ( !reduce ) await new Promise(resolve => setTimeout(resolve, 200));
    }
    // §31: the bonus the rule adds to the data's roll (Stone's Endurance: + Constitution).
    if ( reduce && option.reduceBonus ) {
      try { reduce += Number(Roll.safeEval(Roll.replaceFormulaData(option.reduceBonus, actor.getRollData()))) || 0; }
      catch(err) { logQuiet(err); /* unreadable formula: the roll alone */ }
    }
  }
  // §33: Cutting Words — the die subtracted from the attack roll (runtime/engine/reactions.mjs adds it to the AC to judge again);
  // §36: Cosmic Omen, Weal — the die added to the ally's attack roll.
  // Arcana lot 9 (6b): with a summon reacting for its summoner, the dice are the summoner's (Intercept Attack: its Proficiency
  // Bonus).
  const roller = payer ?? actor;
  const penalty = (results && option.penalty) ? await rollInClear(roller, option.penalty, "DND5ECOMBAT.Penalite", option.name) : 0;
  const bonus = (results && option.bonus) ? await rollInClear(roller, option.bonus, "DND5ECOMBAT.Bonus", option.name) : 0;
  // §66: counterspell in the manner of 2014 (`counter`) — the one who counters makes its check, here, with its dice; the gate
  // (runtime/engine/gates.mjs) reads the answer instead of waiting for a save from the caster.
  const counter = (results && (castLevel !== null)) ? await resolveCounter(actor, activity.item, castLevel) : null;
  return results ? { counter, reduce, reduceTypes: option.damageTypes ?? null, penalty, bonus, disadvantage: option.disadvantage === true,
    grantsAdvantage: option.grantsAdvantage === true, rerollKeep: (option.rerollKeep === "lower") ? "lower" : null, used: option.activity, name: option.name, message: results.message?.id ?? null, halve: option.halve === true,
    resist: option.resist === true, resistEffect: option.resistEffect ?? null, resistType: option.resistType ?? null,
    uncrit: option.uncrit === true, miss: option.miss === true, missIfSourceFails: option.missIfSourceFails === true, deflect: option.deflect === true,
    withdraw: Number(option.withdraw) || null, strike: ["ranged", "melee"].includes(option.strike) ? option.strike : null, reroll: option.reroll === true, absorb: option.absorb === true, interpose: option.interpose === true,
    endCondition: option.endCondition === true, cancel: option.cancel === true,
    cancelForSelf: option.cancelForSelf ? { ifSourceFails: option.cancelForSelf.ifSourceFails === true } : null, intercept: option.intercept === true, redirect: option.redirect === true,
    // Arcana bench C6: Curving Shot's new attack (runtime/engine/reactions.mjs reads `answer.retarget`; the answer used to leave it out).
    retarget: option.retarget ? { within: option.retarget.within, units: option.retarget.units } : null,
    inspire: option.inspire ? { within: option.inspire.within, units: option.inspire.units, perceives: option.inspire.perceives === true } : null,
    explode: (typeof option.explode === "string") ? option.explode : null } : null;
}

/** Arcana lot 9 (6b): was this actor summoned by the actor of that uuid (`flags.dnd5e.summon.origin`: an item of the summoner)? */
export function summonedBy(actor, summonerUuid) {
  const item = summonItemOfActor(actor);
  return !!item?.actor && (item.actor.uuid === summonerUuid) && (item.actor !== actor);
}

/** §88: spends what the activity consumes in item uses (Riposte: a superiority die), without using it. */
export async function payWithoutUse(activity) {
  for ( const t of activity.consumption?.targets ?? [] ) {
    if ( t.type !== "itemUses" ) continue;
    const item = t.target ? activity.actor?.items.get(t.target) : activity.item;
    if ( !item?.system.uses?.max ) continue;
    const cost = Number(t.value) || 1;
    await spendItemUses(item, cost);
  }
}

/** §88: the formula of the activity's first damage part, read with the actor's data ("@scale…die" → "1d8"). */
function riderFormula(activity) {
  const part = activity?.damage?.parts?.[0];
  if ( !part ) return null;
  const raw = part.custom?.enabled ? part.custom.formula : (part.number && part.denomination ? `${part.number}d${part.denomination}` : null);
  return raw ? Roll.replaceFormulaData(raw, activity.getRollData?.() ?? activity.actor?.getRollData() ?? {}) : null;
}

/** A Reaction die rolled openly (its card in the chat); its total, 0 if the formula is unreadable. */
export async function rollInClear(actor, formula, flavorKey, item) {
  try {
    const roll = await new Roll(formula, actor.getRollData()).evaluate();
    await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }), flavor: game.i18n.format(flavorKey, { item }) });
    return roll.total;
  } catch(err) {
    console.warn(`${MODULE_ID} | ${item}: unreadable die`, err);
    return 0;
  }
}

/**
 * Current AC of a token, as the system describes it on an attack message (targets-field.mjs:38).
 * §624: `sheet` — the sheet's AC even under the Total Cover status: the verdict judged this target through a cover condition
 * ("No cover" stacked on it, or a forced attack) and keeps its own cover bonus.
 */
export async function currentAc(tokenUuid, { sheet=false }={}) {
  const actor = (await fromUuid(tokenUuid))?.actor;
  if ( !actor ) return null;
  return (!sheet && actor.statuses.has("coverTotal")) ? null : actor.system.attributes?.ac?.value ?? null;
}
