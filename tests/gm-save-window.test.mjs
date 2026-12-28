import { describe, it, expect, vi, beforeAll } from "vitest";

/**
 * #363: a saving throw the GM's client rolls, asked first (`rollInWindow`). The real adapter/table/dialogs.mjs runs, with its line of
 * windows and its delay; Foundry, dnd5e's window and the table's hourglass are stood in for.
 */
vi.mock("../module/scripts/adapter/table/awaiting.mjs", async original => ({ ...(await original()), markAwaiting: () => () => {} }));

const actor = { uuid: "Actor.ogre" };
/** dnd5e's roll window: the roll waits until it is answered or closed (no roll then). */
class RollWindow {
  rendered = true;
  config = { subject: actor };
  answer = new Promise(resolve => { this.close = () => resolve(null); });
}

let rollInWindow;
beforeAll(async () => {
  globalThis.game = { user: { isGM: true }, settings: { register() {}, get: (ns, key) => (key === "combatWindowSeconds") ? 5 : false } };
  globalThis.dnd5e = { applications: { dice: { RollConfigurationDialog: RollWindow } } };
  globalThis.foundry = { applications: { instances: new Map() } };
  ({ rollInWindow } = await import("../module/scripts/adapter/table/dialogs.mjs"));
}, 60000);

describe("a saving throw of the GM's creature, asked in its roll window (#363)", () => {
  it("answered in the window: rolled once, as chosen", async () => {
    const roll = vi.fn(async configure => [configure ? "2d20kh" : "1d20"]);
    expect(await rollInWindow(actor, roll)).toEqual(["2d20kh"]);
    expect(roll.mock.calls).toEqual([[true]]);
  });

  it("closed by the GM: rolled without a window, once", async () => {
    const roll = vi.fn(async configure => (configure ? null : ["1d20"]));
    expect(await rollInWindow(actor, roll)).toEqual(["1d20"]);
    expect(roll.mock.calls).toEqual([[true], [false]]);
  });

  it("left unanswered: closed at the end of the delay, then rolled without a window", async () => {
    vi.useFakeTimers();
    try {
      const dialog = new RollWindow();
      foundry.applications.instances.set("roll", dialog);
      const roll = vi.fn(async configure => (configure ? dialog.answer : ["1d20"]));
      const rolled = rollInWindow(actor, roll);
      await vi.advanceTimersByTimeAsync(4900);
      expect(roll.mock.calls).toEqual([[true]]);
      await vi.advanceTimersByTimeAsync(200);
      expect(await rolled).toEqual(["1d20"]);
      expect(roll.mock.calls).toEqual([[true], [false]]);
    } finally { foundry.applications.instances.clear(); vi.useRealTimers(); }
  });

  it("no roll due any more: nothing is rolled", async () => {
    expect(await rollInWindow(actor, () => null)).toBeNull();
  });
});
