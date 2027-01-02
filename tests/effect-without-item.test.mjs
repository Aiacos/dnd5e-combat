/**
 * §888: an effect whose source item is gone keeps the rules that end it, read from the identifier written on it — Command ("Command: Halt"
 * never ended once its spell or scroll had left the sheet), and every effect ended through its item.
 */
import { beforeAll, describe, expect, it } from "vitest";

const MODULE_ID = "dnd5e-combat";
const docs = new Map();
let originRulesOf, originStampOf, declarationsOfEffects, orderEffectData, stepsOf;

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.game ??= {};
  Object.assign(globalThis.game, { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined },
    i18n: { localize: k => k, format: (k, d) => `${d.label}: ${d.value}`, lang: "en" }, messages: { get: () => null } });
  globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.CONFIG ??= { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
  globalThis.canvas = null;
  globalThis.fromUuidSync = uuid => docs.get(uuid) ?? null;
  await import("../module/scripts/adapter/monsters/running-water.mjs");
  ({ originRulesOf, originStampOf } = await import("../module/scripts/adapter/engine/facts.mjs"));
  ({ declarationsOfEffects } = await import("../module/scripts/adapter/engine/triggers.mjs"));
  ({ orderEffectData } = await import("../module/scripts/adapter/spells/orders.mjs"));
  ({ stepsOf } = await import("../module/scripts/core/engine/triggers.mjs"));
});

const caster = { documentName: "Actor", uuid: "Actor.caster", name: "Caster", items: [], effects: [] };
const spell = (identifier, name) => ({ documentName: "Item", uuid: `Actor.caster.Item.${identifier}`, type: "spell", name, img: "x.webp", actor: caster,
  system: { identifier, activities: [] }, flags: {}, effects: [] });
const effectOf = (data, more={}) => ({ id: "e", uuid: "Actor.target.ActiveEffect.e", statuses: new Set(), disabled: false, isSuppressed: false, _stats: {},
  _source: data, ...data, getFlag: (scope, key) => data.flags?.[scope]?.[key], ...more });
const ends = effect => declarationsOfEffects({ effects: [effect] }).filter(d => d.on.includes("endOfTurn") && stepsOf(d, "remove").length);

describe("an order whose item is gone", () => {
  const command = spell("command", "Command");
  const data = () => orderEffectData({ item: command, activity: { uuid: `${command.uuid}.Activity.a` }, order: "halt", label: "Halt", fromToken: null, message: null });

  it("carries its identifier, its caster and a duration from the start", () => {
    const made = data();
    expect(made.flags[MODULE_ID].originIdentifier).toEqual({ id: "command", actor: "Actor.caster" });
    expect(made.duration).toMatchObject({ value: 6, units: "seconds" });
  });

  it("is removed at the end of the turn, with the item and without it", () => {
    docs.set(command.uuid, command);
    docs.set(`${command.uuid}.Activity.a`, { item: command });
    docs.set(caster.uuid, caster);
    expect(ends(effectOf(data()))).toMatchObject([{ item: command.uuid, identifier: "command", source: "Actor.caster" }]);
    docs.clear();
    docs.set(caster.uuid, caster);
    expect(ends(effectOf(data()))).toMatchObject([{ item: null, identifier: "command", name: "Command: Halt", source: "Actor.caster" }]);
  });

  it("placed before the identifier was kept: the order itself says it is Command", () => {
    docs.clear();
    const old = data();
    delete old.flags[MODULE_ID].originIdentifier;
    expect(ends(effectOf(old))).toHaveLength(1);
  });
});

describe("the other effects ended through their item", () => {
  const orphan = (id, more={}, flags={}) => effectOf({ name: id, origin: "Actor.caster.Item.gone", system: { origin: { item: "Actor.caster.Item.gone" } },
    flags: { [MODULE_ID]: { originIdentifier: { id, actor: "Actor.caster" }, ...flags } } }, more);

  it("Sleep still ends on damage, Shield keeps its end rule", () => {
    docs.clear();
    expect(declarationsOfEffects({ effects: [orphan("sleep")] }).some(d => d.on.includes("isDamaged") && stepsOf(d, "remove").length)).toBe(true);
    expect(originRulesOf(orphan("shield")).entry.effectEnds).toBeTruthy();
  });

  it("an item still there wins over the kept identifier", () => {
    const sleep = spell("sleep", "Sleep");
    docs.set("Actor.caster.Item.gone", sleep);
    expect(originRulesOf(orphan("command")).id).toBe("sleep");
    docs.clear();
  });

  it("nothing for a concentration effect, an unknown origin, an item without an identifier", () => {
    docs.clear();
    expect(originRulesOf(orphan("command", { statuses: new Set(["concentrating"]) }))).toBeNull();
    expect(originRulesOf(effectOf({ name: "x", origin: null, system: {}, flags: {} }))).toBeNull();
    expect(originStampOf(null)).toBeNull();
  });
});
