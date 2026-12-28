/**
 * VIS-175: a roll whose result no player may read, its roller included — the Perception roll of the Search action. The chat card is
 * the core's « blind » message: its content goes to the GMs only, everyone else sees that a roll was made, with a question mark.
 * The mark on the roll tells the engine's own offers after a roll (Heroic Inspiration, dice added) not to quote its total.
 */

import { MODULE_ID } from "../../constants.mjs";

/**
 * A key of `CONFIG.ChatMessage.modes` (V14, client/config.mjs). Not `CONST.DICE_ROLL_MODES.BLIND` ("blindroll"): the core resolves a
 * mode it does not know to the client's own one, public by default (`ChatMessage.#resolveMode`, client/documents/chat-message.mjs).
 */
const HIDDEN_MODE = "blind";

/** The `message` argument of a dnd5e roll (`rollSkill`…): dnd5e 6 hands its `rollMode` to the core as `messageMode`. */
export const hiddenMessage = () => ({ rollMode: HIDDEN_MODE });

/** The options of a hidden roll, to put on its `rolls` entry. */
export const hiddenOptions = () => ({ [MODULE_ID]: { hidden: true } });

/** Is it a roll the players may not read? */
export const isHiddenRoll = roll => roll?.options?.[MODULE_ID]?.hidden === true;
