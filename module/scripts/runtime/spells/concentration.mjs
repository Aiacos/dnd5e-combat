import {
  rollerFor, readConcentrationPrompt, concentrationKeptBy, rollConcentration, readConcentrationSave, breakConcentration, removeRegionsOf,
  isConcentrationEffect, concentrationDisabled, CONCENTRATION_QUERY, CONCENTRATION_TIMEOUT, handleConcentrationQuery,
  concentrationRuleFor, loseRemainingConcentration, concentrationLabel, concentrationOfDependent, concentrationHoldsNothing,
  askEmptyConcentration, handleEmptyConcentrationQuery, EMPTY_CONCENTRATION_QUERY, EMPTY_CONCENTRATION_TIMEOUT
} from "../../adapter/spells/concentration.mjs";
import { tieSummonToConcentration, removeSummonsOf, joinSummonerCombat, summonItemOf, makeSummonHostile } from "../../adapter/summons/summons.mjs";
import { wakeSummon } from "../../adapter/summons/wake.mjs";

import { MODULE_ID } from "../../constants.mjs";
import { expiresByItself } from "../../adapter/effects/traces.mjs";
import { route } from "../router.mjs";
import { arriving } from "../summons/arrival.mjs";
import { log, notice, sleep, tokenOfActor, waitForDice } from "../shared.mjs";
import { queryPlayer, waitLabel } from "../../adapter/table/player-wait.mjs";
import { offerRollBonus, offerOthersRollBonus, othersMayHelp, d20Context } from "../../adapter/characters/inspiration.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { gmSaveWindow } from "../../core/engine/auto-roll.mjs";
import { savesAutoNpc } from "../engine/auto-roll.mjs";

/**
 * §494 (brique B14) : la concentration est perdue (jet raté, Neutralisé). dnd5e met fin à toutes (`endConcentration()`) ; une créature
 * qui déclare `concentration.loseAll` n'en garde aucune, même si un module a refusé la fin de l'une d'elles. Quand plusieurs sorts tombent
 * ensemble, toute la table le voit et l'entend (avis au-dessus du token, son « fin de sort »). Rend les effets retirés.
 */
async function loseConcentration(actor, saveMessage=null) {
  const ended = [...await breakConcentration(actor, saveMessage)];
  if ( concentrationRuleFor(actor)?.loseAll ) {
    const rest = await loseRemainingConcentration(actor);
    if ( rest.length ) log(`${actor.name}: loses all concentration, ${rest.length} more removed`);
    ended.push(...rest);
  }
  if ( ended.length > 1 ) {
    const spells = ended.map(concentrationLabel).join(", ");
    log(`${actor.name}: all ${ended.length} concentrations lost (${spells})`);
    const token = tokenOfActor(actor);
    if ( token ) notice(token, { key: "ConcentrationsPerdues", data: { name: actor.name, count: ended.length, spells } }, "refused",
      { all: true, action: "concentrationLost", outcome: "failure" });
  }
  return ended;
}

/** The time the core takes to slide a new card into its notifications: deleted before, `ChatLog##postNotification` throws. */
const CARD_SHOWN_MS = 500;

/** Deletes a request card the engine has served, once the core has finished showing it. */
async function dropPrompt(id) {
  await sleep(CARD_SHOWN_MS);
  await game.messages.get(id)?.delete();
}

/**
 * Le système vient de demander une sauvegarde de concentration, ou de proposer d'y mettre fin.
 * Pour un PJ dont le joueur est connecté : §141, la fenêtre du jet s'ouvre sur son écran (requête), ce sont ses dés ; sans réponse,
 * la carte native reste, à cliquer. Pour tous les autres, le moteur fait ce que ferait le clic du MJ.
 */
