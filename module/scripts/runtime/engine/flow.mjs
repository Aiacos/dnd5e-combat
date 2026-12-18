/**
 * §418 : les réglages du cadre « Déroulement » qui n'ont pas d'autre maison (le refus : runtime/engine/forced.mjs, §417). Déclarés à tous les
 * niveaux d'automatisation : la fenêtre de réglages les montre toujours, et ce qui les lit (adapter/engine/reactions.mjs) ne tourne qu'à partir
 * du niveau qui juge la règle.
 */
import { MODULE_ID } from "../../constants.mjs";
import { REACTION_MODES, DAMAGE_MODES, damageSteps } from "../../core/engine/flow.mjs";
import { registerAutoRoll } from "./auto-roll.mjs";

/** Réglage de monde « Réactions » : demander à chacun, aux joueurs seulement, ou jamais. Lu par `askReaction` (adapter/engine/reactions.mjs). */
export const REACTION_SETTING = "reactionPrompts";

/** §419 : réglage de monde « Dégâts » — lancés d'office ou au clic de l'auteur, appliqués d'office ou validés par le MJ. */
export const DAMAGE_SETTING = "damageFlow";

/**
 * §419 : ce que le réglage « Dégâts » demande (core/engine/flow.mjs, `damageSteps`). §524 : `playerAuthor` — l'auteur de l'action est un
 * joueur ; lu sur le client de l'auteur, c'est l'utilisateur de ce client quand il n'est pas MJ.
 * @param {{playerAuthor?: boolean}} [who]
 */
export function damageFlow({ playerAuthor=false }={}) {
  let mode = "level";
  try { mode = game.settings.get(MODULE_ID, DAMAGE_SETTING); } catch { /* réglage pas encore déclaré */ }
  return damageSteps(mode, { playerAuthor });
}

export function registerFlow() {
  registerAutoRoll();   // #455: the attack switches of the automatic roll table
  game.settings.register(MODULE_ID, DAMAGE_SETTING, { scope: "world", config: true, type: String, default: "level",
    name: `DND5ECOMBAT.Reglage.${DAMAGE_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${DAMAGE_SETTING}.Aide`,
    choices: Object.fromEntries(DAMAGE_MODES.map(m => [m, `DND5ECOMBAT.Reglage.${DAMAGE_SETTING}.${m}`])) });
  game.settings.register(MODULE_ID, REACTION_SETTING, { scope: "world", config: true, type: String, default: "level",
    name: `DND5ECOMBAT.Reglage.${REACTION_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${REACTION_SETTING}.Aide`,
    choices: Object.fromEntries(REACTION_MODES.map(m => [m, `DND5ECOMBAT.Reglage.${REACTION_SETTING}.${m}`])) });
}
