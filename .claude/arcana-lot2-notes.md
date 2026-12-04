# Arcana Unleashed — lot 2 « Déclarations sur briques existantes »

Worktree `.claude/worktrees/arcana-lots-suite`, branche `claude/arcana-lots-suite`, sur `9d52467d` (lot 1). **Rien de commité.**
Patch : `.claude/arcana-lot2.patch` (`git diff`, 5 fichiers).

## Bilan

- **42 éléments déclarés** (40 nouvelles entrées + 2 entrées du lot 1 complétées : Uncertain Footing, Power Word Pain).
- **≈ 30 parties reportées** (éléments entiers ou morceaux d'éléments déclarés), avec le lot cible ci-dessous.
- **Aucune nouvelle clé Core.** `module/scripts/content/targets.mjs` n'est pas touché : l'ajout envisagé de la Potion of
  Tirelessness à `sleep` est retiré (voir « Reportés »).
- Tests : `tests/arcana-unleashed.test.mjs` a un nouveau describe « lot 2 » : la validité, un `it` par élément (42) et la
  vérification des épingles. `tests/content.test.mjs` a sa liste d'identifiants à jour (+40). `docs/reference/` est régénéré
  (`npm run reference` : `CONTENT.md`, et les compteurs 1032 → 1072 dans `API.md`).
- **`npm test` : 355 fichiers, 3484 tests verts (1 skipped).**

## Faits (clés existantes)

| Identifiant | Ce qui est déclaré | Clés |
|---|---|---|
| uncertain-footing | sauvegarde répétée en fin de tour (s'ajoute au correctif du lot 1) | triggers resave |
| power-word-pain | sauvegarde de Con répétée en fin de tour, sur l'effet 1qjF… | triggers resave `ability` |
| inflict-doubt, fractured-awareness, entrancing-mirrors | sauvegarde répétée en fin de tour | triggers resave |
| festering-blast | dégâts en début de tour (activité « Ongoing ») + sauvegarde en fin de tour | triggers damage/resave |
| vision-of-elapsing-eons | sauvegarde répétée en fin de tour ; un tiers le secoue par une action | triggers, actionEnds |
| disruptive-tune | un échec rompt la Concentration | triggers breakConcentration |
| wail-of-the-banshee | ≤ 50 PV : mort sans dégâts ; une cible Assourdie n'est pas affectée | hpTiers, targets |
| lightning-ring | sauvegarde en entrant dans l'Émanation ou en y finissant son tour | triggers enter/turnEnd replay |
| aura-of-evasion | Avantage aux sauvegardes de Dex, lanceur + alliés à 9 m | aura |
| enervation | lien 18 m, Drain Life proposé en début de tour, fin quand la 1re sauvegarde réussit, vol de vie ½ | tether, atTurnStart, endsWhen, lifesteal |
| summon-plant, summon-dinosaur | agit après le lanceur, disparaît à 0 PV | summon |
| negative-energy-flood | Raise Zombie vise la créature tuée | targetedSummon |
| catnap | réveil par dégâts ou par l'action d'un tiers | actionEnds, triggers isDamaged |
| banishing-shot | option de Tir arcanique + bannissement | hitRider, banishes |
| beguiling-shot, enfeebling-shot, shadow-shot | options de Tir arcanique | hitRider |
| grasping-shot | option de Tir arcanique + évasion par l'action Escape Check | hitRider, actionEnds |
| masterful-shots | Réaction proposée quand une attaque rate l'archer | triggers isMissed |
| hypnotic-presence | fin par dégâts ou à plus de 3 m | triggers isDamaged, endsWhen apart |
| necromancy-spellbook | familier mort-vivant | summon familiar |
| grave-power | les dégâts nécrotiques des sorts de magicien ignorent la Résistance | ignoresResistance |
| vestige-companion | agit après, remplace le précédent, disparaît à 0 PV / avec l'occultiste | summon |
| mystic-fighting-style | tour de magie d'ensorceleur à la place d'une attaque | spellsInAttack |
| arcane-overload | +bonus de maîtrise aux dégâts d'un sort d'Évocation, 1/lancer, payé par l'usage | triggers preDamageRoll ask |
| arcane-omens | +1d4 à sa propre sauvegarde ratée (Réaction) | rollBonus |
| transmuted-anatomy | +1d4 à une sauvegarde de Con ratée (Réaction) | rollBonus |
| portal-jumper | une fois par tour | usageLimits |
| bellows-of-strangulation | sauvegarde répétée en fin de tour | triggers resave |
| diamond-staff | coup étourdissant au corps à corps, 2 charges | hitRider |
| dissuader | sauvegarde en entrant dans l'aura ou en y finissant son tour | triggers enter/turnEnd replay |
| blossom-rod | réveil (dégâts ou action d'un tiers) ; insomniaques épargnés comme pour Sommeil | actionEnds, triggers, targets |
| frightening-appearance | lâche ce qu'il tient sur un échec ; sauvegarde répétée seulement s'il ne voit pas le dragon | triggers disarm, resave unlessSeesOrigin |
| superior-magic-resistance | Avantage contre la magie, Désavantage aux attaques de sort contre lui | saveAdvantage, triggers |
| banishing-blast | bannissement | banishes |
| overwhelming-radiance | Désavantage pour les Morts-vivants | saveDisadvantageFor |
| magic-binding-chains | ni sorts ni action Magie | noSpells |
| recuperative-teleport | téléportation puis soin à l'arrivée | teleport then |
| divine-power (Healing Touch) | soigne Aveuglé / Assourdi / Empoisonné, cette activité seulement | cures, curesOn |

## Reportés (brique manquante) — lot cible et raison

| Élément / partie | Lot | Raison |
|---|---|---|
| Detonate | 9 | l'explosion doit exclure la cible, plus un Désavantage si elle est tombée : pas de brique |
| Mordenkainen's Lucubration | 9 | `slotRecovery` à plafond variable et sur deux emplacements |
| Spirit Lantern | 9 | `onFell` joue même sort inactif, une seule règle par créature, pas de gain d'usage ; Ward Ally ; types par activité (Repair Undead) |
| Wither and Bloom | 9 | `hitDiceHeal` soigne le lanceur, le sort soigne une autre créature |
| Aura of Evasion — Évasion | 9 | `evasion` se lit sur les items du porteur, pas sur un effet d'aura |
| Workshop Wrecker | 9 | reprise en début de tour avec la taille retenue |
| Master Transmuter | 9 | `curesAll` par activité ; moitié des PV max |
| Wondrous Alteration | 9 (basse priorité) | — |
| Arcanist's Bestiary | 9 | Désavantage de sauvegarde pour la copie lancée (N12), à vérifier |
| Diviner Foresight | 9 | à vérifier |
| Cursed Invocation | 9 | fait « l'attaquant vise le lanceur ou le vestige » |
| Power Word Pain — sauvegarde de Con pour lancer un sort | 9 | `spellFailure` est un pourcentage |
| Catnap — repos court au bout de la durée | 9 | pas de brique |
| Uncertain Footing — Foncer interdit | 9 | pas de brique |
| Potion of Tirelessness (immunité au sommeil magique) | 9 | potion consommée (autoDestroy) : `target.hasEffect` passe par `originItemOf`, qui ne retrouve plus l'item supprimé. Retiré de `sleep` et de Blossom Rod |
| Transfix | 7 | contraint à aller vers l'origine, relance |
| Portal Jumper — coût en mouvement (4,5 m) | 7 | pas de brique |
| Masterful Shots — déplacement + attaque | 7 | pas de brique |
| Dissuader — Repel (Réaction à l'entrée) | 7 (F12 lot 8) | réaction sur entrée à 1,5 m |
| Vision of Elapsing Eons — Épuisement à chaque échec | 8 | briques Épuisement (F8) |
| Grave Power — correctif de données + Épuisement ; « en tenant le grimoire » | 8 | pas de brique |
| Piercing Shot / Seeking Shot | 8 | sauvegarde qui remplace l'attaque avec les dégâts de l'arme (F13) |
| Bursting Shot | 8 | une zone, pas un rider |
| Spore Spray (Summon Plant) | 4 | F2 |
| Vestige Companion — ordres (Esquive, commande en action Bonus) | 4 | aucune activité de commande dans les données |
| Necromancy — Undead Vitality | 3 | F1 « après avoir lancé son propre sort » |
| Tramontane Armor | 6 | riders de profils d'enchantement ; l'effet sTuF… n'est pas sur l'item |
| Staff of Skulls | 6 | l'activité Chattering existe avant l'évolution ; Pulverizing réservé aux humanoïdes = `targets` par activité |
| Magical Ammunition | 6 | F7 |
| Beguiling Shot — choix du charmeur, fin anticipée contre la cible seule | 9 | `breaksOnOrigin` agit sur toute créature |
| Grasping Shot — fin à l'utilisation suivante | 9 | `endsOnUse` termine une Concentration, pas l'effet d'un usage précédent |
| Hypnotic Presence — « ne peut ni voir ni entendre » | 9 | fin non lue par le Core |
| Arcane Omens — sauvegardes des autres à 9 m | 5 | F3 |
| Negative Energy Flood — activité choisie selon le type, relève au tour suivant | 9 | laissé au lanceur |

## À vérifier au banc (plus tard)

1. Tirs arcaniques : pas de double consommation (`pays: arcane-shot` + l'éventuelle consommation propre de l'activité). Les types
   d'arme `simpleR`/`martialR` tiennent lieu de « munition » (fronde, armes de jet à distance ?).
2. Lightning Ring : la zone se crée bien depuis l'activité spéciale « Emanation Save » ; la région Lightning Line déclenche-t-elle
   aussi le replay ?
3. Dissuader : la zone suit le porteur ; l'effet Effrayé `u42G5xyZ1F9QCbw8` est `disabled: true` dans les données (dnd5e
   l'active-t-il à l'application ?).
4. Diamond Staff : `pays` sur lui-même avec `cost: 2`.
5. Recuperative Teleport : `teleport` avec une activité de téléportation native de dnd5e.
6. Enervation : `tether` posé par une activité de sauvegarde (pas d'attaque).
7. Frightening Appearance : `disarm` sur un échec, et l'origine est bien le dragon pour `unlessSeesOrigin`.
8. Arcane Overload : `damageType: "weapon"` reprend bien le type des dégâts du sort.
9. Power Word Pain : `resave` avec `ability: "con"` sur l'effet posé par l'activité de dégâts.
