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
// The menu's reader of what lies under a point (the tokens this user sees and may point at, by their own shape): here, the tokens the
// test placed at the mouse point with a shape that holds it — the one drawn on top first, as the reader gives them (the layer's own
// order runs from the bottom to the top).
vi.mock("../module/scripts/ui/menu-stack.mjs", () => ({ tokensAt: () => canvas.tokens.placeables.filter(t => t.offered && t.shape).reverse() }));
vi.mock("../module/scripts/ui/stack-unfold-on.mjs", () => ({ unfoldOn: () => true }));
vi.mock("../module/scripts/ui/stack-unfold.mjs", () => ({ chosenToken: () => world.chip ?? null }));

const saved = { game: globalThis.game, canvas: globalThis.canvas };
globalThis.game = { user: { isGM: false } };
globalThis.canvas = { tokens: { placeables: [] } };
const { clickAttackApplies, clickAttacks, clickAttackTarget, clickAttackAt, hoverStrike, lastStruck } = await import("../module/scripts/ui/click-attack.mjs");
afterAll(() => Object.assign(globalThis, saved));

const token = (id, actor={}) => ({ id, actor: { name: id, ...actor } });
const me = token("hero"), enemy = token("enemy"), corpse = token("corpse", { dead: true }), ally = token("ally");

beforeEach(() => {
  game.user.isGM = false;
  canvas.tokens.placeables = [];
  canvas.tokens.hover = null;
  Object.assign(world, { me, combat: false, settings: { clickToAttack: "always" }, attack: { activity: { type: "attack" } }, asked: [],
    hostile: (a, b) => (a === me) && (b !== ally) });
});

describe("an object the engine does not pilot (STK-95)", () => {
  const trap = { id: "spikes", elevation: 0, sort: 50, actor: { name: "Spikes", type: "npc", system: { details: { type: { value: "custom", custom: "Trap" } } } } };
  const at = { x: 0, y: 0 };
  const lay = (...docs) => { canvas.tokens.placeables = docs.map(document => ({ document, offered: true, shape: {} })); };
  beforeEach(() => { world.chip = null; });
  it("is never attacked; the enemy standing on it is, though Foundry hovers the trap", () => {
    lay({ ...enemy, elevation: 0, sort: 0 }, trap);
    expect(clickAttackApplies(me, trap)).toBe(false);
    expect(clickAttackTarget(me, trap, at)?.id).toBe("enemy");
  });
  it("its own chip in an unfolded pile: the click attacks nobody", () => {
    lay({ ...enemy, elevation: 0, sort: 0 }, trap);
    world.chip = trap;
    expect(clickAttackTarget(me, trap, at)).toBeNull();
  });
  describe("marked attackable (STK-103, STK-104)", () => {
    const marked = { ...trap, flags: { "dnd5e-combat": { attackable: true } } };
    it("alone, it is attacked; a neighbour is told so", () => {
      lay(marked);
      expect(clickAttackTarget(me, marked, at)).toBe(marked);
      expect(clickAttacks(marked)).toBe(true);
    });
    it("an enemy standing on it is attacked first; the trap by its own chip", () => {
      lay({ ...enemy, elevation: 0, sort: 0 }, marked);
      expect(clickAttackTarget(me, marked, at)?.id).toBe("enemy");
      world.chip = marked;
      expect(clickAttackTarget(me, marked, at)).toBe(marked);
    });
    it("opposite: an ally or oneself on it, no attack; a corpse on it hides nothing", () => {
      world.hostile = (a, b) => b.id !== "ally";
      lay({ ...ally, elevation: 0, sort: 0 }, marked);
      expect(clickAttackTarget(me, marked, at)).toBeNull();
      lay(me, marked);
      expect(clickAttackTarget(me, marked, at)).toBeNull();
      const body = { ...corpse, elevation: 0, sort: 90 };
      lay(marked, body);
      expect(clickAttackTarget(me, body, at)).toBe(marked);
      expect(clickAttackTarget(me, marked, at)).toBe(marked);
    });
    it("opposite: not an enemy, or destroyed: no attack", () => {
      lay(marked);
      world.hostile = () => false;
      expect(clickAttackTarget(me, marked, at)).toBeNull();
      world.hostile = () => true;
      const wreck = { ...marked, actor: { ...marked.actor, dead: true } };
      lay(wreck);
      expect(clickAttackTarget(me, wreck, at)).toBeNull();
    });
  });
  it("opposite: a trap alone, or under an ally: no attack", () => {
    lay(trap);
    expect(clickAttackTarget(me, trap, at)).toBeNull();
    world.hostile = () => false;
    lay({ ...ally, elevation: 0, sort: 0 }, trap);
    expect(clickAttackTarget(me, trap, at)).toBeNull();
  });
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
    expect(mouse).toMatch(/import \{ clickAttackTarget, hoverStrike \} from "\.\/click-attack\.mjs";/);
    expect(mouse).not.toContain("clickAttackApplies");
    expect(mouse).not.toMatch(/function clickAttackApplies|function clickAttackAllowed/);
  });
});

