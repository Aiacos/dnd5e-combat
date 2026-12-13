/**
 * Issue #380 step 4: the height band of an area cast at a point, from what is aimed at (`aimedBandFor`, core/movement/space.mjs).
 */
import { describe, it, expect } from "vitest";
import { aimedBandFor } from "../module/scripts/core/movement/space.mjs";

const onFlyer = { z: 32.5, ground: 0, onToken: true };
const onGround = { z: 10, ground: 10, onToken: false };

describe("aimedBandFor (#380 step 4)", () => {
  it("a Sphere is centred on the aimed height, its radius above and below", () => {
    expect(aimedBandFor({ type: "sphere", size: 20 }, onFlyer)).toEqual({ bottom: 12.5, top: 52.5 });
    expect(aimedBandFor({ type: "sphere", size: 20 }, onGround)).toEqual({ bottom: -10, top: 30 });
  });
  it("a Cylinder stands on the ground under its point, even when a token in the air is aimed at", () => {
    expect(aimedBandFor({ type: "cylinder", size: 5, height: 40 }, onFlyer)).toEqual({ bottom: 0, top: 40 });
    expect(aimedBandFor({ type: "cylinder", size: 10 }, onGround)).toEqual({ bottom: 10, top: 30 });
  });
  it("a Cube is centred on an aimed token's middle, and rests on bare ground", () => {
    expect(aimedBandFor({ type: "cube", size: 20 }, onFlyer)).toEqual({ bottom: 22.5, top: 42.5 });
    expect(aimedBandFor({ type: "cube", size: 20 }, onGround)).toEqual({ bottom: 10, top: 30 });
  });
  it("leaves other shapes and missing sizes to the caster's band", () => {
    expect(aimedBandFor({ type: "cone", size: 15 }, onFlyer)).toBeNull();
    expect(aimedBandFor({ type: "sphere" }, onFlyer)).toBeNull();
    expect(aimedBandFor({ type: "sphere", size: 20 }, null)).toBeNull();
  });
});
