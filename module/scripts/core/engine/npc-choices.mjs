/**
 * #358 step 3b: the choices of a creature the GM plays. A creature no player owns takes the strongest option of a choice
 * ("up to" a distance: the full distance) without asking, unless the world setting `npcChoices` asks the GM. A creature a
 * player owns always asks its player. In this step the setting governs distances only (MOV-165).
 *
 * Pure: no Foundry global.
 */

/** The values of the world setting `npcChoices`; the first is the default. */
export const NPC_CHOICES = Object.freeze(["max", "ask"]);

/**
 * Does a choice settle itself on the strongest option, with no window?
 * @param {{playerOwned: boolean, setting?: string}} situation  `playerOwned`: a player owns the acting creature;
 *   `setting`: the value of `npcChoices` (anything but "ask" reads as the default, "max").
 */
export function takesStrongestWithoutAsking({ playerOwned, setting }) {
  return !playerOwned && (setting !== "ask");
}
