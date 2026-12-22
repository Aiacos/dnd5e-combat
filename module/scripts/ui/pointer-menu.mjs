/**
 * Le menu contextuel du moteur (clic droit) : déplacement, saut, attaques, portes, escaliers, soi-même, familier, suivre, fins
 * d'effets. Extrait d'ui/pointer.mjs.
 */

import { isObjectToken } from "../adapter/movement/bodies.mjs";
import { MODULE_ID } from "../constants.mjs";
import { canBeThrown } from "../adapter/turn/turn.mjs";
import { areAdjacent } from "../adapter/effects/conditions.mjs";
import { readUnitFactors } from "../adapter/movement/units.mjs";
import { isNonLethal, isKnockedOut, setNonLethal } from "../adapter/health/knockout.mjs";
import { firstAid } from "../runtime/health/knockout.mjs";
import { administerPotion } from "../runtime/items/potion-choice.mjs";
import { healingPotionActivity } from "../adapter/items/potions.mjs";
import { stairsDestinations } from "../adapter/movement/movement.mjs";
import { grappleShoveOf, unarmedAttackOf, helpActivityOf } from "../adapter/turn/basics.mjs";
import { pilotOf, commandActivities, commandLabel, transposeOf } from "../adapter/summons/pilot.mjs";
import { grappleEffectsOf, grapplerOf } from "../adapter/attack/grapple.mjs";
import { weaponAttacks, hostileTo, moveTo, jumpTo, transpose, takeStairs } from "../runtime/engine/actions.mjs";
import { leaderOf, canFollow, follow, unfollow } from "../runtime/movement/follow.mjs";
import { canDismiss, dismissPilot, useCommand } from "../runtime/summons/pilot.mjs";
import { canPocket, canRecall, pocketedFamiliar, dismissFamiliar } from "../runtime/summons/familiar.mjs";
import { revertActivityOf } from "../adapter/characters/wildshape.mjs";
import { formRevertOf } from "../adapter/monsters/coven.mjs";
import { revertShape } from "../runtime/monsters/coven.mjs";
import { traceAttacks } from "../adapter/effects/traces.mjs";
import { tetheredToken, tetherItems, tetherRuleOf } from "../adapter/spells/tether.mjs";
import { leaveForm } from "../runtime/characters/wildshape.mjs";
import { canStandUp, standUp } from "../runtime/movement/prone.mjs";
import { upkeepsOf, canMaintain, maintain } from "../runtime/spells/control.mjs";
import { escapableRestraintsOf } from "../adapter/effects/escape.mjs";
import { escapeGrapple, holdsOf, releaseGrapple } from "../runtime/attack/grapple.mjs";
import { ownEndingsOf, endingsOn, endFor } from "../runtime/effects/action-end.mjs";
import { doorState, setDoorOpen, setDoorLocked, pickLock, forceDoor, unlockWithKey, lockEntriesFor, hasLockTries, resetLockTries } from "../runtime/movement/doors.mjs";
import { swallowerOf } from "../adapter/monsters/swallow.mjs";
import { loc, notice } from "../runtime/shared.mjs";
import { effectOfProfile } from "../adapter/engine/usage.mjs";
import { wallsOfCaster } from "../adapter/areas/wall-side.mjs";
import { flipWallSide } from "../runtime/areas/wall-side.mjs";
import { pickUpEntries } from "../runtime/items/scatter.mjs";
import { igniteEntries } from "../runtime/areas/flammable.mjs";
import { burningEntries } from "../runtime/effects/burning.mjs";
import { climbEntries } from "../runtime/movement/climb.mjs";
import { flightEntries } from "../runtime/movement/altitude.mjs";
import { standingMasteryEntries } from "./standing-mastery.mjs";
import { actingToken, engageWith, exclusive, inCombat, observe } from "./pointer.mjs";
import { down, startRecall, clearPreview, previewMenuAttack, refusalFor } from "./pointer-mouse.mjs";
import { hideHitChance } from "./hitchance.mjs";
import { groupRollEntry } from "./group-roll.mjs";
import { debugMenuEntry } from "./debug-report.mjs";
import { effectApplierEntry } from "./effect-applier.mjs";
import { setHeroic } from "../runtime/rolls/heroic.mjs";
import { atCostMenuEntry } from "./success-at-cost.mjs";
import { armCatalyst, catalystArmed, catalystOf } from "../runtime/characters/catalyst.mjs";
import { forceWait, waitsOf } from "../runtime/table/player-waits.mjs";
import { commandActivitiesFor, mountEntry } from "../runtime/summons/mount.mjs";
import { endMark, marksOf } from "../runtime/effects/use-mark.mjs";
import { applyTheme } from "./theme.mjs";
import { buildQuickConditionsDrawer } from "./quick-conditions.mjs";
import { menuShiftEvent, offensiveFlags } from "../core/table/actor-menu.mjs";
import { MENU_GROUPS, arrangeEntries, groupOf, separatorsBefore, squareEntries, tagEntries } from "../core/table/menu-groups.mjs";
import { createOnCanvasActive } from "../runtime/table/create-on-canvas.mjs";
import { offensiveInRed } from "./actor-menu.mjs";
import { buildHudColumn, forgetHudColumn, hasHudColumn } from "./menu-hud-column.mjs";

/* -------------------------------------------- */
/*  Menu contextuel                             */
/* -------------------------------------------- */

export let menu = null;
/**
 * §16.44 : le menu d'un token neutre ou amical cache ses actions offensives ; **une fois le menu ouvert**, Maj tenue les montre
 * (relâchée, elles se cachent). `{ point, build(aggressive), hidden, shown }`, ou null.
 */
