import { describe, expect, it } from "vitest";
import { STATUS_REFERENCE, configOf, diffStatuses, isStatusId, mergeStatuses, normalizeStatus, placementOf, staticIdOf, unknownStatusEffects,
  validateStatus } from "../module/scripts/core/effects/statuses.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";

const DND5E = new Set(["restrained", "prone", "poisoned", "coverHalf"]);
const context = { reserved: id => DND5E.has(id), known: id => DND5E.has(id), effectKeys: ["noMovement", "halfMovement", "attackDisadvantage"] };
const glued = () => ({ id: "glued", name: "Glued", img: "icons/svg/net.svg", statuses: ["restrained"], effects: ["noMovement"] });

describe("declared statuses (§625): the definition", () => {
  it("accepts a plain definition and gives it its defaults", () => {
    expect(validateStatus(glued(), context)).toEqual([]);
    expect(normalizeStatus(glued())).toEqual({ id: "glued", name: "Glued", img: "icons/svg/net.svg", description: "", kind: "condition", hud: true,
      statuses: ["restrained"], riders: [], changes: [], effects: ["noMovement"], immunity: true });
    expect(normalizeStatus({ id: "marked", name: " Marked ", kind: "marker" })).toMatchObject({ name: "Marked", img: "icons/svg/aura.svg", immunity: false });
  });

  it("refuses an id of the wrong shape: a dash would be read by dnd5e as a level", () => {
    for ( const id of ["", "a", "Glued", "wolf-mark", "9lives", "with space", null] ) expect(isStatusId(id)).toBe(false);
    for ( const id of ["glued", "wolfMark", "drunk2"] ) expect(isStatusId(id)).toBe(true);
    expect(validateStatus({ ...glued(), id: "wolf-mark" }, context)[0]).toMatch(/^id:/);
  });

  it("refuses an id of dnd5e or of the engine, and one whose effect id is already taken", () => {
    expect(validateStatus({ ...glued(), id: "prone" }, context).join()).toMatch(/already a status/);
    expect(staticIdOf("glued")).toBe("dnd5eglued000000");
    expect(staticIdOf("markedByTheWolf")).toBe("dnd5emarkedByThe");
    expect(staticIdOf("markedByTheWolf")).toBe(staticIdOf("markedByTheBear"));
    expect(validateStatus({ ...glued(), id: "markedByTheBear" }, { ...context, collides: id => id === "markedByTheBear" }).join()).toMatch(/first 11 characters/);
  });

  it("refuses what it does not know: implied status, conditionEffects key, key of the definition, the cover group", () => {
    expect(validateStatus({ ...glued(), statuses: ["nowhere"] }, context).join()).toMatch(/unknown status "nowhere"/);
    expect(validateStatus({ ...glued(), riders: ["glued"] }, context).join()).toMatch(/cannot cite itself/);
    expect(validateStatus({ ...glued(), effects: ["flying"] }, context).join()).toMatch(/unknown key "flying"/);
    expect(validateStatus({ ...glued(), rules: {} }, context).join()).toMatch(/rules: unknown key/);
    expect(validateStatus({ ...glued(), exclusiveGroup: "cover" }, context).join()).toMatch(/reserved/);
    expect(validateStatus({ ...glued(), exclusiveGroup: "stance" }, context)).toEqual([]);
    expect(validateStatus({ ...glued(), name: " " }, context).join()).toMatch(/name/);
    expect(validateStatus({ ...glued(), kind: "state" }, context).join()).toMatch(/kind/);
    expect(validateStatus("glued", context)).toHaveLength(1);
  });

  it("checks numeric changes", () => {
    const ok = [{ key: "system.attributes.ac.bonus", value: "-2", type: "add" }, { key: "system.attributes.movement.walk", value: 0.5, mode: 1 }];
    expect(validateStatus({ ...glued(), changes: ok }, context)).toEqual([]);
    expect(validateStatus({ ...glued(), changes: [{ key: "", value: "1" }] }, context).join()).toMatch(/changes\[0\]\.key/);
    expect(validateStatus({ ...glued(), changes: [{ key: "a", value: "1", type: "boost" }] }, context).join()).toMatch(/changes\[0\]\.type/);
    expect(validateStatus({ ...glued(), changes: [{ key: "a", value: null }] }, context).join()).toMatch(/value/);
  });
});

