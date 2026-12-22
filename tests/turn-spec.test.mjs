/**
 * Turn spec (prive/specs/TURN.md): proofs of the sentences that had none, each with its opposite case. The budget rules live in
 * core/turn/turn.mjs; what an actor gives them (attacks per Attack action, a slot spell, an effect that takes the actions away, the
 * base actions it is given) is read by adapter/turn/*.mjs, loaded here with synthetic actors and the shipped content; the automation
 * levels are read from core/engine/levels.mjs.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { freshBudget, checkUse, spendUse, basicAction } from "../module/scripts/core/turn/turn.mjs";
import { atLeast, featureLevel } from "../module/scripts/core/engine/levels.mjs";

let attacksPerAction, requestFor, readBudget, isUtilize, missingBasicActions, BASIC_ACTIONS;
const docs = new Map();

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined },
    i18n: { localize: k => k, format: k => k, lang: "en" }, messages: { get: () => null } };
  globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.CONFIG ??= { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
  globalThis.canvas = null;
  globalThis.fromUuidSync = uuid => docs.get(uuid) ?? null;
  await import("../module/scripts/adapter/monsters/running-water.mjs");   // same load order as slow-caster.test.mjs
  ({ attacksPerAction, requestFor, readBudget, isUtilize } = await import("../module/scripts/adapter/turn/turn.mjs"));
  ({ missingBasicActions } = await import("../module/scripts/adapter/turn/basics.mjs"));
  ({ BASIC_ACTIONS } = await import("../module/scripts/content/actions.mjs"));
});

const mine = { isOwnTurn: true, attacksPerAction: 1 };
const items = list => Object.assign([...list], { get: id => list.find(i => i.id === id) });
let n = 0;
/** A synthetic actor: `type`, its items (`{ type, identifier }`), its Fighter level. */
function actor({ type="character", owned=[], fighter=0 }={}) {
  const a = { id: `a${++n}`, uuid: `Actor.a${n}`, name: `actor ${n}`, type, effects: [], appliedEffects: [], statuses: new Set(), system: {},
    classes: fighter ? { fighter: { system: { levels: fighter } } } : {} };
  a.items = items(owned.map(o => ({ id: `i${++n}`, type: o.type ?? "feat", name: o.identifier, system: { identifier: o.identifier }, flags: {},
    getFlag: () => undefined, actor: a })));
  return a;
}

describe("TRN-04 — the Bonus Action, once spent, is refused", () => {
  const bonus = { cost: "bonus", weaponAttack: false, usesSpellSlot: false };
  it("a second use that needs the Bonus Action is flagged once it is spent", () => {
    expect(checkUse(spendUse(freshBudget(), bonus, mine), bonus, mine)).toEqual(["noBonus"]);
  });
  it("the first one is not, and spending the Action leaves the Bonus Action free", () => {
    expect(checkUse(freshBudget(), bonus, mine)).toEqual([]);
    const action = { cost: "action", weaponAttack: false, usesSpellSlot: false };
    expect(checkUse(spendUse(freshBudget(), action, mine), bonus, mine)).toEqual([]);
  });
});

describe("TRN-13 — attacks per Attack action", () => {
  it("Fighter 20: four, Fighter 11: three, Extra Attack: two", () => {
    expect(attacksPerAction(actor({ fighter: 20, owned: [{ identifier: "extra-attack" }] }))).toBe(4);
    expect(attacksPerAction(actor({ fighter: 11, owned: [{ identifier: "extra-attack" }] }))).toBe(3);
    expect(attacksPerAction(actor({ fighter: 5, owned: [{ identifier: "extra-attack" }] }))).toBe(2);
  });
  it("features that give the same: Valor's and Bladesinger's Extra Attack, Thirsting Blade", () => {
    for ( const identifier of ["valor-extra-attack", "bladesinger-extra-attack", "thirsting-blade"] ) {
      expect(attacksPerAction(actor({ owned: [{ identifier }] })), identifier).toBe(2);
    }
  });
  it("opposite: Fighter 10 without Extra Attack, or no such feature, a single attack", () => {
    expect(attacksPerAction(actor({ fighter: 10 }))).toBe(1);
    expect(attacksPerAction(actor({ owned: [{ identifier: "second-wind" }] }))).toBe(1);
  });
  it("the count opens the Attack action: the fourth attack of a Fighter 20 is covered, the fifth flagged", () => {
    const sword = { cost: "action", weaponAttack: true, usesSpellSlot: false };
    const ctx = { isOwnTurn: true, attacksPerAction: 4 };
    let b = freshBudget();
    for ( let i = 0; i < 4; i++ ) {
      expect(checkUse(b, sword, ctx), `attack ${i + 1}`).toEqual([]);
      b = spendUse(b, sword, ctx);
    }
    expect(checkUse(b, sword, ctx)).toEqual(["noAction"]);
  });
});