let menuSource = null;
/** #33 : une attaque du menu est survolée — sa pastille (chance de toucher, abri) et sa ligne sont affichées. */
let menuPreview = false;
/** The token the open menu is about (a token's menu, the GM's own included), or null: the GM's quick-conditions drawer is for it. */
let menuTarget = null;
export function closeMenu() {
  menu?.remove();
  menu = null;
  menuSource = null;
  menuTarget = null;
  forgetHudColumn();
  endMenuPreview();
}

function endMenuPreview() {
  if ( !menuPreview ) return;
  menuPreview = false;
  hideHitChance();
}

/** La ligne d'aide d'un menu dont les actions offensives sont cachées. */
const shiftHint = () => ({ hint: true, icon: "fa-solid fa-keyboard", label: loc("Menu.MajOffensives") });

/**
 * @param {{ clientX: number, clientY: number }} event
 * @param {object[]} entries
 * @param {object|null} [source]         §16.44: how to rebuild the menu when Shift shows the offensive actions
 * @param {TokenDocument|null} [target]  the token this menu is about: the GM gets the quick-conditions drawer under its entries
 */
export function openMenu(event, entries, source=null, target=null) {
  closeMenu();
  // MNU-32: a token with no entry still opens its menu for its Token HUD column (Shift + right-click on one's own token).
  if ( !entries.length && !(target && hasHudColumn(target)) ) return;
  clearPreview();   // #33 : la pastille et la ligne du survol du canevas laissent place à celles du menu
  menuTarget = target;
  renderMenu({ clientX: event.clientX, clientY: event.clientY }, entries);
  menuSource = source;
}

/** §411 : la raison pour laquelle une entrée d'attaque serait refusée (sans chercher de chemin : le survol le montre), ou null. */
function entryRefusal(entry) {
  if ( !entry.preview ) return null;
  const { token, target, activity, mode } = entry.preview;
  try { return refusalFor(token, target, activity, null, mode ?? null); }
  catch(err) { console.warn(`${MODULE_ID} | menu refusal`, err); return null; }
}

function renderMenu(point, entries) {
  menu = document.createElement("nav");
  menu.classList.add("dnd5e-combat-menu");
  applyTheme(menu, { onMap: true });   // the suite's theme; a menu on the map stays dark in the light theme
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
    const h = Math.max(element.offsetHeight, column?.offsetHeight ?? 0);
    element.style.left = `${Math.max(4, Math.min(point.clientX, window.innerWidth - w - 4))}px`;
    element.style.top = `${Math.max(4, Math.min(point.clientY, window.innerHeight - h - 4))}px`;
  };
  // GM, on a token: the quick-conditions drawer (cover, favourite conditions) under the entries.
  const drawer = menuTarget ? buildQuickConditionsDrawer(menuTarget, { onResize: place }) : null;
  if ( drawer ) menu.append(drawer);
  // MNU-31 (#460): the Token HUD controls the user chose, on the right (first child: the entries and the drawer keep their place).
  const column = menuTarget ? buildHudColumn(menuTarget, { close: closeMenu }) : null;
  if ( column ) menu.prepend(column);
  // The column alone (no entry, no drawer): the menu is just the column, without an empty box beside it.
  if ( column && !entries.length && !drawer ) menu.classList.add("hud-only");
  document.body.append(menu);
  place();
}

/**
 * §16.44 : le menu d'une autre créature. Les actions offensives (attaques, mains nues, sorts d'attaque) n'y sont d'emblée que
 * contre une créature hostile ; sur une créature neutre ou amicale, Maj tenue une fois le menu ouvert les montre.
 */
export function openTokenMenu(event, me, target) {
  // #470 (MNU-66, MNU-67): the GM with no token selected — what needs no acting creature, no Shift hint.
  // Foundry's HUD may still be open on another token: the menu takes its place, as the core's own right-click would.
  if ( !me ) {
    if ( canvas.hud.token?.rendered ) canvas.hud.token.close();
    return openMenu(event, handlessTokenEntries(target), null, target);
  }
  const hostile = hostileTo(me, target);
  const build = aggressive => {
    const fight = hostile || aggressive;
    const own = tokenEntries(me, target, { aggressive: fight });
    // MNU-20 (#460): the engine's offensive entries are those the calm menu hides; a neighbour's entry is offensive only if it says so.
    if ( fight ) offensiveFlags(own, tokenEntries(me, target, { aggressive: false })).forEach((flag, i) => { own[i].offensive = flag; });
    return withNeighbourEntries(own, me, target, fight);
  };
  const calm = build(false);
  const hidden = !hostile && (build(true).length > calm.length);
  const point = { clientX: event.clientX, clientY: event.clientY };
  openMenu(event, hidden ? [...calm, shiftHint()] : calm, hidden ? { point, build, hidden, shown: false } : null, target);
}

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
  let at = point;
  if ( !Number.isFinite(at?.clientX) || !Number.isFinite(at?.clientY) ) {
    const { x, y } = canvas.clientCoordinatesFromCanvas(doc.object.center);
    at = { clientX: x, clientY: y };
  }
  if ( me && (doc === me) ) openMenu(at, selfEntries(me), null, me);
  else openTokenMenu(at, me, doc);
  return menu;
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
  const hostile = !!me && (doc !== me) && hostileTo(me, doc);
  const raw = !me ? handlessTokenEntries(doc) : (doc === me) ? selfEntries(me)
    : withNeighbourEntries(tokenEntries(me, doc, { aggressive: hostile }), me, doc, hostile);
  // §411 : `refused` — la raison d'une attaque que la fenêtre de légalité dira (l'entrée reste cliquable : on peut forcer).
  return publicEntries(raw.filter(e => !e.hint));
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
  const me = actingToken();
  if ( !me && !game.user.isGM ) return [];   // #470: the GM with no token in hand gets the cell's menu with `token: null`
  if ( (me && (me.parent !== canvas.scene)) || !Number.isFinite(point?.x) || !Number.isFinite(point?.y) ) return [];
  return publicEntries(groundEntries(me, { x: point.x, y: point.y }));
}

