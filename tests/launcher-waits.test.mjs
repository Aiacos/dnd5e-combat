/** Condition waits of the bench scenarios (tools/lib/waits.mjs). */
import { describe, it, expect } from "vitest";
import { CANVAS_READY_SCRIPT, QUIET_SCRIPT, TOKENS_DRAWN_SCRIPT, unmet, waitUntil } from "../tools/lib/waits.mjs";

/** A fake clock: `sleep` advances it, nothing really waits. */
function clock() {
  let t = 0;
  const slept = [];
  return { now: () => t, sleep: async ms => { slept.push(ms); t += ms; }, slept };
}

describe("waitUntil", () => {
  it("returns at once when the condition already holds", async () => {
    const c = clock();
    expect(await waitUntil(() => true, { ceilingMs: 2500, ...c })).toMatchObject({ met: true, waitedMs: 0 });
    expect(c.slept).toEqual([]);
  });
  it("polls until the condition holds", async () => {
    let n = 0;
    expect(await waitUntil(() => ++n >= 3, { ceilingMs: 2500, stepMs: 200, ...clock() })).toMatchObject({ met: true, waitedMs: 400 });
  });
  it("never waits past the ceiling, and says the condition did not hold", async () => {
    const c = clock();
    const r = await waitUntil(() => false, { ceilingMs: 500, stepMs: 200, ...c });
    expect(r).toMatchObject({ met: false, waitedMs: 500 });
    expect(c.slept).toEqual([200, 200, 100]);
  });
  it("a check that throws counts as not yet", async () => {
    let n = 0;
    const r = await waitUntil(() => { if ( ++n < 2 ) throw new Error("connector busy"); return "ok"; }, { ceilingMs: 1000, stepMs: 150, ...clock() });
    expect(r).toMatchObject({ met: true, value: "ok", waitedMs: 150, error: null });
  });
  it("a wait that runs out names what it waited for, with the last error", async () => {
    const r = await waitUntil(() => { throw new Error("connector busy"); }, { ceilingMs: 1000, stepMs: 500, ...clock() });
    expect(unmet("the Bandit is Prone", r)).toBe("waited 1.0 s in vain for: the Bandit is Prone (last error: connector busy)");
  });
});

/** QUIET_SCRIPT run in a fake page: a clock moved by its own timers, hooks fired by `events` (`[ms, hook, document]`). */
async function quietIn(events, args={}, before=[]) {
  let t = 0;
  const hooks = {}, queue = [];
  const fire = ([, name, doc]) => (hooks[name] ?? []).forEach(fn => fn(doc));
  const pass = to => { while ( queue.length && (queue[0][0] <= to) ) { t = queue[0][0]; fire(queue.shift()); } t = to; };
  const page = { args: { quietMs: 700, moveMs: 1200, maxMs: 8000, ...args }, performance: { now: () => t }, Hooks: { on: (n, fn) => (hooks[n] ??= []).push(fn) },
    setTimeout: (fn, ms) => { pass(t + ms); fn(); }, globalThis: {} };
  const run = new (Object.getPrototypeOf(async () => {}).constructor)(...Object.keys(page), QUIET_SCRIPT);
  const call = () => run(...Object.values(page));
  await call();                       // puts the watcher in the page
  t = 100000; for ( const e of before ) fire(e);
  queue.push(...events.map(([ms, ...rest]) => [t + ms, ...rest]));
  const r = await call();
  return { ...r, waited: Math.round(t - 100000) };
}

describe("QUIET_SCRIPT", () => {
  it("nothing written for a while: no wait at all", async () => {
    expect(await quietIn([])).toEqual({ quiet: true, waited: 0 });
  });
  it("a write restarts the count", async () => {
    const r = await quietIn([[500, "updateActor", { name: "Bandit" }]], {}, [[0, "updateActor", {}]]);
    expect(r.quiet).toBe(true);
    expect(r.waited).toBeGreaterThanOrEqual(1200);
  });
  it("a token movement asks for more than one second", async () => {
    expect((await quietIn([], {}, [[0, "moveToken", {}]])).waited).toBeGreaterThanOrEqual(1200);
  });
  it("a resolution under way holds the wait until it is done", async () => {
    const message = step => ({ id: "m", flags: { "dnd5e-combat": { resolution: { step } } } });
    const r = await quietIn([[3000, "updateChatMessage", message("done")]], {}, [[0, "createChatMessage", message("damage")]]);
    expect(r.quiet).toBe(true);
    expect(r.waited).toBeGreaterThanOrEqual(3700);
  });
  it("a resolution nobody advances waits for a click: let go after 4 s", async () => {
    const r = await quietIn([], {}, [[0, "createChatMessage", { id: "m", flags: { "dnd5e-combat": { resolution: { step: "attack" } } } }]]);
    expect(r.quiet).toBe(true);
    expect(r.waited).toBeLessThan(4500);
  });
  it("writes that never stop: given up at the ceiling, the last one named", async () => {
    const steady = Array.from({ length: 40 }, (_, i) => [(i + 1) * 300, "updateToken", { name: "Zombi" }]);
    const r = await quietIn(steady, { maxMs: 5000 }, [[0, "updateToken", { name: "Zombi" }]]);
    expect(r).toMatchObject({ quiet: false, last: "updateToken Zombi" });
  });
});

describe("CANVAS_READY_SCRIPT", () => {
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
  /** A scene whose documents are `viewed` or not (other levels), with so many objects drawn. */
  const ready = ({ tokens, regions, drawnTokens, drawnRegions }) => {
    const docs = list => Object.assign(list.map(viewed => ({ viewed })), { size: list.length });
    const canvas = { ready: true, loading: false, scene: { id: "s", tokens: docs(tokens), regions: docs(regions) },
      tokens: { placeables: Array(drawnTokens) }, regions: { placeables: Array(drawnRegions) } };
    return new AsyncFunction("args", "canvas", "requestAnimationFrame", CANVAS_READY_SCRIPT)({ sceneId: "s" }, canvas, fn => fn());
  };
  it("a scene with levels is ready once the level shown is drawn (Restored Keep)", async () => {
    expect(await ready({ tokens: [true, false], regions: [true, true, false], drawnTokens: 1, drawnRegions: 2 })).toBe(true);
  });
  it("an object of the level shown is still missing: not ready", async () => {
    expect(await ready({ tokens: [true, true], regions: [], drawnTokens: 1, drawnRegions: 0 })).toBe(false);
    expect(await ready({ tokens: [true], regions: [true, true, false], drawnTokens: 1, drawnRegions: 1 })).toBe(false);
  });
});

it("the page scripts parse", () => {
  for ( const code of [CANVAS_READY_SCRIPT, TOKENS_DRAWN_SCRIPT, QUIET_SCRIPT] ) expect(() => new (Object.getPrototypeOf(async () => {}).constructor)("args", code)).not.toThrow();
});
