/**
 * Forgotten Realms: Heroes of Faerûn, official premium module `dnd-heroes-faerun` 2.1.1: values of its items that differ from its own
 * text, corrected by identifier (`dataFixes`, core/content/data-fixes.mjs), plus one declaration (`effectWhile`). Lot F0 of the
 * Heroes of Faerûn effort: no new brick, only values. Every fix names the value it expects to find (`from`), so an item edited by
 * hand is left as it is; ids are read from the module's packs `options` and `effects`.
 */

/** A change of an effect, in the dnd5e 6 format (V14: `system.changes`), with the id the module gave it (kept, so the list stays stable). */
const change = (_id, key, type, value) => ({ _id, key, type, value, priority: null, phase: "initial", conditions: "{}", replacement: "" });

/**
 * Disadvantage on saving throws: the seven roll modes the module writes (the six saves and the death save) carry a value of 1
 * (Advantage), turned to -1 (Disadvantage). `ids` are the module's change ids, in order (str, dex, con, int, wis, cha, death).
 */
const SAVE_KEYS = Object.freeze([...["str", "dex", "con", "int", "wis", "cha"].map(a => `system.abilities.${a}.save.roll.mode`),
  "system.attributes.death.roll.mode"]);
const saveModes = (ids, value) => SAVE_KEYS.map((key, i) => change(ids[i], key, "add", value));
const savesDisadvantage = (effect, ids) => ({ effect, path: "system.changes", from: saveModes(ids, 1).map(({ key, type, value }) => ({ key, type, value })),
  value: saveModes(ids, -1) });

/** Armor that ends an unarmored Armor Class. A Shield is not in the list: the item allows one. */
const WORN_ARMOR = Object.freeze(["light", "medium", "heavy"]);

