import { describe, it, expect } from "vitest";
import { readText } from "../module/scripts/core/text/spell-text.mjs";

/**
 * The text reader's fix loop, family by family (journal §609 onwards). Every text here is INVENTED: it imitates the wording of a
 * printed spell (2014 or 2024), never the words of a book.
 */
const HEAD = ["Gloom Snare", "2nd-level enchantment", "Casting Time: 1 action", "Range: 60 feet", "Components: V, S", "Duration: 1 minute"].join("\n");
const read = body => readText({ text: `${HEAD}\n${body}`, language: "fr" });
const statuses = r => r.mechanics.filter(m => m.kind === "outcomeStatus").map(m => `${m.values.status}:${m.values.on}:${m.confidence}`);

describe("family 1: conditions said outside « On a failed save, … has the X condition »", () => {
  it("reads the 2014 « If it fails the saving throw, it is charmed »", () => {
    expect(statuses(read("A creature you can see makes a Wisdom saving throw. If it fails the saving throw, it is charmed by you for the duration."))).toEqual(["charmed:failedSave:exact"]);
  });
  it("reads a condition after damage and « and it is »", () => {
    expect(statuses(read("Each creature in a 10-foot cube makes a Constitution saving throw. On a failed save, a creature takes 2d6 cold damage, and it is blinded until the end of your next turn."))).toEqual(["blinded:failedSave:exact"]);
  });
  it("reads « On a failure » and « knocked prone »", () => {
    expect(statuses(read("The target makes a Strength saving throw. On a failure, it is knocked prone."))).toEqual(["prone:failedSave:exact"]);
  });
  it("reads « must succeed … or take X damage and have the Y condition »", () => {
    expect(statuses(read("The target must succeed on a Wisdom saving throw or take 3d8 psychic damage and have the Frightened condition."))).toEqual(["frightened:failedSave:exact"]);
  });
  it("reads « Failed Save: » headings and « Unless the save succeeds »", () => {
    expect(statuses(read("The target makes a Constitution saving throw. Failed Save: The target has the Restrained condition."))).toEqual(["restrained:failedSave:exact"]);
    expect(statuses(read("The target makes a Wisdom saving throw. Unless the save succeeds, the target is deafened for 1 minute."))).toEqual(["deafened:failedSave:exact"]);
  });
  it("proposes a condition said alone after the save sentence as a guess (unticked)", () => {
    expect(statuses(read("The target makes a Dexterity saving throw. On a failed save, it takes 2d8 force damage. The target also has the Prone condition."))).toEqual(["prone:failedSave:guess"]);
  });
  it("leaves a count of failed saves and a second save to the repeated-save reader", () => {
    expect(statuses(read("The target makes a Wisdom saving throw. If it fails its saves three times, it is petrified."))).toEqual([]);
    expect(statuses(read("A creature makes a Wisdom saving throw. If the target fails the second save, it is unconscious."))).toEqual([]);
  });
  it("does not read a condition with no save before it", () => {
    expect(statuses(read("You touch a willing creature. The target has the Invisible condition until the spell ends."))).toEqual([]);
  });
});

const SELF = HEAD.replace("Range: 60 feet", "Range: Self");
const effects = body => readText({ text: `${SELF}\n${body}`, language: "en" }).mechanics
  .filter(m => m.kind === "activeEffect").map(m => [m.values, m.confidence]);

describe("family 2: buffs read with values a dnd5e effect can be built from", () => {
  it("reads damage Resistance with its types", () => {
    expect(effects("You have Resistance to Fire and Cold damage until the spell ends.")).toEqual([[{ what: "resistance", types: ["fire", "cold"] }, "exact"]]);
  });
  it("reads an AC bonus, a minimum AC and a Speed increase", () => {
    expect(effects("It gains a +2 bonus to AC, and its Speed increases by 10 feet.")).toEqual([
      [{ what: "ac", bonus: 2 }, "exact"], [{ what: "speed", movement: "walk", op: "add", value: 10 }, "exact"]]);
    expect(effects("Your AC can't be less than 16.")).toEqual([[{ what: "acMin", value: 16 }, "exact"]]);
  });
  it("reads a Fly Speed, Advantage on listed saves and Temporary Hit Points", () => {
    expect(effects("You gain a flying speed of 40 feet.")).toEqual([[{ what: "speed", movement: "fly", op: "upgrade", value: 40 }, "exact"]]);
    expect(effects("You have Advantage on Wisdom saving throws.")).toEqual([[{ what: "saveMode", abilities: ["wis"], mode: 1 }, "exact"]]);
    expect(effects("You gain 8 Temporary Hit Points.")).toEqual([[{ what: "tempHp", formula: "8" }, "exact"]]);
  });
  it("keeps a conditional buff or an option as a guess", () => {
    expect(effects("While you stand in shadow, you have Resistance to Necrotic damage.")).toEqual([[{ what: "resistance", types: ["necrotic"] }, "guess"]]);
    expect(effects("You have Advantage on saving throws to avoid the Charmed condition.")).toEqual([]);
  });
});

