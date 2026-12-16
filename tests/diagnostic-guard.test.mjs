import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * §729: the guard's own failures never stop the pass. The root is a fake world item whose reading (`toObject`) can be made to fail;
 * backup.mjs and shared.mjs are mocked, the summary and comparison are the real pure rules.
 */
const item = { documentName: "Item", data: { name: "Rope", type: "loot", folder: null, ownership: { default: 0 }, system: { quantity: 5 } } };
let fails = 0;   // how many readings of the root throw from now on
const doc = { documentName: "Item", toObject: () => {
  if ( fails > 0 ) { fails--; throw new Error("unreadable"); }
  return structuredClone(item.data);
} };
const restoreRoot = vi.fn(async ({ data }) => { item.data = structuredClone(data); });

async function load({ failingKey=null }={}) {
  vi.resetModules();
  vi.doMock("../module/scripts/runtime/diagnostic/backup.mjs", () => ({
    rootDocument: () => doc, snapshot: () => ({ data: doc.toObject() }), restoreRoot
  }));
  vi.doMock("../module/scripts/runtime/shared.mjs", () => ({
    esc: t => t, log: () => {},
    loc: (key, data) => { if ( key.endsWith(failingKey) ) throw new Error("no text"); return `${key}${data ? ` ${JSON.stringify(data)}` : ""}`; }
  }));
  return (await import("../module/scripts/runtime/diagnostic/guard.mjs")).repairGuarded;
}
const backup = { name: "the backup" };
const task = apply => ({ id: "t.1", check: "test", root: { type: "Item", uuid: "Item.rope", name: "Rope" }, apply: vi.fn(apply) });
const lower = async () => { item.data.system.quantity = 1; return "done"; };

describe("repairGuarded — the guard's own failures", () => {
  afterEach(() => {
    fails = 0; restoreRoot.mockClear(); vi.restoreAllMocks();
    item.data.system.quantity = 5;
    vi.doUnmock("../module/scripts/runtime/diagnostic/backup.mjs"); vi.doUnmock("../module/scripts/runtime/shared.mjs");
  });
  const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});

  it("a sheet unreadable before: the task is not run, it fails with a plain sentence", async () => {
    const repairGuarded = await load(); quiet();
    fails = 2;   // the copy and the summary
    const t = task(lower);
    const r = await repairGuarded(t, {}, backup);
    expect(t.apply).not.toHaveBeenCalled();
    expect(r).toMatchObject({ ok: false, guard: { unreadable: true } });
    expect(r.line).toContain("Diagnostic.Guard.Unread");
    expect(item.data.system.quantity).toBe(5);
  });

  it("a sheet unreadable after: put back from the copy, failed with a plain sentence", async () => {
    const repairGuarded = await load(); quiet();
    const r = await repairGuarded(task(async () => { await lower(); fails = 1; return "done"; }), {}, backup);
    expect(restoreRoot).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ ok: false, guard: { restored: true, unreadable: true } });
    expect(r.line).toContain("Diagnostic.Guard.Unchecked");
    expect(item.data.system.quantity).toBe(5);
  });

  it("still unreadable after the put-back: says so and names the backup", async () => {
    const repairGuarded = await load(); quiet();
    const r = await repairGuarded(task(async () => { await lower(); fails = 2; return "done"; }), {}, backup);
    expect(r).toMatchObject({ ok: false, guard: { restored: false } });
    expect(r.line).toContain("Diagnostic.Guard.UncheckedNotPutBack");
    expect(r.line).toContain("the backup");
  });

  it("a loss whose words cannot be written is still reported, by its kind and name", async () => {
    const repairGuarded = await load({ failingKey: "Guard.Quantity" }); quiet();
    const r = await repairGuarded(task(lower), {}, backup);
    expect(r.guard.losses).toEqual(["quantity: Rope"]);
    expect(item.data.system.quantity).toBe(5);
  });

  it("a task that vanished: not a failure when nothing was lost, the guard acts when something was", async () => {
    const repairGuarded = await load(); quiet();
    const vanish = () => Object.assign(new Error("gone"), { vanished: true });
    const calm = await repairGuarded(task(async () => { throw vanish(); }), {}, backup);
    expect(calm).toEqual(expect.objectContaining({ ok: true, line: "Diagnostic.ReparationDisparu" }));
    const lossy = await repairGuarded(task(async () => { await lower(); throw vanish(); }), {}, backup);
    expect(lossy).toMatchObject({ ok: false, guard: { restored: true } });
    expect(lossy.line).not.toContain("ReparationEchec");
    expect(item.data.system.quantity).toBe(5);
  });
});
