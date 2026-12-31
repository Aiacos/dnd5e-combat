import { describe, expect, it } from "vitest";
import { hasFreeCasts, keepFreeCasts } from "../module/scripts/core/diagnostic/free-casts.mjs";

const use = [{ type: "itemUses", value: "1" }];
const official = (activities={ cast: { _id: "cast", type: "utility", consumption: { spellSlot: true, targets: [] } } }, uses={}) =>
  ({ type: "spell", system: { uses: { max: "", recovery: [], ...uses }, activities } });
const forward = (_id, id) => ({ _id, type: "forward", activity: { id }, consumption: { targets: use } });
const sheet = activities => ({ type: "spell", system: { uses: { max: "1", spent: 1, recovery: [{ period: "lr" }] }, activities } });
const kept = (old, ref=official(), data=structuredClone(ref)) => keepFreeCasts(data, old, ref).system;

describe("the free castings of a replaced spell", () => {
  it("the uses, their recovery and the activity that spends them, same id", () => {
    const now = kept(sheet({ ...official().system.activities, free: forward("free", "cast") }));
    expect(now.uses).toEqual({ max: "1", spent: 1, recovery: [{ period: "lr" }] });
    expect(now.activities.free.activity.id).toBe("cast");
  });
  it("the grant's new activity gives way to the sheet's", () => {
    const data = official();
    data.system.activities.fresh = forward("fresh", "cast");
    expect(Object.keys(kept(sheet({ free: forward("free", "cast") }), official(), data).activities)).toEqual(["cast", "free"]);
  });
  it("another edition's activity ids: the only one that casts the spell", () => {
    expect(kept(sheet({ free: forward("free", "gone") })).activities.free.activity.id).toBe("cast");
  });
  it("a use spent by the casting itself", () => {
    const now = kept(sheet({ other: { _id: "other", type: "utility", consumption: { spellSlot: true, targets: use } } }));
    expect(now.activities.cast).toMatchObject({ _id: "cast", consumption: { targets: use } });
  });
  it("two castings and no way to tell: not guessed, and the guard sees the loss", () => {
    const a = official().system.activities.cast;
    const ref = official({ a: { ...a, _id: "a" }, b: { ...a, _id: "b" } });
    const data = keepFreeCasts(structuredClone(ref), sheet({ free: forward("free", "gone") }), ref);
    expect(hasFreeCasts(data)).toBe(false);
  });
  it("nothing on an ordinary spell, nor on one that counts uses itself", () => {
    expect(kept(official())).toEqual(official().system);
    const arrows = official({ cast: { _id: "cast", consumption: { targets: use } } }, { max: "4" });
    expect(kept(sheet({ cast: { _id: "cast", consumption: { targets: use } } }), arrows).uses.max).toBe("4");
  });
});