const SAVE = "The target makes a Wisdom saving throw.";
const rules = (body, head = HEAD) => readText({ text: `${head}\n${body}`, language: "en" }).mechanics
  .filter(m => ["repeatSave", "attackModifier", "saveAdvantage", "actionEnds"].includes(m.kind))
  .map(m => `${m.kind}:${m.recipe ?? "-"}:${m.confidence}${m.covered ? ":covered" : ""}`);

describe("family 3: repeated saves, Advantage on attacks and saves, escapes", () => {
  it("reads a repeated save said in any order, with a described subject", () => {
    expect(rules(`${SAVE} On a failed save, it has the Stunned condition. A stunned target can make a Wisdom saving throw at the end of each of its turns, ending the effect on itself on a success.`))
      .toEqual(["repeatSave:repeatSave:exact"]);
    expect(rules(`${SAVE} At the start of each of its turns, the Restrained target repeats the save, ending the spell on itself on a success.`)).toEqual(["repeatSave:repeatSave:exact"]);
    expect(rules(`${SAVE} Each time the target takes damage, it can repeat the saving throw, ending the effect on itself on a success.`)).toEqual(["repeatSave:repeatSave:exact"]);
  });
  it("keeps a repeated save a guess when a success may not end it, and never reads the caster's turns", () => {
    expect(rules(`${SAVE} A Restrained target makes another Constitution saving throw at the end of each of its turns.`)).toEqual(["repeatSave:repeatSave:guess"]);
    expect(rules(`${SAVE} If a frightened creature ends its turn where it can't see you, it can repeat the saving throw, ending the effect on itself on a success.`)).toEqual(["repeatSave:repeatSave:guess"]);
    expect(rules("At the end of each of your turns, each creature in the area makes a Dexterity saving throw.")).toEqual([]);
  });
  it("reads Advantage against the bearer of the item's effect, with its side and the attacker's sight", () => {
    const r = readText({ text: `${HEAD}\n${SAVE} On a failed save, the target glows. Attack rolls against the target have Advantage if the attacker can see it.`, language: "en" });
    const m = r.mechanics.find(x => x.kind === "attackModifier");
    expect([m.recipe, m.confidence, m.recipeValues]).toEqual(["bearerAttackModifier", "exact", { mode: "advantage", side: "againstBearer", condition: [{ fact: "source.seesTarget" }] }]);
    expect(rules("For the duration, any creature has Disadvantage on attack rolls against you.", SELF)).toEqual(["attackModifier:bearerAttackModifier:exact"]);
    expect(rules(`${SAVE} On a failed save, the target has Disadvantage on attack rolls for the duration.`)).toEqual(["attackModifier:bearerAttackModifier:exact"]);
  });
  it("keeps a narrowed attack modifier a guess (a choice of creatures, an aura, concentration)", () => {
    expect(rules("For the duration, creatures of your choice have Disadvantage on attack rolls against you.", SELF)).toEqual(["attackModifier:bearerAttackModifier:guess"]);
    expect(rules("While in the aura, creatures have Disadvantage on attack rolls against them.", SELF)).toEqual(["attackModifier:bearerAttackModifier:guess"]);
    // Under concentration, the caster's concentration effect comes from the same item: the engine would apply the rule to the caster too.
    expect(rules(`${SAVE} On a failed save, the target glows. Attack rolls against the target have Advantage.`, HEAD.replace("Duration: 1 minute", "Duration: Concentration, up to 1 minute")))
      .toEqual(["attackModifier:bearerAttackModifier:guess"]);
  });
  it("reads a feature's Advantage on saves against conditions or magic; a spell's is a guess", () => {
    expect(rules("You have Advantage on saving throws against being Charmed or Frightened.", "Iron Mind\nFeat")).toEqual(["saveAdvantage:saveAdvantage:exact"]);
    expect(rules("You have Advantage on saving throws against spells and other magical effects.", "Spell Guard\nFeat")).toEqual(["saveAdvantage:saveAdvantage:exact"]);
    expect(rules("For the duration, you have Advantage on saving throws against being Frightened.", SELF)).toEqual(["saveAdvantage:saveAdvantage:guess"]);
  });
  it("reads an escape by an action, for the condition the spell applies; the engine already plays a written escape from Restrained", () => {
    expect(rules(`${SAVE} On a failed save, it has the Restrained condition. A Restrained creature can take an action to make a Strength (Athletics) check against your spell save DC, ending the condition on itself on a success.`))
      .toEqual(["actionEnds:actionEnds:exact:covered"]);
    expect(rules(`${SAVE} On a failed save, it has the Grappled condition. The Grappled target can use its action to make an Acrobatics check against your spell save DC.`)).toEqual(["actionEnds:actionEnds:exact"]);
    expect(rules(`${SAVE} On a failed save, it has the Restrained condition. The target or a creature within reach of it can take an action to make a Strength (Athletics) check against your spell save DC.`))
      .toEqual(["actionEnds:actionEnds:guess:covered"]);
    expect(rules(`${SAVE} On a failed save, it has the Paralyzed condition. The target can use its action to make a Strength (Athletics) check against your spell save DC, ending the effect on itself on a success.`))
      .toEqual(["actionEnds:actionEnds:exact"]);
  });
});

