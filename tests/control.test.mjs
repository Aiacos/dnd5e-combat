import { describe, it, expect } from "vitest";
import { confusionBehavior, wanderCells, DIRECTIONS } from "../module/scripts/core/spells/control.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

describe("§285: Confusion table", () => {
  it("1 wanders, 2–6 nothing, 7–8 strikes, 9–10 free", () => {
    expect([1, 2, 6, 7, 8, 9, 10].map(n => confusionBehavior(n).kind)).toEqual(["wander", "idle", "idle", "lash", "lash", "free", "free"]);
    expect(confusionBehavior(1)).toMatchObject({ move: true, action: false });
    expect(confusionBehavior(4)).toMatchObject({ move: false, action: false });
    expect(confusionBehavior(7)).toMatchObject({ move: false, action: true });
  });

  it("wandering goes from farthest to nearest in the d8 direction, within the scene", () => {
    const bounds = { i0: 0, j0: 0, i1: 20, j1: 20 };
    expect(DIRECTIONS).toHaveLength(8);
    expect(wanderCells({ i: 10, j: 10 }, 3, 3, { w: 1, h: 1 }, bounds)).toEqual([{ i: 10, j: 13 }, { i: 10, j: 12 }, { i: 10, j: 11 }]);
    expect(wanderCells({ i: 1, j: 5 }, 1, 3, { w: 1, h: 1 }, bounds)).toEqual([{ i: 0, j: 5 }]);
  });
});

describe("§285: content of the control spells", () => {
  it("Fear, Eyebite, Confusion, Crown of Madness, Tasha's Hideous Laughter", () => {
    expect(CONTENT.fear.panic).toEqual({ drop: true });
    expect(CONTENT.eyebite.panic).toMatchObject({ effect: "Kj1GwWXD5k0Zen75", endsAt: { distance: 60, units: "ft" } });
    expect(CONTENT.confusion).toMatchObject({ confusion: "VxmsgUz9OIUet6WC", noBonus: "VxmsgUz9OIUet6WC", noReactions: true });
    expect(CONTENT["crown-of-madness"]).toMatchObject({ forcedAttack: "0zixJ8ZoYFgSJtMV", upkeep: true });
    for ( const id of ["tashas-hideous-laughter", "hideous-laughter"] ) {
      expect(CONTENT[id].keepsProne, id).toBe(true);
      expect(CONTENT[id].triggers.find(d => [d.on].flat().includes("isDamaged")).do[0]).toEqual({ type: "resave", advantage: true });
    }
  });

  it("the schema refuses wrong shapes", () => {
    expect(validateEntry({ panic: { drop: "yes" } }, { at: "x." }).length).toBeGreaterThan(0);
    expect(validateEntry({ panic: { endsAt: { distance: 60 } } }, { at: "x." }).length).toBeGreaterThan(0);
    expect(validateEntry({ confusion: "short" }, { at: "x." }).length).toBeGreaterThan(0);
    expect(validateEntry({ upkeep: 1 }, { at: "x." }).length).toBeGreaterThan(0);
    expect(validateEntry({ panic: { effect: "Kj1GwWXD5k0Zen75", endsAt: { distance: 60, units: "ft" } } }, { at: "x." })).toEqual([]);
  });
});
