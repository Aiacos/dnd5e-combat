/** MOV-173: from out of reach, a player's menu of a locked door is the closed door's (ui/menu-entries-place.mjs). */
import { describe, it, expect, beforeEach, vi } from "vitest";

const reach = { ok: true };
vi.mock("../module/scripts/runtime/movement/door-reach.mjs", () => ({ mayUseDoor: user => user.isGM || reach.ok }));
vi.mock("../module/scripts/runtime/movement/doors.mjs", () => ({ doorState: wall => wall.state, hasLockTries: () => false,
  lockEntriesFor: () => ["key", "pick", "force"].map(method => ({ method, spent: false })),
  ...Object.fromEntries(["setDoorOpen", "setDoorLocked", "pickLock", "forceDoor", "unlockWithKey", "resetLockTries"].map(k => [k, () => {}])) }));
vi.mock("../module/scripts/runtime/engine/actions.mjs", () => ({ moveTo() {}, jumpTo() {}, takeStairs() {} }));
vi.mock("../module/scripts/adapter/movement/movement.mjs", () => ({ stairsDestinations: () => [] }));
vi.mock("../module/scripts/runtime/table/create-on-canvas.mjs", () => ({ createOnCanvasActive: () => false }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ loc: k => k }));

const { doorEntries } = await import("../module/scripts/ui/menu-entries-place.mjs");
const labels = state => doorEntries({ id: "hero" }, { state, document: {} }).map(e => e.label);
const LOCK = ["Serrure.AvecCle", "Menu.Crocheter", "Menu.Forcer"];

describe("a player's menu of a door", () => {
  beforeEach(() => {
    reach.ok = true;
    globalThis.Hooks = { callAll() {} };
    globalThis.game = { user: { isGM: false } };
  });

  it("out of reach: locked and closed offer the same entries, no key, pick nor force", () => {
    reach.ok = false;
    expect(labels("locked")).toEqual(["Menu.Ouvrir"]);
    expect(labels("locked")).toEqual(labels("closed"));
  });

  it("opposite: in reach, the lock's three entries", () => expect(labels("locked")).toEqual(["Menu.Ouvrir", ...LOCK]));

  it("opposite: a GM keeps them from afar", () => {
    reach.ok = false;
    game.user = { isGM: true };
    expect(labels("locked")).toEqual(expect.arrayContaining(LOCK));
  });
});
