# Arcana Unleashed — lot 6 « F4 : fins d'enchantement, F7 : munitions, F10 : composantes »

Worktree `.claude/worktrees/arcana-lots-suite`, branche `claude/arcana-lots-suite`. **Rien de commité.** Les lots 1 à 5 étaient indexés
avant de commencer (`git diff` vide vérifié) : `.claude/arcana-lot6.patch` ne contient que le lot 6.

- **Patch** : `.claude/arcana-lot6.patch`, 1 231 lignes. Il contient `git diff` (22 fichiers suivis), puis les 6 fichiers nouveaux en
  `git diff --no-index`.
- **Fichiers nouveaux** (non suivis avant le `git add -A` final) :
  - `module/scripts/core/components.mjs`, `adapter/components.mjs`, `runtime/components.mjs` (F10) ;
  - `module/scripts/core/ammunition-hit.mjs`, `runtime/ammunition-hit.mjs` (F7) ;
  - `tests/ammunition-components.test.mjs` (tests du moteur, dont non-régression).
- **`npm test` : 359 fichiers, 3597 tests verts (1 ignoré).** `docs/reference/` régénéré.

## Principe

Comme au lot 5 : on étend l'existant, et chaque option est facultative. Un contenu qui ne la déclare pas se comporte comme avant.

| Point | Comportement sans déclaration |
|---|---|
| `hitRider` sans `ammunition` | aucun filtre nouveau |
| `oncePerTurn: true` | marque de l'item, comme avant |
| `perTurn` | demande toujours `oncePerTurn` (vrai ou une clé) |
| Composantes | sans règle `spellComponents`, `waivedFor` rend un ensemble vide : Silence, main libre, cachette et Contresort inchangés (test « non-regression ») |
| `effectEnds` | ne voit en plus que les enchantements posés sur un item, dont l'origine déclare `effectEnds` avec l'id de leur profil. Une règle existante ne visait aucun enchantement : elle ne change pas |

## F7 : munitions

### `hitRider.ammunition: true` et `oncePerTurn: "<clé>"`

- `ammunition: true` : seulement une attaque qui tire une munition. Le moteur lit la munition nommée par la carte d'attaque
  (`AttackMessageData.ammunition` de dnd5e), sinon la propriété Munitions (`amm`) de l'arme.
- `oncePerTurn: "<clé>"` : une marque par tour partagée par tous les items qui la nomment. Les 8 options de Tir arcanique partagent
  `"arcane-shot"`. Au lot 2, la limite comptait par option.

Fichiers : `riderOptions` et `firesAmmunition` dans `adapter/smite.mjs`, validation dans `core/content/extras.mjs`.

### Clé nouvelle `ammunitionHit: { activity, wounds? }` (N1)

Elle se déclare sur un item de munition. Quand une attaque qui l'a tirée touche, le MJ actif joue, à la résolution, l'activité de la
munition sur chaque créature touchée. Avec `wounds: true`, seulement sur celles qui ont subi des dégâts.

