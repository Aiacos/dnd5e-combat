/**
 * The engine's context menu (right-click): opened, drawn, rebuilt in place, read by `api.ui`. What it is about and its entries come
 * from ui/menu-target.mjs, the entries themselves from ui/menu-entries-*.mjs.
 */

import { MODULE_ID } from "../constants.mjs";
import { menuShiftEvent } from "../core/table/actor-menu.mjs";
import { arrangeEntries, groupOf, separatorsBefore } from "../core/table/menu-groups.mjs";
import { loc } from "../runtime/shared.mjs";
import { offensiveInRed } from "./actor-menu.mjs";
import { hideHitChance } from "./hitchance.mjs";
import { doorEntries } from "./menu-entries-place.mjs";
import { buildHudColumn, forgetHudColumn, hasHudColumn } from "./menu-hud-column.mjs";
import { clearMenuOutline, outlinePointed, outlineTarget } from "./menu-outline.mjs";
import { buildPortraits, buildTargetName, portraitKey } from "./menu-portraits.mjs";
import { stackOf, targetOffered } from "./menu-stack.mjs";
import { entriesOf, menuOf, squareTarget, tokenTarget } from "./menu-target.mjs";
import { actingToken, exclusive } from "./pointer.mjs";
import { clearPreview, previewMenuAttack, refusalFor } from "./pointer-mouse.mjs";
import { buildQuickConditionsDrawer } from "./quick-conditions.mjs";
import { applyTheme } from "./theme.mjs";

/* -------------------------------------------- */
/*  The menu on screen                          */
/* -------------------------------------------- */

export let menu = null;
/**
 * What the open menu is about, to rebuild it in place: `{ target, stack, spot, point, hidden, shown }` (ui/menu-target.mjs; `stack`:
 * the targets shown as portraits, MNU-101, empty for a single element, and `spot` the point of the scene they lie under; `hidden`: §16.44, the
 * offensive actions of a neutral or friendly creature are left out, Shift held **once the menu is open** shows them; `shown`: they
 * are shown now; `named`: the menu opened from a chip of the dynamic stack — its first line names what it is about,
 * with no portrait beside it). Null for a menu of plain entries (a flight of stairs, the unarmed choice).
 */
let menuState = null;
/** #33 : une attaque du menu est survolée — sa pastille (chance de toucher, abri) et sa ligne sont affichées. */
let menuPreview = false;
export function closeMenu() {
  menu?.remove();
  menu = null;
  menuState = null;
  forgetHudColumn();
  endMenuPreview();
  clearMenuOutline();
}

function endMenuPreview() {
  if ( !menuPreview ) return;
  menuPreview = false;
  hideHitChance();
}

/** La ligne d'aide d'un menu dont les actions offensives sont cachées. */
const shiftHint = () => ({ hint: true, icon: "fa-solid fa-keyboard", label: loc("Menu.MajOffensives") });

/**
 * Opens a menu of plain entries, about nothing in particular.
 * @param {{ clientX: number, clientY: number }} event
 * @param {object[]} entries
 */
export function openMenu(event, entries) {
  closeMenu();
  if ( !entries.length ) return;
  clearPreview();   // #33 : la pastille et la ligne du survol du canevas laissent place à celles du menu
  renderMenu({ clientX: event.clientX, clientY: event.clientY }, entries, null);
}

/** The token a target is about, or null: its menu carries the quick-conditions drawer and the Token HUD column. */
const tokenOf = target => (target.kind === "token") ? target.document : null;

/**
 * Opens the menu of a target (ui/menu-target.mjs) at the pointer. With nothing to offer, no menu.
 * @param {{ clientX: number, clientY: number }} event
 * @param {object} target
 * @param {object[]} [stack]  every target under the pointer, `target` included, when there are several (ui/menu-stack.mjs `stackOf`)
 * @param {{ x: number, y: number }} [under]  the point of the scene `stack` lies under, when the map may have moved since the click
 * @param {{ named?: boolean }} [options]  `named`: the menu's first line names the target even with no portrait (ui/stack-unfold.mjs)
 */
