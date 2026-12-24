/**
 * Forgotten Realms: Adventures in Faerûn, official premium module `dnd-adventures-faerun`, second lot: declarations for a magic item
 * and for creature features that content/adventures-in-faerun.mjs does not carry. Activity and effect ids are read from the
 * module's packs; the creature features are bound in content/sources.mjs under identifiers of their own (prefix `fraif-`),
 * because their items share an identifier or carry none. Values and identifiers only: nothing of the book's text.
 */

export const ADVENTURES_IN_FAERUN_SECOND_LOT = Object.freeze({
  // ---- Magic items ----
  // Ulcrun: A successful save deals no damage at all.
  "ulcrun": { saveDamage: { V2WWlJdFgdzFVzIg: "none", saveUlcrunIIIIII: "none" } },
  // ---- Creature features ----
  // Biha Babir, Tail (Marid Form Only): The tail's Prone effect lands only on a creature no bigger than Huge; a Gargantuan target keeps its footing.
  "fraif-biha-babir-tail-marid-form-only": { effectsIf: { "target.sizeAtMost": "huge" } },
  // Cultist of Bane, Determined Survivor: When its turn begins, a cultist at half hit points or fewer (but not at 0) plays its own 10-point heal
  // automatically.
  "fraif-cultist-of-bane-determined-survivor": { turnStartHeal: { activity: "4wfks1nTOxemTdXf", bloodied: true } },
  // Cultist of Bhaal, Cursed Blade: Attacks with this blade roll with Advantage against a target below its hit point maximum.
  "fraif-cultist-of-bhaal-cursed-blade": {
    triggers: [
      { on: "preAttackRoll", if: { all: [{ "activity.id": "Kg1s4ab6OfgHh3zs" }, { "target.wounded": true }] }, do: [{ type: "advantage" }] }
    ]
  },
  // Dead Three Scion, Culling Aura: When the scion finishes its turn, the aura's save is played on nearby creatures, sparing those above half their
  // hit points.
  "fraif-dead-three-scion-culling-aura": {
    emanation: { on: "ownTurnEnd", activity: "eq3v2M9mm3Tjd85p" },
    targets: { unaffectedIf: { "target.bloodied": false } }
  },
  // Drow of Lolth, Drow Hand Crossbow: A hit chains the Constitution save; the knockout lands only on a miss by 5 or more, ends when the sleeper is
  // hurt, and a neighbour can shake it awake.
  "fraif-drow-of-lolth-drow-hand-crossbow": {
    actionEnds: { vhjC0GRAh2K2H5b5: { by: "other", verb: "wake" } },
    failMargins: { vhjC0GRAh2K2H5b5: { min: 5 } },
    onHit: { save: "XPUznl9nCszD1Pno" },
    triggers: [{ on: "isDamaged", via: "effect", fromEffect: "vhjC0GRAh2K2H5b5", do: [{ type: "remove" }] }]
  },
  // Karas Chembryl, Tyrant's Blade: On a hit against a creature that is already Frightened, the blade's roll gains 3d6 psychic and the fear effect is
  // not placed again; otherwise the fear effect lands as the data says.
  "fraif-karas-chembryl-tyrants-blade": {
    effectsIf: { not: { "target.hasStatus": "frightened" } },
    triggers: [
      {
        on: "preDamageRoll",
        if: { "activity.id": "88FoWZzbnxmZUlw4", "target.hasStatus": "frightened" },
        do: [{ type: "damage", formula: "3d6", damageType: "psychic" }]
      }
    ]
  },
  // Nimblewright Steed, Hooves: After a straight 20-foot run at its foe, a hoof hit gains an extra d8 bludgeoning and knocks a foe of Huge size or
  // less Prone.
  "fraif-nimblewright-steed-hooves": {
    triggers: [
      {
        on: "preDamageRoll",
        if: { "activity.id": "MI6ZVfnQFH3EFnUu", "source.chargedFeet": 20 },
        do: [{ type: "damage", formula: "1d8", damageType: "bludgeoning" }]
      },
      { on: "hit", if: { "source.chargedFeet": 20, "target.sizeAtMost": "huge" }, do: [{ type: "status", status: "prone" }] }
    ],
    usageLimits: { Wykbe2adF4CJyO6N: { automatic: true } }
  },
  // Queen Forfallen, Inspiring Presence: Allies within 30 feet of the queen, not the queen herself, carry an aura copy giving Advantage on attack
  // rolls; it is off while she is Incapacitated.
  "fraif-queen-forfallen-inspiring-presence": {
    aura: {
      affects: "ally",
      radius: 30,
      units: "ft",
      changes: [
        { key: "system.abilities.str.attack.roll.mode", value: "1", type: "add" },
        { key: "system.abilities.dex.attack.roll.mode", value: "1", type: "add" },
        { key: "system.abilities.con.attack.roll.mode", value: "1", type: "add" },
        { key: "system.abilities.int.attack.roll.mode", value: "1", type: "add" },
        { key: "system.abilities.wis.attack.roll.mode", value: "1", type: "add" },
        { key: "system.abilities.cha.attack.roll.mode", value: "1", type: "add" }
      ]
    }
  },
  // Spirit Dragon Wyrmling, Time-Warping Breath: A creature still slowed by an earlier exhalation of the same wyrmling is left out of a new one: no
  // save is rolled and nothing new lands on it.
  "fraif-spirit-dragon-wyrmling-time-warping-breath": {
    targets: { unaffectedIf: { "target.hasEffectFrom": "fraif-spirit-dragon-wyrmling-time-warping-breath" } }
  },
  // Spore of Moander, Consume: The spore drags a creature it holds, a Large one included, at no extra cost of movement.
  "fraif-spore-of-moander-consume": { grappleSize: { dragFree: 5 } },
  // Valindra Shadowmantle, Disrupt Life: Undead creatures caught in the necrotic emanation are left out entirely: they roll no save and take no
  // damage.
  "fraif-valindra-shadowmantle-disrupt-life": { targets: { unaffectedIf: { "target.creatureType": "undead" } } },
  // Werewyvern, Stinger (Wyvern or Hybrid Form Only): Only a humanoid that fails the follow-up save is cursed; a humanoid that saves is marked immune
  // for a day and later failures leave it uncursed. The sting's poison still lands on anyone.
  "fraif-werewyvern-stinger-wyvern-or-hybrid-form-only": {
    dropsEffects: ["pkPB6zc6lhKyeHfg"],
    triggers: [
      {
        on: "failedSave",
        if: { "target.creatureType": "humanoid", not: { "target.hasMark": "immune:werewyvern-curse" } },
        do: [{ type: "status", status: "cursed" }]
      },
      {
        on: "savedSave",
        if: { "target.creatureType": "humanoid" },
        do: [{ type: "mark", mark: "immune:werewyvern-curse", label: "Marque.Immunite", seconds: 86400 }]
      }
    ]
  },
  // Zlan, Stoke Paranoia: The charm this legendary action places ends on every bearer as soon as Zlan drops to 0 HP, not only after its minute.
  "fraif-zlan-stoke-paranoia": { endsWhen: { zeroHp: "caster" } }
});
