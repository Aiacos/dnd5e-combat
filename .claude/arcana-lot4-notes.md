# Arcana Unleashed — lot 4 « F2 : invocations et familiers »

Worktree `.claude/worktrees/arcana-lots-suite`, branche `claude/arcana-lots-suite`. **Rien de commité.** Les lots 1 à 3 étaient indexés
avant de commencer (`git diff` vide vérifié) : `.claude/arcana-lot4.patch` ne contient que le lot 4.

- **Patch** : `.claude/arcana-lot4.patch`, 721 lignes. Il contient `git diff` (21 fichiers suivis), puis les trois fichiers nouveaux en
  `git diff --no-index`.
- **Fichiers nouveaux, non suivis avant le `git add -A` final** :
  - `module/scripts/core/on-summon.mjs` : la partie pure (validation, filtres)
  - `module/scripts/runtime/on-summon.mjs` : l'écoute `dnd5e.postSummon` et l'utilisation
  - `tests/on-summon.test.mjs` : 12 tests du moteur (`onSummon`, `tempHpGone`, nombre d'attaques)
- **`npm test` : 357 fichiers, 3533 tests verts (1 ignoré).**

## Briques ajoutées (génériques)

### B1 — nombre d'attaques selon le niveau d'invocation (aucune clé)

Le texte d'Attaques multiples est lu au niveau où la créature a été invoquée (`flags.dnd5e.summon.level`, posé par dnd5e). Rien à
déclarer : toute créature invoquée dont le texte suit ces tournures en profite.

| Tournure lue | Réécrite en |
|---|---|
| « a number of [[/item X]] attacks equal to half the spell's level » | « N [[/item X]] attacks », N = max(1, ⌊niveau / 2⌋) |
| « a number of attacks equal to the spell's level » | « N attacks », N = niveau |
| « 3 attacks when summoned with a 6th- or 7th-level spell slot, or 4 attacks when summoned with an 8th- or 9th-level spell slot » | la clause de ce niveau (sinon la plus haute dont le minimum est atteint) |

Le jet en ligne qui affiche le nombre (`[[floor(@flags.dnd5e.summon.level / 2)]]`) et « (round down …) » sont retirés avant la lecture.
Sans niveau d'invocation, le texte reste tel quel (aucun plan, comme avant).

| Rôle | Fichier |
|---|---|
| `atSummonLevel(html, level)` ; `parseMultiattack(html, { names, summonLevel })` | `core/multiattack.mjs` |
| Le niveau lu sur l'acteur invoqué | `adapter/multiattack.mjs` `multiattackOf` |

Créatures couvertes : Battle Familiar (3 profils), Summon Plant (3 esprits), Summon Dinosaur (Ankylosaure, Tricératops, Tyrannosaure).

### `onSummon` — une aptitude jouée sur chaque créature invoquée, à son arrivée (clé d'entrée)

```
onSummon: rule | rule[]
rule = {
  activity    id de l'activité de l'aptitude, utilisée sans question sur chaque créature posée (soin lancé, effets posés)
  school?     école du sort qui invoque, ou une liste
  slot?       true — sort lancé avec un emplacement
  minLevel?   niveau d'invocation minimal (1–9)
}
```

Les filtres sont ceux d'`afterCast` (`castMatches`), lus sur le sort d'invocation au niveau d'invocation. Une invocation qui ne vient pas
d'un sort ne compte jamais.

| Rôle | Fichier |
|---|---|
| `validateOnSummon`, `onSummonRules`, `summonMatches` | `core/on-summon.mjs` |
| Validation, `ENTRY_KEYS`, fusion `deep`, documentation | `core/content/entry.mjs`, `enums.mjs`, `merge.mjs`, `core/content.mjs` |
| `summonCastOf(activity, level)` : le sort d'invocation lu comme un lancer | `adapter/after-cast.mjs` |
| Écoute `dnd5e.postSummon` (client qui invoque, propriétaire du lanceur), file `on-summon:<activité>` | `runtime/on-summon.mjs` |
| Utilisation : `useOn` du lot 3, désormais exporté (cible posée, `activity.use` sans fenêtre, soin lancé) | `runtime/after-cast.mjs` |
| `registerOnSummon` au niveau Intégral | `dnd5e-combat.mjs`, `core/levels.mjs` |

### `endsWhen.tempHpGone` — fin quand les PV temporaires du porteur sont épuisés

Nouvelle fin générique de `endsWhen` : `tempHpGone: true`. Quand `system.attributes.hp.temp` d'un acteur passe à 0 (ou vide), ses effets
dont l'item d'origine porte cette règle prennent fin, avec la carte et le texte flottant habituels (`FinGenerique.tempHpGone`, en, fr,
pt-BR, it).

| Rôle | Fichier |
|---|---|
| Validation | `core/content/entry.mjs` `validateEndsWhen` |
| `onTempHpGone`, appelé par `onUpdateActor` | `runtime/endings.mjs` |
| Documentation | `core/content.mjs` (`endsWhen`) |

## Fait : éléments déclarés, un test chacun (`tests/arcana-unleashed.test.mjs`, « lot 4 »)

| Identifiant | Déclaration |
|---|---|
| battle-familiar | `summon { initiative: "own", replaces: true, vanishesAtZero: true, vanishesWithCaster: true }` ; nombre d'attaques par B1 |
| durable-summons | `onSummon { activity: DtYfx2U0H0qg3kz1, school: "con", slot: true }` + `endsWhen { tempHpGone: true }` |
| elemental-familiar | `effectsIf { "target.sizeAtMost": "med" }` (Energy Pulse : À terre seulement taille M ou moins) |
| 9 créatures invoquées | B1, sans déclaration (tests moteur dans `tests/on-summon.test.mjs`, tournures synthétiques, aucun texte du livre) |

Déjà en place avant ce lot (lot 2) : `summon-plant`, `summon-dinosaur` (initiative après le lanceur, disparition à 0 PV),
`vestige-companion`, le familier du Grimoire de nécromancie.

## Reportés : lot cible et raison

| Élément / partie | Lot | Raison |
|---|---|---|
| Splintered Summons — deux exemplaires à PV / 2 | 9 | dupliquer le token posé, diviser PV max et actuels, lier les deux à la concentration : lourd, un seul élément |
| Battle Familiar — renforcer le familier d'Appel de familier au lieu d'en créer un | 9 | un seul élément ; remplacer les statistiques d'un acteur déjà posé |
| Semblance of Life — changer le vestige en esprit en gardant PV et Pouvoir divin | 9 | « transformer une invocation en place » : un seul élément |
| Vestige Power — résistances du vestige à 9 m de l'occultiste ; Pouvoir divin du vestige au repos court | 9 | « résistances partagées » : un seul élément ; la recharge porte sur l'acteur du vestige, pas sur l'occultiste (`regainOnShortRest` ne le vise pas) |
| Réaction du familier (Warlike Familiar « Intercept Attack », Elemental Familiar Energy Pulse) | 9 | un budget de réaction par acteur invoqué, dépensé par le maître : brique « le familier comme source » trop large pour ce lot |
| Elemental Familiar — émanation centrée sur le familier | 9 | le gabarit de l'activité est posé par le joueur ; centrer sur le familier demande la même brique « familier comme source » |
| Soothing Familiar — 1 ou 2 d'un dé de soins compte 3 près du familier | 8 (F13) | plancher de dé (B6) |
| Familiar Friend — Helpful Friend (Avantage proposé avant un test) | 5 (F3) | fenêtre sur le d20 (B9) |
| Otherworldly Familiar — marche spectrale | 9 | laissée au MJ (B16) |
| Necklaces of the Beastly Familiar (×5) — retour de la transformation à 0 PV temporaires | banc puis 9 | la transformation de dnd5e n'est pas un effet : `endsWhen` ne s'y applique pas ; voir d'abord ce que dnd5e fait seul |
| Undead Thralls — niveau +1 et nombre de morts-vivants | 8 (F9) | attend la vérification V3 du banc |
| Spore Spray, ordres du Compagnon vestige (reportés du lot 2) | 9 | réévalués : rien dans F2 ne les couvre |

## À vérifier au banc

1. **B1** : une Battle Familiar lancée au niveau 5 joue 2 Lacérations ; un dinosaure au niveau 8 joue 4 attaques. Le niveau est bien
   dans `flags.dnd5e.summon.level` de l'acteur posé.
2. **Durable Summons** : à l'arrivée d'un esprit d'Invocation (emplacement), le soin `temphp` (2 × niveau de magicien) et l'effet de
   résistances sont posés par l'utilisation de l'activité. À vérifier : l'effet de l'activité de soin est bien appliqué à la cible par le
   chemin du moteur ; le token cible est bien visé sur le client du joueur.
3. **Fin aux PV temporaires épuisés** : des dégâts qui vident les PV temporaires retirent l'effet de résistances (carte « … n'a plus de
   points de vie temporaires »). Ordre soin / effet : si l'effet arrive avant les PV temporaires, rien ne doit le retirer.
4. **`dnd5e.postSummon` côté joueur** : la brique tourne sur le client qui invoque ; vérifier qu'un joueur sans droits sur le token posé
   peut quand même le viser et que le soin s'applique.
5. **Undead Thralls** : le +1 niveau est-il vu par le compte d'Animation des morts du Core (V3) ?
6. **Illusory Dragon** : « déclaration d'abord » — déjà déclarée au lot 2 (`frightening-appearance`).
7. **Elemental Familiar** : les cinq invocations ajoutées au sort Appel de familier par l'enchantement sont traitées en familier
   (l'entrée `find-familiar` vaut pour toute activité du sort).
8. **Colliers du familier** : retour de la transformation à 0 PV temporaires ou après 10 min, fait par dnd5e ou non.
9. **Règles de la suite** : menu clic droit — rien (automatique) ; animation et son — ceux de l'activité utilisée.
