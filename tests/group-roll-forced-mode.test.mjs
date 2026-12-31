import { describe, it, expect, vi, beforeAll } from "vitest";

/**
 * A mode forced on a requested roll wins over every other mode of that roll: the sheet's (in the roll's options for a save or a check) and
 * the one an engine rule writes in dnd5e's hooks. The real runtime/rolls/group-roll.mjs registers its hook; `modeOf` adds up the modes as
 * dnd5e does (`D20Roll.applyKeybindings`). Played by the scenario `group-roll-forced-mode-player`.
 */
const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, fn, options) => routes.set(hook, { fn, options }) }));

let rollArguments;
beforeAll(async () => {
  globalThis.game = { user: { isGM: true }, messages: new Map(), settings: { register() {}, get: () => 0 }, i18n: { localize: k => k, format: k => k } };
  globalThis.Hooks = { callAll() {} };
  globalThis.CONFIG = { queries: {}, DND5E: {} };
  globalThis.ChatMessage = class {};
  await import("../module/scripts/adapter/content/content.mjs");   // first: the import cycle of facts.mjs only resolves from there
  ({ rollArguments } = await import("../module/scripts/adapter/rolls/group-roll.mjs"));
  (await import("../module/scripts/runtime/rolls/group-roll.mjs")).registerGroupRoll();
}, 60000);

const modeOf = config => config.rolls.map(({ options }) =>
  Number(!!(options.advantage || config.advantage)) - Number(!!(options.disadvantage || config.disadvantage)));

/** A save as dnd5e builds it: the sheet's mode in the first roll's options, then the request's arguments, then the last hook. */
function roll({ sheet={}, rule={}, extra={}, request={}, rolls=1 }) {
  const [config, message] = rollArguments({ type: "save", key: "dex", dc: 10, ...request }, { requestId: "card", actor: { uuid: "Actor.a" }, extra });
  const built = { ...config, rolls: Array.from({ length: rolls }, () => ({ options: { ...config.rolls[0].options, ...sheet, ...rule } })) };
  expect(routes.get("dnd5e.preRollV2").fn(built, {}, message)).toBeUndefined();   // `false` would cancel the roll
  return built;
}

describe("a mode forced on a requested roll", () => {
  it("wins over the opposite mode of the sheet", () => {
    expect(modeOf(roll({ sheet: { disadvantage: true }, extra: { mode: "advantage" } }))).toEqual([1]);
    expect(modeOf(roll({ sheet: { advantage: true }, extra: { mode: "disadvantage" } }))).toEqual([-1]);
  });

  it("wins over a mode written by an engine rule, on every roll of the configuration, and over the request's own", () => {
    expect(modeOf(roll({ rule: { disadvantage: true }, extra: { mode: "advantage" }, rolls: 2 }))).toEqual([1, 1]);
    expect(modeOf(roll({ request: { advantage: true }, extra: { mode: "disadvantage" } }))).toEqual([-1]);
  });

  it("keeps the other options of the roll, the mark of the request included", () => {
    const { options } = roll({ sheet: { advantage: true, minimum: 10 }, extra: { mode: "disadvantage" } }).rolls[0];
    expect(options).toEqual({ "dnd5e-combat": { groupRoll: "card" }, minimum: 10, advantage: false, disadvantage: true });
  });

  it("opposite: nothing forced, the modes of the sheet, the rules and the request add up", () => {
    expect(modeOf(roll({ sheet: { advantage: true } }))).toEqual([1]);
    expect(modeOf(roll({ sheet: { advantage: true }, rule: { disadvantage: true } }))).toEqual([0]);
    expect(modeOf(roll({ sheet: { advantage: true }, request: { disadvantage: true } }))).toEqual([0]);
  });

  it("opposite: a roll nobody requested is left alone; heard in Theater of the Mind too", () => {
    const { fn, options } = routes.get("dnd5e.preRollV2");
    for ( const message of [undefined, {}, { data: { flags: {} } }] ) {
      const config = { rolls: [{ options: { advantage: true } }] };
      fn(config, {}, message);
      expect(config).toEqual({ rolls: [{ options: { advantage: true } }] });
    }
    expect(options.always).toBe(true);
  });
});
