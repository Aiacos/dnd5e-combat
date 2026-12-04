# Arcana Unleashed — bilan des lots 2 à 9

Worktree `arcana-lots-suite`, branche `claude/arcana-lots-suite`, au-dessus de `9d52467d` (lot 1). **Rien de commité** ; les lots 1 à
9 sont indexés (`git add -A`). Chaque lot a son patch `.claude/arcana-lotN.patch` et ses notes `.claude/arcana-lotN-notes.md`.
`npm test` après le lot 9 : 362 fichiers, 3641 tests verts (1 ignoré). **Rien n'a été joué dans Foundry** (ni banc, ni monde, ni ATLAS).

## 1. Par lot : fait / reporté

| Lot | Thème | Fait | Reporté (cible finale) |
|---|---|---|---|
| 2 | Déclarations sur briques existantes | 42 éléments (sorts à sauvegarde répétée, Disruptive Tune, Wail of the Banshee, Lightning Ring, Aura of Evasion (aura), Enervation, Summon Plant / Dinosaur, Negative Energy Flood, Catnap, options de Tir arcanique, Hypnotic Presence, Compagnon vestige, Style de combat mystique, objets (Bellows, Diamond Staff, Dissuader aura, Blossom Rod…), capacités du bestiaire (Frightening Appearance, Superior Magic Resistance, Banishing Blast, Overwhelming Radiance, Magic-Binding Chains, Recuperative Teleport…), Arcane Overload, Arcane Omens (soi), Transmuted Anatomy). Aucune clé Core | ≈ 30 parties : la plupart sont reprises aux lots 3 à 8, le reste est trié au lot 9 |
| 3 | F1 « après son propre sort » | Clé `afterCast` ; 10 éléments : Modify Magic, Dispelling Recovery, Vitalité des morts-vivants, Instinctive Charm (recharge), Spell Subterfuge, Arcane Artist, Abjuration / Divination / Necromancy / Transmutation Adept | Durable / Splintered Summons (4), Split Enchantment / Empowered Transmutation (8), Tenacious Spell, redirection d'Instinctive Charm, + niveau de Necromancy Adept, Spell Subterfuge derrière abri (9) |
| 4 | F2 invocations et familiers | Nombre d'attaques par niveau d'invocation (9 créatures, sans clé) ; `onSummon` ; `endsWhen.tempHpGone` ; Battle Familiar, Durable Summons, Elemental Familiar | Splintered Summons, Battle Familiar renforcé, Semblance of Life, Vestige Power, familier comme source, colliers (banc), Undead Thralls (banc) |
| 5 | F3 fenêtres de d20, F5 concentration | Options `rollBonus` (`concentration`, `reroll.natural`, `magic`, `withItem`, `others`, `then`), `afterRollBonus`, `keepsConcentration: true / { school }`, `effectWhile.if.concentratingOn / boosted` ; 12 éléments (Lucky Foot, Keyholes Dagger relance, Moment of Prescience, Reweave Fate, Indomitable Teleport, Arcane Omens (autrui), Spell Resistant, Ring of Dedicated Focus, Scholar's Bangle, Iron Mind, Focused Conjuration, Conjuration Adept) | Fenêtre « avant le jet » (Divination Adept, Familiar Friend, Martialist), Spellguard, d20 → 1 de Moment of Prescience, choix du dé de l'anneau |
| 6 | F4 fins d'enchantement, F7 munitions, F10 composantes | `effectEnds` sur les enchantements posés sur un item (par profil) ; `hitRider.ammunition` / `oncePerTurn` ; `ammunitionHit` ; `spellComponents` ; Tirs arcaniques ×5, Ever-Ready Shot, Dispelling / Goading Ammunition ×10, Enchantment / Illusion Adept, Spell Duelist's Trophy (composantes), 8 écoles maîtrisées, 25 formes de la Keyholes Dagger | Prismatic Rune (banc), Darkening Ammunition, Bursting Shot centré, Piercing / Seeking / Curving Shot et Trophée (repris au lot 8) |
| 7 | F6 déplacements, F11 zones | `swapPlaces` étendu (`teleport`, `maxSize`), `usageLimits.<id>.movement`, `zoneGroup`, `difficultTerrain.enemiesOnly` ; Benign Transposition ×2, Fiendish Swap, Portal Jumper, Grave Ground | Distorted Distance, Dueling Ground, contiguïté de Grave Ground |
| 8 | F8 Épuisement, F9, F12 moments, F13 dégâts | 5 moments (`attackHits`, `attackMisses`, `dealsDamage`, `becomesBloodied`, `seesDrop`), `use.cost`, étape `retarget`, `locksExhaustion`, `exhaustionOnUse`, `weaponDamage` ; Grave Power, Harvest Undead, Curving Shot, Piercing Shot, Seeking Shot, Spell Duelist's Trophy (dissipation), Blood Amulet, Iron Body | Waves of Exhaustion, F9 entier, Death's Master, Vestige Recovery, Dissuader Repel, plancher 1–2 → 3, Evocation Adept, Namer's Needle |
| 9 | F14, F15, tri | `sculptSpells` paramétrable, moment `helpsCheck`, `givesInspiration` ; Evocation Sculptor, Boon Companions' Bands, Arcane Artist (Inspiration), Arcane Safeguard, Arcane Undertaker (activité), Heist Planning Chamber (durée) | Tout le reste est trié en quatre tables : `.claude/arcana-lot9-notes.md` (au MJ, à décider, attend le banc) |

## 2. Clés et options Core nouvelles ou étendues

| Lot | Clé / option | Nature |
|---|---|---|
| 3 | `afterCast: rule \| rule[]` (`activity`, `regain`, `ask`, `target`, `creatureTypes`, `scaling`, filtres `school`, `slot`, `minLevel`, `castTime`, `does`, `ownTurn`) | nouvelle |
| 4 | nombre d'attaques selon `flags.dnd5e.summon.level` | comportement, sans clé |
| 4 | `onSummon` | nouvelle |
| 4 | `endsWhen.tempHpGone` | étendue |
| 5 | `rollBonus.on: "concentration"`, `reroll.natural`, `magic`, `withItem`, `others`, `then` | étendue |
| 5 | `afterRollBonus: { item, activity }` | nouvelle |
| 5 | `keepsConcentration: true \| { school }` | étendue |
| 5 | `effectWhile.if.concentratingOn`, `effectWhile.if.boosted` | étendue |
| 6 | `effectEnds` sur un enchantement posé sur un item (reconnu par `enchantmentProfile`) | étendue (comportement) |
| 6 | `hitRider.ammunition`, `hitRider.oncePerTurn` | étendue |
| 6 | `ammunitionHit: { activity, wounds? }` | nouvelle |
| 6 | `spellComponents: règle \| règle[]` | nouvelle |
| 7 | `swapPlaces: { activity: id \| ids, teleport?, maxSize? }` | étendue |
| 7 | `usageLimits.<id>.movement: { distance, units }` | étendue |
| 7 | `zoneGroup: true` | nouvelle |
| 7 | `difficultTerrain.enemiesOnly` sur un comportement déjà présent | étendue |
| 8 | moments `attackHits`, `attackMisses`, `dealsDamage`, `becomesBloodied`, `seesDrop` | nouveaux moments |
| 8 | `use.cost: "bonus" \| "action"` ; étape `retarget: { within, units }` | étendue / nouvelle étape |
| 8 | `locksExhaustion`, `exhaustionOnUse: { item, by? }`, `weaponDamage: { activity, ammunition? }` | nouvelles |
| 9 | `sculptSpells: true \| { school, count, self, area, features, bonded }` | étendue |
| 9 | moment `helpsCheck` | nouveau moment |
| 9 | `givesInspiration: { activity, self? }` | nouvelle |

(Lot 1, pour mémoire : `spellSaveDisadvantage`.)

## 3. Vérifications de banc des lots 2 à 9 (dédoublonnées, par thème)

Contexte commun : banc en dnd5e 6.1.x, Arcana Unleashed actif. Pour chaque élément joué, vérifier aussi les règles de la suite : le
retour visible et sonore chez tous, et l'animation de l'activité.

### A. Échelle, niveau de lancement, consommation
1. `afterCast.scaling: "slot"` : `@scaling` vaut le niveau de l'emplacement. À jouer sur Abjuration Adept, Undead Vitality et
   Transmutation Adept (+5 pi × niveau).
2. Niveau de lancement lu dans `message.system.scaling`, Façonneur de sorts compris. En passant : la recharge de l'Égide arcanique lit
   `message.system.level`, que dnd5e 6.1 ne déclare pas.
3. Consommation sans fenêtre : Conduit divin (Modify Magic), dés de vie (Necromancy Adept, Ring of Dedicated Focus : 1 dé), `pays` de
   Diamond Staff (`cost: 2`).
4. Tirs arcaniques :
   - une seule utilisation dépensée ;
   - une seule option par tour ;
   - seulement sur un arc ou une arbalète (munition sur la carte), pas sur une arme de jet.
5. Grave Power : Restauration arcanique utilisable à 0 Épuisement, sinon −1 niveau.
6. **Ever-Ready Shot** : 1 ou 2 utilisations rendues à l'initiative ? Contradiction entre le plan et le lot 6, voir § 4.

### B. Moments « après son sort » et propositions
7. Modify Magic : pas de filtre d'emplacement. Vérifier qu'il n'est pas trop insistant ; sinon ajouter `slot: true`.
8. Dispelling Recovery : Dissipation jouée sur une cible du sort ; sans cible, rien n'est proposé.
9. Cibles posées chez le MJ (`setTargets`) : vérifier la carte côté joueur.
10. « Retire un état » : il se lit seulement sur les entrées Core (`cures`, `curesAll`, `endsCurses`).

### C. Invocations et familiers
11. Nombre d'attaques : une Battle Familiar lancée au niveau 5 fait 2 attaques ; un dinosaure au niveau 8 en fait 4. Le niveau est bien
    dans `flags.dnd5e.summon.level`.
12. Durable Summons :
    - à l'arrivée de l'invocation, les PV temporaires et l'effet de résistances sont posés, y compris côté joueur (`dnd5e.postSummon`,
      droits sur le token posé) ;
    - quand les PV temporaires tombent à 0, l'effet est retiré ;
    - vérifier l'ordre entre le soin et l'effet.