export function openTargetMenu(event, target, stack=[], under=null, { named=false }={}) {
  const about = tokenOf(target);
  // #470: Foundry's HUD may still be open on another token — the menu takes its place, as the core's own right-click would.
  if ( about && !target.token && canvas.hud.token?.rendered ) canvas.hud.token.close();
  const { entries, hidden } = menuOf(target);
  closeMenu();
  // MNU-32: a token with no entry still opens its menu for its Token HUD column (Shift + right-click on one's own token).
  if ( !entries.length && !(about && hasHudColumn(about)) ) return;
  clearPreview();
  const spot = stack.length ? (under ?? canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY })) : null;
  menuState = { target, stack, spot, point: { clientX: event.clientX, clientY: event.clientY }, hidden, shown: false, named };
  drawState(entries);
}

/** Draws `menuState`; `entries`: its calm entries when already read. */
function drawState(entries=null) {
  const { target, stack, point, hidden, shown, named } = menuState;
  const list = shown ? entriesOf(target, { aggressive: true }) : (entries ?? entriesOf(target));
  renderMenu(point, (hidden && !shown) ? [...list, shiftHint()] : list, tokenOf(target), (stack.length || named) ? { stack, target } : null);
  if ( stack.length ) outlineTarget(target);   // MNU-120: the frame on the scene goes with the portraits
  else clearMenuOutline();
}

/**
 * MNU-104, MNU-107: a portrait was chosen — the same menu, at the same place and for the same acting token, about another element.
 * Nothing is selected. What left or hid since the menu opened loses its portrait; the one chosen gone, the menu stays as it is.
 */
function retarget(target) {
  if ( !menu || !menuState ) return;
  const stack = menuState.stack.filter(t => (t === menuState.target) || targetOffered(t));
  if ( stack.includes(target) ) {
    const { entries, hidden } = menuOf(target);
    menuState = { ...menuState, target, hidden, shown: false };
    menuState.stack = stack.filter(targetOffered);
    redraw(entries);
  }
  else {
    menuState.stack = stack;
    redraw();
  }
}

/**
 * MNU-112: a right-click on a portrait — its creature is selected instead of what was, and the menu, at the same place, becomes its own.
 * With nothing to offer on itself, it is selected and the menu closes. Its level is not the one viewed: Foundry views it, which redraws
 * the canvas and closes the menu; the menu is back once that is done, if the creature is still the one selected.
 */
function selectPortrait({ document }) {
  if ( !menuState ) return;
  const { point, spot, stack } = menuState;
  const { level } = document._source;
  const elsewhere = level !== canvas.level.id;
  if ( !document.object?.control({ releaseOthers: true }) ) return;
  const open = () => {
    const target = tokenTarget(document, document);
    openTargetMenu(point, target, stackOf(spot, target, stack), spot);
  };
  if ( !elsewhere ) return open();
  closeMenu();
  // At the end of the first frame drawn there: the tokens have their click area, and what the creature sees is known.
  Hooks.once("canvasReady", () => canvas.app.ticker.addOnce(() => {
    if ( (canvas.level.id === level) && document.object?.controlled && !menu ) open();
  }, null, PIXI.UPDATE_PRIORITY.UTILITY));
}

/** Draws the open menu again, in place. */
function redraw(entries=null) {
  menu.remove();
  forgetHudColumn();
  endMenuPreview();   // l'entrée survolée disparaît avec l'ancien menu
  if ( menuState.stack.length < 2 ) menuState.stack = [];
  drawState(entries);
}

/** §411 : la raison pour laquelle une entrée d'attaque serait refusée (sans chercher de chemin : le survol le montre), ou null. */
function entryRefusal(entry) {
  if ( !entry.preview ) return null;
  const { token, target, activity, mode } = entry.preview;
  try { return refusalFor(token, target, activity, null, mode ?? null); }
  catch(err) { console.warn(`${MODULE_ID} | menu refusal`, err); return null; }
}

