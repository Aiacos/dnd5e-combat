/**
 * ROL-190 (Core#512): freeing another creature (runtime/effects/action-end.mjs) and getting out of a swallower (runtime/monsters/swallow.mjs)
 * are judged on the total that is kept, after the windows that follow the die. The climbing check lives in `runtime/movement/climb.mjs`,
 * among many game imports: its source is read, as in `movement-spec-climb.test.mjs`; it is played by `heroic-before-verdict-climb`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";

const world = vi.hoisted(() => ({ log: [], released: 0, ended: 0, kept: null, inside: null }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({
  log: t => world.log.push(t), loc: k => k, locEsc: k => k, notice: () => {}, say: async () => {},
  viaActiveGM: async () => { world.ended += 1; return true; },
  // The die, then what is offered after it: judged on `kept`, given later.
  rolledAndShown: async fn => { await fn(); return [{ total: await world.kept }]; }
}));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: () => {} }));
vi.mock("../module/scripts/runtime/engine/actions.mjs", () => ({ joinToken: async () => ({ arrived: true }) }));
vi.mock("../module/scripts/runtime/engine/triggers.mjs", () => ({ saveActivityOf: () => null }));
vi.mock("../module/scripts/runtime/engine/lifecycle.mjs", () => ({ endUsage: () => {} }));
vi.mock("../module/scripts/runtime/engine/relaunch.mjs", () => ({ relaunchUse: () => {} }));
vi.mock("../module/scripts/runtime/turn/turn.mjs", () => ({ askAnyway: async () => false }));
vi.mock("../module/scripts/runtime/table/shown-name.mjs", () => ({ shownName: t => t.name }));
vi.mock("../module/scripts/adapter/effects/action-end.mjs", () => ({ actionEndingsOf: () => [] }));
vi.mock("../module/scripts/adapter/effects/conditions.mjs", () => ({ setStatus: async () => {} }));
vi.mock("../module/scripts/adapter/effects/effects.mjs", () => ({ placeItemEffect: async () => {} }));
vi.mock("../module/scripts/adapter/areas/areas.mjs", () => ({ resaveAgainst: async () => {}, swallowAgainst: async () => {} }));
vi.mock("../module/scripts/adapter/engine/facts.mjs", () => ({ tokenOf: () => null }));
vi.mock("../module/scripts/adapter/engine/choices.mjs", () => ({ askChoice: async () => null }));
vi.mock("../module/scripts/adapter/summons/summons.mjs", () => ({ concentrationOn: () => null }));
vi.mock("../module/scripts/adapter/movement/bodies.mjs", () => ({ isObjectToken: () => false }));
vi.mock("../module/scripts/adapter/attack/grapple.mjs", () => ({ grappleEffectsOf: () => [], grapplerOf: () => null, actorOfEffect: () => null }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({ combatantFor: () => null, readBudget: () => ({}), writeBudget: async () => {}, isOwnTurn: () => true,
  committedPosition: () => null, turnKeyAt: () => null, turnKeyOf: () => null }));
vi.mock("../module/scripts/adapter/monsters/swallow.mjs", () => ({ swallowerOf: () => world.inside, release: async () => { world.released += 1; },
  swallowedBy: () => null, swallowedIn: () => [], swallowedTokenOf: () => null, swallowItemOf: () => null, swallowOf: () => null, placeInside: async () => {},
  carrySwallowed: async () => {}, releasing: new Set(), moveOut: async () => {}, footprint: () => null, englishNameOf: () => "", swallowerTokenFor: () => null }));

const { endFor } = await import("../module/scripts/runtime/effects/action-end.mjs");
const { escapeSwallow } = await import("../module/scripts/runtime/monsters/swallow.mjs");

const tick = () => new Promise(resolve => setTimeout(resolve, 5));
/** The die shows `die`; `answer(total)` closes the window after it. */
let answer;
beforeEach(() => {
  Object.assign(world, { log: [], released: 0, ended: 0, inside: null });
  world.kept = new Promise(resolve => { answer = resolve; });
  globalThis.ui = { notifications: { info: () => {} } };
});
const roller = die => ({ name: "Mage", token: {}, rollSkill: vi.fn(async () => [{ total: die }]), rollAbilityCheck: vi.fn(async () => [{ total: die }]) });

describe("ROL-190 — freeing another creature", () => {
  const ending = check => ({ check, effect: { uuid: "e" }, item: { name: "Ensnaring Strike" } });

  for ( const [label, die, kept, freed] of [["2 rerolled into 20", 2, 20, true], ["20 rerolled into 2", 20, 2, false]] ) {
    it(`${label}: nothing decided before the answer, then ${freed ? "freed" : "not freed"}`, async () => {
      const actor = roller(die);
      const done = endFor({ name: "Mage", actor }, { name: "Bandit" }, ending({ skill: "ath", dc: 13 }));
      await tick();
      expect(actor.rollSkill).toHaveBeenCalledWith({ skill: "ath", target: 13 }, { configure: false });
      expect([world.log, world.ended]).toEqual([[], 0]);
      answer(kept);
      expect(await done).toBe(freed);
      expect(world.ended).toBe(freed ? 1 : 0);
      expect(world.log[0]).toContain(freed ? "frees" : "fails to free");
    });
  }

  it("an ability check, without a skill, waits the same way", async () => {
    const actor = roller(2);
    const done = endFor({ name: "Mage", actor }, { name: "Bandit" }, ending({ ability: "str", dc: 13 }));
    await tick();
    expect(world.ended).toBe(0);
    answer(20);
    expect(await done).toBe(true);
    expect(actor.rollAbilityCheck).toHaveBeenCalled();
  });
});

describe("ROL-190 — getting out of a swallower", () => {
  for ( const [label, die, kept, out] of [["2 rerolled into 20", 2, 20, true], ["20 rerolled into 2", 20, 2, false]] ) {
    it(`${label}: still inside before the answer, then ${out ? "out" : "still inside"}`, async () => {
      world.inside = { rule: { escape: { check: { dc: { value: 12 }, associated: new Set(["ath"]) } } }, effect: {}, token: { name: "Cube" } };
      const done = escapeSwallow(roller(die));
      await tick();
      expect([world.log, world.released]).toEqual([[], 0]);
      answer(kept);
      expect(await done).toBe(out);
      expect(world.released).toBe(out ? 1 : 0);
    });
  }
});

describe("ROL-190 — the climbing check (source)", () => {
  const source = readFileSync(new URL("../module/scripts/runtime/movement/climb.mjs", import.meta.url), "utf8");
  const body = name => { const start = source.indexOf(`function ${name}(`); return source.slice(start, source.indexOf("\n}\n", start)); };

  it("on the player's page: the total is read from the rolls once settled, with or without the roll window", () => {
    expect(body("handleClimbQuery")).toMatch(/const rolls = await rolledAndShown\(/);
    expect(body("handleClimbQuery")).not.toMatch(/await actor\.rollSkill/);
  });

  it("on the GM's page: waits as long as the player's windows, then takes the die of a player who left; only then rolls one itself", () => {
    const code = body("requestClimbCheck");
    expect(code).toMatch(/timeout: answerWaitMs\(\)/);
    const at = ["checkCards(token.actor, dc)", "queryPlayer(", "cards.total()", "result ??= await handleClimbQuery("].map(s => code.indexOf(s));
    expect(at.every(i => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });
});
