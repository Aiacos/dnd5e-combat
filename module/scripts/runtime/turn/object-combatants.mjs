/**
 * TRN-161: an object never enters a combat (rule: adapter/turn/object-combatants.mjs). The veto runs on the client that creates the
 * combatant, whatever the way: Foundry's Token HUD and `TokenDocument.createCombatants`, dnd5e's encounter placement, a module. That
 * user reads the reason. The combat launch leaves objects out of its lists (combat-launch.mjs); the Token HUD's button on objects only
 * is stopped earlier (ui/object-hud.mjs), before the core makes an empty combat. Both hold in Theatre of the mind too (`always`).
 */

import { refusesCombatant } from "../../adapter/turn/object-combatants.mjs";
import { route } from "../router.mjs";
import { log, loc } from "../shared.mjs";

/** The combatants of one gesture are refused one after the other: one notification for all of them. */
const GATHER_MS = 100;
const names = new Set();
let timer = null;

/** Tells this user that these are not creatures, so not added to the combat. */
export function tellNotCombatant(...refused) {
  for ( const name of refused ) names.add(name);
  timer ??= setTimeout(() => {
    const list = [...names].join(", ");
    names.clear();
    timer = null;
    ui.notifications.warn(loc("Lancement.PasUneCreature", { names: list }));
    log(`combat: not added, not a creature: ${list}`);
  }, GATHER_MS);
}

export function registerObjectCombatants() {
  route("preCreateCombatant", (combatant, data, options) => {
    if ( !refusesCombatant(combatant, options) ) return true;
    tellNotCombatant(combatant.token?.name ?? combatant.actor?.name ?? "");
    return false;
  }, { cancellable: true, always: true, label: "combat: an object is not a combatant" });
}