describe("TRN-23 — spells that are not the turn's slot spell", () => {
  const caster = actor();
  const spellActivity = (system, { cached=false, consume=true }={}) => {
    const item = { id: `s${++n}`, type: "spell", name: "spell", actor: caster, flags: {}, system: { identifier: `spell-${n}`, properties: new Set(), ...system },
      getFlag: (scope, key) => ((scope === "dnd5e") && (key === "cachedFor") && cached) ? "Actor.x.Item.y.Activity.z" : undefined };
    return { id: "act", type: "utility", actor: caster, item, activation: { type: "action" }, consumption: { spellSlot: consume } };
  };
  it("at will, innate, ritual and a spell cast from an item (a cached copy) do not count", () => {
    for ( const method of ["atwill", "innate", "ritual"] ) {
      expect(requestFor(spellActivity({ level: 1, method })).usesSpellSlot, method).toBe(false);
    }
    expect(requestFor(spellActivity({ level: 1, method: "spell" }, { cached: true })).usesSpellSlot).toBe(false);
    expect(requestFor(spellActivity({ level: 1, method: "spell" }, { consume: false })).usesSpellSlot).toBe(false);
    expect(requestFor(spellActivity({ level: 0, method: "spell" })).usesSpellSlot).toBe(false);
  });
  it("a use triggered by another activity, and the forward activity itself, do not count (Core#467)", () => {
    const spell = spellActivity({ level: 1, method: "spell" });
    expect(requestFor(spell, null, { linked: true }).usesSpellSlot).toBe(false);
    expect(requestFor({ ...spell, type: "forward" }).usesSpellSlot).toBe(false);
    expect(requestFor(spell, null, { linked: false }).usesSpellSlot).toBe(true);
  });
  it("a spell a mastered school grants at will does not count; the same spell from elsewhere does", () => {
    const wizard = actor();
    wizard.items = [{ id: "feat", type: "feat", name: "Mastered Enchantment", actor: wizard, flags: {}, getFlag: () => undefined,
      system: { identifier: "mastered-enchantment", properties: new Set() } }];
    const charm = origin => {
      const item = { id: "charm", type: "spell", name: "spell", actor: wizard, flags: {}, system: { identifier: "charm-person", level: 1, method: "spell", school: "enc", properties: new Set() },
        getFlag: (scope, key) => ((scope === "dnd5e") && (key === "advancementOrigin")) ? origin : undefined };
      return { id: "act", type: "save", actor: wizard, item, activation: { type: "action" }, consumption: { spellSlot: true } };
    };
    expect(requestFor(charm("feat.dmBX0iiHGU3WSvLT")).usesSpellSlot).toBe(false);
    expect(requestFor(charm("feat.anotherAdvanceme")).usesSpellSlot).toBe(true);
    expect(requestFor(charm(undefined)).usesSpellSlot).toBe(true);
  });
  it("opposite: a prepared spell of level 1 or more, cast with its slot, counts — and a second one is flagged", () => {
    const request = requestFor(spellActivity({ level: 1, method: "spell" }));
    expect(request.usesSpellSlot).toBe(true);
    expect(checkUse(spendUse(freshBudget(), { ...request, cost: "bonus" }, mine), request, mine)).toEqual(["slotAlreadyCast"]);
  });
  it("after an at-will spell, a slot spell is still free", () => {
    const atWill = requestFor(spellActivity({ level: 3, method: "atwill" }));
    const slot = requestFor(spellActivity({ level: 1, method: "spell" }));
    expect(checkUse(spendUse(freshBudget(), { ...atWill, cost: "bonus" }, mine), slot, mine)).toEqual([]);
  });
});

describe("TRN-26 — an Attack action opened with Action Surge starts without a spell inside", () => {
  const ctx = { isOwnTurn: true, attacksPerAction: 2 };
  const sword = { cost: "action", weaponAttack: true, usesSpellSlot: false };
  const warMagic = { ...sword, spellInAttack: "war-magic" };
  it("War Magic used in the first Attack action, Action Surge, a new Attack action: War Magic is free again", () => {
    let b = spendUse(freshBudget(), sword, ctx);
    b = spendUse(b, warMagic, ctx);
    expect(b.spellsInAttack).toEqual(["war-magic"]);
    const surged = { ...b, action: b.action + 1 };   // §21: Action Surge, `grantsAction` (runtime/turn/turn.mjs)
    b = spendUse(surged, sword, ctx);
    expect(b).toMatchObject({ action: 0, attacks: { granted: 2, used: 1 }, spellsInAttack: [] });
    expect(checkUse(b, warMagic, ctx)).toEqual([]);
  });
  it("opposite: inside the same Attack action, a second casting through the feature is flagged", () => {
    const three = { ...ctx, attacksPerAction: 3 };
    const b = spendUse(freshBudget(), warMagic, three);
    expect(b.spellsInAttack).toEqual(["war-magic"]);
    expect(checkUse(b, warMagic, three)).toEqual(["spellInAttackUsed"]);
  });
});

