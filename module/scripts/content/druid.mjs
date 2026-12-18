/**
 * Le Druide du Manuel des joueurs 2024 (SPEC §30), module premium `dnd-players-handbook` 2.2.0 (pack `classes`, items `phbdrd…`).
 * Déjà là : Forme sauvage (§19.x, runtime/characters/wildshape.mjs), Compagnon sauvage, Regain sauvage.
 *
 * Ce que dnd5e fait déjà seul : Formes du cercle (transformation), Formes du cercle améliorées (sauvegardes de Constitution),
 * Protégé de dame Nature, Plénitude stellaire, Enfant de la tempête, Affinité aquatique (effets), Forme stellaire (Archer, Calice,
 * Dragon : activités et effets), Aval de la terre (sauvegarde et soin), Archidruide.
 */

/** Attaques primitives : « un jet d'attaque avec une arme ou une attaque de Bête sous Forme sauvage ». */
const primalHit = { any: [{ "activity.isWeapon": true }, { "source.wildShaped": true, "activity.isAttack": true }] };
/**
 * Attaque primitive, pas pour un druide qui a reçu l'option Incantation puissante (item du Manuel ; relevé des trous, 2026-10-22) — §431 :
 * sous l'identifiant du Manuel et du SRD de dnd5e 6.0 ou sous celui du SRD 6.1 (`potent-spellcasting`, partagé avec le Clerc : celui du
 * Druide seulement).
 */
const POTENT_IDS = ["elemental-fury-potent-spellcasting", "potent-spellcasting"];
const potentOption = { any: [{ "source.hasFeature": POTENT_IDS[0] }, { "source.hasClassFeature": { id: POTENT_IDS[1], class: "druid" } }] };
// Core#358: "you can" — an optional part (ask), on the druid's own turn, its type chosen when hitting (fire first, the type used with
// no answer).
const primalStrike = (formula, improved) => ({ on: "preDamageRoll", oncePerTurn: true, ask: true,
  if: { all: [primalHit, { "source.onOwnTurn": true }, { not: potentOption },
    improved ? { "source.hasFeature": "improved-elemental-fury" } : { not: { "source.hasFeature": "improved-elemental-fury" } }] },
  do: [{ type: "damage", formula, damageType: ["fire", "cold", "lightning", "thunder"] }] });

/**
 * Incantation puissante, l'autre option de Fureur élémentaire : « ajoutez votre modificateur de Sagesse aux dégâts de tout sort
 * mineur de Druide ». L'avancement du Druide ne donne que « Fureur élémentaire » (Attaques primitives par défaut) ; le Manuel a un item
 * par option (« Elemental Fury: Potent Spellcasting », `elemental-fury-potent-spellcasting`) : posé sur la fiche, il porte la règle et
 * retire l'Attaque primitive. Même règle pour le Clerc (relevé des trous, 2026-10-22 — avant, il fallait la surcouche du monde, et l'Attaque restait).
 * §431 : l'item du SRD de dnd5e 6.1 (`potent-spellcasting`) porte lui-même un effet qui ajoute la Sagesse aux sorts mineurs de sa classe
 * (changement `damage` / `dnd5e.bonus`, condition `item.classIdentifier`) : aucune entrée sous ce nom, sinon le bonus compterait deux fois.
 */
export const potentSpellcasting = cls => ({ triggers: [{ on: "preDamageRoll", if: { "activity.cantripOf": cls },
  do: [{ type: "damage", formula: "@abilities.wis.mod", damageType: "weapon" }] }] });

/** Courroux des mers (Mers 3) : sur une sauvegarde ratée, outre les dégâts de froid, une cible de taille G au plus est poussée de
 * 4,50 m en s'éloignant du druide. Enfant de la tempête (Mers 14) reprend la même sauvegarde (son activité). */
const seaPush = { triggers: [{ on: "failedSave", if: { "target.sizeAtMost": "lg" }, do: [{ type: "move", mode: "push", distance: 15, units: "ft" }] }] };

