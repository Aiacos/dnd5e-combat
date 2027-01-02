/**
 * Concentration. dnd5e 6.0.3 already handles most of it (verified in the source):
 *  - concentration starts on use, replacing the previous one (activity/mixin.mjs:500)
 *  - on HP loss, a `type: "prompt"` card whispered to the owners, with a concentration
 *    save button at the right DC (data/actor/templates/attributes.mjs:699-703,
 *    documents/actor/actor.mjs:1184-1199, DC from getConcentrationDC: actor.mjs:551)
 *  - on the card of a failed save, a "Break concentration" button
 *    (data/chat-message/save-message-data.mjs:162-167)
 *  - dead or incapacitated condition: a card offering to end concentration
 *    (documents/active-effect.mjs:964-969, actor.mjs:1205-1216)
 *  - end of concentration: the effect is deleted, and with it the effects placed on the targets
 *    (`flags.dnd5e.dependentOn`, active-effect.mjs:836-860)
 * What the system does not do: click. The engine therefore adds no rule, it triggers
 * the same public calls as those buttons. The only real gap: the regions of a concentration
 * spell are not removed (a region cannot be a system "dependent").
 * The engine removes them on the DELETION of the concentration effect, seen by all clients —
 * not on `dnd5e.endConcentration`, a local hook emitted only on the client that ended it (actor.mjs,
 * `Hooks.callAll` at the end of `endConcentration`): a player who ended it themselves left the area behind.
 * The "Disable concentration tracking" setting cuts all this at the source: without the
 * native card, the engine has nothing to trigger.
 */

import { MODULE_ID } from "../../constants.mjs";
import { fromTrusted } from "../../core/engine/requests.mjs";
import { chooseRoller } from "../../core/rolls/roller.mjs";
import { closeRollDialogAfter, inLine, rollInWindow, timedWait } from "../table/dialogs.mjs";
import { lateAnswer } from "../table/player-wait.mjs";
import { contentOf, identifierOf } from "../content/content.mjs";
import { originItemOf } from "../engine/facts.mjs";
import { asksEmptyConcentration, concentrationRuleOf, keepsAllConcentration } from "../../core/spells/concentration.mjs";
import { spellSchoolOf } from "../items/scrolls.mjs";

/** §141: the "concentration save" request sent to the connected player; its answer. */
export const CONCENTRATION_QUERY = `${MODULE_ID}.concentration`;
export const CONCENTRATION_TIMEOUT = 40000;   // the roll's window is bounded by adapter/table/dialogs.mjs

/**
 * Gap survey (2026-10-22): the bearer's item that exempts them from the concentration check after damage (key `keepsConcentration`,
 * Relentless Hunter), when ALL their concentration comes from the items it names; null otherwise. A concentration on another spell
 * keeps its check (it counts for all: dnd5e asks for just one).
 */
export function concentrationKeptBy(actor) {
  const effects = Array.from(actor?.concentration?.effects ?? []);
  if ( !effects.length ) return null;
  // Arcana lot 5 (F5): with the spell school of each, for `keepsConcentration: true | { school }` (core/spells/concentration.mjs).
  const sources = effects.map(e => {
    const item = originItemOf(e);
    return { id: identifierOf(item ?? {}).id, school: (item?.type === "spell") ? spellSchoolOf(item) : null };
  });
  return actor.items.find(i => keepsAllConcentration(contentOf(i).entry?.keepsConcentration, sources)) ?? null;
}

/** §494 (B14): the concentration rule carried by the actor's items (`concentration: { limit, loseAll }`), or null. */
export function concentrationRuleFor(actor) {
  return concentrationRuleOf(Array.from(actor?.items ?? []).map(i => contentOf(i).entry));
}

/**
 * §494 (B14): "if it loses concentration, it loses them all" — after the break, what remains of them (a module that would
 * have refused the end of one of them via `dnd5e.preEndConcentration`) is removed without going through that hook. Returns the
 * removed effects.
 */
