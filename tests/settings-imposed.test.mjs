import { describe, it, expect } from "vitest";
import { IMPOSABLE_KEYS, cleanImposed, effectiveImposed, resolveDefault, planSync, nextAside, describeChange, editDraft, checkImposable, splitId, mergeWorldMap, retireImposed }
  from "../module/scripts/core/support/settings-imposed.mjs";
import { SETTINGS_TABS } from "../module/scripts/core/support/settings-layout.mjs";

const ID = key => `dnd5e-combat.${key}`;
const ALLOWED = IMPOSABLE_KEYS.map(ID);

describe("settings imposed on players: the closed list (SET-35)", () => {
  it("is the Core's four, all shown in the window", () => {
    expect(IMPOSABLE_KEYS).toEqual(["clickToMove", "clickToAttack", "targetingMode", "ammoPrompt"]);
    const shown = new Set(SETTINGS_TABS.flatMap(t => t.keys ?? []));
    for ( const key of IMPOSABLE_KEYS ) expect(shown.has(key)).toBe(true);
  });
  it("keeps only listed ids with a plain value", () => {
    const raw = { [ID("clickToMove")]: "always", [ID("heroicInspiration")]: "never", [ID("targetingMode")]: { x: 1 }, "other.key": true, [ID("ammoPrompt")]: false };
    expect(cleanImposed(raw, ALLOWED)).toEqual({ [ID("clickToMove")]: "always", [ID("ammoPrompt")]: false });
  });
  it("refuses anything that is not an object", () => {
    expect(cleanImposed(null, ALLOWED)).toEqual({});
    expect(cleanImposed([ID("clickToMove")], ALLOWED)).toEqual({});
    expect(cleanImposed("always", ALLOWED)).toEqual({});
  });
});

describe("who is affected (SET-37)", () => {
  it("a GM's client applies nothing, a player's the whole map", () => {
    const map = { [ID("clickToMove")]: "always" };
    expect(effectiveImposed(map, { isGM: true })).toEqual({});
    expect(effectiveImposed(map, { isGM: false })).toEqual(map);
  });
});

describe("default order (SET-40)", () => {
  it("imposed value, then level value", () => {
    const imposed = { [ID("targetingMode")]: false };
    expect(resolveDefault(ID("targetingMode"), { imposed, levelValue: true })).toBe(false);
    expect(resolveDefault(ID("ammoPrompt"), { imposed, levelValue: true })).toBe(true);
  });
  it("an imposed falsy value still wins", () => {
    expect(resolveDefault(ID("ammoPrompt"), { imposed: { [ID("ammoPrompt")]: false }, levelValue: true })).toBe(false);
  });
});

describe("the set-aside / restore plan (SET-37, SET-39)", () => {
  const move = ID("clickToMove");
  it("imposed with a stored value: copy aside, then clear", () => {
    const plan = planSync({ imposed: { [move]: "always" }, aside: {}, stored: { [move]: "off" } });
    expect(plan.toAside).toEqual([{ id: move, value: "off" }]);
    expect(plan.toRestore).toEqual([]);
    expect(nextAside({}, plan)).toEqual({ [move]: "off" });
  });
  it("imposed with nothing stored: nothing to do", () => {
    expect(planSync({ imposed: { [move]: "always" }, aside: {}, stored: {} })).toEqual({ toAside: [], toRestore: [] });
  });
  it("a value written anyway replaces the one kept aside", () => {
    const plan = planSync({ imposed: { [move]: "always" }, aside: { [move]: "off" }, stored: { [move]: "combat" } });
    expect(nextAside({ [move]: "off" }, plan)).toEqual({ [move]: "combat" });
  });
  it("lifted: the kept value comes back and leaves the memory", () => {
    const plan = planSync({ imposed: {}, aside: { [move]: "off" }, stored: {} });
    expect(plan.toRestore).toEqual([{ id: move, value: "off", write: true }]);
    expect(nextAside({ [move]: "off" }, plan)).toEqual({});
  });
  it("lifted after an interrupted run (both present): the stored value stays, the memory is cleaned", () => {
    const plan = planSync({ imposed: {}, aside: { [move]: "off" }, stored: { [move]: "off" } });
    expect(plan.toRestore).toEqual([{ id: move, value: "off", write: false }]);
  });
  it("lifted with nothing aside: nothing to do (the default comes back by itself)", () => {
    expect(planSync({ imposed: {}, aside: {}, stored: {} })).toEqual({ toAside: [], toRestore: [] });
  });
});

