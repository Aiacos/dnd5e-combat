/**
 * #540: two reactions on approach due on the same square. The first one moves the creature away: the second creature is asked only if the
 * mover is still within its distance (`handleOpportunityQuery`, runtime/engine/reactions.mjs).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const world = vi.hoisted(() => ({ asked: [], push: 0 }));
vi.mock("../module/scripts/adapter/engine/reactions.mjs", async importOriginal => ({ ...(await importOriginal()),
  approachReactionsOf: () => [{ distance: 5, units: "ft", option: { name: "Repel" } }],
  reactionState: () => ({ reactionAvailable: true }),
  askReaction: async actor => { world.asked.push(actor.name); if ( world.asked.length === 1 ) world.mover._source.x += world.push; return null; }
}));
vi.mock("../module/scripts/adapter/turn/turn.mjs", async importOriginal => ({ ...(await importOriginal()),
  distanceBetween: (a, b) => ({ value: Math.abs(a._source.x - b._source.x) / 20 }) }));
vi.mock("../module/scripts/adapter/movement/units.mjs", async importOriginal => ({ ...(await importOriginal()), readUnitFactors: () => ({}), lengthIn: n => n }));
const { resolveOpportunity } = await import("../module/scripts/runtime/engine/reactions.mjs");

describe("two reactions on the same square", () => {
  const scene = { grid: { units: "ft" } };
  const at = (name, x) => ({ name, uuid: name, parent: scene, _source: { x, y: 0 }, actor: { uuid: `Actor.${name}`, name, system: { attributes: { hp: { value: 10 } } } } });
  let saved, tokens;
  beforeEach(() => {
    saved = { game: globalThis.game, fromUuid: globalThis.fromUuid };
    world.asked = [];
    world.mover = at("mover", 100);
    tokens = { mover: world.mover, left: at("left", 0), right: at("right", 200) };
    globalThis.game = { ...saved.game, users: { activeGM: { isSelf: true } } };
    globalThis.fromUuid = async uuid => tokens[uuid] ?? null;
  });
  afterEach(() => { Object.assign(globalThis, saved); });
  const play = push => { world.push = push; return resolveOpportunity(world.mover, ["left", "right"].map(token => ({ token, approach: true, at: 1 }))); };

  it("moved out of the second one's distance: it is not asked", async () => {
    expect(await play(-300)).toBe(true);
    expect(world.asked).toEqual(["left"]);
  });
  it("opposites: not moved, or moved and still within it: both", async () => {
    await play(0);
    expect(world.asked).toEqual(["left", "right"]);
    world.asked = []; world.mover._source.x = 100;
    await play(100);
    expect(world.asked).toEqual(["left", "right"]);
  });
});