export async function loseRemainingConcentration(actor) {
  const left = Array.from(actor?.concentration?.effects ?? []).filter(e => !e.isDeleted);
  if ( !left.length ) return [];
  await actor.deleteEmbeddedDocuments("ActiveEffect", left.map(e => e.id)).catch(err => {
    if ( !/does not exist/i.test(String(err?.message ?? err)) ) throw err;
  });
  return left;
}

/** The name of the spell a concentration effect held (the original item, otherwise the effect). */
export function concentrationLabel(effect) {
  const item = effect?.getFlag?.("dnd5e", "item");
  return item?.data?.name ?? effect?.parent?.items?.get?.(item?.id)?.name ?? effect?.name ?? "?";
}

/** The connected player who must roll for this actor, or null if it is up to the engine. */
export function rollerFor(actor) {
  return chooseRoller(game.users.map(u => ({
    id: u.id, active: u.active, isGM: u.isGM, owner: actor.testUserPermission(u, "OWNER")
  })));
}

/**
 * @param {ChatMessage} message  Message of type "prompt".
 * @returns {{kind: "roll"|"end", actor: Actor, dc?: number, ability?: string}|null}
 */
export function readConcentrationPrompt(message) {
  const buttons = message.system?.buttons ?? [];
  const actor = message.getAssociatedActor?.();
  if ( !actor ) return null;
  const roll = buttons.find(b => b.type === "concentration");
  if ( roll ) return { kind: "roll", actor, dc: roll.dc ?? 10, ability: roll.ability };
  if ( buttons.some(b => b.type === "endConcentration") ) return { kind: "end", actor };
  return null;
}

/** Same call as the card's button (enrichers.mjs:878-897), without a dialog. #363: `ask`, in its roll window. */
export async function rollConcentration({ actor, dc, ability }, promptId, { ask=false }={}) {
  const roll = configure => {
    const config = { target: dc };
    if ( ability ) config.ability = ability;
    return actor.rollConcentration(config, { configure }, {
      data: { flags: { [MODULE_ID]: { concentrationPrompt: promptId } } }
    });
  };
  // #363: the concentration may end while the window waits (another hit, 0 HP): no saving throw is due any more.
  return ask ? rollInWindow(actor, configure => (actor.concentration?.effects?.size ? roll(configure) : null)) : roll(false);
}

/**
 * §141: player side — the window of the Concentration roll opens on THEIR screen, like the saves requested by the engine
 * (adapter/rolls/saves.mjs, `handleSaveQuery`); these are their dice. At the end of the delay, the window closes and the roll
 * leaves alone. Returns true if the roll is made (the request card is then removed by the active GM, `concentrationPrompt`),
 * false otherwise: the card stays.
 * @param {{actor: string, dc: number, ability?: string, prompt: string}} payload
 */
export async function handleConcentrationQuery({ actor: actorUuid, dc, ability=null, prompt }, { user=null }={}) {
  // §472: only the GM sends this request in play; from a player, it drops (security refusal, not forceable).
  if ( !fromTrusted(user) ) { console.warn(`${MODULE_ID} | concentration query from ${user.name} refused: only a GM sends it`); return false; }
  const actor = await fromUuid(actorUuid);
  if ( !actor ) return false;
  ui.notifications.info(game.i18n.format("DND5ECOMBAT.DemandeConcentrationJoueur", { name: actor.name, dc }));
  let timedOut = false;
  const args = () => {
    const config = { target: dc };
    if ( ability ) config.ability = ability;
    return [config, { data: { flags: { [MODULE_ID]: { concentrationPrompt: prompt } } } }];
  };
  // §401: in its turn in the queue of this client's windows.
  let rolls = await inLine(async () => {
    const cancel = closeRollDialogAfter(actor, () => { timedOut = true; }, null, { awaiting: "roll" });
    const [config, message] = args();
    try { return await actor.rollConcentration(config, { configure: true }, message); }
    finally { cancel(); }
  });
  if ( !rolls?.length && timedOut ) {
    const [again, againMessage] = args();
    rolls = await actor.rollConcentration(again, { configure: false }, againMessage);
  }
  return !!(Array.isArray(rolls) ? rolls.length : rolls);
}