describe("family 4: summon spells with an embedded stat block", () => {
  const SUMMON = ["Call Lantern Wisp", "Level 3 Conjuration", "Casting Time: Action", "Range: 60 feet", "Components: V, S", "Duration: Concentration, up to 1 hour", "",
    "You call a lantern wisp in an unoccupied space you can see within range. It uses the Lantern Wisp stat block. When you cast the spell, choose Ember or Frost. In combat, the wisp shares your Initiative count, but it takes its turn immediately after yours.",
    "", "Lantern Wisp", "Small Elemental, Neutral", "AC 12 + the spell's level", "HP 20 + 10 for each spell level above 3", "Speed 0 ft., Fly 40 ft. (hover)",
    "STR 4 DEX 16 CON 12 INT 6 WIS 12 CHA 8", "Senses Darkvision 60 ft., Passive Perception 11", "Languages understands the languages you know", "CR None (XP 0; PB equals your Proficiency Bonus)", "Traits",
    "Ember Glow (Ember Only). The wisp sheds Bright Light in a 10-foot radius.", "Frost Veil (Frost Only). The wisp has Resistance to Cold damage.", "Actions",
    "Multiattack. The wisp makes a number of Flicker attacks equal to half this spell's level (round down).",
    "Flicker. Ranged Attack Roll: Bonus equals your spell attack modifier, range 60 ft. Hit: 1d8 + 3 + the spell's level Fire damage."].join("\n");
  const SUMMON_2014 = ["Call Mire Hound", "3rd-level conjuration", "Casting Time: 1 action", "Range: 30 feet", "Components: V, S", "Duration: Concentration, up to 1 hour",
    "You call a mire hound, which appears in an unoccupied space within range. It uses the Mire Hound stat block. The creature disappears when it drops to 0 hit points.",
    "Mire Hound", "Medium beast", "Armor Class 11 + the level of the spell (natural armor)", "Hit Points 30 + 5 for each spell level above 3", "Speed 40 ft.",
    "STR 16 (+3) DEX 12 (+1) CON 14 (+2) INT 3 (-4) WIS 12 (+1) CHA 6 (-2)", "Actions",
    "Bite. Melee Weapon Attack: your spell attack modifier to hit, reach 5 ft., one target. Hit: 1d8 + 3 + the spell's level piercing damage."].join("\n");
  const of = (r, kind) => r.mechanics.find(m => m.kind === kind);

  it("cuts the block from the rules and reads it as a creature", () => {
    const r = readText({ text: SUMMON, language: "en" });
    expect(r.statBlock).toMatchObject({ name: "Lantern Wisp" });
    expect(r.statBlock.reading).toBeTruthy();
    expect(r.statements.attacks).toEqual([]);
    expect(r.statements.damage).toEqual([]);
    expect(r.mechanics.some(m => /damage|attack/i.test(m.kind) && m.kind !== "summonScaling")).toBe(false);
  });
  it("proposes the summon, what dnd5e's summon activity can scale, and what stays by hand", () => {
    const r = readText({ text: SUMMON, language: "en" });
    expect(of(r, "summon")).toMatchObject({ values: { name: "Lantern Wisp", initiative: "after" }, confidence: "exact" });
    expect(of(r, "summonScaling").values).toEqual({ ac: "@item.level", hp: "10 * (@item.level - 3)", attackDamage: "@item.level", matchAttacks: true });
    expect(of(r, "summonByLevel").values).toEqual({ what: ["attacks"] });
    expect(of(r, "summonVariants").values).toEqual({ variants: ["Ember Only", "Frost Only"] });
  });
  it("reads a 2014 block (Armor Class, Hit Points, weapon attack lines); its own initiative stays a guess", () => {
    const r = readText({ text: SUMMON_2014, language: "en" });
    expect(r.statBlock?.name).toBe("Mire Hound");
    expect(of(r, "summon")).toMatchObject({ values: { initiative: "own" }, confidence: "guess" });
    expect(of(r, "summonScaling").values).toEqual({ ac: "@item.level", hp: "5 * (@item.level - 3)", attackDamage: "@item.level", matchAttacks: true });
  });
  it("finds no block in an ordinary spell", () => {
    const r = read("A creature you can see makes a Wisdom saving throw. On a failed save, it has the Charmed condition. The Small Beast it rides is unaffected.");
    expect(r.statBlock).toBeNull();
    expect(r.mechanics.some(m => m.kind.startsWith("summon"))).toBe(false);
  });
});

