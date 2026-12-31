import { describe, it, expect } from "vitest";
import { flightKeyErrors } from "../module/scripts/core/content/keys-flight.mjs";
import { validateLight } from "../module/scripts/core/content/annex.mjs";
import { validateEntry } from "../module/scripts/core/content/entry.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

const FLY = "EHFLuTHqI6cXn1zb";
const CLOUD = "QeYsfnjEj2T9A3C8";
const lightErrors = light => { const errors = []; validateLight(light, "light", errors); return errors; };

describe("takesFlight: the effects of a spell that make their bearer fly", () => {
  it("accepts a list of effects, with or without `only` or `rises`", () => {
    expect(flightKeyErrors({}, "")).toEqual([]);
    expect(validateEntry({ takesFlight: { effects: [FLY] } })).toEqual([]);
    expect(validateEntry({ takesFlight: { effects: [FLY], only: true } })).toEqual([]);
    expect(validateEntry({ takesFlight: { effects: [FLY], rises: true } })).toEqual([]);
  });

  it("refuses an empty list, a wrong id, a false flag, an unknown key", () => {
    for ( const takesFlight of [true, {}, { effects: [] }, { effects: ["fly"] }, { effects: [FLY], only: false }, { effects: [FLY], rises: false }, { effects: [FLY], height: 5 }] ) {
      expect(validateEntry({ takesFlight }).length, JSON.stringify(takesFlight)).toBeGreaterThan(0);
    }
  });

  it("is carried by Fly (which lifts nobody) and Gaseous Form, in both editions", () => {
    expect(CONTENT.fly.takesFlight).toEqual({ effects: [FLY, "QscuTnvFFOf6QfJp"] });
    expect(CONTENT["gaseous-form"].takesFlight).toEqual({ effects: [CLOUD, "gICakgyAi1hrs8ug"], only: true });
  });

  it("the 2014 cloud hovers; the 2024 one loses its other Speeds", () => {
    const changes = CONTENT["gaseous-form"].effectChanges;
    expect(changes.gICakgyAi1hrs8ug.map(c => c.key)).toEqual(["system.attributes.movement.hover"]);
    expect(changes[CLOUD]).toHaveLength(4);
  });
});

describe("Fount of Moonlight: the light of one effect only", () => {
  it("20 ft of Bright Light, 40 ft in all, on the caster's effect", () => {
    expect(CONTENT["fount-of-moonlight"].light).toEqual({ on: "effect", effect: "BKn8O3YwoWfQLp8U", bright: 20, dim: 40, units: "ft" });
  });

  it("`effect` needs an id, and a light carried by an effect", () => {
    expect(lightErrors({ on: "effect", effect: FLY, dim: 10, units: "ft" })).toEqual([]);
    expect(lightErrors({ on: "effect", effect: "nope", dim: 10, units: "ft" })).toHaveLength(1);
    expect(lightErrors({ on: "area", effect: FLY, dim: 10, units: "ft" })).toHaveLength(1);
  });
});
