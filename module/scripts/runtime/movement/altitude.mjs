/**
 * Modes de déplacement et élévation (SPEC §17.4, demande de l'utilisateur du 2026-09-26) : marcher et ramper au sol,
 * voler à 5 ft au moins au-dessus, fouir à 5 ft au moins dessous. Le sol : la Surface qui arrête le déplacement sous le
 * token, sinon la base de son niveau (adapter/movement/altitude.mjs).
 *
 *  - Chaque déplacement (glisser, clavier, clic au sol, champ d'élévation du HUD) est aligné AVANT de partir : ses points
 *    reçoivent l'élévation de leur mode (`alignPath`, core/movement/altitude.mjs). `preMoveToken` est synchrone et ses points de
 *    passage sont figés (client/documents/token.mjs:1976-1990) : un chemin à corriger est refusé puis relancé corrigé,
 *    comme les attaques d'opportunité le font déjà (runtime/engine/actions.mjs). Au sol, une marche de 5 ft au plus : plus haut
 *    il faut grimper (refusé), plus bas c'est une chute — le chemin s'arrête au-dessus du vide et dnd5e met la créature
 *    « En chute » (documents/token.mjs:436), le MJ la fait tomber d'un clic sur l'icône (canvas/token.mjs:168), dégâts
 *    compris. The GM follows any rise; dragged into the void, he chooses: jump, move down or cancel (#421/#422,
 *    runtime/movement/void-step.mjs).
 *  - Changer de mode (HUD du token, barre d'actions : une mise à jour de `movementAction`) déplace le token verticalement dans le
 *    bon mode, au prix du déplacement : décoller de 5 ft, atterrir, s'enfouir, remonter. Ce choix vaut décision : une
 *    créature sans la vitesse de vol (ou de fouissement) la reçoit, égale à sa marche, par un effet que le moteur retire
 *    quand elle reprend un mode qui n'en a pas besoin (demande de l'utilisateur, 2026-09-26). Refusé seulement si le
 *    tour ne permet plus ce mouvement.
 *  - Monter ou descendre par le champ d'élévation du HUD, sans bouger : au-dessus du sol, la créature s'envole si elle
 *    le peut ; dessous, elle fouit ; au sol, elle atterrit.
 *  - Non touchés : les déplacements forcés du moteur (`cleared` : poussée, empoignade, avaler), la téléportation, les
 *    objets pilotés (Main de Bigby, sphères), ce qui n'est pas une créature, et l'annulation.
 */

import { MODULE_ID } from "../../constants.mjs";
import { placementOf, alignPath, modeShift, coherentElevation, speedFor, flightChoice } from "../../core/movement/altitude.mjs";
import { climbSystemOn } from "../../core/movement/climb-system.mjs";
import { walkOptions, continuedFlags } from "../../adapter/movement/movement.mjs";
import { boundsUnder, levelAt, clearanceOf, modeRefusalFor, groundModeOf, effectiveMode, grantSpeedFor, revokeSpeedsBut, grantedSpeedEffects, isAirborne, proneAloft, speedsOf } from "../../adapter/movement/altitude.mjs";
import { pilotOf, isIntangible } from "../../adapter/summons/pilot.mjs";
import { route } from "../router.mjs";
import { loc, log, notice } from "../shared.mjs";
import { forceMoveLater, acceptedBeforeWalk, refusalsOf } from "./move-gate.mjs";
import { isEthereal } from "../../adapter/vision/plane.mjs";
import { gmVoidStep, playerVoidStep } from "./void-step.mjs";

export const ALTITUDE_SETTING = "altitude";

/**
 * §218 : faire tomber un token tout de suite (la chute de dnd5e, dégâts compris) — branché par runtime/movement/falls.mjs (`setFallAction`) :
 * ce fichier n'importe pas celui des chutes, qui dépend de l'escalade, qui dépend de celui-ci.
 */
let fallAction = null;
export const setFallAction = fn => { fallAction = fn; };
export async function fallNow(token) {
  if ( !climbSystemOn() || isEthereal(token) ) return false;   // §224 : système coupé ; §225 : pas de chute dans l'Éthéré
  return fallAction ? fallAction(token) : false;
}