13. Elemental Familiar : ses cinq invocations sont reconnues comme familier.
14. Colliers du familier : retour de la transformation à 0 PV temporaires ou après 10 minutes (N11).
15. Undead Thralls (V3) : compte des morts-vivants et nombre dans la donnée.

### D. Jets de d20 et concentration
16. Carte de concentration :
    - elle porte le DD dans `rolls[0].options.target` ;
    - Bangle : la réussite garde la concentration ;
    - Anneau : 1 dé de vie.
17. Arcane Omens / Reweave Fate :
    - la question va au joueur de l'aide, pas à celui qui a raté ;
    - portée (9 m / 18 m) et vue ;
    - Réaction comptée pour Arcane Omens ;
    - Reweave Fate a l'activation « action » dans la donnée et dépense un emplacement ;
    - ses PV temporaires seulement si le nouveau jet réussit.
18. Indomitable Teleport : la question vient après la relance réussie, puis la téléportation native.
19. Spell Resistant : proposé contre un sort, pas contre un poison ordinaire.
20. Keyholes Dagger, relance : seulement sur une attaque ratée avec la dague, et s'il reste une utilisation.
21. Lucky Foot : proposé sur un 1 naturel même quand le jet réussit ; vérifier la disparition de l'objet.
22. Conjuration Adept : l'effet de la bonne caractéristique s'allume avec une concentration d'Invocation et s'éteint à sa fin.
23. Moment of Prescience, Diviner Foresight, Arcanist's Bestiary (Désavantage propre à la copie du sort) : à jouer tels quels.

