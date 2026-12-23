/**
 * Does an object of the canvas hold a point of the scene? The one geometry test of « what is under the pointer » (coherence audit of
 * 2026-12-23, defect 7): the shape Foundry's own hover reads — `hitArea`, in the object's own coordinates —, never its rectangle,
 * which reaches into the next hex of a hex grid.
 * @param {PlaceableObject|PIXI.DisplayObject} object  a token, a door's icon
 * @param {{x: number, y: number}} point               a point of the scene
 * @param {{x: number, y: number}} [origin]            where the object stands, when it is not where it is drawn (a committed move)
 */
export const shapeHolds = (object, point, origin=object) => object?.hitArea?.contains(point.x - origin.x, point.y - origin.y) === true;