/** Le token est-il « En chute » de dnd5e, en l'air, dans un mode au sol (ni vol, ni escalade) ? */
export function fallingAloft(token) {
  if ( !climbSystemOn() || !token.actor?.statuses?.has("falling") ) return false;
  if ( placementOf(token._source.movementAction) !== "ground" ) return false;
  return (token._source.elevation ?? 0) > boundsUnder(token, token._source).ground + 1e-6;
}
const BETTER_LEVELS = "baileywiki-better-levels";

const MOVEMENT_FIELDS = ["x", "y", "elevation", "level", "width", "height", "depth", "shape"];

function concerned(token, { switchedOff=false }={}) {
  // §224 : l'interrupteur du MJ domine le réglage « Modes de déplacement et élévation » — coupé, aucun alignement, aucun mode imposé
  // (`switchedOff` : la question posée quand même, pour le seul changement de niveau du HUD).
  if ( (!switchedOff && !climbSystemOn()) || !game.settings.get(MODULE_ID, ALTITUDE_SETTING) ) return false;
  const actor = token.actor;
  if ( !actor || (actor.system?.isCreature === false) ) return false;
  if ( isEthereal(token) ) return false;   // §225 : l'Éthéré n'obéit pas à la gravité — élévation libre
  return !pilotOf(token) && !isIntangible(token);
}

/** Ce qu'on recopie d'un point de passage pour relancer un déplacement (comme runtime/engine/actions.mjs). */
const copyOf = ({ x, y, elevation, width, height, depth, shape, level, action, snapped, explicit, checkpoint }) =>
  ({ x, y, elevation, width, height, depth, shape, level, action, snapped, explicit, checkpoint });

const refuse = (token, key, data) => {
  ui.notifications.warn(loc(`Altitude.${key}`, { name: token.name, ...data }));
  notice(token, loc(`Retour.Altitude.${key}`));
};

/**
 * Comme le comportement `changeLevel` du cœur (change-level.mjs:110) : la vue de celui qui contrôle le token suit son
 * changement de niveau, s'il regardait le niveau d'où il vient.
 */
async function followLevel(token, from) {
  const to = token._source.level;
  if ( (to === from) || !token.parent.isView || (canvas.level?.id !== from) || !token.object?.controlled ) return;
  await token.parent.view({ level: to, controlledTokens: [token.id] });
}

/* -------------------------------------------- */
/*  Changer de mode                             */
/* -------------------------------------------- */

/**
 * Passe le token dans le mode `to` : le mouvement vertical d'abord (payé comme un déplacement), le mode ensuite.
 * `flags`: what the vertical move carries for the gate (`forcedMove`).
 * @returns {Promise<boolean>}
 */
export async function switchMode(token, to, shift, value=to, flags={}) {
  if ( shift ) {
    const reached = () => Math.abs((token._source.elevation ?? 0) - shift.elevation) <= 1e-6;
    // Le niveau suit l'élévation (levelAt), sauf sous terre.
    const level = (placementOf(shift.action) === "under") ? token._source.level : levelAt(token.parent, shift.elevation, token._source.level);
    const moved = { elevation: shift.elevation, action: shift.action, ...((level !== token._source.level) ? { level } : {}) };
    const from = token._source.level, refused = refusalsOf(token);
    await token.move([moved], { [MODULE_ID]: { altitude: true, ...flags } });
    if ( refusalsOf(token) !== refused ) return false;   // its window is open: no displace step behind it; forced, the move comes back (`verticalMove`)
    if ( !reached() && (placementOf(to) === "ground") ) {
      // Revenir au sol de son niveau ne doit jamais rester bloqué : un token posé SUR une surface (plancher du dessus)
      // ne peut plus redescendre en volant (le cœur la tient pour pleine vers le bas). Un pas `displace` n'est pas
      // contraint (constrainMovementPath : « unless teleporting ») ; le sol visé est celui de son propre niveau.
      await token.move([{ ...moved, action: "displace" }], { [MODULE_ID]: { altitude: true, ...flags }, constrainOptions: { ignoreWalls: true } });
      if ( reached() ) log(`${token.name}: back to the ground via a displace step (blocked by a surface)`);
    }
    if ( !reached() ) return false;
    await followLevel(token, from);
  }
  if ( token._source.movementAction !== value ) await token.update({ movementAction: value }, { [MODULE_ID]: { altitude: true } });
  log(`${token.name}: mode ${to}${shift ? `, elevation ${shift.elevation}` : ""}`);
  return true;
}

