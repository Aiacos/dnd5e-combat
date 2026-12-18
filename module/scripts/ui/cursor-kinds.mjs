/**
 * #417 (step B1): the situational cursors of the board (§15.3), each replaceable by a CSS variable on the page's root.
 * This list is the one source of truth: the stylesheet's rules (`styles/dnd5e-combat.css`) are checked against it by
 * `tests/cursor-kinds.test.mjs` (kinds, variables, files, hotspots, keywords).
 *
 * A variable holds an image and its hotspot, without keyword: `--dnd5e-combat-cursor-move: url("/modules/x/move.svg") 4 4`.
 * The rule always ends with the kind's keyword, so an image that cannot be loaded falls back to it. Not in the list: the aiming
 * crosshair (`body.dnd5e-combat-targeting`, a plain keyword, no image) and the prompt state (`body.dnd5e-combat-prompt`, the
 * cursor hidden under a drawn reticle): neither is a cursor image chosen by situation.
 */
const ROOT = "modules/dnd5e-combat/";
const kind = (name, slug, x, y, fallback) => Object.freeze({
  kind: name, variable: `--dnd5e-combat-cursor-${slug}`, image: `${ROOT}assets/cursors/${slug}.svg`, hotspot: Object.freeze([x, y]), fallback
});

export const CURSOR_KINDS = Object.freeze([
  kind("move", "move", 2, 2, "pointer"),
  kind("stairs", "stairs", 2, 2, "pointer"),
  kind("melee", "melee", 2, 2, "crosshair"),
  kind("ranged", "ranged", 16, 16, "crosshair"),
  kind("spell", "spell", 7, 7, "crosshair"),
  kind("outOfRange", "out-of-range", 16, 16, "not-allowed"),
  kind("invalid", "invalid", 16, 16, "not-allowed")
]);

/** A copy of the list, for `api.ui.cursorKinds()`. */
export function cursorKinds() {
  return CURSOR_KINDS.map(k => ({ ...k, hotspot: [...k.hotspot] }));
}
