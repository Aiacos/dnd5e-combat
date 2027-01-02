/**
 * AOE-V10 (AOE-185): a Cone aimed at a token of another level warns its user. The token is the one at the aimed point: during the
 * placement Foundry highlights nothing (`canvas.tokens.hover` is empty, ui/stale-hover.mjs).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const place = vi.hoisted(() => ({ tokens: [], available: true, asked: [] }));
vi.mock("../module/scripts/adapter/movement/space.mjs", () => ({
  isSpaceAvailable: () => place.available,
  aimAt: (_scene, point, level) => {
    place.asked.push(level);
    const token = place.tokens.find(t => (Math.abs(t.x - point.x) < 50) && (Math.abs(t.y - point.y) < 50)) ?? null;
    return { token, onToken: !!token };
  },
  coneTiltToward: () => ({ tilt: 0, held: false })
}));
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({ committedPosition: t => ({ level: t.level }) }));
vi.mock("../module/scripts/adapter/areas/self-area.mjs", () => ({
  aimedShapeData: () => ({ type: "cone", x: 0, y: 0, rotation: 0, angle: 53 }), aimedRegionData: () => ({})
}));
vi.mock("../module/scripts/ui/area-aim-indicator.mjs", () => ({ startAimLabel: () => {} }));
vi.mock("../module/scripts/ui/area-aim-frames.mjs", () => ({ startAimFrames: () => {} }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, loc: (key, data) => `${key} ${data.item} ${data.name}` }));

const { areaAim } = await import("../module/scripts/ui/area-aim.mjs");
const { warnOtherLevel } = await import("../module/scripts/runtime/areas/other-level.mjs");

const scene = { grid: { size: 100, distance: 5 } };
const token = (id, x, level) => ({ id, name: id, x, y: 0, level, parent: scene, object: { center: { x, y: 0 } } });
const caster = token("caster", 0, "upper"), below = token("below", 300, "lower"), beside = token("beside", 600, "upper");
const activity = { item: { name: "Burning Hands" } };

/** The pointer aims at `x`, then clicks: the shape cast. */
const aimed = x => {
  const aim = areaAim(activity, { shape: "cone", token: caster });
  if ( x !== null ) aim.move({ position: { x, y: 0 }, shape: { updateSource: () => {} } });
  return aim.placed({ type: "cone", x: 0, y: 0 });
};
const tell = x => warnOtherLevel(activity, caster, place.tokens.find(t => t.id === aimed(x).aimedAt) ?? null);

let warn;
beforeEach(() => {
  Object.assign(place, { tokens: [caster, below, beside], available: true, asked: [] });
  warn = vi.fn();
  globalThis.ui = { notifications: { warn } };
  globalThis.canvas = { level: { id: "upper" }, tokens: { hover: null } };
});

describe("a Cone aimed at another level (AOE-V10)", () => {
  it("warns with the token at the aimed point, Foundry highlighting nothing", () => {
    expect(tell(300)).toBe(true);
    expect(warn).toHaveBeenCalledWith("Zone.AutreNiveau Burning Hands below");
  });

  it("says nothing for bare ground, a token of the same level or the caster, whatever Foundry highlights", () => {
    canvas.tokens.hover = { document: below };
    for ( const x of [450, 600, 0] ) expect(tell(x)).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it("reads the level on the screen at the click", () => {
    canvas.level.id = "lower";
    aimed(300);
    expect(place.asked.at(-1)).toBe("lower");
  });

  it("names no token when the pointer never moved over the placement", () => {
    expect(aimed(null)).toMatchObject({ type: "cone", aimedAt: null });
  });

  it("says nothing without elevation and volumes", () => {
    place.available = false;
    expect(tell(300)).toBe(false);
  });
});
