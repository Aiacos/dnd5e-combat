import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

/** Core#493: the screen reads sight once for all the detection modes of one test, and never keeps the answer for the next one. */
const world = { view: {}, sees: true, reads: 0, asked: 0 };
vi.mock("../module/scripts/adapter/vision/vision.mjs", async original => ({ ...(await original()),
  viewBetween: () => { world.reads++; return world.view; }, canSee: () => { world.asked++; return world.sees; } }));

describe("lookOf: one answer per test of visibility", () => {
  let lookOf;
  const source = {}, other = {}, pair = { observer: {}, target: {} };
  beforeAll(async () => {
    globalThis.Hooks = { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game = { user: {}, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined },
      i18n: { localize: k => k, format: k => k, lang: "en" } };
    globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false }, canvas: { placeables: { Token: class {} } } };
    globalThis.CONFIG = { DND5E: {}, specialStatusEffects: {}, queries: {}, Canvas: { detectionModes: {} } };
    ({ lookOf } = await import("../module/scripts/ui/perception.mjs"));
  }, 60000);
  beforeEach(() => Object.assign(world, { view: {}, sees: true, reads: 0, asked: 0 }));

  it("several modes of the same test: the areas are read once, the rules asked once, and only if a mode needs them", () => {
    const config = {};
    for ( let i = 0; i < 5; i++ ) lookOf(source, config, pair);
    expect(world).toMatchObject({ reads: 1, asked: 0 });
    for ( let i = 0; i < 5; i++ ) expect(lookOf(source, config, pair).seen()).toBe(true);
    expect(world).toMatchObject({ reads: 1, asked: 1 });
  });
  it("a refusal is kept too, not asked again", () => {
    world.sees = false;
    const config = {};
    for ( let i = 0; i < 3; i++ ) expect(lookOf(source, config, pair).seen()).toBe(false);
    expect(world.asked).toBe(1);
  });
  it("the next test reads everything again: something moved in between", () => {
    expect(lookOf(source, {}, pair).seen()).toBe(true);
    Object.assign(world, { view: { moved: true }, sees: false });
    const next = lookOf(source, {}, pair);
    expect(next.view).toEqual({ moved: true });
    expect(next.seen()).toBe(false);
  });
  it("two observers in the same test do not share an answer", () => {
    const config = {};
    lookOf(source, config, pair).seen();
    world.sees = false;
    expect(lookOf(other, config, pair).seen()).toBe(false);
    expect(lookOf(source, config, pair).seen()).toBe(true);
  });
});
