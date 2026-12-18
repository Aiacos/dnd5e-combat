/**
 * What the Token HUD controls of an actor's context menu do (issue #460, spec MNU-33 to MNU-38): the same public calls as the
 * core's Token HUD (client/applications/hud/token-hud.mjs, placeable-hud.mjs), with one intended difference — they act on the menu's
 * token only, never on the other controlled tokens (the token in hand stays as it is, MNU-33). No private handler of the HUD is called.
 */

import { log } from "../shared.mjs";
import { frontOrBack } from "../../core/table/hud-controls.mjs";

/** Combat: adds the token to the current combat (one is created if there is none) or removes it — token-hud.mjs `#onToggleCombat`. */
export async function toggleCombat(doc) {
  const cls = TokenDocument.implementation;
  try {
    if ( doc.inCombat ) await cls.deleteCombatants([doc]);
    else await cls.createCombatants([doc]);
  } catch(err) {
    // As the Token HUD does: the core's refusal (no scene viewed, no combat to leave…) shown to the user.
    log("menu HUD combat", err);
    ui.notifications.warn(err.message);
  }
}

/** Target: targets or untargets the token for this user, others kept — token-hud.mjs `#onToggleTarget`. */
export function toggleTarget(doc) {
  const token = doc.object;
  token?.setTarget(!token.isTargeted, { releaseOthers: false });
}

/** Visibility (GM): hides or shows the token — placeable-hud.mjs `#onToggleVisibility`. */
export function toggleVisibility(doc) {
  if ( !game.user.isGM ) return null;
  return doc.update({ hidden: !doc.hidden });
}

/** Lock (GM): locks or unlocks the token — placeable-hud.mjs `#onToggleLocked`. */
export function toggleLocked(doc) {
  if ( !game.user.isGM ) return null;
  return doc.update({ locked: !doc.locked });
}

/** Front or back: above every other token, or below them all when it is already on top — placeable-hud.mjs `#onSort`. */
export function sortFrontOrBack(doc) {
  const sort = frontOrBack(doc.parent.tokens.map(t => ({ id: t.id, sort: t.sort, locked: t.locked })), doc.id);
  return (sort === null) ? null : doc.update({ sort });
}

/** Configuration: the token's configuration window — placeable-hud.mjs `#onConfigure`. */
export function openTokenConfig(doc) {
  if ( !game.user.can("TOKEN_CONFIGURE") ) return null;
  return doc.sheet?.render(true);
}
