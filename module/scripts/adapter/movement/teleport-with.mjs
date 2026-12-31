/** §884: the space of a token on the scene, for what a teleportation takes along or places near its arrival (core/movement/teleport-with.mjs). */

/** The box of a token's space at its recorded position, in pixels. */
export function tokenBox(token) {
  const { x, y, width, height } = token._source;
  const { sizeX, sizeY } = token.parent.grid;
  return { left: x, top: y, right: x + ((width || 1) * sizeX), bottom: y + ((height || 1) * sizeY) };
}
