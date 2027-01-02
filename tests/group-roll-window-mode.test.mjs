/**
 * The button dnd5e's window opens on for a requested roll, when the request or Help gives one mode and the sheet or an engine rule the
 * other. The real `rollArguments` and the real hook of runtime/rolls/group-roll.mjs. `build` copies where dnd5e 6.1.2 keeps the sheet's
 * mode: in the roll's options for a save or a check (`Actor5e##rollD20Test`), on the configuration for a skill or a tool
 * (`##rollSkillTool`); then `D20Roll.applyKeybindings` and `D20RollConfigurationDialog#_prepareButtonsContext`.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, fn) => routes.set(hook, fn) }));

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

const ADV = { advantage: true }, DIS = { disadvantage: true };

/** `[the button the window opens on, the mode of the dice]`. `rule`: what an engine rule writes in dnd5e's earlier hooks. */
function build(type, { sheet={}, rule={}, request={}, extra={} }) {
  const [config, message] = rollArguments({ type, key: "dex", dc: 10, ...request }, { requestId: "card", actor: { uuid: "Actor.a" }, extra });
  const inOptions = (type === "save") || (type === "check");
  const own = config.rolls[0].options;
  const options = { ...own, advantage: (inOptions && sheet.advantage) || own.advantage, disadvantage: (inOptions && sheet.disadvantage) || own.disadvantage, ...rule };
  const process = { ...(inOptions ? {} : sheet), ...config, rolls: [{ ...config.rolls[0], options }] };
  routes.get("dnd5e.preRollV2")(process, {}, message);
  const mode = Number(!!(options.advantage || process.advantage)) - Number(!!(options.disadvantage || process.disadvantage));
  const opens = (mode === 1) || (!mode && options.advantage && !options.disadvantage) ? "advantage"
    : (mode === -1) || (!mode && !options.advantage && options.disadvantage) ? "disadvantage" : "normal";
  return [opens, mode];
}

describe.each(["save", "check", "skill", "tool"])("the window of a requested roll (%s)", type => {
  it("the request gives one mode, the sheet the other: Normal", () => {
    expect(build(type, { sheet: ADV, request: DIS })).toEqual(["normal", 0]);
    expect(build(type, { sheet: DIS, request: ADV })).toEqual(["normal", 0]);
  });

  it("Help gives Advantage, the sheet Disadvantage: Normal", () => {
    expect(build(type, { sheet: DIS, extra: ADV })).toEqual(["normal", 0]);
  });

  it("an engine rule (Frightened) against the request, or against the sheet: Normal", () => {
    expect(build(type, { rule: DIS, request: ADV })).toEqual(["normal", 0]);
    expect(build(type, { rule: DIS, sheet: ADV })).toEqual(["normal", 0]);
  });

  it("one side alone is kept", () => {
    for ( const [mode, seen] of [[ADV, ["advantage", 1]], [DIS, ["disadvantage", -1]]] ) {
      for ( const from of ["sheet", "rule", "request", "extra"] ) expect(build(type, { [from]: mode })).toEqual(seen);
    }
    expect(build(type, {})).toEqual(["normal", 0]);
  });

  it("a forced mode still wins, and the window opens on it", () => {
    expect(build(type, { sheet: DIS, rule: DIS, extra: { mode: "advantage" } })).toEqual(["advantage", 1]);
    expect(build(type, { sheet: ADV, request: ADV, extra: { mode: "disadvantage" } })).toEqual(["disadvantage", -1]);
  });
});