async function onPrompt(message) {
  const prompt = readConcentrationPrompt(message);
  if ( !prompt ) return;
  if ( prompt.kind === "end" ) {
    // Mort ou neutralisé : la règle ne prévoit aucun jet, la concentration tombe.
    const ended = await loseConcentration(prompt.actor);
    if ( ended.length ) log(`${prompt.actor.name}: Incapacitated, concentration ended`);
    await dropPrompt(message.id);
    return;
  }
  // §303 : les dégâts qui font tomber à 0 PV demandent aussi une sauvegarde ; la concentration tombe de toute façon (Inconscient, Mort) —
  // pas de jet, qui la rompait une seconde fois.
  const hp = prompt.actor.system?.attributes?.hp?.value;
  if ( (Number.isFinite(hp) && (hp <= 0)) || prompt.actor.statuses?.has("dead") ) {
    log(`${prompt.actor.name}: at 0 HP, no concentration saving throw (it ends anyway)`);
    await dropPrompt(message.id);
    return;
  }
  // Relevé des trous : « subir des dégâts ne peut pas rompre votre concentration sur la Marque du chasseur » (Chasseur implacable).
  const kept = concentrationKeptBy(prompt.actor);
  if ( kept ) {
    log(`${prompt.actor.name}: ${kept.name}, concentration kept without a saving throw`);
    await dropPrompt(message.id);
    return;
  }
  const userId = rollerFor(prompt.actor);
  if ( userId ) {
    log(`${prompt.actor.name}: concentration saving throw DC ${prompt.dc}, asked to the player`);
    try {
      await queryPlayer(game.users.get(userId), CONCENTRATION_QUERY, { actor: prompt.actor.uuid, dc: prompt.dc, ability: prompt.ability ?? null,
        prompt: message.id }, { timeout: CONCENTRATION_TIMEOUT, actor: prompt.actor, label: waitLabel("Concentration", { dc: prompt.dc }) });
    } catch(err) {
      console.warn(`${MODULE_ID} | concentration of ${prompt.actor.name}: no answer from the player, the card stays`, err);
    }
    return;
  }
  log(`${prompt.actor.name}: concentration saving throw DC ${prompt.dc}`);
  const ask = gmSaveWindow({ ask: !savesAutoNpc() });
  const rolls = await rollConcentration(prompt, message.id, { ask });
  if ( ask && !rolls?.length && !prompt.actor.concentration?.effects?.size ) await dropPrompt(message.id);   // #363: ended behind the window
}

/** Une sauvegarde de concentration ratée rompt la concentration, quel que soit celui qui l'a lancée. */
async function onSave(message) {
  const save = readConcentrationSave(message);
  if ( !save ) return;
  await waitForDice(message);
  // Arcana lot 5 (F5): a die, or a success, the creature may add after the failed save (Ring of Dedicated Focus, Scholar's Anchoring
  // Bangle) — only when one of its items declares `rollBonus.on: ["concentration"]`. Still failed: a creature nearby that declares the
  // same kind with `others` may help (Shared Resilience, opt-in like the own offer).
  if ( save.failed && Number.isFinite(save.total) && Number.isFinite(save.dc) ) {
    const context = { kind: "concentration", what: game.i18n.localize("DND5ECOMBAT.RollBonus.Concentration"), needed: save.dc, ...d20Context(save.roll) };
    let added = 0;
    if ( save.actor.items.some(i => contentOf(i).entry?.rollBonus?.on?.includes("concentration")) ) {
      added = await offerRollBonus(save.actor, { ...context, total: save.total });
    }
    if ( ((save.total + added) < save.dc) && othersMayHelp(save.actor, "concentration") ) {
      const helped = await offerOthersRollBonus(save.actor, { ...context, total: save.total + added });
      if ( helped ) added += helped;
    }
    if ( (save.total + added) >= save.dc ) {
      log(`${save.actor.name}: concentration saving throw ${save.total} + ${added} = ${save.total + added}, concentration maintained`);
      if ( save.prompt ) await dropPrompt(save.prompt);
      return;
    }
  }
  if ( save.failed ) {
    const ended = await loseConcentration(save.actor, message);
    log(`${save.actor.name}: concentration saving throw failed${ended.length ? `, ${ended.map(e => e.name).join(", ")} ended` : ""}`);
  } else log(`${save.actor.name}: concentration maintained`);
  // La carte de demande que le moteur a servie lui-même n'a plus d'objet.
  if ( save.prompt ) await dropPrompt(save.prompt);
}

/** §627: the concentrations whose question is pending or open (one question each, however many effects go together). */
const emptyAsked = new Set();
/** §627: several effects of one spell go together (a batch, one per target): the count is read once they are all gone. */
const EMPTY_SETTLE_MS = 400;

/**
 * §627: the last effect a concentration sustained has been removed (by hand, a repeated save, a death): its caster — the connected
 * player, otherwise the GM — is asked whether to end it. No answer: it stays, as dnd5e leaves it.
 * @param {ActiveEffect} concentration
 */
async function onEmptied(concentration) {
  const uuid = concentration.uuid;
  if ( emptyAsked.has(uuid) ) return;
  emptyAsked.add(uuid);
  try {
    await sleep(EMPTY_SETTLE_MS);
    const actor = concentration.parent;
    const alive = () => !!actor?.effects?.has(concentration.id);
    if ( !alive() || !concentrationHoldsNothing(concentration) ) return;
    const spell = concentrationLabel(concentration);
    log(`${actor.name}: concentration on ${spell} sustains nothing any more, asking whether to end it`);
    const userId = rollerFor(actor);
    let end = false;
    if ( userId ) {
      end = await queryPlayer(game.users.get(userId), EMPTY_CONCENTRATION_QUERY, { actor: actor.uuid, spell },
        { timeout: EMPTY_CONCENTRATION_TIMEOUT, actor, label: waitLabel("ConcentrationVide", { spell }) }).catch(err => {
        console.warn(`${MODULE_ID} | empty concentration of ${actor.name}: no answer from the player, it is kept`, err);
        return false;
      });
    } else end = await askEmptyConcentration(actor, spell);
    if ( !end || !alive() ) { log(`${actor.name}: concentration on ${spell} kept`); return; }
    await actor.endConcentration(concentration);
    log(`${actor.name}: concentration on ${spell} ended (nothing left to sustain)`);
    const token = tokenOfActor(actor);
    if ( token ) notice(token, spell, "effectOff", { all: true, action: "spellEnds", outcome: "success" });
  } finally { emptyAsked.delete(uuid); }
}