describe("family 5: light, darkness, obscured areas, difficult terrain, what ends the spell", () => {
  const spell = (body, range="60 feet") => readText({ text: ["Veil of Ash", "Level 2 Evocation", "Casting Time: Action", `Range: ${range}`, "Components: V, S", "Duration: Concentration, up to 10 minutes", body].join("\n"), language: "en" });
  const got = (r, kind) => r.mechanics.filter(m => m.kind === kind).map(m => ({ values: m.values, confidence: m.confidence, recipe: m.recipe }));

  it("reads magical darkness filling the area, exact", () => {
    expect(got(spell("A 10-foot-radius Sphere of magical Darkness spreads from a point within range."), "light"))
      .toEqual([{ values: { on: "area", darkness: true }, confidence: "exact", recipe: "light" }]);
    expect(got(spell("A 10-foot-radius Sphere of Darkness appears at a point within range."), "light")[0]?.values).toEqual({ on: "area", darkness: true });
  });
  it("reads light shed by the target (bright within dim, dim the whole radius), exact; by a thing or by the caster, a guess", () => {
    expect(got(spell("The target makes a Dexterity saving throw. On a failed save, the smouldering target sheds Bright Light in a 10-foot radius and Dim Light for an additional 10 feet."), "light"))
      .toEqual([{ values: { on: "effect", bright: 10, dim: 20, units: "ft" }, confidence: "exact", recipe: "light" }]);
    expect(got(spell("A glowing ember floats beside you. The ember sheds Dim Light in a 15-foot radius."), "light")[0]).toMatchObject({ values: { dim: 15 }, confidence: "guess" });
    expect(got(spell("Ash glows on your skin, and you shed Bright Light in a 20-foot radius.", "Self"), "light")[0]).toMatchObject({ values: { bright: 20, dim: 20 }, confidence: "guess" });
  });
  it("reads light filling the area from the area's own radius", () => {
    expect(got(spell("A 30-foot-radius Sphere appears. The area is Bright Light and sheds Dim Light for an additional 30 feet."), "light")[0])
      .toMatchObject({ values: { on: "area", bright: 30, dim: 60 }, confidence: "exact" });
    expect(got(spell("A 10-foot-radius, 20-foot-high Cylinder appears. Dim Light fills the Cylinder."), "light")[0])
      .toMatchObject({ values: { on: "area", dim: 10 }, confidence: "guess" });
  });
  it("reads difficult terrain: exact with an area, for enemies only when said, a guess as an option or without an area", () => {
    expect(got(spell("Ash covers a 20-foot-radius Sphere. The ground in the area is Difficult Terrain for your enemies."), "difficultTerrain"))
      .toEqual([{ values: { enemiesOnly: true }, confidence: "exact", recipe: "difficultTerrain" }]);
    expect(got(spell("Ash covers the ground nearby, which becomes Difficult Terrain."), "difficultTerrain")[0]?.confidence).toBe("guess");
    expect(got(spell("Ash covers a 20-foot-radius Sphere. You can also turn ordinary terrain in the area into Difficult Terrain."), "difficultTerrain")[0]?.confidence).toBe("guess");
    expect(got(spell("You can move across Difficult Terrain without spending extra movement.", "Self"), "difficultTerrain")).toEqual([]);
  });
  it("reads a heavily obscured area as a recipe", () => {
    expect(got(spell("Ash fills a 20-foot-radius Sphere. The area is Heavily Obscured."), "obscures")).toEqual([{ values: {}, confidence: "exact", recipe: "obscures" }]);
  });
  it("reads what ends the spell when the warded creature attacks, casts a spell or deals damage", () => {
    expect(got(spell("The spell ends if the warded creature makes an attack roll, casts a spell, or deals damage.", "Touch"), "breaksOn")[0]?.values)
      .toEqual({ breaks: ["breakAttack", "breakDamage", "breakSpell"] });
  });
});

describe("family 5, from a bench paste: the caster hidden and the light dimmed around it", () => {
  const r = readText({ text: ["Cloak of Soot", "Level 4 Necromancy", "Casting Time: Action", "Range: Self", "Components: V, S", "Duration: Concentration, up to 1 minute",
    "Sooty shadows wrap around you until the spell ends, causing you to become heavily obscured to others. The shadows turn dim light within 15 feet of you into darkness, and bright light in the same area to dim light."].join("\n"), language: "en" });
  it("puts both sentences by hand, none unread", () => {
    expect(r.mechanics.filter(m => ["obscuredSelf", "lightChange"].includes(m.kind)).map(m => [m.kind, m.status])).toEqual([["obscuredSelf", "manual"], ["lightChange", "manual"]]);
    expect(r.sentences.filter(x => x.status === "unread")).toEqual([]);
  });
});

