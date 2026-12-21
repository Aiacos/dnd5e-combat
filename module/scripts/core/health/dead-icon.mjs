/**
 * Dead creatures' skull (setting `deadIcon`, DAM-155): how the Dead status effect is drawn on a token. Foundry draws an effect big over the
 * whole token when its `flags.core.overlay` is set (`Token#_drawEffects`), as a small status icon otherwise, and not at all when its
 * `showIcon` is "never". Pure: the runtime applies the result.
 */

export const DEAD_ICON_MODES = Object.freeze(["big", "small", "none"]);
export const DEAD_ICON_DEFAULT = "big";

/**
 * What the Dead effect must look like for a mode.
 * @param {string} mode  "big" (the overlay, as Foundry does), "small" (a status icon among the others), "none" (not drawn)
 * @returns {{ overlay: boolean, hidden: boolean }}  `hidden`: `showIcon` is "never"
 */
export function deadIconFields(mode) {
  switch ( mode ) {
    case "small": return { overlay: false, hidden: false };
    case "none": return { overlay: false, hidden: true };
    default: return { overlay: true, hidden: false };
  }
}

/**
 * The update that brings an existing Dead effect to a mode, or null when it already matches.
 * @param {string} mode
 * @param {{ overlay?: boolean, showIcon: number }} current  the effect's overlay flag and `showIcon`
 * @param {{ ALWAYS: number, NEVER: number }} show  `CONST.ACTIVE_EFFECT_SHOW_ICON`
 * @returns {{ "flags.core.overlay": boolean, showIcon: number }|null}
 */
export function deadIconUpdate(mode, current, show) {
  const want = deadIconFields(mode);
  const showIcon = want.hidden ? show.NEVER : show.ALWAYS;
  if ( !!current.overlay === want.overlay && current.showIcon === showIcon ) return null;
  return { "flags.core.overlay": want.overlay, showIcon };
}