/**
 * Le mode choisi dans le HUD du token (ou la barre d'actions) : la vitesse qui manque est accordée, le mouvement vertical fait,
 * le mode posé, puis les vitesses accordées qui ne servent plus retirées. `value` null : le mode par défaut du cœur.
 * @returns {Promise<boolean>}
 */
async function applyMode(token, value) {
  const to = value ?? CONFIG.Token.movement.defaultAction;
  const shiftTo = () => {
    const { ground, ceiling } = boundsUnder(token);
    return modeShift(token.movementAction, to, token._source.elevation ?? 0, ground, clearanceOf(token.parent), ceiling);
  };
  // MOV-183: landing (or rising) while Prone in midair is a move like any other: a player is asked before it. Forced for good: Prone also
  // takes its Fly Speed away, and the gate would ask a second time (movement used up).
  const accepted = shiftTo() ? await acceptedBeforeWalk(token) : [];
  if ( !accepted ) return false;
  const granted = await grantSpeedFor(token, to);
  if ( granted ) notice(token, loc("Retour.Altitude.Accordee", { mode: game.i18n.localize(CONFIG.Token.movement.actions[to]?.label ?? to) }), "gain");
  if ( !(await switchMode(token, to, shiftTo(), value, accepted.length ? { forcedMove: true } : {})) ) {
    if ( granted ) await revokeSpeedsBut(token, token.movementAction);
    return false;
  }
  await revokeSpeedsBut(token, to);
  return true;
}

/** Une vitesse accordée par le moteur que le mode `to` n'utilise pas ? */
const staleGrant = (token, to) => grantedSpeedEffects(token.actor).some(e => e.getFlag(MODULE_ID, "grantedSpeed") !== speedFor(to));

/** Une mise à jour de `movementAction` seule : on la remplace par ce qu'elle demande (vitesse, mouvement vertical). */
function onPreUpdateToken(token, changes, options) {
  if ( !("movementAction" in changes) || options?.[MODULE_ID]?.altitude ) return true;
  if ( MOVEMENT_FIELDS.some(k => k in changes) || !concerned(token) ) return true;
  const value = changes.movementAction ?? null;
  const to = value ?? CONFIG.Token.movement.defaultAction;
  if ( options?.[MODULE_ID]?.forced ) {
    // Mis À terre, relevé : pas un choix de mode ; un vol accordé qui ne sert plus tombe quand même.
    if ( staleGrant(token, to) ) setTimeout(() => revokeSpeedsBut(token, to).catch(err => console.error(`${MODULE_ID} | granted speed`, err)), 0);
    return true;
  }
  const pos = token._source;
  const { ground, ceiling } = boundsUnder(token);
  const shift = modeShift(token.movementAction, to, pos.elevation ?? 0, ground, clearanceOf(token.parent), ceiling);
  if ( !shift && !modeRefusalFor(token.actor, to) && !staleGrant(token, to) ) return true;
  applyMode(token, value).then(ok => { if ( !ok ) refuse(token, "Impossible"); })
    .catch(err => console.error(`${MODULE_ID} | mode change`, err));
  return false;
}

/* -------------------------------------------- */
/*  S'envoler, atterrir (menu, §238)            */
/* -------------------------------------------- */

/**
 * §238 : ce que le menu propose pour le vol à ce token (`takeOff`, `land`), ou null. Aussi quand l'interrupteur « Escalade et chutes »
 * est coupé (§224, le cas de `dnd-6`) : décoller et atterrir sont des choix, pas une chute ni un alignement imposé.
 */
export function flightChoiceOf(token) {
  if ( !token?.isOwner || !concerned(token, { switchedOff: true }) ) return null;
  const { ground, ceiling } = boundsUnder(token);
  // Le mode du document, pas la source : un token dont personne n'a choisi le mode a `null` en source (le mode par défaut du cœur).
  return flightChoice({ mode: token.movementAction, airborne: isAirborne(token), flySpeed: Number(speedsOf(token.actor).fly) || 0,
    ground, ceiling, clearance: clearanceOf(token.parent) });
}

