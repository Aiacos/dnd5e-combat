/**
 * Frightened: Disadvantage "while the source of fear is within line of sight" (ATK-71, VIS-52). A source with no token on the frightened
 * creature's scene is not; nor has the creature anything there it may not move closer to.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const sight = { available: true, seen: true, viewed: null };
vi.mock("../module/scripts/adapter/vision/vision.mjs", async original => ({ ...(await original()), isVisionAvailable: () => sight.available,
  canSee: () => sight.seen, tokenOnViewedScene: actor => (actor ? sight.viewed : null) }));
vi.mock("../module/scripts/adapter/engine/facts.mjs", async original => ({ ...(await original()), originItemOf: effect => effect.item }));
const { fearSources, frightenedSourceSeen } = await import("../module/scripts/adapter/effects/conditions.mjs");

const scene = () => ({ tokens: [] });
/** A token of the sheet `id` on this scene. */
const stand = (id, parent) => { const token = { id, actorId: id, actorLink: true, parent }; parent.tokens.push(token); return token; };
const by = id => ({ statuses: new Set(["frightened"]), item: id ? { actor: { id } } : null });
const bearer = (parent, ...effects) => ({ parent, actor: { statuses: new Set(["frightened"]), effects } });

let here, away;
beforeEach(() => {
  Object.assign(sight, { available: true, seen: true, viewed: null });
  [here, away] = [scene(), scene()];
});

describe("the source of the fear has no token on the creature's scene", () => {
  it("gone to another scene, or removed: not in sight, and nothing to keep away from", () => {
    expect(frightenedSourceSeen(bearer(here, by("priest")))).toBe(false);
    sight.viewed = stand("priest", away);   // the scene the GM is viewing
    expect(frightenedSourceSeen(bearer(here, by("priest")))).toBe(false);
    expect(fearSources(bearer(here, by("priest")))).toEqual([]);
  });

  it("the engine's vision out of service: it is not there all the same", () => {
    sight.available = false;
    expect(frightenedSourceSeen(bearer(here, by("priest")))).toBe(false);
  });

  it("opposite: another source is there and seen, or is unknown: the condition applies", () => {
    sight.viewed = stand("ghost", here);
    expect(frightenedSourceSeen(bearer(here, by("priest"), by("ghost")))).toBe(true);
    expect(frightenedSourceSeen(bearer(here, by("priest"), by(null)))).toBe(null);
  });
});

describe("the source is there: as before", () => {
  it("seen, not seen, sight that cannot be told", () => {
    sight.viewed = stand("priest", here);
    const creature = bearer(here, by("priest"));
    expect(frightenedSourceSeen(creature)).toBe(true);
    expect(fearSources(creature)).toEqual([sight.viewed]);
    sight.seen = false;
    expect(frightenedSourceSeen(creature)).toBe(false);
    sight.available = false;
    expect(frightenedSourceSeen(creature)).toBe(null);
  });

  it("the GM is viewing another scene: cannot be told, the condition applies", () => {
    stand("priest", here);
    expect(frightenedSourceSeen(bearer(here, by("priest")))).toBe(null);
  });
});
