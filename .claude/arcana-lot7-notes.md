# Arcana Unleashed — lot 7 (F6 déplacements + F11 zones)

Worktree `arcana-lots-suite`, branche `claude/arcana-lots-suite`, aucun commit. Index = lots 1–6 avant ce lot ; patch du lot :
`.claude/arcana-lot7.patch` (804 lignes, fichiers nouveaux inclus). `npm test` : 360 fichiers, 3611 tests verts (1 ignoré, déjà là).
`npm run reference` refait (API.md, CONTENT.md).

## Constats avant d'écrire

- **`swapPlaces` depuis une activité de téléportation** : il tourne déjà sur la carte d'utilisation de n'importe quelle activité
  (MJ actif, `runtime/maneuver-dice.mjs`, cible = `message.system.targets`). Ce qui bloquait : 1,50 m imposé, 1,50 m de déplacement
  payé, l'auteur qui marche. → extension, pas de nouvelle brique.
- **dnd5e `TeleportActivity`** ne planifie rien tout seul (`_triggerSubsequentActions` : TODO) ; le bouton « Téléporter » de la carte
  déplace les tokens **contrôlés**. Donc pas de conflit entre l'échange (carte) et la téléportation native (bouton).
- **Taisus, Teleport** : la donnée a déjà `teleport.override: true, value: 120` (portée 3 m, cible 1 créature). Téléporter une autre
  créature = le MJ contrôle son token et clique « Téléporter » ; `onTeleport` valide la case pour ce token-là. **Rien à coder**, pas de
  `dataFixes` (contrairement à ce que je prévoyais). « Consentante, à 3 m » reste au MJ.
- **Grave Ground** : la donnée porte un comportement d'activité `difficultTerrain` (dnd5e 6) → la région a déjà son terrain difficile,
  pour tout le monde ; `holdDifficultTerrain` sortait dès qu'un comportement existait, donc `enemiesOnly` (§403) n'y était jamais
  appliqué. 4 gabarits = 4 régions, chacune avec sa propre mémoire « touché ce tour ».

## Briques (génériques, opt-in, non-régression testée)

1. **`swapPlaces` étendu** (`core/swap.mjs`, nouveau, pur) : `{ activity: id | [ids], teleport?: true, maxSize?: taille }`.
   - Sans `teleport` : Chassé-croisé inchangé (test de non-régression sur sa déclaration).
   - `teleport: true` : échange par deux `blink` (ni déplacement dépensé, ni attaque d'opportunité), portée = `teleport.value` de
     l'activité (sinon sa portée), partenaire = 1re créature ciblée autre que l'auteur ; sans cible, rien (la téléportation native
     reste). Trop loin / plus grand que `maxSize` → fenêtre « faire quand même » (`askAnyway`), clés `Echange.far` / `Echange.size`.
     Retour visuel + son chez tous (`Retour.Teleporte`, action `teleport`).
2. **`usageLimits.<id>.movement: { distance, units }`** : en combat, refus forçable `Souci.movementCost` quand il reste moins que le
   coût (`core/limits.mjs`) ; après l'utilisation, le coût est pris sur le budget du tour (`stood`, comme se relever / monter en
   selle) dans `markUsedThisTurn` (`adapter/limits.mjs`). Hors combat : rien.
3. **`zoneGroup: true`** (nouvelle clé, ENTRY_KEYS + merge) : les régions d'un même lancement (même message d'utilisation) partagent
   une file (`area-group:<usage>`) et la mémoire « touché ce tour » (`core/area.mjs` `hitInGroup`, `runtime/areas.mjs` `tick`) — une
   créature n'est affectée qu'une fois par tour à travers les gabarits. `moves` compte toujours à chaque pas.
4. **`difficultTerrain.enemiesOnly` sur un comportement déjà présent** (`adapter/zone-effects.mjs`) : ajoute la disposition du lanceur
   à `ignoredDispositions` du `dnd5e.difficultTerrain` que la donnée a posé. Seulement avec `enemiesOnly`.

## Déclarations (`content/arcana-unleashed.mjs`)

| Élément | Déclaration |
|---|---|
| Transposition bénigne (sous-classe, `benign-transposition`) | `swapPlaces: { activity: [XGlCM8g2WBOVrBsa, X0xlrwpdQWfBfJTv], teleport: true, maxSize: "med" }` |
| Benign Transposition (Conjurer Archmage, `aun-benign-transposition` déjà épinglé) | `swapPlaces: { activity: FM1jx9iCe8ufCsfg, teleport: true }` (pas de taille dans son bloc) |
| Fiendish Swap (vestiges fiélon et générique, item partagé `divine-power`) | `swapPlaces: { activity: 5PvwWn8gYFEYvlRb, teleport: true }` ajouté à l'entrée existante |
| Portal Jumper | `usageLimits.Fc2kkq313ZM4xd7K.movement: { distance: 15, units: "ft" }` (avec `oncePerTurn` existant) |
| Taisus, Teleport | rien (donnée déjà juste, voir plus haut) |
| Grave Ground (`grave-ground`) | `difficultTerrain: { enemiesOnly: true }`, `zoneGroup: true`, `triggers` enter/turnEnd `replay` jwIXpaU9TwBpzu84 |

Langues : `Souci.movementCost`, `Echange.far`, `Echange.size` en en / fr / it / pt-BR.
Tests : `tests/moves-zones.test.mjs` (nouveau : briques, non-régression) ; `tests/arcana-unleashed.test.mjs` (un test par élément) ;
`tests/content.test.mjs` (3 clés CONTENT).

## Reporté au lot 9 (avec raison)

- **Distorted Distance** : choix d'effet *par créature* à l'entrée / en fin de tour, et terrain difficile *pour cette seule créature*
  jusqu'à la fin de son tour. Le terrain difficile du moteur et de dnd5e est porté par la région (dispositions), pas par créature : il
  faudrait une nouvelle source de coût dans le calcul des trajets (`adapter/path-world.mjs`) + le choix par créature — trop lourd pour
  un élément, et invérifiable sans banc.
- **Dueling Ground** : arène (zone réservée aux duellistes marqués, fin sur intrusion, duelliste à 0 PV Stable puis expulsé) — trois
  briques neuves dépendant du rendu et des déplacements forcés ; un seul élément.
- **Contiguïté des 4 carrés de Grave Ground** : dnd5e ne la vérifie pas ; non traitée.

## À vérifier au banc (rien n'a tourné dans Foundry)

1. Transposition bénigne : utiliser l'activité **avec** une créature ciblée → les deux tokens échangés (`blink`), retour chez tous ;
   sans cible → bouton « Téléporter » natif inchangé ; cible Grande → fenêtre « faire quand même ». Idem Conjurer Archmage.
2. Fiendish Swap : vestige qui cible l'occultiste (et éventuellement lui-même) → échange ; à plus de 18 m → fenêtre.
3. Portal Jumper en combat : 4,50 m retirés du déplacement restant (barre de déplacement), refus forçable s'il en reste moins ; marque
   « une fois par tour » toujours posée. Le budget `stood` s'écrit côté joueur (comme la monture) : vérifier les droits sur le combattant.
4. Grave Ground : 4 régions nées d'un seul message (même `usage` dans l'état de zone ?) ; ennemi qui passe d'un carré à l'autre → une
   seule sauvegarde par tour ; alliés du lanceur sans terrain difficile (`ignoredDispositions` mis à jour sur le comportement de la donnée) ;
   la cible « ennemis » des rejeux.
5. Taisus : le MJ contrôle une créature à 3 m, bouton « Téléporter » → jusqu'à 36 m validé par `onTeleport`.
