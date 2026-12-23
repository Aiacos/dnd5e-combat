/**
 * §100, §813 — the engine's click attack (ui/click-attack.mjs): a plain left click on an enemy attacks it with the basic attack of the
 * token in hand, as the client setting `clickToAttack` allows. Never a dead creature (owner, 2026-12-23), lootable or not, with or
 * without a neighbour module: a corpse is attacked from the context menu or through an aim opened first. And `api.ui.clickAttacks`, the
 * same answer for a neighbour (what lies under a living enemy leaves it the click).
 */
import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDead } from "../module/scripts/core/health/death.mjs";

const world = {};
vi.mock("../module/scripts/ui/pointer.mjs", () => ({ actingToken: () => world.me, inCombat: () => world.combat, setting: key => world.settings[key] }));
vi.mock("../module/scripts/runtime/engine/actions.mjs", () => ({ hostileTo: (a, b) => world.hostile(a, b), basicAttack: () => world.attack }));
vi.mock("../module/scripts/adapter/health/death.mjs", () => ({ isDeadActor: actor => { world.asked.push(actor); return !!actor?.dead; } }));

const saved = globalThis.game;
globalThis.game = { user: { isGM: false } };
const { clickAttackApplies, clickAttacks } = await import("../module/scripts/ui/click-attack.mjs");
afterAll(() => { globalThis.game = saved; });

const token = (id, actor={}) => ({ id, actor: { name: id, ...actor } });
const me = token("hero"), enemy = token("enemy"), corpse = token("corpse", { dead: true }), ally = token("ally");

beforeEach(() => {
  game.user.isGM = false;
  Object.assign(world, { me, combat: false, settings: { clickToAttack: "always" }, attack: { activity: { type: "attack" } }, asked: [],
    hostile: (a, b) => (a === me) && (b !== ally) });
});

describe("the click attack applies to", () => {
  it("a living enemy, when the setting says « always »", () => {
    expect(clickAttackApplies(me, enemy)).toBe(true);
  });
  it("« in combat only »: a living enemy during a combat, not outside", () => {
    world.settings.clickToAttack = "combat";
    expect(clickAttackApplies(me, enemy)).toBe(false);
    world.combat = true;
    expect(clickAttackApplies(me, enemy)).toBe(true);
  });
  it("a value stored by the former checkbox is read as before (true: in combat only)", () => {
    world.settings.clickToAttack = true;
    world.combat = true;
    expect(clickAttackApplies(me, enemy)).toBe(true);
    world.settings.clickToAttack = "false";
    expect(clickAttackApplies(me, enemy)).toBe(false);
  });
  it("opposite: « never », an ally, no basic attack, the GM", () => {
    world.settings.clickToAttack = "off";
    expect(clickAttackApplies(me, enemy)).toBe(false);
    world.settings.clickToAttack = "always";
    expect(clickAttackApplies(me, ally)).toBe(false);
    world.attack = null;
    expect(clickAttackApplies(me, enemy)).toBe(false);
    world.attack = { activity: {} };
    game.user.isGM = true;
    expect(clickAttackApplies(me, enemy)).toBe(false);
  });
});

describe("§813 — a dead creature is never attacked by a plain click", () => {
  it("a dead enemy: no click attack, whatever the setting, in combat or not", () => {
    for ( const mode of ["always", "combat"] ) for ( const combat of [false, true] ) {
      Object.assign(world, { combat, settings: { clickToAttack: mode } });
      expect(clickAttackApplies(me, corpse), `${mode}, combat ${combat}`).toBe(false);
    }
  });
  it("« dead » is the engine's own test, asked about the creature's actor", () => {
    clickAttackApplies(me, corpse);
    expect(world.asked).toEqual([corpse.actor]);
  });
  it("that test: the Dead status, or 0 HP for a creature that makes no death saving throws — not a character merely Unconscious at 0 HP", () => {
    expect(isDead({ hp: 0, saves: false, statuses: [] })).toBe(true);
    expect(isDead({ hp: 0, saves: true, statuses: ["dead"] })).toBe(true);
    expect(isDead({ hp: 0, saves: true, statuses: ["unconscious"] })).toBe(false);
  });
});

describe("api.ui.clickAttacks — would a plain click of this client on that token be the engine's attack?", () => {
  it("a living enemy, given as a token or as its document", () => {
    expect(clickAttacks(enemy)).toBe(true);
    expect(clickAttacks({ document: enemy })).toBe(true);
  });
  it("opposite: a dead enemy, an ally, the token in hand itself, no token in hand, nothing", () => {
    expect(clickAttacks(corpse)).toBe(false);
    expect(clickAttacks(ally)).toBe(false);
    expect(clickAttacks(me)).toBe(false);
    expect(clickAttacks(null)).toBe(false);
    expect(clickAttacks({ id: "no actor" })).toBe(false);
    world.me = null;
    expect(clickAttacks(enemy)).toBe(false);
  });
  it("is published under api.ui, and the mouse uses the same rule (no copy of it in ui/pointer-mouse.mjs)", () => {
    const read = file => readFileSync(join(import.meta.dirname, "..", "module/scripts/ui", file), "utf8");
    expect(read("api.mjs")).toMatch(/import \{[^}]*\bclickAttacks\b[^}]*\} from "\.\/click-attack\.mjs";/);
    const mouse = read("pointer-mouse.mjs");
    expect(mouse).toMatch(/import \{ clickAttackApplies \} from "\.\/click-attack\.mjs";/);
    expect(mouse).not.toMatch(/function clickAttackApplies|function clickAttackAllowed/);
  });
});
