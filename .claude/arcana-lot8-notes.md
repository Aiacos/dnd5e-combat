# Arcana Unleashed — lot 8 (F8 Épuisement, F9 niveau effectif, F12 moments, F13 dégâts) — notes

Worktree `arcana-lots-suite`, branche `claude/arcana-lots-suite`, rien de commité. Patch : `.claude/arcana-lot8.patch` (1170 lignes,
fichiers nouveaux ajoutés en fin de patch par `git diff --no-index`). `npm run reference` relancé (HOOKS, CONTENT, API, surface.json).
`npm test` : 361 fichiers, 3629 tests verts.

## Briques nouvelles (génériques)

### F12 — cinq moments nouveaux (`core/triggers.mjs` MOMENTS)
Tous passent par `fireTargetWindow` existant (runtime/reactions.mjs) : même fenêtre, même `reactionsOf`/`askReaction`, même coût.
- `attackHits` / `attackMisses` : fenêtre **de l'attaquant** après le verdict (écho d'attaque d'`engine-commands.mjs`, avant la
  table des maladresses). Source = première créature touchée / ratée (cibles non « unaffected »). `windowAttackOutcome`.
- `dealsDamage` : fenêtre de l'**auteur** des dégâts appliqués par le moteur (à côté de `isDamaged`, même commande `window`).
  Source = première créature blessée autre que l'auteur. `windowDealsDamage`. Toute source passant par `applied()`.
- `becomesBloodied` : la créature passe sous la moitié de ses PV max (effectiveMax), sans tomber à 0. Route `updateActor`
  (exécuteur), via `options.dnd5e.hp` (PV avant mise à jour, posé par dnd5e). Ignore repos et avancement.
- `seesDrop` : une créature tombe à 0 ; toutes les autres qui la voient, même plan, non-objets, reçoivent la fenêtre ; source =
  la créature tombée. Même route. (Death's Master s'y branchera au lot 9.)
Non-régression : `isHit`/`isMissed`/`isDamaged` inchangés (ajouts à côté, pas dedans).

### Étapes de fenêtre
- `use.cost: "bonus" | "action"` : l'utilisation se paie avec cette action au lieu de la Réaction (flag message `cost`, lu par
  `turn.mjs` comme avant ; `reaction: false`). Interdit avec `free`. Sans `cost` : comportement d'avant.
- `retarget: { within, units }` (seulement à `attackMisses`, avec un `use`) : l'activité ratée est rejouée gratuitement contre une
  autre créature visible, vivante, à `within` de la créature ratée (choix de l'attaquant s'il y en a plusieurs, notice sinon).

### F8 — Épuisement (`core/hp-moments.mjs` pur + `runtime/hp-moments.mjs`)
- Clé `locksExhaustion: true` : tant que l'acteur porte un effet appliqué issu d'un tel objet, une hausse de
  `system.attributes.exhaustion` est ramenée au niveau courant (`preUpdateActor`) ; notice « pas d'Épuisement en plus » à tous,
  son `stage`/échec. Les baisses passent.
- Clé `exhaustionOnUse: { item, by? }` : quand l'acteur utilise l'objet d'identifiant `item`, l'Épuisement que la donnée fait
  consommer est retiré de la consommation (`dnd5e.preActivityConsumption`, sinon dnd5e refuse à 0), puis −`by` (1) niveau s'il y
  en a (`postUseActivity`), notice « un niveau en moins », son `stage`/succès.

### F13 — dégâts de l'arme (`core/weapon-damage.mjs` pur + runtime)
- Clé `weaponDamage: { activity, ammunition? }` : au jet de dégâts de cette activité (`preRollDamageV2`), ajoute les dégâts de base
  de l'arme équipée (tirant des munitions si demandé) via `getDamageConfig` de son attaque (modificateur compris). Sans arme :
  avertissement. Exception ajoutée à `tests/circulation.test.mjs` (arme : jamais lancée avec un emplacement).

## Déclarations (content/arcana-unleashed.mjs)
- **Grave Power** : `exhaustionOnUse: { item: "arcane-recovery" }` (donnée corrigée et règle ensemble, §2) — garde l'ignore de
  résistance nécrotique. « En tenant le grimoire » : à la table.
- **Harvest Undead** : Réaction à `becomesBloodied` (soin). Réduire un mort-vivant contrôlé à 0 : à la table.
- **Curving Shot** : `attackMisses` + munition, `use` coût Action bonus + `retarget` 60 ft.
- **Piercing Shot**, **Seeking Shot** : `weaponDamage` (munitions).
- **Spell Duelist's Trophy** : Dispelling Touch offert à `attackHits` d'une attaque de sort au CàC, sur la créature touchée.
- **Blood Amulet** : charge offerte à `dealsDamage`, sauvegarde de la créature blessée.
- **Iron Body** : `locksExhaustion`.

## Reportés au lot 9 (avec raison)
- **Waves of Exhaustion** (F8 réversible plafonné) : niveaux comptés par sort et retirés à sa fin + question de donnée sur
  l'activation ; demande un registre par sort.
- **F9 entier** (Split Enchantment, Empowered Transmutation, Undead Thralls) : il faut remettre à l'échelle le clone d'objet que
  dnd5e prépare dans `_prepareUsageScaling` (interne `_embeddedPreparation`), plus un choix du joueur, un compte d'usages et les
  filtres école/effet. Undead Thralls attend en plus V3 du banc. Aucun code risqué écrit.
- **Death's Master** (F12) : explosion centrée sur le mort-vivant, dés tirés de ses DV restants ; le moment `seesDrop` est prêt.
- **Vestige Recovery** (F12 « tomberait à 0 ») : avant application, et le vestige a `vanishesAtZero` — à concevoir avec lui.
- **Dissuader Repel** (N6, réaction à l'entrée à portée) : doit interrompre le trajet, comme les actions préparées / `reactiveStrike`.
- **Erupting Spellpower / Soothing Familiar** (plancher 1–2 → 3) : un `ask` sur un jet de dégâts de sort hors attaque, et une aura
  sur les dés de soin.
- **Evocation Adept** (dés de vie ajoutés aux dégâts) : DV dépensés, formule selon le dé.
- **Namer's Needle** (N4, critique après le toucher) : à concevoir avec ce que le lot 1 a posé.

## À vérifier au banc / en jeu
- Curving Shot : Action bonus bien décomptée, la nouvelle attaque part contre la cible choisie.
- Trophée : l'activité lancée vise bien la source (créature touchée).
- Blood Amulet : proposée que l'amulette soit portée/harmonisée ou non (pas de filtre d'équipement).
- Iron Body : un Épuisement venant d'un changement d'ActiveEffect n'est pas couvert (seulement les mises à jour de l'acteur).
- Weapon damage : la moitié sur sauvegarde réussie s'applique bien aux deux jets.
- Fenêtres Ensanglanté et chute à 0 : ouvertes une seule fois, sur l'exécuteur.
- Grave Power : Arcane Recovery utilisable à 0 Épuisement, et −1 sinon.