/**
 * §238 : s'envoler (5 ft au-dessus du sol) ou atterrir (descendre en volant jusqu'à son sol, d'un niveau à l'autre s'il le faut) — le
 * même chemin que le choix du mode dans le HUD du cœur (`applyMode`) : mouvement vertical payé comme un déplacement, puis le mode.
 * En l'air dans un mode au sol (une créature qui vole sans qu'on ait changé son mode) : le mode vol d'abord, puis l'atterrissage.
 * @returns {Promise<boolean>}
 */
export async function takeFlight(token, choice=flightChoiceOf(token)) {
  if ( !choice ) return false;
  let ok;
  if ( choice === "takeOff" ) ok = await applyMode(token, "fly");
  else {
    if ( placementOf(token.movementAction) !== "air" ) await switchMode(token, "fly", null);
    ok = await applyMode(token, groundModeOf(token.actor));
  }
  if ( !ok ) refuse(token, "Impossible");
  log(`${token.name}: ${choice === "takeOff" ? "takes off" : "lands"} from the menu${ok ? "" : " — refused"}`);
  return ok;
}

/** §238 : les entrées du menu de son propre token (MJ et joueurs), selon ses vitesses : « S'envoler » ou « Atterrir ». */
export function flightEntries(token) {
  const choice = flightChoiceOf(token);
  if ( choice === "takeOff" ) return [{ icon: "fa-solid fa-dove", label: loc("Menu.SEnvoler"), run: () => takeFlight(token, choice) }];
  if ( choice === "land" ) return [{ icon: "fa-solid fa-plane-arrival", label: loc("Menu.Atterrir"), run: () => takeFlight(token, choice) }];
  return [];
}

/* -------------------------------------------- */
/*  Aligner chaque déplacement                  */
/* -------------------------------------------- */

/**
 * Le niveau de chaque point d'un chemin d'après son élévation (`levelAt`) : monter au-dessus du haut de son niveau fait
 * passer dans celui du dessus, descendre sous son bas dans celui du dessous — le cœur ne le fait pas (demande de
 * l'utilisateur, 2026-09-26). Un point dont le niveau diffère de celui du départ (escalier, pas `displace` de l'A*) garde
 * le sien. En fouissement, on reste dans son niveau : sous le sol, on n'est pas dans la cave du dessous.
 */
function levelsAlong(token, origin, waypoints, elevations) {
  let current = origin.level;
  return waypoints.map((w, n) => {
    const base = ((w.level ?? origin.level) !== origin.level) ? w.level : current;
    current = (placementOf(w.action) === "under") ? base : levelAt(token.parent, elevations[n], base);
    return current;
  });
}

/** Le déplacement ne fait que monter ou descendre (champ d'élévation du HUD, touches d'élévation) ? */
function isPureVertical(origin, waypoints) {
  const last = waypoints.at(-1);
  return waypoints.every(w => (w.x === origin.x) && (w.y === origin.y) && ((w.level ?? origin.level) === origin.level))
    && (Math.abs((last.elevation ?? 0) - (origin.elevation ?? 0)) > 1e-6);
}

/** Le déplacement ne fait que changer de niveau, sans bouger ni changer d'élévation (bouton « niveau » du HUD) ? */
function isLevelOnly(origin, waypoints) {
  const last = waypoints.at(-1);
  return waypoints.every(w => (w.x === origin.x) && (w.y === origin.y))
    && ((last.level ?? origin.level) !== origin.level) && (Math.abs((last.elevation ?? 0) - (origin.elevation ?? 0)) < 1e-6);
}

/** Sur place, vers un autre niveau, posé à sa base : la recette du comportement `changeLevel` du cœur (escaliers). */
function isStairsLevelChange(token, origin, waypoints) {
  const last = waypoints.at(-1);
  if ( !last.level || (last.level === origin.level) ) return false;
  if ( !waypoints.every(w => (w.x === origin.x) && (w.y === origin.y)) ) return false;
  const base = token.parent.levels.get(last.level)?.elevation?.base;
  return Number.isFinite(base) && (Math.abs((last.elevation ?? 0) - base) < 1e-6);
}

