/**
 * The column of Token HUD controls on the right of an actor's context menu (issue #460, spec MNU-30 to MNU-41).
 *
 * Shown when the user ticked « Token HUD controls on the right of the menu », on the menu of a player character's or an NPC's token
 * (MNU-01: not a corpse, an object, a group), the GM's own token included (MNU-31); to a player on the tokens whose Token HUD they may
 * open — their own —, with the controls their Token HUD shows them (MNU-32).
 * Each control does what the Token HUD's control does, on the menu's token only (runtime/table/hud-actions.mjs, MNU-33). Labels are
 * the core's own (`HUD.*`), so they read as in the Token HUD in every language. Kinds of control:
 *  - a button (combat, target, visibility, lock, front or back, configure): stays in the menu and shows the new state; « Configure »
 *    closes the menu, as its window opens;
 *  - a field (elevation, the two attribute bars): the value typed is applied on Enter or when the field is left (MNU-34, MNU-38);
 *  - a palette (scene level, statuses, movement action): its button opens a list on the right of the column, which stays open between
 *    clicks (MNU-35, MNU-37, MNU-38, MNU-40); one palette open at a time. The statuses are a grid of images, as in the Token HUD: a left
 *    and a right click, by dnd5e's rule (runtime/table/hud-actions.mjs `toggleStatus`).
 * While the menu is open, the column follows the token's changes (its own or someone else's): buttons, fields and an open palette
 * are repainted (`registerHudColumn`), a field the user is typing in is kept.
 */

import { hudControlsFor } from "../core/table/hud-controls.mjs";
import { barOf, levelChoices, movementChoices, openTokenConfig, setBar, setElevation, setLevel, setMovementAction, shownElevation,
  sortFrontOrBack, statusChoices, toggleCombat, toggleLocked, toggleStatus, toggleTarget, toggleVisibility } from "../runtime/table/hud-actions.mjs";
import { route } from "../runtime/router.mjs";
import { loc, log } from "../runtime/shared.mjs";
import { chosenHudControls, hasActorMenu, hudColumnOn } from "./actor-menu.mjs";

/**
 * The buttons: icon, label (a core `HUD.*` key, the other one when the state is active), state (true / false for a toggle, null for a
 * plain button), what it does, whether it closes the menu.
 */
const BUTTONS = {
  sort: { icon: () => "fa-solid fa-bring-forward", label: () => "HUD.ToFrontOrBack", state: () => null, run: sortFrontOrBack },
  lock: { icon: doc => (doc.locked ? "fa-solid fa-lock" : "fa-solid fa-lock-open"), label: doc => (doc.locked ? "HUD.Unlock" : "HUD.Lock"),
    state: doc => !!doc.locked, run: toggleLocked },
  config: { icon: () => "fa-solid fa-gear", label: () => "HUD.OpenConfig", state: () => null, run: openTokenConfig, closes: true },
  visibility: { icon: doc => (doc.hidden ? "fa-solid fa-eye-slash" : "fa-solid fa-eye"), label: doc => (doc.hidden ? "HUD.Show" : "HUD.Hide"),
    state: doc => !!doc.hidden, run: toggleVisibility },
  target: { icon: () => "fa-solid fa-bullseye", label: doc => (doc.object?.isTargeted ? "HUD.Untarget" : "HUD.Target"),
    state: doc => !!doc.object?.isTargeted, run: toggleTarget },
  combat: { icon: () => "fa-solid fa-swords", label: doc => (doc.inCombat ? "HUD.ExitCombat" : "HUD.EnterCombat"),
    state: doc => !!doc.inCombat, run: toggleCombat }
};

