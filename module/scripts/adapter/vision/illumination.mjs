/**
 * Light level read on the canvas (SPEC §16.48): the core's sources passed to the pure calculation of
 * core/vision/illumination.mjs.
 *
 * - Global light: `canvas.environment.globalLightSource`, active, and only if the darkness at the point is in its
 *   `data.darkness` range (same test as `EffectsCanvasGroup#testInsideLight`, client/canvas/groups/effects.mjs:331-337; the
 *   darkness of an "Adjust Darkness Level" region included, read like `getDarknessLevel`, effects.mjs:383, but without
 *   depending on the rendering: `darknessLevelAt`). Bright if `data.bright > 0`: a
 *   "dim" global light has `bright: 0, dim: maxR` (client/canvas/groups/environment.mjs:320-331). Twilight (§16.52):
 *   a bright global light counts as dim beyond the world's `twilightDarkness` darkness threshold.
 * - Lights: `canvas.effects.lightSources`, active (neither turned off nor suppressed by Darkness they start from,
 *   sources/base-effect-source.mjs:160), excluding previews; `testPoint` for the lit area (polygon, walls, surfaces and height
 *   included, base-effect-source.mjs:365; a magical light, `priority > 0`, has no vertical bound,
 *   point-light-source.mjs:94-103). Bright Light: within `data.bright` px of the center, as a cylinder like the core's test.
 * - Darkness: `canvas.effects.darknessSources`, active, excluding previews, `testPoint` (point-darkness-source.mjs:114) — same
 *   filter as `testInsideDarkness` (effects.mjs:367-372).
 *
 * The points are VALIDATED positions (`_source`), never the animated position.
 */

import { tokenCenter } from "../turn/turn.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { globalLightLevel, lightLevel, perceivedLight, obscurement, sunlit } from "../../core/vision/illumination.mjs";
import { contentOf } from "../content/content.mjs";
import { devilsSightRange, inOwnDarkness } from "./vision.mjs";
import { lengthIn } from "../movement/units.mjs";

/**
 * The light level at a point of the displayed scene.
 * @param {{x: number, y: number, elevation?: number}} point
 * @returns {{level: number, darkened: boolean}|null}  null: no canvas.
 */
export function lightAt(point) {
  if ( !canvas?.ready ) return null;
  const p = { x: point.x, y: point.y, elevation: point.elevation ?? 0 };
  const effects = canvas.effects;
  const globalSource = canvas.environment.globalLightSource;

  // Global light, twilight included (§16.52, `twilightDarkness` setting: beyond this darkness threshold, bright → dim).
  const global = globalSource ? globalLightLevel(
    { active: globalSource.active, bright: globalSource.data.bright, darkness: globalSource.data.darkness },
    darknessLevelAt(p), twilightThreshold()) : null;

  const lights = [];
  for ( const source of effects.lightSources ) {
    if ( (source === globalSource) || (source instanceof foundry.canvas.sources.GlobalLightSource) ) continue;
    if ( !source.active || source.isPreview || !source.testPoint(p) ) continue;
    lights.push({ priority: source.data.priority ?? 0, bright: inBright(source, p) });
  }

  const darkness = [];
  for ( const source of effects.darknessSources ) {
    if ( !source.active || source.isPreview || !source.testPoint(p) ) continue;
    darkness.push({ priority: source.data.priority ?? 0 });
  }

  return lightLevel({ global, lights, darkness });
}

/**
 * The darkness at a point, "Adjust Darkness Level" regions included (§221). Same walk as the core's `getDarknessLevel`
 * (client/canvas/groups/effects.mjs:383-398), but the value is read on the shader's `darknessLevel` getter (mode, modifier,
 * scene darkness: client/canvas/rendering/shaders/region/adjust-darkness-level.mjs) and not on its uniform, which is only
 * filled at render time (`_preRender`): a region that has not been drawn yet — window in the background, region off
 * screen — is worth 0 there, and the core reads it that way.
 */
