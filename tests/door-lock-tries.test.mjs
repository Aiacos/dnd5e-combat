/** The attempts noted on a lock are erased with the core's V14 operator: the « -= » key is deprecated (a warning at each lock opened or set). */
import { describe, it, expect, beforeAll, vi } from "vitest";
import { readFileSync } from "node:fs";

class ForcedDeletion {}

describe("the attempts noted on a lock", () => {
  let setDoorLocked;
  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false }, data: { operators: { ForcedDeletion } } };
    globalThis.CONST = { ...globalThis.CONST, WALL_DOOR_STATES: { CLOSED: 0, OPEN: 1, LOCKED: 2 } };
    globalThis.CONFIG ??= { queries: {}, DND5E: {} };
    globalThis.game = { settings: { get: () => undefined }, modules: { get: () => null }, user: { isGM: true }, users: {}, i18n: { lang: "en", localize: k => k } };
    ({ setDoorLocked } = await import("../module/scripts/runtime/movement/doors.mjs"));
  });

  it.each([[true, 2], [false, 0]])("locked %s: state and attempts in one write, no « -= » key", async (locked, ds) => {
    const update = vi.fn();
    await setDoorLocked({ document: { ds: locked ? 0 : 2, door: 1, update } }, locked);
    const changes = update.mock.calls[0][0];
    expect(changes.ds).toBe(ds);
    expect(changes["flags.dnd5e-combat.lockTries"]).toBeInstanceOf(ForcedDeletion);
    expect(Object.keys(changes).some(key => key.includes("-="))).toBe(false);
  });

  it("nowhere else in the doors' code", () => {
    expect(readFileSync("module/scripts/runtime/movement/doors.mjs", "utf8")).not.toMatch(/\.-=/);
  });
});
