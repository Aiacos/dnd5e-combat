/**
 * Areas spec (prive/specs/AREAS.md): proofs of the placement sentences that had none, each with its opposite case. What the engine
 * places itself (an area centred on or aimed from the caster, its region data, the hooks it sends) is built by
 * adapter/areas/self-area.mjs, loaded here with a synthetic scene, token and activity; what is never taken by an area is decided by
 * adapter/movement/bodies.mjs.
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let selfAreaOf, selfAreaRegionData, aimedAreaOf, aimedShapeData, rangedAreaOf, placeSelfArea, isObjectToken;
let canCreate = true;
const calls = [];

const scene = {
  id: "S", grid: { size: 100, distance: 5, units: "ft", sizeX: 100, sizeY: 100, type: 1 },
  levels: { get: () => null },
  async createEmbeddedDocuments(type, data) { calls.push(["create", type, data.length]); return data.map((d, i) => ({ ...d, id: `R${i}` })); }
};
const token = { id: "T1", uuid: "Scene.S.Token.T1", parent: scene, _source: { x: 200, y: 300, width: 1, height: 1, shape: 0, elevation: 0 } };

/** A synthetic activity: its range unit, its area (`type`, `size`, `width`), used by the token above. */
function activity({ range="self", rangeValue=null, type="sphere", size=30, width=null }={}) {
  const item = { name: "Spell", uuid: "Item.I", system: { identifier: "das-test-area" }, flags: {}, getFlag: () => undefined };
  return { uuid: "Item.I.Activity.A", id: "A", type: "save", item, actor: { name: "Caster" },
    range: { units: range, value: rangeValue }, target: { template: { type, size, width, units: "ft", count: "" } },
    getUsageToken: () => token, getRollData: () => ({ item: { level: 3 } }) };
}

beforeAll(async () => {
  globalThis.Hooks = { on() {}, once() {}, call: (...a) => { calls.push(["call", a[0]]); return true; }, callAll: (...a) => { calls.push(["callAll", a[0]]); } };
  globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.CONST = { REGION_VISIBILITY: { LAYER: 0, GAMEMASTER: 1, ALWAYS: 2 }, TOKEN_SHAPES: { ELLIPSE_1: 0, ELLIPSE_2: 1, RECTANGLE_1: 2 },
    GRID_TYPES: { GRIDLESS: 0, SQUARE: 1 } };
  globalThis.CONFIG = { queries: {}, specialStatusEffects: {}, MeasuredTemplate: { defaults: { angle: 53.13 } },
    DND5E: { movementUnits: { ft: { conversion: 1 } }, areaTargetTypes: { sphere: { template: "circle" }, cube: { template: "rect" },
      cone: { template: "cone" }, line: { template: "ray" } } } };
  globalThis.game = { user: { name: "GM", color: "#ff0000", can: () => canCreate, isGM: true }, users: {}, modules: { get: () => null },
    settings: { register() {}, get: () => undefined }, i18n: { localize: k => k, format: k => k, lang: "en" }, messages: { get: () => null } };
  globalThis.canvas = { scene, level: null };
  ({ selfAreaOf, selfAreaRegionData, aimedAreaOf, aimedShapeData, rangedAreaOf, placeSelfArea } = await import("../module/scripts/adapter/areas/self-area.mjs"));
  ({ isObjectToken } = await import("../module/scripts/adapter/movement/bodies.mjs"));
}, 60000);

beforeEach(() => { canCreate = true; canvas.scene = scene; calls.length = 0; });

describe("AOE-11 — a Sphere of range Self is centred on the caster and does not follow it", () => {
  it("the circle is centred on the caster's space and attached to no token", () => {
    const data = selfAreaRegionData(activity({ type: "sphere" }), token, "circle");
    expect(data.shapes[0]).toMatchObject({ type: "circle", x: 250, y: 350, radius: 600 });
    expect(data.attachment.token).toBeUndefined();
  });
  it("opposite: an Emanation of range Self is attached to the caster's token", () => {
    const data = selfAreaRegionData(activity({ type: "radius" }), token, "emanation");
    expect(data.shapes[0].type).toBe("emanation");
    expect(data.attachment.token).toBe("T1");
  });
});

describe("AOE-12 — placing with no click needs the right to create regions and the caster on the scene shown", () => {
  it("allowed and on the scene shown: the engine places it", () => {
    expect(selfAreaOf(activity({ type: "radius", size: 10 }))).toMatchObject({ shape: "emanation", token });
    expect(aimedAreaOf(activity({ type: "cone", size: 15 }))).toMatchObject({ shape: "cone", token });
  });
  it("a user without the right to create regions: dnd5e's own placement (null)", () => {
    canCreate = false;
    expect(selfAreaOf(activity({ type: "radius", size: 10 }))).toBeNull();
    expect(aimedAreaOf(activity({ type: "cone", size: 15 }))).toBeNull();
  });
  it("the caster on another scene than the one shown: dnd5e's own placement (null)", () => {
    canvas.scene = { id: "other" };
    expect(selfAreaOf(activity({ type: "radius", size: 10 }))).toBeNull();
    expect(aimedAreaOf(activity({ type: "cone", size: 15 }))).toBeNull();
  });
});

describe("AOE-16 — an aimed Cone takes the core's default angle, an aimed Line the activity's width or one square", () => {
  const aim = (type, extra={}) => { const a = activity({ type, ...extra }); return aimedShapeData(a, aimedAreaOf(a), { x: 800, y: 350 }); };
  it("a Cone: the core's default cone angle, its length as radius", () => {
    expect(aim("cone", { size: 15 })).toMatchObject({ type: "cone", angle: 53.13, radius: 300 });
  });
  it("a Line with a width: that width", () => {
    expect(aim("line", { size: 100, width: 10 })).toMatchObject({ type: "line", length: 2000, width: 200 });
  });
  it("opposite: a Line with no width is one square wide", () => {
    expect(aim("line", { size: 100 })).toMatchObject({ type: "line", width: 100 });
  });
});

