import { describe, it, expect } from "vitest";
import { validateEntry, validateTable, validateSources, mergeEntries, CONTENT_VERSION, ENTRY_KEYS } from "../module/scripts/core/content/content.mjs";
import { CONTENT, SHIPPED, SOURCES, registerTable, unregisterTable, registeredTables, registerSources, registeredSources } from "../module/scripts/content/index.mjs";
import { effectHolds } from "../module/scripts/core/characters/feats.mjs";
import { formExpired, revertSeconds, sharedSlotUpdates } from "../module/scripts/core/monsters/form-revert.mjs";

const facts = Object.fromEntries(["activity.type", "activity.isAttack", "activity.isSpell", "activity.isWeapon", "activity.weaponKind", "activity.baseItem", "activity.identifier", "activity.id",
  "activity.hasProperty", "source.hasStatus", "source.hasEffect", "source.creatureType", "source.allyNearTarget", "source.summonNearTarget", "source.seesTarget",
  "target.hasStatus", "target.speaksLanguage", "target.poisonous", "target.carriesMagic", "target.hasMark", "target.hasEffect", "target.hasEffectFrom", "hit.stoppableBy", "hit.critical", "hit.isCritical", "self.hasInspiration", "target.hasMarkFrom", "self.inspiredThisTurn", "self.canInspire", "source.hostileToSelf", "damage.resisted", "target.grappledBySource", "target.wieldsProperty", "target.isSelf", "self.hasShield", "self.wieldsWeapon", "target.hasFeature", "activity.ability", "target.sizeAtMost", "target.within", "target.seesSource", "target.creatureType", "target.creatureSubtype", "target.immuneTo", "activity.isMelee", "target.hasTempHp", "target.speedZero", "target.atZero", "target.isDead", "damage.hasType", "target.hpAtMost", "condition.gained",
  "target.hasSpeed", "target.wounded", "target.bloodied", "source.classLevelAtLeast", "target.nearSelf", "self.seesTarget", "target.hasNotActed", "source.onOwnTurn", "source.bloodied", "self.onOwnTurn", "self.lineToSource", "usage.cost", "activity.dealsType", "roll.dealsType", "source.hasFeature", "source.hasClassFeature", "activity.cantripOf", "activity.school", "activity.enchantedBy", "source.wildShaped", "activity.classSpell", "source.resists", "source.nearSelf", "self.seesSource", "self.hasEffect", "self.hasStatus", "source.hasEffectFromTarget", "source.hasEffectFromTargetOrSummon", "source.summonedByTarget", "source.hasSense", "target.allied", "source.inSunlight", "self.inSunlight", "self.inRunningWater", "self.familiarNear", "target.wearsArmor", "target.sharesSpaceWithSource", "self.inBrightLight", "source.chargedFeet"].map(k => [k, true]));
const MOMENTS_LIST = "isHit, isDamaged, leavesReach, enemyDisengages, enter, turnStart, turnEnd, moves, preDamageRoll, hit, failedSave, savedSave, startOfTurn, endOfTurn, originTurnStart, movesWillingly, preAttackRoll, castsSpell, isMissed, enemyTurnEnd, creatureStartsTurn, isTargeted, isAttacked, enemyAttacks, allyAttacks, attacks, allySaves, enemySaves, gainsCondition, allyIsHit, allyIsDamaged, enemyAttacked, falls, allyFalls, savesAgainst, inArea, attackHits, attackMisses, dealsDamage, becomesBloodied, seesBloodied, seesDrop, dropsNear, helpsCheck, takesDamage, frightens, failsAgainst";

describe("validation of an entry", () => {
  it("accepts a complete, well-formed entry", () => {
    expect(validateEntry({
      triggers: [{ on: "preDamageRoll", if: { "activity.isAttack": true }, do: [{ type: "damage", formula: "1d6", damageType: "necrotic" }] }],
      aura: { radius: 10, units: "ft", affects: "ally", includeSelf: false, effect: "ljMTBKPVmEnLPX1b", radiusFormula: "@scale.paladin.aura" },
      onHit: { save: "udF9lrpAQMvL0b9J" }
    }, { facts })).toEqual([]);
  });

  it("refuses what is not an object, and unknown keys", () => {
    expect(validateEntry("hex", { facts })).toHaveLength(1);
    expect(validateEntry({ reaction: { window: "isHit" } }, { facts })[0]).toMatch(/reaction: unknown key/);
  });

  it("trigger: moment, step, fact — each one checked", () => {
    const errors = validateEntry({ triggers: [{ on: "onHit", if: { "moon.phase": "full" }, do: [{ type: "smite" }] }] }, { facts });
    expect(errors).toEqual([
      `triggers[0].on: unknown moment "onHit" (${MOMENTS_LIST})`,
      "triggers[0].do[0].type: unknown \"smite\" (lift, disarm, use, replay, damage, move, status, resave, remove, halve, uncrit, consume, advantage, disadvantage, ward, attackBonus, endCondition, reduce, miss, penalty, bonus, absorb, interpose, mark, save, breakConcentration, cancel, intercept, redirect, retarget, banish, revertForm, reroll, cancelForSelf, resist, withdraw, strike, deflect, crit, drainSlot, explode, maximize, inspire)",
      "triggers[0].if: unknown fact \"moon.phase\""
    ]);
    expect(validateEntry({ triggers: [{ on: "isHit" }] }, { facts })).toEqual(["triggers[0].do: at least one step"]);
    expect(validateEntry({ triggers: [{ on: "preDamageRoll", do: [{ type: "damage" }] }] }, { facts })).toEqual([
      "triggers[0].do[0].formula: formula required", "triggers[0].do[0].damageType: damage type required"
    ]);
    expect(validateEntry({ triggers: [{ on: "isHit", do: [{ type: "use", target: "ally" }] }] }, { facts })[0]).toMatch(/target/);
    expect(validateEntry({ triggers: { on: "isHit", do: [{ type: "use" }] } }, { facts })).toEqual([]);   // a single one, no list
  });

  it("§36: \"bonus\" — a die added by a reaction before an ally's attack roll", () => {
    const fortune = { on: "allyAttacks", do: [{ type: "use", activity: "nu3AqVu9lyqeFwr3" }, { type: "bonus", formula: "1d6" }] };
    expect(validateEntry({ triggers: [fortune] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ ...fortune, do: [fortune.do[0], { type: "bonus" }] }] }, { facts })).toEqual(["triggers[0].do[1].formula: formula required"]);
    expect(validateEntry({ triggers: [{ on: "allyAttacks", do: [{ type: "bonus", formula: "1d6" }] }] }, { facts }))
      .toEqual(["triggers[0].do: \"bonus\" requires the allyAttacks moment and a \"use\" reaction"]);
    expect(validateEntry({ triggers: [{ ...fortune, on: "enemyAttacks" }] }, { facts }))
      .toEqual(["triggers[0].do: \"bonus\" requires the allyAttacks moment and a \"use\" reaction"]);
  });

  it("§38: `rollBonus` — the activity and the rolls concerned", () => {
    expect(validateEntry({ rollBonus: { activity: "4A1lkH3i3azHU1YQ", on: ["save", "check"] } }, { facts })).toEqual([]);
    expect(validateEntry({ rollBonus: { activity: "4A1lkH3i3azHU1YQ", on: ["attack"] } }, { facts })).toEqual([]);
    expect(validateEntry({ rollBonus: { activity: "4A1lkH3i3azHU1YQ", on: ["check"], skills: ["ste"] } }, { facts })).toEqual([]);
    expect(validateEntry({ rollBonus: { activity: "4A1lkH3i3azHU1YQ", on: ["damage"] } }, { facts })).toEqual(["rollBonus: { activity (or reroll: { bonus, during }), on: [save | check | attack | initiative | concentration], skills?, statuses?, luck?: true, succeed?: true, abilities?, reroll?: { bonus?, advantage?: true, sets?: 1–20 }, failRefund?: true }"]);
    expect(validateEntry({ rollBonus: { activity: "4A1lkH3i3azHU1YQ", on: ["check"], skills: [] } }, { facts })).toHaveLength(1);
    // Survey of the gaps: `reroll` without an activity (Fanatical Focus); not both, no empty bonus.
    expect(validateEntry({ rollBonus: { on: ["save"], reroll: { bonus: "@scale.barbarian.rage-damage", during: "rage" } } }, { facts })).toEqual([]);
    expect(validateEntry({ rollBonus: { on: ["save"] } }, { facts })).toHaveLength(1);
    expect(validateEntry({ rollBonus: { activity: "4A1lkH3i3azHU1YQ", on: ["save"], reroll: { bonus: "2", during: "rage" } } }, { facts })).toHaveLength(1);
    expect(validateEntry({ rollBonus: { on: ["save"], reroll: { bonus: "", during: "rage" } } }, { facts })).toHaveLength(1);
  });

  it("§38: \"absorb\" with a reaction at the allyIsDamaged moment, `use` without consumption", () => {
    const ward = { on: "allyIsDamaged", do: [{ type: "use", activity: "THaODa86JJaeoWfL", consume: false }, { type: "absorb" }] };
    expect(validateEntry({ triggers: [ward] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ ...ward, on: "isDamaged" }] }, { facts }))
      .toEqual(["triggers[0].do: \"absorb\" requires the allyIsDamaged moment and a \"use\" reaction"]);
    expect(validateEntry({ triggers: [{ ...ward, do: [{ type: "use", consume: true }, { type: "absorb" }] }] }, { facts }))
      .toEqual(["triggers[0].do[0].consume: false or absent"]);
  });

  it("§37: `choice.pool` (item effects offered by an activity) and `resave` { keep, onFail: dodge }", () => {
    expect(validateEntry({ choice: { effects: "one", pool: { PYFPZ4aLWjKJ1tLZ: ["m5aRx9iXnJi2WWPU", "pG5HdDpW8VELR1O3"] } } }, { facts })).toEqual([]);
    expect(validateEntry({ choice: { effects: "one", pool: { court: ["m5aRx9iXnJi2WWPU"] } } }, { facts }))
      .toEqual(["choice.pool: { <activity id>: [effect ids] } (16 characters)"]);
    expect(validateEntry({ choice: { effects: "one", pool: { PYFPZ4aLWjKJ1tLZ: [] } } }, { facts })).toHaveLength(1);
    const resave = step => validateEntry({ triggers: [{ on: "startOfTurn", via: "effect", do: [step] }] }, { facts });
    expect(resave({ type: "resave", keep: true, onFail: "dodge" })).toEqual([]);
    expect(resave({ type: "resave", keep: false })).toEqual(["triggers[0].do[0].keep: true or absent"]);
    expect(resave({ type: "resave", onFail: "flee" })).toEqual(["triggers[0].do[0].onFail: dodge"]);
  });

  it("aura: positive radius, known side, effect id of 16 characters, no invented key", () => {
    expect(validateEntry({ aura: { radius: -5, affects: "friends", effect: "abc", color: "red" } }, { facts })).toEqual([
      "aura.radius: positive number", "aura.affects: ally, enemy, any, summoner", "aura.effect: effect id (16 characters)", "aura.color: unknown key"
    ]);
    expect(validateEntry({ aura: { radius: 10 } }, { facts })).toEqual([]);
  });

  it("onHit: an activity id, or \"sole\"", () => {
    expect(validateEntry({ onHit: { save: "abc" } }, { facts })).toEqual(['onHit.save: activity id (16 characters), or "sole"']);
    expect(validateEntry({ onHit: "udF9lrpAQMvL0b9J" }, { facts })).toHaveLength(1);
  });

  it("choice: \"one\" effects, optional question, nothing else", () => {
    expect(validateEntry({ choice: { effects: "one" } }, { facts })).toEqual([]);
    expect(validateEntry({ choice: { effects: "one", prompt: "Laquelle ?" } }, { facts })).toEqual([]);
    expect(validateEntry({ choice: { effects: "all" } }, { facts })).toEqual(["choice.effects: one"]);
    expect(validateEntry({ choice: { effects: "one", prompt: 3, mode: "x" } }, { facts })).toEqual(["choice.prompt: string", "choice.mode: unknown key"]);
    expect(validateEntry({ choice: "one" }, { facts })).toEqual(["choice: an object"]);
  });

  it("targets (§16.8): known types, condition with known facts, nothing else", () => {
    expect(validateEntry({ targets: { types: ["humanoid"] } }, { facts })).toEqual([]);
    expect(validateEntry({ targets: { unaffectedIf: { "target.immuneTo": "exhaustion" } } }, { facts })).toEqual([]);
    expect(validateEntry({ targets: { types: ["elf"], unaffectedIf: { "moon.phase": 1 }, only: true } }, { facts })).toEqual([
      "targets.types: unknown \"elf\" (aberration, beast, celestial, construct, dragon, elemental, fey, fiend, giant, humanoid, monstrosity, ooze, plant, undead)",
      "targets.unaffectedIf: unknown fact \"moon.phase\"",
      "targets.only: unknown key"
    ]);
    expect(validateEntry({ targets: { types: [] } }, { facts })).toEqual(["targets.types: non-empty list of creature types"]);
    expect(mergeEntries([{ targets: { types: ["humanoid"] } }, { targets: { unaffectedIf: true } }])).toEqual({ targets: { types: ["humanoid"], unaffectedIf: true } });
  });

  it("a malformed value is refused, never an exception", () => {
    expect(validateEntry({ rollBonus: 1 }, { facts })[0]).toMatch(/^rollBonus:/);
    expect(validateEntry({ targets: { unaffectedIf: { any: true } } }, { facts })).toEqual(["targets.unaffectedIf: unknown fact \"any\""]);
    expect(validateEntry({ ignoresResistance: { types: ["necrotic"], if: { all: "x" } } }, { facts }))
      .toEqual(["ignoresResistance.if: unknown fact \"all\""]);
    // Every schema key, with primitives then with the shipped values of which a leaf or a branch is replaced.
    const samples = {};
    for ( const entry of Object.values(SHIPPED) ) for ( const [key, value] of Object.entries(entry) ) {
      if ( (samples[key] ??= []).length < 6 ) samples[key].push(value);
    }
    const primitives = [null, true, false, 0, 1, 12.5, "", "x", [], [1], [null], [{}], {}, { a: null }];
    function* variants(value, depth=0) {
      yield* primitives;
      if ( (depth > 3) || (value === null) || (typeof value !== "object") ) return;
      for ( const key of Object.keys(value) ) for ( const sub of variants(value[key], depth + 1) ) {
        const copy = Array.isArray(value) ? [...value] : { ...value };
        copy[key] = sub;
        yield copy;
      }
    }
    const thrown = new Set();
    const attempt = (key, value) => {
      try { validateEntry({ [key]: value }, { facts }); }
      catch(err) { thrown.add(`${key}: ${err.message}`); }
    };
    for ( const key of ENTRY_KEYS ) {
      for ( const value of primitives ) attempt(key, value);
      for ( const sample of samples[key] ?? [] ) for ( const value of variants(sample) ) attempt(key, value);
    }
    expect([...thrown]).toEqual([]);
  });

  it("a whole table is validated entry by entry, prefixed by the identifier", () => {
    expect(validateTable({ hex: { triggers: [{ on: "nope", do: [{ type: "use" }] }] }, shield: { triggers: [{ on: "isHit", do: [{ type: "use" }] }] } }, { facts }))
      .toEqual([`hex.triggers[0].on: unknown moment "nope" (${MOMENTS_LIST})`]);
    expect(validateTable([], { facts })).toHaveLength(1);
  });
});

describe("overlay: module < world < item", () => {
  const module = { triggers: [{ on: "isHit", do: [{ type: "use" }] }], aura: { radius: 10, units: "ft", affects: "ally" } };

  it("triggers is replaced, aura and onHit are merged field by field", () => {
    const merged = mergeEntries([module, { aura: { radius: 30 } }, { triggers: [{ on: "isDamaged", do: [{ type: "use" }] }], onHit: { save: "udF9lrpAQMvL0b9J" } }]);
    expect(merged).toEqual({
      triggers: [{ on: "isDamaged", do: [{ type: "use" }] }],
      aura: { radius: 30, units: "ft", affects: "ally" },
      onHit: { save: "udF9lrpAQMvL0b9J" }
    });
  });

  it("an empty or absent layer says nothing; nothing anywhere = null", () => {
    expect(mergeEntries([module, null, undefined, {}])).toEqual(module);
    expect(mergeEntries([null, {}])).toBe(null);
  });

  it("does not modify the original layers", () => {
    const frozen = JSON.stringify(module);
    mergeEntries([module, { aura: { radius: 30 } }]);
    expect(JSON.stringify(module)).toBe(frozen);
  });
});

