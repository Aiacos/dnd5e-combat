/**
 * Arcana Unleashed lot 9, sub-session 6c: the last items to decide — Death's Master (`explode`), Waves of Exhaustion
 * (`temporaryExhaustion`), Evocation Adept (`hitDiceDamage`), Spirit Lantern (`onFell` extended), Cursed Invocation
 * (`source.hasEffectFromTargetOrSummon`), Taisus (`drainSlot`), Living Vitriolic Sphere (a missing effect). Pure bricks, the schema,
 * the shipped entries and their data fixes; the facts against synthetic actors.
 */
import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import { validateEntry, STEP_TYPES, OUTCOME_STEPS, ENTRY_KEYS } from "../module/scripts/core/content/content.mjs";
import { dataFixPlan, validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { highestSlot } from "../module/scripts/core/spells/slot-drain.mjs";
import { validateHitDiceDamage, hitDiceMax, hitDiceDamageOffered, hitDiceChoices } from "../module/scripts/core/damage/hit-dice-damage.mjs";
import { temporaryExhaustionGain, exhaustionAfterRelease, validateTemporaryExhaustion } from "../module/scripts/core/health/hp-moments.mjs";
import { burstCaught, explosionScaling, explosionRadius } from "../module/scripts/core/areas/burst.mjs";
import { actionSound } from "../module/scripts/core/table/action-feedback.mjs";

const facts = Object.fromEntries(["activity.id", "activity.isSpell", "target.hasEffect", "target.creatureType", "source.creatureType",
  "source.summonedByTarget", "source.hasEffectFromTargetOrSummon", "source.hasEffectFromTarget"].map(k => [k, true]));

describe("Taisus, Brain Drain: `drainSlot`", () => {
  it("the highest unexpended slot, a pact slot at its level, the spell slot first at the same level", () => {
    expect(highestSlot({ spell1: { value: 2 }, spell3: { value: 1 }, spell5: { value: 0 } })).toEqual({ key: "spell3", level: 3 });
    expect(highestSlot({ spell2: { value: 1 }, pact: { value: 1, level: 3 } })).toEqual({ key: "pact", level: 3 });
    expect(highestSlot({ spell3: { value: 1 }, pact: { value: 2, level: 3 } })).toEqual({ key: "spell3", level: 3 });
    expect(highestSlot({ pact: { value: 1, level: 3 }, spell3: { value: 1 } })).toEqual({ key: "spell3", level: 3 });
    expect(highestSlot({ spell1: { value: 0 }, pact: { value: 0, level: 5 } })).toBeNull();
    expect(highestSlot(null)).toBeNull();
    expect(highestSlot({ spell0: { value: 3 }, other: { value: 1 } })).toBeNull();
  });

  it("an outcome step without options, refused at a moment without an outcome", () => {
    expect(STEP_TYPES).toContain("drainSlot");
    expect(OUTCOME_STEPS).toContain("drainSlot");
    expect(validateEntry({ triggers: [{ on: "failedSave", do: [{ type: "drainSlot" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "failedSave", do: [{ type: "drainSlot", level: 3 }] }] }, { facts }).join(" ")).toMatch(/takes no option/);
    expect(validateEntry({ triggers: [{ on: "turnStart", do: [{ type: "drainSlot" }] }] }, { facts }).join(" ")).toMatch(/outcome moment/);
  });

  it("the shipped entry: on the failed save of its save activity only", () => {
    expect(CONTENT["brain-drain"].triggers).toEqual([{ on: "failedSave", if: { "activity.id": "EDnYhkZo9t8uEw1d" }, do: [{ type: "drainSlot" }] }]);
    expect(validateEntry(CONTENT["brain-drain"], { facts })).toEqual([]);
  });
});

describe("Waves of Exhaustion: `temporaryExhaustion`", () => {
  it("one level more, never above the cap nor dnd5e's last level; nothing gained at the cap", () => {
    expect(temporaryExhaustionGain(0, { max: 4 })).toEqual({ next: 1, gained: 1 });
    expect(temporaryExhaustionGain(3, { max: 4 })).toEqual({ next: 4, gained: 1 });
    expect(temporaryExhaustionGain(4, { max: 4 })).toEqual({ next: 4, gained: 0 });
    // Already above the cap (another source): never lowered by the spell.
    expect(temporaryExhaustionGain(5, { max: 4 })).toEqual({ next: 5, gained: 0 });
    expect(temporaryExhaustionGain(5, true)).toEqual({ next: 6, gained: 1 });
    expect(temporaryExhaustionGain(6, true)).toEqual({ next: 6, gained: 0 });
  });

  it("the counted levels taken back, never below 0", () => {
    expect(exhaustionAfterRelease(4, 3)).toBe(1);
    expect(exhaustionAfterRelease(2, 3)).toBe(0);
    expect(exhaustionAfterRelease(2, -1)).toBe(2);
  });

  it("the schema: true or { max: 1–6 }", () => {
    expect(ENTRY_KEYS).toContain("temporaryExhaustion");
    expect(validateTemporaryExhaustion(true)).toEqual([]);
    expect(validateTemporaryExhaustion({ max: 4 })).toEqual([]);
    expect(validateTemporaryExhaustion({})).toEqual([]);
    for ( const wrong of [false, { max: 0 }, { max: 7 }, { max: 2.5 }, { cap: 4 }, [4]] ) expect(validateTemporaryExhaustion(wrong)).toHaveLength(1);
    expect(validateEntry({ temporaryExhaustion: { max: 9 } }, { facts })).toHaveLength(1);
  });

  it("the shipped entry: capped at 4; a cast activity added, each wave a Magic action without slot or concentration", () => {
    const entry = CONTENT["waves-of-exhaustion"];
    expect(entry.temporaryExhaustion).toEqual({ max: 4 });
    expect(validateDataFixes(entry.dataFixes)).toEqual([]);
    const spell = { system: { activities: { GRYAmtjbmqTjVCtA: {
      activation: { type: "bonus", override: true, condition: "" }, consumption: { scaling: { allowed: false }, spellSlot: true, targets: [] },
      duration: { units: "inst", concentration: false, override: false } } } }, effects: [] };
    const plan = dataFixPlan(spell, entry.dataFixes);
    expect(plan.item["system.activities.dasWavesCast0000"]).toEqual(expect.objectContaining({ type: "utility", name: "Cast Spell",
      consumption: expect.objectContaining({ spellSlot: true }), duration: { override: false } }));
    expect(plan.item["system.activities.GRYAmtjbmqTjVCtA.activation"]).toEqual(expect.objectContaining({ type: "action", override: true }));
    expect(plan.item["system.activities.GRYAmtjbmqTjVCtA.consumption.spellSlot"]).toBe(false);
    expect(plan.item["system.activities.GRYAmtjbmqTjVCtA.duration"]).toEqual({ units: "inst", concentration: false, override: true });
    // A wave edited by hand (already an action): left alone.
    spell.system.activities.GRYAmtjbmqTjVCtA.activation.type = "reaction";
    expect(dataFixPlan(spell, entry.dataFixes).item["system.activities.GRYAmtjbmqTjVCtA.activation"]).toBeUndefined();
  });
});

describe("Evocation Adept: `hitDiceDamage`", () => {
  const rule = { school: "evo", max: 2, oncePerTurn: true };
  const evocation = { isSpell: true, school: "evo" };

  it("offered before an Evocation spell's damage, with dice left, once per turn", () => {
    expect(hitDiceDamageOffered(rule, evocation, { available: 3 })).toBe(true);
    expect(hitDiceDamageOffered(rule, { isSpell: true, school: "nec" }, { available: 3 })).toBe(false);
    expect(hitDiceDamageOffered(rule, { isSpell: false, school: "evo" }, { available: 3 })).toBe(false);
    expect(hitDiceDamageOffered(rule, evocation, { available: 0 })).toBe(false);
    expect(hitDiceDamageOffered(rule, evocation, { available: 3, usedThisTurn: true })).toBe(false);
    expect(hitDiceDamageOffered({ max: 2 }, evocation, { available: 1, usedThisTurn: true })).toBe(true);
    expect(hitDiceDamageOffered(rule, null, { available: 3 })).toBe(false);
  });

  it("the choices: largest die first, 1 to `max` of each size, never more than the creature has; the formula follows the die", () => {
    expect(hitDiceChoices({ d6: 4, d10: 1, d8: 0 }, rule)).toEqual([
      { die: "d10", count: 1, formula: "1d10" }, { die: "d6", count: 1, formula: "1d6" }, { die: "d6", count: 2, formula: "2d6" }]);
    expect(hitDiceChoices({ d8: 5 }, {})).toHaveLength(hitDiceMax({}));
    expect(hitDiceChoices({}, rule)).toEqual([]);
    expect(hitDiceChoices({ x: 2 }, rule)).toEqual([]);
  });

  it("the schema", () => {
    expect(ENTRY_KEYS).toContain("hitDiceDamage");
    expect(validateHitDiceDamage(rule)).toEqual([]);
    expect(validateHitDiceDamage({})).toEqual([]);
    for ( const wrong of [true, { school: "evocation" }, { max: 0 }, { max: 6 }, { oncePerTurn: false }, { dice: 2 }] ) expect(validateHitDiceDamage(wrong)).toHaveLength(1);
    expect(CONTENT["evocation-adept"]).toEqual({ hitDiceDamage: rule });
    expect(validateEntry(CONTENT["evocation-adept"], { facts })).toEqual([]);
  });
});

describe("Death's Master: `explode`", () => {
  it("the scaling written on the card makes `@scaling` the Hit Dice left (at least 1); the radius is the template's", () => {
    expect(explosionScaling(5)).toBe(4);
    expect(explosionScaling(1)).toBe(0);
    expect(explosionScaling(0)).toBe(0);
    expect(explosionScaling(undefined)).toBe(0);
    expect(explosionRadius({ size: "10", units: "ft", type: "radius" })).toEqual({ radius: 10, units: "ft" });
    expect(explosionRadius({ size: "", units: "ft" })).toBeNull();
    expect(explosionRadius(null)).toBeNull();
    // The creature that explodes is not caught by its own explosion.
    expect(burstCaught(["undead", "a", "b"], "undead", { excludesOrigin: true })).toEqual(["a", "b"]);
  });

  it("the schema: `{ activity }`, at seesDrop only, alone (free) or after a use", () => {
    expect(STEP_TYPES).toContain("explode");
    const ok = { on: "seesDrop", free: true, do: [{ type: "explode", activity: "OaOwBzkJrZOGVUsK" }] };
    expect(validateEntry({ triggers: [ok] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ ...ok, do: [{ type: "use", activity: "jixCMOH0vsVcMDkk" }, ok.do[0]] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ ...ok, on: "isHit" }] }, { facts }).join(" ")).toMatch(/seesDrop/);
    expect(validateEntry({ triggers: [{ ...ok, do: [{ type: "explode" }] }] }, { facts }).join(" ")).toMatch(/explode/);
    expect(validateEntry({ triggers: [{ ...ok, do: [{ type: "explode", activity: "OaOwBzkJrZOGVUsK", radius: 10 }] }] }, { facts })).toHaveLength(1);
  });

  it("the shipped entry: free on an Undead the wizard summoned, else a Reaction and a level 5 slot first; can't take Reactions after", () => {
    const entry = CONTENT["deaths-master"];
    expect(validateEntry(entry, { facts })).toEqual([]);
    expect(entry.noReactions).toBe(true);
    const [own, other] = entry.triggers;
    expect(own).toEqual(expect.objectContaining({ on: "seesDrop", free: true, if: { "source.creatureType": "undead", "source.summonedByTarget": true } }));
    expect(own.do).toEqual([{ type: "explode", activity: "OaOwBzkJrZOGVUsK" }]);
    expect(other.free).toBeUndefined();
    expect(other.if["source.summonedByTarget"]).toBe(false);
    expect(other.do.map(s => s.type)).toEqual(["use", "explode"]);
    expect(other.do[0].activity).toBe("jixCMOH0vsVcMDkk");
  });

  it("its notice is seen and heard by everyone (the `force` sound)", () => {
    expect(actionSound("force", "success")).toBeTruthy();
    const reactions = fs.readFileSync(new URL("../module/scripts/runtime/engine/reactions.mjs", import.meta.url), "utf8");
    expect(reactions).toMatch(/Retour\.Explosion[^\n]*all: true, action: "force"/);
  });
});

describe("Spirit Lantern: `onFell` while lit, near only", () => {
  it("the schema takes `whileEffect` and `nearOnly`, and still the plain form (Dark One's Blessing)", () => {
    expect(validateEntry({ onFell: { radius: 10, units: "ft" } }, { facts })).toEqual([]);
    expect(validateEntry({ onFell: { activity: "zdxmL8SDXy3CoYio", radius: 60, units: "ft", whileEffect: "FJXl8MeHlYXfromV", nearOnly: true } }, { facts })).toEqual([]);
    expect(validateEntry({ onFell: { radius: 60, units: "ft", whileEffect: "short" } }, { facts }).join(" ")).toMatch(/whileEffect/);
    expect(validateEntry({ onFell: { radius: 60, units: "ft", nearOnly: false } }, { facts }).join(" ")).toMatch(/nearOnly/);
    expect(validateEntry({ onFell: { radius: 60, units: "ft", anyone: true } }, { facts }).join(" ")).toMatch(/unknown key/);
  });

  it("the shipped entry: a soul fragment back within 60 feet while lit; Ward Ally; Repair Undead on an Undead only", () => {
    const entry = CONTENT["spirit-lantern"];
    expect(validateEntry(entry, { facts })).toEqual([]);
    expect(entry.onFell).toEqual({ activity: "zdxmL8SDXy3CoYio", radius: 60, units: "ft", whileEffect: "FJXl8MeHlYXfromV", nearOnly: true });
    expect(entry.triggers[0]).toEqual(expect.objectContaining({ on: "preAttackRoll", via: "effect", fromEffect: "QaUMr6W5LmvlKejb",
      do: [{ type: "disadvantage" }] }));
    expect(entry.targets.unaffectedIf).toEqual({ "activity.id": "ES0ZDNTqVOnWYJDi", not: { "target.creatureType": "undead" } });
  });

  it("runtime: an activity without a roll is only used (no rollDamage on a utility), every distinct `onFell` item plays", () => {
    const felled = fs.readFileSync(new URL("../module/scripts/runtime/characters/felled.mjs", import.meta.url), "utf8");
    expect(felled).toMatch(/typeof activity\.rollDamage === "function"/);
    expect(felled).toMatch(/for \( const found of fellRulesOf\(token\.actor\) \)/);
    expect(felled).not.toMatch(/fellRuleOf\(/);
  });
});

describe("Living Vitriolic Sphere, Spell Mimicry: the lingering acid", () => {
  it("the missing effect is created and given to the save; at the end of the bearer's turn, the follow-up damage, then it goes", () => {
    const entry = CONTENT["spell-mimicry-vitriolic-sphere"];
    expect(validateEntry(entry, { facts })).toEqual([]);
    expect(validateDataFixes(entry.dataFixes)).toEqual([]);
    const mimicry = { system: { activities: { CvW0tKkSbKydWPqF: { effects: [] }, uiyCDT7ZnaPoiKrz: { type: "damage" } } }, effects: [] };
    const plan = dataFixPlan(mimicry, entry.dataFixes);
    expect(plan.create).toEqual([expect.objectContaining({ _id: "dasVitriolAcid00", transfer: false,
      duration: { value: 1, units: "turns", expiry: "turnStart" } })]);
    expect(plan.item["system.activities.CvW0tKkSbKydWPqF.effects"]).toEqual([{ _id: "dasVitriolAcid00", onSave: false }]);
    // The same declaration as the spell's, on the added effect.
    expect(entry.triggers).toEqual([{ on: "endOfTurn", via: "effect", fromEffect: "dasVitriolAcid00",
      do: [{ type: "damage", to: "bearer", activity: "uiyCDT7ZnaPoiKrz" }, { type: "remove" }] }]);
    expect(CONTENT["vitriolic-sphere"].triggers[0].do.map(s => s.type)).toEqual(entry.triggers[0].do.map(s => s.type));
  });
});

describe("Cursed Invocation: the attacker cursed by the vestige, against the vestige or its warlock", () => {
  it("the shipped declaration, beside Healing Touch and Fiendish Swap", () => {
    const entry = CONTENT["divine-power"];
    expect(validateEntry(entry, { facts })).toEqual([]);
    expect(entry.cures).toEqual(["blinded", "deafened", "poisoned"]);
    expect(entry.triggers).toEqual([{ on: "preAttackRoll", via: "effect", fromEffect: "88izIamYdf7hlzLq",
      if: { "source.hasEffectFromTargetOrSummon": { item: "divine-power", effect: "88izIamYdf7hlzLq" } }, do: [{ type: "disadvantage" }] }]);
  });
});

describe("6c facts: a summon's effect counts as its summoner's; summoned by the target", () => {
  let factsFor, summonerOf;
  const docs = new Map();
  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined },
      i18n: { localize: k => k, format: k => k, lang: "en" }, messages: { get: () => null } };
    globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.CONFIG ??= { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
    globalThis.canvas = null;
    globalThis.fromUuidSync = uuid => docs.get(uuid) ?? null;
    await import("../module/scripts/adapter/monsters/running-water.mjs");   // same load order as concentration-bearer.test.mjs
    ({ factsFor, summonerOf } = await import("../module/scripts/adapter/engine/facts.mjs"));
  });

  let n = 0;
  /** An actor, summoned by `summoner` (through an item of it) when given. */
  function actor(name, summoner=null) {
    const a = { id: name, uuid: `Actor.${name}`, name, appliedEffects: [], effects: [], items: [],
      getFlag: (scope, key) => (((scope === "dnd5e") && summoner) ? { summon: { origin: from }, "summon.origin": from }[key] : undefined) };
    const from = summoner ? summonItem(summoner).uuid : null;
    return a;
  }
  function summonItem(owner) {
    const item = { documentName: "Item", id: `sum${++n}`, uuid: `${owner.uuid}.Item.sum${n}`, actor: owner, system: { identifier: "summon" }, effects: new Map() };
    docs.set(item.uuid, item);
    return item;
  }
  function item(owner, identifier) {
    const it = { documentName: "Item", id: `it${++n}`, uuid: `${owner.uuid}.Item.it${n}`, type: "feat", name: identifier, actor: owner,
      system: { identifier }, flags: {}, effects: new Map([["88izIamYdf7hlzLq", { id: "88izIamYdf7hlzLq" }]]) };
    docs.set(it.uuid, it);
    owner.items.push(it);
    return it;
  }
  function curse(bearer, from) {
    const effect = { id: "88izIamYdf7hlzLq", name: "Cursed", origin: from.uuid, statuses: new Set(), system: { origin: { item: from.uuid } },
      disabled: false, isSuppressed: false, _stats: {}, getFlag: () => undefined };
    bearer.appliedEffects.push(effect);
    bearer.effects.push(effect);
  }

  it("summonerOf: the actor of the summoning item, never itself, null without the flag", () => {
    const warlock = actor("warlock");
    const vestige = actor("vestige", warlock);
    expect(summonerOf(vestige)).toBe(warlock);
    expect(summonerOf(warlock)).toBeNull();
    expect(summonerOf(null)).toBeNull();
  });

  it("the attacker cursed by the vestige: Disadvantage against the vestige and the warlock, not against anyone else", () => {
    const warlock = actor("warlock"); const vestige = actor("vestige", warlock);
    const foe = actor("foe"); const bystander = actor("bystander");
    curse(foe, item(vestige, "divine-power"));
    const spec = { item: "divine-power", effect: "88izIamYdf7hlzLq" };
    expect(factsFor({ source: foe, target: vestige })["source.hasEffectFromTargetOrSummon"](spec)).toBe(true);
    expect(factsFor({ source: foe, target: warlock })["source.hasEffectFromTargetOrSummon"](spec)).toBe(true);
    expect(factsFor({ source: foe, target: bystander })["source.hasEffectFromTargetOrSummon"](spec)).toBe(false);
    // Non-regression: the plain fact still asks for the target itself.
    expect(factsFor({ source: foe, target: warlock })["source.hasEffectFromTarget"](spec)).toBe(false);
    expect(factsFor({ source: foe, target: vestige })["source.hasEffectFromTarget"](spec)).toBe(true);
  });

  it("source.summonedByTarget: the creature that fell was summoned by the one that sees it", () => {
    const wizard = actor("wizard"); const other = actor("other");
    const skeleton = actor("skeleton", wizard); const wild = actor("wild");
    expect(factsFor({ source: skeleton, target: wizard })["source.summonedByTarget"](true)).toBe(true);
    expect(factsFor({ source: skeleton, target: other })["source.summonedByTarget"](false)).toBe(true);
    expect(factsFor({ source: wild, target: wizard })["source.summonedByTarget"](true)).toBe(false);
    expect(factsFor({ source: wild, target: wizard })["source.summonedByTarget"](false)).toBe(true);
  });
});
