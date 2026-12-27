/**
 * What the Token HUD controls of an actor's context menu do (issue #460, spec MNU-33 to MNU-38): the same public calls as the
 * core's Token HUD (client/applications/hud/token-hud.mjs, placeable-hud.mjs), with one intended difference — they act on the menu's
 * token only, never on the other controlled tokens (the token in hand stays as it is, MNU-33). No private handler of the HUD is called.
 */

import { loc, log } from "../shared.mjs";
import { frontOrBack, parseHudInput, statusGesture } from "../../core/table/hud-controls.mjs";
import { seatMates } from "../../adapter/summons/mount.mjs";
import { neverCombatant } from "../../adapter/turn/object-combatants.mjs";
import { tellNotCombatant } from "../turn/object-combatants.mjs";

/**
 * A write needs its right, as every write of the suite: the GM, or a user who may update this document (the token, or its actor for
 * statuses and bars). Otherwise the user is told — the server would refuse it anyway.
 */
function mayWrite(target, name) {
  if ( game.user.isGM || target?.canUserModify(game.user, "update") ) return true;
  ui.notifications.warn(loc("Menu.HudRefuse", { name }));
  return false;
}

/**
 * Combat: adds the token to the current combat (one is created if there is none) or removes it — token-hud.mjs `#onToggleCombat`.
 * TRN-161: an object is never added (a piloted one is), the reason is shown, and no combat is created for it.
 */