describe("family 6: paste hygiene", () => {
  const H = (name, { range="60 feet", level="Level 1 Evocation" }={}) => [name, level, "Casting Time: Action", `Range: ${range}`, "Components: V, S", "Duration: Instantaneous"].join("\n");
  const BOLT = "Make a ranged spell attack. On a hit, the target takes 2d8 Fire damage.";
  const codes = r => r.warnings.map(w => w.code);

  it("reads only the first of several items pasted together, and says so", () => {
    const r = readText({ text: `${H("Ash Bolt")}\n${BOLT}\n\n${H("Cinder Spray", { level: "Level 2 Evocation" })}\nEach creature in a 15-foot Cone makes a Dexterity saving throw, taking 3d6 Fire damage on a failed save.`, language: "en" });
    expect(codes(r)).toContain("severalItems");
    expect(codes(r)).not.toContain("duplicateLabels");
    expect(r.statements.damage.map(d => d.formula)).toEqual(["2d8"]);
    expect(r.statements.areas).toEqual([]);
    expect(r.text.slice(r.body.start, r.body.end).endsWith("Fire damage.")).toBe(true);
  });
  it("keeps one name when it was pasted twice, and drops a trailing heading or list from the body", () => {
    expect(readText({ text: `Ash Bolt\n${H("Ash Bolt")}\n${BOLT}`, language: "en" }).name.value).toBe("Ash Bolt");
    for ( const tail of ["\nSpell Lists. Sorcerer, Wizard", "\nActions", "\n\nSpell Lists"] ) {
      const r = readText({ text: `${H("Ash Bolt")}\n${BOLT}${tail}`, language: "en" });
      expect(r.text.slice(r.body.start, r.body.end), tail).toBe(BOLT);
      expect(codes(r), tail).not.toContain("unfinished");
    }
  });
  it("reads « Self (15-foot radius) » as an area around the caster", () => {
    const r = readText({ text: `${H("Ash Ring", { range: "Self (15-foot radius)" })}\nEach creature in range makes a Dexterity saving throw, taking 3d6 Fire damage on a failed save.`, language: "en" });
    expect(r.statements.areas.map(a => [a.shape, a.size])).toEqual([["radius", 15]]);
  });
  it("reads two-track cantrip scaling", () => {
    const cantrip = up => readText({ text: `${H("Ash Lash", { level: "Evocation Cantrip" })}\nMake a melee spell attack. On a hit, the target takes 1d8 Fire damage, or 1d12 Fire damage if it is Bloodied.\nCantrip Upgrade. ${up}`, language: "en" }).statements.cantripScaling;
    expect(cantrip("The damage increases by one die when you reach levels 5 (2d8 or 2d12), 11 (3d8 or 3d12), and 17 (4d8 or 4d12).")).toMatchObject({ formula: null, dice: 1, all: true });
    expect(cantrip("The damage increases by 1d8 and the bloodied damage by 1d12 when you reach levels 5, 11, and 17.")).toMatchObject({ formula: "1d8", formulas: ["1d8", "1d12"], all: true });
    expect(cantrip("The damage increases by 1d8 when you reach levels 5 (2d8), 11 (3d8), and 17 (4d8).")).toMatchObject({ formula: "1d8" });
  });
  it("reads untyped damage and dice summed before the type", () => {
    const dmg = body => readText({ text: `${H("Ash Push")}\n${body}`, language: "en" }).statements.damage.map(d => [d.formula, d.type]);
    expect(dmg("The target makes a Strength saving throw, taking 2d6 damage on a failed save.")).toEqual([["2d6", ""]]);
    expect(dmg("On a hit, the target takes 1d6 + 2d6 Fire damage.")).toEqual([["3d6", "fire"]]);
    expect(dmg("On a hit, the target takes 1d6 + 1d8 Fire damage.")).toEqual([["1d6 + 1d8", "fire"]]);
  });
});

describe("family 7: area wordings", () => {
  const areas = body => read(body).statements.areas.map(a => [a.shape, a.size, ...(a.width ? [a.width] : []), ...(a.fit ? [a.fit] : [])]);
  const terrain = body => read(body).mechanics.filter(m => m.kind === "difficultTerrain").map(m => m.confidence);
  it("reads a square and a flat circle, and difficult terrain on them is no longer a guess", () => {
    expect(areas("Thorny vines sprout in a 15-foot square within range. For the duration, they turn the ground in the area into Difficult Terrain.")).toEqual([["square", 15]]);
    expect(terrain("Thorny vines sprout in a 15-foot square within range. For the duration, they turn the ground in the area into Difficult Terrain.")).toEqual(["exact"]);
    expect(areas("The ground shakes in a 50-foot-radius circle centered on a point you choose. The area is Difficult Terrain.")).toEqual([["circle", 50]]);
    expect(areas("Slime covers a 20-foot-square area of the floor.")).toEqual([["square", 20]]);
  });
  it("reads a radius said with « with a N-foot radius » and a bare 2014 radius", () => {
    expect(areas("You create a ring with a 5-foot radius on the ground.")).toEqual([]);
    expect(areas("You weave a circle with a 5-foot radius on the ground.")).toEqual([["circle", 5]]);
    expect(areas("Frost spreads on the ground in a 10-foot radius around you.")).toEqual([["radius", 10]]);
    expect(areas("Mud wells up in a 20-foot radius centered on a point you can see.")).toEqual([["sphere", 20, "nearest"]]);
    expect(areas("The stone sheds bright light in a 20-foot radius centered on you.")).toEqual([]);
  });
  it("reads a line given width first", () => {
    expect(areas("A beam of heat shoots out in a 5-foot-wide, 60-foot-long Line.")).toEqual([["line", 60, 5]]);
  });
  it("does not take an example, one shape among several, or a single 5-foot square for the spell's area", () => {
    expect(areas("You shape the area as one 40-foot square, one hundred 5-foot squares, or sixteen 10-foot squares.")).toEqual([]);
    expect(areas("For example, if you affect a 40-foot square, you can raise a pillar.")).toEqual([]);
    expect(areas("A glyph fills one 5-foot square; a creature that enters it is warned.")).toEqual([]);
  });
});

