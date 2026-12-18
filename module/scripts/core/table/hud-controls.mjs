/**
 * The Token HUD controls offered on the right of an actor's context menu (issue #460, spec MNU-30 to MNU-41). Pure: no Foundry.
 *
 * The order is the Token HUD's (core templates/hud/token-hud.hbs): its left column, its bars, then its right column. Each control has
 * the user setting that chooses it, whether it is ticked by default (MNU-30) and whether only a GM sees it (as in the Token HUD).
 * `step`: the step of the effort that brings it; a control of a later step is not offered yet.
 */
export const HUD_CONTROLS = Object.freeze([
  { id: "elevation", setting: "actorMenuHudElevation", byDefault: true, gm: false, step: "3b" },
  { id: "levels", setting: "actorMenuHudLevels", byDefault: true, gm: true, step: "3b" },
  { id: "sort", setting: "actorMenuHudSort", byDefault: false, gm: false, step: "3a" },
  { id: "lock", setting: "actorMenuHudLock", byDefault: false, gm: true, step: "3a" },
  { id: "config", setting: "actorMenuHudConfig", byDefault: false, gm: false, step: "3a" },
  { id: "bars", setting: "actorMenuHudBars", byDefault: false, gm: false, step: "3b" },
  { id: "visibility", setting: "actorMenuHudVisibility", byDefault: false, gm: true, step: "3a" },
  { id: "statuses", setting: "actorMenuHudStatuses", byDefault: true, gm: false, step: "3c" },
  { id: "movement", setting: "actorMenuHudMovement", byDefault: false, gm: false, step: "3b" },
  { id: "target", setting: "actorMenuHudTarget", byDefault: false, gm: false, step: "3a" },
  { id: "combat", setting: "actorMenuHudCombat", byDefault: true, gm: false, step: "3a" }
].map(Object.freeze));

/** The steps already coded: their controls are offered. */
export const HUD_STEPS_DONE = Object.freeze(["3a", "3b", "3c"]);

/** The controls offered today, in the Token HUD's order. */
export const offeredControls = () => HUD_CONTROLS.filter(c => HUD_STEPS_DONE.includes(c.step));

/**
 * MNU-31: the controls the column shows, in the Token HUD's order — those ticked, offered, and that the Token HUD would show this
 * user: GM controls to a GM, configuration to whoever may configure a token, combat where the combat tracker exists.
 * @param {{ chosen: Record<string, boolean>, isGM: boolean, canConfigure?: boolean, canCombat?: boolean }} viewer
 *   `chosen`: the user's setting per control id
 * @returns {string[]} control ids
 */
export function hudControlsFor({ chosen={}, isGM=false, canConfigure=false, canCombat=true }={}) {
  return offeredControls().filter(c => (chosen[c.id] === true) && (isGM || !c.gm)
    && ((c.id !== "config") || canConfigure) && ((c.id !== "combat") || canCombat)).map(c => c.id);
}

/**
 * MNU-38, the « front or back » control for one token, as the core does for the controlled tokens (`_sendToBackOrBringToFront`,
 * client/canvas/layers/base/placeables-layer.mjs:246): first to the front, above every other token; if it is already there, to the
 * back. A locked token does not move. Returns its new `sort`, or null when nothing changes.
 * @param {{ id: string, sort: number, locked?: boolean }[]} tokens  every token of the scene
 * @param {string} id  the menu's token
 * @returns {number|null}
 */
export function frontOrBack(tokens, id) {
  const me = tokens.find(t => t.id === id);
  if ( !me || me.locked ) return null;
  const others = tokens.filter(t => t.id !== id).map(t => t.sort);
  if ( !others.length ) return null;
  const top = Math.max(...others);
  if ( me.sort <= top ) return top + 1;
  const bottom = Math.min(...others);
  return (me.sort >= bottom) ? bottom - 1 : null;
}

/**
 * MNU-34, MNU-38: what a value typed in the elevation or a bar field means, as the Token HUD reads it (`_parseAttributeInput`,
 * client/applications/hud/placeable-hud.mjs:400): `=n` or `n` sets n, `+n` / `-n` adds, `n%` is a share of the bar's maximum (of the
 * current value's size for elevation). Returns null for a text that is not a number (the HUD would write NaN).
 * @param {string} input
 * @param {number} current  the current value
 * @param {number|null} [max]  a bar's maximum; null for elevation
 * @returns {{ value: number, delta?: number, isDelta: boolean, isBar: boolean }|null}
 */
export function parseHudInput(input, current, max=null) {
  let text = String(input ?? "").trim();
  if ( !text ) return null;
  const isBar = Number.isFinite(max);
  const isDelta = text.startsWith("+") || text.startsWith("-");
  if ( text.startsWith("=") ) text = text.slice(1);
  const v = text.endsWith("%") ? (Number(text.slice(0, -1)) / 100) * (isBar ? max : Math.abs(current)) : Number(text);
  if ( !Number.isFinite(v) ) return null;
  return isDelta ? { value: current + v, delta: v, isDelta, isBar } : { value: v, isDelta, isBar };
}

/**
 * MNU-37: what a click on a status of the palette does, by dnd5e's rule for its Token HUD (dnd5e 6.1.2 `TokenHUD5e#onToggleEffect`,
 * `ActiveEffect5e._manageConcentration` / `_manageCondition`):
 *  - Concentration while concentrating: ends it (`endConcentration`), or asks which spell when there are several (`concentrationDialog`);
 *  - a condition without levels the creature has: removes it (`deleteCondition`), or asks which source when several effects give it
 *    (`conditionDialog`) — whichever button;
 *  - otherwise `toggle`: Foundry's toggle, a right click as overlay; a condition with levels (Exhaustion) goes up one level on a left
 *    click and down one on a right click.
 * @param {{ id: string, button: number, hasLevels?: boolean, sources?: number, concentrations?: number }} click
 *   `sources`: the creature's effects that give this status; `concentrations`: its concentration effects
 * @returns {{ kind: "endConcentration"|"concentrationDialog"|"deleteCondition"|"conditionDialog"|"toggle", overlay?: boolean, levels?: number }}
 */
export function statusGesture({ id, button, hasLevels=false, sources=0, concentrations=0 }) {
  if ( (id === "concentrating") && (concentrations > 0) ) return { kind: (concentrations === 1) ? "endConcentration" : "concentrationDialog" };
  if ( (id !== "concentrating") && !hasLevels && (sources > 0) ) return { kind: (sources === 1) ? "deleteCondition" : "conditionDialog" };
  return { kind: "toggle", overlay: button === 2, levels: (button === 0) ? 1 : -1 };
}
