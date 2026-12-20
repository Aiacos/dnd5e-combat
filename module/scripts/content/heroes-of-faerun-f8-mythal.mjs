/**
 * Forgotten Realms: Heroes of Faerûn (`dnd-heroes-faerun` 2.1.1), lot F8, Mythal Touched (`mythal-touched`). Ids read from the module's
 * packs (the feat `hofMythalTouched`, the table `hofMythalTouched`); played on the bench (tools/scenarios/faerun-f8-mythal.mjs).
 *
 * Mythal Ward: when a spell attack hits the bearer, or it fails a saving throw against a spell, it may take a Reaction (a window: the
 * player's choice) to roll on the Mythal-Touched Magic table; one of the feat's uses (Proficiency Bonus per Long Rest). The data has only
 * three empty save activities (kept); the engine adds the Reaction itself and, per ability the feat may increase (the DC is that ability's,
 * 8 + its modifier + Proficiency Bonus), the force burst, the reversed gravity and the stun, plus the +2 AC and the Stunned condition. The
 * outcome is played by runtime/items/mythal-table.mjs (content key `mythalTable`); the telepathic link (3-7) and the objects on fire (18-19)
 * stay with the GM. Readings: the 20 cancels the whole spell, every target (Q4 A); 1-2 against a cantrip deals no damage (Q5 A).
 */

const WARD = "dasMythalWard001";
const ARMOR = "dasMythalArmor01";
const STUNNED = "dasMythalStunned";
const TABLE = "Compendium.dnd-heroes-faerun.tables.RollTable.hofMythalTouched";
// The burst (the data's three empty save activities stay as they are).
const BURST = { int: "dasMythalBurstIn", wis: "dasMythalBurstWi", cha: "dasMythalBurstCh" };
const GRAVITY = { int: "dasMythalGravInt", wis: "dasMythalGravWis", cha: "dasMythalGravCha" };
const STUN = { int: "dasMythalStunInt", wis: "dasMythalStunWis", cha: "dasMythalStunCha" };

const NO_COST = { scaling: { allowed: false }, spellSlot: false, targets: [] };

/** A save activity of the table, played by the engine on the creatures it picks (nothing spent: the Reaction paid). */
const save = (_id, name, ability, dc, { template=null, damage=null, effects=[] }={}) => ({
  _id, type: "save", name, sort: 200000,
  activation: { type: "special", value: null, override: false, condition: "" },
  consumption: NO_COST, uses: { spent: 0, recovery: [], max: "" },
  duration: { units: "inst", concentration: false, override: false },
  range: { units: "self", override: false, special: "" },
  target: { template: { contiguous: false, stationary: false, units: "ft", type: "", size: "", height: "", width: "", count: "", ...(template ?? {}) },
    affects: { choice: false, count: "", type: "creature", special: "" }, override: false, prompt: false },
  damage: { onSave: damage ? "half" : "none", parts: damage ? [damage] : [] },
  save: { ability: [ability], dc: { calculation: dc, formula: "" } },
  effects: effects.map(id => ({ _id: id, onSave: false }))
});

const ABILITY_NAME = { int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
const FORCE = { number: 1, denomination: 8, bonus: "", types: ["force"], custom: { enabled: false, formula: "" }, scaling: { mode: "whole", number: 1, formula: "" } };

const activities = () => Object.keys(ABILITY_NAME).flatMap(a => [
  { path: `system.activities.${BURST[a]}`, value: save(BURST[a], `Mythal Burst (${ABILITY_NAME[a]})`, "dex", a,
    { template: { type: "radius", size: "15" }, damage: FORCE }) },
  { path: `system.activities.${GRAVITY[a]}`, value: save(GRAVITY[a], `Mythal Gravity (${ABILITY_NAME[a]})`, "dex", a,
    { template: { type: "cylinder", size: "15", height: "60" } }) },
  { path: `system.activities.${STUN[a]}`, value: save(STUN[a], `Mythal Stun (${ABILITY_NAME[a]})`, "con", a, { effects: [STUNNED] }) }
]);

export const HEROES_OF_FAERUN_F8_MYTHAL = Object.freeze({
  "mythal-touched": {
    dataFixes: [
      { path: `system.activities.${WARD}`, value: {
        _id: WARD, type: "utility", name: "Mythal Ward", sort: 100000,
        activation: { type: "reaction", value: null, override: false, condition: "" },
        consumption: { scaling: { allowed: false }, spellSlot: false, targets: [{ type: "itemUses", value: "1", target: "", scaling: {} }] },
        uses: { spent: 0, recovery: [], max: "" }, range: { override: false, units: "self" },
        target: { template: { contiguous: false, units: "ft", type: "" }, affects: { choice: false, count: "", type: "self" }, override: false, prompt: false },
        duration: { units: "inst", concentration: false, override: false }, effects: [],
        roll: { prompt: false, visible: false, name: "", formula: "" } } },
      ...activities(),
      { effect: ARMOR, create: { name: "Mythal Ward: +2 AC", type: "base", transfer: false, disabled: false, statuses: [],
        system: { changes: [{ key: "system.attributes.ac.bonus", type: "add", value: "2" }] } } },
      { effect: STUNNED, create: { name: "Mythal Ward: Stunned", type: "base", transfer: false, disabled: false, statuses: ["stunned"], system: { changes: [] } } }
    ],
    effectDurations: { [ARMOR]: { seconds: 60 } },
    effectEnds: { [STUNNED]: "bearerTurnEnd" },
    mythalTable: { activity: WARD, table: TABLE, armor: ARMOR, burst: BURST, gravity: GRAVITY, stun: STUN },
    triggers: [
      // A spell attack that hits: the window before the damage (the +2 AC of 14-17 is read again by the hit's new verdict, as Shield).
      { on: "isHit", if: { "activity.isSpell": true, "activity.isAttack": true }, do: [{ type: "use", activity: WARD, target: "self" }] },
      // A saving throw failed against a spell (whoever cast it).
      { on: "failsAgainst", if: { "activity.isSpell": true }, do: [{ type: "use", activity: WARD, target: "self" }] },
      // 8-10, per the Reverse Gravity spell as the Core plays it: a creature that fails falls upward to the top of the 60-foot cylinder.
      { on: "failedSave", if: { "activity.id": Object.values(GRAVITY) }, do: [{ type: "lift", height: 60, units: "ft" }] }
    ]
  }
});