export async function toggleCombat(doc) {
  if ( !mayWrite(doc, doc.name) ) return;
  if ( !doc.inCombat && neverCombatant(doc) ) return tellNotCombatant(doc.name);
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

/**
 * Front or back: above every other token, or below them all when it is already on top — placeable-hud.mjs `#onSort`. A mounted pair
 * is compared with the others only, not with itself (the rider stays above its mount whatever is chosen here).
 */
export function sortFrontOrBack(doc) {
  if ( !mayWrite(doc, doc.name) ) return null;
  const sort = frontOrBack(doc.parent.tokens.map(t => ({ id: t.id, sort: t.sort, locked: t.locked })), doc.id, seatMates(doc).map(t => t.id));
  return (sort === null) ? null : doc.update({ sort });
}

/** Configuration: the token's configuration window — placeable-hud.mjs `#onConfigure`. */
export function openTokenConfig(doc) {
  if ( !game.user.can("TOKEN_CONFIGURE") ) return null;
  return doc.sheet?.render(true);
}

/** The base elevation of the level the GM views: the Token HUD shows and reads elevation from it (placeable-hud.mjs:106). */
const viewedBase = () => canvas.level?.elevation?.base ?? 0;

/** MNU-34: the elevation the field shows (as the Token HUD: from the viewed level's base). */
export const shownElevation = doc => doc._source.elevation - viewedBase();

/**
 * MNU-34, elevation: the typed value (`30`, `+5`, `-5`, `=10`, `50%`) moves the token as the Token HUD does
 * (token-hud.mjs:270 `_onSubmitElevation`): a HUD move, not animated, snapped when the HUD would snap it, so the engine's height rules
 * see it as a move. A text that is not a number changes nothing.
 */
export async function setElevation(doc, input) {
  const token = doc.object;
  const origin = doc._source;
  const parsed = parseHudInput(input, shownElevation(doc));
  if ( !token || !parsed || !mayWrite(doc, doc.name) ) return null;
  const destination = token._getHUDMovementPosition(parsed.value + viewedBase());
  destination.x = Math.round(destination.x ?? origin.x);
  destination.y = Math.round(destination.y ?? origin.y);
  destination.elevation ??= origin.elevation;
  destination.width ??= origin.width;
  destination.height ??= origin.height;
  destination.shape ??= origin.shape;
  destination.action = token._getHUDMovementAction();
  if ( canvas.grid.isGridless ) destination.snapped = false;
  else {
    const from = doc.getSnappedPosition(origin);
    const to = doc.getSnappedPosition(destination);
    destination.snapped = (origin.x === Math.round(from.x)) && (origin.y === Math.round(from.y)) && origin.elevation.almostEqual(from.elevation)
      && (destination.x === Math.round(to.x)) && (destination.y === Math.round(to.y)) && destination.elevation.almostEqual(to.elevation);
  }
  destination.explicit = false;
  destination.checkpoint = true;
  const free = game.user.isGM && game.settings.get("core", "unconstrainedMovement");
  return doc.move(destination, { method: "hud", constrainOptions: { ignoreWalls: free, ignoreCost: free }, animate: false });
}

/** MNU-35, the levels of the scene for the level palette (GM, as the Token HUD: top level first, token-hud.mjs `_getLevelChoices`). */
export function levelChoices(doc) {
  if ( !game.user.isGM ) return [];
  return doc.parent.levels.reverseSorted.map(level => ({ id: level.id, label: level.name, active: level.id === doc._source.level }));
}

/** MNU-35, level (GM): moves this token to that level, as the Token HUD does (token-hud.mjs:380 `#onChangeLevel`). */
export function setLevel(doc, levelId) {
  if ( !game.user.isGM || (doc._source.level === levelId) ) return null;
  return doc.parent.moveTokens({ [doc.id]: { destination: { level: levelId } } }, { method: "hud", pan: { duration: 0 }, animate: false });
}

/**
 * MNU-38, the movement actions for the movement palette, as the Token HUD lists them (token-hud.mjs `_getMovementActionChoices`):
 * « Default (…) », then every action the token may select, the current one included.
 */
export function movementChoices(doc) {
  const current = doc._source.movementAction;
  const actions = CONFIG.Token.movement.actions;
  const fallback = !current ? doc.movementAction : doc._inferMovementAction();
  const choices = [{ id: "", label: `${game.i18n.localize("COMMON.Default")} (${game.i18n.localize(actions[fallback]?.label ?? "")})`,
    active: current === null }];
  for ( const [id, config] of Object.entries(actions) ) {
    if ( !config.canSelect(doc) && (id !== current) ) continue;
    choices.push({ id, label: game.i18n.localize(config.label), icon: config.icon, img: config.img, active: id === current });
  }
  return choices;
}

/**
 * MNU-38, movement action: this token's action (`""`: the default), as the Token HUD does (token-hud.mjs:352). The engine may take
 * the change over (§238, runtime/movement/altitude.mjs: flying lifts the token 5 ft first, landing brings it down, then the mode):
 * the change ends later than the update, so this waits — up to two seconds — for the token's mode, for the palette to show it.
 */
export async function setMovementAction(doc, action) {
  const wanted = action || null;
  if ( !mayWrite(doc, doc.name) ) return false;
  await doc.update({ movementAction: wanted });
  for ( let i = 0; (i < 20) && (doc._source.movementAction !== wanted); i++ ) await new Promise(r => setTimeout(r, 100));
  return doc._source.movementAction === wanted;
}

/** MNU-38, an attribute bar (`bar1`, `bar2`): what it shows, or null when the token has none (token-hud.mjs `_prepareContext`). */
export function barOf(doc, bar) {
  const data = doc.getBarAttribute(bar);
  return (data && (data.type !== "none")) ? data : null;
}

/**
 * MNU-38, a bar's field: the typed value changes the attribute as the Token HUD does (token-hud.mjs:260 `#onSubmitBar`,
 * `actor.modifyTokenAttribute`) — a plain write, without the engine's damage rules, as in the HUD.
 */
export function setBar(doc, bar, input) {
  const data = barOf(doc, bar);
  if ( !data?.editable || !doc.actor || !mayWrite(doc.actor, doc.name) ) return null;
  const parsed = parseHudInput(input, Number(data.value) || 0, (data.type === "bar") ? data.max : null);
  if ( !parsed ) return null;
  return doc.actor.modifyTokenAttribute(data.attribute, parsed.isDelta ? parsed.delta : parsed.value, parsed.isDelta, parsed.isBar);
}

/** A condition of dnd5e with levels (Exhaustion): `CONFIG.DND5E.conditionTypes[id].levels` (dnd5e `ConditionData.hasLevels`). */
const hasLevels = id => Number.isFinite(CONFIG.DND5E?.conditionTypes?.[id]?.levels);

/**
 * MNU-37, the statuses for the status palette, as dnd5e's Token HUD lists them (core `TokenHUD#_getStatusEffectChoices`, dnd5e
 * `TokenHUD5e`): the HUD-enabled statuses for this actor type, by order then name; active when the creature has the status, overlay
 * when its effect is shown big on the token; a condition with levels shows the image of its current level.
 * @returns {{ id: string, label: string, img: string, active: boolean, overlay: boolean }[]}
 */
export function statusChoices(doc) {
  const actor = doc.actor;
  const list = [];
  for ( const status of foundry.utils.iterateValues(CONFIG.statusEffects) ) {
    if ( (status.hud === false) || (status.hud?.actorTypes?.includes(actor?.type) === false) ) continue;
    list.push({ id: status.id, label: game.i18n.localize(status.name ?? ""), img: status.img, order: status.order ?? 0 });
  }
  list.sort((a, b) => (a.order - b.order) || a.label.localeCompare(b.label, game.i18n.lang));
  return list.map(({ id, label, img }) => {
    const effects = actor?.effects.filter(e => e.statuses.has(id)) ?? [];
    const levelled = hasLevels(id) && actor?.effects.find(e => (e.type === "condition") && (e.system?.type === id) && e.system?.level);
    if ( levelled ) {
      const parts = (CONFIG.DND5E.conditionTypes[id].img ?? img).split(".");
      const ext = parts.pop();
      img = `${parts.join(".")}-${levelled.system.level}.${ext}`;
    }
    return { id, label, img, active: !!actor?.statuses.has(id), overlay: effects.some(e => e.getFlag("core", "overlay")) };
  });
}

/**
 * MNU-37, a click on a status (`button` 0: left, 2: right), by dnd5e's rule (`statusGesture`): ends Concentration, removes a
 * condition or asks which source (dnd5e's own windows, `ActiveEffect5e.endConcentrationDialog` / `deleteConditionDialog`), else
 * Foundry's `toggleStatusEffect` with dnd5e's `levels` option.
 */
export async function toggleStatus(doc, id, button) {
  const actor = doc.actor;
  if ( !actor ) {
    ui.notifications.warn("HUD.WarningEffectNoActor", { localize: true });
    return null;
  }
  if ( !mayWrite(actor, doc.name) ) return null;
  const concentrations = actor.concentration?.effects;
  const sources = actor.effects.filter(e => e.statuses.has(id));
  const gesture = statusGesture({ id, button, hasLevels: hasLevels(id), sources: sources.length, concentrations: concentrations?.size ?? 0 });
  const effectClass = CONFIG.ActiveEffect.documentClass;
  switch ( gesture.kind ) {
    case "endConcentration": return actor.endConcentration(concentrations.first());
    case "concentrationDialog": return effectClass.endConcentrationDialog(actor, concentrations);
    case "deleteCondition": return sources[0].delete();
    case "conditionDialog": return effectClass.deleteConditionDialog(actor, new Set(sources));
    default: return actor.toggleStatusEffect(id, { overlay: gesture.overlay, levels: gesture.levels });
  }
}