function darknessLevelAt(p) {
  const meshes = canvas.effects.illumination?.darknessLevelMeshes?.children ?? [];
  for ( let i = meshes.length - 1; i >= 0; i-- ) {
    const mesh = meshes[i];
    if ( !mesh.region?.document?.testPoint(p) ) continue;
    const level = mesh.shader?.darknessLevel;
    return Number.isFinite(level) ? level : mesh.shader.uniforms.darknessLevel;
  }
  return canvas.environment.darknessLevel;
}

/**
 * The level that the global light gives to the darkness of the displayed scene (not at a point: without the "Adjust
 * Darkness" regions), twilight included — for a scene display (§40.2).
 * @returns {number|null}  `LIGHT.BRIGHT`, `LIGHT.DIM`, or null (no canvas, global light inactive or out of its range).
 */
export function globalLight() {
  const source = canvas?.ready ? canvas.environment.globalLightSource : null;
  if ( !source ) return null;
  return globalLightLevel({ active: source.active, bright: source.data.bright, darkness: source.data.darkness },
    canvas.environment.darknessLevel, twilightThreshold());
}

/** The world's twilight threshold (1: never), setting of runtime/vision/illumination.mjs. */
function twilightThreshold() {
  try {
    const value = Number(game.settings.get(MODULE_ID, "twilightDarkness"));
    return Number.isFinite(value) ? value : 1;
  } catch { return 1; }
}

/** Within the source's bright light radius (px), as a cylinder; a magical light has no vertical bound. */
function inBright(source, p) {
  const r = source.data.bright ?? 0;
  if ( !(r > 0) ) return false;
  if ( !((source.data.priority ?? 0) > 0) ) {
    const dz = Math.abs(p.elevation - (source.data.elevation ?? 0)) * canvas.dimensions.distancePixels;
    if ( dz > r ) return false;
  }
  return Math.hypot(p.x - source.data.x, p.y - source.data.y) <= r;
}

/** A token's center at its validated position, at the height of its feet (`tokenCenter`). */
export const tokenPoint = doc => tokenCenter(doc);

/**
 * §334: is this token in sunlight? The scene's global light (daylight) lights it brightly where it stands — "Adjust Darkness
 * Level" regions and twilight included; a torch or a light spell is not the sun (Sunlight Sensitivity, the vampire's
 * weaknesses).
 * Core#289: so does a light that is sunlight (`light.sunlight`, `carriedLight.sunlight`: Daylight's Bright Light, Sunbeam, the Sun
 * Blade, or an ambient light the GM flagged `flags.dnd5e-combat.sunlight`) whose area holds the token — walls stop it as they stop
 * the light (`testPoint`), darkness of a higher priority puts it out (`sunlit`).
 */
export function inSunlight(doc) {
  if ( !doc?.parent || !canvas?.ready ) return false;
  const tp = tokenPoint(doc);
  const p = { x: tp.x, y: tp.y, elevation: tp.elevation ?? 0 };
  const globalSource = canvas.environment.globalLightSource;
  const global = globalSource ? globalLightLevel({ active: globalSource.active, bright: globalSource.data.bright,
    darkness: globalSource.data.darkness }, darknessLevelAt(p), twilightThreshold()) : null;
  const lights = [];
  const darkness = [];
  // The light sources on the canvas are the displayed scene's.
  if ( doc.parent === canvas.scene ) {
    for ( const source of canvas.effects.lightSources ) {
      if ( (source === globalSource) || (source instanceof foundry.canvas.sources.GlobalLightSource) ) continue;
      if ( !source.active || source.isPreview ) continue;
      const kind = sunlightOf(source);
      if ( !kind || !source.testPoint(p) ) continue;
      lights.push({ priority: source.data.priority ?? 0, sunlight: (kind === "bright") ? inBright(source, p) : true });
    }
    if ( lights.length ) {
      for ( const source of canvas.effects.darknessSources ) {
        if ( !source.active || source.isPreview || !source.testPoint(p) ) continue;
        darkness.push({ priority: source.data.priority ?? 0 });
      }
    }
  }
  return sunlit({ global, lights, darkness });
}

