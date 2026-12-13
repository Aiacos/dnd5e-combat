import { describe, it, expect } from "vitest";
import { aimLabel, markShown } from "../module/scripts/core/areas/area-height.mjs";

// Issue #380, step 7 (draft rows AOE-V17, AOE-V18): the label under the mouse while an area is aimed — the token aimed at (named only
// when this user may see it, the height marks' rule), the aimed height counted from the floor of the level shown, the level when the
// scene has several, and a Cone's tilt. The heights and the token come from the aim itself (aimAt / aimedPlacementFor / areaAim).
const nameFor = (token, isGM) => (token && markShown({ labelShown: true, hidden: token.hidden, visible: token.visible }, isGM)) ? token.name : null;

describe("the aim label (AOE-V17)", () => {
  it("a token above: its name, its height from the shown floor, a Cone's tilt up", () => {
    const label = aimLabel({ name: "Gargoyle", height: 22.5, tilt: 53.13 }, 10);
    expect(label.name).toBe("Gargoyle");
    expect(label.lines).toEqual([{ key: "Hauteur", data: { height: 12.5 } }, { key: "InclineHaut", text: { angle: 53 } }]);
  });
  it("bare ground: no name, the height only, a level Cone says no tilt", () => {
    expect(aimLabel({ height: 2.5, tilt: 0 })).toEqual({ name: "", lines: [{ key: "Hauteur", data: { height: 2.5 } }] });
  });
  it("another level: the level's name is given when the scene has several", () => {
    const label = aimLabel({ name: "Guard", height: 15, level: "Balcony" }, 0);
    expect(label.lines).toContainEqual({ key: "Niveau", text: { level: "Balcony" } });
  });
  it("a hidden token for a player is bare ground: no name; the GM gets it", () => {
    const hidden = { name: "Assassin", hidden: true, visible: true };
    const unseen = { name: "Lurker", hidden: false, visible: false };
    expect(nameFor(hidden, false)).toBeNull();
    expect(nameFor(unseen, false)).toBeNull();
    expect(nameFor(hidden, true)).toBe("Assassin");
    expect(aimLabel({ name: nameFor(hidden, false), height: 0 }).name).toBe("");
  });
  it("a Cone held at 60°: says so, with its direction", () => {
    expect(aimLabel({ height: -10, tilt: -60, held: true }).lines.at(-1)).toEqual({ key: "TenuBas", text: { angle: 60 } });
  });
  it("a Line or a Cube (no tilt given): no tilt line", () => {
    expect(aimLabel({ name: "Ogre", height: null, tilt: null }).lines).toEqual([]);
  });
});
