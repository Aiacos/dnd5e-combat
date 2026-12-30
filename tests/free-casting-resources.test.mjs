/**
 * Combat UI#53: what `api.ui.cell` says of a spell's own free casting — dnd5e's "forward" activity, whose data still says "spends a slot"
 * while ForwardActivity#use casts without one. Only its uses count.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";

let ritual = "none";
vi.mock("../module/scripts/adapter/characters/grimoire.mjs", async importOriginal => ({ ...(await importOriginal()), ritualModeOf: () => ritual }));

let missingResources;
beforeAll(async () => {
  const same = fn => fn;
  globalThis.Hooks = { on() {}, once() {}, call() {}, callAll() {} };
  globalThis.foundry = { utils: { throttle: same, debounce: same, isNewerVersion: () => false } };
  globalThis.CONFIG = { queries: {}, DND5E: { statusEffects: {}, spellcasting: { spell: { prepares: true, slots: true } } } };
  globalThis.game = { modules: { get: () => null }, system: { version: "6.1.2" }, users: {}, settings: { register() {}, get: () => undefined }, user: {} };
  ({ missingResources } = await import("../module/scripts/adapter/turn/resources.mjs"));
}, 60000);

/** A granted level 1 spell with its two activities, as dnd5e's spell-config.mjs builds them; no slot unless said. */
function spell({ uses=1, slots=0, prepared=2, flags={} }={}) {
  const item = { type: "spell", system: { level: 1, method: "spell", prepared, uses: { max: 1, value: uses } }, getFlag: (scope, key) => flags[key] };
  const actor = { items: new Map(), system: { spells: { spell1: { value: slots, max: 2 } } } };
  const make = (type, targets) => ({ type, item, actor, requiresSpellSlot: true, consumption: { spellSlot: true, targets } });
  return { cast: make("heal", []), forward: make("forward", [{ type: "itemUses", target: "", value: "1" }]) };
}
const keys = (activity, ...rest) => missingResources(activity, ...rest).keys;

describe("missingResources: the free casting of a granted spell (Combat UI#53)", () => {
  it("no slot, a use left: nothing missing for the free casting, the slot for the ordinary one", () => {
    const { cast, forward } = spell();
    expect(keys(forward)).toEqual([]);
    expect(keys(cast)).toEqual(["noSlot"]);
  });

  it("the free casting spent: its uses are missing, never the slot", () => {
    expect(missingResources(spell({ uses: 0 }).forward)).toEqual({ keys: ["noUses"], skip: { spellSlot: false, resources: [0] } });
    expect(keys(spell({ uses: 0, slots: 2 }).forward)).toEqual(["noUses"]);
  });

  it("a slot left: the ordinary casting lacks nothing", () => {
    expect(keys(spell({ slots: 1, uses: 0 }).cast)).toEqual([]);
  });

  it("an unprepared spell stays unprepared, free casting or not", () => {
    expect(keys(spell({ prepared: 0 }).forward)).toEqual(["unprepared"]);
  });

  it("the use itself (the spell's own activity, `cause`): nothing missing, as before", () => {
    expect(keys(spell().cast, { cause: { activity: "x" }, consume: { resources: false, spellSlot: false } })).toEqual([]);
  });

  it("a ritual, a copy cast by an item: no slot, as before", () => {
    ritual = "ritual";
    expect(keys(spell().cast)).toEqual([]);
    ritual = "none";
    expect(keys(spell({ flags: { cachedFor: "x" } }).cast)).toEqual([]);
  });
});