describe("§813 — what a click attack strikes at a point", () => {
  const POINT = { x: 150, y: 150 };
  /**
   * A token drawn at the mouse point (or elsewhere), offered to this user or not (hidden, « secret »). `shape`: its own shape holds the
   * point (a hexagon on a hex grid); its rectangle (`bounds`) always does when it is `here`.
   */
  const placed = (document, { here=true, visible=true, shape=here }={}) => ({ document, visible, offered: visible, shape, bounds: { contains: () => here } });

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
  it("a corpse's own chip, chosen in an unfolded pile: the click attacks nobody (STK-102)", () => {
    canvas.tokens.placeables = [placed(enemy), placed(corpse)];
    world.chip = corpse;
    try { expect(clickAttackTarget(me, corpse, POINT)).toBe(null); }
    finally { world.chip = null; }
  });
  it("opposite: under the corpse, an ally, an enemy elsewhere on the scene, one this client does not see, the token in hand", () => {
    canvas.tokens.placeables = [placed(ally), placed(enemy, { here: false }), placed(token("unseen"), { visible: false }), placed(me), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(null);
  });
  it("opposite: a living creature the click does not attack is hovered — the enemy under it is not struck through it", () => {
    canvas.tokens.placeables = [placed(enemy), placed(ally)];
    expect(clickAttackTarget(me, ally, POINT)).toBe(null);
  });
  // The layer's order: from the bottom to the top.
  it("fourth review — under the corpse, only the dead are passed: an ally standing on the enemy hides it (corpse / ally / enemy)", () => {
    canvas.tokens.placeables = [placed(enemy), placed(ally), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(null);
  });
  it("fourth review — the player's own token in that pile: no attack, above the enemy (corpse / hero / enemy) or under it", () => {
    canvas.tokens.placeables = [placed(enemy), placed(me), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(null);
    canvas.tokens.placeables = [placed(me), placed(enemy), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(null);
  });
  it("opposite: a second corpse is passed too (corpse / corpse / enemy), and an ally UNDER the enemy changes nothing (corpse / enemy / ally)", () => {
    canvas.tokens.placeables = [placed(enemy), placed(token("bones", { dead: true })), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(enemy);
    canvas.tokens.placeables = [placed(ally), placed(enemy), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(enemy);
  });
  it("the hover's own question keeps its answer for the watch (ui/click-claim-watch.mjs): the enemy struck under a corpse, then nothing", () => {
    canvas.tokens.placeables = [placed(enemy), placed(corpse)];
    expect(hoverStrike(me, corpse, POINT)).toBe(enemy);
    expect(lastStruck()).toBe(enemy);
    expect(hoverStrike(null, corpse, POINT)).toBe(null);   // an aim, a pick: nothing is struck
    expect(lastStruck()).toBe(null);
  });
  it("the mouse: the press, the release and the hover ask this one function, and its answer is part of the hover's key", () => {
    const mouse = readFileSync(join(import.meta.dirname, "..", "module/scripts/ui/pointer-mouse.mjs"), "utf8");
    const hover = mouse.slice(mouse.indexOf("export const onPointerMove"), mouse.indexOf("export let lastPointer"));
    expect(mouse.slice(mouse.indexOf("export function onPointerDown"), mouse.indexOf("export function onPointerUp"))).toContain("attackClick(event) && clickAttackTarget(me, hover, scenePoint(event))");
    expect(mouse.slice(mouse.indexOf("export function onPointerUp"), mouse.indexOf("function middleDown"))).toContain("const struck = (left && attackClick(event)) ? clickAttackTarget(me, hover, scenePoint(event)) : null;");
    // An aim keeps the token Foundry hovers: a spell that targets a corpse takes it.
    // Third review: the answer is kept for the watch (ui/click-claim-watch.mjs) by `hoverStrike` — in ui/click-attack.mjs, not here.
    expect(hover).toContain("const struck = hoverStrike((targeting || picking) ? null : me, hoveredToken(), point);");
    expect(mouse).not.toContain("lastStruck");
    expect(hover.indexOf("const struck =")).toBeLessThan(hover.indexOf("if ( id === lastHoverKey ) return;"));
    expect(hover).toMatch(/const id = `[^\n]*\|\$\{struck\?\.id \?\? ""\}`;/);
    expect(hover).toContain("(struck ? basicAttack(me.actor).activity : null)");
  });
});

describe("§813, third review — what lies under the mouse is read as the menu reads it", () => {
  const POINT = { x: 150, y: 150 };
  const placed = (document, { shape=true, offered=true }={}) => ({ document, visible: true, offered, shape, bounds: { contains: () => true } });
  const at = (id, elevation, sort) => ({ ...token(id), elevation, sort });

  it("a hex grid: under a corpse, an adjacent enemy whose rectangle holds the point but whose hexagon does not is not struck", () => {
    canvas.tokens.placeables = [placed(enemy, { shape: false }), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(null);
  });
  it("a token this user may not point at (« secret », not interactive) is never struck under a corpse: nothing reveals it", () => {
    canvas.tokens.placeables = [placed(enemy, { offered: false }), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(null);
  });
  it("several living enemies under a corpse: the topmost is struck — the higher elevation, then the higher sort — whatever their order on the layer", () => {
    const low = at("low", 0, 0), front = at("front", 0, 5), flier = at("flier", 10, 0);
    canvas.tokens.placeables = [placed(low), placed(front), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(front);
    canvas.tokens.placeables = [placed(low), placed(front), placed(flier), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(flier);
    canvas.tokens.placeables = [placed(flier), placed(front), placed(low), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(flier);
  });
  it("fourth review — two enemies at equal elevation and sort under a corpse: the one drawn on top (the later of the layer) is struck", () => {
    const first = at("first", 0, 0), second = at("second", 0, 0);
    canvas.tokens.placeables = [placed(first), placed(second), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(second);
    canvas.tokens.placeables = [placed(second), placed(first), placed(corpse)];
    expect(clickAttackTarget(me, corpse, POINT)).toBe(first);
  });
});

describe("§813 — api.ui.clickAttackAt: what a plain click of this client strikes at a point, for a neighbour", () => {
  const POINT = { x: 150, y: 150 };
  const placed = (document, { shape=true, offered=true }={}) => ({ document, visible: true, offered, shape, bounds: { contains: () => true } });
  const hovered = document => { canvas.tokens.hover = document ? { document } : null; };

  it("the token Foundry hovers at that point, when the click attacks it", () => {
    canvas.tokens.placeables = [placed(enemy)];
    hovered(enemy);
    expect(clickAttackAt(POINT)).toBe(enemy);
  });
  it("a corpse hovered above a living enemy: the enemy", () => {
    canvas.tokens.placeables = [placed(enemy), placed(corpse)];
    hovered(corpse);
    expect(clickAttackAt(POINT)).toBe(enemy);
  });
  it("opposite: a living creature the click does not attack is hovered above an enemy — nothing is struck through it", () => {
    canvas.tokens.placeables = [placed(enemy), placed(ally)];
    hovered(ally);
    expect(clickAttackAt(POINT)).toBe(null);
  });
  it("Foundry's hover is not at that point (not updated yet, or another token): the topmost token there is read instead", () => {
    const top = { ...token("top"), elevation: 0, sort: 9 };
    canvas.tokens.placeables = [placed({ ...ally, elevation: 0, sort: 1 }), placed(top)];
    hovered(token("elsewhere"));
    expect(clickAttackAt(POINT)).toBe(top);
    hovered(null);
    expect(clickAttackAt(POINT)).toBe(top);
  });
  it("fourth review — Foundry's hover is not at that point and two enemies are equal there: the one drawn on top is read", () => {
    const first = { ...token("first"), elevation: 0, sort: 0 }, second = { ...token("second"), elevation: 0, sort: 0 };
    canvas.tokens.placeables = [placed(first), placed(second)];
    canvas.tokens.hover = null;
    expect(clickAttackAt(POINT)).toBe(second);
  });
  it("nothing: no token there, the token in hand alone, no token in hand, no point, the GM", () => {
    expect(clickAttackAt(POINT)).toBe(null);
    canvas.tokens.placeables = [placed(me)];
    expect(clickAttackAt(POINT)).toBe(null);
    canvas.tokens.placeables = [placed(enemy)];
    expect(clickAttackAt(null)).toBe(null);
    world.me = null;
    expect(clickAttackAt(POINT)).toBe(null);
    world.me = me;
    game.user.isGM = true;
    expect(clickAttackAt(POINT)).toBe(null);
  });
  it("it is published in api.ui", () => {
    const api = readFileSync(join(import.meta.dirname, "..", "module/scripts/ui/api.mjs"), "utf8");
    expect(api).toMatch(/import \{ clickAttackAt, clickAttacks \} from "\.\/click-attack\.mjs";/);
    expect(api).toMatch(/\bclickAttackAt, clickAttacks,/);
  });
});

