/**
 * §418: the settings of the "Flow" frame that have no other home (the refusal: runtime/engine/forced.mjs, §417). Declared at
 * every automation level: the settings window always shows them, and what reads them (adapter/engine/reactions.mjs) runs only
 * from the level that judges the rule.
 */
import { MODULE_ID } from "../../constants.mjs";
import { REACTION_MODES, DAMAGE_MODES, damageSteps } from "../../core/engine/flow.mjs";
import { registerAutoRoll } from "./auto-roll.mjs";

/** World setting "Reactions": ask everyone, players only, or never. Read by `askReaction` (adapter/engine/reactions.mjs). */
export const REACTION_SETTING = "reactionPrompts";

/** §419: world setting "Damage" — rolled automatically or on the author's click, applied automatically or validated by the GM. */
export const DAMAGE_SETTING = "damageFlow";

/**
 * §419: what the "Damage" setting asks for (core/engine/flow.mjs, `damageSteps`). §524: `playerAuthor` — the author of the
 * action is a player; read on the author's client, it is the user of this client when it is not a GM.
 * @param {{playerAuthor?: boolean}} [who]
 */
export function damageFlow({ playerAuthor=false }={}) {
  let mode = "level";
  try { mode = game.settings.get(MODULE_ID, DAMAGE_SETTING); } catch { /* setting not yet declared */ }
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