export function registerConcentration() {
  CONFIG.queries[CONCENTRATION_QUERY] = handleConcentrationQuery;   // sur tous les clients : c'est le joueur qui répond
  CONFIG.queries[EMPTY_CONCENTRATION_QUERY] = handleEmptyConcentrationQuery;   // §627, on every client: the player answers
  route("createChatMessage", message => {
    if ( message.type === "prompt" ) return onPrompt(message);
    if ( message.type === "save" ) return onSave(message);
  }, { executor: true, label: "concentration: processing interrupted" });

  // Fin de concentration, quelle qu'en soit la cause (bouton du joueur, nouveau sort à concentration,
  // sauvegarde ratée, mort, effet supprimé à la main) : la suppression de l'effet est vue par tous les
  // clients, le MJ actif retire les zones. Pas `dnd5e.endConcentration` : hook local au client qui a mis fin.
  route("deleteActiveEffect", async effect => {
    // §627: an effect the concentration sustained goes; if it was the last, its caster is asked (not awaited: a window may stay open).
    const sustaining = concentrationOfDependent(effect);
    if ( sustaining ) onEmptied(sustaining).catch(err => console.error(`${MODULE_ID} | empty concentration`, err));
    if ( !isConcentrationEffect(effect) ) return;
    const removed = await removeRegionsOf(effect.uuid);
    if ( removed ) log(`${effect.parent?.name ?? "?"}: ${removed} area(s) removed with concentration`);
    // §16.13 : les créatures invoquées que la concentration maintenait disparaissent avec elle.
    const gone = await removeSummonsOf(effect.uuid);
    if ( gone ) log(`${effect.parent?.name ?? "?"}: ${gone} summoned creature(s) removed with concentration`);
    // §16.41 : la trace d'un sort à concentration (Lame de feu).
    const actor = effect.parent;
    // §554: an expired trace out of combat is being deleted by dnd5e at the same moment.
    const traces = (actor?.effects ?? []).filter(e => (e.getFlag("dnd5e-combat", "traceConcentration") === effect.uuid) && !expiresByItself(e)).map(e => e.id);
    if ( traces.length ) {
      // Déjà retirée ailleurs entre-temps (à la main, par un scénario) : rien à dire.
      const still = traces.filter(id => actor.effects.has(id));
      if ( still.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", still).catch(() => {});   // silent: may already be deleted (another client, a cascade)
      log(`${actor.name}: trace removed with concentration`);
    }
  }, { executor: true, label: "concentration: areas not removed" });
  // Désactiver la concentration, c'est y mettre fin : l'effet est supprimé, la route ci-dessus fait le reste (et dnd5e
  // retire les effets dépendants). `endConcentration` ne le trouverait plus : il ne voit que les effets actifs.
  route("updateActiveEffect", async (effect, changes) => {
    if ( !concentrationDisabled(effect, changes) ) return;
    log(`${effect.parent?.name ?? "?"}: concentration disabled (${effect.name}), ending it`);
    await effect.delete();
  }, { executor: true, label: "concentration disabled: not ended" });
  // §16.13 : une créature invoquée (activité « summon » de dnd5e) est rattachée à la concentration de son invocateur,
  // et entre au combat selon le contenu de l'item.
  route("createToken", arriving(async tokenDoc => {
    const item = summonItemOf(tokenDoc);
    if ( !item ) return;
    // O8f (§349) : une invocation hostile (Le Crâne, Parchemin d'invocation de titan).
    if ( await makeSummonHostile(tokenDoc) ) log(`${tokenDoc.name}: summoned by ${item.name}, hostile to everyone`);
    // Heroes of Faerun F3: a creature that arrives Unconscious until wound up is awake once summoned (`summon.wakes`).
    const woken = await wakeSummon(tokenDoc);
    if ( woken.length ) log(`${tokenDoc.name}: summoned awake (${woken.join(", ")} switched off)`);
    const effect = await tieSummonToConcentration(tokenDoc);
    if ( effect ) log(`${tokenDoc.name}: sustained by ${item.actor?.name}'s concentration (${item.name})`);
    const combatant = await joinSummonerCombat(tokenDoc);
    if ( combatant ) log(`${tokenDoc.name}: in combat (initiative ${combatant.initiative ?? "to roll"})`);
  }), { executor: true, label: "summon: creature not attached" });
}