describe("shipped content", () => {
  it("is valid in the current schema", () => {
    expect(CONTENT_VERSION).toBe(1);
    expect(validateTable(CONTENT, { facts })).toEqual([]);
  });

  it("gathers triggers and auras by identifier", () => {
    expect(Object.keys(CONTENT).sort()).toEqual([
      "1-wand-of-the-war-mage-enchanted",
      "aberrant-anatomy", "abjuration-adept", "abjure-foes", "absorb-elements", "absorb-spells", "absorption-ioun-stone", "acid", "acid-arrow", "acrobatic-movement",
      "action-surge", "adrenaline-rush", "adventurers-ring", "agile", "aid", "air-element", "air-form", "alchemists-fire", "alert", "alter-self", "ambush",
      "ancient-might", "animal-friendship", "animate-dead", "animate-objects", "animate-trees", "animated-shield",
      "antilife-shell", "antimagic-cone", "antimagic-field", "antimatter-rifle", "antipathy-sympathy", "antitoxin",
      "arcane-apotheosis", "arcane-artist", "arcane-charge", "arcane-eye", "arcane-gate", "arcane-hand", "arcane-omens", "arcane-overload", "arcane-recovery",
      "arcane-safeguard", "arcane-sword", "arcane-undertaker", "arcane-vigor", "arcane-ward", "arcanists-bestiary", "archdruid", "armor-of-agathys",
      "armor-of-vulnerability", "arms-of-hadar", "arrow-catching-shield", "aspect-of-the-wilds", "assassinate", "athlete",
      "atlas-of-endless-horizons", "atonement", "au-illusory-dragon", "aun-benign-transposition", "aura-of-alacrity", "aura-of-authority", "aura-of-bravery", "aura-of-courage", "aura-of-deathly-endurance",
      "aura-of-devotion", "aura-of-elemental-shielding", "aura-of-evasion", "aura-of-life", "aura-of-malevolence", "aura-of-protection", "aura-of-purity", "aura-of-vitality", "aura-of-warding",
      "avatar-of-battle", "avenger-spirit", "avenging-angel", "aversion-to-fire", "avoidance", "awareness-ioun-stone", "axe-of-the-dwarvish-lords", "baba-yagas-dancing-broom",
      "baba-yagas-pestle", "backlash", "bag-of-beans", "bag-of-tricks", "bait-and-switch", "ball-bearings", "banishing-blast", "banishing-shot",
      "banishing-smite", "banishment", "barbed-hide", "bastion-of-law", "battle-familiar", "battle-magic", "battle-ready", "beacon-of-hope",
      "bead-of-force", "beasts-of-ill-omen", "befuddlement", "beguiling-defenses", "beguiling-magic", "beguiling-shot", "beguiling-twist",
      "bellows-of-strangulation", "belt-of-dwarvenkind", "bend-luck", "benign-transposition", "berserker-axe-enchanted", "bestow-curse",
      "bigbys-hand", "bite",
      "bites", "black-tentacles", "blackrazor", "blade-barrier", "blade-of-disaster", "blade-ward", "bladesinger-extra-attack", "bladesong", "blazing-movement", "blessed-healer", "blessed-strikes",
      "blessed-strikes-potent-spellcasting", "blessing-of-moonlight", "blessing-of-the-trickster", "blight",
      "blinding-smite", "blindness-deafness", "blink", "blistering-scales",
      "blood-amulet", "bloodied-frenzy", "bloodthirst", "blossom-rod", "blue-elemental-gem", "blur", "book-of-exalted-deeds", "book-of-vile-darkness", "booming-blade", "boon-companions-bands", "boon-of-bloodshed", "boon-of-bountiful-health", "boon-of-combat-prowess", "boon-of-desperate-resilience", "boon-of-dimensional-travel", "boon-of-energy-resistance", "boon-of-erupting-spellpower",
      "boon-of-exquisite-radiance", "boon-of-fate", "boon-of-fluid-forms", "boon-of-fortitude", "boon-of-fortunes-favor", "boon-of-irresistible-offense", "boon-of-poison-mastery", "boon-of-recovery", "boon-of-revelry", "boon-of-speed", "boon-of-spell-recall",
      "boon-of-terror", "boon-of-the-bright-sun", "boon-of-the-furious-storm", "boon-of-the-iron-mind", "boon-of-the-night-spirit", "boon-of-the-soul-drinker", "boots-of-elvenkind", "boots-of-speed", "boots-of-striding-and-springing",
      "bowl-of-commanding-water-elementals", "bracers-of-archery", "bracers-of-defense", "brain-drain", "brass-horn-of-valhalla", "brave",
      "brazier-of-commanding-fire-elementals", "breath-weapon", "bright-fungal-cloak", "bronze-griffon-rare", "bronze-horn-of-valhalla",
      "broom-of-flying", "brutal-strike",
      "brute-spirit", "bubble-dash", "built-for-success", "bullseye-lantern", "bulwark-of-force", "burnt-othur-fumes", "bursting-shot", "cacophonic-shield", "call-lightning", "calm-emotions", "caltrops", "candle",
      "candle-of-invocation", "cape-of-the-mountebank", "captains-charm", "careful-spell", "carpet-of-flying",
      "carrion-crawler-mucus", "catnap", "cause-fear", "celestial-pact-bond", "celestial-revelation", "censer-of-controlling-air-elementals",
      "chain", "chain-lightning", "channel-divinity", "channel-divinity-cleric", "channel-divinity-paladin", "charger",
      "charging-horn", "charm-monster", "charm-person", "chill-touch", "chilling-retribution", "chromatic-orb", "cinnamon-dragon", "circle-of-mortality", "circle-of-power",
      "clairvoyance",
      "clairvoyant-combatant", "claws", "cloak-of-arachnida", "cloak-of-displacement", "cloak-of-elvenkind", "cloak-of-shadows", "cloak-of-the-bat",
      "clockwork-cavalcade", "cloud-of-daggers", "cloudkill", "clouds-jaunt", "cold-caster", "combat-inspiration",
      "comet", "command", "commanders-strike",
      "commanding-presence", "compelled-duel", "compulsion", "confusion", "conjuration-adept", "conjure-animals", "conjure-barrage", "conjure-celestial",
      "conjure-constructs", "conjure-elemental", "conjure-fey", "conjure-minor-elementals", "conjure-volley", "conjure-woodland-beings", "consecration", "consume-energy", "consume-life",
      "contact-other-plane", "contagion", "continual-flame",
      "control-water", "cordon-of-arrows", "corrosive-form", "cosmic-omen", "countercharm",
      "counterspell", "coward-spirit", "crawler-mucus", "create-undead", "crossbow-expert", "crown-of-madness", "crown-of-spellfire", "crown-of-the-ogre-king", "crusher",
      "cult-of-the-dragon-initiate", "cunning-action", "cunning-strike", "curse-of-agony", "curving-shot", "cutting-words", "dagger-of-venom", "dancing-lights",
      "dancing-sword", "dark-ones-blessing",
      "dark-ones-own-luck", "dark-shard-amulet", "darkness", "darkness-aura", "daylight", "death-armor", "death-burst", "death-curse", "death-throes", "death-ward",
      "deathless-agility", "deathly-stench", "deathly-teleport", "deaths-friend", "deaths-master", "decanter-of-endless-water",
      "deck-of-illusions", "defense", "defensive-divination", "defensive-duelist", "defensive-tactics", "deflect-attacks", "deflect-blow",
      "delayed-blast-fireball", "demiplane", "demon-armor-enchanted", "demon-spikes", "demonomicon-of-iggwilv", "destructive-wave",
      "detect-evil-and-good", "detect-magic", "detect-poison-and-disease", "detect-thoughts", "detonate", "devious-strikes",
      "devour-intellect", "devouring-plague", "diamond-staff", "dimension-door", "dimensional-shackles", "dirge", "disarming-attack",
      "disciple-of-life",
      "disciplined-survivor", "disintegrate", "dispel-evil-and-good", "dispel-magic", "dispelling-ammunition-arrow", "dispelling-ammunition-bolt", "dispelling-ammunition-bullet-firearm", "dispelling-ammunition-bullet-sling", "dispelling-ammunition-needle", "dispelling-recovery", "disruptive-tune", "dissonant-whispers", "dissuader", "distant-spell",
      "distracting-strike", "divination-adept", "divine-fury", "divine-intervention", "divine-power", "divine-reaper", "divine-shield", "divine-smite", "divine-word", "dmg-falling-net-trap", "domestic-wonder", "dominate-beast",
      "dominate-mind", "dominate-monster", "dominate-person", "doomhammer", "doomtide", "draconic-flight", "draconic-strike", "dragon-orb",
      "dragon-scale-mail-enchanted", "dragon-slayer-enchanted", "dragons-breath", "dragonscarred", "draining-kiss",
      "draining-swipe", "dread-allegiance", "dread-ambusher", "dread-incarnate", "dreadful-strikes", "dreadful-swipe", "dream", "dream-of-the-blue-veil", "drunkards-luck", "dueling", "duplicitous-manuscript",
      "durable-summons", "dust-of-disappearance",
      "dust-of-sneezing-and-choking",
      "dwarven-plate-enchanted", "dwarven-resilience", "dwarven-thrower", "dynamite-stick", "earth-element", "earthquake",
      "ebonbane", "ebony-fly-rare", "echoing-soul", "effulgent-spheres", "efreeti-bottle",
      "elder-champion", "eldritch-blast", "eldritch-smite", "elemental-adept", "elemental-affinity", "elemental-affinity-acid",
      "elemental-affinity-cold", "elemental-affinity-fire", "elemental-affinity-lightning", "elemental-affinity-poison", "elemental-attunement",
      "elemental-epitome", "elemental-familiar", "elemental-fury", "elemental-fury-potent-spellcasting", "elemental-gem", "elemental-rebuke", "elemental-smite", "elemental-suffusion", "elemental-weapon",
      "elixir-of-health", "elusion", "elusive", "emerald-blossom", "emerald-elemental-gem", "emerald-enclave-fledgling", "empowered-channeling", "empowered-evocation", "empowered-spell", "enchantment-adept",
      "energy-bow-enchanted", "energy-drain", "enervation", "enfeebling-shot", "engulf", "enhance-ability", "enlarge-reduce", "ensnaring-strike",
      "entangle", "entangling-trail", "enthrall", "entrancing-mirrors", "entropic-embrace", "esoteric-ward",
      "essence-of-ether", "ethereal-jaunt", "ethereal-stride", "etherealness", "evards-black-tentacles", "evasion", "evasive-footwork",
      "eversmoking-bottle", "evocation-adept", "evocation-sculptor", "executioners-axe-enchanted", "expeditious-retreat", "expendable-minions", "expert-divination", "extended-spell", "eye-and-hand-of-vecna",
      "eye-rays", "eyebite", "eyes-of-the-eagle", "faerie-fire", "fairy-trickster", "faithful-hound", "falling-net", "familiar-friend", "fanatical-focus",
      "fast-movement", "fear", "fear-aura", "feather-fall", "feign-death", "feinting-attack",
      "fell-word", "feral-pounce", "feral-strike", "festering-blast", "fetid-aura", "fetid-cloud", "fey-ancestry", "fey-step-any-mood", "fey-step-fuming", "fey-step-mirthful", "fey-step-tricksy", "find-familiar", "find-steed",
      "finger-of-death", "fingers-of-frost", "fire-aura", "fire-element", "fire-form", "fire-shield", "fires-burn", "flame-aura", "flame-blade",
      "flame-tongue-enchanted", "flaming-sphere", "flask-of-holy-water", "flask-of-the-titans", "fleet-step", "flesh-to-stone", "flurry", "fly", "flyby", "focused-conjuration", "focused-strike", "foe-slayer",
      "fog-cloud", "font-of-inspiration", "fool", "forbiddance", "forbidden-knowledge", "forcecage", "forceful-hand", "foresight",
      "form-of-dread", "fortifying-soul", "fortitude-ioun-stone", "fortune-teller-spirit", "fount-of-moonlight", "fractured-awareness", "freedom-of-movement", "freeze",
      "freezing-sphere", "freezing-trap", "frenzied-rush", "frenzy", "friends", "frightening-appearance", "frigid-explorer", "frost-axe", "frostmourne", "frosts-chill", "frozen-haunt", "fury-of-the-small", "gaseous-form", "gate",
      "gathered-whispers", "gaze-of-two-minds", "geas", "gem-of-brightness",
      "gem-of-seeing", "genie-magic", "genies-splendor", "geothermal-vent", "ghost-step-tattoo", "ghost-walk", "giant-insect", "giant-slayer-enchanted", "gibbering",
      "globe-of-invulnerability", "glorious-defense",
      "gloves-of-missile-snaring", "gloves-of-swimming-and-climbing",
      "glyph-of-warding", "go-to-ground", "goading-ammunition-arrow", "goading-ammunition-bolt", "goading-ammunition-bullet-firearm", "goading-ammunition-bullet-sling", "goading-ammunition-needle", "goading-attack", "golden-lions-rare", "grant-save-advantage",
      "grappler", "grasping-hand", "grasping-shot", "grasping-vine", "grave-dust-flight", "grave-ground", "grave-power", "grave-strike", "grave-touched", "grease", "great-weapon-fighting", "great-weapon-master",
      "greater-absorption-ioun-stone",
      "greater-magic-resistance", "greater-portent", "greater-restoration", "grenade-smoke", "group-recovery", "guardian-of-faith", "guidance", "guided-prayer",
      "guiding-bolt", "gust-of-wind", "hail-of-thorns", "hammer-of-thunderbolts", "hammer-of-thunderbolts-enchanted", "hand-of-harm", "hand-of-healing",
      "hand-of-ultimate-mercy", "harkons-bite", "harper-agent", "harper-teamwork", "harvest-undead", "haste", "heal", "healer", "healers-kit", "heat-aura", "heat-metal",
      "heavy-armor-master", "heightened-focus", "heightened-spell", "heist-planning-chamber", "hellish-rebuke", "helm-of-brilliance",
      "helm-of-brilliance-enchanted", "helm-of-telepathy",
      "heroes-feast", "heroic-warrior", "heroism", "hex", "hideous-laughter", "highmountain-tauren-lineage", "hills-tumble",
      "hold-monster", "hold-person", "holy-aura", "holy-avenger-enchanted", "holy-nimbus", "holy-star-of-mystra", "holy-water", "hooded-lantern",
      "horn-of-blasting", "horn-of-valhalla", "horseshoes-of-a-zephyr", "hot-streak", "hunger-of-hadar", "hunger-of-yeenoghu", "hunters-mark",
      "hunters-prey", "hunters-rime", "hunting-trap", "hurl-through-hell", "hypnotic-pattern", "hypnotic-presence", "ice-knife", "ice-spear", "ice-storm",
      "illusion-adept", "illusory-self", "imprisonment", "improved-blessed-strikes", "improved-brutal-strike", "improved-brutal-strike-2",
      "improved-circle-forms", "improved-cunning-strike", "improved-duplicity", "improved-elemental-fury", "improved-illusions", "improved-war-magic", "improved-warding-flare", "incendiary-cloud", "indomitable", "indomitable-might", "indomitable-teleport", "inflict-doubt", "innate-sorcery", "insect-plague", "inspiring-commander", "inspiring-movement",
      "inspiring-smite", "instinctive-charm", "instinctive-pounce", "interception", "intimidating-presence", "intoxicated-frenzy", "investment-of-the-chain-master",
      "invisibility", "invoke-duplicity", "iron-bands", "iron-bands-of-bilarro", "iron-body", "iron-flask",
      "iron-horn-of-valhalla", "ivory-goats", "jallarzis-storm-of-radiance",
      "jester", "jolt-to-life", "judgment-armor", "jump", "keoghtoms-ointment", "keyholes-dagger", "knowledge-from-a-past-life", "lamp", "lantern-bullseye",
      "lantern-hooded", "lantern-of-revealing", "large-form", "laser-pistol", "laser-rifle", "lay-on-hands", "leading-evasion",
      "leomunds-secret-chest", "leomunds-tiny-hut", "lesser-restoration", "levitate", "life-drain", "lifedrinker", "light", "lightbringer", "lightbringers-aura", "lightning-arrow",
      "lightning-ring", "limited-foresight", "living-shadow", "lolths-sting", "lordly-presence", "lordly-resolve", "lords-alliance-agent", "luck-blade-enchanted", "lucky", "lucky-foot", "lunar-form",
      "lunging-attack", "lupin-howl", "luring-song",
      "mace", "mace-of-disruption", "mace-of-smiting", "mace-of-terror", "mage-armor", "mage-breaker", "mage-hand", "mage-slayer", "mages-manacle", "magic-binding-chains", "magic-circle", "magic-jar",
      "magic-missile", "magic-resistance", "magic-weapon", "magnificent-mansion", "major-image", "manacles",
      "maneuvering-attack", "mangonel", "mantle-of-spell-resistance",
      "manual-of-bodily-health", "manual-of-gainful-exercise", "manual-of-quickness-of-action", "marble-elephant-rare", "mark-of-sacrifice", "marshal-undead", "martial-arts", "martial-training", "martialists-quarterstaff", "mass-cure-wounds", "mass-heal",
      "mass-suggestion", "master-transmuter", "mastered-abjuration", "mastered-conjuration", "mastered-divination", "mastered-enchantment", "mastered-evocation", "mastered-illusion", "mastered-necromancy", "mastered-transmutation", "masterful-shots", "maze", "mechanical-determination", "medium-armor-master", "melfs-acid-arrow", "menacing-attack", "metamorphosis", "mind-blank", "mind-corrosion", "mind-magic", "mind-sliver",
      "mind-spike", "mindless-rage", "minor-illusion", "mirror-image",
      "mirror-of-life-trapping", "mislead", "mist-walker", "misty-form",
      "misty-step", "mm-balor-fire-aura", "mm-balor-teleport", "mm-beholder-eye-rays", "mm-fire-aura-each", "mm-homunculus-bite",
      "mm-pseudodragon-sting", "mm-riposte", "mm-werebear-bite", "mm-wereboar-gore", "mm-wererat-bite", "mm-weretiger-bite",
      "mm-werewolf-bite", "mm-wight-life-drain",
      "modify-magic", "modify-memory", "moment-of-prescience", "monks-focus", "moon-touched-sword", "moon-touched-sword-enchanted", "moonbeam", "mooncloak", "moonlight-step",
      "moons-inspiration", "mordenkainens-faithful-hound", "mordenkainens-magnificent-mansion", "mordenkainens-sword", "move-and-attack", "mystic-fighting-style", "mythal-touched", "namers-needle", "natural-recovery",
      "naturally-stealthy",
      "natures-sanctuary", "natures-veil", "natures-ward", "natures-wrath",
      "necklace-of-adaptation", "necklace-of-prayer-beads", "necromancy-adept", "necromancy-spellbook", "necrotic-husk", "negative-energy-cone", "negative-energy-flood", "net", "nimble-escape",
      "nine-lives-stealer-enchanted", "noble-scion", "nondetection", "noxious-miasma", "oathbow-enchanted", "observant", "obsidian-steed-very-rare", "oil",
      "oil-of-sharpness", "oil-of-slipperiness", "oil-of-taggit", "one-with-shadows", "onyx-dog-rare", "open-hand-technique", "orb-of-damara",
      "orb-of-dragonkind", "orders-resilience", "otilukes-freezing-sphere", "otilukes-resilient-sphere", "ottos-irresistible-dance", "overchannel",
      "overwhelming-radiance", "pack-tactics", "pact-of-the-blade", "pact-of-the-chain", "pact-of-the-legion", "pale-tincture", "parry", "parry-maneuver", "pass-without-trace",
      "path-to-the-grave", "pbso-troglodyte-bite", "pbso-water-weird-constrict", "peerless-skill", "perfect-focus",
      "periapt-of-health", "periapt-of-wound-closure", "persistent-rage", "phantasmal-creatures", "phantasmal-force",
      "phantasmal-killer", "phantom-steed", "philter-of-love", "physicians-touch", "piercer", "piercing-shot", "pipes-of-haunting",
      "pipes-of-the-sewers", "plant-growth", "poison-basic",
      "poisoned-darts", "poisoned-needle", "poisoner", "polearm-master", "polymorph", "portal-jumper", "portent", "possession", "potent-cantrip",
      "potion-of-animal-friendship", "potion-of-climbing", "potion-of-diminution", "potion-of-dragons-breath-black", "potion-of-dragons-breath-blue", "potion-of-dragons-breath-green", "potion-of-dragons-breath-red", "potion-of-dragons-breath-white", "potion-of-fire-breath", "potion-of-flying", "potion-of-growth",
      "potion-of-healing", "potion-of-heroism", "potion-of-invisibility", "potion-of-invulnerability",
      "potion-of-mind-reading", "potion-of-pugilism",
      "potion-of-resistance", "potion-of-vitality", "power-of-shadow", "power-of-the-wilds", "power-word-fortify", "power-word-heal", "power-word-kill",
      "power-word-pain", "power-word-stun", "prayer-of-healing", "precise-hunter", "precision-attack", "preserve-life", "priest-spirit",
      "primal-companion", "primal-knowledge", "primordial-bond", "prismatic-rune", "prismatic-spray", "prismatic-wall", "proboscis", "produce-flame",
      "programmed-illusion", "project-image",
      "projected-claw", "projected-ward", "protection", "protection-from-energy", "protection-from-evil-and-good", "protection-from-poison", "prowl",
      "psionic-power", "psychic-blade", "psychic-defenses", "psychic-skewer", "psychic-spells", "psychic-veil", "purple-dragon-commandant", "purple-dragon-rook", "pursuit", "pushing-attack",
      "quarterstaff-of-the-acrobat", "quickened-spell", "quivering-palm", "radiance-of-the-dawn", "radiant-soul", "radiant-teleport", "rage", "rage-of-the-gods",
      "rage-of-the-wilds", "raise-dead", "rally", "rallying-surge", "ram", "ray-of-enfeeblement", "ray-of-frost", "reactive", "reactive-heads",
      "reanimated-companion", "reckless-attack", "recuperative-teleport", "red-elemental-gem",
      "regenerate", "regeneration", "regrowth", "relentless-avenger", "relentless-endurance", "relentless-hunter", "relentless-rage", "remarkable-athlete", "remorseless-winter",
      "remove-curse", "rend-mind", "repelling-blast", "resilient-sphere", "resistance", "restoring-touch", "resurrection",
      "retaliation", "revelation-in-flesh", "reverse-gravity", "revivify", "revolver", "reweave-fate", "rhw-ankhtepot-hand-of-fate", "rhw-azalin-rex-paralyzing-touch", "rhw-bodytaker-plant-entrapping-pod", "rhw-bodytaker-plant-transfer-harm", "rhw-boneless-smother", "rhw-carrion-stalker-stinger", "rhw-carrion-stalker-tentacle", "rhw-chakuna-barbed-spear", "rhw-cthulhu-multiattack", "rhw-cthulhu-warp", "rhw-deaths-head-tree-overhanging-branches", "rhw-dullahan-headless-wail", "rhw-ebonbane-multiattack", "rhw-ebonbane-possess-dead", "rhw-ez-davenir-bolster-allies", "rhw-ez-davenir-curse-of-the-all-seeing-eye", "rhw-gallows-speaker-aura-of-violence", "rhw-gallows-speaker-howling-wind", "rhw-greater-star-spawn-emissary-unearthly-bile", "rhw-gug-chew", "rhw-harkon-lukas-bite-dire-wolf-or-hybrid-form-only", "rhw-harkon-lukas-multiattack", "rhw-inquisitor-of-the-mind-fire-multiattack", "rhw-inquisitor-of-the-sword-metabolic-control", "rhw-ivan-dilisnya-deadly-contraption", "rhw-ivan-dilisnya-trapped-ground", "rhw-loup-garou-bite-dire-wolf-or-hybrid-form-only", "rhw-loup-garou-multiattack", "rhw-madam-eva-apocalyptic-visions", "rhw-madam-eva-radiant-flame", "rhw-mordenheims-monster-violent-leap", "rhw-necrichor-blood-puppeteering", "rhw-priest-of-osybus-soul-tattoo", "rhw-ramya-vasavadan-illusory-disguise", "rhw-ramya-vasavadan-words-of-silence", "rhw-relentless-nightmare-multiattack", "rhw-rudolph-van-richten-silver-sword-cane", "rhw-saidra-dhonaire-multiattack", "rhw-shoggoth-suction-burst", "rhw-strahd-von-zarovich-multiattack", "rhw-strigoi-protective-swarm", "rhw-vampire-mind-flayer-sunlight-hypersensitivity", "rhw-vampire-nosferatu-sunlight-hypersensitivity", "rhw-viktra-mordenheim-bolster-inventions", "rhw-viktra-mordenheim-syringe", "rhw-vladeska-drakov-dreadful-impaling", "rhw-waxwork-meltable", "rhw-wereraven-beak-raven-or-hybrid-form-only", "rhw-wereraven-multiattack", "rhw-yithian-mind-swap", "ring-of-animal-influence",
      "ring-of-dedicated-focus", "ring-of-djinni-summoning", "ring-of-elemental-command-air",
      "ring-of-elemental-command-earth", "ring-of-elemental-command-fire", "ring-of-elemental-command-water", "ring-of-evasion",
      "ring-of-feather-falling", "ring-of-free-action", "ring-of-invisibility", "ring-of-shooting-stars", "ring-of-spell-turning",
      "ring-of-the-ram", "ring-of-warmth", "ring-of-x-ray-vision", "riposte", "ritual-adept", "ritual-sickle", "roar", "robe-of-eyes",
      "robe-of-scintillating-colors", "robe-of-stars", "robe-of-the-archmagi", "rod-of-absorption", "rod-of-alertness",
      "rod-of-lordly-might", "rod-of-rulership", "rod-of-the-sleepwalker", "rolling-stone", "rope", "rope-of-entanglement", "roving", "rumbling-movement",
      "sacred-flame", "sacred-weapon", "sanctuary", "sanguine-drain", "savage-attacker", "scarab-of-protection",
      "scholars-anchoring-bangle", "scimitar-of-speed", "scorching-ray", "scroll-of-protection", "scroll-of-protection-aberration-enchanted",
      "scroll-of-protection-beast-enchanted", "scroll-of-protection-celestial-enchanted", "scroll-of-protection-construct-enchanted",
      "scroll-of-protection-dragon-enchanted", "scroll-of-protection-elemental-enchanted", "scroll-of-protection-fey-enchanted",
      "scroll-of-protection-fiend-enchanted", "scroll-of-protection-giant-enchanted", "scroll-of-protection-humanoid-enchanted",
      "scroll-of-protection-monstrosity-enchanted", "scroll-of-protection-ooze-enchanted", "scroll-of-protection-plant-enchanted",
      "scroll-of-protection-undead-enchanted", "scroll-of-titan-summoning", "scrying", "sculpt-spells", "sear-undead",
      "searing-smite", "searing-vengeance", "second-skin", "second-story-work", "secret-chest", "see-invisibility",
      "seeking-shot", "seeking-spell", "self-restoration", "sense-magic", "sentinel",
      "sentinel-at-deaths-door", "sentinel-shield", "sequester", "serpentine-owl-rare", "shade-spirit", "shadow-shot", "shadow-stealth", "shadow-step", "shadow-veil",
      "shadow-walk", "shadowform", "shadowy-dodge", "shadowy-teleport", "shape-shift", "shared-resilience", "sharp-eye-ravenloft", "sharpshooter", "shatter", "shield", "shield-master",
      "shield-of-missile-attraction", "shield-of-the-cavalier", "shillelagh", "shining-smite", "shocking-grasp",
      "sickening-vapors", "sigil-of-chains", "sigil-of-flame", "silence", "silent-image", "silver-hemmed-cape",
      "silver-horn-of-valhalla", "silver-lance", "silver-needle", "silver-raven-uncommon", "simbuls-synostodweomer", "skulker", "skull", "slam", "slasher", "sleep",
      "sleet-storm", "slippers-of-spider-climbing", "slow", "slow-fall", "smelting-charge", "smite-of-protection", "sneak-attack",
      "soldier-feature", "song-of-defense", "song-of-victory", "soothing-familiar", "sorcery-incarnate", "soul-fragments", "soul-of-vengeance", "soul-reap", "soul-shatter", "soul-trinkets",
      "spare-the-dying", "spear", "speedy", "spell-duelists-trophy", "spell-mimicry-vitriolic-sphere", "spell-resistance", "spell-resistant",
      "spell-sniper", "spell-subterfuge", "spell-thief", "spellfire-adept", "spellfire-burst", "spellfire-flare", "spellfire-spark",
      "spellfire-storm", "spellguard-shield", "sphere-of-annihilation", "spider-climb", "spider-staff", "spiders-sting", "spike-growth",
      "spirit-guardians", "spirit-lantern", "spirit-shroud",
      "spiritual-weapon", "staff-of-charming", "staff-of-power", "staff-of-striking", "staff-of-swarming-insects",
      "staff-of-the-lost", "staff-of-the-magi", "staff-of-the-python", "staff-of-thunder-and-lightning", "staff-of-withering", "staggering-smite", "starfall",
      "starry-wisp", "steady-aim", "steel-wind-strike", "stench", "steps-of-the-fey", "stinking-cloud", "stomp",
      "stone-of-controlling-earth-elementals", "stones-endurance", "storm-of-radiance", "storm-of-vengeance", "storms-thunder", "street-justice", "strike-fear",
      "stroke-of-luck", "studied-attacks", "stunning-strike", "subtle-spell", "suggestion", "summon-aberration", "summon-beast", "summon-celestial",
      "summon-construct", "summon-dinosaur", "summon-dragon", "summon-elemental", "summon-fey", "summon-fiend", "summon-plant", "summon-undead", "sun-blade", "sunbeam",
      "sunburst", "sunlight-weakness", "superior-defense", "superior-hunters-defense", "superior-hunters-prey",
      "superior-inspiration", "superior-magic-resistance", "superior-potion-of-healing", "supreme-healing", "supreme-potion-of-healing", "supreme-sneak",
      "survivor", "survivor-ravenloft", "swallow", "swarm", "sweeping-attack", "swift-quiver", "swoop", "sword-of-answering", "sword-of-kas",
      "sword-of-life-stealing-enchanted", "sword-of-sharpness", "sword-of-sharpness-enchanted", "sword-of-vengeance-enchanted",
      "sword-of-wounding-enchanted",
      "sylunes-viper", "symbiotic-being", "symbol", "synaptic-static", "tactical-assessment", "tactical-charge", "tactical-mind", "tactical-shift", "tail-stinger",
      "talisman-of-pure-good", "talisman-of-ultimate-evil", "tandem-footwork", "tashas-hideous-laughter", "tavern-brawler", "tce-bladesong", "tce-glorious-defense", "tce-hand-of-harm", "tce-song-of-defense", "tce-song-of-victory", "teeth-of-dahlver-nar", "telekinesis", "telekinetic",
      "telekinetic-thrust", "teleport", "tensers-floating-disk", "tentacle-rod", "terrifying-aura", "thiefs-reflexes",
      "thorn-whip", "thought-shield", "thrown-weapon-fighting", "thunderous-greatclub", "thunderous-smite", "thunderwave", "tides-of-chaos", "time-stop", "tinderbox", "tiny-hut",
      "toll-the-dead",
      "tome-of-clear-thought", "tome-of-leadership-and-influence", "tome-of-the-stilled-tongue", "tome-of-understanding", "torch", "torpor", "touch-of-death", "touch-of-the-grave",
      "toxic-escape", "training-in-war-and-song", "trampling-charge", "transmutation-adept", "transmuted-anatomy", "transmuted-spell", "travel-along-the-tree", "trebuchet", "tree-club", "tree-of-life", "tricksters-transposition",
      "trident-of-fish-command", "trip-attack", "true-resurrection",
      "true-seeing-crystal-ball-of", "true-strike", "truth-serum", "tsunami",
      "twinned-spell", "tyro-of-the-gauntlet", "umbral-dagger", "umbral-form", "unarmed-fighting", "unarmed-strike", "unarmored-movement", "unbreakable-majesty",
      "uncanny-dodge", "uncanny-metabolism", "uncertain-footing", "undead-fortitude", "undying-sentinel", "unraveling-flesh", "unseen-servant", "upheaval", "use-magic-device",
      "valor-extra-attack", "vampire-weakness", "vampiric-bite", "vampiric-touch", "vestige-companion", "vestige-power", "vestige-recovery", "vicious-mockery", "vile-appearance",
      "vine-attack", "viral-aura",
      "vision-of-elapsing-eons", "vitality-of-the-tree", "vitriolic-sphere", "vorpal-sword-enchanted", "vow-of-enmity", "wail-of-the-banshee", "wails-from-the-grave",
      "wall-of-fire", "wall-of-force", "wall-of-ice", "wall-of-stone", "wall-of-thorns", "wand-of-fear", "wand-of-paralysis",
      "wand-of-polymorph", "wand-of-web",
      "wand-of-wonder", "war-caster", "war-magic", "war-priest", "wardaway", "warding-bond", "warding-charm", "warding-flare", "warlike-familiar",
      "warp-body", "warp-step", "warping-implosion", "watchers", "water-element", "water-form", "watery-rush", "wave", "waves-of-exhaustion", "wayfarer-spirit",
      "weakening-breath", "weapon-of-warning-enchanted", "web", "weird", "weird-insight", "whelm", "whip-feather-token", "whip-quaals-feather-token",
      "whirling-form", "whirlwind-of-sand", "wild-companion", "wild-resurgence", "wind-walk", "wind-wall", "witch-bolt", "word-of-radiance", "wow-akumai-caustic-bile", "wow-akumai-multiattack", "wow-akumai-song-of-nyalotha", "wow-alleria-windrunner-spatial-rift", "wow-alleria-windrunner-void-stealth", "wow-alzzin-the-wildshaper-multiattack", "wow-ancient-of-war-natures-fury", "wow-anti-spell-tome-anti-spell-field", "wow-anubarak-submerge", "wow-arcanist-doan-arcane-bubble", "wow-baron-ashbury-dark-archangel-form", "wow-baron-silverlaine-odos-blinding-shadows", "wow-baron-silverlaine-rethilgores-soul-drain", "wow-bear-form-growl", "wow-black-dragonflight-dragon-pyroclastic-eruption", "wow-bloodmage-thalnos-spirit-gale", "wow-blue-dragonflight-dragon-spellfreeze-breath", "wow-blue-dragonflight-drake-spellfreeze-breath", "wow-blue-dragonflight-whelp-spellfreeze-breath", "wow-cat-form-pounce", "wow-commander-springvale-aura-of-desecration", "wow-crimson-proto-whelp-sting", "wow-drunken-technique", "wow-edwin-vancleef-scimitar", "wow-felhound-drink-magic", "wow-felhound-smell-magic", "wow-foreman-rhahkzor-whirlwind-maul", "wow-gelihast-intercept", "wow-gelihast-multiattack", "wow-gelihast-sticky-net", "wow-gilnid-repair-prototype", "wow-green-dragonflight-dragon-dream-banishment", "wow-hadronox-leech-poison", "wow-houndmaster-loksey-aura-of-loyalty", "wow-illidan-stormrage-agile-movement", "wow-illidan-stormrage-multiattack", "wow-jaina-proudmoore-master-of-frost", "wow-krikthir-the-gatewatcher-curse-of-fatigue", "wow-krikthir-the-gatewatcher-multiattack", "wow-lich-king-arthas-defile", "wow-lord-godfrey-cursed-bullet", "wow-mass-polymorph", "wow-nerubian-warrior-multiattack", "wow-nightmare-corrupted-green-dragon-dream-banishment", "wow-nraqi-faceless-general-draining-whispers", "wow-old-ironbark-natures-fury", "wow-prince-tortheldrin-fel-metamorphosis", "wow-prince-tortheldrin-fel-rush", "wow-ragnaros-magma-blast", "wow-ragnaros-master-of-flames", "wow-ragnaros-submerge", "wow-red-dragonflight-dragon-renewing-flame", "wow-scarlet-champion-herod-heroic-leap", "wow-springvales-specter-screams-of-the-past", "wow-thrall-spirit-wolf-strike", "wow-warding-maneuver", "wrath-of-the-sea",
      "wrath-of-the-wild", "wrathful-smite", "xmm-abominable-yeti-fear-of-fire", "xmm-adult-brass-dragon-blazing-light",
      "xmm-adult-copper-dragon-giggling-magic", "xmm-adult-gold-dragon-banish", "xmm-air-elemental-whirlwind",
      "xmm-ancient-black-dragon-cloud-of-insects", "xmm-ancient-copper-dragon-giggling-magic",
      "xmm-ancient-gold-dragon-banish", "xmm-animal-lord-animal-spirit", "xmm-animated-rug-of-smothering-smother", "xmm-arch-hag-spiteful-escape",
      "xmm-arch-hag-tongue-twister", "xmm-arch-hag-witch-strike", "xmm-balor-lightning-blade", "xmm-bandit-crime-lord-deadly-aim",
      "xmm-banshee-deathly-wail", "xmm-bearded-devil-infernal-glaive", "xmm-black-pudding-dissolving-pseudopod", "xmm-black-pudding-split",
      "xmm-blob-of-annihilation-decay", "xmm-bugbear-stalker-abduct", "xmm-bugbear-warrior-abduct", "xmm-bulette-leap", "xmm-bulette-pup-leap",
      "xmm-bullywug-bog-sage-leap", "xmm-bullywug-warrior-leap", "xmm-chain-devil-unnerving-gaze", "xmm-clay-golem-hasten", "xmm-cloaker-attach",
      "xmm-couatl-constrict", "xmm-darkmantle-crush", "xmm-darkmantle-darkness-aura", "xmm-death-slaad-chaos-blade", "xmm-dire-worg-dreadful-howl",
      "xmm-dracolich-life-suppression", "xmm-dracolich-terrifying-presence", "xmm-elemental-cataclysm-cataclysmic-event",
      "xmm-elemental-cultist-elemental-claw", "xmm-elephant-trample", "xmm-ettercap-web-strand", "xmm-ettin-morningstar",
      "xmm-flumph-prone-deficiency", "xmm-galeb-duhr-avalanche-slam", "xmm-giant-ape-leap",
      "xmm-giant-hyena-rampage", "xmm-giant-octopus-ink-cloud", "xmm-giant-octopus-tentacles", "xmm-gibbering-mouther-aberrant-ground",
      "xmm-gnoll-demoniac-rampage", "xmm-gnoll-fang-of-yeenoghu-rampage", "xmm-gnoll-pack-lord-incite-rampage", "xmm-gnoll-pack-lord-rampage",
      "xmm-goblin-hexer-jinx", "xmm-gray-slaad-chaos-claw", "xmm-green-slaad-chaos-staff", "xmm-grell-abduct",
      "xmm-gulthias-blight-life-draining-root", "xmm-haunting-revenant-haunted-zone", "xmm-haunting-revenant-invitation",
      "xmm-haunting-revenant-object-slam", "xmm-hook-horror-hook", "xmm-horned-devil-infernal-tail", "xmm-incubus-nightmare",
      "xmm-intellect-devourer-steal-body", "xmm-invisible-stalker-vortex", "xmm-juvenile-shadow-dragon-living-shadow", "xmm-kraken-fling",
      "xmm-kraken-toxic-ink", "xmm-lacedon-ghoul-claw", "xmm-lizardfolk-sovereign-charge", "xmm-magmin-ignited-illumination",
      "xmm-marilith-constrict", "xmm-mimic-adhesive-object-form-only", "xmm-mimic-pseudopod", "xmm-myconid-adult-sun-sickness",
      "xmm-myconid-sovereign-sun-sickness", "xmm-myconid-sprout-sun-sickness", "xmm-ochre-jelly-split", "xmm-octopus-ink-cloud",
      "xmm-phase-spider-bite", "xmm-piercer-drop", "xmm-pixie-faerie-dust", "xmm-pixie-wonderbringer-faerie-dust",
      "xmm-poltergeist-telekinetic-thrust", "xmm-psychic-gray-ooze-pseudopod", "xmm-red-slaad-injecting-claw", "xmm-revenant-vow-of-revenge",
      "xmm-roper-tentacle", "xmm-sahuagin-baron-fiendish-blood", "xmm-scout-captain-aim",
      "xmm-shadow-dragon-living-shadow", "xmm-shadow-dragon-veil-of-shadow", "xmm-sphinx-of-secrets-curse-of-the-riddle",
      "xmm-sphinx-of-wonder-burst-of-ingenuity", "xmm-swarm-of-stirges-swarm-of-proboscises", "xmm-tarrasque-world-shaking-movement",
      "xmm-treant-animate-trees", "xmm-tree-blight-grasping-root", "xmm-triceratops-gore", "xmm-ultroloth-hypnotic-gaze",
      "xmm-umber-hulk-confusing-gaze", "xmm-vampire-bite-bat-or-vampire-form-only", "xmm-vampire-nightbringer-sunlight-hypersensitivity",
      "xmm-vampire-spawn-bite", "xmm-violet-fungus-necrohulk-absorb-body", "xmm-violet-fungus-necrohulk-spore-bomb",
      "xmm-warrior-commander-counterattack", "xmm-warrior-commander-greatsword", "xmm-will-o-wisp-vanish", "xmm-worg-bite", "xmm-yeti-fear-of-fire",
      "xphb-beast-of-the-land-beasts-strike",
      "yellow-elemental-gem", "yolandes-regal-presence", "zealous-presence", "zhentarim-ruffian", "zhentarim-tactics", "zone-of-amicability", "zone-of-truth",
    ]);
    expect(CONTENT["aura-of-protection"].aura.radius).toBe(10);
    expect(CONTENT.hex.triggers).toHaveLength(1);
  });
});

