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

export const HEROES_OF_FAERUN_F8_A = Object.freeze({
  // Winter Walker, Hunter's Rime: when the Ranger casts Hunter's Mark he gains 1d10 + his Ranger levels Temporary Hit Points, with no question
  // (nothing in the text is a choice). The data gives them to two creatures (the Ranger and the marked one) and places a "rimed" mark of its
  // own, which the Core does not read: the activity is fixed to the Ranger alone and loses that effect (the mark is the spell's, moved with it).
  // The marked creature can't take the Disengage action (`noDisengage`: a creature bearing a Hunter's Mark effect of this Ranger).
  "hunters-rime": {
    afterItem: { items: ["hunters-mark"], ask: false, offers: { [RIME_HEAL]: "self" } },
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
    afterItem: { items: ["hunters-mark"], offers: { [HAUNT_ADOPT]: "self", [HAUNT_SLOT]: "self" } },
    emanation: { on: "ownTurnStart", affects: "choice", activity: HAUNT_SOUL, radius: 15, units: "ft", whileActive: true, atStart: true },
    endsWhen: { with: "hunters-mark" },
    dataFixes: [{ path: `system.activities.${HAUNT_SLOT}.activation.type`, from: "action", value: "special" }]
  }
});
