/**
 * The left click that moves a token, against Foundry's « Left-Click to Release Objects » (issue #43, spec MOV-184). Pure: no Foundry.
 */

/**
 * Must the engine hold this press back from Foundry until it is known to be a click? With that Foundry setting on, the press on
 * a free square deselects the token, and the release, where the engine gives its order, finds none in hand. Only when Foundry would
 * deselect and the click is the engine's order: any other press stays Foundry's as it is. A journal pin under the pointer deselects
 * nothing and must get its press.
 * @param {{ releases?: boolean, clickMoves?: boolean, hasToken?: boolean, selecting?: boolean, overToken?: boolean, overNote?: boolean,
 *   button?: number, plain?: boolean }} press  `releases`: Foundry's setting; `clickMoves`: click-to-move applies now; `hasToken`: one
 *   token in hand; `plain`: no modifier key
 */
export function holdsGroundPress({ releases=false, clickMoves=false, hasToken=false, selecting=false, overToken=false, overNote=false,
  button=0, plain=false }={}) {
  return releases && clickMoves && hasToken && selecting && !overToken && !overNote && (button === 0) && plain;
}