/**
 * §39.4 : les modules voisins ajoutent leurs entrées au menu d'un token (Darsh Loot : « Échanger » sur un autre PJ) par le
 * hook `dnd5e-combat.tokenMenu` — `(entries, { token, target, aggressive })`, chaque entrée `{ icon, label, run(event) }`
 * (`offensive: true` : an attack or other offensive action, shown in red for a user who chose it — MNU-20, #460)
 * (`group: "<key>"`: its category — entries of one group stay together, a line separates two groups; without it the entry stays
 * after what was pushed before it and draws no line, MNU-80 to MNU-82) poussée dans `entries`. Le moteur n'en connaît aucun ; sans inscrit, le menu est le sien. Le hook peut partir plusieurs fois
 * pour un même clic droit (le menu se construit, puis se reconstruit avec Maj, et `api.ui` lit ses entrées) : un écouteur ne fait
 * qu'ajouter des entrées, sans autre effet — l'action va dans `run`.
 */
function withNeighbourEntries(entries, token, target, aggressive) {
  // §39.4 : sur le client qui construit le menu d'un autre token (clic droit, `api.ui.tokenMenu`) :
  // `(entries, { token, target, aggressive })` — `token` is null for the GM with no token selected (#470), `aggressive` then false ;
  // pousser `{ icon, label, run(event), group? }` dans `entries` ; rien d'autre (le hook part plusieurs fois par clic droit).
  Hooks.callAll(`${MODULE_ID}.tokenMenu`, entries, { token, target, aggressive });
  return entries.filter(e => e && (typeof e.run === "function") && e.label);
}

/**
 * Shift pressed or released, menu open: the offensive actions show or hide (§16.44). MNU-13 (#460): the auto-repeat of a Shift held
 * since the right-click that opened the menu changes nothing — a new press does.
 */
export function onMenuShift(event) {
  if ( !menuShiftEvent(event) || !menu || !menuSource?.hidden ) return;
  if ( event.target?.closest?.(".dnd5e-combat-menu input") ) return;   // #460: Shift typed in a field of the HUD column (« +5 »)
  const shown = event.type === "keydown";
  if ( shown === menuSource.shown ) return;
  const source = menuSource;
  const target = menuTarget;
  menu.remove();
  endMenuPreview();   // l'entrée survolée disparaît avec l'ancien menu
  renderMenu(source.point, shown ? source.build(true) : [...source.build(false), shiftHint()]);
  source.shown = shown;
  menuSource = source;
  menuTarget = target;
}

/**
 * §18.24 : la porte sous la souris — le cœur note dans `canvas.walls.hover` le mur dont on survole l'icône de porte
 * (door-control.mjs, `_onMouseOver`, seulement pour qui a le droit « WALL_DOORS »).
 */
export function hoveredDoor() {
  const wall = canvas.walls?.hover;
  return (wall?.isDoor && wall.doorControl?.visible !== false) ? wall : null;
}

const LOCK_ENTRIES = {
  key: { icon: "fa-solid fa-key", label: "Serrure.AvecCle", run: (token, wall) => unlockWithKey(token, wall) },
  pick: { icon: "fa-solid fa-unlock-keyhole", label: "Menu.Crocheter", run: (token, wall, options) => pickLock(token, wall, options) },
  force: { icon: "fa-solid fa-hand-fist", label: "Menu.Forcer", run: (token, wall, options) => forceDoor(token, wall, options) }
};

/**
 * Ouvrir / fermer ; devant une porte verrouillée, la clé, crocheter et forcer (§244) ; pour le MJ, verrouiller / déverrouiller, et
 * remettre les essais à zéro.
 */
export function doorEntries(token, wall) {
  const state = doorState(wall);
  const entries = [];
  // #470: with no token (the GM's menu), nothing that acts as a creature: no open / close, key, pick or force.
  if ( token && (state === "open") ) entries.push({ icon: "fa-solid fa-door-closed", label: loc("Menu.Fermer"), run: () => setDoorOpen(token, wall, false) });
  else if ( token ) entries.push({ icon: "fa-solid fa-door-open", label: loc("Menu.Ouvrir"), run: () => setDoorOpen(token, wall, true) });
  // §244 : la clé si on la porte, crocheter, forcer (sauf porte qui ne le peut pas) ; un essai déjà fait le dit.
  if ( token && (state === "locked") ) for ( const { method, spent } of lockEntriesFor(token, wall) ) {
    const entry = LOCK_ENTRIES[method];
    const label = loc(entry.label) + (spent ? ` — ${loc("Serrure.Essaye")}` : "");
    entries.push({ icon: entry.icon, label, run: event => entry.run(token, wall, { event }) });
  }
  tagEntries(entries, MENU_GROUPS.DOOR);
  // §247 : sur le client qui construit le menu d'une porte (clic droit, `api.ui.doorMenu`), hook `dnd5e-combat.doorMenu` :
  // `(entries, { token, wall })` — `token` is null for the GM with no token in hand (#470); `wall` le WallDocument ; pousser `{ icon, label, run(event), group? }` (une porte piégée : « Désamorcer le
  // piège »), placées après celles du moteur pour le joueur ; rien d'autre (le hook peut partir plusieurs fois).
  entries.push(...neighbourEntries("doorMenu", { token, wall: wall.document }));
  if ( game.user.isGM && (state !== "open") ) {
    const locked = state === "locked";
    entries.push({ icon: locked ? "fa-solid fa-lock-open" : "fa-solid fa-lock", label: loc(locked ? "Menu.Deverrouiller" : "Menu.Verrouiller"),
      run: () => setDoorLocked(wall, !locked), group: MENU_GROUPS.GM });
    if ( locked && hasLockTries(wall) ) entries.push({ icon: "fa-solid fa-rotate-left", label: loc("Serrure.RemettreEssais"), run: () => resetLockTries(wall), group: MENU_GROUPS.GM });
  }
  return entries;
}

