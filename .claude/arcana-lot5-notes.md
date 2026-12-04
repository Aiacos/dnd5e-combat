# Arcana Unleashed — lot 5 « F3 : fenêtres de d20, F5 : concentration »

Worktree `.claude/worktrees/arcana-lots-suite`, branche `claude/arcana-lots-suite`. **Rien de commité.** Les lots 1 à 4 étaient indexés
avant de commencer (`git diff` vide vérifié) : `.claude/arcana-lot5.patch` ne contient que le lot 5.

- **Patch** : `.claude/arcana-lot5.patch`, 1 223 lignes. Il contient `git diff` (25 fichiers suivis), puis le fichier nouveau en
  `git diff --no-index`.
- **Fichier nouveau, non suivi avant le `git add -A` final** : `tests/d20-windows.test.mjs` (19 tests du moteur, dont les tests de
  non-régression).
- **`npm test` : 358 fichiers, 3563 tests verts (1 ignoré).** `docs/reference/` régénéré.

## Principe : étendre, pas doubler

Aucun mécanisme parallèle. Tout passe par trois briques existantes :

| Brique existante | Où |
|---|---|
| `rollBonus` et sa fonction `offerRollBonus` | `adapter/inspiration.mjs`, filtres purs dans `core/reroll.mjs` |
| `keepsConcentration` | `core/concentration.mjs`, `adapter/concentration.mjs` |
| `effectWhile` | `core/feats.mjs` `effectHolds`, `adapter/effect-while.mjs`, `runtime/effect-while.mjs` |

Chaque option nouvelle est **facultative**. Un contenu qui ne la déclare pas se comporte exactement comme avant :

- **Filtres de `rollBonus`** (`rollBonusAnswers`) : une règle sans option nouvelle répond à tous les jets du porteur, comme avant, et
  jamais au jet d'un autre.
- **`reroll.natural`** : sans lui, `rerollOffered` ne change pas.
- **Aide aux autres** : `offerOthersRollBonus` n'est appelé que si `othersMayHelp` trouve, sur la scène, un item qui déclare `others`.
  Sinon rien n'est demandé, pas même un `await` de plus.
- **Jet de concentration raté** : `offerRollBonus` n'est appelé que si un item déclare `on: ["concentration"]`. Les règles `on: ["save"]`
  existantes n'ont jamais joué sur la concentration et n'y jouent toujours pas.
- **`keepsConcentration`** sous forme de liste : même résultat qu'avant (`keepsAllConcentration`).
- **`effectHolds`** sans `concentratingOn` ni `boosted` : ne lit pas les faits nouveaux.

Ces six points sont couverts par des tests « non-regression » dans `tests/d20-windows.test.mjs`. Les tests existants de `rollBonus`,
Inébranlable, Chanceux, Chasseur implacable et `effectWhile` passent sans changement. Seule exception : le message d'erreur de
validation de `rollBonus`, qui liste maintenant `concentration` parmi les jets (`tests/content.test.mjs`, une ligne).

## Options ajoutées

### `rollBonus` (F3, F5)

```
rollBonus: {
  …existant…
  on: [..., "concentration"]      un jet de sauvegarde de concentration raté (F5)
  reroll: { …, natural: n }      relance proposée seulement sur ce d20 naturel, DD connu ou non (payée par l'activité, pas avec sets)
  magic: true                     seulement une sauvegarde contre un sort ou un effet magique (avec on: ["save"])
  withItem: true                  seulement une attaque faite avec cet item (avec on: ["attack"])
  others: { range, units }        aussi le jet raté d'une autre créature que le porteur voit à portée (avec une activité ; save / check /
                                  attack) ; Réaction dépensée si l'activité en est une (relance)
  then: <activité>                quand le jet devient une réussite (DD connu), cette activité de l'item est jouée sur la créature du jet
}
```

| Rôle | Fichier |
|---|---|
| `rollBonusAnswers`, `turnedToSuccess`, `rerollOffered` (`natural`) | `core/reroll.mjs` (pur) |
| Validation des options | `core/content/extras.mjs` |
| `ROLL_BONUS_ON` + `concentration` | `core/content/enums.mjs` |
| Filtres, portée et vue (`helpReaches`), Réaction de la relance, suite (`followUp`), `offerOthersRollBonus`, `othersMayHelp` | `adapter/inspiration.mjs` |
| Sauvegarde : `magical` lu sur l'utilisation (`isMagicalUse`), aide des autres après ses propres dés | `runtime/engine-messages.mjs` |
| Attaque : `weapon` (l'item de l'attaque), aide des autres | `runtime/engine-messages.mjs` |
| Test : aide des autres, seulement sur un test raté au DD connu | `runtime/roll-bonus.mjs` |
| Sauvegarde de concentration ratée : dé ou réussite proposés, la concentration tenue si le total atteint le DD | `runtime/concentration.mjs`, `adapter/concentration.mjs` (`readConcentrationSave` rend total, DD, jet) |

### Clé nouvelle `afterRollBonus: { item, activity }` (F3)