describe("AOE-35 — areas with no range or path check", () => {
  it("a Sphere or Cube at range is checked (its placement is read)", () => {
    expect(rangedAreaOf(activity({ range: "ft", rangeValue: 150, type: "sphere", size: 20 }))).toMatchObject({ shape: "circle", range: 150 });
    expect(rangedAreaOf(activity({ range: "ft", rangeValue: 60, type: "cube", size: 10 }))).toMatchObject({ shape: "rectangle" });
  });
  it("a Cone or Line placed at range through dnd5e is not", () => {
    expect(rangedAreaOf(activity({ range: "ft", rangeValue: 60, type: "cone", size: 15 }))).toBeNull();
    expect(rangedAreaOf(activity({ range: "ft", rangeValue: 60, type: "line", size: 30 }))).toBeNull();
  });
  it("an area the engine places itself is marked so, and the range check skips it and the storm cloud", () => {
    expect(selfAreaRegionData(activity({ type: "sphere" }), token, "circle").flags["dnd5e-combat"].enginePlaced).toBe(true);
    const pointer = readFileSync(join(import.meta.dirname, "..", "module", "scripts", "ui", "pointer.mjs"), "utf8");
    const check = pointer.slice(pointer.indexOf("function onCreateTemplate("), pointer.indexOf("const area = rangedAreaOf(activity);"));
    expect(check).toContain("if ( stormOf(activity?.item) ) return;");
    expect(check).toMatch(/enginePlaced \|\| .*forcedPlacement\) \) return;/);
  });
});

describe("AOE-160 — an area the engine places is drawn in its user's colour and visible to everyone, as dnd5e's", () => {
  it("the placing user's colour, visibility Always", () => {
    const data = selfAreaRegionData(activity({ type: "radius" }), token, "emanation");
    expect(data.color).toBe("#ff0000");
    expect(data.visibility).toBe(CONST.REGION_VISIBILITY.ALWAYS);
    expect(data.visibility).not.toBe(CONST.REGION_VISIBILITY.GAMEMASTER);
  });
});

describe("AOE-163 — dnd5e's area hooks are sent for the areas the engine places", () => {
  it("createMeasuredTemplate before the creation, postCreateMeasuredTemplate after it", async () => {
    const a = activity({ type: "radius", size: 10 });
    const created = await placeSelfArea(a, selfAreaOf(a));
    expect(created).toHaveLength(1);
    expect(calls.map(c => c.slice(0, 2).join(" "))).toEqual(["call dnd5e.createMeasuredTemplate", "create Region",
      "callAll dnd5e.postCreateMeasuredTemplate"]);
  });
  it("opposite: a module that refuses createMeasuredTemplate stops the creation", async () => {
    const was = Hooks.call;
    Hooks.call = (...a) => { calls.push(["call", a[0]]); return false; };
    try {
      const a = activity({ type: "radius", size: 10 });
      expect(await placeSelfArea(a, selfAreaOf(a))).toBeNull();
      expect(calls.map(c => c[0])).toEqual(["call"]);
    } finally { Hooks.call = was; }
  });
});

describe("AOE-67 — chests, trap tokens and Trap NPCs are never taken by an area", () => {
  const npc = (custom, value="custom") => ({ type: "npc", system: { details: { type: { value, custom } } } });
  it("a group or encounter actor (a chest), a token the engine drives, an NPC of creature type Trap", () => {
    expect(isObjectToken({ actor: { type: "group" } })).toBe(true);
    expect(isObjectToken({ actor: { type: "encounter" } })).toBe(true);
    expect(isObjectToken({ flags: { "dnd5e-combat": { object: true } }, actor: { type: "npc" } })).toBe(true);
    expect(isObjectToken({ actor: npc("Trap") })).toBe(true);
    expect(isObjectToken({ actor: npc("Piège") })).toBe(true);
  });
  it("opposite: a character, an ordinary NPC, an NPC of another custom type", () => {
    expect(isObjectToken({ actor: { type: "character" } })).toBe(false);
    expect(isObjectToken({ actor: npc("", "undead") })).toBe(false);
    expect(isObjectToken({ actor: npc("Trapper") })).toBe(false);
  });
  it("the creatures an area covers leave those tokens out, unless marked attackable (AOE-221: tests/attackable-object.test.mjs)", () => {
    const saves = readFileSync(join(import.meta.dirname, "..", "module", "scripts", "adapter", "rolls", "saves.mjs"), "utf8");
    expect(saves).toMatch(/candidates: region\.parent\.tokens\.filter\(t => t\.actor && !cannotBeStruck\(t\)/);
  });
});

describe("AOE-18, AOE-20 — the mouse aiming (read in ui/pointer.mjs; played only with a real mouse)", () => {
  const pointer = readFileSync(join(import.meta.dirname, "..", "module", "scripts", "ui", "pointer.mjs"), "utf8");
  it("the aiming starts only when the user owns the caster's token", () => {
    expect(pointer).toMatch(/if \( aim && aim\.token\.object && aim\.token\.isOwner \) \{/);
    expect(pointer).toMatch(/if \( !aim\?\.token\.object \|\| !aim\.token\.isOwner \) return;/);
  });
  it("the shape under the mouse is the core's placement preview, not a document (create: false)", () => {
    const aim = pointer.slice(pointer.indexOf("async function aimArea("), pointer.indexOf("const gridUnits = px =>"));
    expect(aim).toContain("canvas.regions.placeRegion(");
    expect(aim).toMatch(/create: false, allowRotation: true/);
  });
});