describe("family 8: choice modes", () => {
  const OPTIONS = "When you cast the spell, choose one of the following effects.\nAshen Veil. Each creature in a 20-foot-radius Sphere must succeed on a Wisdom saving throw or have the Blinded condition until the end of your next turn.\nIron Weight. Each creature in the Sphere must succeed on a Strength saving throw or have the Prone condition.";
  it("reads the choice as by hand and tags each labelled option's rules", () => {
    const r = read(OPTIONS);
    const choice = r.mechanics.find(m => m.kind === "choice");
    expect(choice).toMatchObject({ status: "manual", reason: "noRecipe", values: { options: 2, labels: ["Ashen Veil", "Iron Weight"] } });
    const tags = r.mechanics.filter(m => m.option).map(m => `${m.option.label}:${m.kind}`);
    expect(tags).toContain("Ashen Veil:outcomeStatus");
    expect(tags).toContain("Iron Weight:outcomeStatus");
    expect(r.unread.map(u => u.fragment)).not.toContain("When you cast the spell, choose one of the following effects.");
  });
  it("makes unlabelled options one group, and leaves a list of benefits that all apply alone", () => {
    const r = read("You choose one of the following effects at a point within range: a creature makes a Strength saving throw or is pushed up to 10 feet away from you; or a gust rustles leaves.");
    expect(r.mechanics.find(m => m.kind === "choice")).toBeUndefined();
    const s = read("Pick one of the following effects.\nA creature you can see makes a Strength saving throw. On a failed save, it is pushed 10 feet away from you.");
    expect(s.mechanics.filter(m => m.option).map(m => [m.kind, m.option.label])).toEqual([["forcedMove", null]]);
    expect(read("Until the spell ends, you gain the following benefits:\nYou have Resistance to Cold damage.").mechanics.some(m => m.kind === "choice")).toBe(false);
  });
});