describe("TRN-30 — Stinking Cloud's failed save leaves no Action and no Bonus Action", () => {
  /** A combatant whose actor carries (or not) the « Stinking Poison » effect of a Stinking Cloud item (content `noActions`). */
  function poisoned(carries) {
    const a = actor();
    const cloud = { documentName: "Item", id: "cloud", uuid: "Actor.caster.Item.cloud", type: "spell", name: "Stinking Cloud", system: { identifier: "stinking-cloud" },
      flags: {}, getFlag: () => undefined };
    docs.set(cloud.uuid, cloud);
    if ( carries ) a.effects.push({ id: "gFid0DG5HydORpr3", origin: cloud.uuid, system: {}, disabled: false, isSuppressed: false, _stats: {} });
    return { id: `c${++n}`, actor: a, getFlag: () => freshBudget() };
  }
  it("the creature that carries it has neither Action nor Bonus Action this turn (Reaction kept)", () => {
    expect(readBudget(poisoned(true))).toMatchObject({ action: 0, bonus: 0, reaction: 1 });
  });
  it("opposite: without the effect, the budget is whole", () => {
    expect(readBudget(poisoned(false))).toMatchObject({ action: 1, bonus: 1, reaction: 1 });
  });
});

describe("TRN-72 — a character's own Unarmed Strike stands in for the engine's", () => {
  it("an item `unarmed-strike` (Monk, Barbarian) already there: the engine's is not given", () => {
    expect(missingBasicActions(actor({ owned: [{ type: "weapon", identifier: "unarmed-strike" }] }))).not.toContain("unarmed");
  });
  it("opposite: without one, the engine gives it, with the other base actions", () => {
    const missing = missingBasicActions(actor());
    expect(missing).toContain("unarmed");
    expect(missing).toEqual(expect.arrayContaining(["dash", "disengage", "dodge", "escape", "ready", "improvised", "hide", "search", "help"]));
  });
});

describe("TRN-82 — Utilize and Magic have no base item", () => {
  it("no base action item for Utilize or Magic", () => {
    expect(Object.keys(BASIC_ACTIONS)).not.toContain("utilize");
    expect(Object.keys(BASIC_ACTIONS)).not.toContain("magic");
  });
  const use = (type, system={}) => {
    const item = { id: `u${++n}`, type, name: type, flags: {}, getFlag: () => undefined, system: { identifier: `${type}-${n}`, properties: new Set(), ...system } };
    return { id: "act", type: "utility", actor: actor(), item, activation: { type: "action" } };
  };
  it("a non-magical object is counted as Utilize through the cost of its own activation", () => {
    const kit = use("tool");
    expect(isUtilize(kit)).toBe(true);
    expect(requestFor(kit)).toMatchObject({ cost: "action", utilize: true, usesSpellSlot: false });
  });
  it("opposite: a magic object (property or rarity) is not Utilize; a spell costs its own activation", () => {
    expect(isUtilize(use("equipment", { properties: new Set(["mgc"]) }))).toBe(false);
    expect(isUtilize(use("consumable", { rarity: "uncommon" }))).toBe(false);
    const spell = use("spell", { level: 1, method: "spell" });
    spell.activation = { type: "bonus" };
    expect(requestFor(spell)).toMatchObject({ cost: "bonus", utilize: false, usesSpellSlot: true });
  });
});

describe("TRN-76 — a base action confirmed with no Action left still sets its state", () => {
  it("Dash, Disengage and Dodge with the Action already spent: the state is set, the Action stays at zero", () => {
    const spent = { ...freshBudget(), action: 0 };
    expect(basicAction(spent, "dash")).toMatchObject({ action: 0, dashed: true });
    expect(basicAction(spent, "disengage")).toMatchObject({ action: 0, disengaged: true });
    expect(basicAction(spent, "dodge")).toMatchObject({ action: 0, dodging: true });
  });
  it("opposite: with the Action free, it is spent", () => {
    expect(basicAction(freshBudget(), "disengage")).toMatchObject({ action: 0, disengaged: true });
  });
});

describe("TRN-131 to TRN-133 — what each automation level keeps", () => {
  const at = names => names.map(featureLevel);
  it("Essentials: turn budget, base actions, combat launch, skipping defeated NPCs, combat events and outcome, forcing", () => {
    const names = ["registerTurn", "registerBasics", "registerCombatLaunch", "registerSkipDefeated", "registerCombatEvents",
      "registerCombatOutcome", "registerForced"];
    expect(at(names)).toEqual(names.map(() => "essentials"));
  });
  it("Assisted: resolution, Ready, Improvised weapon, Help, Hide, Search, reactions, conditions, grappling", () => {
    const names = ["registerEngine", "registerReady", "registerImprovised", "registerHelp", "registerHide", "registerSearch",
      "registerReactions", "registerConditions", "registerGrapple"];
    expect(at(names)).toEqual(names.map(() => "assisted"));
  });
  it("Full: Time Stop's turns in a row, Fighter and Monk features, rules read from items", () => {
    const names = ["registerExtraTurns", "registerFighter", "registerMonk", "registerFeats", "registerGates"];
    expect(at(names)).toEqual(names.map(() => "full"));
  });
  it("opposite: a level below does not reach them", () => {
    expect(atLeast("essentials", featureLevel("registerReady"))).toBe(false);
    expect(atLeast("assisted", featureLevel("registerExtraTurns"))).toBe(false);
    expect(atLeast("essentials", featureLevel("registerTurn"))).toBe(true);
  });
});