export const HEROES_OF_FAERUN = Object.freeze({
  // Alustriel's Mooncloak: the Cast activity points to its effect by an id the item does not hold (`uuid` null), so nothing is placed.
  // The effect lives in the module's `effects` pack: linked there, as dnd5e links any remote effect (`uuid`).
  "mooncloak": {
    dataFixes: [{ path: "system.activities.ZUsvcO7aXBD8Z9xs.effects", from: [{ _id: "hofEffMoonlight0", uuid: null }],
      value: [{ _id: "hofEffMoonlight0", uuid: "Compendium.dnd-heroes-faerun.effects.ActiveEffect.hofeffMoonlight0", level: {} }] }],
    // Lot F5, brick 4. Liberation: a failed save to avoid or end Frightened, Grappled or Restrained may become a success with the
    // caster's Reaction; Liberation or Respite used, the spell ends (§288).
    rollBonus: { activity: "u7YrWJiA4zbcZxIl", on: ["save"], statuses: ["frightened", "grappled", "restrained"], succeed: true, reaction: true },
    endsOnUse: ["u7YrWJiA4zbcZxIl", "95HbnfbFvxge1NHP"]
  },
  // Moon's Inspiration: its data fixes (the dead effect link of Vibrance of the Full Moon among them) moved to heroes-of-faerun-f4.mjs, which
  // owns the whole entry since lot F4 (a table's `dataFixes` replaces the earlier one).
  // Elminster's Effulgent Spheres: the Thunder Sphere gives Resistance to Acid (a copy of the Acid Sphere); Energy Blast is a ranged
  // spell attack, but its attack type is empty, so dnd5e took melee (the spell's own classification is already spell).
  "effulgent-spheres": {
    dataFixes: [
      { effect: "R2rdmvqYSGl1cHhD", path: "system.changes", from: [{ key: "system.traits.dr.value", type: "add", value: "acid" }],
        value: [change("4R9zf6snDf7uHm67", "system.traits.dr.value", "add", "thunder")] },
      { path: "system.activities.waTx1EQN0rVbAgQs.attack.type.value", from: "", value: "ranged" },
      // Lot F8: the Cast activity spends a NEGATIVE amount (`uses.value - level` sets the spheres to the spell's level); the Core reads only
      // a formula that STARTS with a minus as a gain, took it for a cost of 1 and refused the cast at 0 spheres. Same number for dnd5e.
      { path: "system.activities.dKHRCjJ8LBPCCF72.consumption.targets",
        from: [{ type: "itemUses", value: "@item.uses.value - @item.level", target: "" }],
        value: [{ type: "itemUses", value: "-(@item.level - @item.uses.value)", target: "", scaling: { mode: "", formula: "" } }] }
    ]
  },
  // Holy Star of Mystra: the attack is a ranged spell attack (attack type empty, so dnd5e took melee), and the caster picks Force or
  // Radiant: two types on the one damage part is that choice (as Energy Blast's five). The whole list is replaced (#368).
  "holy-star-of-mystra": {
    dataFixes: [
      { path: "system.activities.y2TqbGhkeDe8oiei.attack.type.value", from: "", value: "ranged" },
      { path: "system.activities.y2TqbGhkeDe8oiei.damage.parts",
        from: [{ number: 4, denomination: 10, bonus: "@mod", types: ["radiant"] }],
        value: [{ custom: { enabled: false, formula: "" }, number: 4, denomination: 10, bonus: "@mod", types: ["force", "radiant"],
          scaling: { mode: "", number: 1 }, modifiers: [] }] }
    ]
  },
  // Syluné's Viper (lot F2 below): the Bite's ranged attack type is fixed there.
  // Laeral's Silver Lance: the caster chooses which creatures in the Line are affected, and the data says no. The Cast activity takes
  // the item's own target (no override).
  "silver-lance": {
    dataFixes: [{ path: "system.target.affects.choice", from: false, value: true }]
  },
  // Fairy Trickster, Flustering Strike: it imposes Disadvantage on saves. The module's effect gives Advantage, on the six saves and the
  // death save alike: the death save stays (it is a saving throw), only the sign is wrong.
  "fairy-trickster": {
    dataFixes: [savesDisadvantage("qcGxA9i7QOy0g0Ak",
      ["v4mQpLbRObY9PiL5", "3vRnlq5GQLOaJ1tK", "aJwiUhM5f9pOLopf", "uAbEAkTe880L8H6V", "69gXihKytTxmno9B", "XeDAKpw8zPBT80ac", "BAMZJXZpzrh10ajy"]),
      // Lot F8 B2, Faerie Trod Trotter: the item has no effect for it; one is created (off) that ignores Difficult Terrain, and
      // `effectWhile` (heroes-of-faerun-f8-b2.mjs) turns it on after the Disengage action, for the rest of the bearer's turn.
      { effect: "hofTrodTrotter01", create: { name: "Faerie Trod Trotter", type: "base", transfer: true, disabled: true, statuses: [],
        img: "icons/creatures/magical/fae-fairy-winged-glowing-green.webp", duration: { value: null, units: "seconds" },
        system: { changes: [change("hofTrodChange001", "system.attributes.movement.ignoredDifficultTerrain", "add", "all")] } } }]
  },
  // Harper Teamwork, Withering Wordplay: it also imposes Disadvantage on a save: the same effect, the same sign.
  "harper-teamwork": {
    dataFixes: [savesDisadvantage("BaE0kAZ4BsdIqdx6",
      ["1T3pTwE3qkQolLVM", "5LlwabJs3cmMpQu2", "kW58AwTeuW1o7v7d", "tKqTti5NPioQSvzO", "I7ktLqHYei3n3VaZ", "tQb1ksVBjppTyDSH", "Nai2FlPOOc18r40L"])]
  },
  // Purple Dragon Commandant: Encourage Ally (Dexterity) targets any creature where its Strength twin targets an ally.
  "purple-dragon-commandant": {
    dataFixes: [{ path: "system.activities.oyIadFvvvNunWpZg.target.affects.type", from: "creature", value: "ally" }]
  },
  // Rogue, Soulknife of the Three, Dread Allegiance: the three Resistance effects (Bane psychic, Bhaal poison, Myrkul necrotic) are
  // riders of the three profiles and are written disabled; the copy made when a profile is chosen keeps that, so the Resistance never
  // applied (read on the bench, F1). Switched on: the item's own originals stay inert (dnd5e skips a listed rider, `isRider`).
  "dread-allegiance": {
    dataFixes: ["9r6LpubOo34JQvlP", "gpJcAeXbV5HwFfzu", "yVT0Gga2LnQAGJLc"].map(effect => ({ effect, path: "disabled", from: true, value: false }))
  },
  // Lot F1 (Heroes of Faerun, subclass features): declarations on existing bricks, played on the bench (tools/scenarios/faerun-f1-*.mjs).
  // Banneret, Team Tactics has no data of its own: the rule lives on Group Recovery's heal activity, which places the common
  // « Advantage on D20 Tests » effect of dnd5e (level 7 of Fighter) with no duration. In combat it ends at the start of the Fighter's next
  // turn (`effectEnds`); out of combat it lasts one round, 6 seconds (`effectDurations`), so it does not stay for ever. Group Recovery is used
  // by hand until it follows Second Wind (lot F4).
  "group-recovery": { effectEnds: { RiUrP3pEtoMXss7j: "casterTurnStart" }, effectDurations: { RiUrP3pEtoMXss7j: { seconds: 6 } } },
  // Banneret, Shared Resilience: an ally the Fighter sees within 60 feet fails a save: the Fighter's Reaction and a use of Indomitable
  // (the activity pays both), the ally rerolls with a bonus of the Fighter's level and keeps the new roll. The Fighter is asked; the
  // ally's own reroll follows his yes (the same single answer, decision of 2026-12-17).
  "shared-resilience": { rollBonus: { activity: "odvr99wLYvE8pPWI", on: ["save", "concentration"], reroll: { bonus: "@classes.fighter.levels" },
    others: { range: 60, units: "ft", allies: true } } },
  // Banneret 18, Inspiring Commander: immunity to Charmed and Frightened while the feature is on the sheet. The item's own Trait advancement
  // already grants both to a character levelled the normal way; this is a safety net for a feature dropped on a sheet.
  "inspiring-commander": { grantsConditionImmunities: ["charmed", "frightened"] },
  // Oath of the Noble Genies, Elemental Rebuke: hit by an attack roll, the paladin may spend a Reaction: the damage is halved and the
  // attacker makes a Dexterity save (the same form as the Archfey's Beguiling Defenses).
  "elemental-rebuke": { triggers: [{ on: "isHit", do: [{ type: "use", activity: "ohQMuz3UieZNqcFZ", target: "source" }, { type: "halve" }] }] },
  // Scion of the Three, Strike Fear: one more Cunning Strike option (1d6); a creature frightened by it gives the Rogue Advantage, and
  // repeats the save at the end of each of its turns.
  "strike-fear": {
    cunningStrikes: { terrify: { cost: 1, activity: "p0Sf2KiK0hWXSc6x" } },
    triggers: [
      { on: "preAttackRoll", via: "effect", if: { "target.hasEffectFrom": "strike-fear" }, do: [{ type: "advantage" }] },
      { on: "endOfTurn", via: "effect", fromEffect: "QCrtOB3YmjifFdTO", do: [{ type: "resave" }] }
    ]
  },
  // Winter Walker, Frigid Explorer: cold damage the Ranger deals with a weapon, a spell of the class or two of its features (Frigid Explorer, Frozen Haunt)
  // ignores Resistance to cold; a weapon hit adds 1d4 cold (1d6 from Ranger 11), once per turn for each target (Dreadful Strikes' form).
  "frigid-explorer": {
    ignoresResistance: { types: ["cold"], if: { any: [{ "activity.isWeapon": true }, { "activity.classSpell": "ranger" },
      { "activity.identifier": ["frigid-explorer", "frozen-haunt"] }] } },
    triggers: [{ on: "preDamageRoll", oncePerTurn: "target", if: { "activity.isWeapon": true },
      do: [{ type: "damage", formula: "1d(4 + 2 * min(1, floor(@classes.ranger.levels / 11)))", damageType: "cold" }] }]
  },
  // Winter Walker, Fortifying Soul: the module's effect is empty; it now carries the mark the engine reads for Advantage on saves
  // against the Frightened condition (the Antitoxin's form), for the effect's hour.
  "fortifying-soul": {
    dataFixes: [{ effect: "yOsSorHfe1rU5lnT", path: "system.changes", from: [],
      value: [change("fortSoulFrightd1", "flags.dnd5e-combat.saveAdvantage.frightened", "override", true)] }]
  },
  // Winter Walker, Chilling Retribution: hit by an attack roll, the Ranger may spend a Reaction: the attacker makes a Wisdom save.
  "chilling-retribution": { triggers: [{ on: "isHit", do: [{ type: "use", activity: "Xvc96fzCV7ayzHfE", target: "source" }] }] },
  // Scion of the Three, Dread Incarnate: Cutthroat gives back one use of Bloodthirst at the end of a Short Rest. Murderous Intent (the
  // `min3` on the Sneak Attack dice) is the module's effect; the engine keeps the modifier on the Sneak Attack part (F1 part A).
  // The module's Cutthroat activity also has the Short Rest activation, which dnd5e offers on the rest card: a player clicking it would
  // get a second use back. Its activation is emptied (it stays usable by hand from the sheet); where the fix is not applied, nothing is
  // worse than before.
  "dread-incarnate": {
    regainOnShortRest: [{ item: "bloodthirst", uses: 1 }],
    dataFixes: [{ path: "system.activities.K5cIOD8LxWHH97rh.activation.type", from: "shortRest", value: "" }]
  },
  // Genie's Splendor: the item's own Armor Class applies without armor, and a Shield is allowed. The module's effect (a custom Armor
  // Class) is on at all times: it now holds only while no light, medium or heavy armor is worn. Not `unarmored`, which excludes a
  // Shield as well.
  "genies-splendor": {
    effectWhile: { AqAGiOdrE34lqRTt: { if: { notArmor: WORN_ARMOR } } }
  },
  // Lot F2 (eight spells of the module): declarations on existing keys, plus `zoneCarries`, `casterEffects` and the magic evasion
  // fix. Played on the bench (tools/scenarios/faerun-f2-*.mjs). What stays with the GM: secondary casters, special components, areas
  // larger than the grid, and a wind that disperses a sphere.
  // Cacophonic Shield: a personal Emanation. The Save activity is replayed on enter and at turn end (once per turn per creature, built
  // into areas); `quietPose` keeps the cast itself from rolling anything. Creatures to spare are chosen at the cast for those already
  // inside; later arrivals follow the allies-spared rule (an approximation). The attack trigger uses `defends`: it reads the effect on
  // the target only, so the caster's own ranged attacks are untouched.
  "cacophonic-shield": {
    // The thunder Resistance (the module's Shielded effect) is the caster's own: not given to the creatures the Emanation covers.
    dropsEffects: ["mFaLCt7nvzFRKyJG"],
    casterEffects: { Kp4FocISru3OyCeK: ["mFaLCt7nvzFRKyJG"] },
    quietPose: true,
    zoneAffects: "enemy",
    triggers: [
      { on: ["enter", "turnEnd"], do: [{ type: "replay", activity: "lLOy0jFLtFX4TtFv" }] },
      { on: "preAttackRoll", defends: true, if: { "target.hasEffect": { item: "cacophonic-shield", effect: "mFaLCt7nvzFRKyJG" },
        "activity.isAttack": true, "activity.isMelee": false }, do: [{ type: "disadvantage" }] }
    ]
  },
  // Dirge: the same replay rhythm in a large Emanation. `zoneCarries` puts the module's empty effect on each affected creature while it
  // stands in the area, and `blocksHealing` reads it. `savedEffects` keeps the Speed effect after a successful save for as long as the
  // concentration lasts (the data gives no shorter duration).
  "dirge": {
    quietPose: true,
    zoneAffects: "enemy",
    triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay" }] }],
    zoneCarries: ["jbTn1EbfuRxsuR92"],
    blocksHealing: ["jbTn1EbfuRxsuR92"],
    dropsEffects: ["jbTn1EbfuRxsuR92"],
    savedEffects: ["VS69LzoYn6mQrNVz"]
  },
  // Doomtide: `light` makes the sphere a Darkness, `triggers` replays the save on enter and at turn end, and `casterPulse` pushes the
  // sphere 10 feet away from its caster at the start of each of the caster's turns (the Cloudkill drift).
  "doomtide": {
    light: { on: "area", darkness: true },
    triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay" }] }],
    casterPulse: { at: "turnStart", by: [], away: { distance: 10, units: "ft" } }
  },
  // Elusion: Advantage on saves against magic, and `magicEvasion` (nothing on a success, the whole damage on a failure).
  "elusion": { saveAdvantage: ["magic"], magicEvasion: true },
  // Spellfire Flare: spell attacks ignore the lesser covers (`attackIgnoresCover`); the number of attacks follows the cast level (`projectiles`).
  "spellfire-flare": { attackIgnoresCover: true, projectiles: { count: "@item.level", attack: true } },
  // Spellfire Storm: replay on enter and at turn end; light on the area; `spellFailure` asks a Constitution save of an affected
  // creature that casts a spell. `zoneCarries` puts an effect created by `dataFixes` on each affected creature inside, which is what
  // the gate looks for.
  "spellfire-storm": {
    zoneAffects: "enemy",
    light: { on: "area", bright: 20, dim: 20, units: "ft" },
    triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay" }] }],
    zoneCarries: ["sfStormSpellLoss"],
    spellFailure: { save: "con" },
    dataFixes: [{ effect: "sfStormSpellLoss", create: { name: "DND5ECOMBAT.EffetDansTempeteSort", type: "base", transfer: false, disabled: false,
      statuses: [], system: { changes: [] } } }]
  },
  // Syluné's Viper: the Bite is fixed to a ranged attack and allowed only while the cast effect is on the caster (`usageLimits`), at the
  // level read from that effect. `endsWhen.tempHpGone` ends the spell when the caster's temporary hit points that effect depends on
  // are gone.
  "sylunes-viper": {
    dataFixes: [{ path: "system.activities.f1nWOZVSG7Tv13yz.attack.type.value", from: "", value: "ranged" }],
    usageLimits: { f1nWOZVSG7Tv13yz: { whileEffect: "06YjZvu9VuRCT46b" } },
    endsWhen: { tempHpGone: ["06YjZvu9VuRCT46b"] }
  },
  // Lot F5, brick 2. Spellfire Spark (origin feat), Magic Absorption: once per turn, damage from a spell or a magical effect is reduced
  // by 1d4, with no window and no Reaction (`passive`), not while Incapacitated (or a condition that includes it). "Magical effect" is
  // read as an activity of an item with the Magical property; any other magical source stays with the GM. The data's healing activity
  // (a 1d4 to apply by hand) is left as it is: the engine does not use it. The Sacred Flame part is the data's.
  "spellfire-spark": {
    triggers: [{ on: "takesDamage", passive: true, oncePerTurn: true,
      if: { any: [{ "activity.isSpell": true }, { "activity.hasProperty": "mgc" }],
        not: { "self.hasStatus": ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"] } },
      do: [{ type: "reduce", formula: "1d4" }] }]
  },
  // Lot F5, brick 6. Mind Magic (Knowledge Domain): the activity spends a Channel Divinity; the next spell of the Divination school from
  // the domain's table (the nine identifiers below) is cast in the same action without a slot. Material components are checked neither
  // by dnd5e nor by the Core: nothing to waive (as Divine Intervention). The spell keeps its own level.
  "mind-magic": {
    freeCast: { activity: "Ts5TP2YdViveWsE5", maxLevel: 5, school: "div", spells: ["comprehend-languages", "detect-magic", "detect-thoughts",
      "identify", "mind-spike", "tongues", "arcane-eye", "legend-lore", "scrying"] }
  },
  // Lot F5, brick 6. Genie Magic, Wish Magic: once per Long Rest, the next level 1 spell of the Sorcerer spell list (whatever class it is
  // prepared as) with a casting time of an action is cast without a slot, as a level 2 spell from character level 11, level 3 from 17.
  // Only spells already on the sheet (decision Q4 = B); the spellcasting ability stays the spell's own (not the feat's).
  "genie-magic": {
    freeCast: { activity: "ZR8HE1j8bA1IO8JV", maxLevel: 1, list: "sorcerer", castTime: "action", level: { 11: 2, 17: 3 } }
  },
  // Lot F5, brick 3a. Songal's Elemental Suffusion, Elemental Pulse: at the start of each of the caster's turns while the spell lasts, the
  // Per Turn Save activity on each creature of the caster's choice within 15 feet (§401's list, enemies checked in advance). The pulse
  // as the spell is cast is the Cast and Save activity's area. The damage type stays the data's window, at each pulse.
  // Brick 3b, Elemental Immunity and Flight: as the spell is cast, the caster chooses one of the five effects (Resistance to that type,
  // Fly Speed 30 feet, hover), put on the caster and ended with the concentration; the data gave all five to the failed targets.
  "elemental-suffusion": {
    emanation: { on: "ownTurnStart", activity: "rdmRNL63QtA7zh1S", radius: 15, units: "ft", affects: "choice", whileActive: true },
    casterEffects: { GbTUQsgsSpSvAz4F: { choose: ["WqGPTExWNSoxmgcp", "6PhpgMCmTMBCScGO", "MaFuonX583cOZJPO", "AfoOMoWj136uteFI", "P8iuSmy8wVMa9H2T"] } },
    dropsEffects: ["WqGPTExWNSoxmgcp", "6PhpgMCmTMBCScGO", "MaFuonX583cOZJPO", "AfoOMoWj136uteFI", "P8iuSmy8wVMa9H2T"]
  },
  // Lot F5, brick 3a. Boon of the Bright Sun, Fortifying Light: while Daylight Presence is active, at the start of each of the bearer's
  // turns, the bearer and the allies it sees within 30 feet gain 10 Temporary Hit Points (the data's healing activity).
  // Brick 3b: Daylight Presence ends when the bearer has the Incapacitated condition or dies (§299; the self enchantment is switched off,
  // its companions with it). Its sunlight and the dispelling of magical Darkness are not played (a light carried by an item effect).
  "boon-of-the-bright-sun": {
    emanation: { on: "ownTurnStart", activity: "BxKLbnrPdoCrndPB", radius: 30, units: "ft", affects: "ally", self: true, seen: "bearer",
      whileActive: true },
    endsWhen: { incapacitated: "bearer" }
  },
  // Lot F5, brick 7. Blade of Disaster: the rift attacks up to twice as it appears (the cast's free command), then a Bonus Action on later
  // turns moves it up to 60 feet and opens two more attacks; a third one needs another Bonus Action (the refusal can be forced). Its
  // passing through barriers stays with the GM.
  "blade-of-disaster": { summon: { initiative: "after", endsSpell: true, pilot: { cost: "bonus", distance: 60, units: "ft", onCast: "use", uses: 2 } } },
  // The rift's attack: « within 5 feet of the rift », the data says 60 feet (the summoned creature's item).
  "move-and-attack": { dataFixes: [{ path: "system.activities.QfW5WJg9cSudB0s3.range.value", from: "60", value: "5" }] },
  // Conjure Constructs: one command as the spell is cast, then the Magic action on later turns (Clockwork Force or Orderly Ward, one
  // creature within 5 feet of the spirits). The spirits move up to 30 feet, without an action, only once the caster has moved on their
  // turn. « Intangible »: they do not occupy their space (as Conjure Animals).
  "conjure-constructs": { summon: { initiative: "after", endsSpell: true,
    pilot: { cost: "action", distance: 30, units: "ft", onCast: "use", occupies: false, moveCost: "free", moveWith: "caster" } } },
  // Lot F5, brick 4. Noble Scion (Oath of the Noble Genies), Minor Wish: while the transformation's effect is on the paladin, when they or
  // an ally within their Aura of Protection fails an attack roll, an ability check or a saving throw (Concentration included), the
  // paladin may take a Reaction to make it a success (« No » first). Initiative is left out: it has no DC to reach. A group save is not
  // offered (as in F1). The Restore Use activity is the data's, not played here.
  "noble-scion": {
    rollBonus: { activity: "KSFultiLXZv4LCeF", on: ["attack", "check", "save", "concentration"], succeed: true, reaction: true,
      others: { aura: "aura-of-protection", allies: true }, includeSelf: true, whileEffect: ["GtCwjbnlX5O3gQxW"] }
  },
  // Lot F5, brick 1. Song of Defense (Bladesinger): while the Bladesong is on, taking damage offers the Reaction with a spell slot, one
  // button per level the wizard still has; the damage goes down by five times that level. The data's utility activity (a formula
  // dnd5e does not roll) is not used: the Core spends the slot and rolls the formula itself.
  "song-of-defense": {
    triggers: [{ on: "takesDamage", if: { "self.hasEffect": "bladesong" }, do: [{ type: "reduce", formula: "5 * @level", slot: { min: 1 } }] }]
  },
  // Lot F5, brick 1. Backlash (level 4, Reaction to taking damage): cast with a slot of level 4 or higher (its Cast activity, so the card
  // shows the spell and a Counterspell may answer it); the damage goes down by one d6 per slot level plus the spellcasting modifier. If a
  // creature within the spell's range (60 feet) dealt it, a second question offers the save activity against it, at the same level.
  "backlash": {
    triggers: [{ on: "takesDamage", do: [{ type: "reduce", formula: "(@level)d6 + @attributes.spell.mod",
      slot: { min: 4, cast: "7dmLi7akIZRfjKF6" },
      then: { activity: "esGwhPeVIw3C3DbG", target: "source", ask: true, if: { "source.nearSelf": { distance: 60, units: "ft" } } } }] }]
  },
  // Lot F5, brick 5. Absorb Spells (Sorcerer): each target that fails its save against the sorcerer's Counterspell has the data's
  // activity used on the sorcerer — dnd5e gives back 1d4 Sorcery Points (its target "feat:font-of-magic" is linked by dnd5e itself).
  "absorb-spells": { onSpellSave: { spells: ["counterspell"], on: "failedSave", use: "qxmeyDYKiZV69VCK", target: "self" } },
  // Lot F5, brick 5. Blessing of Moonlight: casting Moonbeam with a use left asks « modify it? » (« No » first). « Yes » spends the use
  // and puts the glow (dim light 5 ft) on the caster, ended with Moonbeam. Each creature failing its save against that Moonbeam lets the
  // caster choose another creature it sees within 60 ft (the caster included) for the 2d4 healing. The data's enchantment is hidden
  // (the question replaces it), its healing is no longer one of its riders (dnd5e refuses to use a rider; dnd5e rebuilds the item's rider flag from
  // this list), the copied save stays unused.
  "blessing-of-moonlight": {
    castOption: { spells: ["moonbeam"], uses: 1, casterEffects: ["RhRODxlxbQEzToM4"] },
    onSpellSave: { spells: ["moonbeam"], on: "failedSave", use: "FnYEKLJErvGjffxh", target: "creature", needsOption: true },
    dataFixes: [
      { path: "system.activities.iQQJrCOfCTK75irU.visibility.level.max", from: null, value: 0 },
      { path: "system.activities.iQQJrCOfCTK75irU.effects", from: [{ _id: "o6CwVis7z1Mh7ul4", riders: { activity: ["TxIz1K69kM8dUXjh", "FnYEKLJErvGjffxh"] } }],
        value: [{ _id: "o6CwVis7z1Mh7ul4", level: { min: null, max: null }, riders: { activity: ["TxIz1K69kM8dUXjh"], effect: [], item: [] } }] }
    ]
  },
  // Wardaway: `saveAutoSuccess` by creature type; `actionOrBonus` limits the failed-save effect to one kind of action per turn.
  "wardaway": { saveAutoSuccess: { types: ["construct", "undead"] }, actionOrBonus: true }
});