/**
 * §41.2 : sur un escalier, une échelle ou un ascenseur — une entrée par niveau où il mène (« Monter », « Descendre »).
 */
const STAIRS_ICONS = { up: "fa-solid fa-arrow-up-right-dots", down: "fa-solid fa-arrow-down-wide-short", level: "fa-solid fa-right-left" };
const STAIRS_LABELS = { up: "Menu.Monter", down: "Menu.Descendre", level: "Menu.Rejoindre" };
export function stairsEntries(token, point) {
  return stairsDestinations(token, point).map(d => ({ icon: STAIRS_ICONS[d.direction], label: loc(STAIRS_LABELS[d.direction], { level: d.name }),
    run: () => takeStairs(token, point, d.id) }));
}

/**
 * §208 : l'entrée « Sauter en hauteur ici » (monter d'un saut sur une surface plus haute : estrade, rebord) — en bêta, derrière un
 * réglage de monde désactivé par défaut (décision de l'utilisateur, 2026-10-21 : peu utile pour l'instant, elle encombrait le menu).
 */
export const HIGH_JUMP_MENU_SETTING = "highJumpMenu";
const highJumpOffered = () => { try { return game.settings.get(MODULE_ID, HIGH_JUMP_MENU_SETTING) === true; } catch { return false; } };

/**
 * §210 : l'interrupteur des coups non létaux dans le menu contextuel de son token — masqué par défaut (décision de l'utilisateur,
 * 2026-10-21) ; il reste au bouton poing de la barre de Combat UI. Réglage de monde.
 */
export const NONLETHAL_MENU_SETTING = "nonLethalMenu";
const nonLethalOffered = () => { try { return game.settings.get(MODULE_ID, NONLETHAL_MENU_SETTING) === true; } catch { return false; } };

/**
 * §243 : les modules voisins ajoutent leurs entrées au menu d'une case (un coffre posé au sol : « Fouiller ») par le hook
 * `dnd5e-combat.groundMenu` — `(entries, { token, point })` (`token` is null for the GM with no token in hand, #470), `point` le point de la scène cliqué, chaque entrée `{ icon, label,
 * run(event) }` poussée dans `entries`. Elles passent **avant** celles du moteur (ce qui est sur la case d'abord, puis s'y déplacer).
 * Comme `tokenMenu`, le hook peut partir plusieurs fois pour un même clic droit : un écouteur ne fait qu'ajouter des entrées.
 */
function neighbourGroundEntries(token, point) {
  // §243 : `(entries, { token, point })`, a square's menu (right-click, `api.ui.groundMenu`): push `{ icon, label, run(event), group? }`.
  // Reserved `group: "create"`: creates something here, shown only to a GM whose « Create on canvas » is on, never to a player (MNU-91). Placed before the engine's
  // entries; a listener only pushes (the hook fires several times per right-click).
  return squareEntries(neighbourEntries("groundMenu", { token, point }), createOnCanvasActive());
}

/**
 * Les entrées qu'ajoutent les modules voisins par le hook `dnd5e-combat.<name>` — `(entries, context)`, pousser `{ icon, label,
 * run(event) }` ; une entrée sans libellé ou sans `run` est ignorée. `groundMenu` (§243) et `doorMenu` (§247 : `{ token, wall }`, le
 * WallDocument de la porte).
 */
function neighbourEntries(name, context) {
  const entries = [];
  Hooks.callAll(`${MODULE_ID}.${name}`, entries, context);
  return entries.filter(e => e && (typeof e.run === "function") && e.label);
}

export function groundEntries(token, point) {
  // #470: with no token (the GM's menu), only the neighbours' entries: stairs, move and jump need a creature.
  if ( !token ) return neighbourGroundEntries(null, point);
  const high = highJumpOffered();
  return [
    ...neighbourGroundEntries(token, point),
    ...tagEntries([
      ...stairsEntries(token, point),
      { icon: "fa-solid fa-person-walking", label: loc("Menu.SeDeplacer"), run: () => moveTo(token, point) },
      { icon: "fa-solid fa-person-running", label: loc("Menu.Sauter"), run: () => jumpTo(token, point, { highOffered: high }) },
      ...(high ? [{ icon: "fa-solid fa-arrow-up-from-ground-water", label: loc("Menu.SauterHauteur"),
        run: () => jumpTo(token, point, { high: true, highOffered: true }) }] : [])
    ], MENU_GROUPS.MOVE)
  ];
}

/**
 * Sur son propre token : S'échapper, s'il est agrippé (toute créature, PNJ compris) ; Renvoyer, si c'est un objet piloté
 * qui met fin au sort (§16.15 : un joueur n'a pas le droit de supprimer un token, même le sien).
 */
const grappledSelf = token => (token?.actor?.statuses?.has("grappled") === true) || !!swallowerOf(token)?.rule.escape   // §18.21
  || (escapableRestraintsOf(token?.actor).length > 0)   // §16.54 : entravé, avec un test pour se libérer
  || (ownEndingsOf(token?.actor).length > 0);   // §43.2 : un effet auquel son action met fin (Danse irrésistible d'Otto)
