import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * #321: bonus damage whose type is the author's choice (Conjure Minor Elementals: 2d8, acid, cold, fire or lightning). The engine
 * rolls without dnd5e's damage dialog, so the author is asked before the roll (`typedBonusesFor`, adapter/triggers.mjs) and
 * `onPreRollDamage` (runtime/triggers.mjs) rolls the part with the type chosen (`bonusTypes` in the roll's configuration).
 * The declaration is the shipped one (content/spell-rules.mjs); the facts it reads are given by the test.
 */
const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, handler) }));
vi.mock("../module/scripts/adapter/plane.mjs", () => ({ samePlane: () => true }));
vi.mock("../module/scripts/adapter/content.mjs", async importOriginal => ({
  ...(await importOriginal()),
  contentOf: item => ({ identifier: item?.identifier ?? null, entry: item?.entry ?? null }),
  identifierOf: item => ({ id: item?.identifier ?? null })
}));
// The facts of the hit: an attack (`attack`), the caster under the spell's effect (`effects`), the target's distance (`distance`).
vi.mock("../module/scripts/adapter/facts.mjs", async importOriginal => ({
  ...(await importOriginal()),
  factsFor: ({ source, activity, targetToken }={}) => ({
    "activity.isAttack": activity?.attack === true,
    "source.hasEffect": id => (source?.effects ?? []).includes(id),
    "target.within": range => (targetToken?.distance ?? Infinity) <= range.distance
  })
}));

const { SPELL_RULES } = await import("../module/scripts/content/spell-rules.mjs");
const { typedBonusesFor } = await import("../module/scripts/adapter/triggers.mjs");
const { registerTriggers } = await import("../module/scripts/runtime/triggers.mjs");

const FOUR = ["acid", "cold", "fire", "lightning"];
const CME = "conjure-minor-elementals";
const tokens = new Map();

/** A spell item of the caster carrying the shipped declaration (or `entry`). */
const spell = (identifier, name, entry) => ({ uuid: `item-${identifier}`, name, identifier, type: "feat", entry, system: { activities: [] } });
const conjure = () => spell(CME, "Conjure Minor Elementals", SPELL_RULES[CME]);

/** The caster: its items, and the effects it carries (`effects`: identifiers). */
function caster(items=[conjure()], effects=[CME]) {
  const actor = { uuid: "caster", name: "caster", items, effects, getFlag: () => null, setFlag: async () => {} };
  actor.token = { uuid: "token-caster", actor };
  return actor;
}
const target = (id, distance) => {
  const token = { uuid: `token-${id}`, name: id, distance, actor: { uuid: id, name: id } };
  tokens.set(token.uuid, token);
  return token;
};
const attackOf = actor => ({ attack: true, actor, getUsageToken: () => actor.token, getRollData: () => ({}), damage: { parts: [] }, item: {} });

beforeEach(() => {
  routes.clear();
  tokens.clear();
  globalThis.Hooks = { callAll: () => {} };
  globalThis.canvas = { ready: true };
  globalThis.CONFIG = { DND5E: { spellcasting: {} } };
  globalThis.foundry = { utils: {
    getProperty: (o, path) => path.split(".").reduce((x, k) => x?.[k], o),
    setProperty: (o, path, v) => { const keys = path.split("."); const last = keys.pop(); keys.reduce((x, k) => (x[k] ??= {}), o)[last] = v; }
  } };
  globalThis.fromUuidSync = uuid => tokens.get(uuid) ?? null;
  globalThis.Roll = { replaceFormulaData: formula => formula };
  globalThis.ui = { notifications: { warn: vi.fn() } };
  globalThis.game = { user: { targets: new Set() }, messages: { get: () => null }, combat: null, settings: { get: () => false },
    i18n: { localize: k => k, format: k => k } };
  vi.spyOn(console, "log").mockImplementation(() => {});
  registerTriggers();
});

afterEach(() => {
  vi.restoreAllMocks();
  for ( const k of ["Hooks", "canvas", "CONFIG", "foundry", "fromUuidSync", "Roll", "ui", "game"] ) delete globalThis[k];
});