/**
 * Draws the menu; `about`: the token it is about, or null; `portraits`: `{ stack, target }` when several elements lie under the
 * pointer — an empty `stack`: the target's name alone, no portrait.
 */
function renderMenu(point, entries, about, portraits=null) {
  menu = document.createElement("nav");
  menu.classList.add("dnd5e-combat-menu");
  applyTheme(menu, { onMap: true });   // the suite's theme; a menu on the map stays dark in the light theme
  if ( portraits ) menu.append(buildTargetName(portraits.target));
  const red = offensiveInRed();
  const arranged = arrangeEntries(entries);
  const separators = separatorsBefore(arranged);
  for ( const [i, entry] of arranged.entries() ) {
    if ( separators[i] ) {   // MNU-81: a thin line between two categories
      const line = document.createElement("div");
      line.classList.add("dnd5e-combat-menu-separator");
      line.setAttribute("role", "separator");
      menu.append(line);
    }
    if ( entry.hint ) {
      const hint = document.createElement("div");
      hint.classList.add("hint");
      hint.innerHTML = `<i class="${entry.icon}"></i> <span></span>`;
      hint.querySelector("span").textContent = entry.label;
      menu.append(hint);
      continue;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = `<i class="${entry.icon}"></i> <span></span>`;
    button.querySelector("span").textContent = entry.label;
    // §411 (issue #44, lot 4) : une attaque refusée (hors de portée, autre plan, pas un ennemi…) reste au menu, grisée, sa raison en
    // infobulle — le clic ouvre la fenêtre de légalité, d'où l'on peut forcer.
    const refused = entryRefusal(entry);
    if ( refused ) { button.classList.add("refused"); button.title = refused; }
    // MNU-21 (#460): the user's choice, offensive entries in red (a refused one stays greyed, MNU-22).
    if ( entry.offensive && red ) button.classList.add("offensive");
    button.addEventListener("click", event => { closeMenu(); exclusive(() => entry.run(event)); });
    // #33 : survoler une attaque montre, sous le menu, la même pastille que le survol de la cible (et la ligne de visée).
    if ( entry.preview ) {
      const { token, target, activity, mode } = entry.preview;
      button.addEventListener("pointerenter", () => {
        if ( !menu ) return;
        menuPreview = true;
        try { previewMenuAttack(menu.getBoundingClientRect(), token, target, activity, mode ?? null); }
        catch(err) { console.warn(`${MODULE_ID} | menu attack preview`, err); }
      });
      button.addEventListener("pointerleave", endMenuPreview);
    }
    menu.append(button);
  }
  // Kept inside the window, again each time the drawer changes height.
  const element = menu;
  const place = () => {
    if ( !element.isConnected ) return;
    // MNU-40 (#460): the Token HUD column sits on the right of the entries; the whole stays inside the window.
    const column = element.querySelector(":scope > .hud-column");
    const outside = column && !element.classList.contains("hud-only");
    const w = element.offsetWidth + (outside ? column.offsetWidth + 4 : 0);
    const strip = element.querySelector(":scope > .dnd5e-combat-menu-portraits");   // MNU-103: on the left, inside the window too
    const h = Math.max(element.offsetHeight, column?.offsetHeight ?? 0, strip?.offsetHeight ?? 0);
    element.style.left = `${Math.max(strip ? strip.offsetWidth + 8 : 4, Math.min(point.clientX, window.innerWidth - w - 4))}px`;
    element.style.top = `${Math.max(4, Math.min(point.clientY, window.innerHeight - h - 4))}px`;
  };
  // GM, on a token: the quick-conditions drawer (cover, favourite conditions) under the entries.
  const drawer = about ? buildQuickConditionsDrawer(about, { onResize: place }) : null;
  if ( drawer ) menu.append(drawer);
  // MNU-31 (#460): the Token HUD controls the user chose, on the right (first child: the entries and the drawer keep their place).
  const column = about ? buildHudColumn(about, { close: closeMenu }) : null;
  if ( column ) menu.prepend(column);
  // The column alone (no entry, no drawer): the menu is just the column, without an empty box beside it.
  if ( column && !entries.length && !drawer && !portraits ) menu.classList.add("hud-only");
  if ( portraits?.stack.length ) menu.prepend(buildPortraits(portraits.stack, portraits.target, { pick: retarget, select: selectPortrait, point: outlinePointed }));
  document.body.append(menu);
  menu.querySelector('.dnd5e-combat-menu-portraits [aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  place();
}

/* -------------------------------------------- */
/*  For an interface (`api.ui`)                 */
/* -------------------------------------------- */

/**
 * Opens the engine's context menu of `target` for the token in hand or, for the GM with no token selected, what needs no acting
 * creature (#470), as a right-click on it does (its own menu on itself), at `point` (`{ clientX, clientY }`; absent: on the
 * token). Returns the menu's element, or null when there is none (another scene, nothing to offer, no token in hand). For an
 * interface that opens the menu without the mouse.
 * @param {Token|TokenDocument} target
 * @param {{ clientX: number, clientY: number }} [point]
 * @returns {HTMLElement|null}
 */
export function showTokenMenu(target, point=null) {
  const me = actingToken();
  const doc = target?.document ?? target;
  if ( !doc?.object || !sameSceneForMenu(me, doc) ) return null;
  openTargetMenu(screenPoint(point, doc.object.center), tokenTarget(doc, me));
  return menu;
}

/** Where a menu opens: the point of the screen given, else that point of the scene. */
function screenPoint(at, scenePoint) {
  if ( Number.isFinite(at?.clientX) && Number.isFinite(at?.clientY) ) return at;
  const { x, y } = canvas.clientCoordinatesFromCanvas(scenePoint);
  return { clientX: x, clientY: y };
}

/**
 * MNU-72: opens the menu of a square (`point`: `{ x, y }` of the viewed scene) as a right-click there does, for the token in hand or, for
 * the GM with none, with `token: null`; at `at` (`{ clientX, clientY }`; absent: on the point). Returns the menu's element, or null when
 * there is none (a player with no token in hand, another scene, nothing to offer).
 * @param {{ x: number, y: number }} point
 * @param {{ clientX: number, clientY: number }} [at]
 * @returns {HTMLElement|null}
 */
export function showGroundMenu(point, at=null) {
  const target = groundTarget(point);
  if ( !target ) return null;
  openTargetMenu(screenPoint(at, target.point), target);
  return menu;
}

/** The square at a point of the scene as this user may have its menu, or null. #470: the GM with no token in hand, `token: null`. */
function groundTarget(point) {
  const me = actingToken();
  if ( !me && !game.user.isGM ) return null;
  if ( (me && (me.parent !== canvas.scene)) || !Number.isFinite(point?.x) || !Number.isFinite(point?.y) ) return null;
  return squareTarget({ x: point.x, y: point.y }, me);
}

/**
 * §41.4 : les entrées du menu contextuel d'un token (#470: the GM with no token selected gets those that need no acting creature; a
 * player, or several tokens selected: none), pour une interface qui veut les offrir ailleurs que sur le canevas
 * (le portrait du Groupe de Darsh UI DnD5) : ce que le token en main (le seul contrôlé, à soi) peut faire de celui-là —
 * les mêmes que le clic droit, entrées des modules voisins comprises, sans les actions offensives sur une créature qui
 * n'est pas hostile. Vide sans token en main, ou sur une autre scène. `run(event)` joue l'entrée (une à la fois). §411 : `refused`, la
 * raison d'une attaque refusée (à griser ; le clic ouvre la fenêtre de légalité, d'où l'on peut forcer). `group`: the entry's
 * category, absent when it has none (MNU-83); the entries come in the menu's order, which draws a line where `group` changes.
 * @param {Token|TokenDocument} target
 * @returns {{icon: string, label: string, group?: string, refused?: string, run: (event?: Event) => void}[]}
 */
export function menuEntriesFor(target) {
  const me = actingToken();
  const doc = target?.document ?? target;
  if ( !sameSceneForMenu(me, doc) ) return [];
  // §411 : `refused` — la raison d'une attaque que la fenêtre de légalité dira (l'entrée reste cliquable : on peut forcer).
  return publicEntries(entriesOf(tokenTarget(doc, me)).filter(e => !e.hint));
}

/** MNU-83: the entries as `api.ui` gives them — the menu's order, `group` and `refused` only when there is one. */
function publicEntries(entries) {
  return arrangeEntries(entries).map(e => {
    const refused = entryRefusal(e);
    return { icon: e.icon, label: e.label, ...(groupOf(e) ? { group: groupOf(e) } : {}), ...(refused ? { refused } : {}),
      run: event => exclusive(() => e.run(event)) };
  });
}

/**
 * #470 (MNU-69, MNU-70): is `doc` a token whose menu may be read now — on the scene of the token in hand or, for the GM with no
 * token selected, on the viewed scene? Never for a player with no token in hand, nor with several tokens selected.
 */
function sameSceneForMenu(me, doc) {
  if ( !doc?.parent ) return false;
  return me ? (doc.parent === me.parent) : (game.user.isGM && !canvas.tokens?.controlled.length && (doc.parent === canvas.scene));
}

/**
 * Le menu d'une porte (`wall` : Wall, WallDocument ou id) et celui d'une case (`point` : `{ x, y }` de la scène) pour le token en
 * main, comme `menuEntriesFor` : les mêmes entrées que le clic droit, celles des voisins comprises (`doorMenu` §247, `groundMenu`
 * §243). Vides sans token en main ou sur une autre scène.
 */
export function doorMenuFor(wall) {
  const me = actingToken();
  const placeable = (typeof wall === "string") ? canvas.walls?.get(wall) : (wall?.object ?? wall);
  // #470: the GM with no token in hand gets the menu of the viewed scene, with `token: null`.
  const scene = me ? me.parent : (game.user.isGM ? canvas.scene : null);
  if ( !scene || !placeable?.isDoor || (placeable.document.parent !== scene) ) return [];
  return publicEntries(doorEntries(me, placeable));
}
/**
 * Le menu d'une case (`point` : `{ x, y }` de la scène) pour le token en main : `[{ icon, label, group?, run }]`, voisins compris ; vide sans token
 * en main.
 */
export function groundMenuFor(point) {
  const target = groundTarget(point);
  return target ? publicEntries(entriesOf(target)) : [];
}

/** MNU-122: a key pressed while the menu shows portraits — Up, Down and Enter are the column's, never the scene's (a token that moves). */
export function onMenuPortraitKey(event) {
  if ( !menuState?.stack.length || !menu?.isConnected ) return;
  const done = portraitKey(menu, event);
  if ( !done ) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  // The menu was drawn again: the keyboard stays on the portrait it chose.
  if ( done === "chosen" ) menu?.querySelector('.dnd5e-combat-menu-portraits [aria-pressed="true"]')?.focus();
}

/**
 * Shift pressed or released, menu open: the offensive actions show or hide (§16.44). MNU-13 (#460): the auto-repeat of a Shift held
 * since the right-click that opened the menu changes nothing — a new press does.
 */
export function onMenuShift(event) {
  if ( !menuShiftEvent(event) || !menu || !menuState?.hidden ) return;
  if ( event.target?.closest?.(".dnd5e-combat-menu input") ) return;   // #460: Shift typed in a field of the HUD column (« +5 »)
  const shown = event.type === "keydown";
  if ( shown === menuState.shown ) return;
  menuState.shown = shown;
  redraw();
}
