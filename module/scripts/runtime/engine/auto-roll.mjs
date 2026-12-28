/**
 * #455 step 1: the attack row of the automatic roll table. Two hidden world settings (the Players and the NPC switch, on by default)
 * give the DEFAULT of the client settings `fastAttack` and `quickRolls` (ui/pointer.mjs): a player's client reads the Players switch,
 * a GM's client the NPC switch. Nothing is written into a client's settings and a value a person chose is kept — the same mechanism as
 * the level defaults (runtime/engine/levels.mjs). The damage row has no setting of its own: it is `damageFlow` (runtime/engine/flow.mjs).
 */
import { MODULE_ID } from "../../constants.mjs";
import { ATTACK_SWITCHES, SAVE_SWITCHES, ATTACK_CLIENT_KEYS, attackDefault } from "../../core/engine/auto-roll.mjs";
import { addDefaultProvider, refreshLevelDefaults } from "./levels.mjs";

const read = key => { try { return game.settings.get(MODULE_ID, key) !== false; } catch { return true; /* not declared yet */ } };

/** The two attack switches as the world has them. */
export function attackSwitches() {
  return { players: read(ATTACK_SWITCHES.players), npc: read(ATTACK_SWITCHES.npc) };
}

/** #363: do the saving throws the GM's client rolls (NPC, character with no player online) go by themselves? */
export function savesAutoNpc() {
  return read(SAVE_SWITCHES.npc);
}

/** Declares the two switches and makes them the default of the two client settings; a switch changed reaches every client at once. */
export function registerAutoRoll() {
  for ( const key of Object.values(ATTACK_SWITCHES) ) {
    game.settings.register(MODULE_ID, key, { scope: "world", config: false, type: Boolean, default: true, onChange: () => refreshLevelDefaults() });
  }
  // #363: read at each saving throw, nothing to refresh.
  game.settings.register(MODULE_ID, SAVE_SWITCHES.npc, { scope: "world", config: false, type: Boolean, default: true });
  const provider = () => attackDefault(game.user?.isGM === true, attackSwitches());
  for ( const key of ATTACK_CLIENT_KEYS ) addDefaultProvider(`${MODULE_ID}.${key}`, provider);
}
