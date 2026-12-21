/**
 * Forgotten Realms: Heroes of Faerun (`dnd-heroes-faerun` 2.1.1), lot F8-A: subclass features (Bladesinger, Noble Genies, Scion of the
 * Three, Spellfire, Winter Walker). Ids are read from the module's packs; played on the bench (tools/scenarios/faerun-f8-a-*.mjs).
 */

// Hunter's Rime: the heal activity "Heal and Apply Rime" and the effect it places (Rimed Hunter's Mark).
const RIME_HEAL = "rP3N0Wu7QGMsQk4P";
const RIMED_MARK = "u138r6VgXRLaYQV0";
// Frozen Haunt: "Adopt Form" (enchants the feature itself), "Expend Slot & Adopt Form" (forwards to it), "Frozen Soul" (the 2d4 cold, a rider).
const HAUNT_ADOPT = "DSD6panmxvWFqSRp";
const HAUNT_SLOT = "SRayGgP04REmiPpb";
const HAUNT_SOUL = "fmd3RftvhB8jMgI3";

// Bloodthirst: the Reaction teleport, and Aura of Malevolence's damage activity (carried by Bloodthirst in the data, level 13, Rogue).
const BLOOD_TELEPORT = "YUD3OCJ4g10rkgsy";
const MALEVOLENCE = "zCvB8S8dLyBQLvP7";

// Hunter's Mark (phbsplHuntersMar) has three activities: the cast ("Mark Creature"), "Move Mark" (Bonus Action, no slot) and the bonus damage:
// only the cast offers Hunter's Rime and Frozen Haunt, so moving the mark does not grant Temporary Hit Points again.
const MARK_CAST = "vxr2JKuQ3jyMDTwb";

const BLADESONG_INVOKE = "ZRx69wF5iJCuT7TG";

const SHIELDING_APPLY = "FhUfg55W7NaY6q2y";

const CROWN_ACTIVATE = "U8zLPuy0ACVK5AHc";