/**
 * Changer de niveau par le HUD : le token va au sol de ce niveau, à l'élévation de son mode (en vol 5 ft au-dessus, en
 * fouissement 5 ft dessous). Un seul pas `displace` (la recette du comportement `changeLevel` du cœur, change-level.mjs:163) :
 * un plancher ne l'arrête pas. Ce que faisait le réglage « Set elevation on level change » de Baileywiki Better Levels
 * (qui pose toujours le token au bas du niveau, quel que soit son mode) — à couper quand ce réglage-ci est actif.
 */
function levelOnlyMove(token, last) {
  const bounds = boundsUnder(token, last);
  // On a choisi CE niveau : si son sol est ailleurs (pas de plancher de l'étage ici, sol du rez-de-chaussée), sa base.
  const level = token.parent.levels.get(last.level);
  const bottom = level?.elevation?.bottom ?? -Infinity;
  const top = level?.elevation?.top ?? Infinity;
  const ground = ((bounds.ground >= bottom) && (bounds.ground < top)) ? bounds.ground : (level?.elevation?.base ?? bounds.ground);
  const ceiling = bounds.ceiling;
  const elevation = coherentElevation(proneAloft(token) ? "fly" : token.movementAction, ground, ground, clearanceOf(token.parent), ceiling);
  const from = token._source.level;
  log(`${token.name}: level ${from} → ${last.level}, elevation ${elevation} (ground ${ground})`);
  token.move([{ elevation, level: last.level, action: "displace" }], { [MODULE_ID]: { altitude: true }, constrainOptions: { ignoreWalls: true } })
    .then(() => followLevel(token, from))
    .catch(err => console.error(`${MODULE_ID} | level change`, err));
  return false;
}

/**
 * Monter ou descendre sur place : le mode suit l'élévation voulue — au-dessus du sol voler, dessous fouir, au sol le
 * mode au sol. Même mode qu'avant : on laisse l'alignement ordinaire faire.
 */
function verticalMove(token, last, movement=null, forced=false) {
  const { ground, ceiling } = boundsUnder(token);
  const clearance = clearanceOf(token.parent);
  const wanted = last.elevation ?? 0;
  const current = token.movementAction;
  if ( placementOf(current) === null ) return null;   // escalade, nage, saut : l'élévation est libre
  const to = (wanted > ground + 1e-6) ? "fly" : ((wanted < ground - 1e-6) ? "burrow"
    : ((placementOf(current) === "ground") ? current : groundModeOf(token.actor)));
  log(`${token.name}: elevation ${token._source.elevation} → ${wanted} in place (level ${token._source.level}, ground ${ground}, ceiling ${ceiling}): ${current} → ${to}`);
  if ( placementOf(to) === placementOf(current) ) return null;
  if ( modeRefusalFor(token.actor, to) ) {
    // Le MJ pose où il veut : une créature sans vol laissée en l'air est « En chute » (dnd5e). §412 : un joueur qui force aussi.
    if ( game.user.isGM || forced ) return true;
    // §412 (issue #44, lot 5) : la fenêtre de légalité ; forcé, la même montée repart (`forcedMove`), comme le MJ la poserait.
    const mode = game.i18n.localize(CONFIG.Token.movement.actions[to]?.label ?? to);
    notice(token, loc("Retour.Altitude.SansVitesse"));
    if ( movement ) forceMoveLater(token, movement, [{ key: `noSpeed.${to}`, line: loc("Altitude.SansVitesse", { name: token.name, mode }) }]);
    else refuse(token, "SansVitesse", { mode });
    return false;
  }
  const elevation = coherentElevation(to, wanted, ground, clearance, ceiling);
  const action = (placementOf(to) === "ground") ? current : to;
  switchMode(token, to, { elevation, action }, to, forced ? { forcedMove: true } : {}).then(ok => { if ( !ok ) refuse(token, "Impossible"); })
    .catch(err => console.error(`${MODULE_ID} | mode change from elevation`, err));
  return false;
}

