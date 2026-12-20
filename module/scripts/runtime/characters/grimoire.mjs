/**
 * §139 : le grimoire du Magicien — rituels et Restauration magique.
 *  - Rituel (`dnd5e.preUseActivity`, sur le client de celui qui lance) : hors combat, un sort qui a l'étiquette Rituel se lance sans
 *    emplacement (`consume.spellSlot: false`, documents/activity/mixin.mjs) quand il ne peut se lancer qu'en rituel (non préparé avec
 *    Savoir rituel, ou plus d'emplacement) ; préparé avec un emplacement, le joueur choisit — l'utilisation est suspendue puis relancée
 *    avec sa réponse, comme les portes (runtime/engine/gates.mjs).
 *  - Restauration magique (`dnd5e.restCompleted`, sur le client qui a lancé le Repos court) : le joueur désigne les emplacements à
 *    récupérer, niveau par niveau, dans la limite de la règle ; une utilisation de l'item est dépensée.
 */

import { MODULE_ID } from "../../constants.mjs";
import { recoveryBudget, recoverableLevels } from "../../core/characters/grimoire.mjs";
import { shortRestRegains, spentAfterShortRest } from "../../core/characters/rest-regain.mjs";
import { ritualModeOf, slotRecoveryOf } from "../../adapter/characters/grimoire.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { route } from "../router.mjs";
import { log, loc, notice } from "../shared.mjs";
import { spendItemUses } from "../../adapter/turn/uses.mjs";
import { contentOf, identifierOf } from "../../adapter/content/content.mjs";
import { comesFromItemEffect, originItemOf } from "../../adapter/engine/facts.mjs";
import { relaunchUse } from "../engine/relaunch.mjs";

const tokenOfActor = actor => actor?.getActiveTokens?.(false, true)?.[0] ?? null;

/**
 * En rituel : sans emplacement, au niveau du sort. La fenêtre d'utilisation reste ce que les réglages en font : un rituel qui invoque
 * (Appel de familier) y choisit sa forme.
 */
function asRitual(activity, usageConfig) {
  usageConfig.consume = { ...((usageConfig.consume && (typeof usageConfig.consume === "object")) ? usageConfig.consume : {}), spellSlot: false };
  usageConfig.scaling = 0;
  usageConfig[MODULE_ID] = { ...(usageConfig[MODULE_ID] ?? {}), ritual: "ritual" };
  notice(tokenOfActor(activity.actor), loc("Rituel.Lance", { item: activity.item.name }), "gain");
  log(`${activity.actor.name}: ${activity.item.name} cast as a Ritual (no spell slot, +10 minutes)`);
}

function onPreUse(activity, usageConfig, dialogConfig, messageConfig) {
  const ours = usageConfig?.[MODULE_ID] ?? {};
  // Heroes of Faerun F5, brick 6: a free cast (`freeCast`, registered before: Divine Intervention, Mind Magic) already costs no slot —
  // no Ritual question (it would cancel the cast and ask "Ritual or slot?").
  if ( (ours.ritual === "slot") || ours.freeCast ) return true;
  const mode = (ours.ritual === "ritual") ? "ritual" : ritualModeOf(activity);
  if ( mode === "none" ) return true;
  if ( mode === "ritual" ) {
    asRitual(activity, usageConfig);
    return true;
  }
  // Préparé, un emplacement reste : rituel ou emplacement, au joueur ; fermée sans choisir, rien n'est lancé.
  (async () => {
    const answer = await askChoice(activity.actor, {
      actor: activity.actor.uuid, item: activity.item.name, untimed: true,
      prompt: loc("Rituel.Question", { item: activity.item.name }),
      options: [{ id: "ritual", label: loc("Rituel.EnRituel") }, { id: "slot", label: loc("Rituel.AvecEmplacement") }]
    });
    if ( !answer ) return;
    const { subsequentActions, ...rest } = usageConfig;
    await relaunchUse(activity, { ...rest, [MODULE_ID]: { ...ours, ritual: answer.id } }, dialogConfig, messageConfig);
  })().catch(err => console.error(`${MODULE_ID} | ritual choice`, err));
  return false;
}

/**
 * C12-j : `regainOnShortRest` — les utilisations de ces items (identifiants) reviennent toutes au Repos court, ou le nombre que dit `{ item, uses }` (Source d'inspiration :
 * Inspiration bardique ; Éclat protecteur amélioré : Éclat protecteur), là où la donnée ne les rend qu'au Repos long.
 */
