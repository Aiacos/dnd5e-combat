/** The launcher's safety net for windows a scenario leaves open: tools/lib/leftover-windows.mjs. */
import { describe, it, expect } from "vitest";
import { closeLeftoverWindows } from "../tools/lib/leftover-windows.mjs";

/** A GM client with open windows; `onClose(id, gm)` plays what closing one triggers. */
function client(open, onClose = () => {}) {
  const gm = { open: [...open], closed: [], lines: [], waits: 0 };
  gm.run = (known = [], extra = {}) => closeLeftoverWindows({
    known: new Set(known),
    list: async () => [...gm.open],
    close: async id => { gm.open = gm.open.filter(w => w.id !== id); gm.closed.push(id); onClose(id, gm); },
    sleep: async () => { gm.waits++; },
    log: line => gm.lines.push(line),
    ...extra
  });
  return gm;
}

const win = (id, title = id) => ({ id, title });

describe("scenario launcher: windows left open", () => {
  it("nothing left: nothing closed, no wait, no line", async () => {
    const gm = client([win("a")]);
    expect(await gm.run(["a"])).toEqual({ left: [], remaining: [] });
    expect([gm.closed, gm.lines, gm.waits]).toEqual([[], [], 0]);
  });

  it("closes what the scenario left, not what was open before it, and waits for what follows", async () => {
    const gm = client([win("gm-sheet"), win("order", "Command")]);
    expect(await gm.run(["gm-sheet"])).toEqual({ left: ["Command"], remaining: [] });
    expect(gm.closed).toEqual(["order"]);
    expect(gm.open.map(w => w.id)).toEqual(["gm-sheet"]);
    expect(gm.waits).toBe(3);   // after the close, then two quiet listings
    expect(gm.lines).toEqual(["    ⚠ window(s) left open by the scenario: Command — closed before the restore"]);
  });

  it("closes a window that only comes after the first one is closed", async () => {
    let queued = true;
    const gm = client([win("first")], (id, c) => { if ( queued ) { queued = false; c.open.push(win("second")); } });
    expect((await gm.run()).left).toEqual(["first", "second"]);
    expect(gm.closed).toEqual(["first", "second"]);
  });

  it("gives up on windows that keep coming, and says which are still open", async () => {
    let n = 0;
    const gm = client([win("w0")], (id, c) => c.open.push(win(`w${++n}`)));
    const out = await gm.run([], { rounds: 3 });
    expect(out.left).toEqual(["w0", "w1", "w2"]);
    expect(out.remaining).toEqual(["w3"]);
    expect(gm.lines.at(-1)).toContain("still open after closing: w3");
  });

  it("a window that will not close is reported, the others are still closed", async () => {
    const gm = client([win("stuck"), win("ok")]);
    const out = await gm.run([], { rounds: 2, close: async id => {
      if ( id === "stuck" ) throw new Error("no answer");
      gm.open = gm.open.filter(w => w.id !== id);
    } });
    expect(out.remaining).toEqual(["stuck"]);
    expect(gm.lines.some(l => l.includes("« stuck » not closed: no answer"))).toBe(true);
  });

  it("`keep` (interactive or diagnostic scenario): reports, closes nothing", async () => {
    const gm = client([win("report", "World diagnostic")]);
    expect(await gm.run([], { keep: true })).toEqual({ left: ["World diagnostic"], remaining: ["World diagnostic"] });
    expect(gm.closed).toEqual([]);
    expect(gm.lines).toEqual(["    ⚠ window(s) left open by the scenario: World diagnostic"]);
  });
});