function onPreMoveToken(token, movement, operation) {
  const flags = operation?.[MODULE_ID] ?? continuedFlags(token, movement);   // §99 : morceau enchaîné par le cœur
  if ( flags?.cleared || flags?.altitude || operation?.isUndo ) return true;
  // §224 : système d'escalade et de chute coupé — le déplacement garde l'élévation demandée ; seul le bouton « niveau » du HUD pose
  // encore le token au sol du niveau choisi (sans quoi il y arrivait à son ancienne élévation, sous le plancher de ce niveau).
  if ( !climbSystemOn() ) {
    const all = [...movement.passed.waypoints, ...movement.pending.waypoints];
    if ( !all.length || !concerned(token, { switchedOff: true }) ) return true;
    return (isLevelOnly(movement.origin, all) && !isStairsLevelChange(token, movement.origin, all)) ? levelOnlyMove(token, all.at(-1)) : true;
  }
  if ( !concerned(token) ) return true;
  // §218 : la chute de dnd5e (`plummet` : un pas `fall`, d'un niveau à l'autre s'il le faut, documents/token.mjs:398) passe telle quelle
  // — réalignée ici, elle était refusée : les dégâts tombaient mais le token restait en l'air, et chaque mouvement relançait une chute.
  if ( [...movement.passed.waypoints, ...movement.pending.waypoints].some(w => w.action === "fall") ) return true;
  // §218 : un token « En chute » qu'on veut bouger tombe d'abord (dégâts compris) — il était recalé au sol en silence, d'un niveau à
  // l'autre, sans dégâts. Le déplacement demandé est abandonné : on le refait une fois au sol.
  if ( fallingAloft(token) ) {
    log(`${token.name}: falling — falls before moving`);
    fallNow(token).catch(err => console.error(`${MODULE_ID} | fall before moving`, err));
    return false;
  }
  const waypoints = [...movement.passed.waypoints, ...movement.pending.waypoints];
  if ( !waypoints.length ) return true;
  const origin = movement.origin;

  // §18.26 : le changement de niveau d'un escalier (comportement `changeLevel` du cœur, change-level.mjs:163-164) — sur
  // place, à la base du niveau choisi, planchers ignorés. Le réaligner le relancerait sans `ignoreWalls` : un plancher
  // (Surface) l'arrêterait (vu en jeu le 2026-09-26 : le dialogue « monter / descendre » ne menait plus nulle part).
  if ( isStairsLevelChange(token, origin, waypoints) ) return true;
  // MOV-183: a Prone hoverer never drops because it is moved. A player's own move goes on as it is to the gate, which refuses it; the GM's,
  // or a forced one, is kept at its elevation below.
  const hovers = proneAloft(token, origin);
  if ( hovers && !game.user.isGM && !flags?.forcedMove && waypoints.some(w => placementOf(w.action)) ) return true;
  if ( isLevelOnly(origin, waypoints) ) return levelOnlyMove(token, waypoints.at(-1));

  if ( isPureVertical(origin, waypoints) ) {
    const verdict = verticalMove(token, waypoints.at(-1), movement, !!flags?.forcedMove);
    if ( verdict !== null ) return verdict;
  }

  const clearance = clearanceOf(token.parent);
  // Un mode au sol nettement en l'air (ou sous terre) chez une créature qui vole (ou fouit) : elle prend ce mode plutôt
  // que d'être ramenée au sol. Le mode d'abord, puis le même déplacement dans ce mode (il repasse par ici : aligné,
  // puis contrôlé par le tour).
  const implied = effectiveMode(token, origin);
  if ( implied !== token.movementAction ) {
    const again = waypoints.map(w => ({ ...copyOf(w), action: (placementOf(w.action) === "ground") ? implied : w.action }));
    (async () => {
      if ( !(await switchMode(token, implied, null)) ) return;
      await token.move(again, walkOptions(movement));
    })().catch(err => console.error(`${MODULE_ID} | movement in the elevation's mode`, err));
    return false;
  }
  const points = waypoints.map(w => {
    const bounds = boundsUnder(token, w), elevation = w.elevation ?? 0;
    const floats = hovers && (placementOf(w.action) === "ground") && (elevation > bounds.ground + 1e-6);
    return { elevation, action: floats ? "fly" : w.action, ...bounds };
  });
  // #421/#422: the GM chooses only when the creature steps off its floor; one already in the air (left there with the switch off,
  // §224) is put back on the ground as before.
  const aloft = (origin.elevation ?? 0) > boundsUnder(token, origin).ground + clearance + 1e-6;
  const result = alignPath(origin, points, { clearance, step: clearance, lenient: game.user.isGM || hovers, followDrops: aloft || hovers });
  const levels = levelsAlong(token, origin, waypoints.slice(0, result.kept), result.elevations);
  const relevelled = levels.some((level, n) => level !== waypoints[n].level);
  if ( !result.changed && !relevelled ) return true;
  log(`${token.name}: path aligned — ${points.map((p, n) => `${p.action} ${p.elevation}→${result.elevations[n] ?? "×"} (ground ${p.ground}, ceiling ${p.ceiling}, level ${levels[n] ?? "×"})`).join("; ")}${result.issue ? ` [${result.issue}]` : ""}`);
  if ( result.issue === "tooHigh" ) refuse(token, "TropHaut");
  if ( !result.kept ) return false;
  const again = waypoints.slice(0, result.kept).map((w, n) => ({ ...copyOf(w), elevation: result.elevations[n], level: levels[n] }));
  const from = token._source.level;
  // #421/#422: the GM dragged it into the void — his choice (jump, move down, cancel), the drag's own wall options kept.
  const after = () => (relevelled ? followLevel(token, from) : null);
  if ( (result.issue === "falls") && game.user.isGM ) {
    gmVoidStep(token, again, { moveOptions: { ...walkOptions(movement), constrainOptions: movement.constrainOptions ?? {} }, fall: fallNow, after })
      .catch(err => log(`${token.name}: dragged into the void by the GM, move failed — ${err.message}`));
    return false;
  }
  // #422 step 3: a player walking off his floor is asked (jump and fall, or stop on the edge square). Already in the air: falls at once.
  if ( (result.issue === "falls") && !aloft ) {
    playerVoidStep(token, again, { moveOptions: walkOptions(movement), fall: fallNow, after, notice: () => notice(token, loc("Retour.Altitude.Chute")) })
      .catch(err => log(`${token.name}: walked to the void's edge, move failed — ${err.message}`));
    return false;
  }
  if ( result.issue === "falls" ) notice(token, loc("Retour.Altitude.Chute"));
  token.move(again, { ...walkOptions(movement), [MODULE_ID]: { altitude: true } }).then(async () => {
    if ( relevelled ) await followLevel(token, from);
    // #421: walked off a ledge while already in the air (#422 asks the others first) — the fall follows at once, as for a step off an edge (§219). dnd5e's Falling status is not put
    // there: with Surfaces on the scene it only looks for one of the token's own level under it (dnd5e.mjs `_findSupportingSurface`).
    if ( result.issue === "falls" ) {
      log(`${token.name}: walked into the void — falls`);
      await fallNow(token);
    }
  }).catch(err => console.error(`${MODULE_ID} | movement aligned to the ground`, err));
  return false;
}