describe("notices and the GM's draft (SET-36, SET-38)", () => {
  it("names what was set, changed or lifted; nothing on the first run", () => {
    expect(describeChange(null, { a: 1 })).toEqual({ set: [], lifted: [] });
    expect(describeChange({ a: 1, b: 2, c: 3 }, { a: 1, b: 5, d: 4 })).toEqual({ set: ["b", "d"], lifted: ["c"] });
  });
  it("a row switched on gets its value, switched off loses its entry", () => {
    let draft = editDraft({}, "a", { on: true, value: "always" });
    expect(draft).toEqual({ a: "always" });
    draft = editDraft(draft, "a", { value: "combat" });
    expect(draft).toEqual({ a: "combat" });
    expect(editDraft(draft, "a", { on: false })).toEqual({});
  });
});

describe("the list a module declares (SET-35, step 2)", () => {
  const registered = { clickToLoot: { scope: "client" }, reach: { scope: "client" }, world: { scope: "world" }, hiddenOne: { scope: "client" }, gmThing: { scope: "client" } };
  const describe_ = key => registered[key] ?? null;
  const where = { shown: ["clickToLoot", "reach", "world", "gmThing"], gmOnly: ["gmThing"] };

  it("accepts the module's own client settings shown in its window", () => {
    expect(checkImposable(["clickToLoot", "reach"], describe_, where)).toEqual({ ok: ["clickToLoot", "reach"], refused: [] });
  });
  it("refuses every other key with its reason, and keeps the valid ones", () => {
    const { ok, refused } = checkImposable(["clickToLoot", "world", "hiddenOne", "gmThing", "nothing", "other.key", "", 3], describe_, where);
    expect(ok).toEqual(["clickToLoot"]);
    expect(refused).toEqual([{ key: "world", reason: "scope" }, { key: "hiddenOne", reason: "hidden" }, { key: "gmThing", reason: "gm" },
      { key: "nothing", reason: "unknown" }, { key: "other.key", reason: "key" }, { key: "", reason: "key" }, { key: 3, reason: "key" }]);
  });
  it("a module that declares nothing changes nothing; a declaration that is not a list is refused whole", () => {
    expect(checkImposable(undefined, describe_, where)).toEqual({ ok: [], refused: [] });
    expect(checkImposable("clickToLoot", describe_, where).refused).toEqual([{ key: "clickToLoot", reason: "list" }]);
  });
  it("counts a key once", () => {
    expect(checkImposable(["clickToLoot", "clickToLoot"], describe_, where).ok).toEqual(["clickToLoot"]);
  });
  it("splits an id at its first dot", () => {
    expect(splitId("darsh-loot.clickToLoot")).toEqual(["darsh-loot", "clickToLoot"]);
  });
  it("saving the tab keeps the imposition of a module that is off for this session", () => {
    const raw = { "dnd5e-combat.clickToMove": "always", "darsh-loot.clickToLoot": "walk", "x.y": { bad: 1 } };
    const allowed = ["dnd5e-combat.clickToMove", "dnd5e-combat.targetingMode"];
    expect(mergeWorldMap(raw, { "dnd5e-combat.targetingMode": false }, allowed)).toEqual({ "darsh-loot.clickToLoot": "walk", "dnd5e-combat.targetingMode": false });
    expect(mergeWorldMap(raw, {}, [...allowed, "darsh-loot.clickToLoot"])).toEqual({});
  });
});

describe("retired settings the world still imposes (#455)", () => {
  const ns = "dnd5e-combat";
  it("nothing to do without one", () => {
    expect(retireImposed({ [`${ns}.clickToMove`]: "always" }, ns)).toBeNull();
    expect(retireImposed(undefined, ns)).toBeNull();
  });
  it("« Rolls without dialog » becomes the Players switch of the attack row, the other impositions stay", () => {
    for ( const value of [true, false] ) {
      expect(retireImposed({ [`${ns}.quickRolls`]: value, [`${ns}.fastAttack`]: !value, "darsh-loot.clickToLoot": "walk" }, ns))
        .toEqual({ map: { "darsh-loot.clickToLoot": "walk" }, attackPlayers: value });
    }
  });
  it("the mouse setting alone leaves the switch as it is: it decided nothing by itself", () => {
    expect(retireImposed({ [`${ns}.fastAttack`]: false }, ns)).toEqual({ map: {}, attackPlayers: null });
  });
});
