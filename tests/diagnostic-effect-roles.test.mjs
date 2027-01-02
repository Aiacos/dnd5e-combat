/** §885: which effects a diagnostic repair may copy, what a replacement carries over, what older repairs left. Synthetic data only. */
import { describe, expect, it } from "vitest";
import { copyPlan, effectRole, givenBy, isSensitive, ridersOf, sameText, withRiderFlags } from "../module/scripts/core/diagnostic/effect-roles.mjs";
import { carryState, effectsNotCarried, keepEnchantments } from "../module/scripts/core/diagnostic/carry-over.mjs";
import { newPowers, splitPlan } from "../module/scripts/core/diagnostic/new-powers.mjs";
import { dataFixPlan, withDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { emptiedContainers, savedWithout, wrongCopies } from "../module/scripts/core/diagnostic/past-repairs.mjs";

const effect = (_id, key, value, extra={}) => ({ _id, name: _id, type: "base", transfer: true, disabled: false,
  system: { changes: key ? [{ key, value }] : [] }, ...extra });
const DR = "system.traits.dr.value";
const colours = ["fire", "cold", "acid"].map(c => effect(c, DR, c));
/** "One of these": an enchant activity names the colours, asleep until it is used. */
const mail = () => ({ system: { description: { value: "<p>One of these.</p>" },
  activities: { a: { _id: "a", type: "enchant", effects: [{ _id: "ench", riders: { effect: ["fire", "cold", "acid"] } }] } } },
effects: [effect("ench", null, null, { type: "enchantment", transfer: false }), effect("ac", "system.attributes.ac.bonus", 1), ...structuredClone(colours)] });
const bare = (extra={}) => ({ system: { activities: {} }, effects: [], ...extra });
const ids = plan => plan.copy.map(c => c.effect._id);

describe("roles", () => {
  it("knows what must never be given by mistake", () => {
    for ( const k of [DR, "system.traits.di.value", "system.traits.dv.value", "system.traits.ci.value", "system.traits.languages.value", "token.light.bright", "ATL.light.dim"] ) expect(isSensitive(k), k).toBe(true);
    for ( const k of ["system.attributes.ac.bonus", "system.traits.size", "token.lightning", undefined] ) expect(isSensitive(k), String(k)).toBe(false);
  });
  it("reads the riders of the activities, of the enchantments and of dnd5e's flag", () => {
    expect([...ridersOf(mail()).effect]).toEqual(["fire", "cold", "acid"]);
    expect([...ridersOf({ flags: { dnd5e: { riders: { effect: ["x"] } } } }).effect]).toEqual(["x"]);
    const applied = { effects: [{ _id: "e", type: "enchantment", system: { rider: { effects: [".ActiveEffect.y", "Compendium.a.b.Item.c.ActiveEffect.z"], activities: ["w"] } } }] };
    expect(ridersOf(applied)).toEqual({ effect: new Set(["y"]), activity: new Set(["w"]) });
  });
  it("tells a power, one choice and a template apart", () => {
    const m = mail();
    expect(m.effects.map(e => effectRole(m, e))).toEqual(["inert", "passive", "rider", "rider", "rider"]);
    expect(effectRole(m, effect("off", DR, "fire", { disabled: true }))).toBe("inert");
  });
  it("writes the riders on data created whole", () => {
    expect(withRiderFlags(mail()).flags.dnd5e.riders).toEqual({ effect: ["fire", "cold", "acid"] });
    expect(withRiderFlags(bare())).toEqual(bare());
  });
});

describe("copyPlan", () => {
  it("own original: the power, never the choices", () => {
    const plan = copyPlan(bare(), mail(), { own: true, text: true });
    expect(ids(plan)).toEqual(["ac"]);   // the enchantment profile is of no use without its activity
    expect(plan.copy.map(c => c.passive)).toEqual([true]);
    expect(plan.left.map(l => `${l.effect._id} ${l.reason}`)).toEqual(["fire choice", "cold choice", "acid choice"]);
  });
  it("own original, and the item still has the activity that puts them to sleep: all of them", () => {
    const plan = copyPlan({ ...mail(), effects: [] }, mail(), { own: true, text: true });
    expect(ids(plan)).toEqual(["ench", "ac", "fire", "cold", "acid"]);
    expect(plan.copy.filter(c => c.passive).map(c => c.effect._id)).toEqual(["ac"]);
  });
  it("a namesake (2014 edition, homebrew, other variant): nothing, unless the item uses it", () => {
    expect(copyPlan(bare(), mail(), { own: false, text: false }).copy).toEqual([]);
    const reference = { effects: [effect("template", DR, "fire", { transfer: false }), effect("power", DR, "cold")] };
    const user = bare({ system: { activities: { s: { effects: [{ _id: "template" }] } } } });
    expect(ids(copyPlan(user, reference, { own: false, text: false }))).toEqual(["template"]);
    expect(ids(copyPlan(bare(), reference, { own: false, text: false, cited: ["template"] }))).toEqual(["template"]);
    expect(copyPlan(user, reference, { own: false, text: false }).left[0].reason).toBe("elsewhere");
  });
  it("a rewritten text: no resistance, a plain bonus still", () => {
    const reference = { effects: [effect("r", DR, "fire"), effect("ac", "system.attributes.ac.bonus", 1)] };
    const plan = copyPlan(bare(), reference, { own: true, text: false });
    expect(ids(plan)).toEqual(["ac"]);
    expect(plan.left[0].reason).toBe("text");
  });
  it("never what the item already has", () => {
    expect(ids(copyPlan(bare({ effects: [effect("ac")] }), mail(), { own: true, text: true }))).toEqual([]);
  });
});

describe("what the original gives", () => {
  it("the same power unchanged, not a choice, not a stronger one", () => {
    expect(givenBy(effect("ac", "system.attributes.ac.bonus", 1), mail())).toBe(true);
    expect(givenBy(effect("ac", "system.attributes.ac.bonus", 3), mail())).toBe(false);
    expect(givenBy(effect("fire", DR, "fire"), mail())).toBe(false);
    expect(givenBy(effect("stranger", DR, "fire"), mail())).toBe(false);
  });
  it("compares texts without their markup; an empty text proves nothing", () => {
    expect(sameText("<p>A&nbsp;ring.</p>", [null, "<div>A ring.</div>"])).toBe(true);
    expect(sameText("<p>My ring.</p>", ["<p>A ring.</p>"])).toBe(false);
    expect(sameText("", [""])).toBe(false);
  });
});

describe("a replacement carries over what the old item held", () => {
  const official = () => ({ system: { quantity: 1, currency: { gp: 0 }, uses: { spent: 0 }, activities: { a: { uses: { spent: 0 } } } }, effects: [effect("own")] });
  it("coins, contents' place, hit points, wear, unidentified name, uses", () => {
    const old = { type: "container", system: { quantity: 2, currency: { gp: 200, sp: 7 }, container: "bag", hp: { value: 3 }, equipped: true, attuned: true, identified: false,
      unidentified: { name: "Odd bag" }, uses: { spent: 1 }, proficient: 1, activities: { a: { uses: { spent: 2 } }, gone: { uses: { spent: 9 } } }, description: { value: "mine" } } };
    const { system } = carryState(official(), old, { physical: true });
    expect(system).toMatchObject({ quantity: 2, currency: { gp: 200, sp: 7 }, container: "bag", hp: { value: 3 }, equipped: true, attuned: true, identified: false,
      unidentified: { name: "Odd bag" }, uses: { spent: 1 }, proficient: 1, activities: { a: { uses: { spent: 2 } } } });
    expect(system.activities.gone).toBeUndefined();
    expect(system.description).toBeUndefined();
  });
  it("a spell: how it is prepared and whose it is, no coins", () => {
    const { system } = carryState(official(), { type: "spell", system: { method: "pact", prepared: 2, ability: "cha", sourceItem: "class:warlock", currency: { gp: 5 } } }, { physical: false });
    expect(system).toMatchObject({ method: "pact", prepared: 2, ability: "cha", sourceItem: "class:warlock", currency: { gp: 0 } });
  });
  it("the enchantments at work and what came with them; other effects are named", () => {
    const old = { system: { activities: { strike: { flags: { dnd5e: { dependentOn: "Actor.x.Item.y.ActiveEffect.magic" } } }, plain: {} } },
      effects: [effect("magic", null, null, { type: "enchantment" }), effect("rider", DR, "fire", { flags: { dnd5e: { dependentOn: "Actor.x.Item.y.ActiveEffect.magic" } } }), effect("byHand"), effect("own")] };
    const data = keepEnchantments(official(), old);
    expect(data.effects.map(e => e._id)).toEqual(["own", "magic", "rider"]);
    expect(Object.keys(data.system.activities)).toEqual(["a", "strike"]);
    expect(effectsNotCarried(old, official())).toEqual(["byHand"]);
  });
});

describe("what older repairs left", () => {
  const damaged = bare({ effects: structuredClone(colours) });
  it("every choice at work: certain, with or without an original", () => {
    for ( const [own, others] of [[mail(), []], [bare(), [mail()]], [null, [mail()]]] ) {
      expect(wrongCopies(damaged, own, others)).toMatchObject({ ids: ["fire", "cold", "acid"], whole: true, sure: true, reason: "choice" });
    }
  });
  it("one colour only: a choice made, not whole", () => {
    expect(wrongCopies(bare({ effects: [colours[0]] }), mail())).toMatchObject({ ids: ["fire"], whole: false });
  });
  it("another variant's power", () => {
    const air = { effects: [effect("lightning", DR, "lightning")] };
    expect(wrongCopies(bare({ effects: structuredClone(air.effects) }), bare(), [air])).toMatchObject({ reason: "elsewhere", whole: true, sure: true });
    expect(wrongCopies(bare({ effects: structuredClone(air.effects) }), null, [air])).toMatchObject({ reason: "elsewhere", sure: false });
  });
  it("silent on a healthy item, an enchantment's effect, an effect changed by hand", () => {
    expect(wrongCopies(mail(), mail())).toBeNull();
    expect(wrongCopies(bare({ effects: [effect("fire", DR, "fire", { flags: { dnd5e: { dependentOn: "x" } } })] }), mail())).toBeNull();
    expect(wrongCopies(bare({ effects: [effect("fire", DR, "thunder")] }), mail())).toBeNull();
    expect(wrongCopies(bare({ effects: [effect("ac", "system.attributes.ac.bonus", 1)] }), mail(), [mail()])).toBeNull();
  });
  it("reads the backup", () => {
    expect(savedWithout(bare(), ["fire"])).toBe(true);
    expect(savedWithout(damaged, ["fire"])).toBe(false);
    expect(savedWithout(null, ["fire"])).toBe(false);
    const bag = (id, gp) => ({ _id: id, name: id, type: "container", system: { currency: { gp, sp: 0 } } });
    expect(emptiedContainers([bag("a", 200), bag("b", 5), bag("c", 0), bag("d", 9)], [bag("a", 0), bag("b", 2), bag("c", 0)]))
      .toEqual([{ id: "a", name: "a", currency: { gp: 200 } }]);
  });
});

describe("a dormant effect of the item's own original", () => {
  const off = { transfer: true, disabled: true, type: "enchantment" };
  it("is copied when the item can use it, or when no activity is what uses it", () => {
    const reference = { system: { activities: { a: { effects: [{ _id: "profile" }] } } }, effects: [effect("profile", null, null, off), effect("toggle", DR, "fire", { disabled: true })] };
    const facts = { own: true, text: true };
    expect(ids(copyPlan(bare(), reference, facts))).toEqual(["toggle"]);
    expect(ids(copyPlan(bare({ system: reference.system }), reference, facts))).toEqual(["profile", "toggle"]);
    expect(ids(copyPlan(bare(), reference, { ...facts, cited: ["profile"] }))).toEqual(["profile", "toggle"]);
  });
});

describe("corrections of premium data that give a power (owner's decision of 2026-12-31)", () => {
  const split = (item, fixes) => {
    const powers = newPowers(item, withDataFixes(item, fixes).data);
    return { names: powers.map(e => e._id), ...splitPlan(dataFixPlan(item, fixes), powers.map(e => e._id)) };
  };
  const robe = { effect: "robeofstarseffct", create: effect("x", "system.bonuses.abilities.save", "+1") };
  const item = (effects=[]) => ({ system: { activities: {}, uses: { max: "3" } }, effects });
  it("a created effect at work at once is apart from the data corrected beside it", () => {
    const { names, data, powers } = split(item(), [robe, { path: "system.uses.max", value: "6" }]);
    expect(names).toEqual(["robeofstarseffct"]);
    expect(data).toMatchObject({ item: { "system.uses.max": "6" }, effects: [], create: [], fields: ["system.uses.max"] });
    expect(powers).toMatchObject({ item: {}, effects: [], fields: ["effect robeofstarseffct (created)"] });
    expect(powers.create).toHaveLength(1);
  });
  it("so is an effect woken up, or empty until then", () => {
    const off = effect("sleepingeffect01", DR, "poison", { disabled: true });
    expect(split(item([off]), [{ effect: off._id, path: "disabled", value: false }]).names).toEqual([off._id]);
    const empty = effect("emptyeffect00001", "", "");
    const value = [{ key: "system.attributes.movement.fly", value: 40 }];
    expect(split(item([empty]), [{ effect: empty._id, path: "system.changes", value }]).names).toEqual([empty._id]);
  });
  it("a wrong value corrected, a template or an enchantment is no new power", () => {
    const wrong = effect("wrongability0001", "system.abilities.str.value", 2);
    expect(split(item([wrong]), [{ effect: wrong._id, path: "system.changes", value: [{ key: "system.abilities.con.value", value: 2 }] }]).names).toEqual([]);
    const template = { effect: "templateeffect01", create: effect("x", DR, "fire", { transfer: false }) };
    const enchantment = { effect: "enchantment00001", create: effect("x", "system.magicalBonus", 1, { type: "enchantment" }) };
    const { names, powers, data } = split(item(), [template, enchantment]);
    expect([names, powers.fields, data.create.length]).toEqual([[], [], 2]);
  });
});