- **Activité de sauvegarde** : jouée par la carte de sauvegarde du moteur (`strikeAgainst`, comme la sauvegarde d'une faveur).
- **Autre activité** : utilisée sur la créature (`useOn`). Les clés de la munition (`dispel`, `noReactions`) jouent alors comme pour
  toute utilisation.

Fichiers : `core/ammunition-hit.mjs` (pur), `runtime/ammunition-hit.mjs`.

### Déclarations F7

| Élément | Déclaration |
|---|---|
| Banishing, Beguiling, Enfeebling, Grasping, Shadow Shot | `arcaneShot` : `ammunition: true`, `oncePerTurn: "arcane-shot"` (au lieu de `weapons: simpleR/martialR`) |
| Ever-Ready Shot | `regainOnInitiative: { item: "arcane-shot", upTo: 1 }` (existant) |
| Dispelling Ammunition ×5 (flèche, carreau, bille de fronde, balle d'arme à feu, aiguille) | `ammunitionHit { activity RzZlVb6EX2tbSZsN, wounds }` + `dispel { upTo: 3, beyond: "none" }` |
| Goading Ammunition ×5 | `ammunitionHit { activity ZmDXxcujlFLeb3de }` (sauvegarde Cha DD 13) + `noReactions` |

## F10 : composantes

### Clé nouvelle `spellComponents: règle | règle[]`

Forme d'une règle : `{ waive, school?, slot?, granted?, atWill?, costly? }`.

| Champ | Sens |
|---|---|
| `waive` | les composantes dont le porteur se passe : `vocal`, `somatic`, `material` |
| `school` | seulement les sorts de cette école |
| `slot: true` | seulement un sort lancé avec un emplacement |
| `granted` | seulement le sort que cet item a accordé par cette progression (`advancementOrigin` de dnd5e) |
| `atWill: true` | avec `granted` : ce sort part sans emplacement (`consume.spellSlot: false`) |
| `costly: true` | lève aussi une composante matérielle coûteuse ou consommée. Sans lui, celle-ci reste |

Effets dans le moteur :

- **V levée** : Silence ne bloque pas (`verbalBlockOf`), et la cachette tient (`runtime/hide.mjs`).
- **S levée** : pas de contrôle de main libre (`somaticBlockOf`, qui reçoit maintenant la configuration d'utilisation pour savoir si un
  emplacement est dépensé).
- **Plus aucune composante** : pas de Contresort, comme Sort subtil (`runtime/gates.mjs`).
- Un objet d'équipement compte seulement porté, et harmonisé s'il l'exige (`wornOrNotEquipment`).

Fichiers : `core/components.mjs` (pur) ; `adapter/components.mjs` (`waivedFor`, `atWillCast`) ; `runtime/components.mjs` (sort à
volonté, inscrit avant registerTurn).

### Déclarations F10

| Élément | Déclaration |
|---|---|
| Enchantment Adept | `{ waive: [V, S, M], school: "enc", slot: true }` |
| Illusion Adept | `{ waive: [V, S, M], school: "ill", slot: true }` |
| Spell Duelist's Trophy | `{ waive: ["somatic"], slot: true }` (harmonisé) |
| Mastered Abjuration … Transmutation (×8) | `{ waive: [V, S, M], granted: "dmBX0iiHGU3WSvLT", atWill: true, costly: true }` |

Les 8 écoles portent la même progression « Rote Casting ». La règle se lit sur le sort accordé, si bien que les fiches déjà créées sont
couvertes sans macro ni `dataFixes`. C'est ce qui manquait au lot 1, où la correction de l'avancement venait après la création.

### Spell Component Ring (N16) : rien à faire

Le moteur ne refuse jamais un sort pour sa seule composante matérielle. `somaticBlocked` ne regarde que S, et M ne sert qu'à autoriser
le focaliseur. La main libre pour M n'est donc jamais exigée : rien à déclarer.

## F4 : fins d'enchantement (lecture du code, pas de banc)

### Formes de la Keyholes Dagger : code écrit, la lecture le montrait nécessaire

1. **La donnée ne finit rien.** Les profils des trois activités « Transform Weapon » sont distants (`…REMOTE`, pack `effects`) et n'ont
   ni durée ni expiration.
2. **`effectEnds` ne voyait pas ces enchantements.** Il ne traitait que les effets des acteurs : `actor.effects` dans
   `runtime/cantrips.mjs`, `expire`, et un retour immédiat dans `onPreCreateEffect` pour un parent non acteur. Or l'enchantement est
   posé sur l'item.
3. **Il faut reconnaître l'enchantement par son profil.** dnd5e `applyEnchantment` (dnd5e.mjs:37440) pose un clone **sans** `addSource`
   et avec un id neuf : ni `duplicateSource` ni `compendiumSource` ne pointent vers l'effet distant. Mais il garde
   `flags.dnd5e.enchantmentProfile` = l'id du profil (`T0MhUhLbFRREMOTE`…). `comesFromItemEffect` seul ne le reconnaîtrait pas.

Ce qui est fait :

- `effectEnds` voit aussi les enchantements posés sur les items de l'acteur, comme `endsWhen` (§447) : supprimés, ou éteints s'il
  s'agit du profil propre (§525, `switchOffProfile`, exporté de `runtime/endings.mjs`).
- `effectEnds` reconnaît un enchantement par `enchantmentProfile`.
- Le tour de pose est noté, pour `currentTurnEnd`.
- Déclaration : `keyholes-dagger.effectEnds`, les **25 ids de profil** (2 + 9 + 14) → `casterTurnStart`. Le porteur de la dague est
  le « lanceur », donc la fin tombe au début de son prochain tour.

### Reportés F4 (lot 9)

| Élément | Raison |
|---|---|
| Prismatic Rune — 5 conversions | Il faudrait une brique « enchantement retiré après les dégâts du sort ». `oneAttack` ne joue qu'après une **attaque** : un sort à sauvegarde n'y passe pas. Et à la lecture, les changements `system.damage.types` visent un champ que les sorts de dnd5e 6 n'ont pas (les dégâts sont dans les activités) : la conversion elle-même ne fait sans doute rien. À vérifier au banc avant tout code (point 6) |
| Darkening Ammunition (Magical Ammunition, priorité basse) | L'effet vient du pack `effects`, posé par un comportement de région `applyActiveEffect` ; `dataFixes` et `effectChanges` ne l'atteignent pas, et la zone d'une activité « inst » n'est jamais retirée. Il faut deux briques, pour un élément de priorité basse |

## Autres reports

| Élément | Lot | Raison |
|---|---|---|
| Bursting Shot | 9 | zone centrée sur la créature touchée : le lot 1 l'a rendue plaçable à la main (`range: any`) ; la placer d'elle-même sur la cible est une brique de zone |
| Piercing Shot, Seeking Shot | 9 | sauvegarde qui remplace le jet d'attaque **et** ajoute les dégâts de l'arme ; plus, pour Seeking, une cible hors de vue vue dans la dernière minute |
| Curving Shot | 9 | moment « l'attaque de l'acteur rate » côté attaquant |
| Spell Duelist's Trophy — Dissipation au toucher d'une attaque de sort au corps à corps (N9) | 9 | moment à créer |

## À vérifier au banc

1. **Tir arcanique** :
   - proposé sur un arc ou une arbalète (munition nommée sur la carte), pas sur une arme de jet ;
   - une seule option par tour, toutes options confondues ;
   - une seule utilisation dépensée (la consommation propre des activités n'est pas jouée par `strikeAgainst`).
2. **Dispelling Ammunition** : la carte d'attaque porte bien `system.ammunition`, puis `useOn` sur l'activité utilitaire crée une
   carte d'utilisation **avec la cible**. C'est ce que lit `runtime/dispel.mjs` : il faut la cible posée côté MJ, sur la scène qu'il
   regarde. Avec la dernière munition de la pile, si dnd5e la détruit, rien n'est joué (journal).
3. **Goading Ammunition** : sauvegarde Cha DD 13 sur la cible touchée ; l'effet « No Reactions » posé a bien la munition pour origine,
   si bien que `noReactions` bloque ses Réactions jusqu'au début de son tour.
4. **Adepts / Trophée** :
   - sort d'Enchantement à emplacement sous Silence : il part ;
   - mains pleines : pas de refus ;
   - pas de fenêtre de Contresort chez l'ennemi ;
   - un sort mineur (sans emplacement) reste soumis aux composantes ;
   - le Trophée seulement harmonisé.
5. **Écoles maîtrisées** :
   - le sort de niveau 1 accordé porte `advancementOrigin` = « <id du don sur la fiche>.dmBX0iiHGU3WSvLT » ;
   - il part sans emplacement même à 0 emplacement : la fenêtre de dnd5e ne force-t-elle pas la case « dépenser un emplacement » ?
   - Silence ne le bloque pas.
6. **Keyholes Dagger** :
   - après « Transform Weapon », l'enchantement porte `flags.dnd5e.enchantmentProfile` = un id `…REMOTE` ;
   - il disparaît au début du prochain tour du porteur, et la dague reprend sa forme ;
   - hors combat, rien ne la fait tomber (comme les autres `effectEnds`).
7. **Prismatic Rune** : la conversion change-t-elle vraiment le type des dégâts du sort ? Cela décide de la brique du lot 9.
8. **Règles de la suite** :
   - menu clic droit : rien de nouveau, tout est automatique ;
   - animation et son : ceux de l'activité jouée ;
   - retour visuel : carte de sauvegarde ou de dissipation pour tous.
