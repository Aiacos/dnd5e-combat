/**
 * The token Foundry goes on calling hovered after the pointer has left it. While an area, a creature or a teleportation is being placed, the core
 * makes the tokens deaf to the pointer (client/canvas/placeables/token.mjs `isInteractable`), and PIXI drops the `pointerout` of a deaf
 * object: the creature under the pointer when the placement opened keeps `hover` once it is over. The engine's mouse reads that hover:
 * a click on empty ground was then taken for a click on that creature, and a click on the creature itself was lost when the pointer
 * came to it from another token (#532: an area cast from the keyboard, then an attack).
 */

/**
 * Ends the hover of the layer's hovered token when that token no longer hears the pointer. Called at every move of the pointer, before or
 * after PIXI reads it: PIXI tells a deaf token nothing either way. Still under the pointer once the placement is over, the token is
 * hovered again as usual, its manager being back at rest. Not repaired: a token that has `hover` while the layer has none.
 * @param {TokenLayer|null|undefined} layer
 * @param {PointerEvent} event
 * @returns {boolean} Whether a hover was ended.
 */
export function endDeafHover(layer, event) {
  const token = layer?.hover;
  const manager = token?.mouseInteractionManager;
  if ( !manager || !token.hover || token.destroyed || token.isInteractive() ) return false;
  if ( manager.state > manager.states.HOVER ) return false;   // a click or a drag of the core in progress ends by itself
  manager.reset({ interactionData: false });
  token._onHoverOut(event);
  return true;
}
