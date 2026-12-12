import { describe, it, expect, beforeAll } from "vitest";
import { somaticBlocked, handsUsed, handsCheckedFor, stackHands, otherHandBusy, spellWeaponGrip, weaponIsFocus } from "../module/scripts/core/spells/hands.mjs";
import { conditionUseIssues } from "../module/scripts/core/effects/conditions.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { SHIPPED } from "../module/scripts/content/index.mjs";

// §409 (issue #44, batch 2): the free hand for the somatic component; the Incapacitated creature casting a ritual or a long spell.
const mace = { name: "Masse", hands: 1, armament: true };
const shield = { name: "Bouclier", hands: 1, armament: true };
const staff = { name: "Bâton", hands: 1, focus: true, armament: true };
const greatsword = { name: "Épée à deux mains", hands: 2, twoHanded: true, armament: true };
const torch = { name: "Torche", hands: 1 };
const crystal = { name: "Cristal", hands: 1, focus: true };
const spell = (held, extra={}) => ({ spell: true, somatic: true, material: false, held, ...extra });

describe("somaticBlocked", () => {
  it("a free hand: the spell goes through", () => {
    expect(somaticBlocked(spell([]))).toBeNull();
    expect(somaticBlocked(spell([mace]))).toBeNull();
    expect(somaticBlocked(spell([staff]))).toBeNull();
  });

  it("two hands taken: refused, with what occupies them", () => {
    expect(somaticBlocked(spell([mace, shield]))).toEqual({ items: ["Masse", "Bouclier"] });
    expect(somaticBlocked(spell([shield, torch]))).toEqual({ items: ["Bouclier", "Torche"] });
  });

  it("a two-handed weapon takes only one hand outside the attack (2024)", () => {
    expect(handsUsed([greatsword])).toBe(1);
    expect(somaticBlocked(spell([greatsword]))).toBeNull();
    expect(somaticBlocked(spell([greatsword, shield]))).not.toBeNull();
  });

  it("the focus hand is enough if the spell also has a material component", () => {
    expect(somaticBlocked(spell([crystal, shield], { material: true }))).toBeNull();
    expect(somaticBlocked(spell([crystal, shield], { material: false }))).toEqual({ items: ["Cristal", "Bouclier"] });
    expect(somaticBlocked(spell([mace, shield], { material: true }))).not.toBeNull();
  });

  it("War Caster: weapons and shield in hand, not a torch", () => {
    expect(somaticBlocked(spell([mace, shield], { freeSomatic: true }))).toBeNull();
    expect(somaticBlocked(spell([shield, torch], { freeSomatic: true }))).not.toBeNull();
  });

  it("without an S component, component removed (Subtle Spell), not a spell: nothing", () => {
    expect(somaticBlocked(spell([mace, shield], { somatic: false }))).toBeNull();
    expect(somaticBlocked(spell([mace, shield], { waived: true }))).toBeNull();
    expect(somaticBlocked({ spell: false, somatic: true, held: [mace, shield] })).toBeNull();
  });
});

describe("handsCheckedFor", () => {
  it("player characters by default, all, or nobody", () => {
    expect(handsCheckedFor("pc", true)).toBe(true);
    expect(handsCheckedFor("pc", false)).toBe(false);
    expect(handsCheckedFor(undefined, true)).toBe(true);
    expect(handsCheckedFor("all", false)).toBe(true);
    expect(handsCheckedFor("off", true)).toBe(false);
  });
});

describe("Incapacitated: long spells, rituals, long activities", () => {
  it("a cast spell is refused, whatever its cost", () => {
    expect(conditionUseIssues({ statuses: ["paralyzed"], cost: null, castsSpell: true })).toEqual(["incapacitatedCasting"]);
    expect(conditionUseIssues({ statuses: ["stunned"], cost: "action", castsSpell: true })).toEqual(["incapacitated"]);
  });

  it("an activity of one minute or more too", () => {
    expect(conditionUseIssues({ statuses: ["unconscious"], cost: null, longActivation: true })).toEqual(["incapacitatedCasting"]);
  });

  it("without an incapacitating condition, nothing; without a long spell or activity, as before", () => {
    expect(conditionUseIssues({ statuses: [], cost: null, castsSpell: true })).toEqual([]);
    expect(conditionUseIssues({ statuses: ["incapacitated"], cost: null })).toEqual([]);
  });
});

describe("contenu `freeSomatic`", () => {
  it("War Caster declares it, the key is validated", () => {
    expect(SHIPPED["war-caster"]?.freeSomatic).toBe(true);
    expect(validateEntry({ freeSomatic: true })).toEqual([]);
    expect(validateEntry({ freeSomatic: "yes" }).length).toBeGreaterThan(0);
  });
});