async function shortRestRegain(actor, result, config) {
  if ( (config?.type !== "short") || !actor?.isOwner ) return;
  const regains = shortRestRegains(Array.from(actor.items).map(i => contentOf(i).entry?.regainOnShortRest ?? []));
  if ( !regains.size ) return;
  for ( const item of actor.items ) {
    const regain = regains.get(identifierOf(item).id);
    if ( (regain === undefined) || !(Number(item.system?.uses?.spent) > 0) ) continue;
    const spent = spentAfterShortRest(item.system.uses.spent, regain);
    await item.update({ "system.uses.spent": spent });
    log(`${actor.name}: ${item.name} regained ${Number.isFinite(regain) ? regain : "all"} use(s) on a Short Rest (${spent} spent)`);
  }
}

/**
 * §402 : `fadesOnLongRest: [ids d'effets]` — à chaque Repos long, le porteur perd un de ces effets de l'item, le premier présent dans
 * l'ordre de la liste (Rappel à la vie, Résurrection : « le malus diminue de 1 à chaque Repos long » — quatre effets de −1).
 */
async function longRestFade(actor, result, config) {
  if ( (config?.type !== "long") || !actor?.isOwner ) return;
  const byItem = new Map();
  for ( const effect of actor.effects ) {
    const item = originItemOf(effect);
    const ids = item ? contentOf(item).entry?.fadesOnLongRest : null;
    const rank = ids?.findIndex(id => comesFromItemEffect(effect, id)) ?? -1;
    if ( rank < 0 ) continue;
    const best = byItem.get(item);
    if ( !best || (rank < best.rank) ) byItem.set(item, { effect, rank });
  }
  for ( const [item, { effect }] of byItem ) {
    const name = effect.name;
    await effect.delete();
    notice(tokenOfActor(actor), loc("Retour.Estompe", { item: item.name }), "gain");
    log(`${actor.name}: ${name} fades after a Long Rest (${item.name})`);
  }
}

async function onRestCompleted(actor, result, config) {
  if ( (config?.type !== "short") || !actor?.isOwner ) return;
  const recovery = slotRecoveryOf(actor);
  if ( !recovery ) return;
  const { item, rule, classLevel, counter } = recovery;
  const slots = foundry.utils.deepClone(recovery.slots);
  let budget = recoveryBudget(classLevel);
  const taken = [];
  for ( ;; ) {
    const levels = recoverableLevels(slots, budget, rule.maxLevel ?? 5);
    if ( !levels.length ) break;
    const answer = await askChoice(actor, {
      actor: actor.uuid, item: item.name, untimed: true,
      prompt: loc("Restauration.Question", { item: item.name, left: budget }),
      options: [...levels.map(level => ({ id: String(level), label: loc("Restauration.Niveau", { level }) })),
        { id: "done", label: loc(taken.length ? "Restauration.Fini" : "Restauration.Aucun") }]
    });
    const level = Number(answer?.id);
    if ( !level ) break;
    slots[level].value += 1;
    budget -= level;
    taken.push(level);
  }
  if ( !taken.length ) return;
  const updates = Object.fromEntries([...new Set(taken)].map(level => [`system.spells.spell${level}.value`, slots[level].value]));
  await actor.update(updates);
  // L'utilisation se dépense là où elle se compte : l'activité nommée par la règle (Ressourcement), sinon l'item.
  if ( counter === "activity" ) {
    const spent = Number(item.system.activities.get(rule.activity)?.uses?.spent) || 0;
    await item.update({ [`system.activities.${rule.activity}.uses.spent`]: spent + 1 });
  }
  else if ( counter === "item" ) await spendItemUses(item);
  // Lot F8-A: an item that gets a use back when ARCANE RECOVERY recovers slots (Bladesong), not for another recovery (Natural Recovery).
  for ( const other of (rule.class === "wizard") ? actor.items : [] ) {
    const back = contentOf(other).entry?.regainOnSlotRecovery;
    const spent = Number(other.system?.uses?.spent) || 0;
    if ( back && (spent > 0) ) {
      await other.update({ "system.uses.spent": Math.max(0, spent - back) });
      log(`${actor.name}: ${other.name} regains ${back} use(s) with the slots recovered`);
    }
  }
  const text = loc("Restauration.Faite", { item: item.name, levels: taken.sort((a, b) => a - b).join(", ") });
  notice(tokenOfActor(actor), text, "gain");
  log(`${actor.name}: ${item.name}, spell slots recovered (levels ${taken.join(", ")})`);
}

export function registerGrimoire() {
  route("dnd5e.preUseActivity", onPreUse, { cancellable: true, label: "Ritual: cast without a spell slot" });
  // Sur le client qui a lancé le repos (documents/actor/actor.mjs) : propriétaire de l'acteur ; la question va à son joueur.
  route("dnd5e.restCompleted", onRestCompleted, { label: "Arcane Recovery not offered" });
  route("dnd5e.restCompleted", shortRestRegain, { label: "uses not regained on a Short Rest" });
  route("dnd5e.restCompleted", longRestFade, { label: "effect not faded on a Long Rest" });
}
