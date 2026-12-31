import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createPlacementDesk, placesFirst } from "../module/scripts/core/areas/placed-first.mjs";

/** A placement the test ends by hand: `over()` makes dnd5e's placement come back (with nothing created). */
function placement() {
  const rounds = [];
  const open = () => new Promise(resolve => { rounds.push(resolve); });
  return { open, rounds, over: () => rounds.shift()?.(null) };
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe("an area placed before its use is paid (issue #532, owner 2026-12-30): the wait of the place", () => {
  it("the place chosen is handed over: the wait resolves with it, and the placement coming back changes nothing", async () => {
    const desk = createPlacementDesk();
    const p = placement();
    const wait = desk.wait("A", p.open);
    await tick();
    desk.began("A");
    expect(desk.hand("A", [{ name: "region" }])).toBe(true);
    p.over();
    expect(await wait).toEqual({ value: [{ name: "region" }] });
    expect(desk.waits("A")).toBe(false);
  });

  it("Escape or a right click (the placement comes back with nothing, nobody holds it): given up", async () => {
    const desk = createPlacementDesk();
    const p = placement();
    const wait = desk.wait("A", p.open);
    await tick();
    desk.began("A");
    p.over();
    expect(await wait).toBeNull();
  });

  it("the placement never began (a listener took it over): told apart from a placement given up", async () => {
    const desk = createPlacementDesk();
    const p = placement();
    const wait = desk.wait("A", p.open);
    await tick();
    p.over();
    expect(await wait).toEqual({ takenOver: true });
  });

  it("a place refused with a question holds the wait; forced, the data is handed over", async () => {
    const desk = createPlacementDesk();
    const p = placement();
    const wait = desk.wait("A", p.open);
    await tick();
    desk.began("A");
    expect(desk.hold("A")).toBe(true);
    p.over();
    await tick();
    expect(desk.waits("A")).toBe(true);
    desk.hand("A", ["forced"]);
    expect(await wait).toEqual({ value: ["forced"] });
  });

  it("a place refused then given up at the question: the placement opens again, and Escape there gives the cast up", async () => {
    const desk = createPlacementDesk();
    const p = placement();
    const wait = desk.wait("A", p.open);
    await tick();
    desk.began("A");
    desk.hold("A");
    p.over();
    await tick();
    expect(desk.reopen("A")).toBe(true);
    await tick();
    expect(p.rounds.length).toBe(1);
    expect(desk.waits("A")).toBe(true);
    p.over();
    expect(await wait).toBeNull();
  });

  it("opposite: with no use waiting, nothing is held, handed over or reopened (the caller creates the area as before)", () => {
    const desk = createPlacementDesk();
    expect(desk.hold("A")).toBe(false);
    expect(desk.hand("A", ["x"])).toBe(false);
    expect(desk.reopen("A")).toBe(false);
    expect(desk.began("A")).toBe(false);
  });

  it("a second cast of the same activity gives the first wait up", async () => {
    const desk = createPlacementDesk();
    const first = placement();
    const second = placement();
    const w1 = desk.wait("A", first.open);
    await tick();
    const w2 = desk.wait("A", second.open);
    expect(await w1).toBeNull();
    await tick();
    desk.began("A");
    desk.hand("A", ["second"]);
    expect(await w2).toEqual({ value: ["second"] });
    // The first placement coming back late does not touch the wait that replaced it.
    first.over();
    await tick();
    expect(desk.waits("A")).toBe(false);
  });

  it("two activities wait side by side", async () => {
    const desk = createPlacementDesk();
    const a = placement();
    const b = placement();
    const wa = desk.wait("A", a.open);
    const wb = desk.wait("B", b.open);
    await tick();
    desk.began("A");
    desk.began("B");
    desk.hand("B", ["b"]);
    a.over();
    expect(await wa).toBeNull();
    expect(await wb).toEqual({ value: ["b"] });
  });

  it("a holder that fails drops the wait: given up, nothing stays suspended; with no wait, nothing to drop", async () => {
    const desk = createPlacementDesk();
    const p = placement();
    const wait = desk.wait("A", p.open);
    await tick();
    desk.began("A");
    desk.hold("A");
    p.over();
    await tick();
    expect(desk.waits("A")).toBe(true);
    expect(desk.drop("A")).toBe(true);
    expect(await wait).toBe(null);
    expect(desk.drop("A")).toBe(false);
  });

  it("a placement that throws is a placement given up, not a wait left open", async () => {
    const desk = createPlacementDesk();
    const wait = desk.wait("A", () => Promise.reject(new Error("boom")));
    await tick();
    expect(await wait).toEqual({ takenOver: true });
  });
});

describe("which uses place their area first (issue #532)", () => {
  const ok = { planned: true, shape: true, canPlace: true };

  it("an area dnd5e plans to place (Fireball): placed first", () => {
    expect(placesFirst(ok)).toBe(true);
  });

  it("a template the content supplies, to be placed with the mouse: placed first, although dnd5e planned nothing", () => {
    expect(placesFirst({ supplied: true, shape: true, canPlace: true })).toBe(true);
  });

  it("opposite: no area planned and none supplied — nothing to place", () => {
    expect(placesFirst({ shape: true, canPlace: true })).toBe(false);
  });

  it("opposite: the caller gave the placement up (`measuredTemplate: false`)", () => {
    expect(placesFirst({ ...ok, planned: false, supplied: true, declined: true })).toBe(false);
  });

  it("opposite: the place is already chosen (the relaunch after the placement) — never asked twice", () => {
    expect(placesFirst({ ...ok, placed: true })).toBe(false);
  });

  it("opposite: an area the engine aimed itself (Cone, Line, wall)", () => {
    expect(placesFirst({ ...ok, aimed: true })).toBe(false);
  });

  it("opposite: a caller that confirms outright (connector, scenarios): dnd5e's placement after the payment, as before", () => {
    expect(placesFirst({ ...ok, confirmed: true })).toBe(false);
  });

  it("opposite: an area the engine places on its user with no click", () => {
    expect(placesFirst({ ...ok, onSelf: true })).toBe(false);
  });

  it("opposite: a user who cannot create regions, or a canvas not ready: dnd5e's own flow", () => {
    expect(placesFirst({ ...ok, canPlace: false })).toBe(false);
  });

  it("opposite: a template with no shape dnd5e can place", () => {
    expect(placesFirst({ ...ok, shape: false })).toBe(false);
  });
});

describe("where the placement comes in the order of a use (issue #532)", () => {
  const source = readFileSync(new URL("../module/scripts/dnd5e-combat.mjs", import.meta.url), "utf8");
  const at = name => source.indexOf(`gated(${name})`);

  it("after the aims the engine draws itself and after the use without a window, which skips dnd5e's window where it asks nothing", () => {
    expect(at("registerPointer")).toBeGreaterThan(-1);
    expect(at("registerUsage")).toBeGreaterThan(at("registerPointer"));
    expect(at("registerAreaFirst")).toBeGreaterThan(at("registerUsage"));
  });

  it("before legality and the gates: nobody is asked to react to a spell whose place is not chosen yet", () => {
    expect(at("registerTurn")).toBeGreaterThan(at("registerAreaFirst"));
    expect(at("registerGates")).toBeGreaterThan(at("registerAreaFirst"));
  });

  it("the place is kept after every other listener of dnd5e's placement hooks; the mouse lends its tools before the registration", () => {
    expect(at("registerPlacedFirst")).toBeGreaterThan(at("registerSelfAreas"));
    expect(source.indexOf("areaFirstTools(")).toBeLessThan(at("registerAreaFirst"));
    expect(source).toMatch(/areaFirstTools\(\{[^}]*aside: whilePlacing/);
  });
});