/**
 * Core#289: is this light source sunlight? `"bright"` (only its Bright Light), `true` (all of it) or false. An ambient light: its
 * own flag (set when a spell's area lights up, or by the GM), else the light rule of the spell whose area it belongs to. A token's
 * light: a light effect it bears from a spell (`lightOf`) or a carried source (`carriedLightOf`) whose rule says so.
 */
function sunlightOf(source) {
  const doc = source.object?.document;
  if ( !doc ) return false;
  if ( doc.documentName === "AmbientLight" ) {
    const own = doc.getFlag(MODULE_ID, "sunlight");
    if ( own ) return own === "bright" ? "bright" : true;
    const region = doc.parent?.regions?.get(doc.getFlag(MODULE_ID, "region") ?? "");
    const uuid = region?.getFlag?.("dnd5e", "activity");
    const rule = uuid ? ruleOf(fromUuidSync(uuid, { strict: false })?.item, "light") : null;
    return ((rule?.on === "area") && rule.sunlight) ? rule.sunlight : false;
  }
  if ( doc.documentName !== "Token" ) return false;
  for ( const effect of doc.actor?.appliedEffects ?? [] ) {
    const spell = effect.getFlag?.(MODULE_ID, "lightOf");
    const carried = effect.getFlag?.(MODULE_ID, "carriedLightOf");
    const uuid = spell ?? carried;
    if ( !uuid ) continue;
    const rule = ruleOf(fromUuidSync(uuid, { strict: false }), spell ? "light" : "carriedLight");
    if ( rule?.sunlight ) return rule.sunlight;
  }
  return false;
}

/** The `light` or `carriedLight` rule of an item's content entry, or null. */
function ruleOf(item, key) {
  return item ? (contentOf(item)?.entry?.[key] ?? null) : null;
}

/** The light level where this token stands. */
export function lightOnToken(doc) {
  return doc?.parent ? lightAt(tokenPoint(doc)) : null;
}

/** A sense range from the sheet (`senses.ranges`, dnd5e data/shared/senses-field.mjs:15), grid unit, or 0. */
function senseRange(actor, key, grid) {
  const senses = actor?.system?.attributes?.senses;
  const value = Number(senses?.ranges?.[key]);
  if ( !(value > 0) ) return 0;
  return lengthIn(value, senses.units ?? "ft", grid.units);
}

/**
 * The observer's senses that reach the point: Darkvision, Truesight, Devil's Sight. 3D grid
 * distance, from the observer's center (like `canSeePoint`, adapter/vision/vision.mjs).
 */
export function sensesToward(observer, point) {
  const grid = observer.parent.grid;
  const from = tokenPoint(observer);
  const distance = grid.measurePath([from, { x: point.x, y: point.y, elevation: point.elevation ?? from.elevation }]).distance;
  const reaches = range => (range > 0) && (distance <= range);
  return {
    darkvision: reaches(senseRange(observer.actor, "darkvision", grid)),
    truesight: reaches(senseRange(observer.actor, "truesight", grid)),
    // §447: in the Darkness of their own spell (`seesThroughOwnDarkness`), they see normally, like Devil's Sight.
    devilsSight: reaches(devilsSightRange(observer)) || inOwnDarkness(observer, point)
  };
}

/**
 * What the observer perceives at this point: actual level, perceived level, and what it imposes (Disadvantage on Perception in
 * a lightly obscured area, Blinded to see in a heavily obscured area).
 * @param {TokenDocument} observer
 * @param {{x: number, y: number, elevation?: number}} point
 * @returns {{level: number, darkened: boolean, perceived: number, obscured: string, perceptionDisadvantage: boolean,
 *            blinded: boolean}|null}  null: no canvas.
 */
export function perceivedAt(observer, point) {
  const light = lightAt(point);
  if ( !light || !observer?.parent ) return null;
  const perceived = perceivedLight(light, sensesToward(observer, point));
  return { ...light, perceived, ...obscurement(perceived) };
}

/** What the observer perceives where the target stands. */
export function perceivedOnToken(observer, target) {
  return target?.parent ? perceivedAt(observer, tokenPoint(target)) : null;
}