export const DRUID = Object.freeze({
  // Archidruide (niveau 20), Forme sauvage persistante — « quand vous jouez l'initiative et n'avez plus d'utilisation de Forme
  // sauvage, vous en regagnez une » : comme l'Inspiration supérieure, sans rien demander. L'autre moitié (Magicien de la nature :
  // des utilisations converties en emplacement de sort) reste l'activité de l'item.
  "archdruid": { regainOnInitiative: { item: "wild-shape", upTo: 1 } },
  // C12-c : Formes du cercle améliorées (Lune 6) — « sous une Forme sauvage, ajoutez votre modificateur de Sagesse à vos sauvegardes de
  // Constitution » : l'effet de la donnée, éteint, n'est allumé que sous la Forme sauvage.
  "improved-circle-forms": { effectWhile: { yvjaO9R5qoRxtDKY: { if: { wildShaped: true } } } },
  // §601: Full of Stars (Stars 14) needs no entry since the Player's Handbook 3.0.0: its resistances are changes of the "Starry Form"
  // effect of starry-form, conditioned on `classes.druid.levels >= 14` in the data.
  // Présage cosmique (Astres 6) : en Réaction, face au Test d20 d'une créature visible à 9 m ou moins, le druide lance un d6 et
  // le soustrait (Péril, contre le jet d'attaque d'un ennemi, §34) ou ajoutez-le (Fortune, au jet
  // d'attaque d'un allié, §36). La fiche ne garde pas le présage du jour (pair ou impair) : chaque fenêtre propose l'activité qui
  // lui convient, au joueur de ne prendre que la sienne. Les tests autres qu'une attaque restent au joueur.
  "cosmic-omen": { triggers: [
    { on: "enemyAttacks", if: { "source.nearSelf": { distance: 30, units: "ft" }, "self.seesSource": true },
      do: [{ type: "use", activity: "RUVw6UxNL4FIdDrJ" }, { type: "penalty", formula: "1d6" }] },
    { on: "allyAttacks", if: { "source.nearSelf": { distance: 30, units: "ft" }, "self.seesSource": true },
      do: [{ type: "use", activity: "nu3AqVu9lyqeFwr3" }, { type: "bonus", formula: "1d6" }] }
  ] },
  // §300 : « choisissez une autre créature que vous voyez dans l'émanation » — une seule, à la manifestation comme au tour suivant.
  // §438 : le rayon (1,50 m, 3 m au niveau 6) lu sur le niveau de Druide — l'échelle `@scale.sea.wrath-range` a disparu du Manuel 3.0.0.
  // §438 suite : Manuel 3.0.0 — « Manifest Ocean Spray » (`nNTY…`) est utilitaire (émanation, Tempétueux) et la sauvegarde est la sœur
  // `9U9A…` : la liste s'ouvre aussitôt après la manifestation, autour du druide, et la sauvegarde part sans seconde action Bonus
  // (`after`, décision de l'utilisateur du 2026-11-14 : « quand vous manifestez l'émanation »). Niveau 14 (« Another », `ituof…`, ex-Don
  // océanique) : l'émanation (3 m) autour d'une autre créature, qui porte l'effet de l'item — la liste s'ouvre autour d'elle, et aux tours
  // suivants la sauvegarde propose les créatures autour du druide ET de qui porte l'effet (`bearers`). Forme 2.2.0 : `nNTY…` est la
  // sauvegarde elle-même (liste avant l'utilisation, rien d'enchaîné).
  "wrath-of-the-sea": { ...seaPush, pickTargets: { activities: ["nNTYj4vqURV4Dhjt", "9U9AoJYvcrCQtIMm"], radius: "5 + 5 * min(1, floor(@classes.druid.levels / 6))", units: "ft", max: 1, check: "enemies",
    after: { nNTYj4vqURV4Dhjt: { activity: "9U9AoJYvcrCQtIMm", around: "self" }, ituofBRxXKLI7wNW: { activity: "9U9AoJYvcrCQtIMm", around: "targets" } },
    bearers: { radius: 10, units: "ft" } } },
  // §295 : Protégé de dame Nature (Cercle de la terre 10) — « immunité à l'état Empoisonné » ; la donnée ne porte que les Résistances.
  "natures-ward": { grantsConditionImmunities: ["poisoned"] },
  // Ressourcement (Cercle de la terre 6, SRD 5.2) : « à la fin d'un Repos court, des emplacements dépensés dont la somme des
  // niveaux ne dépasse pas la moitié de votre niveau de Druide (arrondie au supérieur), aucun du 6e niveau ou plus ; une fois par
  // Repos long ». L'activité « Recover Spell Slots » de la donnée ne fait que compter son utilisation : c'est elle qui est
  // dépensée.
  "natural-recovery": { slotRecovery: { class: "druid", maxLevel: 5, activity: "u0UF6WePUutyp6e6" } },
  // §601: Stormborn (Sea 14) needs no entry since the Player's Handbook 3.0.0: its effect and the "Another" activity are on
  // wrath-of-the-sea, covered above.
  // Elemental Fury (level 7), Primal Strike option: once on each of the druid's turns, 1d8 cold, fire, lightning or thunder, offered and
  // typed by the druid (Core#358); 2d8 with Improved Elemental Fury (level 15).
  "elemental-fury": { triggers: [primalStrike("1d8", false), primalStrike("2d8", true)] },
  "elemental-fury-potent-spellcasting": potentSpellcasting("druid"),
  // §236 : Fureur élémentaire améliorée (niveau 15) — l'Attaque primitive passe à 2d8 (« elemental-fury ») ; Incantation puissante : « un
  // sort mineur de Druide d'une portée d'au moins 3 m porte 90 m plus loin » (adapter/turn/turn.mjs, `rangeOf`).
  "improved-elemental-fury": { cantripRange: { class: "druid", add: { value: 300, units: "ft" }, requires: POTENT_IDS } },
  // Forme lunaire (Lune 10), Radiance lunaire améliorée : un coup porté sous Forme sauvage ajoute 2d10 radiants, au plus une
  // fois par tour.
  "lunar-form": { triggers: [{ on: "preDamageRoll", oncePerTurn: true, if: { "source.wildShaped": true, "activity.isAttack": true },
    do: [{ type: "damage", formula: "2d10", damageType: "radiant" }] }] },
  // Foulée sélène (Lune 6) : téléportation de 9 m au plus, puis Avantage à la prochaine attaque du druide dans ce même tour —
  // la destination se choisit aussitôt (§16.10) ; la trace posée sur le druide porte l'Avantage, consommé.
  "moonlight-step": {
    teleport: { distance: 30, units: "ft", activity: "dnd5eactivity000" },
    // L'effet de l'item (« suivre l'Avantage ») est désactivé et l'activité vise une case : le moteur pose sa trace sur le druide,
    // comme la Visée stable (§20).
    trace: { activity: "dnd5eactivity000", show: true },
    triggers: [
      { on: "preAttackRoll", via: "effect", if: { "source.hasEffect": "moonlight-step" }, do: [{ type: "advantage" }, { type: "consume", side: "source" }] },
      { on: "endOfTurn", via: "effect", do: [{ type: "remove", currentTurn: true }] }   // "before the end of this turn", like Steady Aim (#351)
    ]
  }
});
