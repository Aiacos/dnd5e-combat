/** §884: the space of a token on the scene, for what a teleportation takes along or places near its arrival (core/movement/teleport-with.mjs). */

import { depthOf, verticalExtent } from "../../core/movement/space.mjs";

/** The box of a token's space at its recorded position: in pixels; from `feet` to `head` in the scene's unit; its scene level. */
export function tokenBox(token) {
  const { x, y, width, height, depth, elevation, level } = token._source;
  const { sizeX, sizeY, distance } = token.parent.grid;
  const { bottom, top } = verticalExtent({ elevation: elevation ?? 0, depth: depthOf({ width, height, depth }) }, distance);
  return { left: x, top: y, right: x + ((width || 1) * sizeX), bottom: y + ((height || 1) * sizeY), feet: bottom, head: top, level: level ?? null };
}