/* -------------------------------------------- */

export function registerAltitude() {
  game.settings.register(MODULE_ID, ALTITUDE_SETTING, {
    name: `DND5ECOMBAT.Reglage.${ALTITUDE_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${ALTITUDE_SETTING}.Aide`,
    scope: "world", config: true, type: Boolean, default: true
  });
  // Baileywiki Better Levels remet l'élévation au bas du niveau à chaque changement de niveau (updateToken, token-hud.mjs:44) :
  // incompatible avec un niveau qui suit l'élévation (vu en jeu le 2026-09-26 : monté à 16 ft, ramené à 15 ; redescendu à
  // 5 ft, posé à 0 et lu comme un atterrissage). On le dit au MJ.
  route("ready", () => {
    if ( !game.user.isGM || !game.settings.get(MODULE_ID, ALTITUDE_SETTING) ) return;
    if ( !game.modules.get(BETTER_LEVELS)?.active ) return;
    let on = false;
    try { on = game.settings.get(BETTER_LEVELS, "setElevationOnLevelChange") === true; } catch { /* réglage absent */ }
    if ( on ) ui.notifications.warn(loc("Altitude.BetterLevels"), { permanent: true });
  }, { label: "movement modes: Better Levels setting" });
  route("preUpdateToken", onPreUpdateToken, { cancellable: true, label: "movement mode: elevation" });
  // Avant le plafond du tour et les attaques d'opportunité (runtime/engine/actions.mjs) : ils jugent le chemin aligné.
  route("preMoveToken", onPreMoveToken, { cancellable: true, label: "movement: mode elevation" });
}