/*
 * Content of another module (api.content.register / hook dnd5e-combat.registerContent, runtime/content/content.mjs). Synthetic
 * example: a campaign module that declares its creatures (circle with shared HP, second phase, last stand) and
 * corrects a shipped entry. The real tables live in their (private) modules; the engine does not know them.
 */
describe("content registered by another module", () => {
  const TABLE = {
    "exemple-cercle": { sharedHp: true },
    "exemple-seconde-phase": { secondPhase: { activity: "phase2Transform0", keepConditions: false } },
    "exemple-dernier-rempart": { triggers: [{ on: "isDamaged", if: { "target.hpAtMost": 50 }, do: [{ type: "use" }] }], lastStand: { threshold: 50 } },
    "exemple-riposte": { triggers: [{ on: "isMissed", if: { "activity.isMelee": true }, do: [{ type: "use", target: "source", advantage: true }] }] },
    "aura-of-protection": { aura: { radius: 30 } }
  };

  it("is validated in the same schema as the shipped content", () => {
    expect(validateTable(TABLE, { facts })).toEqual([]);
  });

  it("merges on top of the shipped content, then is removed without a trace", () => {
    const before = JSON.stringify(CONTENT);
    expect(registerTable("module-exemple", TABLE)).toEqual(Object.keys(TABLE));
    expect(registeredTables()).toEqual({ "module-exemple": Object.keys(TABLE) });
    expect(CONTENT["exemple-cercle"]).toEqual({ sharedHp: true });
    expect(CONTENT["exemple-seconde-phase"].secondPhase).toEqual({ activity: "phase2Transform0", keepConditions: false });
    // A shipped entry is corrected field by field (mergeEntries), not replaced.
    expect(CONTENT["aura-of-protection"].aura).toEqual({ ...SHIPPED["aura-of-protection"].aura, radius: 30 });
    expect(SHIPPED["aura-of-protection"].aura.radius).toBe(10);
    expect(SHIPPED["exemple-cercle"]).toBeUndefined();
    expect(validateTable(CONTENT, { facts })).toEqual([]);
    // Registering the same source again replaces its table.
    registerTable("module-exemple", { "exemple-cercle": { sharedHp: true } });
    expect(CONTENT["exemple-seconde-phase"]).toBeUndefined();
    expect(unregisterTable("module-exemple")).toBe(true);
    expect(registeredTables()).toEqual({});
    expect(JSON.stringify(CONTENT)).toBe(before);
  });

  it("two modules stack up in registration order", () => {
    registerTable("premier", { "exemple-riposte": TABLE["exemple-riposte"] });
    registerTable("second", { "exemple-riposte": { triggers: [{ on: "isHit", do: [{ type: "use" }] }] } });
    expect(CONTENT["exemple-riposte"].triggers[0].on).toBe("isHit");
    unregisterTable("second");
    expect(CONTENT["exemple-riposte"].triggers[0].on).toBe("isMissed");
    unregisterTable("premier");
    expect(CONTENT["exemple-riposte"]).toBeUndefined();
  });
});

