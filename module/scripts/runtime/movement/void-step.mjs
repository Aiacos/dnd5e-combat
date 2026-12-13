/**
 * Issues #421/#422: a creature walking or crawling (movement modes on) is dragged past an edge where the floor below is more than
 * one step lower. The path stops on the first square over the void (core/movement/altitude.mjs `alignPath`, issue "falls").
 *  - The GM chooses: jump (the walk, then dnd5e's fall at once: damage, Prone), move down (the walk to the edge, then one
 *    `displace` step onto the first floor under that square: no damage, no fall) or cancel (nothing moves). He used to get a
 *    silent « move down » nobody chose, cut by the floor's Surface or a roof-edge wall.
 *  - The player is asked: « {name} would jump {distance} down to {level}. Jump? » Yes: the walk to the first square over the void,
 *    then the fall (in combat that square is paid like any other); no: the walk stops on the last square before the edge.
 *  - « Down to {level} »: the first floor met under that square (`boundsUnder`: the highest Surface below, otherwise the level's
 *    base) and the level whose range holds that height (`levelAt`). With one level or none: « the ground ». The whole phrase
 *    (`Vide.VersNiveau` / `Vide.VersSol`) is one key, so that each language writes its own article (« jusqu'au sol »).
 */

import { MODULE_ID } from "../../constants.mjs";
import { coherentElevation } from "../../core/movement/altitude.mjs";
import { boundsUnder, levelAt, clearanceOf } from "../../adapter/movement/altitude.mjs";
import { loc, log } from "../shared.mjs";

/**
 * Where the creature lands under the last point of the path (the square over the void).
 * @returns {{elevation: number, level: string|undefined, distance: number, place: string}}
 */
export function landingUnder(token, point) {
  const scene = token.parent;
  const { ground, ceiling } = boundsUnder(token, point);
  const level = levelAt(scene, ground, point.level ?? token._source.level);
  const elevation = coherentElevation(point.action ?? token.movementAction, ground, ground, clearanceOf(scene), ceiling);
  const named = (scene.levels?.size > 1) ? scene.levels.get(level)?.name : null;
  const place = named ? loc("Vide.VersNiveau", { level: named }) : loc("Vide.VersSol");
  return { elevation, level, distance: Math.max(0, (point.elevation ?? 0) - elevation), place };
}

/**
 * The void window: the GM's three choices, or the player's two. Returns the action chosen, null when cancelled or closed.
 * @param {"gm"|"player"} who
 */
async function ask(token, landing, who) {
  const data = { name: token.name, distance: `${Math.round(landing.distance * 100) / 100} ${token.parent.grid.units ?? ""}`.trim(), place: landing.place };
  const buttons = (who === "gm") ? [
    { action: "jump", label: loc("Vide.Sauter", data), icon: "fa-solid fa-person-falling", default: true },
    { action: "down", label: loc("Vide.Descendre", data), icon: "fa-solid fa-arrow-down" },
    { action: "cancel", label: game.i18n.localize("Cancel"), icon: "fa-solid fa-xmark" }
  ] : [
    { action: "jump", label: loc("Vide.Oui"), icon: "fa-solid fa-person-falling" },
    { action: "stay", label: loc("Vide.Non"), icon: "fa-solid fa-hand", default: true }
  ];
  const answer = await foundry.applications.api.DialogV2.wait({
    classes: ["das-themed"],
    window: { title: loc("Vide.Titre"), icon: "fa-solid fa-person-falling" },
    content: `<p>${loc((who === "gm") ? "Vide.Texte" : "Vide.Question", data)}</p>`,
    buttons,
    rejectClose: false
  }).catch(err => { log(`void step: window closed with an error — ${err.message}`); return null; });
  return buttons.some(b => (b.action === answer) && (b.action !== "cancel")) ? answer : null;
}

/**
 * The GM dragged a creature into the void: his choice, then the move.
 * @param {TokenDocument} token
 * @param {object[]} path         the aligned path, its last point over the void at the old height
 * @param {object} options
 * @param {object} options.moveOptions   the walk's options (ruler, rotation, the drag's own `constrainOptions`)
 * @param {Function} options.fall        `fallNow` (runtime/movement/altitude.mjs)
 * @param {Function} [options.after]     after a walk (the level followed)
 */
export async function gmVoidStep(token, path, { moveOptions, fall, after=null }) {
  const edge = path.at(-1);
  const landing = landingUnder(token, edge);
  const choice = await ask(token, landing, "gm");
  log(`${token.name}: dragged into the void by the GM — ${choice ?? "cancelled"} (${landing.distance}, ${landing.place})`);
  if ( !choice ) return null;
  const options = { ...moveOptions, [MODULE_ID]: { altitude: true } };
  if ( choice === "jump" ) {
    await token.move(path, options);
    await after?.();
    await fall(token);
    return choice;
  }
  if ( path.length > 1 ) {
    await token.move(path.slice(0, -1), options);
    await after?.();
  }
  await token.move([{ x: edge.x, y: edge.y, elevation: landing.elevation, level: landing.level, action: "displace" }],
    { [MODULE_ID]: { altitude: true }, constrainOptions: { ignoreWalls: true } });
  return choice;
}

/**
 * A player walked a creature into the void: jump (the walk, then the fall) or stay (the walk up to the last square before the edge).
 * Same options as `gmVoidStep`; `notice` shows « Into the void! » over the token when it jumps.
 */
export async function playerVoidStep(token, path, { moveOptions, fall, after=null, notice=null }) {
  const landing = landingUnder(token, path.at(-1));
  const choice = await ask(token, landing, "player");
  log(`${token.name}: walked to the void's edge — ${choice === "jump" ? "jumps" : "stays"} (${landing.distance}, ${landing.place})`);
  const options = { ...moveOptions, [MODULE_ID]: { altitude: true } };
  if ( choice === "jump" ) {
    notice?.();
    await token.move(path, options);
    await after?.();
    await fall(token);
    return choice;
  }
  if ( path.length > 1 ) {
    await token.move(path.slice(0, -1), options);
    await after?.();
  }
  return "stay";
}
