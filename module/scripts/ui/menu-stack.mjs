/**
 * What lies under the pointer, for the context menu's portraits (spec MNU-101 to MNU-109): the tokens, the doors and what neighbour
 * modules declare there (MNU-130), as targets (ui/menu-target.mjs). Filtered to what this user sees and may point at before anything is counted: the presence of the portraits
 * must reveal nothing. The square itself is never in the list.
 *
 * Setting: `menuPortraits` (user, on by default). Off: one element, one menu, as before.
 *
 * Dynamic stack (setting `stackUnfold`): while the dynamic stack is on for this user, no portrait where a creature is
 * among the elements — the pile unfolds them there (ui/stack-unfold.mjs). A door over a neighbour's element, two traps on one square, no
 * creature there: nothing unfolds, they keep their portraits.
 */

import { orderStack, STACK_MIN } from "../core/table/menu-stack.mjs";
import { shapeHolds as inside } from "../adapter/table/pointed.mjs";
import { isUnpilotedObject } from "../adapter/table/unpiloted-object.mjs";
import { loc } from "../runtime/shared.mjs";
import { identityVeiled, shownName } from "../runtime/table/shown-name.mjs";
import { menuPortraitsOn } from "./actor-menu.mjs";
import { declaredAt, declaredToken, stillDeclared } from "./menu-declared.mjs";
import { hasHudColumn } from "./menu-hud-column.mjs";
import { doorTarget, entriesOf, tokenTarget } from "./menu-target.mjs";
import { unfoldOn } from "./stack-unfold-on.mjs";

/** A token this user sees and may point at: Foundry's own test (layers/tokens.mjs, `_onDropActiveEffect`), a « secret » one left out. */
const tokenOffered = token => !!token && !token.destroyed && token.visible && token.renderable && token.interactive && !token.document.isSecret;

/**
 * A door whose icon this user sees and may use, as Foundry's hover has it (door-control.mjs, `_onMouseOver`). A secret door is never
 * offered to a player: without token vision, Foundry shows them its icon.
 */
function doorOffered(wall) {
  const control = wall?.doorControl;
  if ( !wall?.isDoor || !control || control.destroyed || !control.visible || !control.renderable ) return false;
  if ( game.user.isGM ) return true;
  return (wall.document.door !== CONST.WALL_DOOR_TYPES.SECRET) && game.user.can("WALL_DOORS") && !game.paused;
}

/** The doors whose icon lies under a point of the scene, for this user: the menu's portraits, the dynamic stack's chips. */
export const doorsAt = point => canvas.walls.doors.filter(wall => doorOffered(wall) && inside(wall.doorControl, point));

/** MNU-107: is this target still there for this user (the menu may stay open while a token leaves or hides)? `kept`: see `stackOf`. */
export function targetOffered(target) {
  if ( target.kind === "token" ) {
    const token = target.document.object;
    return tokenOffered(token) || (!!target.kept && !!token && !token.destroyed);
  }
  if ( target.kind === "door" ) return doorOffered(target.wall);
  if ( target.kind === "declared" ) return stillDeclared(target);
  return true;
}

/** MNU-112: may this user select the creature of this portrait — a token still shown to them, and theirs (the GM: any)? */
export const selectable = target => (target.kind === "token") && target.document.isOwner && targetOffered(target);

/** What tells a target from another: a declared one's id, else its document's uuid. */
const keyOf = target => target?.id ?? target?.document?.uuid ?? null;
const sameTarget = (a, b) => (a.kind === b.kind) && (keyOf(a) === keyOf(b));

/** Has this target a menu: an entry, or the Token HUD column alone (MNU-32)? */
const hasMenu = target => (entriesOf(target).length > 0) || ((target.kind === "token") && hasHudColumn(target.document));

/**
 * MNU-107, MNU-140: the tokens under a point of the scene that this user sees and may point at — the one reader of the menu's
 * portraits, of the aim's pile (ui/aim-stack.mjs), of the click attack (ui/click-attack.mjs) and of a faction chip dropped on the scene. `kept`: the documents of the tokens
 * that stay in the list seen or not. The one Foundry draws on top comes first: its layer's own order (placeables-layer.mjs: elevation,
 * sort, then the later one of the layer), which settles what elevation and sort leave equal (`orderStack` keeps the order of equals)
 * — the quadtree keeps no such order.
 * @param {{ x: number, y: number }} point
 * @param {Set<TokenDocument>} [kept]
 * @returns {Token[]}
 */
