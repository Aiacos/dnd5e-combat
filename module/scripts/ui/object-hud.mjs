/**
 * TRN-161: the combat button of Foundry's Token HUD on an object (a trap, a group; not a piloted weapon). The core creates a combat when none
 * is viewed, then adds the tokens (client/documents/token.mjs, `createCombatants`): each object would be refused, but an empty combat
 * would stay. When the click would add objects only, it is stopped and the reason shown. With a creature in the selection the click goes
 * on: the creature enters, the objects are refused one by one (runtime/turn/object-combatants.mjs).
 */

import { neverCombatant } from "../adapter/turn/object-combatants.mjs";
import { route } from "../runtime/router.mjs";
import { tellNotCombatant } from "../runtime/turn/object-combatants.mjs";

/** The tokens the button acts on, as the core's `#onToggleCombat` (client/applications/hud/token-hud.mjs): the selected ones, and the HUD's. */
function actedOn(hud) {
  const tokens = canvas.tokens.controlled.map(t => t.document);
  if ( !hud.object.controlled ) tokens.push(hud.document);
  return tokens;
}

function onTokenHUD(hud, element) {
  element.querySelector('[data-action="combat"]')?.addEventListener("click", event => {
    if ( hud.document.inCombat ) return;   // taking out of the combat stays possible
    const tokens = actedOn(hud);
    if ( !tokens.every(neverCombatant) ) return;
    event.preventDefault();
    event.stopPropagation();   // the core listens on the HUD's root element
    tellNotCombatant(...tokens.map(t => t.name));
  });
}

export function registerObjectHud() {
  route("renderTokenHUD", onTokenHUD, { always: true, label: "token HUD: combat button on an object" });
}
