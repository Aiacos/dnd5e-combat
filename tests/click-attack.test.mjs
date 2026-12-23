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

const saved = { game: globalThis.game, canvas: globalThis.canvas };
globalThis.game = { user: { isGM: false } };
globalThis.canvas = { tokens: { placeables: [] } };
const { clickAttackApplies, clickAttacks, clickAttackTarget } = await import("../module/scripts/ui/click-attack.mjs");
afterAll(() => Object.assign(globalThis, saved));

const token = (id, actor={}) => ({ id, actor: { name: id, ...actor } });
const me = token("hero"), enemy = token("enemy"), corpse = token("corpse", { dead: true }), ally = token("ally");

beforeEach(() => {
  game.user.isGM = false;
  canvas.tokens.placeables = [];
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
    expect(mouse).toMatch(/import \{ clickAttackTarget \} from "\.\/click-attack\.mjs";/);
    expect(mouse).not.toContain("clickAttackApplies");
    expect(mouse).not.toMatch(/function clickAttackApplies|function clickAttackAllowed/);
  });
});

describe("§813 — what a click attack strikes at a point", () => {
  const POINT = { x: 150, y: 150 };
  /** A token drawn at the mouse point (or elsewhere), seen or not. */
  const placed = (document, { here=true, visible=true }={}) => ({ document, visible, bounds: { contains: () => here } });

  it("the hovered token, when the attack applies to it", () => {
    expect(clickAttackTarget(me, enemy, POINT)).toBe(enemy);
  });
  it("nothing: a dead creature alone, an ally, the token in hand, no hovered token, no token in hand", () => {
    canvas.tokens.placeables = [placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(null);
    expect(clickAttackTarget(me, ally, POINT)).toBe(null);
    expect(clickAttackTarget(me, me, POINT)).toBe(null);
    expect(clickAttackTarget(me, null, POINT)).toBe(null);
    expect(clickAttackTarget(null, enemy, POINT)).toBe(null);
  });
  it("a corpse drawn above a living enemy (review of 2026-12-23): the enemy standing at that point is struck", () => {
    canvas.tokens.placeables = [placed(enemy), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(enemy);
  });
  it("opposite: under the corpse, an ally, an enemy elsewhere on the scene, one this client does not see, the token in hand", () => {
    canvas.tokens.placeables = [placed(ally), placed(enemy, { here: false }), placed(token("unseen"), { visible: false }), placed(me), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(null);
  });
  it("opposite: a living creature the click does not attack is hovered — the enemy under it is not struck through it", () => {
    canvas.tokens.placeables = [placed(enemy), placed(ally)];
    expect(clickAttackTarget(me, ally, POINT)).toBe(null);
  });
  it("the mouse: the press, the release and the hover ask this one function, and its answer is part of the hover's key", () => {
    const mouse = readFileSync(join(import.meta.dirname, "..", "module/scripts/ui/pointer-mouse.mjs"), "utf8");
    const hover = mouse.slice(mouse.indexOf("export const onPointerMove"), mouse.indexOf("export let lastPointer"));
    expect(mouse.slice(mouse.indexOf("export function onPointerDown"), mouse.indexOf("export function onPointerUp"))).toContain("attackClick(event) && clickAttackTarget(me, hover, scenePoint(event))");
    expect(mouse.slice(mouse.indexOf("export function onPointerUp"), mouse.indexOf("function middleDown"))).toContain("const struck = (left && attackClick(event)) ? clickAttackTarget(me, hover, scenePoint(event)) : null;");
    // An aim keeps the token Foundry hovers: a spell that targets a corpse takes it.
    expect(hover).toContain("const struck = (targeting || picking) ? null : clickAttackTarget(me, hoveredToken(), point);");
    expect(hover.indexOf("const struck =")).toBeLessThan(hover.indexOf("if ( id === lastHoverKey ) return;"));
    expect(hover).toMatch(/const id = `[^\n]*\|\$\{struck\?\.id \?\? ""\}`;/);
    expect(hover).toContain("(struck ? basicAttack(me.actor).activity : null)");
  });
});
