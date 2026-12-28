/**
 * Concentration. dnd5e 6.0.3 en gère déjà l'essentiel (vérifié dans la source) :
 *  - début de concentration à l'utilisation, remplacement de la précédente (activity/mixin.mjs:500)
 *  - à la perte de PV, carte `type: "prompt"` chuchotée aux propriétaires, avec un bouton de
 *    sauvegarde de concentration au bon DD (data/actor/templates/attributes.mjs:699-703,
 *    documents/actor/actor.mjs:1184-1199, DD par getConcentrationDC : actor.mjs:551)
 *  - sur la carte d'une sauvegarde ratée, bouton « Rompre la concentration »
 *    (data/chat-message/save-message-data.mjs:162-167)
 *  - état mort ou neutralisé : carte proposant de mettre fin à la concentration
 *    (documents/active-effect.mjs:964-969, actor.mjs:1205-1216)
 *  - fin de concentration : l'effet est supprimé, et avec lui les effets posés sur les cibles
 *    (`flags.dnd5e.dependentOn`, active-effect.mjs:836-860)
 * Ce que le système ne fait pas : cliquer. Le moteur n'ajoute donc aucune règle, il déclenche
 * les mêmes appels publics que ces boutons. Seul manque réel : les régions d'un sort à
 * concentration ne sont pas retirées (une région ne peut pas être un « dépendant » du système).
 * Le moteur les retire à la SUPPRESSION de l'effet de concentration, vue par tous les clients —
 * pas sur `dnd5e.endConcentration`, hook local émis sur le seul client qui a mis fin (actor.mjs,
 * `Hooks.callAll` en fin d'`endConcentration`) : un joueur qui y met fin lui-même laissait la zone.
 * Le réglage « Désactiver le suivi de la concentration » coupe tout cela à la source : sans
 * carte native, le moteur n'a rien à déclencher.
 */

import { MODULE_ID } from "../../constants.mjs";
import { fromTrusted } from "../../core/engine/requests.mjs";
import { chooseRoller } from "../../core/rolls/roller.mjs";
import { closeRollDialogAfter, inLine, rollInWindow, timedWait } from "../table/dialogs.mjs";
import { contentOf, identifierOf } from "../content/content.mjs";
import { originItemOf } from "../engine/facts.mjs";
import { asksEmptyConcentration, concentrationRuleOf, keepsAllConcentration } from "../../core/spells/concentration.mjs";
import { spellSchoolOf } from "../items/scrolls.mjs";

/** §141 : la requête « sauvegarde de concentration » envoyée au joueur connecté ; sa réponse. */
export const CONCENTRATION_QUERY = `${MODULE_ID}.concentration`;
export const CONCENTRATION_TIMEOUT = 40000;   // la fenêtre du jet est bornée par adapter/table/dialogs.mjs

/**
 * Relevé des trous (2026-10-22) : l'item du porteur qui le dispense du jet de concentration après des dégâts (clé `keepsConcentration`,
 * Chasseur implacable), quand TOUTE sa concentration vient des items qu'il nomme ; null sinon. Une concentration sur un autre sort
 * garde son jet (il vaut pour toutes : dnd5e en demande un seul).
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

/** §494 (B14) : la règle de concentration que portent les items de l'acteur (`concentration: { limit, loseAll }`), ou null. */
export function concentrationRuleFor(actor) {
  return concentrationRuleOf(Array.from(actor?.items ?? []).map(i => contentOf(i).entry));
}

/**
 * §494 (B14) : « si elle perd sa concentration, elle les perd toutes » — après la rupture, ce qui en reste (un module qui aurait refusé
 * la fin d'une d'elles par `dnd5e.preEndConcentration`) est retiré sans passer par ce hook. Rend les effets retirés.
 */
export async function loseRemainingConcentration(actor) {
  const left = Array.from(actor?.concentration?.effects ?? []).filter(e => !e.isDeleted);
  if ( !left.length ) return [];
  await actor.deleteEmbeddedDocuments("ActiveEffect", left.map(e => e.id)).catch(err => {
    if ( !/does not exist/i.test(String(err?.message ?? err)) ) throw err;
  });
  return left;
}

/** Le nom du sort que tenait un effet de concentration (l'item d'origine, sinon l'effet). */
export function concentrationLabel(effect) {
  const item = effect?.getFlag?.("dnd5e", "item");
  return item?.data?.name ?? effect?.parent?.items?.get?.(item?.id)?.name ?? effect?.name ?? "?";
}

/** Le joueur connecté qui doit lancer pour cet acteur, ou null si c'est au moteur. */
export function rollerFor(actor) {
  return chooseRoller(game.users.map(u => ({
    id: u.id, active: u.active, isGM: u.isGM, owner: actor.testUserPermission(u, "OWNER")
  })));
}

