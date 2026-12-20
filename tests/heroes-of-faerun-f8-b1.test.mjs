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
