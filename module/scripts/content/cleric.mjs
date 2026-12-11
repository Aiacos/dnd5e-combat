/**
 * Le Clerc du Manuel des joueurs 2024 (SPEC §27), module premium `dnd-players-handbook` 2.2.0 (pack `classes`, items `phbclc…`).
 * Déjà là : Renvoi des morts-vivants et Calcination (§16, content/targets.mjs, triggers.mjs), Invocation de duplicata (§16,
 * summons.mjs), Domaine de la Tombe (Ravenloft, §19.9).
 *
 * Ce que dnd5e fait déjà seul : Étincelle divine (soins ou sauvegarde), Radiance de l'aube (sauvegarde en émanation), Survivance
 * (soin — le plafond « la moitié de ses PV » reste au MJ), Voile de la nature… et les utilisations de Conduit divin.
 */

import { potentSpellcasting } from "./druid.mjs";

/**
 * Impact divin : « une fois à chacun de vos tours, quand vous touchez une créature par un jet d'attaque avec une arme ». Pas pour un clerc
 * qui a reçu l'option Incantation puissante (item du Manuel ; relevé des trous, 2026-10-22) — §431 : sous l'identifiant du Manuel et du
 * SRD de dnd5e 6.0 (`blessed-strikes-potent-spellcasting`) ou sous celui du SRD 6.1 (`potent-spellcasting`, partagé avec le Druide : celui
 * du Clerc seulement).
 */
const potentOption = { any: [{ "source.hasFeature": "blessed-strikes-potent-spellcasting" },
  { "source.hasClassFeature": { id: "potent-spellcasting", class: "cleric" } }] };
// Core#358: "you can" — an optional part (ask), on the cleric's own turn, its type chosen (radiant first, the type used with no answer).
const divineStrike = (formula, improved) => ({ on: "preDamageRoll", oncePerTurn: true, ask: true,
  if: { all: [{ "activity.isWeapon": true }, { "source.onOwnTurn": true }, { not: potentOption },
    improved ? { "source.hasFeature": "improved-blessed-strikes" } : { not: { "source.hasFeature": "improved-blessed-strikes" } }] },
  do: [{ type: "damage", formula, damageType: ["radiant", "necrotic"] }] });

/**
 * Incantation puissante, l'autre option d'Impacts bénis : « ajoutez votre modificateur de Sagesse aux dégâts de tout sort mineur de
 * Clerc ». L'avancement du Clerc ne donne que « Impacts bénis » (Impact divin par défaut) ; l'item d'option du Manuel (« Blessed
 * Strikes: Potent Spellcasting », `blessed-strikes-potent-spellcasting`) posé sur la fiche porte la règle et retire l'Impact divin.
 * §431 : l'item du SRD de dnd5e 6.1 (`potent-spellcasting`) porte lui-même un effet qui ajoute la Sagesse aux sorts mineurs de Clerc
 * (changement `damage` / `dnd5e.bonus`, condition `item.classIdentifier`) : aucune entrée sous ce nom, sinon le bonus compterait deux fois.
 */

/** §293 : Calcination des morts-vivants (`phbclcSearUndead`), son activité « Channel Divinity: Turn Undead » (Manuel, SRD de dnd5e 6.0). */
const SEAR_UNDEAD = "fW3U8L8Ca9a6O9Wx";
/**
 * §431 : dans le SRD de dnd5e 6.1, l'item Calcination n'a plus d'activité ; c'est le Conduit divin (`channel-divinity-cleric`) qui porte
 * « Sear Undead » (sauvegarde, même effet « Turned » que le Renvoi, plus les dégâts radiants), visible au niveau 5 du Clerc.
 */
const SEAR_UNDEAD_61 = "rprxorXdFoHbRERZ";
/**
 * §293 : l'activité « Turn Undead » du Conduit divin (`phbclcChannelDiv`) — §431 : et « Sear Undead » du SRD 6.1, sur le même item. La
 * Calcination proposée à la place du Renvoi : l'activité de l'item Calcination (ancienne forme), sinon celle du Conduit divin si le clerc
 * a l'item Calcination (niveau 5).
 */
const TURN_UNDEAD = Object.freeze({ activities: ["aOptL5pMaj3WtR8S", SEAR_UNDEAD_61], radius: 30, units: "ft",
  upgrade: [{ item: "sear-undead", activity: SEAR_UNDEAD }, { item: "channel-divinity-cleric", activity: SEAR_UNDEAD_61, requires: "sear-undead" }] });

