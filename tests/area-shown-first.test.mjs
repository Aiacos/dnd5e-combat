/**
 * #532: an area on its user (Arms of Hadar, Spirit Guardians) shown where it will be before the use is paid (setting `selfAreaShown`,
 * off by default). The listener of `dnd5e.preUseActivity` is driven through a mocked router; the core's placement is a stand-in.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { showsFirst } from "../module/scripts/core/areas/placed-first.mjs";

const ID = "dnd5e-combat";
const routes = new Map();
const relaunch = vi.fn(async () => true);
const frames = { start: vi.fn(), stop: vi.fn() };
const world = { area: null, teleport: null, summon: null };
vi.mock("../module/scripts/runtime/router.mjs", async orig => ({ ...(await orig()), route: (hook, handler, options) => routes.set(hook, { handler, options }) }));
vi.mock("../module/scripts/runtime/engine/relaunch.mjs", () => ({ relaunchUse: relaunch }));
vi.mock("../module/scripts/ui/area-aim-frames.mjs", async orig => ({ ...(await orig()), startAimFrames: frames.start, stopAimFrames: frames.stop }));
vi.mock("../module/scripts/adapter/areas/self-area.mjs", async orig => ({ ...(await orig()), selfAreaOf: () => world.area,
  teleportAreaOf: () => world.teleport, selfAreaRegionData: () => ({ name: "area", shapes: [{ type: "emanation" }] }) }));
vi.mock("../module/scripts/adapter/summons/summon-source.mjs", async orig => ({ ...(await orig()), summonZoneCarrier: () => world.summon }));

describe("which uses show the area on their user first (#532)", () => {
  const ok = { setting: true, onSelf: true, canPlace: true };

  it("an area on its user, the setting on: shown first", () => {
    expect(showsFirst(ok)).toBe(true);
  });

  it("opposite: the setting off (its default), nothing changes", () => {
    expect(showsFirst({ ...ok, setting: false })).toBe(false);
  });

  it("opposite: already shown (the relaunch after the click) — never asked twice", () => {
    expect(showsFirst({ ...ok, shown: true })).toBe(false);
  });

  it("opposite: a caller that confirms outright (the engine's own uses, connector, scenarios)", () => {
    expect(showsFirst({ ...ok, confirmed: true })).toBe(false);
  });

  it("opposite: no area on its user, an area that starts elsewhere (a teleportation, a summon), no right to place one", () => {
    expect(showsFirst({ ...ok, onSelf: false })).toBe(false);
    expect(showsFirst({ ...ok, elsewhere: true })).toBe(false);
    expect(showsFirst({ ...ok, canPlace: false })).toBe(false);
  });
});

describe("the use waits for the click (#532)", () => {
  let listener, settings, placed, placeRegion;
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const activity = { uuid: "Actor.a.Item.i.Activity.x", id: "x", name: "Cast", actor: { isOwner: true, system: {} }, target: { template: { type: "radius" } },
    item: { name: "Arms of Hadar", system: { identifier: "arms-of-hadar", level: 1, activities: new Map() }, clone: () => activity.item } };
  /** One use of the area, as dnd5e hands it to the hook. */
  const use = (ours, dialog={ configure: false }) => {
    const usage = { create: { measuredTemplate: true }, spell: { slot: "spell2" }, ...(ours ? { [ID]: ours } : {}) };
    return { usage, answer: listener.handler(activity, usage, dialog, { create: true }) };
  };

  beforeAll(async () => {
    globalThis.CONFIG = { queries: {}, DND5E: { areaTargetTypes: { radius: { template: "circle" } } } };
    globalThis.foundry = { utils: { randomID: () => "id", mergeObject: (a, b) => ({ ...a, ...b }) } };
    globalThis.game = { user: { can: () => true }, settings: { register: vi.fn(), get: (_id, key) => settings[key] }, i18n: { localize: k => k, format: k => k } };
    globalThis.ui = { notifications: { info: vi.fn() } };
    globalThis.canvas = { ready: true, regions: { placeRegion: (...args) => placeRegion(...args) } };
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { registerAreaFirst } = await import("../module/scripts/ui/area-first.mjs");
    registerAreaFirst();
    listener = routes.get("dnd5e.preUseActivity");
  }, 60000);

  beforeEach(() => {
    settings = { selfAreaShown: true };
    Object.assign(world, { area: { shape: "emanation", token: { name: "Warlock" } }, teleport: null, summon: null });
    placed = { shapes: [{}] };
    placeRegion = vi.fn(async () => placed);
    for ( const fn of [relaunch, frames.start, frames.stop, ui.notifications.info] ) fn.mockClear();
  });

  it("the setting is a world setting, off by default", () => {
    expect(game.settings.register).toHaveBeenCalledWith(ID, "selfAreaShown", expect.objectContaining({ scope: "world", default: false, type: Boolean }));
  });

  it("a click: the use leaves again, marked as shown, its area still planned and its level kept", async () => {
    const { answer } = use();
    expect(answer).toBe(false);
    expect(relaunch).not.toHaveBeenCalled();
    await settle();
    expect(placeRegion.mock.calls[0][1]).toMatchObject({ create: false, allowRotation: false });
    expect(frames.start).toHaveBeenCalledTimes(1);
    expect(frames.stop).toHaveBeenCalledTimes(1);
    expect(relaunch).toHaveBeenCalledTimes(1);
    const [, config, dialog] = relaunch.mock.calls[0];
    expect(config).toMatchObject({ create: { measuredTemplate: true }, spell: { slot: "spell2" }, [ID]: { shown: true } });
    expect(config[ID].placed).toBeUndefined();
    expect(dialog.configure).toBe(false);
  });

  it("Escape or a right click: nothing is used, and the user is told", async () => {
    placed = null;
    expect(use().answer).toBe(false);
    await settle();
    expect(relaunch).not.toHaveBeenCalled();
    expect(frames.stop).toHaveBeenCalledTimes(1);
    expect(ui.notifications.info).toHaveBeenCalledTimes(1);
  });

  it("dnd5e's window closed: nothing is shown nor used; it never offers the area's box", async () => {
    const applicationClass = { create: vi.fn(() => Promise.reject()) };
    activity._requiresConfigurationDialog = () => true;
    use(null, { configure: true, applicationClass });
    await settle();
    delete activity._requiresConfigurationDialog;
    const [, config, options] = applicationClass.create.mock.calls[0];
    expect(config.create.measuredTemplate).toBe(false);
    expect(options.display.create).toBe(false);
    expect(placeRegion).not.toHaveBeenCalled();
    expect(relaunch).not.toHaveBeenCalled();
  });

  it("the drawing stays on its user whatever the mouse does, and is cut by the walls once", async () => {
    use();
    await settle();
    const { onMove } = placeRegion.mock.calls[0][1];
    const move = { document: { updateShapeConstraints: vi.fn() }, preview: { renderFlags: { set: vi.fn() } } };
    expect(onMove(move)).toBe(false);
    expect(onMove(move)).toBe(false);
    expect(move.document.updateShapeConstraints).toHaveBeenCalledTimes(1);
  });

  it("a drawing the core refuses does not block the use: it leaves as with the setting off", async () => {
    placeRegion = vi.fn(async () => { throw new Error("no level"); });
    use();
    await settle();
    expect(relaunch).toHaveBeenCalledTimes(1);
  });

  it("opposite: not suspended with the setting off, once shown, when confirmed, for a teleportation's or a summon's area", () => {
    expect(use({ shown: true }).answer).toBeUndefined();
    expect(use({ confirmed: true }).answer).toBeUndefined();
    world.teleport = "left";
    expect(use().answer).toBeUndefined();
    Object.assign(world, { teleport: null, summon: { rule: {}, token: {} } });
    expect(use().answer).toBeUndefined();
    world.summon = null;
    settings.selfAreaShown = false;
    expect(use().answer).toBeUndefined();
    expect(placeRegion).not.toHaveBeenCalled();
  });
});