describe("§592: a stack held in both hands (Combat UI §82)", () => {
  it("stackHands: 2 only for a stack of two or more held in both hands of the set in hand", () => {
    expect(stackHands("d", 2, ["d", "d"])).toBe(2);
    expect(stackHands("d", 1, ["d", "d"])).toBe(1);
    expect(stackHands("d", 2, ["d", null])).toBe(1);
    expect(stackHands("d", 2, ["d", "s"])).toBe(1);
    expect(stackHands("d", 3, null)).toBe(1);
  });

  it("a pair of daggers in both hands blocks a somatic spell, as two daggers do", () => {
    const pair = [{ id: "d", name: "Daggers", hands: 2, armament: true }];
    expect(somaticBlocked({ spell: true, somatic: true, held: pair })).toEqual({ items: ["Daggers"] });
    expect(somaticBlocked({ spell: true, somatic: true, held: [{ id: "d", name: "Daggers", hands: 1, armament: true }] })).toBe(null);
  });

  it("a stack in both hands fills the other hand for its own attack (Versatile grip)", () => {
    expect(otherHandBusy([{ id: "s", name: "Spears", hands: 2 }], "s")).toBe(true);
    expect(otherHandBusy([{ id: "s", name: "Spear", hands: 1 }], "s")).toBe(false);
    expect(otherHandBusy([{ id: "g", name: "Greatsword", hands: 2, twoHanded: true }], "g")).toBe(false);
  });

  it("a spell weapon offers to put the pair away", () => {
    const grip = spellWeaponGrip([{ id: "d", name: "Daggers", hands: 2 }]);
    expect(grip.free).toBe(false);
    expect(grip.choices.map(h => h.id)).toEqual(["d"]);
  });
});

// #320: a weapon that is the spell's Material component frees its hand for the Somatic component (PHB 2024 p. 237); a feature can make
// a held weapon a Spellcasting Focus for the spells of one class (Valor Bard, Bladesinger, Battle Smith).
describe("#320: weaponMaterial — the hand holding the material weapon performs the Somatic component", () => {
  const sword = { name: "Sword", hands: 1, armament: true, weapon: true, melee: true, standard: true };
  const bow = { name: "Bow", hands: 2, twoHanded: true, armament: true, weapon: true, melee: false, standard: true };
  const blade = (held, weaponMaterial, extra={}) => spell(held, { material: true, weaponMaterial, ...extra });

  it("a Melee weapon in hand: both kinds of material weapon pass, with a shield in the other hand", () => {
    expect(somaticBlocked(blade([sword, shield], "melee"))).toBeNull();
    expect(somaticBlocked(blade([sword, shield], "weapon"))).toBeNull();
    expect(somaticBlocked(blade([sword, torch], "weapon"))).toBeNull();
  });

  it("a Ranged weapon serves a spell that takes any weapon, not one that takes a Melee weapon", () => {
    expect(somaticBlocked(blade([bow, shield], "weapon"))).toBeNull();
    expect(somaticBlocked(blade([bow, shield], "melee"))).toEqual({ items: ["Bow", "Bouclier"] });
  });

  it("a shield is never the material weapon; no weapon in hand, the hands stay full", () => {
    expect(somaticBlocked(blade([shield, torch], "weapon"))).toEqual({ items: ["Bouclier", "Torche"] });
    expect(somaticBlocked(blade([mace, shield], "weapon"))).not.toBeNull();   // a held item without the weapon mark
  });

  it("without a Material component, the key does nothing", () => {
    expect(somaticBlocked(blade([sword, shield], "weapon", { material: false }))).toEqual({ items: ["Sword", "Bouclier"] });
    expect(somaticBlocked(blade([sword, shield], null))).not.toBeNull();
  });

  it("§663 proficient: only a weapon the caster is proficient with (True Strike)", () => {
    expect(somaticBlocked(blade([{ ...bow, proficient: true }, shield], "proficient"))).toBeNull();
    expect(somaticBlocked(blade([{ ...sword, proficient: false }, shield], "proficient"))).toEqual({ items: ["Sword", "Bouclier"] });
    expect(somaticBlocked(blade([sword, shield], "proficient"))).not.toBeNull();   // no proficiency mark: not proficient
  });

  it("the weapon's worth is not read: a weapon with no price passes", () => {
    expect(somaticBlocked(blade([{ ...sword, price: 0 }, shield], "weapon"))).toBeNull();
  });
});