describe("§620: every rule clause has a status (bench pastes, invented texts)", () => {
  const SELF = (radius, body, level="Evocation cantrip") => readText({ text: ["Static Hook", level, "Casting Time: 1 action", `Range: Self (${radius}-foot radius)`,
    "Components: V", "Duration: Instantaneous", body].join("\n"), language: "fr" });
  const kinds = r => r.mechanics.map(m => `${m.kind}:${m.status}`);

  it("reads a pull toward the caster as forced movement, and damage only within 5 feet as by hand", () => {
    const r = SELF(15, "A crackling hook lashes out at one creature of your choice that you can see within 15 feet of you. The target must succeed on a Strength saving throw or be pulled up to 10 feet in a straight line toward you and then take 1d8 thunder damage if it is within 5 feet of you.");
    expect(r.mechanics.find(m => m.kind === "forcedMove")).toMatchObject({ status: "recipe", values: { on: "failedSave", mode: "pull", distance: 10 } });
    expect(r.mechanics.find(m => m.kind === "conditionalDamage")).toMatchObject({ status: "manual", reason: "engineCannot", fragment: "if it is within 5 feet of you" });
    expect(r.unread).toEqual([]);
  });

  it("reads « Self (15-foot radius) » with one creature of your choice within 15 feet as a target range, not an Emanation", () => {
    const r = SELF(15, "A crackling hook lashes out at one creature of your choice that you can see within 15 feet of you. The target must succeed on a Strength saving throw or take 1d8 thunder damage.");
    expect(r.statements.areas).toEqual([]);
    expect(r.statements.target).toMatchObject({ count: 1, range: 15, fromRange: true });
    expect(kinds(r)).toContain("target:native");
  });

  it("keeps the Emanation when the text affects each creature in the radius", () => {
    const r = SELF(5, "Each creature within 5 feet of you must succeed on a Dexterity saving throw or take 1d6 force damage.");
    expect(r.statements.areas.map(a => [a.shape, a.size])).toEqual([["radius", 5]]);
    expect(r.statements.target).toBeNull();
  });

  it("never reads a save from « Advantage on … saving throws », and builds both traits of one bearer", () => {
    const r = read("For the duration, you or one willing creature you can see within range has Resistance to Thunder damage, as well as Advantage on Strength, Dexterity, and Constitution saving throws.");
    expect(r.statements.saves).toEqual([]);
    const effects = r.mechanics.filter(m => m.kind === "activeEffect").map(m => [m.values.what, m.confidence]);
    expect(effects).toEqual([["resistance", "exact"], ["saveMode", "exact"]]);
    expect(r.mechanics.find(m => m.values?.what === "saveMode").values.abilities).toEqual(["str", "dex", "con"]);
  });

  it("reads several melee spell attacks, the critical threshold and critical damage, and not a total as damage", () => {
    const r = read("You conjure a spinning orb of shards in an unoccupied space you can see within range. When you cast this spell, you can make up to two melee spell attacks with the orb against creatures within 5 feet of it. On a hit, the target takes 3d10 piercing damage. This attack scores a critical hit if the number on the d20 is 19 or higher. On a critical hit, the orb deals an extra 6d10 piercing damage (for a total of 9d10 piercing damage).\nAs a Bonus Action on your turn, you can move the orb up to 20 feet and make the attacks again.\nThe orb can pass through any barrier.");
    expect(r.statements.attacks.map(a => [a.range, a.spell])).toEqual([["melee", true]]);
    expect(r.statements.damage.map(d => d.formula)).toEqual(["3d10"]);
    expect(r.mechanics.find(m => m.kind === "critThreshold")).toMatchObject({ status: "native", values: { threshold: 19 } });
    expect(r.mechanics.find(m => m.kind === "critExtra")).toMatchObject({ status: "native", values: { formula: "6d10", damageType: "piercing" } });
    expect(r.mechanics.some(m => m.kind === "bonusDamage")).toBe(false);
    for ( const kind of ["conjured", "movesConjured", "passesBarriers"] ) expect(r.mechanics.find(m => m.kind === kind)).toMatchObject({ status: "manual" });
    expect(r.unread).toEqual([]);
  });

  it("puts the damage that leaps to a second creature by hand, its modifier damage read as @mod", () => {
    const r = SELF(5, "You swing the weapon used in the spell's casting and make a melee attack with it against one creature within 5 feet of you. On a hit, the target suffers the attack's normal effects, and you can cause sparks to leap from the target to a different creature of your choice within 5 feet of it. The second creature takes lightning damage equal to your spellcasting ability modifier.\nThis spell's damage increases when you reach certain levels. At 5th level, the melee attack deals an extra 1d8 lightning damage to the target on a hit. Both damage rolls increase by 1d8 at 11th level and 17th level.");
    expect(r.statements.areas).toEqual([]);
    const second = r.mechanics.filter(m => m.kind === "secondaryTarget");
    expect(second.map(m => m.status)).toEqual(["manual", "manual"]);
    expect(second[1].values).toEqual({ formula: "@mod", damageType: "lightning" });
    expect(r.scaling.end).toBe(r.body.end);
    expect(r.unread).toEqual([]);
  });

  it("reports a clause no reader took beside a read one, instead of keeping it silent", () => {
    const r = read("The target must succeed on a Strength saving throw or have the Prone condition, and a barrier of wind then rolls it aside.");
    expect(r.mechanics.find(m => m.kind === "outcomeStatus")).toMatchObject({ status: "recipe" });
    expect(r.unread.filter(u => u.residue).map(u => u.fragment)).toEqual([expect.stringMatching(/a barrier of wind then rolls it aside.$/)]);
    expect(r.sentences.every(s => ["recipe", "native", "manual", "unread"].includes(s.status))).toBe(true);
  });
});

