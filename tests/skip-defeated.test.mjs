import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { skipTarget } from "../module/scripts/core/turn/skip-defeated.mjs";

// 2026-11-28 (user's request): the turn passes defeated NPCs.
describe("skipTarget", () => {
  const t = (...skips) => skips.map(skip => ({ skip }));

  it("a turn that is not skipped stays", () => {
    expect(skipTarget(t(false, true, false), { round: 1, turn: 0 })).toBeNull();
  });

  it("a defeated NPC passes to the next creature", () => {
    expect(skipTarget(t(false, true, false), { round: 1, turn: 1 })).toEqual({ round: 1, turn: 2 });
  });

  it("several defeated in a row are all passed", () => {
    expect(skipTarget(t(false, true, true, true, false), { round: 2, turn: 1 })).toEqual({ round: 2, turn: 4 });
  });

  it("past the last turn: next round, from the top", () => {
    expect(skipTarget(t(false, false, true, true), { round: 3, turn: 2 })).toEqual({ round: 4, turn: 0 });
  });

  it("everyone defeated: the turn stays (no endless loop)", () => {
    expect(skipTarget(t(true, true), { round: 1, turn: 0 })).toBeNull();
  });

  it("odd input: nothing", () => {
    expect(skipTarget([], { round: 1, turn: 0 })).toBeNull();
    expect(skipTarget(t(true), { round: 1, turn: 5 })).toBeNull();
    expect(skipTarget(null, null)).toBeNull();
  });
});

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({
  route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler])
}));
const notices = [];
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, notice: (...args) => notices.push(args) }));
vi.mock("../module/scripts/runtime/turn/combat-events.mjs", () => ({ isEvent: c => !!c.event }));

const { resetting } = await import("../module/scripts/runtime/turn/turn-reset.mjs");
const { registerSkipDefeated, SKIP_DEFEATED } = await import("../module/scripts/runtime/turn/skip-defeated.mjs");

