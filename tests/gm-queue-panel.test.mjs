import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * §568 (user's request, 2026-11-29): the « GM queue » panel no longer closes itself when the queue empties. It stays open and fades
 * (class `das-queue-empty`, the CSS does the rest) until hovered; a new line brings it back to full opacity. Only the GM closes it.
 */
const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({
  route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler])
}));
const state = { q: null };
const empty = () => ({ mine: [], players: [], blocked: [], count: 0 });
vi.mock("../module/scripts/runtime/table/gm-queue.mjs", () => ({
  GM_QUEUE_HOOK: "test.queue", queue: () => state.q, refreshQueue: () => state.q,
  forceLine: vi.fn(), rollBlocked: vi.fn(), answerLine: vi.fn(), closeLine: vi.fn()
}));
vi.mock("../module/scripts/adapter/table/dialogs.mjs", () => ({ combatWindowSeconds: () => 10, windowsUnlimited: () => true }));
vi.mock("../module/scripts/ui/group-roll-tracker.mjs", () => ({ openTracker: vi.fn() }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ loc: key => key, esc: s => String(s ?? "") }));

/** A stand-in for ApplicationV2: render() runs _renderHTML and _onRender on a fake element, close() unregisters. */
const instances = new Map();
class FakeApp {
  constructor() {
    this.options = this.constructor.DEFAULT_OPTIONS;
    this.closed = 0;
    this.renders = 0;
  }
  async render() {
    this.renders += 1;
    const isFirstRender = !this.element;
    if ( isFirstRender ) {
      const classes = new Set();
      this.element = { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: c => classes.has(c) },
        querySelectorAll: () => [] };
      instances.set(this.options.id, this);
    }
    this.html = await this._renderHTML();
    this._onRender({}, { isFirstRender });
    return this;
  }
  async close() {
    this.closed += 1;
    instances.delete(this.options.id);
    this._onClose();
  }
}

const { registerPlayerWaitsUI, openPlayerWaits, EMPTY_CLASS } = await import("../module/scripts/ui/player-waits.mjs");

const fire = (hook, ...args) => { for ( const handler of routes.get(hook) ?? [] ) handler(...args); };
const settle = (ms=0) => new Promise(r => setTimeout(r, ms));
const line = { id: "l1", userName: "Bramo", actor: null, since: Date.now(), kind: "save", label: "Dex save" };

beforeEach(() => {
  routes.clear();
  instances.clear();
  state.q = empty();
  globalThis.game = { user: { isGM: true } };
  globalThis.document = { querySelector: () => null };
  globalThis.fromUuidSync = () => null;
  globalThis.foundry = { applications: { instances, api: { ApplicationV2: FakeApp } } };
  registerPlayerWaitsUI();
});
afterEach(() => {
  for ( const app of instances.values() ) app._onClose?.();
  delete globalThis.game; delete globalThis.document; delete globalThis.fromUuidSync; delete globalThis.foundry;
});

describe("§568 GM queue panel — stays open when empty, faded", () => {
  it("opened by hand on an empty queue: open, then faded a moment later (so the CSS transition runs), says there is nothing", async () => {
    const app = openPlayerWaits();
    await settle();
    expect(instances.get("das-player-waits")).toBe(app);
    expect(app.element.classList.contains(EMPTY_CLASS)).toBe(false);
    await settle(80);
    expect(app.element.classList.contains(EMPTY_CLASS)).toBe(true);
    expect(app.html).toContain("Attente.Aucune");
  });

  it("a line arrives: full opacity; the queue empties: the panel stays open and fades again", async () => {
    const app = openPlayerWaits();
    await settle(80);
    state.q = { ...empty(), players: [line], count: 1 };
    fire("test.queue", state.q);
    await settle();
    expect(app.element.classList.contains(EMPTY_CLASS)).toBe(false);
    state.q = empty();
    fire("test.queue", state.q);
    await settle();
    expect(app.closed).toBe(0);
    expect(instances.has("das-player-waits")).toBe(true);
    expect(app.element.classList.contains(EMPTY_CLASS)).toBe(true);
  });

  it("the GM can still close it by hand", async () => {
    const app = openPlayerWaits();
    await settle();
    await app.close();
    expect(instances.has("das-player-waits")).toBe(false);
  });
});

describe("GM queue panel — a requested roll can be closed (Fanarie, 2026-12-06)", () => {
  it("a requested-roll line carries a « Close » button aimed at its line; a single player's line does not", async () => {
    const group = { id: "group:card1", source: "group", groupRoll: "card1", label: "Athletics", count: 1, actors: ["Actor.a"], since: Date.now(), userName: "" };
    state.q = { ...empty(), players: [group, line], count: 2 };
    const app = openPlayerWaits();
    await settle();
    expect(app.html).toContain('data-action="closeRequest" data-id="group:card1"');
    expect(app.html).toContain("JetGroupe.Clore.Bouton");
    expect(app.html.match(/data-action="closeRequest"/g)).toHaveLength(1);
    expect(typeof app.options.actions.closeRequest).toBe("function");
  });
});