/**
 * @param {ChatMessage} message  Message de type "prompt".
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

/** Même appel que le bouton de la carte (enrichers.mjs:878-897), sans dialogue. #363: `ask`, in its roll window. */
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
 * §141 : côté joueur — la fenêtre du jet de concentration s'ouvre sur SON écran, comme les sauvegardes demandées par le moteur
 * (adapter/rolls/saves.mjs, `handleSaveQuery`) ; ce sont ses dés. Au bout du délai, la fenêtre se ferme et le jet part seul. Rend true si le
 * jet est fait (la carte de demande est alors retirée par le MJ actif, `concentrationPrompt`), false sinon : la carte reste.
 * @param {{actor: string, dc: number, ability?: string, prompt: string}} payload
 */
export async function handleConcentrationQuery({ actor: actorUuid, dc, ability=null, prompt }, { user=null }={}) {
  // §472 : seul le MJ envoie cette requête dans le jeu ; d'un joueur, elle tombe (refus de sécurité, non forçable).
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
  // §401 : à son tour dans la file des fenêtres de ce poste.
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
 * @param {ChatMessage} message  Message de type "save".
 * @returns {{actor: Actor, failed: boolean, prompt: string|null}|null}  null si ce n'est pas une sauvegarde de concentration.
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

/** Même effet que le bouton « Rompre la concentration » de la carte de sauvegarde. */
const breaking = new Map();

export async function breakConcentration(actor, saveMessage) {
  // §303 : une rupture à la fois par créature — deux chemins (carte « fin », sauvegarde ratée, fin sur Neutralisé) arrivaient ensemble.
  const key = actor?.uuid ?? "";
  const previous = breaking.get(key) ?? Promise.resolve();
  const run = previous.catch(() => {}).then(() => endNow(actor, saveMessage));   // silent: chaining only, the previous step reports its own failure
  breaking.set(key, run);
  try { return await run; } finally { if ( breaking.get(key) === run ) breaking.delete(key); }
}

async function endNow(actor, saveMessage) {
  // Le lanceur tombé à 0 PV : sa concentration peut partir par un autre chemin au même moment (vu le 2026-10-12 : « ActiveEffect …
  // does not exist! ») — elle est terminée, c'est ce qu'on voulait.
  // §303 : déjà terminée par l'autre chemin (la carte « fin » de dnd5e et la sauvegarde ratée des mêmes dégâts) — rien à retirer, pas
  // d'erreur « does not exist » dans la console.
  if ( !actor?.concentration?.effects?.size ) return [];
  const ended = await actor.endConcentration().catch(err => {
    if ( /does not exist/i.test(String(err?.message ?? err)) ) return [];
    throw err;
  });
  if ( ended?.length && saveMessage ) await saveMessage.update({ "system.outcome": "broken" });
  return ended ?? [];
}

/** L'effet de concentration ouvert par un message d'utilisation, ou null. */
export function concentrationEffectOf(usageMessage) {
  const id = usageMessage?.system?.concentration;
  return id ? usageMessage.getAssociatedActor?.()?.effects.get(id) ?? null : null;
}

/** Rattache une région à l'effet de concentration qui la maintient. */
export async function tieRegionToConcentration(region, effect) {
  await region.setFlag(MODULE_ID, "concentration", effect.uuid);
}

/** L'effet est-il une concentration (état spécial du cœur, que dnd5e pose : actor.mjs:258, active-effect.mjs:927) ? */
export function isConcentrationEffect(effect) {
  return !!effect?.statuses?.has(CONFIG.specialStatusEffects.CONCENTRATING);
}

/**
 * Une concentration désactivée (bascule de la fiche ou du HUD) n'est plus une concentration pour dnd5e
 * (`actor.concentration.effects` ne compte que les effets actifs), mais elle ne tombe pas : ses zones, ses
 * invocations et ses effets dépendants (`flags.dnd5e.dependentOn`, retirés à la seule suppression) restent.
 * Vu le 2026-09-25 : Rayon de lune « arrêté » par la bascule, zone restée sur la scène.
 * @param {ActiveEffect} effect
 * @param {object} changes  Différentiel de `updateActiveEffect`.
 */
export function concentrationDisabled(effect, changes) {
  return isConcentrationEffect(effect) && (changes?.disabled === true);
}

/** Retire les régions maintenues par un effet de concentration qui vient de tomber. */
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
export const EMPTY_CONCENTRATION_TIMEOUT = 40000;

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
export async function handleEmptyConcentrationQuery({ actor: actorUuid, spell="" }={}, { user=null }={}) {
  if ( !fromTrusted(user) ) { console.warn(`${MODULE_ID} | emptyConcentration query from ${user.name} refused: only a GM sends it`); return false; }
  const actor = await fromUuid(actorUuid);
  return actor ? askEmptyConcentration(actor, spell) : false;
}