describe("on the active GM, at a turn change", () => {
  const settings = new Map();
  const registered = new Map();
  const combatant = (name, { type="npc", hp=7, dead=false, defeated=false, event=false }={}) => ({
    name, defeated, event, token: { uuid: `Token.${name}`, hidden: false },
    actor: { type, statuses: new Set(dead ? ["dead"] : []), system: { attributes: { hp: { value: hp } } } }
  });
  let combat;
  const fire = async (prior, current) => { Object.assign(combat, { round: current.round, turn: current.turn }); for ( const h of routes.get("combatTurnChange") ?? [] ) await h(combat, prior, current); };

  beforeEach(() => {
    routes.clear();
    notices.length = 0;
    globalThis.CONFIG = { specialStatusEffects: { DEFEATED: "dead" } };
    globalThis.game = { settings: {
      register: (scope, key, data) => { registered.set(key, data); settings.set(key, data.default); },
      get: (scope, key) => settings.get(key)
    } };
    combat = { started: true, updates: [], turn: 0, get combatant() { return this.turns[this.turn]; }, async update(data) { this.updates.push(data); },
      turns: [combatant("Hero", { type: "character" }), combatant("Goblin A", { hp: 0 }), combatant("Goblin B", { dead: true }),
        combatant("Ogre")] };
    registerSkipDefeated();
  });
  afterEach(() => { delete globalThis.game; delete globalThis.CONFIG; });

  it("is a world setting, shown, on by default", () => {
    expect(registered.get(SKIP_DEFEATED)).toMatchObject({ scope: "world", config: true, type: Boolean, default: true });
  });

  it("an NPC at 0 HP and a dead one are passed; the table is told", async () => {
    await fire({ round: 1, turn: 0 }, { round: 1, turn: 1 });
    expect(combat.updates).toEqual([{ round: 1, turn: 3 }]);
    expect(notices[0][0].uuid).toBe("Token.Goblin A");
    expect(notices[0][3]).toMatchObject({ all: true });
  });

  it("a player character at 0 HP keeps its turn (death saving throws)", async () => {
    combat.turns[0] = combatant("Hero", { type: "character", hp: 0 });
    await fire({ round: 1, turn: 3 }, { round: 2, turn: 0 });
    expect(combat.updates).toEqual([]);
  });

  it("an initiative event keeps its turn", async () => {
    combat.turns[1] = combatant("Trap", { event: true, hp: 0 });
    await fire({ round: 1, turn: 0 }, { round: 1, turn: 1 });
    expect(combat.updates).toEqual([]);
  });

  it("going back never skips", async () => {
    await fire({ round: 1, turn: 3 }, { round: 1, turn: 2 });
    expect(combat.updates).toEqual([]);
  });

  it("setting off: nothing", async () => {
    settings.set(SKIP_DEFEATED, false);
    await fire({ round: 1, turn: 0 }, { round: 1, turn: 1 });
    expect(combat.updates).toEqual([]);
  });

  it("a creature earlier in the order deleted while the budget is written: the next one keeps its turn", async () => {
    const [hero, summon, goblin, , ogre] = combat.turns = [combat.turns[0], combatant("Summon"), combat.turns[1], combat.turns[2], combat.turns[3]];
    resetting(async () => {
      await new Promise(resolve => setTimeout(resolve, 5));
      combat.turns = combat.turns.filter(c => c !== summon);   // the core keeps the turn on the same combatant
      combat.turn = combat.turns.indexOf(goblin);
    })();
    await fire({ round: 1, turn: 1 }, { round: 1, turn: 2 });
    expect(combat.updates).toEqual([{ round: 1, turn: 3 }]);
    expect(combat.turns[3]).toBe(ogre);
    expect(combat.turns[0]).toBe(hero);
  });

  it("a deletion sent before the turn passes, back only after the budget: waited for too", async () => {
    const [, summon, goblin, , ogre] = combat.turns = [combat.turns[0], combatant("Summon"), combat.turns[1], combat.turns[2], combat.turns[3]];
    const hook = (name, ...args) => (routes.get(name) ?? []).forEach(h => h(...args));
    summon.uuid = "Combat.x.Combatant.summon";
    resetting(async () => {
      hook("preDeleteCombatant", summon);
      setTimeout(() => {
        combat.turns = combat.turns.filter(c => c !== summon);
        combat.turn = combat.turns.indexOf(goblin);
        hook("deleteCombatant", summon);
      }, 15);
    })();
    await fire({ round: 1, turn: 1 }, { round: 1, turn: 2 });
    expect(combat.updates).toEqual([{ round: 1, turn: 3 }]);
    expect(combat.turns[3]).toBe(ogre);
  });

  it("a token being deleted counts from then on: the core deletes its combatant only once it is gone", async () => {
    const [, summon, goblin, , ogre] = combat.turns = [combat.turns[0], combatant("Summon"), combat.turns[1], combat.turns[2], combat.turns[3]];
    const hook = (name, ...args) => (routes.get(name) ?? []).forEach(h => h(...args));
    Object.assign(summon, { uuid: "Combat.x.Combatant.token", sceneId: "s", tokenId: "t" });
    game.combats = [Object.assign(combat, { combatants: combat.turns })];
    resetting(async () => {
      hook("preDeleteToken", { id: "t", parent: { id: "s" } }, {});
      setTimeout(() => hook("preDeleteCombatant", summon), 10);
      setTimeout(() => {
        combat.turns = combat.turns.filter(c => c !== summon);
        combat.turn = combat.turns.indexOf(goblin);
        hook("deleteCombatant", summon);
      }, 25);
    })();
    await fire({ round: 1, turn: 1 }, { round: 1, turn: 2 });
    expect(combat.updates).toEqual([{ round: 1, turn: 3 }]);
    expect(combat.turns[3]).toBe(ogre);
  });

  it("opposite: a token gone to another scene, or that no fight of its scene holds, is not waited for", async () => {
    const hook = (name, ...args) => (routes.get(name) ?? []).forEach(h => h(...args));
    Object.assign(combat.turns[0], { uuid: "Combat.x.Combatant.hero", sceneId: "s", tokenId: "t" });
    game.combats = [Object.assign(combat, { combatants: combat.turns })];
    hook("preDeleteToken", { id: "t", parent: { id: "s" } }, { replacements: { t: "Scene.other.Token.t" } });
    hook("preDeleteToken", { id: "t", parent: { id: "elsewhere" } }, {});
    const t0 = Date.now();
    await fire({ round: 1, turn: 0 }, { round: 1, turn: 1 });
    expect(Date.now() - t0).toBeLessThan(500);
    expect(combat.updates).toHaveLength(1);
  });

  it("the same combatant deleted twice while a skip waits: the skip still happens", async () => {
    const hook = (name, ...args) => (routes.get(name) ?? []).forEach(h => h(...args));
    const summon = { uuid: "Combat.x.Combatant.twice" };
    hook("preDeleteCombatant", summon);
    const fired = fire({ round: 1, turn: 0 }, { round: 1, turn: 1 });
    await new Promise(resolve => setTimeout(resolve, 5));
    hook("preDeleteCombatant", summon);
    hook("deleteCombatant", summon);
    await Promise.race([fired, new Promise(resolve => setTimeout(resolve, 300))]);
    expect(combat.updates).toHaveLength(1);
  });

  it("a slow token deletion: the wait starts again when its combatant's deletion is sent", async () => {
    vi.useFakeTimers();
    try {
      const hook = (name, ...args) => (routes.get(name) ?? []).forEach(h => h(...args));
      const summon = Object.assign(combat.turns[0], { uuid: "Combat.x.Combatant.slow", sceneId: "s", tokenId: "t" });
      game.combats = [Object.assign(combat, { combatants: combat.turns })];
      hook("preDeleteToken", { id: "t", parent: { id: "s" } }, {});
      const fired = fire({ round: 1, turn: 0 }, { round: 1, turn: 1 });
      await vi.advanceTimersByTimeAsync(800);
      hook("preDeleteCombatant", summon);
      await vi.advanceTimersByTimeAsync(800);
      expect(combat.updates).toHaveLength(0);
      hook("deleteCombatant", summon);
      await fired;
      expect(combat.updates).toHaveLength(1);
    }
    finally { vi.useRealTimers(); }
  });

  it("a deletion that never comes back does not hold the turn", async () => {
    vi.useFakeTimers();
    (routes.get("preDeleteCombatant") ?? []).forEach(h => h({ uuid: "Combat.x.Combatant.refused" }));
    const fired = fire({ round: 1, turn: 0 }, { round: 1, turn: 1 });
    await vi.advanceTimersByTimeAsync(1100);
    vi.useRealTimers();
    await fired;
    expect(combat.updates).toHaveLength(1);
  });

  it("the one it would go to is defeated or deleted during that wait: read again", async () => {
    combat.turns.splice(2, 1);   // Hero, Goblin A (0 HP), Ogre
    resetting(async () => { await new Promise(resolve => setTimeout(resolve, 5)); combat.turns = combat.turns.slice(0, 2); })();
    await fire({ round: 1, turn: 0 }, { round: 1, turn: 1 });
    expect(combat.updates).toEqual([{ round: 2, turn: 0 }]);
  });

  it("a hidden NPC's skip is shown to the GM only", async () => {
    combat.turns[1].token.hidden = true;
    await fire({ round: 1, turn: 0 }, { round: 1, turn: 1 });
    expect(notices[0][3]).toMatchObject({ all: true, gmOnly: true });
  });
});