Quand le `rollBonus` de l'item `item` du porteur (identifiant) change un échec en réussite, l'activité de cet item est proposée
(« Non » d'abord). Fichiers : `followUp` dans `adapter/inspiration.mjs` ; validation dans `core/content/entry.mjs` ; `ENTRY_KEYS` ;
fusion `replace`.

### `keepsConcentration: true | { school }` (F5)

- `true` : toute concentration.
- `{ school }` : la concentration sur les sorts de cette école, ou d'une liste.
- La liste d'identifiants reste valable.

Fichiers : `validateKeepsConcentration` et `keepsAllConcentration` dans `core/concentration.mjs` ; `concentrationKeptBy` lit l'école dans
`adapter/concentration.mjs`.

### `effectWhile.if.concentratingOn` / `boosted` (F5)

- `concentratingOn: [écoles]` : concentré sur un sort de l'une d'elles.
- `boosted: <carac.>` : l'Amélioration de caractéristique de l'item a augmenté celle-ci. Cela départage les trois effets de Conjuration
  Adept.

Fichiers :
- `effectHolds` : `core/feats.mjs`.
- faits `concentrationSchools` et `boostedAbilityOf` : `adapter/effect-while.mjs`.
- recalcul quand un effet de l'acteur change : `runtime/effect-while.mjs`.

Langues : `RollBonus.After` et `RollBonus.Concentration` en en, fr, pt-BR et it.

## Fait : éléments déclarés, un test chacun (`tests/arcana-unleashed.test.mjs`, « lot 5 »)

| Identifiant | Déclaration |
|---|---|
| lucky-foot | relance sur un 1 naturel, test ou sauvegarde (`reroll.natural: 1`) |
| keyholes-dagger | relance d'une attaque ratée faite avec la dague (`withItem`), activité « Reroll Miss » 1/aube |
| moment-of-prescience | test d20 raté du lanceur : le d20 devient 20 (`reroll.sets: 20`, existant) |
| reweave-fate | jet raté d'une créature vue à 18 m : relance avec Avantage (`others`), puis PV temporaires si réussite (`then`) |
| indomitable-teleport | téléportation proposée après la relance réussie d'Indomptable (`afterRollBonus`) |
| arcane-omens | 1d4 aussi sur la sauvegarde ratée d'une créature vue à 9 m (`others`, complète le lot 2) |
| spell-resistant | 1d6 sur une sauvegarde ratée contre la magie (`magic`) |
| ring-of-dedicated-focus | dé de vie ajouté après une sauvegarde de concentration ratée (activité « plus grand dé ») |
| scholars-anchoring-bangle | sauvegarde de concentration ratée → réussite (`succeed`), Réaction 1/aube |
| boon-of-the-iron-mind | `keepsConcentration: true` |
| focused-conjuration | `keepsConcentration: { school: "con" }` |
| conjuration-adept | les 3 effets « Conjuration Focus » : actif celui de la caractéristique augmentée, pendant une concentration d'Invocation |

## Reportés : lot cible et raison

| Élément / partie | Lot | Raison |
|---|---|---|
| Divination Adept — Réaction Avantage / Désavantage sur le test d'autrui (B10) | 9 | il faut une fenêtre **avant** le d20 d'autrui (le jet n'est pas encore lancé) : le flux des jets du moteur ne s'ouvre qu'après ; un seul élément |
| Familiar Friend — Helpful Friend, Avantage proposé avant un test (B9) | 9 | même fenêtre « avant le jet » ; un seul élément |
| Martialist's Quarterstaff — Croc-en-jambe, Avantage payé avant le jet (N5) | 9 | même fenêtre « avant le jet » |
| Spellguard — Defensive Divination, d20 d'un allié remplacé (B4) | 9 | remplacer un d20 d'autrui par un d20 isolé déjà lancé, sur une attaque contre l'allié ou sa sauvegarde ratée : un seul élément, moment à créer |
| Moment of Prescience — l'attaque qui touche le lanceur : son d20 devient 1 | 9 | fenêtre défensive sur le d20 de l'attaquant (proche de `triggers` `isHit`) ; à voir avec les trois ci-dessus |
| Ring of Dedicated Focus — choix plus grand / plus petit dé, nombre de dés | 9 | `rollBonus` n'a qu'une activité : le plus grand dé, un seul (`@scaling` = 1) |

Les trois fenêtres « avant le jet » (Divination Adept, Familiar Friend, Martialist) pourraient devenir une seule brique au lot 9 : une
question posée par `preRoll` du d20, comme `rollAdvantage`, mais payée et à la Réaction.

## À vérifier au banc

1. **Concentration** : la carte de sauvegarde de concentration porte bien le DD dans `rolls[0].options.target` ; sinon rien n'est
   proposé (garde silencieuse). Bangle : la réussite garde la concentration et supprime la carte de demande. Anneau : la formule
   `(@scaling)d(@attributes.hd.largestFace)` se résout à 1 dé et dépense 1 dé de vie.
2. **Arcane Omens / Reweave Fate** : un allié rate une sauvegarde, la question part au joueur de l'aide (pas à celui qui a raté). Portée
   9 m / 18 m et vue. Réaction dépensée pour Arcane Omens (activité Réaction). Reweave Fate : l'activité « Cast Spell » a l'activation
   « action » dans la donnée — aucune Réaction n'est donc comptée, et l'emplacement de sort est dépensé par dnd5e sans fenêtre (niveau
   par défaut).
3. **Reweave Fate `then`** : PV temporaires sur la créature aidée seulement si le nouveau jet réussit.
4. **Indomitable Teleport** : après la relance réussie d'Indomptable, la question, puis la téléportation par l'activité `teleport` de
   dnd5e (le chemin du moteur pour ce type d'activité, à confirmer).
5. **Spell Resistant** : proposé sur une sauvegarde contre un sort, pas contre un poison ordinaire.
6. **Keyholes Dagger** : seulement sur une attaque ratée avec la dague, et seulement si l'activité « Reroll Miss » a une utilisation.
7. **Lucky Foot** : proposé sur un 1 naturel même si le jet réussit (bonus élevé) ; l'objet a 1 utilisation, sa disparition dépend de la
   donnée.
8. **Conjuration Adept** : l'effet de la bonne caractéristique s'active au début d'une concentration d'Invocation et s'éteint à sa fin.
9. **Règles de la suite** : menu clic droit — rien (questions automatiques) ; animation et son — ceux de l'activité utilisée.
