/**
 * §272 : minuteries au-dessus des tokens (fouille, désamorçage, tout geste qui prend du temps) — ce qui se calcule sans Foundry.
 *
 * Pur : aucune dépendance à Foundry.
 */

/** The bar's colour when the theme's accent cannot be read: dnd5e's gold (`--dnd5e-color-gold`). */
export const TIMER_FALLBACK_COLOR = 0x9f9275;

/**
 * A computed CSS colour (`rgb(159, 146, 117)`, as `getComputedStyle` gives it) as the number PIXI draws with.
 * @param {string} css
 * @returns {number}  `TIMER_FALLBACK_COLOR` when it cannot be read.
 */
export function cssColorNumber(css) {
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(String(css ?? ""));
  if ( !rgb ) return TIMER_FALLBACK_COLOR;
  const [r, g, b] = rgb.slice(1).map(n => Math.min(255, Number(n)));
  return (r << 16) | (g << 8) | b;
}

/** Dimensions de la jauge, en fraction de la largeur d'une case, et ses bords. */
export const TIMER_LAYOUT = Object.freeze({ width: 0.9, height: 0.12, gap: 0.08, outline: 2, iconSize: 0.26 });

/**
 * The pictures a timer may show in place of the turning gear (`icon` of a timer): a strip of square frames, side by side, from shut to
 * open. `size`: the picture's side, as a fraction of a grid square; `step`: milliseconds a frame stays.
 */
export const TIMER_ICONS = Object.freeze({
  eye: Object.freeze({ file: "assets/timers/search-eye.png", frames: 4, size: 0.5, step: 160 })
});

/**
 * The frame of a blinking picture, `elapsed` ms after its timer started: it opens frame by frame, stays open twice as long as it took
 * to open, closes frame by frame, and starts again — shut for one step only.
 * @param {{frames: number, step: number}} icon
 * @param {number} elapsed
 * @returns {number}  0 (shut) to `frames - 1` (open).
 */
export function timerIconFrame({ frames, step }, elapsed) {
  const open = Math.max(0, Math.floor(frames) - 1);
  if ( !open || !(step > 0) ) return open;
  const at = Math.floor(Math.max(0, elapsed) / step) % (4 * open);
  if ( at < open ) return at;                     // opening
  if ( at <= 3 * open ) return open;              // open
  return (4 * open) - at;                         // closing
}

/**
 * Où en est une minuterie lancée à `startedAt` (ms) pour `seconds` secondes, à l'instant `now` (ms).
 * @returns {{pct: number, left: number, done: boolean}}  `left` : secondes restantes, arrondies au-dessus.
 */
export function timerState({ startedAt, seconds }, now) {
  const total = Math.max(0, Number(seconds) || 0) * 1000;
  if ( !(total > 0) ) return { pct: 1, left: 0, done: true };
  const elapsed = Math.max(0, now - startedAt);
  const pct = Math.min(1, elapsed / total);
  return { pct, left: Math.max(0, Math.ceil((total - elapsed) / 1000)), done: elapsed >= total };
}

/** Le texte des secondes restantes (« 4 s »), ou rien quand la table les masque. */
export function timerSecondsText(left, { hideSeconds=false, unit="s" }={}) {
  if ( hideSeconds || !Number.isFinite(left) ) return "";
  return `${left} ${unit}`;
}
