/**
 * Le Magicien du Manuel des joueurs 2024 (SPEC §28), module premium `dnd-players-handbook` 2.2.0 (pack `classes`, items `phbwzd…`).
 * Déjà là : Égide arcanique et Égide projetée de l'Abjurateur (§16.11, content/absorbs.mjs).
 *
 * Ce que dnd5e fait déjà seul : Érudition, Mémorisation de sort, Maîtrise des sorts et Sorts de prédilection (enchantements
 * « toujours préparé »), Troisième œil (effets), Créatures fantasmagoriques (convocations). §139 : Restauration magique et Savoir
 * rituel ci-dessous (dnd5e n'en fait rien : la copie du Manuel n'a qu'une activité « Récupérer » qui dépense l'utilisation).
 */

export const WIZARD = Object.freeze({
  // §652 (#346): the Bladesinger's Extra Attack (Heroes of Faerûn, level 6) — two attacks with the Attack action, and one of the
  // Wizard's cantrips with a casting time of an action may be cast in place of one of them (recognised by its source,
  // content/sources.mjs; adapter/turn/turn.mjs keeps its two attacks).
  "bladesinger-extra-attack": { spellsInAttack: { maxLevel: 0, class: "wizard" } },
  // §139 : Savoir rituel — « tout sort de votre grimoire qui a l'étiquette Rituel, même non préparé, mais seulement en rituel »
  // (runtime/characters/grimoire.mjs : hors combat, sans emplacement).
  "ritual-adept": { ritualAdept: { class: "wizard" } },
  // §139 : Restauration magique — au Repos court, des emplacements dépensés dont la somme des niveaux ne dépasse pas la moitié du
  // niveau de Magicien (arrondie au supérieur), aucun du 6e niveau ou plus ; une fois par Repos long (l'utilisation de l'item).
  "arcane-recovery": { slotRecovery: { class: "wizard", maxLevel: 5 } },
  // Façonneur de sorts (Évocateur 3) : « désignez jusqu'à 1 + le niveau du sort créatures : elles réussissent automatiquement leur
  // jet de sauvegarde et ne subissent aucun dégât » — le moteur désigne les alliés du lanceur (même disposition).
  "sculpt-spells": { sculptSpells: true },
  // Sort mineur appuyé (Évocateur 6) : « ratez votre jet d'attaque ou la cible réussit son jet de sauvegarde : la moitié des
  // dégâts, mais aucun effet supplémentaire ».
  "potent-cantrip": { potentCantrip: true },
  // Surcharge (Évocateur 14) — « un sort de magicien lancé avec un emplacement de niveau 1 à 5 qui inflige des dégâts : les dégâts
  // maximaux au tour où vous le lancez ; dès la deuxième fois avant un Repos long, 2d12 dégâts nécrotiques par niveau de
  // l'emplacement (+1d12 par niveau à chaque fois), qui ignorent la Résistance et l'Immunité ». Proposée après le jet de dégâts ;
  // le compteur est celui de l'item (ses utilisations, remises à zéro au Repos long). Un sort sans classe notée est admis.
  "overchannel": { overchannel: { class: "wizard", maxLevel: 5, die: 12 } },
  // Empowered Evocation (Evoker 10): the Intelligence modifier added to one damage roll of a Wizard spell of the Evocation school —
  // the first damage roll of the cast (`oncePerCast`, Core#358), without a question (a written exception, prive/AUTOMATISER_UN_ITEM.md).
  "empowered-evocation": { triggers: [{ on: "preDamageRoll", oncePerCast: true,
    if: { "activity.isSpell": true, "activity.school": "evo", "activity.classSpell": "wizard" },
    do: [{ type: "damage", formula: "@abilities.int.mod", damageType: "weapon" }] }] },
  // Calque illusoire (Illusionniste 10) : en Réaction, un jet d'attaque qui touchait le magicien est changé en échec —
  // l'activité « Interposer » (une utilisation par repos court).
  "illusory-self": { triggers: [{ on: "isHit", do: [{ type: "use", activity: "DEHSJ0MTQQkQ99wp" }, { type: "miss" }] }] },
  // Résistance aux sorts (Abjurateur 14) : Avantage aux sauvegardes contre la magie des sorts ; la Résistance aux dégâts des
  // sorts reste au MJ (dnd5e n'a pas de type « dégâts de sort »).
  "spell-resistance": { saveAdvantage: ["magic"] },
  // Égide projetée (Abjurateur 6, `phbwzdProjectedW`) : en Réaction, l'Égide arcanique du magicien prend sur elle les dégâts subis
  // par une créature visible à 9 m ou moins (§38) — l'activité « Project Ward » (réaction, 1 utilisation de l'égide dans les
  // données) est utilisée sans rien consommer : c'est la réserve qui paie, du montant absorbé.
  "projected-ward": { triggers: [{ on: "allyIsDamaged", if: { "target.nearSelf": { distance: 30, units: "ft" }, "self.seesTarget": true },
    do: [{ type: "use", activity: "THaODa86JJaeoWfL", consume: false }, { type: "absorb" }] }] },
  // Présage (Devin 3) : deux d20 tirés à chaque Repos long et gardés en réserve ; chacun peut tenir lieu du résultat d'un Test d20
  // du devin ou d'une créature qu'il voit, choix fait avant le jet, au plus une fois par tour (§36) — le moteur les lance au Repos long et propose de remplacer le jet
  // d'attaque ou la sauvegarde qu'il voit venir. Présage supérieur (Devin 14) : trois d20 ; le plus grand nombre l'emporte.
  "portent": { portent: { dice: 2 } },
  "greater-portent": { portent: { dice: 3 } }
});