/**
 * @param {ChatMessage} message  Message of type "save".
 * @returns {{actor: Actor, failed: boolean, prompt: string|null}|null}  null if it is not a concentration save.
 */
export function readConcentrationSave(message) {
  if ( message.system?.type !== "concentration" ) return null;
  const actor = message.getAssociatedActor?.();
  if ( !actor ) return null;
  const roll = message.rolls?.[0];
  return {
    actor,
    failed: message.rolls.some(r => r.isFailure) && !message.system.forceSuccess,
    prompt: message.getFlag(MODULE_ID, "concentrationPrompt") ?? null,
    // Arcana lot 5 (F5): what a die after the failed save needs (`rollBonus.on: ["concentration"]`).
    total: Number.isFinite(roll?.total) ? roll.total : null,
    dc: Number.isFinite(roll?.options?.target) ? roll.options.target : null,
    roll
  };
}

/** Same effect as the "Break concentration" button of the save card. */
const breaking = new Map();

export async function breakConcentration(actor, saveMessage) {
  // §303: one break at a time per creature — two paths ("end" card, failed save, end on Incapacitated) arrived together.
  const key = actor?.uuid ?? "";
  const previous = breaking.get(key) ?? Promise.resolve();
  const run = previous.catch(() => {}).then(() => endNow(actor, saveMessage));   // silent: chaining only, the previous step reports its own failure
  breaking.set(key, run);
  try { return await run; } finally { if ( breaking.get(key) === run ) breaking.delete(key); }
}

async function endNow(actor, saveMessage) {
  // The caster dropped to 0 HP: their concentration can go by another path at the same moment (seen on 2026-10-12:
  // "ActiveEffect … does not exist!") — it is ended, which is what we wanted.
  // §303: already ended by the other path (dnd5e's "end" card and the failed save from the same damage) — nothing to remove, no
  // "does not exist" error in the console.
  if ( !actor?.concentration?.effects?.size ) return [];
  const ended = await actor.endConcentration().catch(err => {
    if ( /does not exist/i.test(String(err?.message ?? err)) ) return [];
    throw err;
  });
  if ( ended?.length && saveMessage ) await saveMessage.update({ "system.outcome": "broken" });
  return ended ?? [];
}

/** The concentration effect opened by a usage message, or null. */
export function concentrationEffectOf(usageMessage) {
  const id = usageMessage?.system?.concentration;
  return id ? usageMessage.getAssociatedActor?.()?.effects.get(id) ?? null : null;
}

/** Attaches a region to the concentration effect that maintains it. */
export async function tieRegionToConcentration(region, effect) {
  await region.setFlag(MODULE_ID, "concentration", effect.uuid);
}

/** Is the effect a concentration (special core condition, which dnd5e places: actor.mjs:258, active-effect.mjs:927)? */
export function isConcentrationEffect(effect) {
  return !!effect?.statuses?.has(CONFIG.specialStatusEffects.CONCENTRATING);
}

/**
 * A disabled concentration (toggle on the sheet or HUD) is no longer a concentration for dnd5e
 * (`actor.concentration.effects` counts only active effects), but it does not fall: its areas,
 * summons and dependent effects (`flags.dnd5e.dependentOn`, removed only on deletion) remain.
 * Seen on 2026-09-25: Moonbeam "stopped" by the toggle, area left on the scene.
 * @param {ActiveEffect} effect
 * @param {object} changes  Diff of `updateActiveEffect`.
 */
export function concentrationDisabled(effect, changes) {
  return isConcentrationEffect(effect) && (changes?.disabled === true);
}

/** Removes the regions maintained by a concentration effect that has just fallen. */
export async function removeRegionsOf(effectUuid) {
  let removed = 0;
  for ( const scene of game.scenes ) {
    const ids = scene.regions.filter(r => r.getFlag(MODULE_ID, "concentration") === effectUuid).map(r => r.id);
    if ( !ids.length ) continue;
    await scene.deleteEmbeddedDocuments("Region", ids);
    removed += ids.length;
  }
  return removed;
}

