# Arcana Unleashed — lot 9 (F14, F15, cas isolés, bastions, reports des lots 1–8) — notes

Worktree `arcana-lots-suite`, branche `claude/arcana-lots-suite`, rien de commité. L'index contenait les lots 1–8 au départ (`git diff`
vide vérifié). Patch du lot : `.claude/arcana-lot9.patch` (788 lignes, fichiers nouveaux compris). `npm run reference` refait
(CONTENT.md, surface.json). `npm test` : 362 fichiers, 3641 tests verts (1 ignoré, déjà là).

**Ce lot est un tri.** Seuls F14, F15 et la durée de la préparation du casse sont codés. Tout le reste est classé ci-dessous en
« laisser au MJ », « à décider » (pas de code écrit) ou « attend le banc ».

## 1. À coder maintenant — fait

### Briques (génériques, opt-in, non-régression testée)

| Brique | Ce qu'elle fait | Fichiers |
|---|---|---|
| **`sculptSpells` paramétrable** (F14) | `true` reste le Façonneur de sorts (Évocation, 1 + niveau de lancement, lanceur exclu : test de non-régression). La forme objet a ces champs : `school` (null = toute école), `count` fixe, `self` (le lanceur aussi), `area` (seulement avec un gabarit), `features` (aptitude ou objet, pas seulement un sort), `bonded` (seulement le porteur d'un objet du même identifiant, équipé et avec une utilisation ; une utilisation dépensée sur chacun des deux objets). Le Sort prévenant (Métamagie) est inchangé. | `core/sculpt.mjs` (nouveau, pur), `adapter/usage.mjs` (`sculptOf`), `runtime/engine.mjs` (`bondedSpared`, `spendBonds`), validation dans `core/content/entry.mjs` (la clé quitte la liste des booléens) |
| **Moment `helpsCheck`** (F15) | Fenêtre de l'aidant juste après qu'il a donné le Soutien au test d'un allié. L'allié est la source. Passe par `fireTargetWindow`, comme les moments du lot 8. | `core/triggers.mjs`, `runtime/reactions.mjs` (`windowHelpsCheck`), `runtime/skill-aid.mjs` (appel dans `perform`, cas « help ») |
| **Clé `givesInspiration: { activity, self? }`** (F15) | L'utilisation de cette activité donne l'Inspiration héroïque à ses cibles, ou à son utilisateur avec `self`. Elle s'exécute sur le MJ actif, depuis la carte d'utilisation, par `setHeroic`. Tous les clients ont la carte, le texte au-dessus du token et le son `stage`. Sans cible, une notification. | `runtime/heroic.mjs` (`onInspiringUsage`), ENTRY_KEYS, fusion `replace`, validation |

Langues (en, fr, it, pt-BR) : `ReactionSoutien`, `Heroique.SansCible`, `Retour.InspirationDonnee`.
Tests : `tests/sculpt-help.test.mjs` (nouveau : briques, non-régression de `sculptSpells: true`, validations) ;
`tests/arcana-unleashed.test.mjs` (« lot 9 », un test par élément) ; `tests/content.test.mjs` (5 identifiants, liste des moments) ;
`tests/load.test.mjs` (ordre des inscrits `createChatMessage`).

### Déclarations

| Élément | Déclaration |
|---|---|
| Evocation Sculptor (Evoker Archmage) | `sculptSpells: { school: null, count: 5, self: true, area: true }` |
| Boon Companions' Bands | `sculptSpells: { school: null, area: true, features: true, bonded: true }` |
| Arcane Artist | `givesInspiration: { activity: A0knmPb3QQHbFO5C }` (en plus de son `afterCast` du lot 3) |
| Arcane Safeguard | `helpsCheck` → Sheltering Aid (PV temporaires = maîtrise) sur l'allié aidé |
| Arcane Undertaker | `givesInspiration: { activity: tTJUeXT9SioiENdC, self: true }`. Le déclencheur « stabiliser par Soutien » n'existe pas dans le Core : le joueur utilise l'activité quand ça arrive |
| Heist Planning Chamber (bastion) | `effectDurations` 7 jours sur les 6 effets d'Avantage du compendium `dnd5e.effects` (ids réels, pas les `…REMOTE`) |

Règles de la suite : aucun menu clic droit (tout est automatique ou par l'activité existante). L'animation est celle de l'activité ; le
retour visible et sonore passe par `notice … all` + la carte de l'Inspiration.

## 2. Laisser au MJ

| Élément / partie | Raison |
|---|---|
| Mordenkainen's Lucubration (`slotRecovery` à plafond variable, deux emplacements) | Hors combat, au repos : le MJ rend les emplacements à la main |
| Wither and Bloom (soin d'une autre créature par ses dés de vie) | Rare ; la saisie des dés se fait déjà dans la fenêtre de dnd5e |
| Workshop Wrecker (reprise de la taille en début de tour) | Un seul objet ; un état à reposer à la main |
| Master Transmuter, Panacée (moitié des PV max, `curesAll` par activité) | Niveau 14, une fois par repos ; la saisie `@scaling` existe dans la donnée |
| Wondrous Alteration | Basse priorité, effets à poser à la main, déjà dans la donnée |
| Catnap, repos court au bout de la durée | Hors combat ; le MJ accorde le repos |
| Uncertain Footing, Foncer interdit | Une ligne de règle que la table applique ; aucune autre source ne l'utilise |
| Beguiling Shot (choix du charmeur, fin contre la seule cible) | Un détail de fin, rare |
| Grasping Shot (fin à l'utilisation suivante) | Le joueur retire l'effet précédent |
| Hypnotic Presence (fin si la cible ne voit ni n'entend) | Le Core ne lit pas les sens ; le MJ retire l'effet |
| Negative Energy Flood (activité choisie selon le type, relève) | Le lanceur choisit l'activité, la donnée a les deux |
| Seeking Shot, cible hors de vue vue dans la dernière minute | Mémoire de vue sur une minute : le MJ tranche |
| Grave Ground, contiguïté des 4 carrés | dnd5e ne la vérifie pas ; le joueur pose bien ses carrés |
| Harvest Undead : réduire un mort-vivant contrôlé à 0 ; Grave Power : « en tenant le grimoire » | Narratif ou rare |
| Otherworldly Familiar, marche spectrale (B16) | Le relevé dit déjà « au MJ » |
| Spore Spray (Summon Plant), ordres du Compagnon vestige | Aucune activité de commande dans la donnée ; le MJ joue l'invocation |
| Vestige Power : Pouvoir divin du vestige au repos court | La recharge porte sur l'acteur du vestige, à la main au repos |
| Ring of Dedicated Focus : choix plus grand / plus petit dé, nombre de dés | La donnée a deux activités : le joueur choisit |
| Arcane Undertaker : le déclencheur « stabiliser par Soutien » | Voir plus haut : l'activité est codée, le moment n'existe pas |
| Heist Planning Chamber : limite d'un mile | Distance hors carte |
| Evoker, Evocation Barrage (B5, deux sorts pour une action) | Un monstre ; le refus de la seconde action se force déjà (fenêtre « faire quand même ») |
| Venger, Mounted Adept (B9) | Un monstre ; Avantage et attaque détournée faits par le MJ |
| Mage's Manacle (N14, la créature suit le porteur) | Un objet ; déplacement à la main |
| Dream Weaver : distance à la tapisserie | Hors carte |
| Power Word Pain : sauvegarde de Con pour lancer un sort | `spellFailure` est un pourcentage ; un seul sort |
| Modify Magic, Tenacious Spell (−1d6 à la prochaine sauvegarde contre le même sort) | Un seul élément, mémoire « même sort » à créer |
| Spell Subterfuge : incanter derrière un abri sans se révéler (B15) | Voisin de `sniper`, mais un seul don ; le MJ ne révèle pas |
| Bursting Shot centré tout seul sur la cible | Le lot 1 l'a rendu plaçable à la main (`range: any`) : le joueur pose le gabarit |
| Darkening Ammunition (zone de l'effet du pack, zone « inst » jamais retirée) | Deux briques pour un élément de priorité basse |

## 3. À décider par l'utilisateur (aucun code écrit)

Échelle des estimations : **petit** = 1 à 2 fichiers et une clé ou une option ; **moyen** = 3 à 5 fichiers, un flux de jet ou de dégâts
touché ; **lourd** = un flux nouveau ou interne à dnd5e.

| Élément(s) | Ce qu'il faudrait | Estimation | Risque | Réutilisable ailleurs | Recommandation |
|---|---|---|---|---|---|
| Divination Adept (Réaction), Familiar Friend (Helpful Friend), Martialist (Croc-en-jambe) | Une fenêtre **avant** le d20 d'autrui (ou le sien), payée, à la Réaction ou contre une charge (pré-jet `preRoll`, comme `rollAdvantage`) | moyen : `runtime/roll-bonus.mjs`, `engine-messages.mjs` (attaque), `adapter/inspiration.mjs`, validation | moyen (tous les jets) | oui : 3 éléments ici, et l'« Avantage payé » est courant | **Oui**, une seule brique pour les trois |
| Spellguard (d20 d'allié remplacé), Moment of Prescience (d20 de l'attaquant → 1) | Une fenêtre défensive sur le d20 d'autrui, après le jet (proche de `allyIsHit` / `isHit`) | moyen | moyen | 2 éléments | Après la brique précédente, dans le même chantier |
| Erupting Spellpower | Option `min3` (Combat à deux mains, existante) proposée au jet de dégâts d'un sort à emplacement, avec À terre sur les créatures blessées | petit à moyen | faible | `min3` existe déjà | **Oui**, petit |
| Soothing Familiar, Warlike Familiar (Intercept Attack), Elemental Familiar (émanation et Réaction), Vestige Power (résistances à 9 m) | « Le familier comme source » : proximité, aura, Réaction dépensée par lui, émanation centrée sur lui | lourd : budget de Réaction par invocation, gabarit centré | moyen | 4 éléments, tous des familiers | Seulement si un joueur de la table a ces dons ; sinon au MJ |
| Splintered Summons | Deux exemplaires à PV / 2, liés à la concentration | lourd (duplication de token, PV, concentration) | moyen | non | **Non** : au MJ |
| Battle Familiar renforce le familier déjà posé | Remplacer les statistiques d'un acteur posé | lourd | moyen | non | **Non** : le MJ remplace la fiche |
| Semblance of Life | Transformer une invocation en place (PV et Pouvoir divin gardés) | lourd | moyen | non | **Non** |
| F9 : Split Enchantment, Empowered Transmutation, Undead Thralls | Niveau effectif +1 gratuit : remettre à l'échelle le clone que dnd5e prépare (`_prepareUsageScaling`, interne), plus un choix, un compte d'utilisations et un filtre d'école | lourd (interne dnd5e) | élevé | 3 éléments | **Non pour l'instant** : Split Enchantment a déjà 8 activités de « troc d'emplacements » dans la donnée. Undead Thralls attend V3 |
| Waves of Exhaustion | Épuisement réversible plafonné : niveaux comptés par sort, retirés à sa fin, plafond 4 ; plus une question de donnée sur l'activation | moyen | moyen | oui (épuisement temporaire) | Oui si d'autres contenus en ont besoin ; sinon au MJ |
| Death's Master (Extinction) | Explosion centrée sur le mort-vivant tombé, dés tirés de ses DV restants, sur le moment `seesDrop` (prêt depuis le lot 8) | moyen | faible | non | Oui, si la sous-classe est jouée |
| Vestige Recovery | « Tomberait à 0 » en Réaction payée : `wardsAtZero` (existant, automatique) avec une question et une activité, puis la téléportation | moyen | moyen | oui (autres « tomberait à 0 ») | Oui, en étendant `wardsAtZero` |
| Dissuader, Repel (N6) | Réaction quand une créature entre à X de soi, qui interrompt le trajet : généraliser `reactiveStrike` à une activité | moyen | moyen (déplacements) | oui (réactions d'entrée) | **Oui** |
| Evocation Adept (B11) | Dés de vie dépensés ajoutés à un jet de dégâts d'Évocation, formule selon le dé | moyen | faible | peu | Plus tard |
| Namer's Needle (N4) | Une activité payée change le coup en critique avant les dégâts | petit à moyen | faible | peu | Plus tard |
| Detonate | Option de `burst` : exclure la cible d'origine, Désavantage si elle est tombée | petit | faible | oui (autres éclats) | Oui, petit |
| Spirit Lantern | `onFell` dans un rayon de lumière, gain d'utilisation, Ward Ally, types par activité | moyen | faible | peu | Plus tard |
| Aura of Evasion | `evasion` lue aussi sur un effet d'aura porté (aujourd'hui seulement sur les items) | petit à moyen | faible | oui | Oui |
| Potion of Tirelessness (immunité au sommeil) | `target.hasEffect` passe par `originItemOf`, qui ne retrouve plus une potion consommée : retenir l'identifiant d'origine sur l'effet | petit | faible | **oui** (toute potion ou tout consommable à effet) | **Oui** |
| Cursed Invocation | Fait « l'attaquant vise le lanceur ou le vestige » | petit | faible | peu | Plus tard |
| Instinctive Charm, redirection | L'attaque ratée vise une autre créature avec le même jet (le lot 8 relance, `redirect` vise le réacteur) | moyen | moyen | peu | Plus tard |
| Necromancy Adept, + niveau de l'emplacement | `@scaling` y compte les dés de vie, pas le niveau : une formule à part, ou une option `afterCast` qui ajoute le niveau | petit | faible | peu | Oui, petit |
| Distorted Distance | Terrain difficile pour une seule créature et choix d'effet par créature : nouvelle source de coût dans `adapter/path-world.mjs` | lourd | élevé | peu | **Non** |
| Dueling Ground | Arène : zone réservée, fin sur intrusion, expulsion à 0 PV | lourd (trois briques) | élevé | non | **Non** |
| Heat Tolerant (bastion) | Réduire des dégâts **de Feu, toute source**, en Réaction, avant l'application : `reduce` n'existe qu'aux moments `isHit` / `falls` ; il faudrait une fenêtre « avant les dégâts » pour soi (comme `askDamageGuardians` pour les alliés) | moyen | moyen (application des dégâts) | oui (toute réduction de dégâts d'un type) | Oui si une autre règle en a besoin ; sinon au MJ (bastion, basse priorité) |
| Taisus, Brain Drain (B8) | Perte du plus haut emplacement de la cible après une sauvegarde ratée | petit | faible | peu | Plus tard |
| Living Vitriolic Sphere, Spell Mimicry (B3) | Seconds dégâts à la fin du tour suivant : la capacité n'a pas l'effet que lit la règle du sort `vitriolic-sphere` (un `dataFixes` qui l'ajoute + la même déclaration) | moyen | faible | non | Plus tard |
| Thief's Thimble (N10) | `absorb` limité aux pièges : un signal générique « dégâts de piège » (les pièges viennent de DAS · Loot) | moyen, deux modules | moyen | oui (côté Loot) | À voir avec la session Loot & Trade |

## 4. Attend le banc

| Élément | Vérification à jouer |
|---|---|
| Undead Thralls (V3) | Animation des morts lancée au niveau +1 : le compte des morts-vivants du Core (`@item.level`) et le nombre de la donnée (`2 + …` contre `3 + …`). Décide aussi F9 |
| Prismatic Rune (F4, N13) | La conversion change-t-elle vraiment le type des dégâts du sort (le champ `system.damage.types` n'existe plus sur les sorts en 6.x) ? Décide la brique « retiré après les dégâts » et « type retenu jusqu'au repos » |
| Necklaces of the Beastly Familiar (×5) | Le familier transformé revient-il seul à 0 PV temporaires ou après 10 minutes (dnd5e) ? Sinon N11 |
| Arcanist's Bestiary (N12) | Le Désavantage à la sauvegarde de la copie du sort (cible non Humanoïde) : la copie porte-t-elle déjà la règle ? |
| Diviner Foresight | À jouer tel quel avant toute règle |
| Baelnorn, Frightening Glance (B7) | Le verrou « pas avant son prochain tour » lit le texte de la copie du sort, pas la capacité : à jouer |
| Ever-Ready Shot | **Contradiction à trancher** : le plan (§2) dit de ne pas ajouter `regainOnInitiative` (l'effet `ModifyItem` de la donnée le fait déjà), mais le lot 6 l'a déclaré (`upTo: 1`). Jouer l'initiative avec 0 utilisation : 1 ou 2 utilisations rendues ? Si 2, retirer la déclaration |
| Heist Planning Chamber | L'effet du compendium `dnd5e.effects` posé par l'activité porte bien `_stats.compendiumSource` (lu par `comesFromItemEffect`) et son origine renvoie à l'installation : 7 jours sinon rien |
| F14 / F15 (ce lot) | Voir la liste du bilan, thème « Façonnage, Soutien, Inspiration » |
