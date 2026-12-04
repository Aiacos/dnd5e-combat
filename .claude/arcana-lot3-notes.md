# Arcana Unleashed — lot 3 « F1 : après le lancer de son propre sort »

Worktree `.claude/worktrees/arcana-lots-suite`, branche `claude/arcana-lots-suite`. **Rien de commité.** Les lots 1 et 2 étaient indexés
(`git add -A`) avant de commencer : `.claude/arcana-lot3.patch` ne contient que le lot 3.

- **Patch** : `.claude/arcana-lot3.patch`, 945 lignes, 22 fichiers. Il contient `git diff` (18 fichiers suivis), puis les quatre fichiers
  nouveaux en `git diff --no-index`.
- **Fichiers nouveaux, non suivis avant le `git add -A` final** :
  - `module/scripts/core/after-cast.mjs` : la partie pure (validation, filtres, action, niveau)
  - `module/scripts/adapter/after-cast.mjs` : lecture du lancer et des cibles possibles
  - `module/scripts/runtime/after-cast.mjs` : l'écoute et l'exécution, sur le MJ actif
  - `tests/after-cast.test.mjs` : 18 tests unitaires du moteur
- **`npm test` : 356 fichiers, 3520 tests verts (1 ignoré).**

## Brique ajoutée : clé `afterCast` (générique)

Le moment existant `castsSpell` (Contresort) est une **porte avant** le lancer, pour une créature **hostile**. F1 est autre chose :
le porteur vient de lancer **son propre** sort. Je l'ai donc fait comme une clé d'entrée, sur le modèle d'`afterSneak` et de la
recharge de l'Égide arcanique (`adapter/absorb.mjs`). Elle n'est pas devenue un moment de `triggers` : ses actions (proposer,
jouer, regagner) n'ont rien d'une étape de réaction, et ses filtres portent sur le lancer, pas sur des faits.

```
afterCast: rule | rule[]
rule = {
  activity?   id (ou liste, sur le lanceur seulement : une seule question, un bouton par activité)
  regain?     true — l'item regagne une utilisation dépensée (rien n'est demandé)
  ask?        false — l'activité est jouée sans question (par défaut : proposée, « Personne » en premier)
  target?     "self" (défaut) | "spellTarget" (une cible du sort) | "creature" (une créature vue, à portée de l'activité)
  creatureTypes?  avec spellTarget / creature : seulement ces types (Vitalité des morts-vivants)
  scaling?    "slot" — l'activité est utilisée au niveau de l'emplacement (@scaling = ce niveau)
  // filtres
  school?     "abj" | "con" | "div" | "enc" | "evo" | "ill" | "nec" | "trs", ou une liste
  slot?       true — sort lancé avec un emplacement (ni tour de magie, ni sort inné ou d'objet)
  minLevel?   niveau de lancement minimal (1–9)
  castTime?   "action" | "bonus" | "reaction", ou une liste (activation de l'activité de lancement)
  does?       "heal" | "cure" | "summon", ou une liste (l'un d'eux)
  ownTurn?    true — à son tour (ou hors combat)
}
```

Branchements dans le moteur :

| Rôle | Fichier |
|---|---|
| Fonctions pures `validateAfterCast`, `castMatches`, `afterCastAction`, `scalingFor`, `afterCastRules`, `afterCastActivities` | `core/after-cast.mjs` |
| Validation | `core/content/entry.mjs` |
| Déclaration de la clé dans `ENTRY_KEYS` | `core/content/enums.mjs` |
| Fusion (`deep`) | `core/content/merge.mjs` |
| Documentation de la clé | `core/content.mjs` (en-tête) |
| `castOf(message)` et `afterCastCandidates` | `adapter/after-cast.mjs` |
| Écoute `createChatMessage` (usage, MJ actif, file `after-cast:<id>`) | `runtime/after-cast.mjs` |
| Question au propriétaire par `askChoice` | `runtime/after-cast.mjs` |
| Utilisation : `activity.use` sans fenêtre, soin lancé ici comme `runtime/felled.mjs` | `runtime/after-cast.mjs` |
| Regain : `uses.spent − 1`, puis la carte `DND5ECOMBAT.Recharge` | `runtime/after-cast.mjs` |
| `registerAfterCast` au niveau Intégral | `dnd5e-combat.mjs`, `core/levels.mjs` |

