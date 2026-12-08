/**
 * L'Ensorceleur du Manuel des joueurs 2024 (SPEC §32), module premium `dnd-players-handbook` 2.2.0 (pack `classes`, items `phbscr…`,
 * options de Métamagie `phbmmo…`).
 *
 * Ce que dnd5e fait déjà seul : Réserve arcanique (points et conversions), Résistance draconique, Ailes draconiques, Révélation
 * charnelle, Sorcellerie innée (+1 au DD : l'effet), Restauration ensorcelée, les dépenses de points des options de Métamagie.
 */

/** Une option de Métamagie : son activité retient le genre pour le prochain sort (runtime/characters/metamagic.mjs). */
const meta = (activity, kind) => ({ metamagic: { activity, kind } });

/** Affinité élémentaire : « un type choisi » — celui de la Résistance que l'aptitude a donnée. */
// §438 : pas quand l'acteur a l'aptitude du Manuel 3.0.0 pour ce type (`elemental-affinity-<type>`) : son effet ajoute déjà le Charisme.
// #291 (§569): "to one damage roll of that spell" — once per cast, not on every ray of Scorching Ray (`oncePerCast`).
const affinity = type => ({ on: "preDamageRoll", oncePerCast: true, if: { "activity.isSpell": true, "activity.dealsType": type, "source.resists": type,
    not: { "source.hasFeature": `elemental-affinity-${type}` } },
  do: [{ type: "damage", formula: "@abilities.cha.mod", damageType: type }] });

/** The damage types Elemental Affinity offers. */
const AFFINITY_TYPES = ["acid", "cold", "fire", "lightning", "poison"];

/** Sort transmuté : les six types qui s'échangent. */
const TRANSMUTABLE = ["acid", "cold", "fire", "lightning", "poison", "thunder"];