describe("declared statuses (§625): what goes into dnd5e", () => {
  it("a condition goes to conditionTypes, a marker to statusEffects, an immunizable marker to conditionTypes as pseudo", () => {
    const condition = normalizeStatus(glued());
    const marker = normalizeStatus({ id: "marked", name: "Marked", kind: "marker" });
    const bleeding = normalizeStatus({ id: "oozing", name: "Oozing", kind: "marker", immunity: true });
    expect(placementOf(condition)).toBe("conditionTypes");
    expect(placementOf(marker)).toBe("statusEffects");
    expect(placementOf(bleeding)).toBe("conditionTypes");
    expect(configOf(condition)).toEqual({ name: "Glued", img: "icons/svg/net.svg", statuses: ["restrained"] });
    expect(configOf(marker)).toEqual({ name: "Marked", img: "icons/svg/aura.svg" });
    expect(configOf(bleeding).pseudo).toBe(true);
    expect(configOf(normalizeStatus({ ...glued(), hud: false, order: 5, description: "<p>Stuck.</p>", riders: ["prone"],
      changes: [{ key: "system.attributes.ac.bonus", value: "-2", type: "add" }], exclusiveGroup: "stance" })))
      .toEqual({ name: "Glued", img: "icons/svg/net.svg", description: "<p>Stuck.</p>", hud: false, order: 5, statuses: ["restrained"], riders: ["prone"],
        changes: [{ key: "system.attributes.ac.bonus", value: "-2", type: "add" }], exclusiveGroup: "stance" });
  });

  it("merges the sources in registration order: the last one wins an id, and says whom it replaced", () => {
    const a = normalizeStatus(glued());
    const b = normalizeStatus({ ...glued(), name: "Stuck" });
    const c = normalizeStatus({ id: "marked", name: "Marked", kind: "marker" });
    const merged = mergeStatuses([["pack:one", [a, c]], ["world", [b]]]);
    expect(merged.statuses.get("glued").name).toBe("Stuck");
    expect(merged.owners.get("glued")).toBe("world");
    expect(merged.owners.get("marked")).toBe("pack:one");
    expect(merged.shadowed).toEqual([{ id: "glued", source: "pack:one", by: "world" }]);
  });

  it("writes only what changed", () => {
    const a = normalizeStatus(glued());
    const c = normalizeStatus({ id: "marked", name: "Marked", kind: "marker" });
    const before = new Map([["glued", a], ["marked", c]]);
    expect(diffStatuses(before, new Map(before))).toEqual({ remove: [], write: [] });
    const after = new Map([["glued", normalizeStatus({ ...glued(), name: "Stuck" })], ["drunk", normalizeStatus({ id: "drunk", name: "Drunk" })]]);
    expect(diffStatuses(before, after)).toEqual({ remove: ["glued", "marked"], write: ["glued", "drunk"] });
  });
});

describe("declared statuses (§625): around them", () => {
  it("lists the effects whose status nobody declares any more", () => {
    const effects = [
      { id: "eff0000000000001", name: "Glued", statuses: new Set(["glued", "restrained"]) },
      { id: "eff0000000000002", name: "Prone", statuses: ["prone"] },
      { _id: "eff0000000000003", name: "Bless" }
    ];
    expect(unknownStatusEffects(effects, id => DND5E.has(id))).toEqual([{ id: "eff0000000000001", name: "Glued", statuses: ["glued"], keep: ["restrained"] }]);
    expect(unknownStatusEffects([{ id: "x", name: "Glued", statuses: ["glued"] }], () => false)[0].keep).toBeNull();
    const mixed = [{ _id: "a", name: "A", statuses: ["glued", "blinded"] }, { _id: "b", name: "B", statuses: ["glued"], system: { changes: [{ key: "system.attributes.hp.bonuses.overall", value: "2" }] } }];
    expect(unknownStatusEffects(mixed, id => id === "blinded").map(e => e.keep)).toEqual([["blinded"], []]);
    expect(unknownStatusEffects(null, () => true)).toEqual([]);
  });

  it("a rule may cite a declared status after status: (camelCase, digits)", () => {
    for ( const ref of ["status:stunned", "status:wolfMark", "status:drunk2", "status:reactionUsed"] ) expect(STATUS_REFERENCE.test(ref)).toBe(true);
    for ( const ref of ["status:", "status:wolf-mark", "status:Wolf", "mark:wolf"] ) expect(STATUS_REFERENCE.test(ref)).toBe(false);
    expect(validateEntry({ effectEnds: { "status:wolfMark": "casterTurnEnd" } })).toEqual([]);
    expect(validateEntry({ actionEnds: { "status:wolfMark": { by: "bearer", roll: "check" } } })).toEqual([]);
    expect(validateEntry({ effectEnds: { "status:wolf-mark": "casterTurnEnd" } })).not.toEqual([]);
  });
});
