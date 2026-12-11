/**
 * Vision spec (prive/specs/VISION.md) VIS-125: the combat launch (runtime/turn/combat-launch.mjs `launchCandidates`) finds the creatures the
 * players' tokens see or locate (`canLocate`), never a Hidden one, even when a locating sense knows its square (§535). The real `canLocate`
 * runs; the senses, the cone, the plane and who is Hidden are mocked: every observer has a locating sense that reaches every creature.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";

vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: () => {} }));
vi.mock("../module/scripts/adapter/vision/senses.mjs", async orig => ({ ...await orig(), sensedBy: () => "locate" }));
vi.mock("../module/scripts/adapter/vision/cone.mjs", async orig => ({ ...await orig(), outsideCone: () => false }));
vi.mock("../module/scripts/adapter/vision/plane.mjs", async orig => ({ ...await orig(), perceivesPlane: () => true }));
vi.mock("../module/scripts/adapter/vision/stealth.mjs", async orig => ({ ...await orig(), hiddenFrom: (o, t) => !!t.sneaking }));
vi.mock("../module/scripts/adapter/summons/summons.mjs", async orig => ({ ...await orig(), summonItemOf: () => null }));
vi.mock("../module/scripts/adapter/support/token-art.mjs", () => ({ tokenArt: () => "" }));

let launchCandidates;
beforeAll(async () => {
  await import("../module/scripts/adapter/content/content.mjs");   // import order of the adapters' circular imports
  ({ launchCandidates } = await import("../module/scripts/runtime/turn/combat-launch.mjs"));
});
beforeEach(() => {
  globalThis.game = { users: [], settings: { get: () => { throw new Error("not registered"); } } };
  globalThis.canvas = { ready: true, level: null };
});
afterEach(() => { delete globalThis.game; delete globalThis.canvas; });

let n = 0;
/** A creature token: `player` (owned by a player), `sneaking` (Hidden from the players). */
const token = (scene, { player=false, sneaking=false }={}) => {
  const t = { id: `t${++n}`, uuid: `Token.t${n}`, name: `t${n}`, parent: scene, hidden: false, level: null, actorLink: true, actorId: `a${n}`,
    object: {}, sneaking, getFlag: () => undefined, texture: { src: "" },
    actor: { id: `a${n}`, type: player ? "character" : "npc", hasPlayerOwner: player, statuses: new Set(), getFlag: () => undefined,
      system: { attributes: { hp: { value: 5, max: 5 } } }, testUserPermission: () => false } };
  scene.tokens.push(t);
  return t;
};

describe("VIS-125 — the combat launch finds what the players see or locate, never a Hidden creature", () => {
  it("a creature a player's locating sense reaches is found; a Hidden one in the same place is not", () => {
    const scene = { tokens: [] };
    token(scene, { player: true });
    const located = token(scene);
    const hidden = token(scene, { sneaking: true });
    const { seen, rest } = launchCandidates(scene);
    expect(seen.map(e => e.id)).toEqual([located.id]);
    expect(rest.map(e => e.id)).toContain(hidden.id);
  });

  it("with no player creature on the scene, nothing is found", () => {
    const scene = { tokens: [] };
    token(scene);
    expect(launchCandidates(scene).seen).toEqual([]);
  });
});