describe("family 9: teleportation and forced movement", () => {
  const withRange = (range, body) => readText({ text: ["Rift Hop", "3rd-level conjuration", "Casting Time: 1 action", `Range: ${range}`, "Components: V",
    "Duration: Instantaneous", body].join("\n"), language: "fr" });
  const of = (r, kind) => r.mechanics.filter(m => m.kind === kind);

  it("reads a teleport anywhere within range as the teleport recipe, the range as its distance", () => {
    const r = withRange("120 feet", "With a crack of thunder, you teleport yourself to an unoccupied space you can see within range.");
    expect(of(r, "teleport")).toMatchObject([{ status: "recipe", confidence: "exact", values: { distance: 120, units: "ft" } }]);
    const loose = withRange("400 feet", "You teleport to a location within range.");
    expect(of(loose, "teleport")).toMatchObject([{ status: "recipe", confidence: "guess", values: { distance: 400 } }]);
  });

  it("reads an item's description (no header) with the item's range as the teleport's distance", () => {
    const html = "<p>With a crack of thunder, you teleport yourself to an unoccupied space you can see within range.</p>";
    const item = readText({ html, language: "en", range: { value: "120", units: "ft" } });
    expect(of(item, "teleport")).toMatchObject([{ status: "recipe", confidence: "exact", values: { distance: 120, units: "ft" } }]);
    expect(of(readText({ html, language: "en" }), "teleport")).toEqual([]);
  });

  it("puts by hand the teleports the recipe cannot place, and a ban on teleporting", () => {
    expect(of(withRange("60 feet", "You teleport each affected target to an unoccupied space that you can see within 60 feet of you."), "teleportOther")).toMatchObject([{ status: "manual" }]);
    expect(of(withRange("30 feet", "You then teleport to an unoccupied space you can see within 5 feet of one of the targets."), "teleportOther")).toMatchObject([{ status: "manual" }]);
    expect(of(withRange("60 feet", "Nothing can teleport into or out of the warded area."), "blocksTeleport")).toMatchObject([{ status: "manual", reason: "engineCannot" }]);
    const again = withRange("Self", "You teleport up to 40 feet to an unoccupied space you can see. On each of your turns before the spell ends, you can use a bonus action to teleport in this way again.");
    expect(of(again, "teleport")).toHaveLength(1);
    expect(of(again, "laterTurnsAction")).toHaveLength(1);
    expect(of(again, "teleportOther")).toEqual([]);
    expect(again.unread).toEqual([]);
  });

  it("reads « you can pull it up to 10 feet closer to you » on a hit, with its size condition", () => {
    const r = withRange("30 feet", "Make a melee spell attack against the target. On a hit, the target takes 1d6 piercing damage, and if it is Large or smaller, you can pull it up to 10 feet closer to you.");
    expect(of(r, "forcedMove")).toMatchObject([{ status: "recipe", confidence: "guess", values: { on: "hit", mode: "pull", distance: 10, condition: [{ fact: "target.sizeAtMost", arg: "lg" }] } }]);
  });

  it("puts by hand the forced movement the recipe cannot place, and takes « isn't pushed » as the end of the push", () => {
    expect(of(withRange("60 feet", "If a Large or smaller creature fails the save, that creature is also pushed up to 10 feet away from the center of the cube."), "forcedMoveOther")).toHaveLength(1);
    expect(of(withRange("60 feet", "If the wall cuts through a creature's space when it appears, the creature is pushed to one side of the wall."), "forcedMoveOther")).toHaveLength(1);
    expect(of(withRange("Self (15-foot cube)", "In addition, unsecured objects that are entirely within the Cube are pushed 10 feet away from you."), "forcedMoveOther")).toHaveLength(1);
    const r = withRange("60 feet", "Each creature in a 10-foot-radius Sphere makes a Strength saving throw. On a failed save, a creature takes 2d8 bludgeoning damage and is pushed 10 feet away from the center. On a successful save, the creature takes half as much damage and isn't pushed.");
    expect(r.unread).toEqual([]);
  });
});

describe("family 10: walls and mind control", () => {
  const named = (name, body) => readText({ text: [name, "4th-level evocation", "Casting Time: 1 action", "Range: 120 feet", "Components: V, S",
    "Duration: Concentration, up to 10 minutes", body].join("\n"), language: "fr" });
  const of = (r, kind) => r.mechanics.filter(m => m.kind === kind);

  it("reads a wall the spell raises, and what the text says of it, as by hand with no recipe (the engine plays walls)", () => {
    const r = named("Wall of Embers", "A glowing wall of embers springs into existence at a point you choose within range. The wall can be up to 60 feet long and 10 feet high. The wall provides Three-Quarters Cover, and its space is Difficult Terrain.");
    expect(of(r, "wall").map(m => [m.status, m.reason])).toEqual([["manual", "noRecipe"], ["manual", "noRecipe"], ["manual", "noRecipe"]]);
    expect(of(r, "difficultTerrain")).toHaveLength(1);
    expect(r.unread).toEqual([]);
  });

  it("does not take a wall named in passing for the spell's wall", () => {
    const r = named("Sticky Strands", "If the strands aren't anchored between two solid masses (such as walls or trees) or layered across a floor, wall, or ceiling, the strands collapse.");
    expect(of(r, "wall")).toEqual([]);
  });

  it("puts commanding a made creature and a Charmed creature's behaviour by hand", () => {
    const r = named("Bone Legion", "As a Bonus Action on each of your turns, you can mentally command any creature you made with this spell if it is within 60 feet of you. On a failed save, the spirit continues to obey you.");
    expect(of(r, "commandCreature").length).toBe(2);
    const c = named("Velvet Bond", "A creature you can see within range must succeed on a Wisdom saving throw or have the Charmed condition for the duration. While Charmed in this way, the target regards you as a friendly acquaintance. If you or your companions damage the Charmed creature, it can repeat the saving throw.");
    expect(of(c, "conditionBehaviour").map(m => m.status)).toEqual(["manual", "manual"]);
    expect(c.unread).toEqual([]);
  });
});