### E. Enchantements, munitions, composantes
24. Keyholes Dagger, formes :
    - l'enchantement porte `flags.dnd5e.enchantmentProfile` = un id `…REMOTE` ;
    - il disparaît au début du prochain tour du porteur ;
    - hors combat, rien ne le fait tomber.
25. Prismatic Rune : la conversion change-t-elle vraiment le type des dégâts ?
26. Dispelling Ammunition :
    - la carte porte `system.ammunition` ;
    - la carte d'utilisation a la cible côté MJ ;
    - avec la dernière munition de la pile, rien n'est joué.
27. Goading Ammunition : sauvegarde Cha DD 13 ; l'effet « No Reactions » a la munition pour origine.
28. Adeptes et Trophée :
    - un sort d'Enchantement à emplacement part sous Silence ;
    - pas de refus mains pleines ;
    - pas de fenêtre de Contresort ;
    - un tour de magie reste soumis aux composantes ;
    - le Trophée seulement s'il est harmonisé.
29. Écoles maîtrisées :
    - `advancementOrigin` du sort accordé ;
    - il part à 0 emplacement (la case « dépenser un emplacement » n'est pas forcée) ;
    - Silence ne le bloque pas.

### F. Déplacements et zones
30. Benign Transposition (×2) et Fiendish Swap :
    - échange avec une cible (`blink`) ;
    - sans cible, le bouton natif ;
    - cible trop grande ou trop loin : la fenêtre « faire quand même ».
31. Portal Jumper : 4,50 m retirés du déplacement, refus forçable, une fois par tour, droits sur le combattant côté joueur.
32. Grave Ground :
    - 4 régions d'un même message ;
    - une seule sauvegarde par tour ;
    - pas de terrain difficile pour les alliés ;
    - la cible « ennemis » des rejeux.
33. Taisus : téléporter une créature à 3 m, jusqu'à 36 m.
34. Recuperative Teleport : `teleport` depuis l'activité native.
35. Lightning Ring :
    - la zone se crée depuis « Emanation Save » ;
    - la région Lightning Line rejoue aussi.
36. Dissuader :
    - la zone suit le porteur ;
    - l'effet Effrayé `disabled: true` de la donnée s'active à l'application.
37. Enervation : `tether` posé par une activité de sauvegarde.

### G. Moments de combat, Épuisement, dégâts
38. Curving Shot : Action bonus décomptée ; nouvelle attaque contre la cible choisie à 18 m.
39. Spell Duelist's Trophy : la dissipation vise la créature touchée.
40. Blood Amulet : proposée à chaque dégât, que l'amulette soit portée ou non. L'Épuisement s'ajoute au niveau existant.
41. Fenêtres « Ensanglanté » et « tombe à 0 » : ouvertes une seule fois, sur l'exécuteur.
42. Iron Body : une hausse d'Épuisement venant d'un changement d'ActiveEffect n'est pas couverte (seulement les mises à jour de l'acteur).
43. `weaponDamage` (Piercing, Seeking Shot) : la moitié sur une sauvegarde réussie s'applique aux deux jets.
44. Arcane Overload : `damageType: "weapon"` reprend le type des dégâts du sort.
45. Power Word Pain : `resave` en Con sur l'effet posé par l'activité de dégâts.
46. Frightening Appearance : `disarm` sur un échec ; l'origine est le dragon (`unlessSeesOrigin`).

### H. Façonnage, Soutien, Inspiration (lot 9)
47. Evocation Sculptor :
    - un sort de zone à sauvegarde de l'archimage : lui et 5 alliés réussissent d'office ;
    - un sort sans gabarit : rien.
    - Le Façonneur de sorts du magicien (`true`) est inchangé.
48. Boon Companions' Bands :
    - deux porteurs, une zone de l'un : l'autre est épargné ;
    - une utilisation dépensée sur chaque anneau ;
    - sans utilisation, il n'est pas épargné.
    - Aptitudes de zone aussi : vérifier qu'une activité d'objet avec gabarit passe par `casterRules`.
49. Soutien sur le test d'un allié (Arcane Safeguard) :
    - la fenêtre de l'aidant s'ouvre, Sheltering Aid soigne l'allié ;
    - l'aidant sans token sur la scène : rien.
50. `givesInspiration` :
    - Arcane Artist : l'allié ciblé reçoit l'Inspiration (carte, texte, son) ;
    - Arcane Undertaker : l'utilisateur la reçoit ;
    - une cible PNJ : rien (`setHeroic` réservé aux personnages).
51. Heist Planning Chamber : l'effet du compendium dnd5e porte `_stats.compendiumSource` et son origine renvoie à l'installation ; il
    dure 7 jours.

## 4. En suspens

- **Ever-Ready Shot** : le plan (§ 2) disait « ne pas ajouter `regainOnInitiative` », mais le lot 6 l'a déclaré. Point 6 du banc ; si
  la récupération est double, retirer la déclaration.
- **Undead Thralls** (V3) et donc **F9**, que je ne recommande pas de coder pour l'instant (`.claude/arcana-lot9-notes.md` § 3).
- **Prismatic Rune**, **colliers du familier**, **Arcanist's Bestiary**, **Diviner Foresight**, **Baelnorn (B7)** : décidés par le banc.
- **Décisions de l'utilisateur** : la table « À décider » des notes du lot 9. Je recommande, dans l'ordre :
  1. la fenêtre « avant le jet » (3 éléments) ;
  2. Dissuader Repel (réaction à l'entrée) ;
  3. la mémoire d'origine des potions consommées (Potion of Tirelessness) ;
  4. Erupting Spellpower ;
  5. Detonate ;
  6. Aura of Evasion ;
  7. Vestige Recovery ;
  8. Death's Master ;
  9. le + niveau de Necromancy Adept.

  Je déconseille : Splintered Summons, Battle Familiar renforcé, Semblance of Life, Distorted Distance, Dueling Ground, F9.
- **Avant fusion** : à chaque lot, les règles de la suite ont été vérifiées (menu, son, animation). Restent : le passage au banc, la
  régénération de l'ATLAS après fusion, et le `releases.mjs` à la prochaine version du Core.
- **Soup Kitchen** : à remonter à l'éditeur du module (lot 1, non touché).