describe("#320: weaponIsFocus", () => {
  const sword = { name: "Sword", weapon: true, melee: true, standard: true, proficient: true };
  const bow = { name: "Bow", weapon: true, melee: false, standard: true, proficient: true };
  const chair = { name: "Chair", weapon: true, melee: true, standard: false, proficient: false };

  it("weapons: any, melee, standard (Simple or Martial)", () => {
    expect(weaponIsFocus([{ weapons: "any" }], chair)).toBe(true);
    expect(weaponIsFocus([{ weapons: "melee" }], sword)).toBe(true);
    expect(weaponIsFocus([{ weapons: "melee" }], bow)).toBe(false);
    expect(weaponIsFocus([{ weapons: "standard" }], bow)).toBe(true);
    expect(weaponIsFocus([{ weapons: "standard" }], chair)).toBe(false);
  });

  it("proficient: only a weapon the bearer is proficient with", () => {
    expect(weaponIsFocus([{ weapons: "melee", proficient: true }], sword)).toBe(true);
    expect(weaponIsFocus([{ weapons: "melee", proficient: true }], chair)).toBe(false);
    expect(weaponIsFocus([{ weapons: "melee" }], chair)).toBe(true);
  });

  it("class: only for a spell of that class", () => {
    const rule = [{ weapons: "melee", proficient: true, class: "wizard" }];
    expect(weaponIsFocus(rule, sword, "wizard")).toBe(true);
    expect(weaponIsFocus(rule, sword, "cleric")).toBe(false);
    expect(weaponIsFocus(rule, sword)).toBe(false);
    expect(weaponIsFocus([{ weapons: "melee", class: "cleric" }, { weapons: "any", class: "wizard" }], bow, "wizard")).toBe(true);
  });

  it("not a weapon (shield, focus, light), no rule: false", () => {
    expect(weaponIsFocus([{ weapons: "any" }], { name: "Shield", armament: true })).toBe(false);
    expect(weaponIsFocus([{ weapons: "any" }], crystal)).toBe(false);
    expect(weaponIsFocus([], sword)).toBe(false);
    expect(weaponIsFocus(null, sword)).toBe(false);
  });
});

describe("#320: content keys weaponMaterial and weaponFocus", () => {
  it("validateEntry: weaponMaterial is weapon, melee or proficient", () => {
    expect(validateEntry({ weaponMaterial: "weapon" })).toEqual([]);
    expect(validateEntry({ weaponMaterial: "proficient" })).toEqual([]);
    expect(validateEntry({ weaponMaterial: "melee" })).toEqual([]);
    for ( const bad of ["ranged", true, null, ["melee"]] ) expect(validateEntry({ weaponMaterial: bad }).length).toBeGreaterThan(0);
  });

  it("validateEntry: weaponFocus { weapons, proficient?: true, class? }", () => {
    expect(validateEntry({ weaponFocus: { weapons: "any" } })).toEqual([]);
    expect(validateEntry({ weaponFocus: { weapons: "standard", class: "bard" } })).toEqual([]);
    expect(validateEntry({ weaponFocus: { weapons: "melee", proficient: true, class: "wizard" } })).toEqual([]);
    expect(validateEntry({ weaponFocus: { weapons: "standard", class: "bard", list: true } })).toEqual([]);   // §665
    for ( const bad of [true, "melee", { weapons: "ranged" }, {}, { weapons: "any", proficient: false }, { weapons: "any", class: "" },
      { weapons: "any", class: 3 }, { weapons: "any", focus: true }, [{ weapons: "any" }],
      { weapons: "any", list: true }, { weapons: "any", class: "bard", list: false }] ) {
      expect(validateEntry({ weaponFocus: bad }).length).toBeGreaterThan(0);
    }
  });

  it("the five spells whose Material component is a weapon", () => {
    expect(SHIPPED["booming-blade"]?.weaponMaterial).toBe("melee");
    expect(SHIPPED["steel-wind-strike"]?.weaponMaterial).toBe("melee");
    for ( const id of ["conjure-barrage", "conjure-volley"] ) expect(SHIPPED[id]?.weaponMaterial).toBe("weapon");
    // §663: True Strike's Material component is a weapon the caster is proficient with (PHB 2024).
    expect(SHIPPED["true-strike"]?.weaponMaterial).toBe("proficient");
  });

  it("the three features that make a held weapon a Spellcasting Focus", () => {
    expect(SHIPPED["martial-training"]?.weaponFocus).toEqual({ weapons: "standard", class: "bard", list: true });
    expect(SHIPPED["training-in-war-and-song"]?.weaponFocus).toEqual({ weapons: "melee", proficient: true, class: "wizard" });
    expect(SHIPPED["battle-ready"]?.weaponFocus).toEqual({ weapons: "any", proficient: true, class: "artificer" });
    for ( const id of ["martial-training", "training-in-war-and-song", "battle-ready"] ) expect(validateEntry(SHIPPED[id])).toEqual([]);
  });
});

