import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { deadIconFields, deadIconUpdate, DEAD_ICON_MODES } from "../module/scripts/core/health/dead-icon.mjs";

// DAM-155 / DAM-156: the dead creatures' skull, big / small / none.
const SHOW = { NEVER: 0, CONDITIONAL: 1, ALWAYS: 2 };

describe("deadIconFields / deadIconUpdate", () => {
  it("knows three modes, big first", () => {
    expect(DEAD_ICON_MODES).toEqual(["big", "small", "none"]);
  });

  it("big is the overlay, small a plain icon, none hidden", () => {
    expect(deadIconFields("big")).toEqual({ overlay: true, hidden: false });
    expect(deadIconFields("small")).toEqual({ overlay: false, hidden: false });
    expect(deadIconFields("none")).toEqual({ overlay: false, hidden: true });
    expect(deadIconFields("odd")).toEqual({ overlay: true, hidden: false });
  });

  it("an effect that already matches needs nothing", () => {
    expect(deadIconUpdate("big", { overlay: true, showIcon: SHOW.ALWAYS }, SHOW)).toBeNull();
    expect(deadIconUpdate("small", { overlay: false, showIcon: SHOW.ALWAYS }, SHOW)).toBeNull();
    expect(deadIconUpdate("none", { overlay: false, showIcon: SHOW.NEVER }, SHOW)).toBeNull();
  });

  it("moves an existing dead effect from one mode to another, both ways", () => {
    expect(deadIconUpdate("small", { overlay: true, showIcon: SHOW.ALWAYS }, SHOW)).toEqual({ "flags.core.overlay": false, showIcon: 2 });
    expect(deadIconUpdate("none", { overlay: true, showIcon: SHOW.ALWAYS }, SHOW)).toEqual({ "flags.core.overlay": false, showIcon: 0 });
    expect(deadIconUpdate("big", { overlay: false, showIcon: SHOW.NEVER }, SHOW)).toEqual({ "flags.core.overlay": true, showIcon: 2 });
  });
});

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, handler) }));
let executor = true;
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, isExecutor: () => executor }));
const { registerDeadIcon, DEAD_ICON } = await import("../module/scripts/runtime/health/dead-icon.mjs");

describe("runtime", () => {
  const settings = new Map();
  let registered;
  const effect = (statuses, { overlay=false, showIcon=SHOW.ALWAYS }={}) => ({
    id: "e" + Math.random().toString(36).slice(2, 8), statuses: new Set(statuses), showIcon,
    getFlag: (scope, key) => (overlay && scope === "core" && key === "overlay"),
    updates: [], updateSource(changes) { this.updates.push(changes); }
  });
  const actor = (effects) => ({ effects, written: [], async updateEmbeddedDocuments(type, list) { this.written.push(...list); } });

  beforeEach(() => {
    routes.clear(); executor = true; settings.clear();
    globalThis.CONST = { ACTIVE_EFFECT_SHOW_ICON: SHOW };
    globalThis.game = { actors: [], scenes: [], settings: {
      register: (scope, key, data) => { registered = data; settings.set(key, data.default); },
      get: (scope, key) => settings.get(key)
    } };
    registerDeadIcon();
  });
  afterEach(() => { delete globalThis.game; delete globalThis.CONST; });

  it("is a world choice, big by default", () => {
    expect(registered).toMatchObject({ scope: "world", config: true, default: "big" });
    expect(Object.keys(registered.choices)).toEqual(["big", "small", "none"]);
  });

  it("big leaves a new dead effect as its writer made it", () => {
    const dead = effect(["dead"], { overlay: true });
    routes.get("preCreateActiveEffect")(dead);
    expect(dead.updates).toEqual([]);
  });

  it("small drops the overlay of a new dead effect, whoever wrote it", () => {
    settings.set(DEAD_ICON, "small");
    const dead = effect(["dead"], { overlay: true });
    routes.get("preCreateActiveEffect")(dead);
    expect(dead.updates).toEqual([{ "flags.core.overlay": false }]);
  });

  it("none also hides the icon", () => {
    settings.set(DEAD_ICON, "none");
    const dead = effect(["dead"], { overlay: true });
    routes.get("preCreateActiveEffect")(dead);
    expect(dead.updates).toEqual([{ "flags.core.overlay": false, showIcon: SHOW.NEVER }]);
  });

  it("another status keeps its overlay", () => {
    settings.set(DEAD_ICON, "none");
    const other = effect(["prone"], { overlay: true });
    routes.get("preCreateActiveEffect")(other);
    expect(other.updates).toEqual([]);
  });

  it("changing the setting puts the dead already there back on the new choice (world actors and unlinked tokens)", async () => {
    const linked = actor([effect(["dead"], { overlay: true }), effect(["prone"], { overlay: true })]);
    const loose = actor([effect(["dead"], { overlay: true })]);
    const linkedToken = { actorLink: true, actor: linked };
    game.actors = [linked];
    game.scenes = [{ tokens: [linkedToken, { actorLink: false, actor: loose }] }];
    settings.set(DEAD_ICON, "small");
    await registered.onChange();
    expect(linked.written).toEqual([{ _id: linked.effects[0].id, "flags.core.overlay": false, showIcon: SHOW.ALWAYS }]);
    expect(loose.written).toHaveLength(1);
  });

  it("only the active GM re-applies", async () => {
    const a = actor([effect(["dead"], { overlay: true })]);
    game.actors = [a];
    settings.set(DEAD_ICON, "none");
    executor = false;
    await registered.onChange();
    expect(a.written).toEqual([]);
  });
});
