/**
 * Aiming at a token in a pile (spec MNU-140 to MNU-160): which tokens under the pointer an open aim may take, in what order, and what
 * the Tab key does there. Pure: no Foundry. The pile itself is read by the context menu's reader (ui/menu-stack.mjs).
 */

import { orderStack } from "./menu-stack.mjs";

/** From how many tokens the aim has a pile: with a single one, the aim is the one of always (MNU-146). */
export const AIM_PILE_MIN = 2;

/**
 * MNU-142: the acting token is in the pile only when what it uses may take itself.
 * @template {{ id: string }} T
 * @param {T[]} tokens
 * @param {{ actor?: string|null, self?: boolean }} context  the acting token's id; may its action take itself?
 * @returns {T[]}
 */
export function aimPile(tokens, { actor=null, self=false }={}) {
  return self ? [...tokens] : tokens.filter(t => t.id !== actor);
}

/**
 * MNU-143, MNU-144: the order of the menu's portraits (MNU-101) — the token Foundry highlights first, then by elevation, then by
 * sort, highest first — with the dead creatures after the living ones. The highlighted token stays first, dead or not.
 * @template {{ id: string, elevation?: number, sort?: number, dead?: boolean }} T
 * @param {T[]} tokens
 * @param {string|null} [first]  the id of the token Foundry highlights
 * @returns {T[]}
 */
export function aimOrder(tokens, first=null) {
  const ordered = orderStack(tokens, first);
  const late = t => !!t.dead && (t.id !== first);
  return [...ordered.filter(t => !late(t)), ...ordered.filter(late)];
}

/**
 * MNU-146, MNU-147, MNU-149: is this key press the aim's? Tab alone or with Shift, over a pile. One creature under the acting token
 * (which its own action cannot take, and which Foundry draws on top while it is selected) is a pile too: the key is the only way to it.
 * @param {{ key: string, ctrl?: boolean, alt?: boolean, meta?: boolean, count: number, topInPile?: boolean }} press
 *   `count`: the tokens of the pile; `topInPile`: is the token Foundry highlights one of them?
 */
export function aimKeyTaken({ key, ctrl=false, alt=false, meta=false, count=0, topInPile=true }={}) {
  if ( (key !== "Tab") || ctrl || alt || meta ) return false;
  return (count >= AIM_PILE_MIN) || ((count >= 1) && !topInPile);
}

/**
 * MNU-147: the token the key goes to — the next one, or the previous one (`back`), round the ends. With no current token in the
 * pile: the first, or the last.
 * @param {string[]} ids             the pile, in order
 * @param {string|null} current      the chosen token, or the one Foundry highlights
 * @param {boolean} [back]           Shift held
 * @returns {string|null}
 */
export function aimStep(ids, current, back=false) {
  if ( !ids.length ) return null;
  const index = ids.indexOf(current);
  if ( index < 0 ) return back ? ids.at(-1) : ids[0];
  return ids[(index + (back ? -1 : 1) + ids.length) % ids.length];
}

/** MNU-154: the rank the banner shows (« 2/3 »), or null when the token is not in the pile. */
export function aimRank(ids, id) {
  const index = ids.indexOf(id);
  return (index < 0) ? null : { rank: index + 1, count: ids.length };
}