describe("#321: typedBonusesFor — the parts whose type is asked before the roll", () => {
  it("an attack under Conjure Minor Elementals, target within 15 ft: the part with its four types", () => {
    const actor = caster();
    expect(typedBonusesFor({ actor, activity: attackOf(actor), sourceToken: actor.token, targetTokens: [target("near", 10)] }))
      .toEqual([{ key: CME, name: "Conjure Minor Elementals", types: FOUR }]);
  });

  it("target beyond 15 ft, no target, not an attack, or the spell's effect gone: nothing to ask", () => {
    const actor = caster();
    const hit = extra => typedBonusesFor({ actor, activity: attackOf(actor), sourceToken: actor.token, targetTokens: [target("near", 10)], ...extra });
    expect(hit({ targetTokens: [target("far", 20)] })).toEqual([]);
    expect(hit({ targetTokens: [] })).toEqual([]);
    expect(hit({ activity: { ...attackOf(actor), attack: false } })).toEqual([]);
    const without = caster([conjure()], []);
    expect(typedBonusesFor({ actor: without, activity: attackOf(without), sourceToken: without.token, targetTokens: [target("near", 10)] })).toEqual([]);
  });

  it("several targets: only a part every target justifies", () => {
    const actor = caster();
    const hit = targetTokens => typedBonusesFor({ actor, activity: attackOf(actor), sourceToken: actor.token, targetTokens });
    expect(hit([target("a", 5), target("b", 15)]).map(p => p.key)).toEqual([CME]);
    expect(hit([target("a", 5), target("b", 30)])).toEqual([]);
  });

  it("a single-type bonus is not asked; an optional (`ask`) part only once accepted", () => {
    const hex = spell("hex", "Hex", { triggers: [{ on: "preDamageRoll", do: [{ type: "damage", formula: "1d6", damageType: "necrotic" }] }] });
    const chosen = spell("chosen", "Chosen Strike", { triggers: [{ on: "preDamageRoll", ask: true,
      do: [{ type: "damage", formula: "1d8", damageType: ["fire", "cold"] }] }] });
    const actor = caster([hex, chosen], []);
    const hit = accepted => typedBonusesFor({ actor, activity: attackOf(actor), sourceToken: actor.token, targetTokens: [target("near", 5)], accepted });
    expect(hit()).toEqual([]);
    expect(hit(["chosen"])).toEqual([{ key: "chosen", name: "Chosen Strike", types: ["fire", "cold"] }]);
  });
});

describe("#321: onPreRollDamage rolls the part with the type the author chose", () => {
  /** The damage roll of an attack by the caster on `token`; `ours` is the engine's own configuration (`dnd5e-combat`). */
  function roll(token, ours) {
    const actor = caster();
    const config = { subject: attackOf(actor), rolls: [{ parts: ["1d8"], options: { type: "slashing" } }], ...(ours ? { "dnd5e-combat": ours } : {}) };
    const message = { data: { system: { targets: [{ token: token.uuid }] } } };
    expect(routes.get("dnd5e.preRollDamageV2")(config, {}, message)).toBe(true);
    return { added: config.rolls.slice(1), bonuses: message.data.flags?.["dnd5e-combat"]?.bonuses ?? [] };
  }

  it("bonusTypes says fire for the part: the part is rolled as fire alone, and the card's flag names fire", () => {
    const { added, bonuses } = roll(target("near", 10), { bonusTypes: { [CME]: "fire" } });
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ parts: ["2d8"], options: { type: "fire", types: ["fire"] } });
    expect(bonuses).toHaveLength(1);
    expect(bonuses[0]).toMatchObject({ key: CME, formula: "2d8", damageType: "fire" });
  });

  it("no answer (a roll made outside the engine): the four types offered, acid first, as before", () => {
    const { added, bonuses } = roll(target("near", 10));
    expect(added[0].options).toMatchObject({ type: "acid", types: FOUR });
    expect(bonuses[0].damageType).toEqual(FOUR);
  });

  it("a type that is not one of the part's, or an answer for another part: the four types", () => {
    expect(roll(target("near", 10), { bonusTypes: { [CME]: "radiant" } }).added[0].options).toMatchObject({ type: "acid", types: FOUR });
    expect(roll(target("near", 10), { bonusTypes: { hex: "fire" } }).added[0].options).toMatchObject({ type: "acid", types: FOUR });
  });

  it("target beyond 15 ft: no part, whatever was chosen", () => {
    expect(roll(target("far", 20), { bonusTypes: { [CME]: "fire" } })).toEqual({ added: [], bonuses: [] });
  });
});
