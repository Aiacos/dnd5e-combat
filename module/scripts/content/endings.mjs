/**
 * §258 : fins génériques (`endsWhen`, core/effects/endings.mjs), par identifiant dnd5e — relevées par l'audit CAT / CPR du 2026-10-28.
 */

const NOBODY = { unaffected: "failedSave" };

/** §265 : les effets « Banni » qui transportent leur porteur dans un demi-plan (PHB 2.2.0). */
export const BANISHES = Object.freeze({
  "banishment": ["nwne4bDtD4pSWWPM"],
  "banishing-smite": ["dAnHnTaGvsiN1WzK"]
});

/** §268 : « la cible ne peut être Charmée, Effrayée ni possédée par elles » (Protection contre le Mal et le Bien). */
export const WARDS_CONDITIONS = Object.freeze({
  "protection-from-evil-and-good": { types: ["aberration", "celestial", "elemental", "fey", "fiend", "undead"], statuses: ["charmed", "frightened"] },
  // Cercle magique (SRD 5.2) : « les cibles situées dans le Cylindre ne peuvent pas être […] Charmées ou Effrayées par la
  // créature ».
  "magic-circle": { types: ["celestial", "elemental", "fey", "fiend", "undead"], statuses: ["charmed", "frightened"] }
});

export const ENDS_WHEN = Object.freeze({
  // « Le sort prend fin plus tôt si la cible enfile une armure. »
  "mage-armor": { armor: "any" },
  // Rage (PHB 2024) : « elle prend fin plus tôt si vous enfilez une armure lourde ».
  "rage": { armor: "heavy" },
  // Warding Bond (SRD 5.2): "The spell ends if you drop to 0 Hit Points or if you and the target become separated by more than
  // 60 feet" — the caster only: a warded creature at 0 HP stays warded (issue #150).
  "warding-bond": { apart: { distance: 60, units: "ft" }, zeroHp: "caster", spell: true },
  // Duel forcé : « le sort prend fin si vous effectuez un jet d'attaque contre une créature autre que la cible, si vous lancez un sort
  // sur un ennemi autre que la cible, si un de vos alliés inflige des dégâts à la cible ou si vous terminez votre tour à plus de 9 m
  // d'elle » (§270 pour les trois premières).
  "compelled-duel": { apart: { distance: 30, units: "ft", at: "casterTurnEnd" }, casterTargetsOther: true, allyDamages: true, spell: true, ...NOBODY },
  // Sorts de concentration qui n'ont d'effet que sur une sauvegarde ratée : si toutes les cibles réussissent, la concentration n'a
  // plus rien à tenir (réglage `endUnaffected`).
  "banishment": NOBODY,
  "bestow-curse": NOBODY,
  "compulsion": NOBODY,
  "confusion": NOBODY,
  "crown-of-madness": NOBODY,
  "dominate-beast": NOBODY,
  "dominate-person": NOBODY,
  "dominate-monster": NOBODY,
  "enlarge-reduce": NOBODY,
  "fear": NOBODY,
  "hideous-laughter": NOBODY,
  "tashas-hideous-laughter": NOBODY,
  "hold-monster": NOBODY,
  "hold-person": NOBODY,
  "hypnotic-pattern": NOBODY,
  "phantasmal-killer": NOBODY,
  "polymorph": NOBODY,
  "slow": NOBODY,
  "sleep": NOBODY
});