describe("#320: somaticBlockOf / withWeaponFoci (adapter)", () => {
  let somaticBlockOf, withWeaponFoci, castingHands;
  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined },
      time: { worldTime: 0 } };
    globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.CONFIG ??= { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
    globalThis.fromUuidSync ??= () => null;
    globalThis.canvas = null;
    ({ somaticBlockOf, withWeaponFoci, castingHands } = await import("../module/scripts/adapter/spells/hands.mjs"));
  });

  const weapon = (id, kind, { proficient=true, properties=[] }={}) => ({ id, name: id, type: "weapon",
    system: { identifier: id, equipped: true, quantity: 1, type: { value: kind }, properties: new Set(properties),
      attackType: kind.endsWith("M") ? "melee" : "ranged", prof: { multiplier: proficient ? 1 : 0 } } });
  const feature = identifier => ({ id: identifier, name: identifier, type: "feat", system: { identifier } });
  const castOf = ({ sourceItem="", properties=["somatic", "material"] }={}) => ({ id: "s", name: "Spell", type: "spell",
    system: { identifier: "das-test-spell", sourceItem, properties: new Set(properties) } });
  const bladesinger = (held, classes={ wizard: {} }) => ({ type: "character", items: [feature("training-in-war-and-song"), ...held], classes });
  const use = (actor, spell) => somaticBlockOf({ actor, item: spell });

  it("castingHands marks a held weapon: Melee, Simple or Martial, proficient", () => {
    const [sword, bow] = castingHands({ items: [weapon("sword", "martialM"), weapon("bow", "simpleR", { proficient: false })] });
    expect(sword).toMatchObject({ weapon: true, melee: true, standard: true, proficient: true });
    expect(bow).toMatchObject({ weapon: true, melee: false, standard: true, proficient: false });
  });

  it("Training in War and Song: a Wizard spell with S and M passes with a proficient Melee weapon and another weapon in hand", () => {
    const actor = bladesinger([weapon("sword", "martialM"), weapon("dagger", "simpleM")]);
    expect(use(actor, castOf({ sourceItem: "class:wizard" }))).toBeNull();
    // Without the feature, the same hands block the spell.
    expect(use({ ...actor, items: actor.items.slice(1) }, castOf({ sourceItem: "class:wizard" }))).toEqual({ items: ["sword", "dagger"] });
  });

  it("a spell filed under another class is refused", () => {
    const actor = bladesinger([weapon("sword", "martialM"), weapon("dagger", "simpleM")], { wizard: {}, cleric: {} });
    expect(use(actor, castOf({ sourceItem: "class:cleric" }))).toEqual({ items: ["sword", "dagger"] });
  });

  it("a spell filed under no class counts as the rule's class when the caster has it", () => {
    const held = [weapon("sword", "martialM"), weapon("dagger", "simpleM")];
    expect(use(bladesinger(held), castOf())).toBeNull();
    expect(use(bladesinger(held, { cleric: {} }), castOf())).not.toBeNull();
  });

  it("a weapon the caster is not proficient with is no focus; a Somatic without Material stays refused", () => {
    const actor = bladesinger([weapon("sword", "martialM", { proficient: false }), weapon("dagger", "simpleM", { proficient: false })]);
    expect(use(actor, castOf({ sourceItem: "class:wizard" }))).toEqual({ items: ["sword", "dagger"] });
    const proficient = bladesinger([weapon("sword", "martialM"), weapon("dagger", "simpleM")]);
    expect(use(proficient, castOf({ sourceItem: "class:wizard", properties: ["somatic"] }))).toEqual({ items: ["sword", "dagger"] });
  });

  it("withWeaponFoci leaves a shield and a Ranged weapon alone for the Bladesinger", () => {
    const actor = bladesinger([]);
    const held = [{ id: "b", name: "Bow", hands: 2, twoHanded: true, weapon: true, melee: false, proficient: true }, { id: "sh", name: "Shield", hands: 1, armament: true }];
    expect(withWeaponFoci(actor, castOf({ sourceItem: "class:wizard" }), held).some(h => h.focus)).toBe(false);
  });

  it("Booming Blade: the Melee weapon that is its material frees the Somatic hand", () => {
    const booming = { ...castOf(), system: { ...castOf().system, identifier: "booming-blade" } };
    const shieldItem = { id: "sh", name: "Shield", type: "equipment", system: { equipped: true, identifier: "shield", type: { value: "shield" } } };
    expect(use({ type: "character", items: [weapon("sword", "martialM"), shieldItem], classes: {} }, booming)).toBeNull();
    expect(use({ type: "character", items: [weapon("bow", "martialR"), shieldItem], classes: {} }, booming)).toEqual({ items: ["bow", "Shield"] });
  });
});