/** The palettes: the button's look and label, the choices, what a choice does (`button`: 0 left, 2 right; `grid`: images only). */
const PALETTES = {
  levels: { look: () => ({ icon: "fa-solid fa-layer-group" }), label: "HUD.ChangeLevel", choices: levelChoices, pick: setLevel },
  statuses: { look: () => ({ img: CONFIG.controlIcons.effects }), label: "HUD.AssignStatusEffects", choices: statusChoices,
    pick: (doc, id, button) => toggleStatus(doc, id, button), grid: true, rightClick: true },
  // As the Token HUD: the current action's image, or its icon.
  movement: { look: doc => CONFIG.Token.movement.actions[doc.movementAction] ?? { icon: "fa-solid fa-person-walking" },
    label: "HUD.SelectMovementAction", choices: movementChoices, pick: setMovementAction }
};

/** Runs a control's action; a failure is logged and shown to the user (the core's own refusals are shown by the action itself). */
async function act(id, fn) {
  try { await fn(); }
  catch(err) {
    log(`menu HUD ${id}`, err);
    ui.notifications.warn(loc("Menu.HudEchec", { error: err.message }));
  }
}

/** The column on screen: its token and how each control repaints from the token's current state. */
let live = null;

/** Paints one button from the token's current state. */
function paint(button, control, doc) {
  const label = game.i18n.localize(control.label(doc));
  button.innerHTML = `<i class="${control.icon(doc)}" inert></i>`;
  button.setAttribute("aria-label", label);
  button.dataset.tooltip = label;
  const state = control.state(doc);
  if ( state === null ) button.removeAttribute("aria-pressed");
  else button.setAttribute("aria-pressed", String(state));
  button.classList.toggle("active", state === true);
}

function makeButton(id, doc, close, track) {
  const control = BUTTONS[id];
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.control = id;
  paint(button, control, doc);
  button.addEventListener("click", async event => {
    event.preventDefault();
    event.stopPropagation();
    if ( control.closes ) close();
    button.disabled = true;
    await act(id, () => control.run(doc));
    button.disabled = false;
    if ( button.isConnected ) paint(button, control, doc);
  });
  track(() => { if ( !button.disabled ) paint(button, control, doc); });
  return button;
}

/**
 * A field: `read()` the value shown, `write(text)` what Enter or leaving the field does. The value shown again after the write.
 * `disabled()`: as the Token HUD (elevation: a locked token, a player while paused; a bar that cannot be edited).
 */
function makeField(id, { label, className, read, write, disabled=() => false }, track) {
  const input = document.createElement("input");
  input.type = "text";
  input.dataset.control = id;
  input.classList.add(...className.split(" "));
  input.setAttribute("aria-label", label);
  input.dataset.tooltip = label;
  let shown = input.value = read();
  input.disabled = disabled();
  // Applied only when the user changed the text shown: never a value the field showed before someone else's change (an attack, a
  // move DAS's refusal window let through later).
  let busy = false;
  const apply = async () => {
    if ( busy || (input.value === shown) ) return;
    busy = true;
    input.disabled = true;
    await act(id, () => write(input.value));
    busy = false;
    if ( input.isConnected ) { input.disabled = disabled(); input.value = shown = read(); }
  };
  // The token changed: the field shows its new value, unless the user is typing.
  track(() => {
    if ( busy ) return;
    input.disabled = disabled();
    const edited = input.value !== shown;
    shown = read();
    if ( !edited ) input.value = shown;
  });
  input.addEventListener("keydown", event => {
    if ( event.key === "Enter" ) { event.preventDefault(); apply(); }
    event.stopPropagation();   // the menu's keys (Escape, Shift) and the core's keybindings stay out of the field
  });
  input.addEventListener("change", apply);
  return input;
}

/** The elevation field, as the Token HUD's (from the viewed level's base; disabled on a locked token, and for a player while paused). */
function makeElevation(doc, track) {
  return makeField("elevation", { label: game.i18n.localize("HUD.Elevation"), className: "elevation",
    disabled: () => !!doc.locked || (game.paused && !game.user.isGM),
    read: () => String(Math.round(shownElevation(doc) * 100) / 100), write: text => setElevation(doc, text) }, track);
}