describe("bricks (SPEC §16): outcome steps, replayed sister, repeated save", () => {
  it("move: mode, positive distance, unit — and only at an outcome", () => {
    expect(validateEntry({ triggers: [{ on: "failedSave", do: [{ type: "move", mode: "push", distance: 10, units: "ft" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "hit", do: [{ type: "move", mode: "pull", distance: 10, units: "ft" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "failedSave", do: [{ type: "move", mode: "throw", distance: 0, units: 5 }] }] }, { facts })).toEqual([
      "triggers[0].do[0].mode: push, pull, choose, random", "triggers[0].do[0].distance: positive number or formula", "triggers[0].do[0].units: unit required"
    ]);
    expect(validateEntry({ triggers: [{ on: "isHit", do: [{ type: "move", mode: "push", distance: 5, units: "ft" }] }] }, { facts }))
      .toEqual(["triggers[0].do: \"move\" requires an outcome moment (hit, failedSave, savedSave)"]);
  });

  it("status: a condition, at an outcome", () => {
    expect(validateEntry({ triggers: [{ on: "failedSave", do: [{ type: "status", status: "prone" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "failedSave", do: [{ type: "status" }] }] }, { facts })).toEqual(["triggers[0].do[0].status: condition required"]);
    expect(validateEntry({ triggers: [{ on: "enter", do: [{ type: "status", status: "prone" }] }] }, { facts }))
      .toEqual(["triggers[0].do: \"status\" requires an outcome moment (hit, failedSave, savedSave)"]);
  });

  it("replay: a sister per activity id", () => {
    expect(validateEntry({ triggers: [{ on: "turnStart", do: [{ type: "replay", activity: "dnd5eactivity000" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "turnStart", do: [{ type: "replay", activity: "abc" }] }] }, { facts }))
      .toEqual(["triggers[0].do[0].activity: activity id (16 characters) expected"]);
  });

  it("resave: on the creature's turn, carried by the effect", () => {
    expect(validateEntry({ triggers: [{ on: "endOfTurn", via: "effect", do: [{ type: "resave" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "endOfTurn", do: [{ type: "resave" }] }] }, { facts }))
      .toEqual(["triggers[0].do: \"resave\" requires moments among startOfTurn, endOfTurn, isDamaged and via: \"effect\""]);
    expect(validateEntry({ triggers: [{ on: "turnEnd", via: "effect", do: [{ type: "resave" }] }] }, { facts }))
      .toEqual(["triggers[0].do: \"resave\" requires moments among startOfTurn, endOfTurn, isDamaged and via: \"effect\""]);
    expect(validateEntry({ triggers: [{ on: "endOfTurn", via: "bearer", do: [{ type: "resave" }] }] }, { facts })[0]).toBe("triggers[0].via: effect");
    // "Domination", Tasha's Hideous Laughter: the save is also replayed when the creature takes damage.
    expect(validateEntry({ triggers: [{ on: ["endOfTurn", "isDamaged"], via: "effect", do: [{ type: "resave" }] }] }, { facts })).toEqual([]);
  });

  it("retaliation (B9): damage to the attacker, at the isHit moment only — formula and type, or activity", () => {
    expect(validateEntry({ triggers: [{ on: "isHit", via: "effect", fromEffect: "YbUr13GTnMrootmf", if: { "activity.isMelee": true },
      do: [{ type: "damage", to: "source", formula: "2d8", damageType: "fire" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "isHit", do: [{ type: "damage", to: "source", activity: "OzlTY1z1gup4C2Qq" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "isHit", do: [{ type: "damage", to: "source" }] }] }, { facts }))
      .toEqual(["triggers[0].do[0].formula: formula required", "triggers[0].do[0].damageType: damage type required"]);
    expect(validateEntry({ triggers: [{ on: ["isHit", "isDamaged"], do: [{ type: "damage", to: "source", formula: "1d8", damageType: "acid" }] }] }, { facts }))
      .toEqual(["triggers[0].do: a riposte (to: \"source\") requires isHit as the only moment"]);
    expect(validateEntry({ triggers: [{ on: "preDamageRoll", do: [{ type: "damage", to: "nobody", activity: "OzlTY1z1gup4C2Qq", formula: "1", damageType: "fire" }] }] }, { facts }))
      .toEqual(["triggers[0].do[0].to: source, origin, bearer, self", "triggers[0].do[0].activity: only for a riposte (to: \"source\") or the bearer (to: \"bearer\", \"self\")"]);
  });

  it("§19: outcome damage (half on a success) and the bearer's damage on its turn", () => {
    expect(validateEntry({ triggers: [{ on: "failedSave", do: [{ type: "damage", formula: "2d4", damageType: "necrotic", onSave: "half" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "hit", do: [{ type: "damage", formula: "2d8", damageType: "necrotic" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "hit", do: [{ type: "damage", formula: "2d8", damageType: "necrotic", onSave: "half" }] }] }, { facts }))
      .toEqual(["triggers[0].do: \"onSave\" requires failedSave as the only moment, without \"to\""]);
    expect(validateEntry({ triggers: [{ on: "failedSave", do: [{ type: "damage", formula: "2d4", damageType: "necrotic", onSave: "all" }] }] }, { facts }))
      .toEqual(["triggers[0].do[0].onSave: half, none"]);
    expect(validateEntry({ triggers: [{ on: "endOfTurn", via: "effect", fromEffect: "NgglkyjzTbDh5Loa",
      do: [{ type: "damage", to: "bearer", activity: "uAyE5DrJp0YpElcw" }, { type: "remove" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "endOfTurn", via: "effect", do: [{ type: "damage", to: "bearer", formula: "2d8", damageType: "psychic" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "isDamaged", via: "effect", do: [{ type: "damage", to: "bearer", formula: "2d8", damageType: "psychic" }] }] }, { facts }))
      .toEqual(["triggers[0].do: the bearer's damage (to: \"bearer\") requires moments among startOfTurn, endOfTurn, originTurnStart, movesWillingly and via: \"effect\""]);
  });

  it("§19: savedEffects (ids) and ignoresCloseCombat (true)", () => {
    expect(validateEntry({ savedEffects: ["yril8uhQgO1dR507"], ignoresCloseCombat: true }, { facts })).toEqual([]);
    expect(validateEntry({ savedEffects: ["court"], ignoresCloseCombat: "oui" }, { facts }))
      .toEqual(["savedEffects: list of effect ids (16 characters)", "ignoresCloseCombat: true or absent"]);
    expect(mergeEntries([{ savedEffects: ["yril8uhQgO1dR507"] }, { ignoresCloseCombat: true }]))
      .toEqual({ savedEffects: ["yril8uhQgO1dR507"], ignoresCloseCombat: true });
  });

  it("movable area (B18): positive distance, unit", () => {
    expect(validateEntry({ movable: { distance: 60, units: "ft" } }, { facts })).toEqual([]);
    expect(validateEntry({ movable: { distance: 30, units: "ft", cost: "none" } }, { facts })).toEqual([]);
    expect(validateEntry({ movable: { distance: 30, units: "ft", cost: "bonus" } }, { facts })).toEqual(['movable.cost: "none"']);
    expect(validateEntry({ movable: { distance: 0, units: "", speed: 1 } }, { facts }))
      .toEqual(["movable.distance: positive number", "movable.units: unit required", "movable.speed: unknown key"]);
  });

  it("summon (B12): Initiative \"after\" or \"own\", nothing else", () => {
    expect(validateEntry({ summon: { initiative: "after" } }, { facts })).toEqual([]);
    expect(validateEntry({ summon: { initiative: "first", count: 2 } }, { facts })).toEqual(["summon.initiative: \"after\", \"own\" or \"none\""]);
    expect(validateEntry({ summon: { initiative: "own", count: 2 } }, { facts })).toEqual(["summon.count: unknown key"]);
    // §394: a summon can be targeted only if `targetedSummon` asks for it; `untargeted` is no longer read anywhere — the shipped
    // content no longer declares it, an already written table that carries it stays valid.
    expect(Object.keys(SHIPPED).filter(id => "untargeted" in (SHIPPED[id].summon ?? {}))).toEqual([]);
    expect(validateEntry({ summon: { initiative: "own", untargeted: true } }, { facts })).toEqual([]);
  });

  it("consumed mark (B10): one side, at the preAttackRoll moment, carried by an effect", () => {
    expect(validateEntry({ triggers: [{ on: "preAttackRoll", via: "effect", do: [{ type: "advantage" }, { type: "consume", side: "target" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "preAttackRoll", do: [{ type: "consume", side: "both" }] }] }, { facts })).toEqual([
      "triggers[0].do[0].side: \"target\" or \"source\"",
      "triggers[0].do: \"consume\" requires the preAttackRoll moment and via: \"effect\""
    ]);
  });

  it("reduction (B14): halve with a reaction at isHit; sharing toward the origin; reserve", () => {
    expect(validateEntry({ triggers: [{ on: "isHit", do: [{ type: "use" }, { type: "halve" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "isHit", do: [{ type: "halve" }] }] }, { facts }))
      .toEqual(["triggers[0].do: \"halve\" requires the isHit or allyIsHit moment and a \"use\" reaction"]);
    expect(validateEntry({ triggers: [{ on: "isDamaged", via: "effect", do: [{ type: "damage", to: "origin" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "isDamaged", do: [{ type: "damage", to: "origin" }] }] }, { facts }))
      .toEqual(["triggers[0].do: a damage share (to: \"origin\") requires isDamaged as the only moment and via: \"effect\""]);
    expect(validateEntry({ absorb: { activeAfter: "Hha69hPMTYWhDE4A", recharge: { school: "abj", perLevel: 2 } } }, { facts })).toEqual([]);
    expect(validateEntry({ absorb: { activeAfter: "x", recharge: { school: "abj", perLevel: 0 }, max: 3 } }, { facts })).toEqual([
      "absorb.activeAfter: activity id (16 characters) expected", "absorb.recharge.perLevel: positive number", "absorb.max: unknown key"
    ]);
  });

  it("teleport (B11): positive distance, unit, optional activity", () => {
    expect(validateEntry({ teleport: { distance: 30, units: "ft" } }, { facts })).toEqual([]);
    expect(validateEntry({ teleport: { distance: 0, units: "", activity: "x", range: 1 } }, { facts })).toEqual([
      "teleport.distance: positive number", "teleport.units: unit required", "teleport.activity: activity id (16 characters) expected", "teleport.range: unknown key"
    ]);
  });

  it("fromEffect: an effect id, with via: \"effect\"; trace: true", () => {
    expect(validateEntry({ triggers: [{ on: "isHit", fromEffect: "abc", do: [{ type: "use" }] }] }, { facts }))
      .toEqual(["triggers[0].fromEffect: effect id (16 characters)", "triggers[0].fromEffect: requires via: \"effect\""]);
    expect(validateEntry({ trace: true }, { facts })).toEqual([]);
    expect(validateEntry({ trace: "oui" }, { facts })).toEqual(["trace: true or { activity?, show?, attack? }"]);
    expect(mergeEntries([{ trace: true }, { aura: { radius: 5 } }])).toEqual({ trace: true, aura: { radius: 5 } });
  });

  it("remove (B8): the effect ends at a moment of the bearer, carried by the effect", () => {
    expect(validateEntry({ triggers: [{ on: "isDamaged", via: "effect", do: [{ type: "remove" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "isDamaged", do: [{ type: "remove" }] }] }, { facts }))
      .toEqual(["triggers[0].do: \"remove\" requires bearer moments (startOfTurn, endOfTurn, isAttacked, isDamaged, isHit, originTurnStart, movesWillingly) and via: \"effect\""]);
    expect(validateEntry({ triggers: [{ on: ["isDamaged", "hit"], via: "effect", do: [{ type: "remove" }] }] }, { facts })[0]).toMatch(/"remove"/);
  });

  it("advantage / disadvantage: only before an attack roll", () => {
    expect(validateEntry({ triggers: [{ on: "preAttackRoll", if: { "source.allyNearTarget": { distance: 5, units: "ft" } }, do: [{ type: "advantage" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "preAttackRoll", via: "effect", do: [{ type: "disadvantage" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "isHit", do: [{ type: "advantage" }] }] }, { facts })).toEqual(["triggers[0].do: \"advantage\" requires the preAttackRoll moment"]);
  });

  it("ward: at the isAttacked moment, carried by the effect, optional sister activity", () => {
    expect(validateEntry({ triggers: [{ on: "isAttacked", via: "effect", do: [{ type: "ward" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "isAttacked", via: "effect", do: [{ type: "ward", activity: "6TdVnZPI3lxQrycI" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "isAttacked", via: "effect", do: [{ type: "ward", activity: "x" }] }] }, { facts })).toEqual(["triggers[0].do[0].activity: activity id (16 characters) expected"]);
    expect(validateEntry({ triggers: [{ on: "isAttacked", do: [{ type: "ward" }] }] }, { facts })).toEqual(["triggers[0].do: \"ward\" requires the isAttacked moment and via: \"effect\""]);
    expect(validateEntry({ triggers: [{ on: "castsSpell", if: { "target.seesSource": true }, do: [{ type: "use", target: "source" }] }] }, { facts })).toEqual([]);
  });

  it("the shipped content uses each brick at least once", () => {
    expect(CONTENT["thunderwave"].triggers[0].do[0]).toEqual({ type: "move", mode: "push", distance: 10, units: "ft" });
    expect(CONTENT["thorn-whip"].triggers[0]).toMatchObject({ on: "hit", if: { "target.sizeAtMost": "lg" } });
    expect(CONTENT["stinking-cloud"].triggers[0].do[0].activity).toBe("dnd5eactivity000");
    expect(CONTENT["sleet-storm"].triggers.map(t => t.do[0].type)).toEqual(["replay", "status"]);
    expect(CONTENT["hold-person"].triggers[0]).toMatchObject({ on: "endOfTurn", via: "effect" });
    expect(CONTENT["great-weapon-master"].triggers[0].do[0].damageType).toBe("weapon");
    // Seen in play: an attack made on another creature's turn also received the proficiency bonus.
    expect(CONTENT["great-weapon-master"].triggers[0].if)
      .toMatchObject({ "activity.hasProperty": "hvy", "source.onOwnTurn": true });
    expect(CONTENT["faerie-fire"].triggers[0]).toMatchObject({ on: "preAttackRoll", via: "effect" });
    expect(CONTENT["pack-tactics"].triggers[0].do[0].type).toBe("advantage");
    expect(CONTENT["protection-from-evil-and-good"].triggers[0].do[0].type).toBe("disadvantage");
    expect(CONTENT["counterspell"].triggers[0]).toMatchObject({ on: "castsSpell", do: [{ type: "use", target: "source" }] });
    expect(CONTENT["sanctuary"].triggers[0]).toMatchObject({ on: "isAttacked", via: "effect", do: [{ type: "ward", activity: "6TdVnZPI3lxQrycI" }] });
  });
});

describe("overlay: choice", () => {
  it("is merged field by field, like aura and onHit", () => {
    const merged = mergeEntries([{ choice: { effects: "one" } }, { choice: { prompt: "Laquelle ?" } }]);
    expect(merged).toEqual({ choice: { effects: "one", prompt: "Laquelle ?" } });
  });

  it("the shipped content declares Hex with exclusive effects, and stays valid", () => {
    expect(CONTENT.hex.choice).toEqual({ effects: "one" });
    expect(validateTable(CONTENT, { facts })).toEqual([]);
  });
});

describe("burst (§16.19): schema", () => {
  it("activity, radius, unit", () => {
    expect(validateEntry({ burst: { activity: "dnd5eactivity100", radius: 5, units: "ft" } }, { facts })).toEqual([]);
    expect(validateEntry({ burst: { activity: "x", radius: -1, units: "", around: 1 } }, { facts })).toEqual([
      "burst.activity: activity id (16 characters) expected", "burst.radius: non-negative number", "burst.units: unit required", "burst.around: unknown key"
    ]);
  });
});

describe("reroll, burst after damage, start of turn (§16.21): schema", () => {
  it("recast, burst.from, atTurnStart", () => {
    expect(validateEntry({ recast: true, atTurnStart: { activity: "0vYjMbBcXaMfGWR2" }, burst: { activity: "dnd5eactivity000", radius: 0, units: "ft", from: ["YPEmwJHX7g68307N"] } }, { facts })).toEqual([]);
    expect(validateEntry({ recast: 1, atTurnStart: { activity: "x" }, burst: { activity: "dnd5eactivity000", radius: 0, units: "ft", from: [] } }, { facts })).toEqual([
      "burst.from: list of activity ids", "recast: true or absent", "atTurnStart.activity: activity id (16 characters) expected"
    ]);
  });
});

describe("mist and healing to the maximum (§16.24): schema", () => {
  it("obscures, healMax", () => {
    expect(validateEntry({ obscures: true, healMax: true }, { facts })).toEqual([]);
    expect(validateEntry({ obscures: 1, healMax: "oui" }, { facts })).toEqual(["obscures: true or { fromPulse }", "healMax: true or absent"]);
  });
});

describe("PC abilities (§16.25): schema", () => {
  it("duplicates, saveAdvantage, onFell", () => {
    expect(validateEntry({ duplicates: true, saveAdvantage: ["charmed"], onFell: { activity: "p3YSnjGDlLIbiLpC", radius: 10, units: "ft" } }, { facts })).toEqual([]);
    expect(validateEntry({ duplicates: 3, saveAdvantage: [], onFell: { radius: -1, units: "", extra: 1 } }, { facts })).toEqual(["duplicates: true or absent",
      "saveAdvantage: list of condition identifiers", "onFell.radius: non-negative number", "onFell.units: unit required",
      "onFell.extra: unknown key"]);
  });
});

describe("Size (§16.26): schema", () => {
  it("bonusAttack", () => {
    expect(validateEntry({ bonusAttack: { after: ["critical", "felled"], melee: true } }, { facts })).toEqual([]);
    expect(validateEntry({ bonusAttack: { after: ["hit"] } }, { facts })).toEqual(["bonusAttack.after: list among critical, felled"]);
    expect(validateEntry({ bonusAttack: { after: ["critical"], melee: 1, extra: 2 } }, { facts })).toEqual(["bonusAttack.melee: boolean", "bonusAttack.extra: unknown key"]);
    expect(CONTENT["great-weapon-master"].bonusAttack).toEqual({ after: ["critical", "felled"], melee: true });
  });
});

describe("projectiles (§16.27): schema", () => {
  it("projectiles", () => {
    expect(validateEntry({ projectiles: { count: "2 + @item.level", attack: false } }, { facts })).toEqual([]);
    expect(validateEntry({ projectiles: { count: "" } }, { facts })).toEqual(["projectiles.count: formula expected"]);
    expect(validateEntry({ projectiles: { count: "3", attack: "oui", extra: 1 } }, { facts })).toEqual(["projectiles.attack: boolean", "projectiles.extra: unknown key"]);
    expect(CONTENT["scorching-ray"].projectiles).toEqual({ count: "@item.level + 1", attack: true });
  });
});

describe("bounce (§16.27): schema", () => {
  it("leap", () => {
    expect(validateEntry({ leap: { radius: 30, units: "ft", max: "@item.level" } }, { facts })).toEqual([]);
    expect(validateEntry({ leap: { radius: 30, units: "ft" } }, { facts })).toEqual(["leap: { radius, units, max }"]);
    expect(CONTENT["chromatic-orb"].leap).toEqual({ radius: 30, units: "ft", max: "@item.level" });
  });
});

describe("merging of the layers", () => {
  it("keeps every schema key that the shipped content carries", () => {
    for ( const [id, entry] of Object.entries(CONTENT) ) {
      const merged = mergeEntries([entry]);
      for ( const key of Object.keys(entry) ) expect(merged, `${id}.${key}`).toHaveProperty(key);
    }
  });
});

describe("§19.5: covens", () => {
  it("sharedHp (true) and secondPhase ({ activity })", () => {
    expect(validateEntry({ sharedHp: true, secondPhase: { activity: "phase2Transform0" } }, { facts })).toEqual([]);
    expect(validateEntry({ sharedHp: 1, secondPhase: { activity: "x", form: "y" } }, { facts }))
      .toEqual(["secondPhase.activity: activity id (16 characters) expected", "sharedHp: true or absent"]);
    expect(validateEntry({ secondPhase: { activity: "phase2Transform0", form: "y" } }, { facts })).toEqual(["secondPhase.form: unknown key"]);
  });
});

describe("§19.9: Dhampir and Grave Domain", () => {
  it("empower ({ damageType, effect, excludeTypes? })", () => {
    expect(validateEntry({ empower: { damageType: "piercing", effect: "j3fPDd7Xi1nx6Xk4", excludeTypes: ["construct", "undead"] } }, { facts })).toEqual([]);
    expect(validateEntry({ empower: { damageType: "", effect: "x", excludeTypes: ["robot"], mode: "heal" } }, { facts })).toEqual([
      "empower.damageType: damage type required",
      "empower.effect: effect id (16 characters)",
      expect.stringMatching(/^empower\.excludeTypes: creature types/),
      "empower.mode: unknown key"
    ]);
  });

  it("discharge ({ effect, formula, damageTypes, sees? }) and healsDownedMax", () => {
    const ok = { effect: "mQRlujPiGJbczcyZ", formula: "@classes.cleric.levels", damageTypes: ["necrotic", "radiant"], sees: true };
    expect(validateEntry({ discharge: ok, healsDownedMax: true }, { facts })).toEqual([]);
    expect(validateEntry({ discharge: { ...ok, damageTypes: [], sees: 1 }, healsDownedMax: "oui" }, { facts })).toEqual([
      "discharge.damageTypes: list of damage types", "discharge.sees: true or absent", "healsDownedMax: true or absent"
    ]);
  });

  it("oncePerTurn: only on preDamageRoll; uncrit: with a reaction at isHit or allyIsHit", () => {
    const part = [{ type: "damage", formula: "1d4", damageType: "necrotic" }];
    expect(validateEntry({ triggers: [{ on: "preDamageRoll", oncePerTurn: true, do: part }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "hit", oncePerTurn: true, do: [{ type: "status", status: "prone" }] }] }, { facts }))
      .toEqual(["triggers[0].oncePerTurn: true or \"target\", with preDamageRoll as the only moment"]);
    expect(validateEntry({ triggers: [{ on: "allyIsHit", if: { "target.bloodied": true }, do: [{ type: "use" }, { type: "halve" }, { type: "uncrit" }] }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "isDamaged", do: [{ type: "use" }, { type: "uncrit" }] }] }, { facts }))
      .toEqual(["triggers[0].do: \"uncrit\" requires the isHit or allyIsHit moment and a \"use\" reaction"]);
  });

  it("§223 ask: bonus damage of choice, only on preDamageRoll, with the activity of which one use is spent", () => {
    const part = [{ type: "damage", formula: "2d6", damageType: "psychic" }];
    expect(validateEntry({ triggers: [{ on: "preDamageRoll", ask: true, do: part }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "preDamageRoll", oncePerTurn: true, ask: { uses: "DMVf7FTyTC2HCAf9" }, do: part }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "preDamageRoll", ask: { uses: "court" }, do: part }] }, { facts }))
      .toEqual(["triggers[0].ask: true or { uses?: activity id (16 characters) or a list of them }"]);
    // §438: a list (one activity per level tier, Player's Handbook 3.0.0); empty, refused.
    expect(validateEntry({ triggers: [{ on: "preDamageRoll", ask: { uses: ["DMVf7FTyTC2HCAf9", "NGiX54LWGJGvMMwL"] }, do: part }] }, { facts })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "preDamageRoll", ask: { uses: [] }, do: part }] }, { facts })).toHaveLength(1);
    expect(validateEntry({ triggers: [{ on: "hit", ask: true, do: [{ type: "status", status: "prone" }] }] }, { facts }))
      .toEqual(["triggers[0].ask: preDamageRoll as the only moment"]);
    expect(CONTENT["dread-ambusher"].triggers[0].ask).toEqual({ uses: ["DMVf7FTyTC2HCAf9", "NGiX54LWGJGvMMwL"] });
    expect(CONTENT["dreadful-strikes"].triggers[0].ask).toBeUndefined();
  });

  it("the shipped content carries the four abilities", () => {
    expect(CONTENT["vampiric-bite"].empower.effect).toBe("j3fPDd7Xi1nx6Xk4");
    expect(CONTENT["circle-of-mortality"].triggers).toHaveLength(2);
    expect(CONTENT["circle-of-mortality"].healsDownedMax).toBe(true);
    expect(CONTENT["path-to-the-grave"].discharge.damageTypes).toEqual(["necrotic", "radiant"]);
    expect(CONTENT["sentinel-at-deaths-door"].triggers.map(t => t.on)).toEqual(["isHit", "allyIsHit"]);
  });
});

describe("§67: a reaction that first joins its source (use … approach)", () => {
  it("approach: true, with target source", () => {
    expect(validateEntry({ triggers: [{ on: "isDamaged", do: [{ type: "use", target: "source", approach: true }] }] })).toEqual([]);
  });
  it("without target source, or another value: refused", () => {
    expect(validateEntry({ triggers: [{ on: "isDamaged", do: [{ type: "use", approach: true }] }] }).length).toBeGreaterThan(0);
    expect(validateEntry({ triggers: [{ on: "isDamaged", do: [{ type: "use", target: "source", approach: "oui" }] }] }).length).toBeGreaterThan(0);
  });
});

describe("§67 quater: an activity on arrival of a teleport (teleport.then)", () => {
  it("then: an activity id", () => {
    expect(validateEntry({ teleport: { distance: 15, units: "ft", activity: "abcdefghijklmnop", then: "ponmlkjihgfedcba" } })).toEqual([]);
    expect(validateEntry({ teleport: { distance: 15, units: "ft", then: "court" } })).toEqual([expect.stringContaining("then")]);
  });
});

describe("§69: Difficult Terrain of an area (difficultTerrain)", () => {
  it("an object, optional types", () => {
    expect(validateEntry({ difficultTerrain: { types: ["plants"] } })).toEqual([]);
    expect(validateEntry({ difficultTerrain: {} })).toEqual([]);
    expect(validateEntry({ difficultTerrain: true })).toEqual([expect.stringContaining("difficultTerrain")]);
    expect(validateEntry({ difficultTerrain: { types: "plants" } })).toEqual([expect.stringContaining("types")]);
  });
});

describe("§69: the merge keeps difficultTerrain", () => {
  it("mergeEntries", () => {
    expect(mergeEntries([null, { difficultTerrain: { types: ["plants"] } }]).difficultTerrain).toEqual({ types: ["plants"] });
  });
});

describe("§70: storm", () => {
  it("an item, dice bonus", () => {
    expect(validateEntry({ storm: { bonus: "1d10" } })).toEqual([]);
    expect(validateEntry({ storm: {} })).toEqual([]);
    expect(validateEntry({ storm: { bonus: "beaucoup" } })).toEqual([expect.stringContaining("bonus")]);
    expect(mergeEntries([null, { storm: { bonus: "1d10" } }]).storm).toEqual({ bonus: "1d10" });
  });
});

describe("§71: stable at 0 HP, conditional effects", () => {
  it("stableAtZero: true; effectsIf: a condition", () => {
    expect(validateEntry({ stableAtZero: true, effectsIf: { "target.atZero": true } }, { facts: { "target.atZero": () => true } })).toEqual([]);
    expect(validateEntry({ stableAtZero: "oui" })).toEqual([expect.stringContaining("stableAtZero")]);
    expect(validateEntry({ effectsIf: "target.atZero" })).toEqual([expect.stringContaining("effectsIf")]);
    const merged = mergeEntries([null, { stableAtZero: true, effectsIf: { "target.atZero": true } }]);
    expect(merged.stableAtZero).toBe(true);
    expect(merged.effectsIf).toEqual({ "target.atZero": true });
  });
});

describe("§72: sneakAttack as an object", () => {
  it("dice, any weapon, types", () => {
    expect(validateEntry({ sneakAttack: true })).toEqual([]);
    expect(validateEntry({ sneakAttack: { dice: "5d6", anyWeapon: true, alwaysVs: ["undead"] } })).toEqual([]);
    expect(validateEntry({ sneakAttack: { dice: "beaucoup" } })).toEqual([expect.stringContaining("dice")]);
    expect(validateEntry({ sneakAttack: "oui" })).toEqual([expect.stringContaining("sneakAttack")]);
  });
});

describe("§72: contest", () => {
  it("skill, opposed skills, effect", () => {
    expect(validateEntry({ contest: { activity: "zqYhGCNNd41uNShS", skill: "ins", against: ["dec"], effect: "abcdefghijklmnop", exclusive: true } })).toEqual([]);
    expect(validateEntry({ contest: { skill: "insight", against: [], effect: "x" } }).length).toBe(3);
    expect(mergeEntries([null, { contest: { skill: "ins", against: ["dec"], effect: "abcdefghijklmnop" } }]).contest.skill).toBe("ins");
  });
});

describe("§72: use on oneself", () => {
  it("target: self", () => {
    expect(validateEntry({ triggers: [{ on: "isAttacked", do: [{ type: "use", target: "self", activity: "abcdefghijklmnop" }] }] })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "isAttacked", do: [{ type: "use", target: "ally" }] }] })).toEqual([expect.stringContaining("self")]);
  });
});

describe("§73: wardsAtZero", () => {
  it("true or absent, merged", () => {
    expect(validateEntry({ wardsAtZero: true })).toEqual([]);
    expect(validateEntry({ wardsAtZero: 1 })).toEqual([expect.stringContaining("wardsAtZero")]);
    expect(mergeEntries([null, { wardsAtZero: true }]).wardsAtZero).toBe(true);
  });
});

describe("§74: damage that spends an effect", () => {
  it("spends: an effect id", () => {
    expect(validateEntry({ triggers: [{ on: "preDamageRoll", do: [{ type: "damage", formula: "1d8", damageType: "force", spends: "abcdefghijklmnop" }] }] })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "preDamageRoll", do: [{ type: "damage", formula: "1d8", damageType: "force", spends: "x" }] }] })).toEqual([expect.stringContaining("spends")]);
  });
});

describe("§75: zoneCharges", () => {
  it("positive integer, merged", () => {
    expect(validateEntry({ zoneCharges: 4 })).toEqual([]);
    expect(validateEntry({ zoneCharges: 0 })).toEqual([expect.stringContaining("zoneCharges")]);
    expect(mergeEntries([null, { zoneCharges: 4 }]).zoneCharges).toBe(4);
  });
});

describe("§76: changesForm", () => {
  it("activity id, known keys, merged", () => {
    expect(validateEntry({ changesForm: { activity: "aaaaaaaaaaaaaaaa" } })).toEqual([]);
    expect(validateEntry({ changesForm: { activity: "court" } })).toEqual([expect.stringContaining("changesForm.activity")]);
    expect(validateEntry({ changesForm: { activity: "aaaaaaaaaaaaaaaa", quand: 1 } })).toEqual([expect.stringContaining("unknown key")]);
    expect(mergeEntries([null, { changesForm: { activity: "aaaaaaaaaaaaaaaa" } }]).changesForm.activity).toBe("aaaaaaaaaaaaaaaa");
  });
});

describe("§498 (B18): changesForm.revertAfter, shareSpellSlots", () => {
  const A = "aaaaaaaaaaaaaaaa";
  it("duration in rounds or seconds, automatic return or not, sharing of slots", () => {
    expect(validateEntry({ changesForm: { activity: A, keepHp: true, revertAfter: { rounds: 10 }, shareSpellSlots: true } })).toEqual([]);
    expect(validateEntry({ changesForm: { activity: A, revertAfter: { seconds: 60, auto: false } } })).toEqual([]);
    expect(validateEntry({ changesForm: { activity: A, revertAfter: { rounds: 10, seconds: 60 } } })).toEqual([expect.stringContaining("exactly one")]);
    expect(validateEntry({ changesForm: { activity: A, revertAfter: { rounds: 0 } } })).toEqual([expect.stringContaining("revertAfter.rounds")]);
    expect(validateEntry({ changesForm: { activity: A, revertAfter: { minutes: 1 } } })).toEqual(expect.arrayContaining([expect.stringContaining("revertAfter.minutes")]));
    expect(validateEntry({ changesForm: { activity: A, revertAfter: 10 } })).toEqual([expect.stringContaining("revertAfter")]);
    expect(validateEntry({ changesForm: { activity: A, revertAfter: { rounds: 2, auto: "non" } } })).toEqual([expect.stringContaining("auto")]);
    expect(validateEntry({ changesForm: { activity: A, shareSpellSlots: 1 } })).toEqual([expect.stringContaining("shareSpellSlots")]);
  });
  it("duration in world-time seconds", () => {
    expect(revertSeconds({ rounds: 10 })).toBe(60);
    expect(revertSeconds({ rounds: 2 }, 10)).toBe(20);
    expect(revertSeconds({ seconds: 45 })).toBe(45);
    expect(revertSeconds(null)).toBe(null);
    expect(formExpired(100, 99)).toBe(false);
    expect(formExpired(100, 100)).toBe(true);
    expect(formExpired(null, 1e9)).toBe(false);
  });
  it("spent slots pass from one form to the other, within the limit of its maximums", () => {
    const from = { spell1: { value: 1, max: 3 }, spell2: { value: 2, max: 2 }, spell3: { value: 0, max: 1 }, pact: { value: 0, max: 0 } };
    const to = { spell1: { value: 4, max: 4 }, spell2: { value: 0, max: 1 }, spell3: { value: 0, max: 0 }, spell4: { value: 1, max: 1 }, pact: { value: 2, max: 2 } };
    expect(sharedSlotUpdates(from, to)).toEqual({ "system.spells.spell1.value": 2, "system.spells.spell2.value": 1 });
    expect(sharedSlotUpdates({ spell1: { value: 0, max: 5 } }, { spell1: { value: 3, max: 3 } })).toEqual({ "system.spells.spell1.value": 0 });
    expect(sharedSlotUpdates({}, { spell1: { value: 0, max: 2 }, spellcasting: { value: 1 } })).toEqual({ "system.spells.spell1.value": 2 });
  });
});

describe("§78: form that keeps its HP, boon with a save, interposition", () => {
  const A = "aaaaaaaaaaaaaaaa";
  it("keepHp in changesForm and secondPhase", () => {
    expect(validateEntry({ changesForm: { activity: A, keepHp: true } })).toEqual([]);
    expect(validateEntry({ secondPhase: { activity: A, keepHp: true } })).toEqual([]);
    expect(validateEntry({ changesForm: { activity: A, keepHp: 1 } })).toEqual([expect.stringContaining("keepHp")]);
  });
  it("hitRider: save (activity id) and item (identifier)", () => {
    expect(validateEntry({ hitRider: { damage: A, save: A, item: "shortsword", oncePerTurn: true } })).toEqual([]);
    expect(validateEntry({ hitRider: { damage: A, save: "court" } })).toEqual([expect.stringContaining("hitRider")]);
  });
  it("interpose: at the allyIsDamaged moment, with a use reaction", () => {
    expect(validateEntry({ triggers: [{ on: "allyIsDamaged", do: [{ type: "use" }, { type: "interpose" }] }] })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "isHit", do: [{ type: "use" }, { type: "interpose" }] }] })).toEqual([expect.stringContaining("interpose")]);
  });
});

describe("Ensnaring Strike (§206)", async () => {
  const { sizeAtLeast } = await import("../module/scripts/core/content/enums.mjs");
  it("Large size or bigger", () => {
    expect(["lg", "huge", "grg"].every(s => sizeAtLeast(s, "lg"))).toBe(true);
    expect(["tiny", "sm", "med", undefined, "xx"].some(s => sizeAtLeast(s, "lg"))).toBe(false);
  });
  it("declared as a smite on any weapon attack, with Advantage from size", async () => {
    const { SPELL_RULES } = await import("../module/scripts/content/spell-rules.mjs").catch(() => ({}));
    const entry = SPELL_RULES?.["ensnaring-strike"];
    if ( !entry ) return;
    expect(entry.smite).toEqual({ save: "dnd5eactivity000", any: true });
    expect(entry.saveAdvantageSize).toBe("lg");
  });
});

describe("§277: sources registered with a table", () => {
  it("validateSources: document id of 16 characters → identifier in kebab-case", () => {
    expect(validateSources({ tiersDocument001: "exemple-poing" })).toEqual([]);
    expect(validateSources({ court: "exemple", tiersDocument001: "Pas Bon" })).toEqual([
      "sources.court: document id (16 characters), or actor id.item id, expected",
      "sources.tiersDocument001: kebab-case identifier expected"
    ]);
    expect(validateSources([])).toEqual(["sources: an object { document id: identifier } expected"]);
  });

  // §334: an item id shared between creatures does not designate an ability; the key "actor.item" targets it alone, as in
  // content/sources.mjs. A third-party module must be able to register it too.
  it("validateSources: an \"actor.item\" key (two ids of 16 characters) is accepted", () => {
    expect(validateSources({ "tiersActeur00001.tiersItem0000001": "exemple-morsure" })).toEqual([]);
    expect(validateSources({ "tiersActeur00001.court": "exemple", "a.b.c": "exemple", "tiersActeur00001.": "exemple" })).toEqual([
      "sources.tiersActeur00001.court: document id (16 characters), or actor id.item id, expected",
      "sources.a.b.c: document id (16 characters), or actor id.item id, expected",
      "sources.tiersActeur00001.: document id (16 characters), or actor id.item id, expected"
    ]);
  });

  it("are added to the shipped sources, the last one wins, and are removed with the table", () => {
    const shipped = { ...SOURCES };
    registerSources("premier", { exempleDocument1: "exemple-un", phbmnvParry00000: "autre-parade" });
    registerTable("premier", {});
    expect(SOURCES.exempleDocument1).toBe("exemple-un");
    expect(SOURCES.phbmnvParry00000).toBe("autre-parade");
    registerSources("second", { exempleDocument1: "exemple-deux" });
    expect(SOURCES.exempleDocument1).toBe("exemple-deux");
    expect(registeredSources()).toEqual({ premier: { exempleDocument1: "exemple-un", phbmnvParry00000: "autre-parade" }, second: { exempleDocument1: "exemple-deux" } });
    registerSources("second", {});
    expect(SOURCES.exempleDocument1).toBe("exemple-un");
    unregisterTable("premier");
    expect(registeredSources()).toEqual({});
    expect(SOURCES).toEqual(shipped);
  });
});

describe("§334: a third-party module registers an \"actor.item\" key", () => {
  it("it joins the sources under that key, the one identifierOf reads first, and is removed with the table", () => {
    const shipped = { ...SOURCES };
    const key = "tiersActeur00001.tiersItem0000001";
    expect(validateSources({ [key]: "exemple-morsure" })).toEqual([]);
    registerSources("tiers", { [key]: "exemple-morsure" });
    registerTable("tiers", {});
    expect(SOURCES[key]).toBe("exemple-morsure");
    // The item id alone, shared between creatures, still designates nothing.
    expect(SOURCES.tiersItem0000001).toBeUndefined();
    unregisterTable("tiers");
    expect(SOURCES).toEqual(shipped);
  });
});

describe("§293: creatures of your choice within a radius (pickTargets)", () => {
  it("Turn Undead declares its list and Sear Undead instead", () => {
    // §431: and "Sear Undead" of Channel Divinity (dnd5e 6.1 SRD), offered if the cleric has the Sear Undead item.
    expect(CONTENT["channel-divinity"].pickTargets).toMatchObject({ activities: ["aOptL5pMaj3WtR8S", "rprxorXdFoHbRERZ"], radius: 30, units: "ft",
      upgrade: [{ item: "sear-undead", activity: "fW3U8L8Ca9a6O9Wx" },
        { item: "channel-divinity-cleric", activity: "rprxorXdFoHbRERZ", requires: "sear-undead" }] });
    expect(CONTENT["sear-undead"].pickTargets.activities).toEqual(["fW3U8L8Ca9a6O9Wx"]);
  });
  it("the declaration is checked", () => {
    expect(validateEntry({ pickTargets: { activities: ["aOptL5pMaj3WtR8S"], radius: 30, units: "ft" } })).toEqual([]);
    expect(validateEntry({ pickTargets: { activities: [], radius: 0, units: "km", upgrade: { item: "" }, extra: 1 } })).toHaveLength(5);
  });
});

describe("§294: Sear Undead — its own damage does not end the turning", async () => {
  const { sameActivity, DAMAGED_BY } = await import("../module/scripts/core/engine/triggers.mjs");
  it("the declaration reacts only to the damage of another activity", () => {
    expect(CONTENT["sear-undead"].triggers).toEqual([{ on: "isDamaged", via: "effect", fromEffect: "OftTd0Eiwnls76cX", by: "otherActivity", do: [{ type: "remove" }] }]);
    expect(DAMAGED_BY).toContain("otherActivity");
    expect(validateEntry({ triggers: [{ on: "isDamaged", via: "effect", by: "otherActivity", do: [{ type: "remove" }] }] })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "endOfTurn", via: "effect", by: "otherActivity", do: [{ type: "remove" }] }] }).length).toBeGreaterThan(0);
  });
  it("compares an activity UUID and a bare id", () => {
    const uuid = "Actor.y5Aji4lrsSLuq0TB.Item.GL3bjGsn60rEKt4U.Activity.fW3U8L8Ca9a6O9Wx";
    expect(sameActivity(uuid, uuid)).toBe(true);
    expect(sameActivity(uuid, "fW3U8L8Ca9a6O9Wx")).toBe(true);
    expect(sameActivity(uuid, "aOptL5pMaj3WtR8S")).toBe(false);
    expect(sameActivity(null, uuid)).toBe(false);
  });
});

describe("§295: term-by-term review, batch C1 (declarative fixes)", async () => {
  const { versatileGrip } = await import("../module/scripts/core/attack/attack.mjs");
  it("the effect endings follow the text", () => {
    expect(CONTENT["vicious-mockery"].effectEnds).toEqual({ suEeAQQXl0X2JqzF: "bearerTurnEnd" });
    expect(CONTENT["starry-wisp"].effectEnds).toEqual({ T9kBIL7LS3j0Upwz: "casterTurnEnd" });
    expect(CONTENT["shield"].effectEnds).toEqual({ Bv3EoHGfYCprLdG1: "casterTurnStart" });
    expect(CONTENT["holy-aura"].effectEnds).toEqual({ wqBjgsd2xRnmSm8Z: "bearerTurnEnd" });
    expect(CONTENT["celestial-revelation"].effectEnds).toEqual({ "33dHubd4zYAkSAbE": "casterTurnEnd" });
    expect(CONTENT["gaseous-form"].endsWhen).toEqual({ zeroHp: true });
  });
  it("repeated saves forgotten", () => {
    for ( const id of ["natures-wrath", "rend-mind", "synaptic-static", "intimidating-presence", "beguiling-magic"] ) {
      expect(CONTENT[id].triggers).toEqual([{ on: "endOfTurn", via: "effect", do: [{ type: "resave" }] }]);
    }
    expect(CONTENT["intimidating-presence"].effectDurations).toEqual({ "3LofAPFLZJMQJirN": { seconds: 60 } });
    expect(CONTENT["mass-suggestion"].triggers).toEqual(CONTENT["suggestion"].triggers);
  });
  it("willing targets, effect of choice, damage removed", () => {
    expect(CONTENT["enlarge-reduce"].willingFails).toBe(true);
    expect(CONTENT["polymorph"].willingFails).toBe(true);
    expect(CONTENT["polymorph"].endsWhen).toEqual({ unaffected: "failedSave" });   // the ending rule is still there
    expect(CONTENT["levitate"].willingFails).toBe(true);
    expect(CONTENT["levitate"].levitate).toBeTruthy();   // the original entry is not overwritten
    expect(CONTENT["gaseous-form"].actionEnds).toBeTruthy();
    expect(CONTENT["beguiling-magic"].choice).toEqual({ effects: "one" });
    expect(CONTENT["imprisonment"].choice).toEqual({ effects: "one" });
    expect(CONTENT["bestow-curse"].noDamage).toEqual(["fkQUKM8bxHgAUcg5"]);
    expect(CONTENT["geas"].noDamage).toEqual(["dnd5eactivity000"]);
    expect(CONTENT["contact-other-plane"].saveDamage).toEqual({ dnd5eactivity000: "none" });
    expect(CONTENT["stones-endurance"].triggers[0].do).toEqual([{ type: "use", activity: "vrWhAQ6Bj4gznxHq" }, { type: "reduce" }]);
  });
  it("sources recognized under the rule's identifier", () => {
    expect(SOURCES.n2qsI3p9HBVQIjeK).toBe("hex");
    expect(SOURCES.phbrgeAssasinate).toBe("assassinate");
  });
  it("the new keys are checked", () => {
    expect(validateEntry({ flurryStrikes: 3, effectDurations: { "3LofAPFLZJMQJirN": { seconds: 60 } }, grantsConditionImmunities: ["poisoned"] })).toEqual([]);
    expect(validateEntry({ flurryStrikes: 0 })).toHaveLength(1);
    expect(validateEntry({ effectDurations: { "3LofAPFLZJMQJirN": { rounds: 1 } } })).toHaveLength(1);
    expect(validateEntry({ grantsConditionImmunities: ["Poisoned"] })).toHaveLength(1);
    expect(validateEntry({ effectWhile: { CKLB1VHUlPsgOJxp: { changes: [{ key: "system.attributes.senses.ranges.darkvision", type: "add", value: "60" }] } } })).toEqual([]);
    expect(validateEntry({ effectWhile: { CKLB1VHUlPsgOJxp: {} } })).toHaveLength(1);
    for ( const id of ["heightened-focus", "natures-ward", "blessing-of-the-trickster", "aspect-of-the-wilds", "soldier-feature", "lay-on-hands"] ) {
      expect(validateEntry(CONTENT[id])).toEqual([]);
    }
  });
  it("Dueling: a Versatile weapon is held in one hand", () => {
    const modes = ["oneHanded", "twoHanded"];
    expect(versatileGrip({ mode: null, modes, explicit: false, otherHandBusy: false })).toBe("twoHanded");
    expect(versatileGrip({ mode: null, modes, explicit: false, otherHandBusy: false, prefersOneHand: true })).toBe("oneHanded");
    expect(versatileGrip({ mode: "twoHanded", modes, explicit: true, otherHandBusy: false, prefersOneHand: true })).toBe(null);
  });
});

describe("§296: review, batch C2 (\"of your choice\", cap, reserve)", async () => {
  const { splitPool } = await import("../module/scripts/core/health/pools.mjs");
  const { selectAreaTargets } = await import("../module/scripts/core/areas/area.mjs");
  it("a reserve is shared in equal parts, each part capped, the rest to the others", () => {
    expect(splitPool(100, [Infinity, Infinity, Infinity, Infinity])).toEqual([25, 25, 25, 25]);
    expect(splitPool(50, [5, 100, 100])).toEqual([5, 23, 22]);
    expect(splitPool(10, [0, 3, 3])).toEqual([0, 3, 3]);
    expect(splitPool(7, [10, 10])).toEqual([4, 3]);
    expect(splitPool(0, [5])).toEqual([0]);
  });
  it("a capped area keeps those closest to its center", () => {
    const c = (token, distance) => ({ token, distance, disposition: -1 });
    const chosen = selectAreaTargets([c("a", 50), c("b", 10), c("c", 30)], { origin: "x", originDisposition: 1, excludeOrigin: true, affects: "enemy", max: 2 });
    expect(chosen.map(t => t.token)).toEqual(["b", "c"]);
    expect(selectAreaTargets([c("a", 50), c("b", 10)], { origin: "x", originDisposition: 1, excludeOrigin: true, affects: "enemy" })).toHaveLength(2);
  });
  it("the batch's declarations", () => {
    expect(CONTENT["sleep"].zoneAffects).toBe("enemy");
    expect(CONTENT["slow"]).toMatchObject({ zoneAffects: "enemy", zoneMax: 6 });
    expect(CONTENT["preserve-life"].pickTargets).toMatchObject({ self: true, check: "allies", filter: "bloodied", radius: 30 });
    expect(CONTENT["preserve-life"].healPool).toEqual({ activities: ["dnd5eactivity000"], cap: "halfMax", choose: true });
    expect(CONTENT["inspiring-smite"].healPool).toEqual({ activities: ["oBkPCmC2KsH2WUJp"], temp: true, choose: true });   // #488
    expect(CONTENT["twinned-spell"].metamagic).toEqual({ activity: "WsG9JmGU7gRGiTRq", kind: "twinned" });
    for ( const id of ["beacon-of-hope", "mass-heal", "preserve-life", "inspiring-smite", "clockwork-cavalcade", "twinned-spell", "slow"] ) {
      expect(validateEntry(CONTENT[id], { facts })).toEqual([]);
    }
  });
  it("the new keys are checked", () => {
    expect(validateEntry({ zoneMax: 0 })).toHaveLength(1);
    expect(validateEntry({ healPool: { activities: [], cap: "full" } })).toHaveLength(1);
    expect(validateEntry({ pickTargets: { activities: ["aOptL5pMaj3WtR8S"], radius: 30, units: "ft", max: 0, self: 1, check: "all", filter: "x" } })).toHaveLength(4);
  });
});

describe("§298: review, batch C3 (action cost and turn budget)", async () => {
  const { spendUse, checkUse, freshBudget, refundUse } = await import("../module/scripts/core/turn/turn.mjs");
  const own = { isOwnTurn: true, attacksPerAction: 3, turnKey: "1-0" };
  it("a spell in place of two attacks (Improved War Magic) takes two", () => {
    let b = freshBudget({ reactions: 1 });
    b = spendUse(b, { cost: "action", weaponAttack: true }, own);
    expect(b.attacks).toEqual({ granted: 3, used: 1 });
    const spell = { cost: "action", weaponAttack: true, attackCost: 2 };
    expect(checkUse(b, spell, { isOwnTurn: true })).toEqual([]);
    b = spendUse(b, spell, own);
    expect(b.attacks.used).toBe(3);
    expect(checkUse(b, { cost: "action", weaponAttack: true }, { isOwnTurn: true })).toContain("noAction");
  });
  it("§652 cap: one casting per feature in an Attack action — a second one is a forceable refusal", () => {
    const cantrip = feature => ({ cost: "action", weaponAttack: true, attackCost: 1, spellInAttack: feature });
    // The cantrip opens the Attack action (three attacks), the feature is recorded.
    let b = spendUse(freshBudget({ reactions: 1 }), cantrip("bladesinger-extra-attack"), own);
    expect(b.attacks).toEqual({ granted: 3, used: 1 });
    expect(b.spellsInAttack).toEqual(["bladesinger-extra-attack"]);
    // A second cantrip through the same feature: refused with its own reason, attacks left or not.
    expect(checkUse(b, cantrip("bladesinger-extra-attack"), { isOwnTurn: true })).toEqual(["spellInAttackUsed"]);
    // A weapon attack is fine (one cantrip and one attack).
    expect(checkUse(b, { cost: "action", weaponAttack: true }, { isOwnTurn: true })).toEqual([]);
    // Another feature's casting (Eldritch Knight 18: War Magic, then Improved War Magic) is its own replacement.
    expect(checkUse(b, { ...cantrip("improved-war-magic"), attackCost: 2 }, { isOwnTurn: true })).toEqual([]);
    // Forced: counted as an attack all the same.
    b = spendUse(b, cantrip("bladesinger-extra-attack"), own);
    expect(b.attacks.used).toBe(2);
    // A new Attack action (Action Surge) starts with no casting.
    const surged = spendUse({ ...freshBudget({ reactions: 1 }), action: 1, spellsInAttack: ["bladesinger-extra-attack"] },
      { cost: "action", weaponAttack: true }, own);
    expect(surged.spellsInAttack).toEqual([]);
    // Cancelled before any roll: the casting is given back.
    const before = spendUse(freshBudget({ reactions: 1 }), { cost: "action", weaponAttack: true }, own);
    const after = spendUse(before, cantrip("war-magic"), own);
    expect(refundUse(after, before, after).spellsInAttack).toEqual([]);
  });
  it("§652: a spell below the feature's level (a cantrip through Improved War Magic) is a forceable refusal", () => {
    const b = spendUse(freshBudget({ reactions: 1 }), { cost: "action", weaponAttack: true }, own);
    const cantrip = { cost: "action", weaponAttack: true, attackCost: 2, spellInAttack: "improved-war-magic", spellInAttackLevel: true };
    expect(checkUse(b, cantrip, { isOwnTurn: true })).toEqual(["spellInAttackLevel"]);
    expect(checkUse(b, { ...cantrip, spellInAttackLevel: false }, { isOwnTurn: true })).toEqual([]);
    // Forced: the two attacks are taken all the same.
    expect(spendUse(b, cantrip, own).attacks.used).toBe(3);
    expect(validateEntry({ spellsInAttack: { minLevel: 3, maxLevel: 2 } })).toHaveLength(1);
    expect(validateEntry({ spellsInAttack: { minLevel: 1, maxLevel: 2 } })).toEqual([]);
  });
  it("opened by the spell, the Attack action keeps its other attacks", () => {
    const b = spendUse(freshBudget({ reactions: 1 }), { cost: "action", weaponAttack: true, attackCost: 1 }, { ...own, attacksPerAction: 2 });
    expect(b.action).toBe(0);
    expect(b.attacks).toEqual({ granted: 2, used: 1 });
    expect(checkUse(b, { cost: "action", weaponAttack: true }, { isOwnTurn: true })).toEqual([]);
  });
  it("the batch's declarations", () => {
    expect(CONTENT["war-magic"].spellsInAttack).toEqual({ maxLevel: 0, class: "wizard" });
    expect(CONTENT["improved-war-magic"].spellsInAttack).toEqual({ minLevel: 1, maxLevel: 2, class: "wizard", attacks: 2 });
    expect(CONTENT["valor-extra-attack"].spellsInAttack).toEqual({ maxLevel: 0 });
    expect(SOURCES.phbbrdExtraAttac).toBe("valor-extra-attack");
    expect(CONTENT["sacred-weapon"].usageLimits.Ew70lNTD8dR3vREt.cost).toBe("free");
    expect(CONTENT["indomitable"].rollBonus.reroll.bonus).toBe("@classes.fighter.levels");
    expect(CONTENT["psionic-power"].hitRider).toMatchObject({ pays: "psionic-power", damage: "FxJXB4BPlBnJLF7q", oncePerTurn: true });
    expect(CONTENT["pact-of-the-chain"].usageLimits.uehA2kfgOCKRIqAs.cost).toBe("action");
    expect(CONTENT["pact-of-the-chain"].summon).toBeTruthy();
    for ( const id of ["indomitable", "war-magic", "improved-war-magic", "psionic-power", "sacred-weapon", "valor-extra-attack", "pact-of-the-chain"] ) {
      expect(validateEntry(CONTENT[id], { facts })).toEqual([]);
    }
  });
  it("#346: the Bladesinger's Extra Attack (Heroes of Faerûn) takes a Wizard cantrip in place of an attack", () => {
    expect(SOURCES.hofBldExtraAttac).toBe("bladesinger-extra-attack");
    expect(CONTENT["bladesinger-extra-attack"]?.spellsInAttack).toEqual({ maxLevel: 0, class: "wizard" });
    expect(validateEntry(CONTENT["bladesinger-extra-attack"], { facts })).toEqual([]);
    // The plain Extra Attack shared by every class stays without the cantrip.
    expect(CONTENT["extra-attack"]?.spellsInAttack).toBeUndefined();
  });
  it("the new keys are checked", () => {
    expect(validateEntry({ usageLimits: { Ew70lNTD8dR3vREt: { cost: "gratis" } } })).toHaveLength(1);
    expect(validateEntry({ spellsInAttack: { maxLevel: -1 } })).toHaveLength(1);
    expect(validateEntry({ spellsInAttack: { maxLevel: 0, attacks: 0 } })).toHaveLength(1);
  });
});

describe("§299: review, batch C4 (abilities held by Rage, endings on Incapacitated)", () => {
  it("the batch's declarations", () => {
    expect(CONTENT["mindless-rage"].duringRage).toEqual({ enable: ["Y9LOXK6Q4vot2cxi"], cures: ["charmed", "frightened"] });
    expect(CONTENT["rage-of-the-wilds"].duringRage).toEqual({ copiesEnd: true, oneOption: true });
    expect(CONTENT["primal-knowledge"].duringRage.post).toEqual(["ufbJRsGGW3REMmJm"]);
    expect(CONTENT["vitality-of-the-tree"].duringRage.onStart).toBe("HA6qXLiCmMuEq6r1");
    for ( const id of ["channel-divinity", "channel-divinity-cleric", "sear-undead"] ) expect(CONTENT[id].endsWhen.incapacitated).toBe("caster");
    for ( const id of ["draconic-flight", "form-of-dread"] ) expect(CONTENT[id].endsWhen.incapacitated).toBe("bearer");
    expect(CONTENT["psychic-veil"].breaksOn).toEqual(["dealsDamage", "forcesSave"]);   // #487: an attack roll is not an ending
    expect(CONTENT["zealous-presence"].triggers[0]).toMatchObject({ on: "preAttackRoll", via: "effect", do: [{ type: "advantage" }] });
    for ( const id of ["mindless-rage", "rage-of-the-wilds", "primal-knowledge", "vitality-of-the-tree", "draconic-flight", "psychic-veil", "zealous-presence"] ) {
      expect(validateEntry(CONTENT[id], { facts })).toEqual([]);
    }
  });
  it("the new keys are checked", () => {
    expect(validateEntry({ endsWhen: { incapacitated: "both" } })).toHaveLength(1);
    expect(validateEntry({ duringRage: { enable: ["court"], copiesEnd: 1 } })).toHaveLength(1);
    expect(validateEntry({ breaksOn: ["forcesSave"] })).toEqual([]);
    expect(validateEntry({ breaksOn: ["dealsDamage"] })).toEqual([]);
  });
});

describe("§300: review, batch C5 (areas, Emanations, entries)", () => {
  it("the batch's declarations", () => {
    expect(CONTENT["spirit-guardians"].zoneBound).toBe(true);
    for ( const id of ["sleet-storm", "stinking-cloud"] ) expect(CONTENT[id].quietPose).toBe(true);
    // §531 (issue #142): SRD 5.2 — Spirit Guardians does nothing when it appears, only on entering / turn end.
    expect(CONTENT["spirit-guardians"].quietPose).toBe(true);
    expect(CONTENT["spirit-guardians"].enterOnPose).toBeUndefined();
    expect(CONTENT["plant-growth"].difficultTerrain).toEqual({ cost: 4 });
    expect(CONTENT["plant-growth"].usageLimits.dnd5eactivity000.cost).toBe("action");
    for ( const id of ["wrath-of-the-sea"] ) {
      expect(CONTENT[id].pickTargets).toMatchObject({ radius: "5 + 5 * min(1, floor(@classes.druid.levels / 6))", max: 1, check: "enemies" });
      expect(CONTENT[id].triggers[0].on).toBe("failedSave");
    }
    expect(CONTENT["aura-of-vitality"].pickTargets).toMatchObject({ radius: 30, max: 1, self: true });
    expect(CONTENT["aura-of-vitality"].atTurnStart).toEqual({ activity: "0vYjMbBcXaMfGWR2" });
    expect(CONTENT["mass-cure-wounds"].pickTargets).toMatchObject({ radius: 60, max: 6, check: "allies" });
    for ( const id of ["spirit-guardians", "sleet-storm", "stinking-cloud", "plant-growth", "wrath-of-the-sea", "aura-of-vitality", "mass-cure-wounds"] ) {
      expect(validateEntry(CONTENT[id], { facts })).toEqual([]);
    }
  });
  it("the new keys are checked", () => {
    expect(validateEntry({ quietPose: 1 })).toHaveLength(1);
    expect(validateEntry({ zoneBound: "oui" })).toHaveLength(1);
    expect(validateEntry({ pickTargets: { activities: ["dnd5eactivity000"], radius: " ", units: "ft" } })).toHaveLength(1);
    expect(validateEntry({ pickTargets: { activities: ["dnd5eactivity000"], radius: "@scale.x.y", units: "ft" } })).toEqual([]);
  });
});

describe("§301: review, batch C6 (reactions and windows never offered)", () => {
  it("the batch's declarations", () => {
    expect(CONTENT["interception"].triggers[0]).toMatchObject({ on: "allyIsHit", do: [{ type: "use", target: "target" }, { type: "reduce" }] });
    expect(CONTENT["psionic-power"].triggers.map(t => t.on)).toEqual(["isHit", "allyIsHit"]);
    expect(CONTENT["cutting-words"].triggers.map(t => Object.keys(t.if))).toEqual([["target.within", "target.seesSource"], ["source.nearSelf", "self.seesSource"]]);
    expect(CONTENT["retaliation"].triggers[0].do[0]).toEqual({ type: "use", target: "source", weapon: true });
    expect(CONTENT["slow-fall"].triggers[0].on).toBe("falls");
    expect(CONTENT["feather-fall"].triggers[0].on).toEqual(["falls", "allyFalls"]);
    expect(CONTENT["tactical-mind"].rollBonus).toEqual({ activity: "VVEGPoQePVprCF9A", on: ["check"], failRefund: true });
    expect(CONTENT["countercharm"].rollBonus.statuses).toEqual(["charmed", "frightened"]);
    for ( const id of ["interception", "psionic-power", "cutting-words", "retaliation", "slow-fall", "feather-fall", "tactical-mind", "countercharm", "fount-of-moonlight"] ) {
      expect(validateEntry(CONTENT[id], { facts })).toEqual([]);
    }
  });
  it("the new steps are checked", () => {
    expect(validateEntry({ triggers: [{ on: "isHit", do: [{ type: "use" }, { type: "cancel" }] }] })).toHaveLength(1);
    expect(validateEntry({ triggers: [{ on: "falls", do: [{ type: "use" }, { type: "reduce" }] }] })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "falls", do: [{ type: "reduce" }] }] })).toHaveLength(1);
  });
});

describe("§302: review, batch C7 (Advantage and Disadvantage forgotten)", () => {
  it("the batch's declarations", () => {
    expect(Object.keys(CONTENT["contagion"].effectChanges)).toHaveLength(6);
    expect(CONTENT["contagion"].effectChanges.S8jxTZQbT8KKSg5V).toEqual([{ key: "system.abilities.str.save.roll.mode", type: "add", value: "-1" }]);
    expect(CONTENT["beguiling-twist"].saveAdvantage).toEqual(["charmed", "frightened"]);
    expect(CONTENT["hypnotic-pattern"].targets.unaffectedIf).toEqual({ "target.hasStatus": "blinded" });
    expect(CONTENT["sleep"].targets.unaffectedIf.any).toContainEqual({ "target.hasFeature": "trance" });
    expect(CONTENT["clairvoyant-combatant"].triggers.map(t => t.do[0].type)).toEqual(["advantage", "disadvantage"]);
    expect(CONTENT["ray-of-enfeeblement"].triggers.at(-1).if["activity.ability"]).toBe("str");
    for ( const id of ["contagion", "beguiling-twist", "hypnotic-pattern", "sleep", "clairvoyant-combatant", "ray-of-enfeeblement"] ) {
      expect(validateEntry(CONTENT[id], { facts })).toEqual([]);
    }
  });
});

describe("§303: review, batch C8 (spells with their own logic)", () => {
  it("the batch's declarations", () => {
    expect(CONTENT["aid"].effectsFirst).toBe(true);
    expect(CONTENT["cordon-of-arrows"].zoneCharges).toBe("2 * @item.level");
    expect(CONTENT["death-ward"].wardsAtZero).toBe(true);
    for ( const id of ["aid", "cordon-of-arrows", "death-ward"] ) expect(validateEntry(CONTENT[id], { facts })).toEqual([]);
  });
  it("the new keys are checked", () => {
    expect(validateEntry({ effectsFirst: "oui" })).toHaveLength(1);
    expect(validateEntry({ zoneCharges: 0 })).toHaveLength(1);
    expect(validateEntry({ zoneCharges: " " })).toHaveLength(1);
    expect(validateEntry({ zoneCharges: 4 })).toEqual([]);
  });
});

describe("§304: review, batch C9 (feats: secondary clauses)", () => {
  it("the batch's declarations", () => {
    expect(CONTENT["boon-of-fate"].regainOnInitiative).toEqual({ item: "boon-of-fate", upTo: 1 });
    expect(validateEntry(CONTENT["boon-of-fate"], { facts })).toEqual([]);
  });
});

describe("§305: review, batch C10 (summons, companions, familiars)", () => {
  it("the batch's declarations", () => {
    expect(CONTENT["find-steed"].summon.vanishesWithCaster).toBe(true);
    expect(CONTENT["wild-companion"].summon).toMatchObject({ endsOnLongRest: true, familiar: true });
    expect(CONTENT["wild-companion"].summon.lasts).toBeUndefined();
    expect(CONTENT["investment-of-the-chain-master"].summon).toMatchObject({ initiative: "own", familiar: true });
    expect(CONTENT["phantasmal-creatures"].summon).toMatchObject({ initiative: "after", vanishesAtZero: true });
    for ( const id of ["primal-companion", "reanimated-companion"] ) expect(CONTENT[id].summon).toMatchObject({ initiative: "after", replaces: true, vanishesWithCaster: true });
    for ( const id of ["find-steed", "wild-companion", "investment-of-the-chain-master", "phantasmal-creatures", "primal-companion", "reanimated-companion"] ) {
      expect(validateEntry(CONTENT[id], { facts })).toEqual([]);
    }
  });
});

describe("§430: Find Steed, data from before and after SRD 6.1", () => {
  it("the flying mount's gate targets only the old \"Summon Flying Steed\" activity", () => {
    const { minLevels } = CONTENT["find-steed"].summon;
    // dnd5e 6.0.x and the premium PHB: two activities, the flying one (o4YsONnsS8rOOEaS) only from level 4 on.
    expect(minLevels).toEqual({ o4YsONnsS8rOOEaS: 4 });
    // SRD 6.1: a single activity (dnd5eactivity000), the "Flying Steed" effect is filtered by dnd5e (level.min 4) — no gate here.
    expect(minLevels.dnd5eactivity000).toBeUndefined();
    expect(validateEntry(CONTENT["find-steed"], { facts })).toEqual([]);
  });
});

describe("§306: review, batch C11 (Metamagic, subclass magic)", () => {
  it("the batch's declarations", () => {
    expect(CONTENT["improved-illusions"].rangedFeat).toEqual({ kind: "spell", spellRange: { value: 60, units: "ft", school: "ill" } });
    expect(validateEntry(CONTENT["improved-illusions"], { facts })).toEqual([]);
    expect(validateEntry({ rangedFeat: { kind: "spell", spellRange: { value: 60, units: "ft", school: "" } } })).toHaveLength(1);
  });
});

describe("§308: review, batch C12-e (saves, Advantage, added dice)", () => {
  it("the batch's declarations", () => {
    for ( const id of ["brutal-strike", "improved-brutal-strike", "improved-brutal-strike-2", "defensive-tactics", "hex", "power-word-stun"] ) {
      expect(validateEntry(CONTENT[id], { facts }), id).toEqual([]);
    }
    expect(Object.keys(CONTENT["brutal-strike"].brutalStrike.options)).toEqual(["forceful", "hamstring"]);
    expect(CONTENT["improved-brutal-strike-2"].brutalStrike.count).toBe(2);
    expect(CONTENT["defensive-tactics"].hitDefense).toBe(true);
    expect(CONTENT["hex"].effectChanges.k2569xtIeXKRReLU).toEqual([{ key: "system.abilities.wis.save.roll.mode", type: "add", value: "-1", ifCaster: "eldritch-hex" }]);
    expect(CONTENT["power-word-stun"].triggers[0].do).toEqual([{ type: "resave", ability: "con" }]);
    expect(CONTENT["modify-memory"].advantageIfFighting).toBe(true);
    expect(validateEntry(CONTENT["prismatic-spray"], { facts })).toEqual([]);
    expect(validateEntry(CONTENT["elemental-attunement"], { facts })).toEqual([]);
  });
  it("the schemas refuse what is wrong", () => {
    expect(validateEntry({ brutalStrike: { options: { x: {} } } })).toHaveLength(1);
    expect(validateEntry({ brutalStrike: { count: 0 } })).toHaveLength(1);
    expect(validateEntry({ noOpportunityAttacks: ["court"] })).toHaveLength(1);
    expect(validateEntry({ noOpportunityAttacks: ["L9N4evZo1jt46dap"] })).toEqual([]);
    expect(validateEntry({ effectChanges: { L9N4evZo1jt46dap: [{ key: "a", type: "add", value: "1", ifCaster: "" }] } })).toHaveLength(1);
    expect(validateEntry({ triggers: [{ on: "endOfTurn", via: "effect", do: [{ type: "resave", ability: "luck" }] }] })).toHaveLength(1);
  });
});

describe("§309: review, batch C12-b (areas, Emanations, auras)", () => {
  it("the batch's declarations", () => {
    for ( const id of ["conjure-celestial", "heat-metal", "jolt-to-life", "aura-of-warding", "aura-of-alacrity", "prismatic-wall", "dimension-door"] ) {
      expect(validateEntry(CONTENT[id], { facts }), id).toEqual([]);
    }
    expect(CONTENT["conjure-celestial"].enterOnPose).toBe(true);
    expect(CONTENT["heat-metal"].savedEffects).toContain("VVQbCUE5W44bF4QU");
    expect(CONTENT["heat-metal"].triggers.some(d => d.do.some(s => (s.type === "disarm") && (s.elseEffect === "VVQbCUE5W44bF4QU")))).toBe(true);
    expect(CONTENT["jolt-to-life"].burst).toMatchObject({ activity: "hTK04U7m016p6lf6", from: ["xg84KvaBJVjFZQpV"], affects: "enemy" });
    expect(CONTENT["dimension-door"].teleport.unseen).toBe(true);
  });
  it("the schemas refuse what is wrong", () => {
    expect(validateEntry({ enterOnPose: "oui" })).toHaveLength(1);
    expect(validateEntry({ burst: { activity: "hTK04U7m016p6lf6", radius: 10, units: "ft", affects: "ally" } })).toHaveLength(1);
    expect(validateEntry({ triggers: [{ on: "failedSave", do: [{ type: "disarm", elseEffect: "court" }] }] })).toHaveLength(1);
    expect(validateEntry({ teleport: { distance: 30, units: "ft", unseen: "oui" } })).toHaveLength(1);
  });
});

describe("§310: review, batch C12-f (damage, healing, HP)", () => {
  it("the batch's declarations", () => {
    for ( const id of ["beguiling-defenses", "disintegrate", "physicians-touch", "elemental-epitome", "modify-memory"] ) {
      expect(validateEntry(CONTENT[id], { facts }), id).toEqual([]);
    }
    expect(CONTENT["beguiling-defenses"].retort).toEqual({ damageType: "psychic" });
    expect(CONTENT["disintegrate"].killsAtZero).toBe(true);
    expect(CONTENT["elemental-epitome"].choice).toEqual({ effects: "one" });
  });
  it("the schemas refuse what is wrong", () => {
    expect(validateEntry({ retort: { damageType: "rien" } })).toHaveLength(1);
    expect(validateEntry({ killsAtZero: 1 })).toHaveLength(1);
  });
});

describe("§311: review, batch C12-c (summons, companions, forms)", () => {
  it("the batch's declarations", () => {
    for ( const id of ["primal-companion", "improved-circle-forms", "conjure-woodland-beings"] ) {
      expect(validateEntry(CONTENT[id], { facts }), id).toEqual([]);
    }
    expect(CONTENT["primal-companion"].summon.commanded).toEqual({ activity: "Jtr7GXnCHb85xHg8" });
    expect(CONTENT["conjure-woodland-beings"].basicActions).toEqual({ GAQKUmYcWR3SjxiV: "disengage" });
  });
  it("the conditions of effectWhile: Wild Shape, effect of an item", () => {
    expect(effectHolds({ wildShaped: true }, { wildShaped: false })).toBe(false);
    expect(effectHolds({ wildShaped: true }, { wildShaped: true })).toBe(true);
    expect(effectHolds({ hasEffect: "starry-form" }, { effectsFrom: new Set(["rage"]) })).toBe(false);
    expect(effectHolds({ hasEffect: "starry-form" }, { effectsFrom: new Set(["starry-form"]) })).toBe(true);
    expect(validateEntry({ effectWhile: { Z3dPVHxaYqTIvLPg: { if: { wildShaped: "oui" } } } })).toHaveLength(1);
    expect(validateEntry({ summon: { initiative: "after", commanded: { activity: "court" } } })).toHaveLength(1);
  });
});

describe("§312: review, batch C12-d (turn budget, costs)", () => {
  it("the batch's declarations", () => {
    for ( const id of ["dragons-breath", "travel-along-the-tree", "abjure-foes"] ) expect(validateEntry(CONTENT[id], { facts }), id).toEqual([]);
    expect(CONTENT["dragons-breath"].grants).toEqual({ from: "dnd5eactivity000", activity: "61nfYLT1M7MOTibf" });
    expect(CONTENT["abjure-foes"].actionOrBonus).toBe(true);
    expect(validateEntry({ grants: { from: "court", activity: "61nfYLT1M7MOTibf" } })).toHaveLength(1);
  });
});

describe("§313: review, batch C12-g (conditions, durations, effect endings)", () => {
  it("the batch's declarations", () => {
    for ( const id of ["mislead", "hand-of-ultimate-mercy", "perfect-focus", "searing-vengeance", "restoring-touch"] ) expect(validateEntry(CONTENT[id], { facts }), id).toEqual([]);
    expect(CONTENT["mislead"].summonEffectsOnCaster).toBe(true);
    expect(CONTENT["hand-of-ultimate-mercy"].curesAll).toContain("dead");
    expect(CONTENT["perfect-focus"].regainOnInitiative).toEqual({ item: "monks-focus", upTo: 4 });
    expect(validateEntry({ summonEffectsOnCaster: "oui" })).toHaveLength(1);
  });
});

describe("§314: review, batch C12-h (movement)", () => {
  it("the batch's declarations", () => {
    for ( const id of ["repelling-blast", "revelation-in-flesh"] ) expect(validateEntry(CONTENT[id], { facts }), id).toEqual([]);
    expect(CONTENT["eldritch-blast"]?.triggers ?? []).toEqual([]);
    expect(CONTENT["repelling-blast"].triggers[0].do).toEqual([{ type: "move", mode: "push", distance: 10, units: "ft", upTo: true }]);
  });
});

describe("§315: review, batch C12-i (vision, stealth)", () => {
  it("the batch's declarations", () => {
    expect(validateEntry(CONTENT["skulker"], { facts })).toEqual([]);
    expect(CONTENT["skulker"].sniper).toBe(true);
    expect(validateEntry({ sniper: 1 })).toHaveLength(1);
  });
});

describe("§316: review, batch C12-a (reactions and windows)", () => {
  it("the batch's declarations", () => {
    for ( const id of ["magic-weapon", "alter-self", "persistent-rage", "deflect-attacks", "disciplined-survivor", "phantasmal-force"] ) {
      expect(validateEntry(CONTENT[id], { facts }), id).toEqual([]);
    }
    expect(CONTENT["magic-weapon"].enchantTarget).toBe("weapon");
    expect(CONTENT["alter-self"].recast).toBe(true);
    expect(CONTENT["persistent-rage"].regainOnInitiative).toEqual({ items: ["rage"], uses: true });
  });
});

describe("§317: review, batch C12-j (miscellaneous)", () => {
  it("the batch's declarations", () => {
    for ( const id of ["font-of-inspiration", "improved-warding-flare", "steel-wind-strike", "protection-from-evil-and-good"] ) {
      expect(validateEntry(CONTENT[id], { facts }), id).toEqual([]);
    }
    expect(CONTENT["font-of-inspiration"].regainOnShortRest).toEqual(["bardic-inspiration"]);
    expect(CONTENT["steel-wind-strike"].projectiles).toEqual({ count: "5", attack: true, onePerTarget: true, teleportNear: { distance: 5, units: "ft" } });
    expect(validateEntry({ regainOnShortRest: [""] })).toHaveLength(1);
  });
});

describe("§352: status step — around", () => {
  it("around: { radius, units }", () => {
    expect(validateEntry({ triggers: [{ on: "hit", do: [{ type: "status", status: "stunned", save: { ability: "con", dc: 17 }, around: { radius: 30, units: "ft" } }] }] })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "hit", do: [{ type: "status", status: "stunned", around: { radius: 0, units: "ft" } }] }] }).length).toBe(1);
    expect(validateEntry({ triggers: [{ on: "hit", do: [{ type: "status", status: "stunned", around: 30 }] }] }).length).toBe(1);
  });
});

describe("§353: swornEnemy", () => {
  it("{ effect: id }", () => {
    expect(validateEntry({ swornEnemy: { effect: "EWoLqkPJeK9dwYhn" } })).toEqual([]);
    expect(validateEntry({ swornEnemy: { effect: "x" } }).length).toBe(1);
    expect(validateEntry({ swornEnemy: true }).length).toBe(1);
  });
});

describe("§403: average gaps, second batch", () => {
  it("durationByLevel: Bestow Curse", async () => {
    const { durationAtLevel } = await import("../module/scripts/core/effects/durations.mjs");
    const rule = CONTENT["bestow-curse"].durationByLevel;
    expect(durationAtLevel(rule, 3)).toBeNull();
    expect(durationAtLevel(rule, 4)).toEqual({ seconds: 600, concentration: true });
    expect(durationAtLevel(rule, 6)).toEqual({ seconds: 28800, concentration: false });
    expect(durationAtLevel(rule, 8)).toEqual({ seconds: 86400, concentration: false });
    expect(durationAtLevel(rule, 9)).toEqual({ seconds: null, concentration: false });
    expect(validateEntry({ durationByLevel: [{ from: 10 }] })).toHaveLength(1);
    expect(validateEntry({ durationByLevel: [{ from: 4, seconds: 600, extra: 1 }] })).toHaveLength(1);
  });
  it("Steel Wind Strike, Jolt to Life, Compulsion", () => {
    expect(CONTENT["steel-wind-strike"].projectiles.onePerTarget).toBe(true);
    expect(CONTENT["jolt-to-life"].targets.unaffectedIf["activity.id"]).toBe("xg84KvaBJVjFZQpV");
    expect(CONTENT["compulsion"].compels).toBe(true);
    expect(validateEntry({ projectiles: { count: "5", attack: true, onePerTarget: 1 } })).toHaveLength(1);
  });
});

describe("§403: the summoner's aura", () => {
  it("Conjure Animals: only the summoner, at 1.50 m", async () => {
    const { auraRecipients } = await import("../module/scripts/core/areas/aura.mjs");
    expect(CONTENT["grant-save-advantage"].aura.affects).toBe("summoner");
    const source = { token: "pack", disposition: 1, inactive: false, radius: 5, affects: "summoner", includeSelf: false, value: 0, summoners: ["caster"] };
    const near = { disposition: 1, distance: 5, lineOfEffect: true };
    expect(auraRecipients(source, [{ ...near, token: "caster" }, { ...near, token: "ally" }, { token: "pack", distance: 0 }])).toEqual(["caster"]);
    expect(auraRecipients(source, [{ ...near, token: "caster", distance: 10 }])).toEqual([]);
  });
});

describe("§403: Freedom of Movement", () => {
  it("Speed reductions are recognized", async () => {
    const { reducesSpeed, withoutSpeedReductions } = await import("../module/scripts/core/movement/speed-floor.mjs");
    expect(reducesSpeed({ key: "system.attributes.movement.speed", type: "add", value: -10 })).toBe(true);
    expect(reducesSpeed({ key: "system.attributes.movement.speed", type: "multiply", value: 0.5 })).toBe(true);
    expect(reducesSpeed({ key: "system.attributes.movement.walk", type: "override", value: 0 })).toBe(true);
    expect(reducesSpeed({ key: "system.attributes.movement.swim", type: "upgrade", value: 1 })).toBe(false);
    expect(reducesSpeed({ key: "system.attributes.movement.speed", type: "add", value: 10 })).toBe(false);
    expect(reducesSpeed({ key: "system.attributes.ac.bonus", type: "add", value: -2 })).toBe(false);
    expect(withoutSpeedReductions([{ key: "system.attributes.ac.bonus", type: "add", value: -2 },
      { key: "system.attributes.movement.speed", type: "multiply", value: 0.5 }])).toHaveLength(1);
    expect(CONTENT["freedom-of-movement"].keepsSpeed).toBe(true);
  });
});

describe("§403: Gust of Wind", () => {
  it("toward the caster in the line: the cost once more", async () => {
    const { windwardExtra } = await import("../module/scripts/core/movement/windward.mjs");
    const caster = { x: 0, y: 0 };
    const toward = [{ x: 300, y: 0, inside: true }, { x: 200, y: 0, inside: true, cost: 5 }, { x: 100, y: 0, inside: true, cost: 5 }];
    expect(windwardExtra(toward, caster)).toBe(10);
    expect(windwardExtra([...toward].reverse().map((p, i, a) => ({ ...p, cost: i ? 5 : 0 })), caster)).toBe(0);
    expect(windwardExtra([{ x: 300, y: 0, inside: false }, { x: 200, y: 0, inside: false, cost: 5 }], caster)).toBe(0);
    expect(CONTENT["gust-of-wind"].windward).toBe(true);
  });
});