/** §43.2 : le libellé de « S'échapper » quand il n'y a ni empoignade ni entrave — « Mettre fin : Forme gazeuse ». */
function escapeLabel(token) {
  const actor = token?.actor;
  if ( actor?.statuses?.has("grappled") || swallowerOf(token)?.rule.escape || escapableRestraintsOf(actor).length ) return loc("Menu.Echapper");
  const endings = ownEndingsOf(actor);
  return (endings.length === 1) ? loc("Menu.MettreFin", { item: endings[0].item.name }) : loc("Menu.Echapper");
}
/** §102 : le menu de son propre token s'ouvre dès qu'il a une entrée — du moteur ou d'un module voisin. */
export const hasSelfMenu = token => selfEntries(token).length > 0;
export function selfEntries(token) {
  const entries = [];
  if ( canStandUp(token) ) entries.push({ icon: "fa-solid fa-person-arrow-up-from-line", label: loc("Menu.SeRelever"), run: () => standUp(token) });
  // §285 : entretenir un sort par l'action Magie (Couronne du dément).
  for ( const { effect, item } of token.isOwner ? upkeepsOf(token.actor) : [] ) {
    if ( canMaintain(token, effect) ) entries.push({ icon: "fa-solid fa-crown", label: loc("Controle.Maintenir", { item: item.name }), run: () => maintain(token, effect, item) });
  }
  if ( grappledSelf(token) ) entries.push({ icon: "fa-solid fa-person-running", label: escapeLabel(token), run: event => escapeGrapple(token, { event }) });
  // #409: end a mark the engine put on use (Celestial Revelation's transformation) — the GM or the token's owner.
  for ( const mark of token.isOwner ? marksOf(token.actor) : [] ) {
    entries.push({ icon: "fa-solid fa-circle-stop", label: loc("Menu.MettreFin", { item: mark.name }), run: () => endMark(token.actor, mark) });
  }
  // §16.39 : quitter la Forme sauvage (action Bonus).
  const revert = revertActivityOf(token.actor);
  if ( revert ) entries.push({ icon: "fa-solid fa-paw", label: loc("Forme.Reprendre"), run: event => leaveForm(revert, event) });
  // §498 : une forme prise pour un temps (`changesForm.revertAfter`) — le retour à la main, avant la fin de la durée ou quand elle
  // n'est pas automatique (`auto: false`).
  else if ( token.isOwner && formRevertOf(token) ) entries.push({ icon: "fa-solid fa-rotate-left", label: loc("Forme.Reprendre"), run: () => revertShape(token) });
  // §16.15 : les commandes qui ne visent que l'objet (Main interposée).
  const pilot = pilotOf(token);
  for ( const activity of pilot ? commandActivities(pilot, { self: true }) : [] ) {
    entries.push({ icon: "fa-solid fa-hand", label: loc("Menu.Utiliser", { name: commandLabel(activity) }), run: event => useCommand(token, activity, event) });
  }
  // §169 : retourner la face brûlante d'un Mur de feu qu'il a posé.
  if ( token.isOwner ) for ( const wall of wallsOfCaster(token) ) {
    const item = fromUuidSync(wall.getFlag("dnd5e", "item") ?? "", { strict: false });
    entries.push({ icon: "fa-solid fa-fire", label: loc("MurFace.Retourner", { item: item?.name ?? wall.name }), run: () => flipWallSide(wall) });
  }
  // §187 : ramasser des chausse-trapes, des billes répandues sur sa case ou au contact (hors combat).
  entries.push(...pickUpEntries(token));
  // §188 : allumer une flaque d'huile, une toile, au contact, avec une flamme.
  entries.push(...burningEntries(token));   // §212 : éteindre ses flammes
  entries.push(...igniteEntries(token));
  // §192 : grimper au mur qu'on touche ; en escalade, se laisser tomber.
  entries.push(...climbEntries(token));
  // §238 : s'envoler ou atterrir, selon les vitesses de sa fiche.
  entries.push(...flightEntries(token));
  // §537 : the standing mastery of each weapon that offers a choice (Tactical Master).
  entries.push(...standingMasteryEntries(token));
  // §210 : coups non létaux (comme l'interrupteur de BG3) — activer ou couper, si le réglage de monde l'affiche dans ce menu.
  if ( token.isOwner && token.actor && nonLethalOffered() ) {
    const on = isNonLethal(token.actor);
    entries.push({ icon: on ? "fa-solid fa-hand-fist" : "fa-regular fa-hand-fist", label: loc(on ? "Menu.NonLetalCouper" : "Menu.NonLetalActiver"),
      run: () => setNonLethal(token.actor, !on).then(v => notice(token, loc(v ? "Assomme.Actif" : "Assomme.Inactif"))) });
  }
  // §38.2 : Troc du filou — depuis l'illusion ou depuis son lanceur.
  const swap = transposeOf(token);
  if ( swap ) entries.push({ icon: "fa-solid fa-arrows-rotate", label: loc("Menu.Echanger", { name: (swap.illusion === token ? swap.caster : swap.illusion).name }), run: () => transpose(token) });
  if ( canDismiss(token) ) entries.push({ icon: "fa-solid fa-xmark", label: loc("Menu.Renvoyer", { name: token.name }), run: () => dismissPilot(token) });
  // §107 : le familier part dans sa poche dimensionnelle (depuis son token) ; son maître l'en rappelle (depuis le sien).
  entries.push(...familiarEntries(token, token));
  // §490 (B08) : descendre de sa monture.
  entries.push(...mountEntries(token, token));
  // §41.3 : ce token suit quelqu'un.
  const leader = leaderOf(token);
  if ( leader ) entries.push({ icon: "fa-solid fa-person-walking-arrow-right", label: loc("Menu.NePlusSuivre", { name: leader.name }), run: () => unfollow(token) });
  tagEntries(entries, MENU_GROUPS.ACTION);
  pushGroupRoll(entries, token);   // §242 : MJ
  // §102 : les modules voisins ajoutent aussi leurs entrées sur son propre token (hook `tokenMenu`, `target === token`).
  const all = withNeighbourEntries(entries, token, token, false);
  // Le menu remplace le HUD du cœur au clic droit : son propriétaire (pas seulement le MJ) le retrouve par cette entrée.
  if ( all.length && token.isOwner ) all.push({ icon: "fa-solid fa-gear", label: loc("Menu.Hud"), run: () => canvas.hud.token.bind(token.object), group: MENU_GROUPS.VIEW });
  return all;
}