Comment le moteur lit le lancer :
- **Niveau** : niveau du sort + `message.system.scaling` (champ du message d'utilisation de dnd5e 6.1).
- **Emplacement** : niveau 1 ou plus, et méthode `spell`, `prepared`, `always` ou `pact`.
- **« soigne »** : l'activité utilisée est de type `heal`.
- **« invoque »** : l'activité utilisée est de type `summon`.
- **« retire un état »** : l'entrée Core du sort porte `cures`, `curesAll` ou `endsCurses`.

Autres changements :
- Langues : `AfterCast.Question` et `AfterCast.Yes` en en, fr, pt-BR et it.
- `docs/reference/` régénéré (`npm run reference` : `CONTENT.md`, `API.md`, `HOOKS.md`).
- Trois tests de garde mis à jour :
  - `load.test.mjs` : ordre des abonnés à `createChatMessage`.
  - `circulation.test.mjs` : exception justifiée, le soin d'une aptitude n'est pas un sort.
  - `content.test.mjs` : liste des identifiants, +8.
- Le motif interdit `.use(config,` est évité (objet écrit en ligne, comme dans `felled` et `after-sneak`).

## Faits : 10 éléments, un test chacun dans `tests/arcana-unleashed.test.mjs`

| Identifiant | Déclaration |
|---|---|
| modify-magic | Fortifying Spell proposé sur une cible du sort (coût : Conduit divin, par l'activité) |
| dispelling-recovery | après un sort à emplacement qui soigne ou retire un état : Dissipation de la magie (activité « cast », 1/repos court) proposée sur une cible du sort |
| necromancy-spellbook (Vitalité des morts-vivants, reporté du lot 2) | soin d'un mort-vivant vu à 18 m après un sort de Nécromancie à emplacement, au niveau de l'emplacement |
| instinctive-charm | recharge après un sort d'Enchantement à emplacement |
| divination-adept | recharge après un sort de Divination à emplacement |
| arcane-artist | Inspiring Magic proposé après un sort d'Illusion (tours de magie compris), sur une créature vue à 9 m |
| abjuration-adept | Protective Ward après un sort d'Abjuration à emplacement, au niveau de l'emplacement, soi ou une créature vue à 9 m |
| necromancy-adept | Life Manipulation (plus petit ou plus grand dé de vie, une seule question) après un sort de Nécromancie à emplacement |
| transmutation-adept | Magical Augmentation à son tour, après un sort de Transmutation à emplacement, au niveau de l'emplacement |
| spell-subterfuge | Shrouding Spells proposé après un sort d'une action à emplacement ; `basicActions` Foncer + Se cacher (clé existante) |

## Reportés : lot cible et raison

| Élément / partie | Lot | Raison |
|---|---|---|
| Durable Summons (Convocations durables) | 4 (F2) | la cible est l'invocation qui arrive : « à la pose », pas « après le lancer » ; plus la fin aux PV temporaires épuisés |
| Splintered Summons (Convocations éclatées) | 4 (F2) | deux exemplaires à PV / 2 |
| Split Enchantment (Enchantement partagé) | 8 (F9) | niveau effectif +1 gratuit |
| Empowered Transmutation (Transmutation renforcée) | 8 (F9) | niveau effectif +1 gratuit |
| Modify Magic — Tenacious Spell | 9 | malus d'1d6 à la prochaine sauvegarde contre le même sort |
| Instinctive Charm — redirection de l'attaque | 9 | attaque ratée redirigée sur une autre cible, même jet |
| Divination Adept — Réaction Avantage / Désavantage | 5 (F3) | fenêtre sur le d20 d'autrui |
| Necromancy Adept — + niveau de l'emplacement au soin | 9 | absent de la formule des données (`(@scaling)d…` compte les dés de vie) : correctif de données ou formule à part |
| Arcane Artist — Inspiration héroïque donnée | 9 (F15) | l'activité est vide ; le MJ la donne à la main |
| Spell Subterfuge — incanter sans se révéler derrière un abri | 9 (B15) | voisin de `sniper` |

## À vérifier au banc

1. **Échelle** : `scaling: "slot"` donne bien `@scaling` = niveau de l'emplacement. Le passage par `activity.use({ scaling })` sur une
   aptitude (`consumption.scaling.allowed: true`) se lit dans le code de dnd5e, mais n'a pas été joué. À tester sur Abjuration Adept,
   Undead Vitality et Transmutation Adept (vitesse +5 pi × niveau).
2. **Niveau de lancement** : il est lu dans `message.system.scaling`. Remarque en passant : la recharge de l'Égide arcanique lit
   `message.system.level`, champ que le modèle de message d'utilisation de dnd5e 6.1 ne déclare pas. À vérifier (suivi possible,
   hors lot).
3. **Modify Magic** : aucun filtre d'emplacement (le relevé dit « au lancement d'un sort »). La question vient après chaque sort qui a
   une cible. À confronter au livre ; si c'est trop insistant, ajouter `slot: true`.
4. **Dispelling Recovery** : l'activité `cast` (Dissipation de la magie) lancée par le moteur sur une cible du sort. Le sort lancé passe
   par le chemin du moteur et la dissipation joue. Sans cible (soin sur soi), rien n'est proposé.
5. **Cibles posées chez le MJ** : `canvas.tokens.setTargets` tourne sur le client du MJ, comme `after-sneak`. Vérifier la carte côté
   joueur.
6. **Consommation** : Conduit divin (Modify Magic) et dés de vie (Necromancy Adept) sont bien dépensés par dnd5e à l'utilisation sans
   fenêtre.
7. **« Retire un état »** : il se lit seulement sur les entrées Core (`cures`, `curesAll`, `endsCurses`). Un sort qui retire un état
   sans entrée Core ne compte pas.
8. **Règles de la suite** :
   - Menu clic droit : rien, la proposition est automatique.
   - Animation et son : ceux de l'activité utilisée (`darsh-animations` par identifiant), à vérifier.
