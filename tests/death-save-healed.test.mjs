/**
 * #363: a Death Saving Throw whose roll window was open while the creature was healed. dnd5e reads the Hit Points before its window only;
 * the engine answers `false` to `dnd5e.rollDeathSaveV2`, which keeps dnd5e from writing the result. The hook runs on the client that
 * rolled: the GM's or the player's.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import { deathSaveCounts } from "../module/scripts/core/health/death.mjs";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", async orig => ({ ...(await orig()), route: (hook, handler, options) => routes.set(hook, { handler, options }) }));

let rolled;
beforeAll(async () => {
  globalThis.CONFIG = { queries: {} };
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { registerDeath } = await import("../module/scripts/runtime/health/death.mjs");
  registerDeath();
  rolled = routes.get("dnd5e.rollDeathSaveV2");
}, 60000);

const creature = hp => ({ name: "Fighter", system: { attributes: { hp: { value: hp } } } });

describe("a Death Saving Throw answered after a healing", () => {
  it("the result counts at 0 Hit Points only", () => {
    expect(deathSaveCounts({ hp: 0 })).toBe(true);
    expect(deathSaveCounts({ hp: 1 })).toBe(false);
    expect(deathSaveCounts({ hp: 9 })).toBe(false);
  });

  it("healed meanwhile: dnd5e is told not to write the result, whatever the outcome", () => {
    expect(rolled.options.cancellable).toBe(true);
    for ( const outcome of [null, "revive", "stable", "death"] ) expect(rolled.handler([], { outcome, subject: creature(9) })).toBe(false);
  });

  it("opposite: still at 0 Hit Points, dnd5e writes it", async () => {
    for ( const outcome of [null, "revive"] ) {
      const answer = rolled.handler([], { outcome, subject: creature(0) });
      expect(answer).not.toBe(false);
      expect(await answer).toBeNull();
    }
  });
});