export const HEROES_OF_FAERUN_F8_A = Object.freeze({
  // Spellfire, Crown of Spellfire: using Innate Sorcery, the Sorcerer may alter it: for as long as that Innate Sorcery lasts, the feature's own
  // enchantment (Fly Speed 60 feet through its rider effect) is on: offered after Innate Sorcery (a use per Long Rest, or the "Recover Use"
  // activity for 5 sorcery points, by hand), and it ends with Innate Sorcery (`endsWhen.with`, shared with Frozen Haunt).
  // PARTIEL: Burning Life Force (spend Hit Point Dice to reduce an attack's damage, once per turn) and Spell Avoidance (half damage on a
  // save, none on a success, against a spell or magical effect) are the data's rider activities: used by hand, not automated (the Core has
  // no reduction paid in Hit Dice, and the activities come as copies with new ids when the enchantment is applied).
  "crown-of-spellfire": {
    afterItem: { items: ["innate-sorcery"], offers: { [CROWN_ACTIVATE]: "self" } },
    endsWhen: { with: "innate-sorcery" }
  },

  // Oath of the Noble Genies, Aura of Elemental Shielding: the Paladin chooses acid, cold, fire, lightning or thunder; he and his allies in his
  // Aura of Protection have Resistance to that type (the radius is Aura of Protection's, the Paladin included). Out of combat the type is
  // chosen by using the feature's activity; in combat it can only be changed at the start of his turn, "Keep" first (`chosenResistance`,
  // runtime/areas/chosen-resistance.mjs). Until a type is chosen there is no aura. The data's five effects are not used.
  "aura-of-elemental-shielding": {
    aura: { includeSelf: true, affects: "ally", radiusFormula: "@scale.paladin.aura", radius: 10, units: "ft",
      chosenResistance: { types: ["acid", "cold", "fire", "lightning", "thunder"], activity: SHIELDING_APPLY } }
  },

  // Bladesinger, Bladesong: a Bonus Action, not in armor or with a Shield (refused, forceable: `usageLimits.noArmor`); it ends when the
  // Wizard is Incapacitated, dons armor or a Shield, or attacks with a weapon in two hands (`endsWhen`); one use comes back
  // when Arcane Recovery recovers slots (`regainOnSlotRecovery`). Dismissing it takes no action: the GM or the player removes the effect (dnd5e).
  // Bladework: Intelligence for weapon attacks and damage, automatic and only when it is the higher (the project owner's reading, 2026-12-21):
  // the module's enchantment forces it, so `weaponAbilityIfHigher` offers it next to the weapon's own abilities instead (the highest modifier
  // is used). Focus (Intelligence added to Concentration saves) is the effect's own `max(0, Int mod)`: never lower than nothing, kept as it is.
  "bladesong": {
    weaponAbilityIfHigher: "int",
    usageLimits: { [BLADESONG_INVOKE]: { noArmor: true } },
    endsWhen: { armor: "any", shield: true, twoHanded: true, incapacitated: "bearer" },
    regainOnSlotRecovery: 1
  },

  // Scion of the Three, Bloodthirst: a hostile creature the Rogue sees within 30 feet (9 m) takes damage and is Bloodied after it (0 Hit Points
  // counts), not killed outright (moment `seesBloodied`, at every wound): the Reaction window; accepted, the Rogue teleports to an unoccupied
  // space he sees within 5 feet of that enemy (`teleport.destination`, the creature that triggered it), then may make a melee attack: the weapon
  // question, the enemy first (`choose`; any creature within reach can be picked: reading A of the sheet). One use per Long Rest.
  "bloodthirst": {
    triggers: [{ on: "seesBloodied", if: { "source.nearSelf": { distance: 30, units: "ft" } },
      do: [{ type: "use", activity: BLOOD_TELEPORT, target: "source" }, { type: "use", target: "source", weapon: true, choose: true }] }],
    teleport: { activity: BLOOD_TELEPORT, destination: { near: "creature", within: 5, units: "ft", trigger: true } },
    // Aura of Malevolence: the list of creatures within 10 feet of the Rogue (the activity is on this item in the data).
    pickTargets: { activities: [MALEVOLENCE], radius: 10, units: "ft" }
  },

  // Scion of the Three, Aura of Malevolence (Rogue 13): when Bloodthirst teleports him, creatures of his choice within 10 feet of the space
  // he arrives in take his Intelligence modifier in damage, of the type of the Resistance chosen with Dread Allegiance, ignoring Resistance.
  // The data (2.1.1) already holds the formula (`@abilities.int.mod`, read in the pack: no dataFix needed) and offers the three types
  // (necrotic, poison, psychic). PARTIEL: the type is NOT forced to the Dread Allegiance Resistance (the Core has no key that sets a damage type
  // from another feature's choice): dnd5e's own damage-type choice shows on the roll, the player picks the type of his allegiance.
  // The space he LEFT is not offered either (the list of creatures is centred on the caster; the GM applies it by hand).
  "aura-of-malevolence": {
    afterTeleport: { spells: ["bloodthirst"], options: [{ activity: MALEVOLENCE, item: "bloodthirst", around: "arrival", pick: true }] }
  },

  // Winter Walker, Hunter's Rime: when the Ranger casts Hunter's Mark he gains 1d10 + his Ranger levels Temporary Hit Points, with no question
  // (nothing in the text is a choice). The data gives them to two creatures (the Ranger and the marked one) and places a "rimed" mark of its
  // own, which the Core does not read: the activity is fixed to the Ranger alone and loses that effect (the mark is the spell's, moved with it).
  // The marked creature can't take the Disengage action (`noDisengage`: a creature bearing a Hunter's Mark effect of this Ranger).
  "hunters-rime": {
    afterItem: { items: ["hunters-mark"], used: [MARK_CAST], ask: false, offers: { [RIME_HEAL]: "self" } },
    noDisengage: { mark: "hunters-mark" },
    dataFixes: [
      { path: `system.activities.${RIME_HEAL}.effects`, from: [{ _id: RIMED_MARK }], value: [] },
      { path: `system.activities.${RIME_HEAL}.target.affects.type`, from: "creature", value: "self" },
      { path: `system.activities.${RIME_HEAL}.target.affects.count`, from: "2", value: "" },
      { path: `system.activities.${RIME_HEAL}.target.affects.special`, from: "self and Hunter's Mark Target", value: "" }
    ]
  },

  // Winter Walker, Frozen Haunt: when the Ranger casts Hunter's Mark he may take the spectral form until the spell ends. The form is the
  // feature's own enchantment (the Core activates it on the item, like Wrath of the Wild); its riders are the Frozen Soul effect (the
  // immunities) and the Frozen Soul activity, copied under a new id when the form is taken (`emanation` follows the copy). The 2d4 cold
  // hits the creatures he chooses within 15 feet when he takes the form and at the start of each of his turns. The form ends with the spell
  // (`endsWhen.with`). A use per Long Rest; none left: the offer is the level 4+ slot ("Expend Slot", reading A of the sheet), whose activity
  // the data writes as an Action where the text says no action. PARTIEL: moving through creatures and objects, the 1d10 force at the end of
  // the turn inside one and the shunt out of it when the form ends stay with the GM (no mechanism for it in the Core).
  "frozen-haunt": {
    afterItem: { items: ["hunters-mark"], used: [MARK_CAST], offers: { [HAUNT_ADOPT]: "self", [HAUNT_SLOT]: "self" } },
    emanation: { on: "ownTurnStart", affects: "choice", activity: HAUNT_SOUL, radius: 15, units: "ft", whileActive: true, atStart: true },
    endsWhen: { with: "hunters-mark" },
    dataFixes: [{ path: `system.activities.${HAUNT_SLOT}.activation.type`, from: "action", value: "special" }]
  }
});