export const CLERIC = Object.freeze({
  // Intervention divine (niveau 10) — « par une action Magie, un sort de clerc de niveau 5 ou moins qui ne se lance pas par une
  // Réaction, lancé dans la même action sans emplacement ni composantes matérielles ; une fois par Repos long ». L'activité de
  // l'item (l'action, l'utilisation) retient le lancement : le sort suivant qui convient part sans emplacement ni coût d'action.
  // L'Intervention divine supérieure (Souhait) garde sa propre activité de lancement.
  "divine-intervention": { freeCast: { activity: "dnd5eactivity000", maxLevel: 5, class: "cleric" } },
  // Éclat protecteur (Lumière 3) : en Réaction, le clerc donne le Désavantage au jet d'attaque d'une créature qu'il voit à 9 m ou
  // moins — contre lui ou un allié (§34 : fenêtre avant le jet). Les PV temporaires de l'Éclat
  // protecteur amélioré restent au joueur.
  // C12-j : Éclat protecteur amélioré (Lumière 6) — « vous regagnez toutes les utilisations d'Éclat protecteur après un Repos court ou long ».
  "improved-warding-flare": { regainOnShortRest: ["warding-flare"] },
  "warding-flare": { triggers: [{ on: "enemyAttacks", if: { "source.nearSelf": { distance: 30, units: "ft" }, "self.seesSource": true },
    do: [{ type: "use", activity: "dnd5eactivity000" }, { type: "disadvantage" }] },
    // §438 : Manuel 3.0.0 — à partir du niveau 6, l'Éclat est l'activité `6V4FAVqgjzctbpoC` (les PV temporaires d'Éclat amélioré en
    // plus) et `dnd5eactivity000` est cachée : seule l'activité visible à ce niveau est proposée (adapter/engine/level-gate.mjs, `levelHidden`).
    { on: "enemyAttacks", if: { "source.nearSelf": { distance: 30, units: "ft" }, "self.seesSource": true },
      do: [{ type: "use", activity: "6V4FAVqgjzctbpoC" }, { type: "disadvantage" }] }] },
  // Blessed Strikes (level 7), Divine Strike option: 1d8 necrotic or radiant, offered and typed by the cleric (Core#358); 2d8 with
  // Improved Blessed Strikes (level 14).
  // Frappes bénies améliorées (niveau 14), Incantation puissante — « quand vous lancez un sort mineur de clerc et infligez des
  // dégâts à une créature avec lui, vous pouvez donner à vous-même ou à une autre créature à 18 m ou moins des points de vie
  // temporaires égaux à deux fois votre modificateur de Sagesse ». Seulement si l'Incantation puissante est l'option choisie
  // (`requires`) ; l'autre moitié, l'Impact divin à 2d8, est dans l'entrée des Frappes bénies.
  "improved-blessed-strikes": { cantripVitality: { class: "cleric", tempHp: "2 * @abilities.wis.mod",
    range: { value: 60, units: "ft" }, requires: ["blessed-strikes-potent-spellcasting", "potent-spellcasting"] } },
  "blessed-strikes": { triggers: [divineStrike("1d8", false), divineStrike("2d8", true)] },
  "blessed-strikes-potent-spellcasting": potentSpellcasting("cleric"),   // §431 : pas `potent-spellcasting` (dnd5e 6.1 le fait seul)
  // Guérison suprême (niveau 17) : « prenez la valeur maximale pour chaque dé » d'un sort ou d'une Conduit divin qui soigne.
  "supreme-healing": { supremeHealing: true },
  // §295 : Faveur du filou (Domaine de la ruse) — « jusqu'à ce que vous terminiez un Repos long » (la donnée : un round).
  // §296 : Survivance — « 5 × niveau de Clerc PV répartis entre des créatures En sang à 9 m (vous compris), pas au-delà de la moitié de
  // leurs PV maximum » : la liste des créatures En sang, puis la réserve partagée.
  "preserve-life": { pickTargets: { activities: ["dnd5eactivity000"], radius: 30, units: "ft", self: true, check: "allies", filter: "bloodied" },
    healPool: { activities: ["dnd5eactivity000"], cap: "halfMax", choose: true } },
  "blessing-of-the-trickster": { effectDurations: { "1PrZ25K0vYo5oLtP": { seconds: 86400 } }, effectsExpire: "longRest" },
  // §236 : Avatar de la bataille (Guerre 17) — « Résistance aux dégâts contondants, perforants et tranchants » : aucun effet dans les
  // données, l'effet est tenu sur l'acteur (runtime/movement/speed-grants.mjs).
  "avatar-of-battle": { grantsResistances: ["bludgeoning", "piercing", "slashing"] },
  // Disciple de la Vie (Vie 3) : « 2 plus le niveau de l'emplacement » de plus ; Guérisseur béni (Vie 6) : autant pour le lanceur
  // quand le sort soigne une autre créature.
  "disciple-of-life": { discipleOfLife: true },
  "blessed-healer": { blessedHealer: true },
  // Prêtre de guerre (Guerre 3) : une attaque d'arme ou à mains nues de plus, au prix d'une action Bonus —
  // l'activité (action Bonus, une utilisation) ouvre une attaque gratuite, comme le Déluge de coups (§24).
  "war-priest": { flurry: { activity: "dnd5eactivity000", strikes: 1, weapons: true } },
  // Troc du filou (Duperie 6, `phbclcTricksters`) : quand l'action Bonus crée ou déplace l'illusion d'Invoquer la duplicité, le
  // clerc peut aussi prendre sa place par téléportation, l'illusion venant à la sienne (§38.2) — une entrée du menu
  // contextuel de l'illusion et du lanceur ; l'activité « Transpose » de l'item (action Bonus de suivi) n'est pas utilisée.
  "tricksters-transposition": { transpose: { summon: "invoke-duplicity" } },
  // §293 : Renvoi des morts-vivants — « chaque Mort-vivant de votre choix dans un rayon de 9 m » : la donnée ne pose ni zone ni liste
  // (portée 30 ft, cibles à cliquer une à une). Une fenêtre liste les créatures à 9 m, le joueur coche ; avec Calcination des
  // morts-vivants (niveau 5), une case la propose à la place — son activité (même sauvegarde, même effet, plus les dégâts radiants,
  // la même utilisation de Conduit divin) part alors sur les mêmes cibles, sans sa zone.
  // §299 : le renvoi « prend fin si vous avez l'état Neutralisé ou si vous mourez ».
  "channel-divinity": { pickTargets: TURN_UNDEAD, endsWhen: { incapacitated: "caster" } },
  "channel-divinity-cleric": { pickTargets: TURN_UNDEAD, endsWhen: { incapacitated: "caster" } },
  "sear-undead": { pickTargets: { activities: [SEAR_UNDEAD], radius: 30, units: "ft" }, endsWhen: { incapacitated: "caster" } }
});
