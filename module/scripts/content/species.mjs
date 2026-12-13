/**
 * Les espèces du Manuel des joueurs 2024 (SPEC §31), module premium `dnd-players-handbook` 2.2.0 (pack `origins`, traits
 * `phbspt…`). Déjà là : Ascendance féerique (§16.25), Saut des nuées (§16.10, content/teleports.mjs).
 *
 * Ce que dnd5e fait déjà seul, par les effets transférés des traits ou les cases « Traits spéciaux » de la feuille : Ruse gnome
 * (Avantage aux sauvegardes d'Int., Sag., Cha.), Chance (relancer un 1, `halflingLucky`), Agilité halfeline, Forte carrure,
 * Ténacité naine, Résistance naine (la résistance au poison), Résistance céleste, Vol draconique, Mains guérisseuses, Transe. Une
 * copie ancienne d'un trait peut avoir perdu son effet : la macro `tools/macros/reparer-effets-phb.js` les recopie du compendium.
 */

/** Ascendance gigante (Goliath) : les faveurs proposées au coup, une utilisation chacune. */
export const SPECIES = Object.freeze({
  // Brave (Halfelin) : « l'Avantage aux jets de sauvegarde visant à éviter l'état Effrayé ou à y mettre fin ».
  // Halfelin, Discrétion naturelle (SRD 5.2) : « vous pouvez prendre l'action Se cacher même quand vous n'êtes masqué que par une
  // créature d'au moins une taille de plus que vous » (core/vision/hide-screen.mjs).
  "naturally-stealthy": { hidesBehindLarger: true },
  "brave": { saveAdvantage: ["frightened"] },
  // Résistance naine : « l'Avantage aux jets de sauvegarde visant à éviter l'état Empoisonné ».
  "dwarven-resilience": { saveAdvantage: ["poisoned"] },
  // Acharnement (Orc) : « si vous tombez à 0 point de vie sans être tué sur le coup, vous pouvez vous retrouver à 1 point de vie ».
  "relentless-endurance": { endurance: true },
  // Poussée d'adrénaline (Orc) : « l'action Pointe par une action Bonus » (les PV temporaires : l'activité de dnd5e).
  "adrenaline-rush": { basicActions: { jN5Zo6mDXll3c4Cz: "dash" } },
  // Souffle (Drakéide) : « vous pouvez remplacer l'une de vos attaques par une expiration » — les deux activités (Cône, Ligne).
  "breath-weapon": { replacesAttack: true },
  // Forme de géant (Goliath 5) : « devenir de taille G » — l'effet de l'activité change la taille (§16.49, `resize`).
  "large-form": { resize: { QI7POclNlvX9a8VD: 1 } },
  // Ascendance gigante (Goliath) — Brûlure ignée : « 1d10 dégâts de feu supplémentaires » ; Froid mordant : « 1d6 de froid, et sa
  // Vitesse réduite de 3 m jusqu'au début de votre tour suivant » ; Renversement des coteaux : « À terre, taille G ou inférieure ».
  "fires-burn": { hitRider: { damage: "002cv19dj8WGzSl2" } },
  "frosts-chill": { hitRider: { damage: "6goWQaWLexUqgig8", effect: "YHKgdj2KIbQRBZWW" }, effectEnds: { YHKgdj2KIbQRBZWW: "casterTurnStart" } },
  "hills-tumble": { hitRider: { status: "prone", sizeAtMost: "lg" } },
  // Endurance de la pierre : « quand vous subissez des dégâts, votre Réaction : 1d12 + votre modificateur de Constitution de moins »
  // — le jet de l'activité, qui porte déjà la Constitution (« 1d12 + @abilities.con.mod » : §295, elle était comptée deux fois) ; le
  // moteur le propose quand une attaque vous touche.
  "stones-endurance": { triggers: [{ on: "isHit", do: [{ type: "use", activity: "vrWhAQ6Bj4gznxHq" }, { type: "reduce" }] }] },
  // Tonnerre des cieux : « quand vous subissez des dégâts de la part d'une créature dans un rayon de 18 m, votre Réaction : 1d8
  // dégâts de tonnerre à cette créature ».
  "storms-thunder": { triggers: [{ on: "isDamaged", if: { "target.within": { distance: 60, units: "ft" } },
    do: [{ type: "use", activity: "3eWfDnXfYJVJqT1z", target: "source" }] }] },
  // §299 : Vol draconique — « l'effet prend fin si vous avez l'état Neutralisé ».
  "draconic-flight": { endsWhen: { incapacitated: "bearer" } },
  // Celestial Revelation (Aasimar 3): while transformed, once on each of the aasimar's turns, extra damage equal to its Proficiency
  // Bonus to one target of its attack or spell — a choice (Core#358, DAM-11: ticked in advance; on an attack the hit target). The
  // book's item leaves an effect on the aasimar for Heavenly Wings only: each form puts the engine's own one-minute mark (#409,
  // `useMark`, its id the form's activity), which tells the damage type — radiant (Heavenly Wings, Inner Radiance), necrotic
  // (Necrotic Shroud). The token menu ends it.
  "celestial-revelation": { useMark: { activities: ["LP871kJdn8h4YNYZ", "FRmhsQplIdcq6U0y", "CbkwF9PTlPUvnv7Q"], duration: { value: 1, units: "minutes" } },
    triggers: [
      { on: "preDamageRoll", oncePerTurn: true, ask: true, oneTarget: true,
        if: { all: [{ any: [{ "source.hasEffect": { item: "celestial-revelation", effect: "LP871kJdn8h4YNYZ" } },
          { "source.hasEffect": { item: "celestial-revelation", effect: "FRmhsQplIdcq6U0y" } }] },
        { any: [{ "activity.isAttack": true }, { "activity.isSpell": true }] }], "source.onOwnTurn": true },
        do: [{ type: "damage", formula: "@prof", damageType: "radiant" }] },
      { on: "preDamageRoll", oncePerTurn: true, ask: true, oneTarget: true,
        if: { "source.hasEffect": { item: "celestial-revelation", effect: "CbkwF9PTlPUvnv7Q" }, "source.onOwnTurn": true,
          any: [{ "activity.isAttack": true }, { "activity.isSpell": true }] },
        do: [{ type: "damage", formula: "@prof", damageType: "necrotic" }] }],
    // §295 : Linceul nécrotique — « Effrayé jusqu'à la fin de votre prochain tour » (la donnée : une minute).
    effectEnds: { "33dHubd4zYAkSAbE": "casterTurnEnd" } }
});
