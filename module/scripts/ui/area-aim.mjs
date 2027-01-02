/**
 * Issue #380 step 6 (AOE-V14, AOE-V15, AOE-V11): the engine's aim of a Cone, Line or Cube of range Self follows the mouse alone. What is
 * aimed is read by `aimAt` (adapter/movement/space.mjs), the same as for an area cast at a point: the token under the mouse (the one
 * Foundry highlights, else the one drawn on top), else the ground under it. The area points at that token's centre, else at the mouse;
 * a Cone or a Line also tilts toward that token's middle, or toward the ground plus the caster's half-height (bare ground on the caster's
 * floor: level), a Cone held at 60° (step 5), a Line not held (step 8b). A token on another level is aimed flat: the area stays on the caster's level (AOE-V10). The wheel turns
 * nothing (the caller's `onRotate`).
 */

import { aimedShapeData, aimedRegionData } from "../adapter/areas/self-area.mjs";
import { aimAt, coneTiltToward } from "../adapter/movement/space.mjs";
import { committedPosition } from "../adapter/turn/turn.mjs";
import { coneDrawAngle, lineDrawOf, lineStartOf } from "../core/movement/space.mjs";
import { startAimLabel } from "./area-aim-indicator.mjs";
import { startAimFrames } from "./area-aim-frames.mjs";

/**
 * The aim of one placement: `initial()` the first shape, `move` the core's `onMove` handler (regions.mjs:1067), `placed(shape)` the
 * shape to cast with (a tilted Cone carries its `tilt` and its true opening; `aimedRegionData` widens its drawing), and `aimedAt`, the
 * id of the token under the mouse at the click, on the level the user looks at (AOE-V10: told when it is not the caster's).
 * @param {Activity} activity
 * @param {{shape: "cone"|"line"|"cube", token: TokenDocument}} area  `aimedAreaOf`.
 * @param {{say?: (held: boolean) => void}} [options]  Told when a Cone starts or stops being held at 60°.
 */
export function areaAim(activity, area, { say=null }={}) {
  const token = area.token;
  let last = null, tilt = 0, held = false, angle = null, length = null, reading = null, pointed = null;
  const aimedAt = position => {
    const pos = committedPosition(token);
    const aim = aimAt(token.parent, position, pos.level ?? canvas.level?.id ?? null);
    const other = (aim.onToken && (aim.token !== token)) ? aim.token : null;
    const sameLevel = !other || ((committedPosition(other).level ?? pos.level) === pos.level);
    return { toward: other?.object?.center ?? position, tilts: sameLevel, other, level: pos.level ?? null };   // lands on the caster's level
  };
  const shapeOf = placed => {
    if ( !tilt ) return placed;
    if ( placed?.type === "cone" ) return { ...placed, angle, tilt };
    // A Line's start, as drawn, is a little behind its true start: given back with its true length (`aimedRegionData` draws it again).
    if ( placed?.type === "line" ) return { ...placed, ...lineStartOf({ ...placed, tilt }), length, tilt };
    return placed;
  };
  return {
    initial: () => {
      startAimLabel(activity, { read: () => reading });
      // Plan 1: the frames read the area as it will be cast — its true shape, tilt and band (`aimedRegionData`).
      startAimFrames(activity, { dataOf: source => (source.shapes?.[0] ? aimedRegionData(activity, area, shapeOf(source.shapes[0])) : null) });
      return aimedShapeData(activity, area, { x: token.object.center.x + 1, y: token.object.center.y });
    },
    move: ({ position, shape }) => {
      pointed = { x: position.x, y: position.y };
      const { toward, tilts, other, level } = aimedAt(position);
      const data = aimedShapeData(activity, area, toward, last);
      const c = token.object.center;
      if ( Math.hypot(toward.x - c.x, toward.y - c.y) > 1 ) last = { x: toward.x - c.x, y: toward.y - c.y };
      const was = held;
      // Step 8b: a Line tilts as a Cone does, never held (`areaTiltOf`); a Cube stays level.
      const tilted = ["cone", "line"].includes(data.type);
      const aimed = tilted && tilts ? coneTiltToward(token, data, toward, null, data.type,
        (data.width ?? 0) / (token.parent.grid.size / token.parent.grid.distance) || null) : null;
      ({ tilt, held } = aimed ?? { tilt: 0, held: false });
      // Step 7: what the label under the mouse says — a Cone's or a Line's aimed height and tilt; a Cube only what is aimed (flat).
      reading = { token: other, height: aimed?.aimed ?? null, level, tilt: tilted ? tilt : null, held, shape: data.type };
      angle = data.angle ?? null;
      length = data.length ?? null;
      const drawn = (data.type === "cone") ? { angle: coneDrawAngle(angle, tilt) } : ((data.type === "line") ? lineDrawOf({ ...data, tilt }) : {});
      shape.updateSource({ x: data.x, y: data.y, rotation: data.rotation, ...drawn });
      if ( held !== was ) say?.(held);
      return false;
    },
    placed: shape => ({ ...shapeOf(shape),
      aimedAt: (pointed && aimAt(token.parent, pointed, canvas.level?.id ?? null).token?.id) || null })
  };
}