/**
 * §107 : sur un familier, « Renvoyer dans sa poche dimensionnelle » (pour qui possède son maître) ; sur le token d'un maître
 * dont la poche garde un familier, « Rappeler X » (son propre token seulement : la case se choisit autour de lui).
 */
function familiarEntries(token, target) {
  const entries = [];
  if ( canPocket(target) ) {
    entries.push({ icon: "fa-solid fa-box-archive", label: loc("Familier.Renvoyer", { name: target.name }), run: () => dismissFamiliar(target) });
  }
  if ( (token === target) && canRecall(token) ) {
    entries.push({ icon: "fa-solid fa-dove", label: loc("Familier.Rappeler", { name: pocketedFamiliar(token).name }), run: () => startRecall(token) });
  }
  return entries;
}

/**
 * §490 (B08) : monter sur cette créature (ou en descendre), et l'ordre à un compagnon — le geste de son maître, `commands`.
 */
function mountEntries(token, target) {
  const entries = [];
  const mount = mountEntry(token, target);
  if ( mount ) entries.push(mount);
  if ( token !== target ) {
    for ( const activity of commandActivitiesFor(token, target) ) {
      entries.push({ icon: "fa-solid fa-bullhorn", label: loc("Monture.Commander", { name: target.name, item: activity.item.name }),
        run: event => engageWith(token, target, activity, { event }) });
    }
  }
  return entries;
}

/**
 * §41.3 : suivre cette créature, ou — si elle est à soi (familier, invocation, autre personnage) — lui dire de suivre.
 * Rien sur une créature hostile.
 */
function followEntries(token, target) {
  const entries = [];
  // §255 : on ne suit pas un objet (piège posé, arme spirituelle), et il ne suit personne.
  if ( hostileTo(token, target) || isObjectToken(target) || isObjectToken(token) ) return entries;
  if ( leaderOf(token) === target ) entries.push({ icon: "fa-solid fa-person-walking-arrow-right", label: loc("Menu.NePlusSuivre", { name: target.name }), run: () => unfollow(token) });
  else if ( canFollow(token, target) ) entries.push({ icon: "fa-solid fa-person-walking-arrow-right", label: loc("Menu.Suivre", { name: target.name }), run: () => follow(token, target) });
  if ( target.isOwner ) {
    if ( leaderOf(target) === token ) entries.push({ icon: "fa-solid fa-hand", label: loc("Menu.ResteIci", { name: target.name }), run: () => unfollow(target) });
    else if ( canFollow(target, token) ) entries.push({ icon: "fa-solid fa-paw", label: loc("Menu.SuisMoi", { name: target.name }), run: () => follow(target, token) });
  }
  return entries;
}

/**
 * §43.2 : mettre fin, par son action, à un effet que porte une autre créature (contenu `actionEnds`, `by: "other"`) —
 * secouer un dormeur (Sommeil, Motif hypnotique), libérer par un test (Frappe piégeuse). Le token vient au contact d'abord.
 */
function endingEntries(token, target) {
  return endingsOn(target).map(ending => ({
    icon: (ending.rule.verb === "wake") ? "fa-solid fa-bell" : "fa-solid fa-hand-holding-hand",
    label: (ending.rule.verb === "wake") ? loc("Menu.Reveiller", { name: target.name }) : loc("Menu.Liberer", { name: target.name, item: ending.item.name }),
    run: () => endFor(token, target, ending)
  }));
}

/**
 * Issue #31 : « Faire boire » chaque potion de soins de sa fiche à une créature non hostile au contact (règle 2024 : boire ou faire
 * boire une potion, action Bonus), MJ et joueurs. Une entrée par potion (même nom : une seule).
 */
function potionEntries(token, target) {
  if ( !token.isOwner || !target.actor || (target === token) || hostileTo(token, target) ) return [];
  if ( !areAdjacent(token, target, readUnitFactors()) ) return [];
  const seen = new Set();
  const entries = [];
  for ( const item of token.actor?.items ?? [] ) {
    const activity = healingPotionActivity(item);
    if ( !activity || seen.has(item.name) ) continue;
    seen.add(item.name);
    entries.push({ icon: "fa-solid fa-flask", label: loc("Menu.FaireBoire", { item: item.name, name: target.name }),
      run: event => administerPotion(target, activity, { event }) });
  }
  return entries;
}

/**
 * #470 (MNU-67): the menu of a token for the GM with no token selected — Observe, Token HUD, the GM's entries that need no acting
 * creature, and the neighbours' (hook `tokenMenu` with `token: null`, `aggressive: false`). « Token HUD » selects the token first, as
 * the core's right-click does: Hide, Lock, front / back and level act on the selected tokens (placeable-hud.mjs:356, token-hud.mjs:383).
 * The viewed level stays: switching it redraws the canvas under the HUD.
 */
export function handlessTokenEntries(target) {
  const openHud = () => {
    target.object.control({ releaseOthers: true, switchView: false });
    return canvas.hud.token.bind(target.object);
  };
  const entries = [
    { icon: "fa-solid fa-eye", label: loc("Menu.Observer"), run: () => observe(target) },
    { icon: "fa-solid fa-gear", label: loc("Menu.Hud"), run: openHud }
  ];
  tagEntries(entries, MENU_GROUPS.VIEW);
  pushGroupRoll(entries, target);
  return withNeighbourEntries(entries, null, target, false);
}

