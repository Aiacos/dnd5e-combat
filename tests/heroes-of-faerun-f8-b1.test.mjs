import { describe, it, expect } from "vitest";
import { inspireStepErrors } from "../module/scripts/core/content/steps-f8.mjs";

/** F8 B1: the `inspire` step (Lords' Alliance Agent, Inspiring Strike) is checked against its moment and its fields. */
const declaration = (on, extra=[]) => ({ on, do: [{ type: "use", activity: "x", target: "self" }, ...extra] });
const step = { type: "inspire", within: 30, units: "ft", perceives: true };

describe("F8 B1: the inspire step", () => {
  it("accepts a range and a unit after a use, on attackHits", () => {
    expect(inspireStepErrors(step, declaration(["attackHits"]), "at")).toEqual([]);
  });
  it("refuses another moment, no use, or a missing range", () => {
    expect(inspireStepErrors(step, declaration(["isHit"]), "at").join()).toMatch(/attackHits/);
    expect(inspireStepErrors(step, { on: ["attackHits"], do: [step] }, "at").join()).toMatch(/use/);
    expect(inspireStepErrors({ type: "inspire", units: "ft" }, declaration(["attackHits"]), "at").join()).toMatch(/within/);
  });
  it("refuses an unknown field and perceives other than true", () => {
    expect(inspireStepErrors({ ...step, extra: 1 }, declaration(["attackHits"]), "at")).toHaveLength(1);
    expect(inspireStepErrors({ ...step, perceives: false }, declaration(["attackHits"]), "at")).toHaveLength(1);
  });
});

describe("F8 B1: Dragon's Terror's 24-hour immunity is one mark for both feats", async () => {
  const { CONTENT } = await import("../module/scripts/content/index.mjs");
  const marks = id => CONTENT[id].triggers.filter(t => t.on.includes("savedSave")).flatMap(t => t.do.filter(s => s.type === "mark").map(s => s.mark));
  it("both entries place the same mark and read it per creature that frightened", () => {
    expect(marks("cult-of-the-dragon-initiate")).toEqual(["immune:dragons-terror"]);
    expect(marks("dragonscarred")).toEqual(["immune:dragons-terror"]);
    expect(CONTENT["cult-of-the-dragon-initiate"].targets.unaffectedIf).toEqual(CONTENT["dragonscarred"].targets.unaffectedIf);
    expect(CONTENT["dragonscarred"].targets.unaffectedIf).toEqual({ "target.hasMarkFrom": "immune:dragons-terror" });
  });
  it("the effect that ends puts the immunity in its place, for 24 hours", () => {
    for ( const id of ["cult-of-the-dragon-initiate", "dragonscarred"] ) {
      const [ended, immune] = Object.entries(CONTENT[id].effectThen)[0];
      expect(ended).toHaveLength(16);
      expect(CONTENT[id].effectDurations[immune]).toEqual({ seconds: 86400 });
    }
  });
});

describe("F8 B1: Harper Teamwork keys", async () => {
  const { f8B1KeyErrors } = await import("../module/scripts/core/content/keys-f8-b1.mjs");
  const { CONTENT } = await import("../module/scripts/content/index.mjs");
  it("accepts the declared entry and keeps the F0 data fix", () => {
    expect(f8B1KeyErrors(CONTENT["harper-teamwork"], "x.")).toEqual([]);
    expect(CONTENT["harper-teamwork"].dataFixes.length).toBeGreaterThan(0);
    expect(CONTENT["harper-teamwork"].breaksOn).toEqual(["save"]);
  });
  it("refuses a malformed helpEffect or sharesCondition", () => {
    expect(f8B1KeyErrors({ helpEffect: { effect: "short" } }, "x.")).toHaveLength(1);
    expect(f8B1KeyErrors({ helpEffect: { effect: "BaE0kAZ4BsdIqdx6", extra: 1 } }, "x.")).toHaveLength(1);
    expect(f8B1KeyErrors({ sharesCondition: { conditions: [], within: 30, units: "ft" } }, "x.")).toHaveLength(1);
    expect(f8B1KeyErrors({ sharesCondition: { conditions: ["frightened"], within: 0, units: "ft" } }, "x.")).toHaveLength(1);
  });
});