export function tokensAt(point, kept=new Set()) {
  const spot = new PIXI.Rectangle(point.x, point.y, 0, 0);
  const found = Array.from(canvas.tokens.quadtree?.getObjects(spot, { collisionTest: ({ t }) => (tokenOffered(t) || kept.has(t.document)) && inside(t, point) }) ?? []);
  const drawn = canvas.tokens.placeables ?? [];
  const rank = new Map(found.map(t => [t, drawn.indexOf(t)]));
  return found.sort((a, b) => rank.get(b) - rank.get(a));
}

/**
 * Every token, door and declared element under a point of the scene, for the acting token; `first`: the target under the pointer;
 * `kept`: the documents of the tokens that stay in the list seen or not.
 */
function targetsAt(point, token, first, kept=new Set()) {
  // Several tokens selected: a click on a token is Foundry's (MNU-70), so are those under a door's icon.
  const tokens = (!token && canvas.tokens.controlled.length) ? [] : tokensAt(point, kept);
  const doors = doorsAt(point);
  const elements = [
    ...tokens.map(t => ({ id: t.document.uuid, elevation: t.document.elevation, sort: t.document.sort, target: { ...tokenTarget(t.document, token), ...(kept.has(t.document) ? { kept: true } : {}) } })),
    ...doors.map(w => ({ id: w.document.uuid, elevation: -Infinity, target: doorTarget(w, token) })),
    ...declaredAt(point, token).filter(t => !tokens.includes(declaredToken(t))).map(t => ({ id: t.id, elevation: t.declared.elevation ?? -Infinity, target: t }))
  ];
  return orderStack(elements, keyOf(first)).map(e => e.target);
}

/**
 * MNU-101, MNU-102: the targets to show as portraits beside the menu of `target`, itself included; empty when it is alone, when it is
 * a square, or with the setting off. An element with nothing to offer has no portrait.
 * @param {{ x: number, y: number }} point  the point of the scene under the pointer
 * @param {object} target                   what the menu opens on
 * @param {object[]} [shown]                MNU-112: the portraits this menu already had. A GM keeps those of creatures the one just
 *   selected does not see (Blinded, in the dark): nothing is revealed, and the selection can go back to them.
 */
export function stackOf(point, target, shown=[]) {
  if ( !menuPortraitsOn() || (target.kind === "square") ) return [];
  // `target` itself, not its double: the column recognises the chosen one by identity.
  const kept = new Set(game.user.isGM ? shown.filter(t => t.kind === "token").map(t => t.document) : []);
  const stack = targetsAt(point, target.token, target, kept).map(t => (sameTarget(t, target) ? target : t)).filter(t => (t === target) || hasMenu(t));
  if ( (stack.length < STACK_MIN) || !stack.includes(target) ) return [];
  // The dynamic stack shows these elements wherever a creature is among them.
  return (unfoldOn() && stack.some(t => (t.kind === "token") && !isUnpilotedObject(t.document))) ? [] : stack;
}

/**
 * MNU-106: what is under an element that has no menu of its own (one's own token with nothing to offer, an open door for the GM), the
 * first with one that this press opens (`opens(target)`); null when there is none.
 */
export function targetBelow(point, target, opens) {
  if ( !menuPortraitsOn() ) return null;
  return targetsAt(point, target.token, target).find(t => !sameTarget(t, target) && opens(t) && hasMenu(t)) ?? null;
}

/** MNU-103, MNU-105: what a portrait shows of a target — `{ name, img }` or `{ name, icon }`; only what this user sees on the scene. */
export function portraitOf(target) {
  if ( target.kind === "door" ) {
    // Open or closed, as the icon on the scene; a locked door reads as closed for a player there, so for everyone here.
    const open = target.document.ds === CONST.WALL_DOOR_STATES.OPEN;
    return { name: loc("Menu.Porte"), icon: open ? "fa-solid fa-door-open" : "fa-solid fa-door-closed" };
  }
  const still = src => !!src && !foundry.helpers.media.VideoHelper.hasVideoExtension(src);
  if ( target.kind === "declared" ) {
    const { name, img, icon } = target.declared;
    const own = declaredToken(target)?.document.texture.src;   // STK-99
    if ( still(own) ) return { name, img: own };
    return still(img) ? { name, img } : { name, icon: icon || "fa-solid fa-circle-dot" };
  }
  const doc = target.document;
  const veiled = identityVeiled(doc);
  const name = shownName(doc);
  // The token's own image, never the actor's: a disguise stays one.
  const src = veiled ? CONFIG.Token.documentClass.DEFAULT_ICON : doc.texture?.src;
  return still(src) ? { name, img: src } : { name, icon: "fa-solid fa-user" };
}