function tokenEntries(token, target, { aggressive=true }={}) {
  const entries = [];
  // §16.15 : un objet piloté propose les activités de ses commandes (attaque de l'Arme spirituelle, effets de la Main).
  const pilot = pilotOf(token);
  // Des dégâts sans jet (« Écraser » de la Main agrippante) ne valent que contre la créature que l'objet agrippe.
  const heldByPilot = pilot && grappleEffectsOf(target.actor).some(e => grapplerOf(e)?.uuid === token.actor?.uuid);
  for ( const activity of pilot ? commandActivities(pilot) : [] ) {
    if ( (activity.type === "damage") && !heldByPilot ) continue;
    if ( !aggressive && ["attack", "damage", "save"].includes(activity.type) ) continue;
    const attack = activity.type === "attack";
    entries.push({ icon: attack ? "fa-solid fa-sword" : "fa-solid fa-wand-sparkles",
      label: loc(attack ? "Menu.Attaquer" : "Menu.Utiliser", { name: commandLabel(activity) }),
      run: event => engageWith(token, target, activity, { event }), preview: { token, target, activity } });
  }
  tagEntries(entries, MENU_GROUPS.ATTACK);
  if ( pilot ) {   // ni arme, ni mains nues, ni Lutte : un objet n'a que ses commandes
    entries.push({ icon: "fa-solid fa-eye", label: loc("Menu.Observer"), run: () => observe(target), group: MENU_GROUPS.VIEW });
    return entries;
  }
  // §210 : premiers soins à une créature assommée au contact (Médecine DD 10), amie ou ennemie.
  if ( isKnockedOut(target.actor) && areAdjacent(token, target, readUnitFactors()) ) {
    entries.push({ icon: "fa-solid fa-kit-medical", label: loc("Menu.PremiersSoins", { name: target.name }), run: () => firstAid(token, target) });
  }
  entries.push(...potionEntries(token, target));   // issue #31 : faire boire une potion de soins
  tagEntries(entries, MENU_GROUPS.AID);
  // §16.44 : sur une créature neutre ou amicale, rien d'offensif (Maj, menu ouvert, pour le montrer).
  if ( !aggressive ) {
    // Relâcher n'a rien d'offensif : il reste sous la main, même sur une créature amicale.
    if ( holdsOf(token, target).length ) entries.push({ icon: "fa-solid fa-hand-holding", label: loc("Menu.Relacher"), run: () => releaseGrapple(token, target) });
    entries.push(...endingEntries(token, target));
    entries.push(...followEntries(token, target));
    entries.push(...familiarEntries(token, target));
    entries.push(...mountEntries(token, target));
    tagEntries(entries, MENU_GROUPS.ACTION);
    entries.push({ icon: "fa-solid fa-eye", label: loc("Menu.Observer"), run: () => observe(target) });
    if ( game.user.isGM ) entries.push({ icon: "fa-solid fa-gear", label: loc("Menu.Hud"), run: () => canvas.hud.token.bind(target.object) });
    tagEntries(entries, MENU_GROUPS.VIEW);
    pushGroupRoll(entries, target);
    return entries;
  }
  for ( const { activity, melee } of weaponAttacks(token.actor) ) {
    entries.push({ icon: melee ? "fa-solid fa-sword" : "fa-solid fa-bow-arrow",
      label: loc("Menu.Attaquer", { name: activity.item.name }), run: event => engageWith(token, target, activity, { event }),
      preview: { token, target, activity } });
    // §15.2 : une arme Légère offre le mode « main secondaire » de dnd5e (action Bonus, ou Coup double).
    if ( activity.item.system.attackModes?.some(m => m.value === "offhand") ) {
      entries.push({ icon: "fa-solid fa-hand-back-fist",
        label: loc("Menu.MainSecondaire", { name: activity.item.name }), run: event => engageWith(token, target, activity, { mode: "offhand", event }),
        preview: { token, target, activity, mode: "offhand" } });
    }
    if ( canBeThrown(activity) ) {
      entries.push({ icon: "fa-solid fa-hand-point-right",
        label: loc("Menu.Lancer", { name: activity.item.name }), run: event => engageWith(token, target, activity, { mode: "thrown", event }),
        preview: { token, target, activity, mode: "thrown" } });
      // §240 (issue #13) : une arme Légère et de Lancer offre aussi le lancer de la main secondaire (`thrown-offhand` de dnd5e,
      // weapon.mjs:204) — même coût que la main secondaire (action Bonus, ou Coup double).
      if ( activity.item.system.attackModes?.some(m => m.value === "thrown-offhand") ) {
        entries.push({ icon: "fa-solid fa-hand-point-right",
          label: loc("Menu.LancerMainSecondaire", { name: activity.item.name }),
          run: event => engageWith(token, target, activity, { mode: "thrown-offhand", event }),
          preview: { token, target, activity, mode: "thrown-offhand" } });
      }
    }
  }
  // §16.43 : l'action suivante d'un lien (Trait ensorcelé : 1d12, action Bonus), sur la créature liée.
  for ( const item of tetherItems(token.actor) ) {
    const activity = item.system.activities?.get(tetherRuleOf(item)?.activity ?? "");
    if ( activity && (tetheredToken(item) === target) ) {
      entries.push({ icon: "fa-solid fa-bolt", label: loc("Menu.Utiliser", { name: item.name }), run: event => engageWith(token, target, activity, { event }),
        preview: { token, target, activity } });
    }
  }
  // §16.41 : une arme de sort invoquée (Lame de feu), tant que sa trace est là.
  for ( const activity of traceAttacks(token.actor) ) {
    entries.push({ icon: "fa-solid fa-fire", label: loc("Menu.Attaquer", { name: activity.item.name }), run: event => engageWith(token, target, activity, { event }),
      preview: { token, target, activity } });
  }
  // §15.2 : l'attaque à mains nues et sa Lutte / Bousculade (la nôtre, ou celle d'une classe), sur une autre créature.
  // §16.44 : un seul bouton, qui ouvre le choix (attaque à mains nues, Lutte, Bousculade : à terre, Bousculade : repoussé).
  const unarmed = unarmedAttackOf(token.actor);
  const grapple = grappleShoveOf(token.actor);
  const bare = [];
  // MNU-20 (#460): the choice opens its own menu, so its offensive entries say so themselves (« Release » is not one).
  if ( unarmed ) bare.push({ icon: "fa-solid fa-hand-fist", label: loc("Menu.MainsNues"), run: event => engageWith(token, target, unarmed, { event }),
    preview: { token, target, activity: unarmed }, offensive: true });
  // §18.23 : une créature qu'on agrippe déjà ne se ré-agrippe pas — la Lutte laisse place à « Relâcher ».
  const holding = holdsOf(token, target).length > 0;
  if ( holding ) bare.push({ icon: "fa-solid fa-hand-holding", label: loc("Menu.Relacher"), run: () => releaseGrapple(token, target) });
  for ( const profile of grapple?.effects ?? [] ) {
    const effect = effectOfProfile(profile, grapple.item);
    const name = effect?.name;
    if ( !name ) continue;
    if ( holding && effect.statuses?.has("grappled") ) continue;
    bare.push({ icon: "fa-solid fa-hands", label: name, run: event => engageWith(token, target, grapple, { event, choice: profile._id }), offensive: true });
  }
  if ( bare.length === 1 ) entries.push(bare[0]);
  else if ( bare.length ) entries.push({ icon: "fa-solid fa-hand-fist", label: loc("Menu.MainsNuesChoix"), run: event => openMenu(event, bare) });
  // §18.22 : Soutien (partie attaque), en combat, sur un ennemi — s'avancer jusqu'à lui s'il est atteignable ce tour-ci.
  const help = helpActivityOf(token.actor);
  // §411 : sur une créature qui n'est pas un ennemi (Maj), Soutien reste offert, grisé — le clic dit pourquoi et peut forcer.
  if ( help && inCombat() ) {
    entries.push({ icon: "fa-solid fa-handshake-angle", label: loc("Menu.Soutien"), run: event => engageWith(token, target, help, { event }),
      preview: { token, target, activity: help } });
  }
  tagEntries(entries, MENU_GROUPS.ATTACK);
  entries.push(...endingEntries(token, target));
  entries.push(...followEntries(token, target));
  entries.push(...familiarEntries(token, target));
  entries.push(...mountEntries(token, target));
  tagEntries(entries, MENU_GROUPS.ACTION);
  entries.push({ icon: "fa-solid fa-eye", label: loc("Menu.Observer"), run: () => observe(target) });
  if ( game.user.isGM ) entries.push({ icon: "fa-solid fa-gear", label: loc("Menu.Hud"), run: () => canvas.hud.token.bind(target.object) });
  tagEntries(entries, MENU_GROUPS.VIEW);
  pushGroupRoll(entries, target);
  return entries;
}

