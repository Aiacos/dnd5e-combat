/**
 * #455: the automatic roll table's own world settings (hidden: only the table shows them) and what they decide on this client. A
 * player's client reads the Players switch, a GM's the GM switch, at each roll: nothing is stored in a client and nobody has a choice
 * that beats the table. The damage rows are `damageFlow` (runtime/engine/flow.mjs). Rules: core/engine/auto-roll.mjs.
 */
import { MODULE_ID } from "../../constants.mjs";
import { ATTACK_SWITCHES, SAVE_SWITCHES, LUCKY_WINDOW, attackAlone } from "../../core/engine/auto-roll.mjs";
import { luckBeforeFor } from "../../adapter/rolls/luck-before.mjs";
import { automationLevel } from "./levels.mjs";

const read = key => { try { return game.settings.get(MODULE_ID, key) !== false; } catch { return true; /* not declared yet */ } };

/** The two attack switches as the world has them. */
export function attackSwitches() {
  return { players: read(ATTACK_SWITCHES.players), npc: read(ATTACK_SWITCHES.npc) };
}

/** The table's box: the attack window always opens for a character with Lucky and a point left. */
export function luckyWindow() {
  return game.settings.get(MODULE_ID, LUCKY_WINDOW) === true;
}

/** Does this actor's attack roll go without dnd5e's window on this client? */
export function attackGoesAlone(actor) {
  const luckyBox = luckyWindow();
  return attackAlone({ isGM: game.user.isGM, switches: attackSwitches(), luckyBox,
    luckyPoint: luckyBox && !!actor && !!luckBeforeFor(actor, "attack"), level: automationLevel() });
}

/** #363: do the saving throws the GM's client rolls (NPC, character with no player online) go by themselves? */
export function savesAutoNpc() {
  return read(SAVE_SWITCHES.npc);
}

export function registerAutoRoll() {
  for ( const key of [...Object.values(ATTACK_SWITCHES), SAVE_SWITCHES.npc] ) {
    game.settings.register(MODULE_ID, key, { scope: "world", config: false, type: Boolean, default: true });
  }
  game.settings.register(MODULE_ID, LUCKY_WINDOW, { scope: "world", config: false, type: Boolean, default: false });
}