/* -------------------------------------------- */
/*  §627: a concentration left with nothing      */
/* -------------------------------------------- */

/** §627: the question "end this concentration?" sent to the caster's connected player; the answer is true to end it. */
export const EMPTY_CONCENTRATION_QUERY = `${MODULE_ID}.emptyConcentration`;

/**
 * §627: the caster's concentration effect a removed effect depended on (`flags.dnd5e.dependentOn`, set by dnd5e's effect application
 * and by `placeItemEffect`), when it still exists; null otherwise (not a dependent, or the concentration is the one going).
 * @param {ActiveEffect} effect  The effect that has just been deleted.
 * @returns {ActiveEffect|null}
 */
export function concentrationOfDependent(effect) {
  const uuid = effect?.getFlag?.("dnd5e", "dependentOn");
  if ( !uuid || (typeof uuid !== "string") || (uuid.length <= 16) ) return null;
  const concentration = fromUuidSync(uuid, { strict: false });
  if ( !concentration || !isConcentrationEffect(concentration) || !concentration.parent?.effects?.has(concentration.id) ) return null;
  return concentration;
}

/**
 * §627: does this concentration sustain nothing any more, so that its caster is asked whether to end it? Counted: dnd5e's dependents
 * (effects, enchantments, granted items), the areas and summoned creatures the engine ties to it, the caster's traces.
 * @param {ActiveEffect} concentration
 * @returns {boolean}
 */
export function concentrationHoldsNothing(concentration) {
  const uuid = concentration.uuid;
  const item = originItemOf(concentration);
  const count = (list, test) => Array.from(list ?? []).filter(test).length;
  return asksEmptyConcentration({
    dependents: (concentration.getDependents?.() ?? []).length,
    regions: game.scenes.reduce((n, s) => n + count(s.regions, r => r.getFlag(MODULE_ID, "concentration") === uuid), 0),
    summons: game.scenes.reduce((n, s) => n + count(s.tokens, t => t.getFlag(MODULE_ID, "summonedBy") === uuid), 0),
    traces: count(concentration.parent?.effects, e => e.getFlag(MODULE_ID, "traceConcentration") === uuid),
    followUp: Array.from(item?.system?.activities ?? []).some(a => a.consumption?.spellSlot === false),
    expired: concentration.duration?.expired === true
  });
}

/**
 * §627: the window "nothing is sustained any more: end the concentration?", on this client. Without an answer in the delay of the
 * combat windows: it is kept (what dnd5e does by itself).
 * @returns {Promise<boolean>}  true: end it.
 */
export async function askEmptyConcentration(actor, spell) {
  const t = (key, data) => game.i18n.format(`DND5ECOMBAT.ConcentrationVide.${key}`, data ?? {});
  const esc = foundry.utils.escapeHTML;
  const answer = await timedWait({
    window: { title: t("Titre") },
    content: `<p>${t("Question", { name: esc(actor.name), spell: esc(spell) })}</p>`,
    buttons: [
      { action: "end", label: t("Finir"), icon: "fa-solid fa-xmark", default: true },
      { action: "keep", label: t("Garder"), icon: "fa-solid fa-hourglass-half" }
    ]
  }, { fallback: "keep", awaiting: { actor, kind: "choice" } });
  return answer === "end";
}

/** §627: on the player's client — the same window. Only a GM sends this query in play. */
export async function handleEmptyConcentrationQuery({ actor: actorUuid, spell="" }={}, { user=null, timeout=null }={}) {
  const late = lateAnswer(timeout);
  if ( !fromTrusted(user) ) { console.warn(`${MODULE_ID} | emptyConcentration query from ${user.name} refused: only a GM sends it`); return false; }
  const actor = await fromUuid(actorUuid);
  return !!actor && (await askEmptyConcentration(actor, spell)) && !late(spell);
}