/** The bar fields, bar 2 above bar 1 as in the Token HUD; none when the token shows no bar. */
function makeBars(doc, track) {
  return ["bar2", "bar1"].map(bar => {
    const data = barOf(doc, bar);
    if ( !data ) return null;
    return makeField(bar, { label: data.attribute, className: `bar ${bar}`, disabled: () => !barOf(doc, bar)?.editable,
      read: () => String(barOf(doc, bar)?.value ?? ""), write: text => setBar(doc, bar, text) }, track);
  }).filter(Boolean);
}

/** MNU-40: an open palette stays inside the window — moved up when it would pass the bottom, to the left when it would pass the right. */
function keepInside(list) {
  const r = list.getBoundingClientRect();
  if ( r.bottom > window.innerHeight ) list.style.top = `${Math.max(0, list.offsetTop - (r.bottom - window.innerHeight) - 4)}px`;
  if ( r.right > window.innerWidth ) list.classList.add("left");
}

/** A palette's button; its list opens on the right of the column (one at a time) and stays open between clicks. */
function makePalette(id, doc, column, track) {
  const palette = PALETTES[id];
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.control = id;
  button.setAttribute("aria-haspopup", "true");
  button.setAttribute("aria-expanded", "false");
  const label = game.i18n.localize(palette.label);
  button.setAttribute("aria-label", label);
  button.dataset.tooltip = label;
  const paintButton = () => {
    const { icon, img } = palette.look(doc);
    button.innerHTML = img ? `<img src="${img}" alt="">` : `<i class="${icon}" inert></i>`;
  };
  paintButton();
  const fill = list => {
    list.replaceChildren(...palette.choices(doc).map(choice => {
      const entry = document.createElement("button");
      entry.type = "button";
      entry.dataset.choice = choice.id;
      entry.setAttribute("aria-pressed", String(!!choice.active));
      entry.classList.toggle("active", !!choice.active);
      entry.classList.toggle("overlay", !!choice.overlay);
      if ( palette.grid ) {
        entry.innerHTML = `<img src="${choice.img}" alt="">`;
        entry.setAttribute("aria-label", choice.label);
        entry.dataset.tooltipText = choice.label;
      } else {
        entry.innerHTML = choice.img ? `<img src="${choice.img}" alt=""> <span></span>` : `<i class="${choice.icon ?? "fa-solid fa-circle-dot"} fa-fw" inert></i> <span></span>`;
        entry.querySelector("span").textContent = choice.label;
      }
      const pick = async (event, button) => {
        event.preventDefault();
        event.stopPropagation();
        await act(id, () => palette.pick(doc, choice.id, button));
        if ( list.isConnected ) { fill(list); paintButton(); }
      };
      entry.addEventListener("click", event => pick(event, 0));
      if ( palette.rightClick ) entry.addEventListener("contextmenu", event => pick(event, 2));
      return entry;
    }));
  };
  button.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    const open = column.querySelector(":scope > .hud-palette");
    const same = open?.dataset.palette === id;
    open?.remove();
    for ( const b of column.querySelectorAll("button[aria-expanded]") ) b.setAttribute("aria-expanded", "false");
    if ( same ) return;
    const list = document.createElement("div");
    list.classList.add("hud-palette", ...(palette.grid ? ["grid"] : []));
    list.dataset.palette = id;
    list.setAttribute("role", "menu");
    fill(list);
    list.style.top = `${button.offsetTop}px`;
    column.append(list);
    keepInside(list);
    button.setAttribute("aria-expanded", "true");
  });
  track(() => {
    paintButton();
    const list = column.querySelector(`:scope > .hud-palette[data-palette="${id}"]`);
    if ( list ) fill(list);
  });
  return button;
}

/**
 * MNU-32: may this user open this token's Token HUD? As the core (`Token#_canHUD`, client/canvas/placeables/token.mjs:4780): a GM, or
 * an owner of its actor.
 */
const mayUseHud = doc => game.user.isGM || (doc.actor?.testUserPermission(game.user, "OWNER") ?? false);

