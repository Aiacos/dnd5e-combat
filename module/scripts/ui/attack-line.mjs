/**
 * #33 (continued): the line of sight at targeting — from the attacker (at its arrival cell if it approaches) to the target, green
 * where the view is clear, orange from what gives Cover, red from Total Cover or beyond the range, blue when
 * the attacker does not see its target; the distance written in the middle. Drawn on this client alone (`canvas.controls`),
 * erased with the cursor's badge; nothing is placed on the scene. World setting `attackLine`, disabled by default.
 *
 * Look (§634): a thin line, and two effects the table switches on independently — `attackLineCurve` bows the line into a gentle
 * arc (core/attack/attack-line.mjs `linePoint`), `attackLinePulse` sends a crest of opacity from the attacker to the target. The
 * pulse rebuilds nothing: the line is cut once into short strokes and one ticker only changes their `alpha`; it stops by itself
 * when the line is hidden or the canvas torn down.
 */

import { MODULE_ID } from "../constants.mjs";
import { attackLineOf } from "../adapter/attack/attack-line.mjs";
import { lineSagitta, linePoint, linePieces, pulseAlpha } from "../core/attack/attack-line.mjs";
import { loc } from "../runtime/shared.mjs";

const COLORS = { clear: 0x4fc35a, unseen: 0x4a9ce8, cover: 0xf09a2a, blocked: 0xe0473c };
/** Pulse: one crest every `PULSE_SQUARES` grid squares, crossing its wavelength in `PULSE_MS`. */
const PULSE_SQUARES = 5;
const PULSE_MS = 1100;
let layer = null;
/** The strokes the pulse animates: `{ g, at }`, `at` in wavelengths from the attacker. */
let pulsing = [];
let ticking = false;

/** Is the line in service (world setting)? */
export function attackLineOn() {
  try { return game.settings.get(MODULE_ID, "attackLine") === true; } catch { return false; }
}

/**
 * A contact attack: a melee attack that is not thrown (a thrown weapon, when thrown, keeps its line). The world setting
 * `attackLineMelee` (enabled by default) shows it or not.
 */
export function meleeAttack(activity, attackMode=null) {
  return (activity?.attack?.type?.value === "melee") && !String(attackMode ?? "").includes("thrown");
}

function meleeLineOn() {
  try { return game.settings.get(MODULE_ID, "attackLineMelee") !== false; } catch { return true; }
}

const flag = key => { try { return game.settings.get(MODULE_ID, key) === true; } catch { return false; } };

/** The look this client draws: curved or straight, pulsing or still (no pulse in the core's photosensitive mode). */
function lookOf(options) {
  let still = false;
  try { still = game.settings.get("core", "photosensitiveMode") === true; } catch { /* older core: no such setting */ }
  return { curve: options.curve ?? flag("attackLineCurve"), pulse: (options.pulse ?? flag("attackLinePulse")) && !still };
}

function container() {
  if ( layer && !layer.destroyed && layer.parent ) return layer;
  if ( !canvas?.controls ) return null;
  layer = new PIXI.Container();
  layer.eventMode = "none";
  canvas.controls.addChild(layer);
  return layer;
}

/** The pulse: only the opacity of strokes drawn once. Leaves the ticker as soon as nothing pulses. */
function tick() {
  pulsing = pulsing.filter(p => !p.g.destroyed);
  if ( !pulsing.length || !layer || layer.destroyed ) return stopPulse();
  const now = performance.now() / PULSE_MS;
  for ( const p of pulsing ) p.g.alpha = pulseAlpha(p.at - now);
}

function startPulse() {
  if ( ticking || !canvas?.app?.ticker ) return;
  canvas.app.ticker.add(tick);
  ticking = true;
}

function stopPulse() {
  pulsing = [];
  if ( !ticking ) return;
  canvas?.app?.ticker?.remove(tick);
  ticking = false;
}

/** Is the line drawn? */
export function attackLineShown() {
  return !!layer && !layer.destroyed && (layer.children.length > 0);
}

/** What is drawn right now (scenarios): lines, animated strokes, whether the ticker runs. */
export function attackLineState() {
  const lines = attackLineShown() ? layer.children.filter(c => c.dasLine).map(c => ({ ...c.dasLine })) : [];
  return { shown: attackLineShown(), lines, strokes: pulsing.filter(p => !p.g.destroyed).length, ticking };
}

export function hideAttackLine() {
  stopPulse();
  if ( layer && !layer.destroyed ) layer.removeChildren().forEach(c => c.destroy({ children: true }));
}

/** The distance text: "35 ft", "35 ft · long range", "70 ft · out of range". */
function distanceText(line) {
  const value = Math.round(line.distance.value * 10) / 10;
  let text;
  try { text = dnd5e.utils.formatLength(value, line.distance.units); }
  catch { text = `${value} ${line.distance.units}`; }
  if ( line.range === "longRange" ) text += ` · ${loc("LigneVisee.Longue")}`;
  else if ( line.range === "outOfRange" ) text += ` · ${loc("LigneVisee.HorsPortee")}`;
  return text;
}

/**
 * The width of the line: thin (a 40th of a square, 2 px at least), and never under 2 screen pixels when the view is zoomed out,
 * so it does not fade into the map.
 */
function lineWidth() {
  const base = Math.max(2, canvas.dimensions.size / 40);
  const zoom = canvas.stage?.scale?.x || 1;
  return Math.max(base, 2 / zoom);
}