export const SORCERER = Object.freeze({
  // Sort renforcé (Métamagie) — « quand vous lancez les dégâts d'un sort, 1 point de sorcellerie pour relancer jusqu'à votre
  // modificateur de Charisme de dés de dégâts (au moins un) ; les nouveaux jets comptent » : proposé après le jet, sur les dés bas.
  // Il se cumule avec une autre option de Métamagie du même sort : rien ne l'en empêche ici non plus.
  "empowered-spell": { spellDamageRerolls: { activity: "NkEwJOEFigqsdbZy", count: "max(1, @abilities.cha.mod)" } },
  // C12-h : Révélation charnelle (Aberrant 14), Envol scintillant — « une Vitesse de vol égale à votre Vitesse » (la donnée : le double).
  "revelation-in-flesh": { effectChanges: { CxuVthyUWdT2ARMn: [{ key: "system.attributes.movement.fly", type: "upgrade", value: "@walk", replace: true }] } },
  // §124 : Bastion de la loi (Magie de l'horloge) — « vous ou une autre créature que vous voyez à 9 m ou moins » ; « personnelle »
  // dans les données du Manuel des joueurs.
  "bastion-of-law": { ranges: { DucJ5vspZD8Yv0gi: { value: 30, units: "ft" } } },
  // Sorcellerie innée : « l'Avantage aux jets d'attaque des sorts d'Ensorceleur que vous lancez » (le DD : l'effet de l'item).
  "innate-sorcery": { triggers: [{ on: "preAttackRoll", if: { "source.hasEffect": "innate-sorcery", "activity.classSpell": "sorcerer" },
    do: [{ type: "advantage" }] }] },
  // Métamagie.
  "quickened-spell": meta("leFbHb9SZwDix2TU", "quickened"),
  "careful-spell": meta("jD3THRjOL2ILRYuM", "careful"),
  "heightened-spell": meta("uHwIuPfMDD9sxVa9", "heightened"),
  "distant-spell": meta("WMoNZCe0IyHlRLM4", "distant"),
  "subtle-spell": meta("9jWUnfRzs0TqKWC2", "subtle"),
  // §296 : Cavalcade mécanique (Sorcellerie mécanique 18) — « 100 PV répartis entre des créatures de votre choix dans le cube » (cube de
  // 9 m depuis vous : la liste à 9 m) ; la réserve partagée.
  "clockwork-cavalcade": { pickTargets: { activities: ["hcsPW0N4FkiDoaIy", "gVIgwimuEujzofWA"], radius: 30, units: "ft", self: true, check: "allies" },
    healPool: { activities: ["hcsPW0N4FkiDoaIy", "gVIgwimuEujzofWA"], choose: true } },
  // §296 : Sort jumeau — « le niveau effectif du sort augmente de 1 » : une cible de plus à la visée de groupe (ui/pointer.mjs).
  // Sorcellerie incarnée (niveau 7) — « tant que votre Sorcellerie innée est active, jusqu'à deux options de Métamagie sur chaque
  // sort » (une seule sinon : la règle de la Métamagie) ; la Sorcellerie innée rendue pour 2 points reste l'activité de l'item.
  "sorcery-incarnate": { metamagicRules: { whileEffect: "innate-sorcery", limit: 2 } },
  // Apothéose arcanique (niveau 20) — « tant que votre Sorcellerie innée est active, une option de Métamagie à chacun de vos tours
  // sans dépenser de points de sorcellerie ».
  "arcane-apotheosis": { metamagicRules: { whileEffect: "innate-sorcery", freePerTurn: true } },
  "twinned-spell": meta("WsG9JmGU7gRGiTRq", "twinned"),
  // Sort chercheur (SRD 5.2) : « si vous faites un jet d'attaque pour un sort et ratez, vous pouvez dépenser 1 point de sorcellerie
  // pour relancer le d20, et devez utiliser le nouveau jet ». Proposé après le jet raté (il n'est pas choisi au lancement, et vaut
  // même si une autre option de Métamagie a servi) ; l'activité de l'item paie le point.
  "seeking-spell": { rollBonus: { activity: "vudKvHh2PbAiDXSE", on: ["attack"], reroll: {}, spellAttack: true } },
  // Sort étendu (Métamagie) — « un sort d'au moins 1 minute : sa durée doublée, 24 heures au plus ; s'il demande la Concentration,
  // l'Avantage aux sauvegardes pour la maintenir » (runtime/spells/cantrips.mjs à la pose des effets, runtime/characters/feats.mjs au jet).
  "extended-spell": meta("WGQHGHweOlSpZDHp", "extended"),
  // Sort transmuté (SRD 5.2) : « quand vous lancez un sort qui inflige un type de dégâts de la liste — acide, froid, feu, foudre,
  // poison, tonnerre —, vous pouvez dépenser 1 point de sorcellerie pour changer ce type en l'un des autres de la liste ». Les
  // autres types sont proposés avec celui du sort, avant le jet de dégâts ; en choisir un paie le point (l'activité de l'item).
  "transmuted-spell": { spellDamageTypes: { types: TRANSMUTABLE, from: TRANSMUTABLE, cost: "FT1V43gRA47fCA51" } },
  // Affinité élémentaire (Draconique 6) : « + votre modificateur de Charisme à un jet de dégâts » d'un sort du type choisi.
  "elemental-affinity": { triggers: AFFINITY_TYPES.map(affinity) },
  // #291 (§569): the Player's Handbook 3.0.0 gives one feature per type (`elemental-affinity-fire`…) whose effect adds the Charisma
  // modifier through a dnd5e rule bonus, to every damage roll of that type: the engine keeps it to one damage roll per cast.
  ...Object.fromEntries(AFFINITY_TYPES.map(type => [`elemental-affinity-${type}`, { oncePerCastRules: true }])),
  // Défenses psychiques (Aberrante 6) : Avantage aux sauvegardes contre Charmé et Effrayé.
  "psychic-defenses": { saveAdvantage: ["charmed", "frightened"] }
});