/** The controls this user has on this token's column, in order (empty when it has none). */
function controlsOn(doc) {
  if ( !hudColumnOn() || !doc?.object || !mayUseHud(doc) || !hasActorMenu(doc) ) return [];
  return hudControlsFor({ chosen: chosenHudControls(), isGM: game.user.isGM, canConfigure: game.user.can("TOKEN_CONFIGURE"),
    canCombat: ui.combat !== null })
    // As the Token HUD: the level palette only on a scene with two levels or more; the bars only when the token shows one.
    .filter(id => ((id !== "levels") || (levelChoices(doc).length > 1)) && ((id !== "bars") || !!barOf(doc, "bar1") || !!barOf(doc, "bar2")));
}

/** Would this token's menu show a column to this user? (A player's own token opens its menu for the column alone, MNU-32.) */
export const hasHudColumn = target => controlsOn(target?.document ?? target).length > 0;

/**
 * The column for the menu of `target`, or null when it has none (setting off, a player, not an actor's menu, nothing to show).
 * @param {TokenDocument} target
 * @param {{ close: () => void }} options  `close`: closes the menu (a control that opens a window)
 * @returns {HTMLElement|null}
 */
export function buildHudColumn(target, { close }) {
  const doc = target?.document ?? target;
  const ids = controlsOn(doc);
  if ( !ids.length ) return null;
  const column = document.createElement("div");
  column.classList.add("hud-column");
  column.setAttribute("role", "toolbar");
  column.setAttribute("aria-orientation", "vertical");
  const refresh = [];
  const track = fn => refresh.push(fn);
  for ( const id of ids ) {
    if ( id in BUTTONS ) column.append(makeButton(id, doc, close, track));
    else if ( id === "elevation" ) column.append(makeElevation(doc, track));
    else if ( id === "bars" ) column.append(...makeBars(doc, track));
    else column.append(makePalette(id, doc, column, track));   // levels, statuses, movement
  }
  if ( !column.children.length ) return null;
  live = { column, doc, refresh };
  return column;
}

/** Repaints the column on screen, once per frame however many changes arrive. */
let queued = false;
function refreshLive() {
  if ( !live || queued ) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    if ( !live?.column.isConnected ) { live = null; return; }
    for ( const fn of live.refresh ) fn();
  });
}

/** Is this actor the one of the column's token (a linked actor, or an unlinked token's own)? */
const ofLive = actor => !!actor && !!live && ((actor === live.doc.actor) || (actor.uuid === live.doc.actor?.uuid));

/**
 * Does this effect belong to the column's token? Its parents are walked up: the actor (linked), the item, and for an unlinked token
 * the token itself — its effects may come with the token's ActorDelta as parent (core client-backend.mjs, `#adjustActorDeltaRequest`;
 * adapter/attack/grapple.mjs `actorOfEffect`). On 14.371 the hook was seen with the synthetic actor as parent: both are matched.
 */
function effectOfLive(effect) {
  for ( let parent = effect?.parent, depth = 0; parent && (depth < 4); parent = parent.parent, depth++ ) {
    if ( (parent === live?.doc) || ofLive(parent) ) return true;
  }
  return false;
}

/** The menu closed: the column is let go (its controls are no longer repainted). */
export function forgetHudColumn() {
  live = null;
}

/** MNU-34 to MNU-38: the open column follows its token — moves, statuses, bars, target, combat, lock, pause. */
export function registerHudColumn() {
  const label = "menu HUD column: not repainted";
  route("updateToken", doc => { if ( doc === live?.doc ) refreshLive(); }, { always: true, label });
  route("updateActor", actor => { if ( ofLive(actor) ) refreshLive(); }, { always: true, label });
  for ( const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) {
    route(hook, effect => { if ( effectOfLive(effect) ) refreshLive(); }, { always: true, label });
  }
  route("targetToken", (user, token) => { if ( (user === game.user) && (token.document === live?.doc) ) refreshLive(); }, { always: true, label });
  for ( const hook of ["createCombatant", "deleteCombatant", "deleteCombat"] ) route(hook, () => refreshLive(), { always: true, label });
  route("pauseGame", () => refreshLive(), { always: true, label });
}