/**
 * Draws the line of sight from `attacker` to `target` for `activity` (an attack).
 * @param {TokenDocument} attacker
 * @param {TokenDocument} target
 * @param {Activity} activity
 * @param {object} [options]  `posA`: the attacker's arrival position; `unreachable`: all in red; `attackMode`: dnd5e's
 *                            attack mode ("thrown"…). `curve`, `pulse`: force the look instead of reading the settings;
 *                            `keep`: leave the lines already drawn (several lines at once); `slot`: widen the arc of a further
 *                            line sharing both ends.
 */
export function showAttackLine(attacker, target, activity, options={}) {
  if ( !attackLineOn() ) return hideAttackLine();
  if ( !meleeLineOn() && meleeAttack(activity, options.attackMode) ) return hideAttackLine();
  let line = null;
  try { line = attackLineOf(attacker, target, activity, options); }
  catch(err) { console.warn(`${MODULE_ID} | attack line`, err); }
  const root = line ? container() : null;
  if ( !root ) return hideAttackLine();
  if ( !options.keep ) hideAttackLine();
  const { from, to } = line;
  const look = lookOf(options);
  const size = canvas.dimensions.size;
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const sagitta = look.curve ? lineSagitta(length, size, options.slot ?? 0) : 0;
  const at = t => linePoint(from, to, t, sagitta);
  const width = lineWidth();
  // A stroke from fraction t0 to t1: one segment when straight, enough of them to read as an arc when curved.
  const stroke = (g, t0, t1) => {
    const steps = sagitta ? Math.max(1, Math.ceil((t1 - t0) * 32)) : 1;
    const p = at(t0);
    g.moveTo(p.x, p.y);
    for ( let i = 1; i <= steps; i++ ) {
      const q = at(t0 + (((t1 - t0) * i) / steps));
      g.lineTo(q.x, q.y);
    }
  };
  const one = new PIXI.Container();
  one.eventMode = "none";
  one.dasLine = { curve: !!sagitta, pulse: look.pulse, width, sagitta, segments: line.segments.map(s => s.kind) };
  const g = new PIXI.Graphics();
  // A dark fringe under the whole line, readable on any map.
  g.lineStyle({ width: width + 2, color: 0x000000, alpha: 0.5, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
  stroke(g, 0, 1);
  one.addChild(g);
  if ( look.pulse ) {
    // Short strokes drawn once, each its own object: the ticker only sets their opacity.
    const wavelength = PULSE_SQUARES * size;
    const step = Math.min(1 / 8, Math.max(1 / 64, (size * 0.3) / Math.max(length, 1)));
    for ( const piece of linePieces(line.segments, step) ) {
      const s = new PIXI.Graphics();
      s.lineStyle({ width, color: COLORS[piece.kind], alpha: 1, cap: PIXI.LINE_CAP.BUTT });
      stroke(s, piece.from, piece.to);
      one.addChild(s);
      pulsing.push({ g: s, at: (((piece.from + piece.to) / 2) * length) / wavelength });
    }
  }
  else {
    for ( const s of line.segments ) {
      g.lineStyle({ width, color: COLORS[s.kind], alpha: 0.95, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
      stroke(g, s.from, s.to);
    }
  }
  // A mark at each color change: where the obstacle, or the end of range, cuts the line.
  const marks = new PIXI.Graphics();
  for ( const s of line.segments.slice(1) ) {
    const p = at(s.from);
    marks.lineStyle({ width: 1, color: 0x000000, alpha: 0.8 });
    marks.beginFill(COLORS[s.kind], 1).drawCircle(p.x, p.y, Math.max(3, width * 1.5)).endFill();
  }
  one.addChild(marks);

  const { PreciseText } = foundry.canvas.containers;
  const style = PreciseText.getTextStyle({ fill: 0xffffff, fontSize: Math.max(16, size / 4), stroke: 0x000000, strokeThickness: 4 });
  const label = new PreciseText(distanceText(line), style);
  label.anchor.set(0.5, 1);
  const mid = at(0.5);
  label.position.set(mid.x, mid.y - (width * 2) - 2);
  one.addChild(label);
  root.addChild(one);
  if ( look.pulse ) { tick(); startPulse(); }
}

export function registerAttackLine() {
  game.settings.register(MODULE_ID, "attackLine", { scope: "world", config: true, type: Boolean, default: false,
    name: "DND5ECOMBAT.Reglage.attackLine.Nom", hint: "DND5ECOMBAT.Reglage.attackLine.Aide" });
  game.settings.register(MODULE_ID, "attackLineMelee", { scope: "world", config: true, type: Boolean, default: true,
    name: "DND5ECOMBAT.Reglage.attackLineMelee.Nom", hint: "DND5ECOMBAT.Reglage.attackLineMelee.Aide" });
  // §634: the two looks of the line, each on its own; the pulse is on by default (user's choice, 2026-12-05).
  game.settings.register(MODULE_ID, "attackLineCurve", { scope: "world", config: true, type: Boolean, default: false,
    name: "DND5ECOMBAT.Reglage.attackLineCurve.Nom", hint: "DND5ECOMBAT.Reglage.attackLineCurve.Aide" });
  game.settings.register(MODULE_ID, "attackLinePulse", { scope: "world", config: true, type: Boolean, default: true,
    name: "DND5ECOMBAT.Reglage.attackLinePulse.Nom", hint: "DND5ECOMBAT.Reglage.attackLinePulse.Aide" });
}