/**
 * §242 : MJ, sur une créature — « Demander un jet » (la fenêtre de demande, ce token et la sélection cochés). Dans le menu du moteur seulement
 * (retour de l'utilisateur, 2026-10-25 : pas dans le HUD du token) ; sur son propre token aussi, où l'entrée « HUD » le garde à portée.
 */
function pushGroupRoll(entries, target) {
  // Issue #32 : MJ — pendant la pause d'un jet raté de 1 ou 2 de ce token : offrir le succès à un prix.
  const atCost = atCostMenuEntry(target);
  if ( atCost ) entries.unshift({ ...atCost, group: MENU_GROUPS.URGENT });
  const entry = groupRollEntry(target);
  if ( entry ) entries.push(entry);
  // §628: GM — « Apply an effect… »: the effect applier on this token and the selection (removed by the setting `effectApplierMenu`).
  const applier = effectApplierEntry(target);
  if ( applier ) entries.push(applier);
  // §282 : MJ, sur un personnage joueur — donner ou retirer l'Inspiration héroïque.
  const heroic = heroicEntry(target);
  if ( heroic ) entries.push(heroic);
  // §289 : MJ — Seconde peau : le catalyseur du changement vécu.
  const change = game.user.isGM ? catalystOf(target?.actor) : null;
  if ( change && !catalystArmed(target.actor) ) {
    entries.push({ icon: "fa-solid fa-paw-claws", label: loc("Catalyseur.Menu", { item: change.item.name }), run: () => armCatalyst(target.actor) });
  }
  // §290 : MJ — fenêtres sans délai : forcer la réponse que le joueur de ce personnage tarde à donner.
  for ( const wait of game.user.isGM ? waitsOf(target?.actor) : [] ) {
    entries.push({ icon: "fa-solid fa-forward", label: loc("Attente.Menu", { name: wait.userName, what: wait.label }), run: () => forceWait(wait.id) });
  }
  // §380 : « Rapport de bug… » — le MJ sur toute créature, un joueur sur les siennes (le contexte de ce token est joint).
  tagEntries(entries, MENU_GROUPS.GM);
  const bug = debugMenuEntry(target);
  if ( bug ) entries.push({ ...bug, group: MENU_GROUPS.REPORT });
}

function heroicEntry(target) {
  const actor = target?.actor;
  if ( !game.user.isGM || (actor?.type !== "character") ) return null;
  const on = !!actor.system.attributes?.inspiration;
  return { icon: on ? "fa-regular fa-star" : "fa-solid fa-star", label: loc(on ? "Heroique.MenuRetirer" : "Heroique.MenuDonner"),
    run: () => setHeroic(actor, !on) };
}
