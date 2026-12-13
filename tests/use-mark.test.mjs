import { describe, expect, it } from "vitest";
import { USE_MARK_FLAG, marksUse, useMarkData, useMarkErrors, markSpent } from "../module/scripts/core/effects/use-mark.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";

const RULE = { activities: ["AAAAAAAAAAAAAAAA", "BBBBBBBBBBBBBBBB"], duration: { value: 1, units: "minutes" } };

describe("useMark (#409)", () => {
  it("accepts activity ids and a duration", () => {
    expect(useMarkErrors(RULE)).toEqual([]);
    expect(validateEntry({ useMark: RULE }, "x")).toEqual([]);
  });

  it("refuses a bad declaration", () => {
    expect(useMarkErrors(null)).toHaveLength(1);
    expect(useMarkErrors({ activities: [], duration: RULE.duration })).toHaveLength(1);
    expect(useMarkErrors({ activities: ["short"], duration: RULE.duration })).toHaveLength(1);
    expect(useMarkErrors({ activities: RULE.activities, duration: { value: 0, units: "minutes" } })).toHaveLength(1);
    expect(useMarkErrors({ activities: RULE.activities, duration: { value: 1, units: "years" } })).toHaveLength(1);
    expect(useMarkErrors({ ...RULE, extra: true })).toEqual([".extra: unknown key"]);
    expect(validateEntry({ useMark: { activities: [] } }, "x").length).toBeGreaterThan(0);
  });

  it("marks only the listed activities", () => {
    expect(marksUse(RULE, "AAAAAAAAAAAAAAAA")).toBe(true);
    expect(marksUse(RULE, "CCCCCCCCCCCCCCCC")).toBe(false);
    expect(marksUse(null, "AAAAAAAAAAAAAAAA")).toBe(false);
  });

  it("builds the mark: the activity's id, the item's name and origin, the duration, the flag", () => {
    const item = { name: "Celestial Revelation", img: "icon.webp", uuid: "Actor.a.Item.b" };
    const data = useMarkData({ rule: RULE, item, activityId: "BBBBBBBBBBBBBBBB", moduleId: "dnd5e-combat" });
    expect(data._id).toBe("BBBBBBBBBBBBBBBB");
    expect(data).toMatchObject({ name: item.name, img: item.img, origin: item.uuid, duration: { value: 1, units: "minutes" } });
    expect(data.flags["dnd5e-combat"][USE_MARK_FLAG]).toEqual({ item: item.uuid, activity: "BBBBBBBBBBBBBBBB" });
  });

  it("markSpent: spent at 0 or less, never while time is left or without a duration", () => {
    expect(markSpent(0)).toBe(true);
    expect(markSpent(-1)).toBe(true);
    expect(markSpent(1)).toBe(false);
    expect(markSpent(Infinity)).toBe(false);
    expect(markSpent(undefined)).toBe(false);
  });
});
