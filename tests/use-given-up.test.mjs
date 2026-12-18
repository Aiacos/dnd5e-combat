import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

/**
 * #418: in combat, a use given up from its own window frees its creature at once, even while an unrelated window stays open on this
 * client. The real use lifecycle, use lock and turn listeners run here; only Foundry, the router and the window's answer are stood in
 * for. The window is the « which base action » question of the turn (§65) — the legality window itself: scenario
 * `issue-418-foreign-window`.
 */
const routes = {};
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, fn) => { (routes[hook] ??= []).push(fn); } }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", async original => ({ ...(await original()), combatantFor: () => ({ id: "c" }) }));
vi.mock("../module/scripts/adapter/turn/limits.mjs", async original => ({ ...(await original()), applyLowestSlot: () => true }));
vi.mock("../module/scripts/adapter/turn/basics.mjs", async original => ({ ...(await original()),
  basicChoiceOf: activity => activity.item.choices ?? null }));

/** The windows this client opened: the test answers them by hand. */
const opened = [];
class DialogV2 {
  rendered = true;
  static wait(config) { return new Promise(resolve => opened.push({ title: config.window.title, answer: resolve })); }
}
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

let lifecycle;
let n = 0;

beforeAll(async () => {
  const instances = new Map([["foreign", new DialogV2()]]);   // open during the whole file
  globalThis.foundry = { applications: { api: { DialogV2 }, instances }, utils: { randomID: () => `id${++n}` } };
  globalThis.game = { user: { id: "gm" }, settings: { register() {}, get: () => undefined }, i18n: { localize: k => k, format: k => k } };
  globalThis.ui = { notifications: { info() {} } };
  globalThis.canvas = null;
  globalThis.CONFIG = { queries: {} };
  globalThis.Hooks = { callAll: (hook, ...args) => { for ( const fn of routes[hook] ?? [] ) fn(...args); } };
  lifecycle = await import("../module/scripts/runtime/engine/lifecycle.mjs");
  lifecycle.registerLifecycle();
  (await import("../module/scripts/runtime/turn/use-lock.mjs")).registerUseLock();
  (await import("../module/scripts/runtime/turn/turn.mjs")).registerTurn();
}, 60000);
beforeEach(() => { opened.length = 0; });

/** An activity whose `use` goes through the registered listeners, as dnd5e does: the first `false` suspends it. */
function choiceActivity(actor, name) {
  const activity = { uuid: `${actor.uuid}.${name}`, type: "utility", actor, item: { name, type: "feat", uuid: name, choices: ["disengage", "hide"] } };
  activity.use = async (usage={}, dialog={}, message={}) => {
    for ( const fn of routes["dnd5e.preUseActivity"] ) if ( fn(activity, usage, dialog, message) === false ) return undefined;
    return { message: null };
  };
  return activity;
}

describe("#418: a use given up from its window while an unrelated window is open", () => {
  it("the creature is free at once: no use stays open, its next use is asked about without waiting", async () => {
    const goblin = { uuid: "Actor.goblin", name: "Goblin" };
    await choiceActivity(goblin, "Nimble Escape").use();
    expect(opened.map(w => w.title)).toEqual(["Nimble Escape"]);
    opened[0].answer(null);
    await settle();
    expect(lifecycle.openUsages()).toEqual([]);
    await choiceActivity(goblin, "Other feature").use();
    await settle();
    expect(opened.map(w => w.title)).toEqual(["Nimble Escape", "Other feature"]);
  });

  it("opposite: while its own window is open, a second use of the creature still waits", async () => {
    const orc = { uuid: "Actor.orc", name: "Orc" };
    await choiceActivity(orc, "Nimble Escape").use();
    await choiceActivity(orc, "Other feature").use();
    await settle();
    expect(opened.map(w => w.title)).toEqual(["Nimble Escape"]);
    opened[0].answer(null);                              // given up: the other use that waited is asked about now
    await settle();
    expect(opened.map(w => w.title)).toEqual(["Nimble Escape", "Other feature"]);
  });
});
