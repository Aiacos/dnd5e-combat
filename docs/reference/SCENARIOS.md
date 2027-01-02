# Scénarios en jeu

> Généré par `npm run reference` (`tools/reference.mjs`) : ne pas modifier à la main. `npm test` échoue si cette page n'est plus à jour.

1082 scénarios (`tools/scenarios/`), joués dans le client du MJ par le connecteur : `node tools/reload.mjs && node
tools/scenario.mjs <noms>`. **Scène** : vide = l'« Arène de test » ; sinon la scène que le scénario demande (sauté si elle manque).
Les scénarios d'un sous-dossier ne font pas partie de la passe complète : `node tools/scenario.mjs tools/scenarios/<dossier>`. Les
`balayage-*` ne se jouent que nommés. Choisir sans connaître les noms : `--grep <mot>`, `--section <§>`, `--scene <nom>` ; `--list` montre
la sélection sans rien jouer.

## Passe complète

| Scénario | Scène | § | Ce qu'il vérifie |
|---|---|---|---|
| `a-terre` |  | §17.1 | Mort / Inconscient à 0 PV, même hors combat |
| `abri-a-terre` |  | §626 | house rule: a Prone creature gives no cover unless larger (§626) |
| `abri-etat` |  | §624 | "No cover", and a hand-set cover replaces the calculation (§624) |
| `abri-grande-cible` |  |  | cover of a Large target: one square at a time, and no cover from a creature sharing its space |
| `abri-grille` |  | §468 §200 §476 | un sort et une attaque passent à travers des barreaux (§468, §476) |
| `abri-grotte` |  | §239 | case coupée par un mur de grotte : pas d'abri derrière soi |
| `abri-ignore-objet` |  | §521 | attackIgnoresCover (#245) |
| `abri-niveaux` | keep | §587 | creature cover is judged on the fighters' levels, not on the level shown |
| `abri-vol` |  | §586 | an interposed creature covers only at its height (flying above the line, or under a flying target) |
| `abri` |  |  | créature interposée, abri partiel +2 |
| `ac-reactions-cover-crit` |  |  | reactions that raise the AC: cover counted once, a Critical Hit on a 19 can be stopped (#452) |
| `accepted-teleport-wall` | Arène des refus |  | an accepted teleport lands behind a wall, one that cannot happen costs nothing, GM and player |
| `action-au-choix` |  | §65 | Nimble Escape asks Disengage or Hide first |
| `actions-tour` |  | §15.2 | Pointe, Dague, Dague en main secondaire |
| `activite-sous-effet` |  | §486 | activité permise seulement sous un effet (whileEffect / unlessEffect), refus forçable |
| `agrandissement` |  | §16.58 | Agrandissement (token 2×2), Rapetissement, retour à la taille d'origine |
| `aiacos-484-inspiring-commander` | Arène des refus |  | Inspiring Commander: immune to Charmed and Frightened, on the GM's side and the player's |
| `aiacos-485-gm` |  |  | eleven magic items of the Dungeon Master's Guide, on the GM's side |
| `aiacos-485-player` | Arène des refus |  | magic items of the Dungeon Master's Guide used by a player |
| `aiacos-486-caster` |  |  | Player's Handbook, second lot: Tandem Footwork, Tides of Chaos, Expert Divination |
| `aiacos-486-combat` |  |  | Player's Handbook, second lot: the combat features, on the GM's side |
| `aiacos-486-places` |  |  | Player's Handbook, second lot: teleports, light, huts, summons, 0 Hit Points |
| `aiacos-486-player` | Arène des refus |  | Player's Handbook, second lot: used by a player |
| `aim-stack-flier` |  |  | a creature under a flier: Tab chooses it, the frame, the banner and the Armor Class follow, the click takes it, GM and player |
| `aim-stack-group` |  |  | a spell for several creatures over a pile: a click adds the chosen token, a second click removes it, Enter launches, GM and player |
| `aim-stack-keys` |  |  | Tab over a pile and its limits: one token, no aim, Ctrl, a text field, a window's button, a door's icon, the dead last, a refused creature, the choice forgotten, GM and player |
| `aim-stack-names` |  |  | a pile and what a player learns: « Creature » for an unreadable name, nothing on the GM's screen, nothing about a hidden token |
| `aim-stack-projectiles` |  |  | Magic Missile over a pile: each click gives a projectile to the chosen token, the choice stays after a click, GM and player |
| `aim-stack-rider` |  |  | a rider on its mount: Tab reaches the one of the pair Foundry does not highlight, the click takes it, GM and player |
| `alerte-mj` |  | §364 §366 §365 | bandeau, carte chuchotée, filtre d'activité, réglage |
| `alias-selecteurs` |  | §579 §580 | an imported copy recognized through an alias, a rule that cites its attack by role |
| `animations-blfx-363` |  |  | DAS · Animations with BLFX 3.6.3: five spells yielded, portal and transmutation circle, force trap shockwave |
| `anneau-etoiles-filantes` |  | §550 | a lightning sphere's damage by the number created (4d12 for 1, 2d6 for 3) |
| `antimagie-cone` |  | §436 | Cône antimagie du tyrannœil, en combat jusqu'au début de son tour suivant |
| `antimagie-diagnostic` |  | §436 | diagnostic des effets magiques non marqués |
| `antimagie-forcage` |  | §436 | sort forcé depuis la Barre de Combat UI et depuis la fiche |
| `antimagie-srd` |  | §436 | Champ antimagie du SRD de dnd5e 6.1 |
| `antimagie` |  | §436 | statut lu, effets suspendus, sort refusé et forçable, attaque ordinaire |
| `apercu-abri` |  | §624 | sources, état posé à la main, cohérence avec le verdict |
| `appel-de-la-foudre` |  | §70 | nuage qui reste, éclair visé dessous, orage déjà là, relance |
| `applicateur-bestiaires` |  | §631 | bestiaries: off by default, creatures' effects indexed on demand, found by creature name, applied, kept as favourite |
| `applicateur-effets` |  | §628 | GM menu entry and its setting, index, bare copy on two tokens, durations, undo, statuses, immunity |
| `applicateur-favoris` |  | §629 | favourites (effects per user, statuses shared with the drawer), recents, a favourite whose source is gone |
| `aptitudes-generiques` |  | §278 §281 §279 | regain à l'initiative, fin d'état au début du tour, dégâts maximaux, empoignade (§278–§281) |
| `arc-energie` |  |  | Energy Bow: Arrow of Restraint instead of the damage, chosen before the attack roll |
| `arcana-aiacos-483-dragon` |  |  | Illusory Dragon: appearance free, breath with the Bonus Action, 60 ft move |
| `arcana-aiacos-483-items` | Arène des refus |  | Master Transmuter's Panacea and Mage's Manacle, used by a player |
| `arcana-benign-transposition` |  |  | Benign Transposition échange les places par téléportation (V2) |
| `arcana-c1-aiguille` |  |  | Namer's Needle : Named Target rend le coup critique, une fois, avec l'aiguille, pas contre l'adamantium |
| `arcana-c1-apres-sort` |  |  | après son sort : Modify Magic (Conduit divin) et Dispelling Recovery (soin, état retiré, cible) |
| `arcana-c1-consommation` |  |  | consommation sans fenêtre : Grave Power (Épuisement), Ring of Dedicated Focus (dé de vie), Diamond Staff (2 charges) |
| `arcana-c1-echelle` |  |  | échelle : Abjuration Adept, Undead Vitality, Necromancy Adept, Transmutation Adept au niveau de l'emplacement |
| `arcana-c1-evocation-adept` |  |  | Evocation Adept : dés de vie ajoutés aux dégâts d'un sort d'évocation, une fois par tour |
| `arcana-c1-tirs-arcaniques` |  |  | Tirs arcaniques : une utilisation, une option par tour, seulement avec des munitions |
| `arcana-c1-vestige` |  |  | Vestige Companion : « Command » ajouté, le vestige agit après l'occultiste et seulement sur ordre |
| `arcana-c2-familier-elementaire` |  | §107 | Elemental Familiar : cinq familiers reconnus, Energy Pulse posée sur le familier (Réaction, distance) |
| `arcana-c2-familiers-allies` |  |  | Warlike Familiar (interception, aussi par un Battle Familiar) et Soothing Familiar (dés de soin min3) |
| `arcana-c2-invocations` |  |  | invocations : attaques selon le niveau (Battle Familiar, dinosaure), Durable Summons |
| `arcana-c2-objets` |  |  | collier du familier bestial (forme, PV temporaires ; retour : N11) et Arcanist's Bestiary (Désavantage hors Humanoïde) |
| `arcana-c2-vestige` |  |  | Vestige Power (résistances du vestige à 30 ft) et Vestige Recovery (vestige retenu à 0 PV) |
| `arcana-c3-aide` |  |  | aide d'autrui : Arcane Omens, Reweave Fate, Spellguard (sauvegarde et coup porté) |
| `arcana-c3-concentration` |  |  | concentration : DD sur la carte, Scholar's Anchoring Bangle, Ring of Dedicated Focus, Conjuration Adept |
| `arcana-c3-divination` |  | §4 | divination : Divination Adept, Moment of Prescience, Diviner Foresight |
| `arcana-c3-objets` |  |  | objets : Martialist's Quarterstaff (Trip), Familiar Friend |
| `arcana-c3-relances` |  |  | relances : Spell Resistant, Indomitable Teleport, Keyholes Dagger, Lucky Foot |
| `arcana-c4-composantes` |  |  | composantes : Adepte d'Enchantement, Trophée du duelliste, école maîtrisée |
| `arcana-c4-dague` |  |  | Keyholes Dagger : forme d'arme hors combat (profil distant, rien ne la fait tomber) |
| `arcana-c4-erupting` |  |  | Boon of Erupting Spellpower : dés min3 et À terre, seulement avec un emplacement |
| `arcana-c4-fins-effet` |  |  | fins d'effet : Hypnotic Presence, Grasping Shot, Beguiling Shot |
| `arcana-c4-munitions` |  |  | munitions : Dispelling et Goading Ammunition au toucher |
| `arcana-c4-rune` |  |  | Prismatic Rune : la conversion change le type des dégâts du sort |
| `arcana-c5-auras` |  |  | auras : Zone of Amicability (plancher 10 en influence), Aura of Evasion (Dérobade dans l'aura) |
| `arcana-c5-dissuader` |  |  | Dissuader : l'aura suit le porteur, Effrayé activé, Repel à l'approche |
| `arcana-c5-echanges` |  |  | échanges et téléportations : Benign Transposition, Fiendish Swap, Taisus, Recuperative Teleport |
| `arcana-c5-portail` |  |  | Portal Jumper : 4,50 m de déplacement, une fois par tour, refus forçable |
| `arcana-c5-reactions` |  |  | réactions de mouvement : Masterful Shots (recul puis tir), Instinctive Charm (attaque détournée) |
| `arcana-c5-subterfuge` |  |  | Spell Subterfuge : Shrouding Spells (Foncer et se Cacher après un sort), Sneaky Casting (caché en lançant) |
| `arcana-c5-vestige` |  |  | Vestige Recovery : la téléportation de 9 m proposée (rester ou choisir), pas imposée |
| `arcana-c5-zones` |  |  | zones : Grave Ground, Lightning Ring, Enervation |
| `arcana-c6-creatures` |  |  | créatures : Brain Drain, Spell Mimicry, regard du Baelnorn, Frightening Appearance |
| `arcana-c6-epuisement` |  |  | Épuisement : Vision of Elapsing Eons (+1 par échec), Waves of Exhaustion (plafond 4, rendu), Iron Body, Blood Amulet |
| `arcana-c6-moments` |  |  | moments : Spell Duelist's Trophy, Arcane Overload, Heat Tolerant, Harvest Undead, Detonate |
| `arcana-c6-necromancie` |  |  | nécromancie : Death's Master (explosion, gratuite ou non), Spirit Lantern, Cursed Invocation |
| `arcana-c6-sauvegardes` |  |  | sauvegardes : Tenacious Spell (1d6 ôté d'une sauvegarde réussie), Power Word Pain (sauvegarde pour lancer), Uncertain Footing (pas de Foncer) |
| `arcana-c6-tirs` |  |  | tirs arcaniques : Curving Shot (action bonus, nouvelle cible), dégâts de l'arme dans Piercing / Seeking Shot |
| `arcana-c7-bastion` |  |  | bastion et potion : Heist Planning Chamber (7 jours), Potion of Tirelessness (Sommeil sans effet) |
| `arcana-c7-faconnage` |  |  | façonnage : Evocation Sculptor (lui et 5 alliés), Sculpt Spells inchangé, Boon Companions' Bands (sort et aptitude) |
| `arcana-c7-lot1-aptitudes` |  |  | lot 1 en jeu : Bursting Shot (gabarit posé sur la cible), Focused Strike (Désavantage aux sauvegardes) |
| `arcana-c7-lot1-donnees` |  |  | lot 1 : correctifs de données relus (création, vestige céleste, diagnostic du monde) |
| `arcana-c7-lot1-objets` |  |  | lot 1 en jeu : Potion of Dragon's Breath, Mage Breaker, Staff of the Lost, Go to Ground |
| `arcana-c7-soutien` |  |  | soutien et inspiration : Arcane Safeguard (Sheltering Aid), Arcane Artist, Arcane Undertaker |
| `arcana-ever-ready-shot` |  |  | Ever-Ready Shot regagne une seule utilisation à l'initiative (V4) |
| `arcana-familiers` |  | §107 | familiers élémentaire, d'outre-monde, du grimoire et du collier reconnus comme familiers (V6) |
| `arcana-illusory-dragon-turn-end-save` |  |  | piloted summon: the save repeated at the end of the target's turn is not a command (Core#513) |
| `arcana-keyholes-dagger` |  |  | Keyholes Dagger : évolution distante, forme d'arme finie au tour suivant (V1, V5) |
| `arcana-mastered-slot-count` | Arène des refus |  | a mastered school's at-will spell does not count as a spell cast with a slot |
| `arcana-undead-thralls` |  |  | Undead Thralls : Animation des morts garde ses profils, 3 et 5 morts-vivants (V3) |
| `area-choice-placed` |  |  | the caster is asked (#476) |
| `arme-improvisee` |  | §213 | demande au MJ, accepter, refuser, comme une arme |
| `armes-a-deux-mains-des-de-l-arme` |  | §654 | the weapon's own extra dice raised, a spell's dice left alone (§654) |
| `armes-de-sort-mains-pleines` |  | §641 §640 §567 §76 | Spell weapons chained with both hands full: the new one takes the hand of the one put away and inherits its object (Core §641, §640, §567, Combat UI §76) |
| `armes-de-sort` |  | §16.41 | Lame de feu, Arme élémentaire |
| `armure-sans-formation` |  | §214 | Désavantage Force/Dextérité, pas de sorts, bouclier sans bonus |
| `ascendance` |  | §16.25 | Ascendance féerique |
| `assommer` |  | §210 | coups non létaux, réveil, surprise à l'initiative |
| `attaque-ce-tour` |  | §492 | réaction quand un ennemi finit son tour après l'avoir attaqué au corps à corps |
| `attaque-puis-lutte` |  |  | Attaque supplémentaire, la Bousculade remplace une attaque |
| `attaque-spec-approche` | Arène des refus | §16.29 §18.22 §192 §281 | walk to a melee target, reach in three dimensions, contact gestures and their refusals |
| `attaque-spec-jet` | Arène des refus | §16.46 §135 §142 | the attack roll, declared bonuses, long range, ammunition, Peerless Aim, rows and line of sight |
| `attaque` |  |  | Trait de feu → Zombi |
| `attaques-multiples-plan` |  | §483 | plan déclaré : deux attaques de mêlée, une seule Morsure |
| `attaques-multiples` |  | §18.6 | Ours brun : une Morsure et une Griffe |
| `attente-sablier` |  | §381 | sablier : publiée à l'ouverture, retirée à la réponse, au délai, à l'annulation |
| `audit-pj` |  |  | audit d'une fiche de PJ (Arène des sorts, copie de la fiche) |
| `aura-allies-only` |  | §659 | includeSelf: false keeps the bearer out (#352) |
| `aura-de-feu-chaque` |  |  | chaque créature, alliés compris (#254) |
| `aura-de-vie-3` |  | §601 | 1 HP at the start of a 0 HP turn inside the aura, not outside, and the aura follows |
| `aura-invocation-camp` |  |  | allies judged from the summoner's side, not the summon's disposition (#359) |
| `aura-of-warding-importer` |  | §438 | resistances for the paladin and the allies in his aura |
| `aura-of-warding` |  |  | resistances for the paladin and the allies in his aura |
| `aura-sacree` |  | §86 | aura, Désavantage des attaquants, un Mort-vivant qui touche au corps à corps est Aveuglé s'il rate |
| `aura-suit-porteur` |  | §438 | la zone suit le porteur |
| `auras-bonus` |  | §18.12 | Autorité, Commandement des morts-vivants, Bravoure |
| `auras-monstres` |  | §18.11 | Aura de feu (fin de tour), Puanteur (début de tour) |
| `auras-spec` |  |  | auras stopped by walls, off for conditions, hidden tokens, other planes, out of combat |
| `avaler` |  | §18.17 | Béhir : avalé, abri total, emporté, dégâts, régurgité, libéré |
| `avant-attaque` |  | §34 §36 | Esquive des ombres, Éclat protecteur, Présage cosmique (Péril, Fortune) |
| `avantage-declare` |  | §16 | Tactique de meute (allié au contact), Lueurs féeriques (effet sur la cible) |
| `avantage-manuel` |  | §480 | la carte et le MJ le savent |
| `badge-bonus-reference` |  | §882 | a sheet bonus written with a reference (@prof) is counted, saves and attacks, GM and player (#537) |
| `baguette-antimagie` |  | §448 | projectiles d'un objet : une charge, forçables dans le champ jusqu'au bout, un seul double clic |
| `bait-and-switch` |  |  | sizes, refused, forced, the ally moved meanwhile; GM and player |
| `balayage-aptitudes` |  |  | balayage des dons et aptitudes du Manuel des joueurs (Arène des sorts) |
| `balayage-enchantements` |  | §391 §77 §16.39 | balayage des enchantements et transformations à plusieurs profils (barre, sans emplacement) |
| `balayage-invocations` |  | §389 §77 §384 §386 | §389 (issue #38): sweep of summons through the REAL casting paths — the spell and feature sweeps (`tools/lib/balayage.mjs`) skip "summon" activities and cast everything with `conf… |
| `balayage-sorts` |  | §406 | balayage des sorts du Manuel des joueurs (Arène des sorts) |
| `bannissement` |  | §265 | la cible disparaît, puis revient (au plus proche si sa case est prise) |
| `barbare` |  | §22 | Rage (entretien, fin), Bond instinctif, Témérité, Frénésie, Fureur divine, Rage implacable |
| `barde` |  | §33 | Inspiration bardique (attaque, sauvegarde), Mots cinglants |
| `barre-infobulle-alt` |  | §80 | Combat UI Bar: slots hovered with Alt held go back to the short tooltip on Alt release or focus loss (Combat UI §80) |
| `barre-jeux-armes-partages` |  | §81 §82 §592 | Combat UI weapon sets: the same object in several sets, slot-to-slot moves, shared objects stay equipped, a stack of two in both hands (Combat UI §81, §82) |
| `beguiling-magic-player` |  |  | the offer and the condition are asked of the bard's player |
| `beguiling-magic` |  |  | offered after an Enchantment or Illusion spell cast with a slot (choice, repeated save, use restored by an Inspiration) |
| `bottes-choix` |  | §655 §21 | Topple and Slow ask the attacker (#358) |
| `bottes-places` |  | §222 §510 | places selon la classe d'origine de l'aptitude (dnd5e 6.1, PHB 3.0) |
| `bottes` |  | §21 §655 §714 | Écorchure, Sape, Ouverture, Ralentissement, Renversement, Poussée, Enchaînement |
| `bouclier-de-feu` |  | §266 | l'effet fait briller le lanceur |
| `bouclier-zone` |  | §493 | réaction contre un cône : la sauvegarde ratée du lanceur épargne la créature seule (§493, brique B13) |
| `bourrasque` |  | §37.3 | poussée à la pose, rejeu en fin de tour |
| `briques-367` |  | §367 | Marche dans l'ombre selon la lumière, Tempête de vengeance sans tir |
| `briseur-concentration` |  | §133 §521 §523 | Tueur de mages, forme limitée à l'arme (#244, #240) |
| `buck-critique-des` |  | §207 | a Critical Hit doubles the weapon dice, or adds their maximum under dnd5e's Max Dice setting |
| `buck-lames-psychiques` |  | §727 | Psychic Blade (Soulknife): Sneak Attack, Vex without Weapon Mastery, the thrown blade vanishes (#372) |
| `buck-theatre-degats` |  | §220 | Theatre of the Mind: the dnd5e card's Damage button still rolls damage |
| `burst-heal-sibling` |  |  | Burst after a heal: a sibling heal (temphp, healing) heals, a damaging sibling still hurts (#353) |
| `caresse-survivant` |  | §120 | Alara |
| `case-alliee-hors-combat` |  |  | a player may end a move on an ally's square out of combat (MOV-170, MOV-171) |
| `case-partagee-a-terre` |  |  | shared space: Prone at the end of a turn in another creature's space (MOV-178) |
| `chaine-corde` |  |  | Chain and Rope bind (fixed DC), the bound creature escapes (Acrobatics) |
| `chance-sauvegarde` |  | §15.3 | calcul = vrai jet, Bénédiction, échec d'office |
| `chance-tenebreux` |  | §38 | 1d10 ajouté à une sauvegarde ratée |
| `chance-toucher-joueurs` | Arène des refus |  | pourcentage et CA, pourcentage, avantage et désavantage seuls, rien (#247) |
| `charge-cancel-costs-nothing` | Arène des refus |  | arrows, potion, scroll, feature uses: nothing is counted before the use is applied; confirmed, counted once (GM and player) |
| `charge-size-limit` |  | §18.8 | Boar's Gore: no charge variant against a Large target (PR #260) |
| `chat-follows-damage-player` |  |  | Core#524, player side: the player's chat log follows the GM's card, and stays put when scrolled up |
| `chat-follows-damage` |  |  | Core#524: the chat log follows when a posted card grows, and stays put when scrolled up |
| `chausse-trapes` |  | §187 | la zone reste, on s'arrête dessus, on la ramasse |
| `chemins-moteur` |  |  | engine paths: doors opened on the way, no path, regions to avoid, creatures that block |
| `chercher-ajouter-un-de` |  |  | « add a die? »: one window before the hidden roll, spent, read by the GMs only (spec VIS-177 to VIS-182) |
| `chercher-fin-de-barre` |  |  | the roll comes when a neighbour's bar is complete, none when it is interrupted (spec VIS-112 to VIS-114) |
| `chercher-jet-masque` |  |  | the Perception roll is hidden from the player, readable by the GM (spec VIS-175, VIS-176) |
| `choix-parts-sorts` |  |  | optional bonus damage on save and area spells: one window per cast, Power Surge asked, Empowered Evocation once per cast (Core#358) |
| `choix-sorts` |  | §401 §715 | choix laissés au lanceur par le texte des sorts (§401) |
| `choix-type-arme` |  |  | weapon hit: the attacker chooses the type of Divine Fury, Divine Strike, Primal Strike, Lifedrinker, and whether to use the optional ones (Core#358) |
| `chute-niveaux` | keep | §218 | après un saut, ou en bougeant un token en chute |
| `cible-armure-metal` |  | §491 | fait target.wearsArmor, Avantage déclaré |
| `cible-enfouie` |  | §589 | a burrowed creature is behind total cover: no attack, no area from above |
| `clerc` |  | §27 | Impact divin, Incantation puissante, Prêtre de guerre, Disciple de la Vie, Guérisseur béni, Guérison suprême |
| `click-move-deselect` |  |  | click-to-move with Foundry's « Left Click to Release » on, GM and player (issue #43) |
| `college-esprits` |  | §96 | Esprits vengeur, brute, couard, diseur de bonne aventure, prêtre, de l'ombre ; Canalisation renforcée |
| `combat-remove-dead` |  |  | dead combatants leave the initiative, tokens kept (api.combat.removeDead) |
| `command-ends-without-item-player` | Arène des refus | §888 | cast by a player, the order ends at the end of the target's next turn, its spell or scroll gone |
| `command-ends-without-item` |  | §888 | the order ends at the end of the target's next turn, its spell or scroll gone or not |
| `compteur-action-fin` |  | §43 | Pétrification, Danse irrésistible d'Otto, Sommeil |
| `concentration-vide-barre` |  | §627 | Combat UI Bar: right-click on a concentration spell's effect icon, the question to end concentration opens (§627) |
| `concentration-vide-joueur` |  | §627 | the question opens on the player's client (§627) |
| `concentration-vide-regles` |  | §627 | movable marks ask nothing, a repeated save that frees the last target asks (§627) |
| `concentration-vide` |  | §627 | the caster is asked whether to end it (§627) |
| `concentration-zero` |  | §303 | 0 PV = fin de la Concentration (Mur de feu, Rayon de lune, mort sur le coup) |
| `concentrations-multiples` |  | §494 | trois concentrations tenues ensemble, toutes perdues sur un jet raté ou Neutralisé (§494, brique B14) |
| `cone-incline` |  |  | a Cone tilts toward a lower or higher aimed point, held at 60°, its drawing widened (#380 step 5) |
| `cone-vise-token` |  |  | the mouse alone aims a Cone at the token under it, up or down, else at the ground (#380 step 6) |
| `cone-volume` |  |  | a Cone is a true cone: a flyer near its point is spared, the same flyer at its far end is taken (#380) |
| `cones` |  | §182 | hors combat, une créature du MJ ne voit que devant elle |
| `contest-won-by-player` |  | §472 | a contest won by a player binds a creature that is not theirs: Chain, Rope, opposed and exclusive; same as the GM |
| `contresort-emplacement` |  | §298 | the Action is lost, no slot used, not the turn's slot spell |
| `contresort` |  | §16 | un hostile contre le Rayon de givre du Magicien |
| `cordon-de-fleches` |  | §75 | une sauvegarde à chaque entrée, quatre projectiles puis la fin |
| `cout-pv` |  |  | hpCost (#276) |
| `crane-des-morts` |  |  | big / small / none, whoever sets Dead, and a change with the dead already there (DAM-155/156) |
| `crapaud` |  | §45 | Engloutissement posé par le moteur, acide en fin de tour, libéré à la mort |
| `creature-teleport` | Arène des refus | §884 | a creature's Teleport or Fey Step: aimed after its use, given up for nothing, refused with a reason, paid once |
| `critique-par-cible` |  | §545 | deux cibles touchées, une seule Paralysée : seule elle prend les dés du critique |
| `critiques` |  | §207 §603 | écart à la CA, table de critiques, choix de l'attaquant |
| `curseurs-remplacables` |  |  | the board's situational cursors read a CSS variable per kind (#417) |
| `dague-des-ombres` |  | §71 | stabilisée, empoisonnée et paralysée seulement à 0 PV |
| `damage-bonus-all-targets` |  | §16 §19 | a bonus part joins a roll only when every target justifies it, otherwise dropped with a warning |
| `damage-correction-undo-lethal` |  | §396 | undoing a correction that dropped a creature to 0 gives everything back; one already Dead stays Dead (DAM-55) |
| `damage-gm-correction` |  | §396 | the GM's correction replays an outcome (hit, Critical Hit, miss, save, max/min/none) and undoes it |
| `damage-knockout-aid` |  | §210 | First Aid wakes a knocked-out creature (Medicine DC 10), new damage drops it to 0 |
| `damage-same-instant` |  | §892 | applications started at the same instant on one creature all count (§892) |
| `damage-trait-effect-ends` |  |  | Aversion to Fire, Freeze: until the end of the bearer's next turn (PR #264) |
| `damage-types-apart` |  | §16 | two damage types on one hit, each type through Resistance, Vulnerability, Immunity, reduction, threshold |
| `damage-zero-states` |  | §17.1 | states at 0 HP whatever dnd5e's setting, healing clears them, death saves on 20 and 1 |
| `dard-pseudodragon` |  | §526 | plus Inconscient une fois l'effet fini (#255) |
| `daylight-sunlight` |  |  | Daylight's Bright Light is sunlight for a vampire, its Dim Light is not, walls stop it (Core#289) |
| `dead-once` |  | §711 | third failure by damage or by roll, massive damage, NPC, in and out of combat, from the GM and from the player (§711) |
| `death-save-healed-meanwhile` |  |  | Death Saving Throw answered after a healing: a conscious creature keeps its Hit Points and no failure (#363) |
| `death-save-healed-player` |  |  | Death Saving Throw answered by a player after a healing: the character keeps its Hit Points and no failure (#363) |
| `death-save-once-limits` |  |  | one Death Saving Throw per turn, limits: same instant on both pages, a whole round without an answer, player disconnected (PR #517) |
| `death-save-once-per-turn` |  |  | one Death Saving Throw per turn: a player's window answered after the GM's page rolled, sheet, GM's choice, turn passed back (PR #517) |
| `debogueur` |  | §380 | erreurs regroupées, piste, rapport sans noms |
| `defenses` |  | §16.46 | Voile défensif, Résistance |
| `degats-au-deplacement` |  | §594 | willing move after a hit: thunder damage, the charge ends; pushed: nothing; caster's next turn: ends (§594) |
| `degats-bonus` |  | §16 | Maître d'armes lourdes (+ maîtrise), Voile spirituel (+1d8 nécrotique à 10 ft) |
| `degats-joueur` | Arène des refus | §507 | arme, Frappe assurée (§507) |
| `degats-joueurs-au-clic` | Arène des refus | §524 | dégâts au clic pour les joueurs, d'office pour les créatures du MJ (#173) |
| `deplacement-aleatoire` |  | §497 | Infestation : 1d4 visible, déplacement subi dans la direction tirée, rien si bloqué ou trop lent (§497, brique B17) |
| `deplacements-forces` | Arène des refus | §412 | saut trop long, Agrippé |
| `deplacements-joueur` |  |  | refused with a window for the player, not for the GM |
| `derniere-gemme-duree` |  |  | what the last elemental gem summons still ends after its hour (SUM-131) |
| `deroulement-degats` |  | §419 §556 | au clic de l'auteur, validés par le MJ, les deux, d'office |
| `deroulement-reactions` | Arène des refus | §418 | demander à chacun, aux joueurs seulement, jamais |
| `deroulement-refus` | Arène des refus | §417 §416 | fenêtre, refus strict, simple avertissement, aucun contrôle |
| `deroulement-ressources` | Arène des refus | §417 §410 | Action impossible, Notice and Off: a missing resource is still not spent |
| `deroulement-strict-joueur` | Arène des refus | §417 | Action impossible, Strict: the player can only give up, the window keeps "Use anyway" in Window mode |
| `diagnostic-class-levels` |  |  | issue #456: the world diagnostic's repairs keep class levels, advancement choices and spent hit dice |
| `diagnostic-ddb-rope` |  |  | « fix all » on a DDB Rope without its Bound effect: replaced, then fixed, without an error |
| `diagnostic-ddb` |  | §245 §257 §597 §603 | a DDB copy the role fallback reads is left alone; one it cannot read is reported, then replaced by the official item, with and without the lock |
| `diagnostic-doublons-sorts` |  | §449 | sorts en double |
| `diagnostic-effets` |  | §202 | enchantement perdu rétabli, au nom de l'objet traduit |
| `diagnostic-enchantements-aptitudes` |  | §453 | enchantements des aptitudes (ModifyItem) |
| `diagnostic-guard-timing` |  | §729 | the before/after guard's cost on a pass of 25 sheets |
| `diagnostic-guard` |  | §729 | a faulty repair that loses what it did not announce is put back, reported, and the rest of the pass kept |
| `diagnostic-legerdemain-loop` |  |  | ModifyItem enchantments: modify-item and phb3-items do not undo each other (issue #361) |
| `diagnostic-liens-origine` |  | §553 | backup and repair despite a broken source link, exact restore |
| `diagnostic-lost-templates` |  |  | lost effect templates (V14 expiry): reset, put back from the original, nothing lost, applies again |
| `diagnostic-monde` |  | §177 §203 | whole world in French: analysis, repair, new analysis empty, exact restore |
| `diagnostic-no-loss-paths` |  | §729 | a refused creation puts the item back; ddb, a declared importer and phb3-items keep favourites, folder and ownership |
| `diagnostic-no-loss` |  |  | the world diagnostic's repairs, by default and with everything ticked, make a levelled sheet lose nothing it did not ask to replace |
| `diagnostic-phb3` |  | §438 | sous-classes et objets du Manuel des joueurs 3.0.0 |
| `diagnostic-repairs-harmless-fr` |  | §885 | the same with the French translation: no power given, no container emptied |
| `diagnostic-repairs-harmless` |  | §885 | no repair gives a sheet a power its items do not give, nor empties a container |
| `diagnostic-traduction` |  | §203 | textes restés en anglais, traduction du compendium reprise |
| `diagnostic-window` |  | §729 | the diagnostic window in English and French, light and dark: option, preview lines, a red failure line |
| `diagnostic` |  | §177 | analyse, réparation sauvegardée, restauration exacte |
| `dispel-area-aim` |  |  | Dispel Magic cast by hand: the area of a spell can be chosen before the use, spell and scroll, GM and player |
| `dissipation-bornee` |  | §496 | rien au-delà du niveau 3 (pas de test), la créature concentrée garde son sort par sa Réaction et un emplacement (§496, brique B16) |
| `dissipation` |  | §37.2 | d'office, par un test, par l'emplacement |
| `donnees-sanctuaire-nature` |  | §454 §456 | Sanctuaire de dame Nature (effets perdus recréés) |
| `dons-lot-7` |  | §289 | fins des dons sombres de Ravenloft, Seconde peau, Faveur de vigueur |
| `dons-ravenloft` |  | §94 | Cri surnaturel, Symbiose, Survivant, Savoir d'une vie passée, Hurlement, Bond féroce, Chercher |
| `dons-sombres` |  | §93 | 1 naturel (Anatomie aberrante, Guetteurs, Être symbiotique) |
| `draconic-flight-speed` |  |  | the Fly Speed and « Take off », GM and player; an SRD copy without the Speed |
| `drain-mort` |  | §500 | maximum de PV drainé à 0 : la cible meurt et la table le voit (carte de chat, avis, son) ; pas de carte avant (§500, brique B20) |
| `druide` |  | §30 §438 | Attaques primitives, Foulée sélène, Courroux des mers |
| `duel-force` |  | §270 | fin quand le lanceur attaque un autre, ou qu'un allié blesse la cible |
| `duree-texte` |  | §18.7 | Empoisonné jusqu'au début du prochain tour de l'attaquant |
| `duree` |  | §16.37 | Lumière du jour prend fin avec l'heure du monde |
| `ecarts-sorts-2` |  | §403 | écarts moyens des sorts, second lot (§403) |
| `ecarts-sorts` |  | §402 | écarts moyens des sorts corrigés (§402) |
| `echecs-critiques` |  | §207 | table sur un 1 naturel (Core#26), PJ et PNJ, par nom et par UUID |
| `echelle-etats` |  | §495 | poison qui empire à chaque échec (ralenti, puis paralysé), recule sur une réussite, guéri par la magie (§495, brique B15) |
| `eclat-mental-concentration` |  |  | la sauvegarde de concentration consomme le −1d4 |
| `effects-end-notices` |  | §400 §16.47 | an effect's name floats when placed and, struck through, when removed; Sanctuary ended by the engine |
| `effects-endings-acts` |  | §299 §366 §49 §212 | a forced save ends the veil and the caster's charm, healing does not; « Put out the flames » in the menu |
| `effects-icons-start` |  | §15 §146 | a condition effect always shows its icon (created, updated, loaded); an effect born expired starts now |
| `effects-rest-zero-fear` |  | §16.38 §42.2 §53 §17.3 | an effect ends on the rest its item names; no lethargy at 0 HP; the fear's source is the effect's creature |
| `effects-spec-climb-order` | Escalade | §192 §193 | the Climbing or On the ceiling status goes before the fall (wall, Prone on the wall, ceiling) |
| `effects-spec-endings` |  | §366 §43.2 §367 | the placing item's own save, Escape with no roll and its choice, Free with an Action and a check, nobody around |
| `effects-spec-fire` |  | §212 | already in a puddle when catching fire, it lights; fire immunity under fireSpread |
| `effects-spec-placing` |  | §16.47 §333 §5.3 §16 | the item's own use keeps its effect, its attack ends it; Exhaustion effects; a placed effect's origin; a mark replaced |
| `effects-spec-player-cure` |  | §16.47 §471 | Lesser Restoration from a player on an NPC: which condition is asked, the active GM removes it; one condition, no question |
| `effects-spec-player-notices` |  | §456 §458 §289 | the player's client sees the effect floats, the table notices and the public cards (left effects, uses spent, a table drawn) |
| `effects-template-expiry` |  |  | a timed effect template on an item is not deleted by V14's expiry (Strike Fear, a Monster Manual creature) |
| `effects-turn-markers` |  | §6 §15.2 | turn markers (Reaction used, Dashing, Disengaged, Readied, Dodging) follow the budget and leave with the combat |
| `effet-concentration-lanceur` |  | §616 §611 | the caster's concentration effect is not the spell's effect (Faerie Fire, Compelled Duel, Shining Smite, Phantasmal Killer, Heat Metal, Ray of Enfeeblement) |
| `effraye-source-transformee-joueur` |  |  | Frightened, its source in a Wild Shape: the player is held when moving closer to the Wolf, not when moving away |
| `egide-abjurateur` | Arène de l'abjuration | §414 §16.11 §38 §156 | création, absorption, recharge, Lien protecteur, Égide projetée |
| `egide-apres-repos` | Arène de l'abjuration | §410 §607 | after a Long Rest it can be created again, and an Abjuration spell offers to create it |
| `egide-non-creee` | Arène de l'abjuration | §42.1 §16.11 | a plain click creates it first, then refills it; damage absorbed only once created |
| `egide-projetee` |  | §38 | l'égide du Magicien absorbe les dégâts du Guerrier |
| `elemental-affinity-once` |  | §569 | Elemental Affinity: the Charisma modifier on one ray of Scorching Ray, not on each (#291, §569) |
| `elevation` |  | §14.2 | une zone au sol épargne une créature en vol |
| `emanations-sur-soi` |  | §86 §47 | Présence royale de Yolande, Invocation d'êtres sylvestres (alliés épargnés) |
| `empoignade` |  | §15.2 | désavantage, rupture à distance, s'échapper |
| `en-feu` |  | §212 | brûlures, éteindre, propagation |
| `engloutir` |  | §18.21 | en marchant, s'échapper, cible non agrippée, sauvegarde répétée |
| `ensorceleur` |  | §32 | Sorcellerie innée, Sorts accéléré, intensifié, prévenant, subtil |
| `entrave` |  | §16.54 | Enchevêtrement, S'échapper par un test de Force (Athlétisme) |
| `epuisement` |  |  | malus aux Tests d20, Vitesse, Mort au niveau 6 |
| `escalade-contenu` | Escalade | §195 | Athlète, Pattes d'araignée, Mouvement acrobatique, Pantoufles et surface glissante |
| `escalade-interrupteur` | Escalade | §224 | l'interrupteur du MJ : hauteur libre, rien ne tombe, puis le sol de nouveau |
| `escalade-niveau` | keep | §209 §216 | se hisser sur un toit, s'agripper au bord, pas à travers un plafond, chemin et coût en combat |
| `escalade-voisins` | Escalade | §196 | api.climb (état, tenue au mur, rejoindre une cible), marche loin du mur refusée |
| `escalade` | Escalade | §192 | grimper au mur, marcher le long, chute, budget, règles maison |
| `escalier-direct` | keep | §41.2 | un clic sur l'escalier change de niveau, sans dialogue |
| `escaliers` | keep | §14.2 §18.26 | l'A* du moteur change de niveau par un escalier |
| `especes` |  | §31 §295 | Acharnement, Ascendance gigante, Révélation céleste, Poussée d'adrénaline, Forme de géant |
| `esprits-gardiens-vol` |  | §551 | l'émanation suit l'élévation du lanceur |
| `esprits-gardiens` |  | §438 §531 | rien à la pose, puis fin de tour du Zombi dans l'émanation |
| `esquive-fin-anticipee` |  | §728 | Dodge: its benefits are lost while Incapacitated or at Speed 0 (issue #395) |
| `etats-declares` |  | §625 | live on the HUD, counts as Restrained, unregistered, listed by the diagnostic |
| `ethere-interrupteur` |  | §225 | l'interrupteur du MJ coupe toute la gestion, sans rien déplacer |
| `ethere-murs` |  | §225 | les murs se traversent, sauf les murs de force ; pas de chute |
| `ethere-retour` |  | §225 | retour sur une case occupée (repoussé, dégâts de force), chute au retour, Saut éthéré |
| `ethere` |  | §225 | ni cible, ni zone, ni attaque d'opportunité, ni case bloquée d'un plan à l'autre |
| `factions-fenetre` |  | §181 §541 | many factions: the window scrolls, Save stays reachable (#275) |
| `factions` |  | §181 | bandit et zombi ennemis par la matrice, rancune, disposition déduite |
| `faerun-f0-donnees` |  |  | Heroes of Faerûn lot F0: data fixes read back, hand-set values kept, diagnostic, Genie's Splendor, Mooncloak, Silver Lance |
| `faerun-f1-allegeance` |  |  | Allégeance terrible (Rejeton des Trois) : le choix du dieu, sa Résistance, son tour de magie, le changement, le Repos long |
| `faerun-f1-guerrier` |  |  | Banneret : Tactique d'équipe (Récupération de groupe) et Résilience partagée |
| `faerun-f1-joueur` | Arène des refus |  | the questions of Shared Resilience, Elemental Rebuke and Chilling Retribution open for the owner player |
| `faerun-f1-once-per-target` |  |  | Frappes effroyables : une fois par tour et par cible (oncePerTurn: "target") |
| `faerun-f1-paladin` |  |  | Serment des nobles génies : Rebuffade élémentaire (touché, moitié, sauvegarde, type au choix) |
| `faerun-f1-reroll-advantage` |  |  | relance payée avec l'Avantage ou le Désavantage : un seul d20 est relancé (Inflexible) |
| `faerun-f1-rodeur` |  |  | Marcheur de l'hiver : Explorateur glacial, Âme fortifiante, Rétribution glaciale |
| `faerun-f1-roublard` |  |  | Rejeton des Trois : Frapper la peur (Terrifier) et Incarnation de la terreur (min3, Égorgeur) |
| `faerun-f1-sneak-modifiers` |  |  | Attaque sournoise : les modificateurs de l'échelle (min3) restent sur sa part, après les Frappes rusées |
| `faerun-f1-terrify-joueur` |  |  | Strike Fear: Terrify offered, paid and rolled from a player's client (window, dice, save, Frightened) |
| `faerun-f2-cacophonic` |  |  | Cacophonic Shield: saves on being reached and at turn end, once per turn, allies spared, Deafened to the caster's turn, Disadvantage at range |
| `faerun-f2-dirge` |  |  | Dirge: no healing inside for the creatures it affects, Prone on a failure, halved Speed on a success for the whole spell |
| `faerun-f2-doomtide-saves` |  |  | Doomtide: half damage on a success, the penalty die subtracted from a later save and ending with the creature's next turn, once per turn |
| `faerun-f2-doomtide-vision` |  |  | Doomtide: the Darkness blocks sight and darkvision, not Devil's Sight; gone with the Concentration |
| `faerun-f2-doomtide` |  |  | Doomtide: Darkness at the centre, saves on appearing, the Sphere drifts 10 ft from the caster each turn and saves whoever it covers |
| `faerun-f2-elusion` |  |  | Elusion: Advantage against magic only, success takes nothing, failure takes everything |
| `faerun-f2-flare` |  |  | Spellfire Flare: half and three-quarters cover ignored, total cover not, one ray per slot level |
| `faerun-f2-magic-evasion` |  |  | magic evasion: a failed save is not halved (Circle of Power) |
| `faerun-f2-sorts` |  |  | Wardaway, Doomtide and Syluné's Viper: effects on a failed save, none on a success |
| `faerun-f2-storm-joueur` | Arène des refus |  | Spellfire Storm: the choice window opens for the owner player, the spared creature is left out |
| `faerun-f2-storm-reaction` |  |  | Spellfire Storm: the save to cast also meets a Reaction spell, a Bonus Action spell and a cantrip, by hand and through the reaction window |
| `faerun-f2-storm` |  |  | Spellfire Storm: saves on appearing, a failed Constitution save loses the spell, spared and outside creatures cast freely |
| `faerun-f2-viper` |  |  | Syluné's Viper: the Bite only under the spell, at the cast level, the spell ends with its Temporary Hit Points |
| `faerun-f2-wardaway` |  |  | Wardaway: halved Speed to the caster's next turn, an action or a Bonus Action, nothing on a success, more dice at a higher slot |
| `faerun-f3-boons` |  |  | Boon of the Soul Drinker (Reaction heal), Boon of Fortune's Favor (reroll a failed save), Boon of Fluid Forms (data) |
| `faerun-f3-cold-caster` |  |  | Cold Caster: the offer after Cold damage from an attack roll, the -1d4 on the next save, once per turn |
| `faerun-f3-creatures` |  |  | Domestic Wonder (awake, after its owner, destroyed at 0) and Sled Dog (Prone by size, Pack Tactics) |
| `faerun-f3-dragonscarred` |  |  | Dragonscarred: the mark after damage on one's own turn (no window), Terror as a Bonus Action only with it |
| `faerun-f3-feats-combat` |  |  | Purple Dragon Commandant, Zhentarim Tactics, Boon of Bloodshed: Advantage while Bloodied, the Reaction attack, the mark of a drop, Power from Pain |
| `faerun-f3-joueur` |  |  | player's client: the Soul Drinker offer opens for the owner and heals; the Shapechanger's permission read |
| `faerun-f3-lordly-resolve` |  |  | Lordly Resolve: no Charmed or Frightened for three creatures, the save Advantage, standing up with the Reaction, the end at Incapacitated |
| `faerun-f3-lumieres` |  |  | Adventurer's Ring and Bright Fungal Cloak: light with full hands; the Cloak only while worn |
| `faerun-f4-death-armor` |  |  | Death Armor: 2d4 necrotic to a melee attacker within 5 feet, once per turn, only while the effect is there |
| `faerun-f4-elemental-smite` |  |  | Elemental Smite: four Channel Divinity options right after Divine Smite (afterItem) |
| `faerun-f4-eventides-joueur` |  |  | player's client: the ally Reaction window of Eventide's Splendor opens for the player of the creature that got the die |
| `faerun-f4-eventides-splendor` |  |  | Eventide's Splendor: the Reaction window of the creature that received the die (ally), spent strictly, Invisible, teleport, no Reaction |
| `faerun-f4-group-recovery` |  |  | Group Recovery: the list of allies after Second Wind (afterItem), Charisma limit, range, once per rest |
| `faerun-f4-joueur` |  |  | player's client: the Eclipse question after a Bardic Inspiration die opens for the owner, who answers |
| `faerun-f4-moons-inspiration` |  | §113 | Moon's Inspiration: Inspired Eclipse after a Bardic Inspiration die (afterItem) |
| `faerun-f4-rallying-surge` |  |  | Rallying Surge: the allies' attack by Reaction after Action Surge (afterItem, strikes), Reaction strictly spent, lapse, no Reaction |
| `faerun-f5-caster-choice` |  | §299 | Elemental Suffusion: the resisted type chosen as it is cast, for the caster only; Bright Sun ends on Incapacitated |
| `faerun-f5-emanations` |  |  | emanations: Bright Sun (you and the allies you see), Elemental Suffusion (creatures of your choice) |
| `faerun-f5-free-cast` |  |  | free cast from a closed list: Mind Magic (Divination of the table), Genie Magic (Sorcerer list, action, level 2 at 11) |
| `faerun-f5-mooncloak` |  |  | Alustriel's Mooncloak, Liberation: a failed save against Frightened made a success with the Reaction, ending the spell |
| `faerun-f5-noble-scion` |  |  | Noble Scion: a failed d20 test made a success with the Reaction, in the Aura of Protection, while transformed |
| `faerun-f5-pilot` |  |  | Blade of Disaster: two attacks per command; Conjure Constructs: a free move only once the caster has moved |
| `faerun-f5-slot-reduction` |  |  | slot-paid reductions: Song of Defense (5 × level, Bladesong only), Backlash (cast, d6 per level, save within 60 ft) |
| `faerun-f5-spell-save` |  |  | Blessing of Moonlight (asked as Moonbeam is cast, 2d4 to another creature on a failed save), Absorb Spells |
| `faerun-f5-spellfire-spark` |  |  | Spellfire Spark: 1d4 off magical damage, once per turn, not while Incapacitated, no Reaction |
| `faerun-f6-emerald-duo-joueur` |  |  | player's client: the Duo windows open for the player of the ally and of the bearer, never in the GM's place |
| `faerun-f6-emerald-duo` |  |  | Emerald Enclave Fledgling: the Duo, a swap of places with a willing ally when the bearer takes the Help action (helpSwap) |
| `faerun-f6-harper-agent` |  |  | Harper Agent: the Help on an attack reaches 30 feet if the enemy sees or hears the helper (helpReach) |
| `faerun-f6-rallying-cry-joueur` | Arène de test |  | player's client: the Rallying Cry list opens for the owner at his first Initiative, who ticks a creature |
| `faerun-f6-rallying-cry` |  |  | Rallying Cry: the list of creatures seen at the first Initiative (atInitiative), Heroic Inspiration given by the GM |
| `faerun-f6-song-of-victory` |  |  | Song of Victory: a weapon attack for the Bonus Action after a spell of one action (afterCast.strike) |
| `faerun-f7-bloodied` |  |  | Boon of Desperate Resilience: Resistance while Bloodied (effectWhile bloodied), Spellfire Burst data fixes |
| `faerun-f7-maximize-joueur` |  |  | player's client: the maximum question opens for the owner, who answers |
| `faerun-f7-maximize` |  |  | maximum of the damage dice: Boon of Exquisite Radiance (whole roll), Boon of Poison Mastery (poison dice only) |
| `faerun-f7-spellfire-joueur` |  |  | player's client: the Spellfire Burst question and its creature window open for the owner |
| `faerun-f7-spellfire` |  |  | Spellfire Burst: sorcery points spent (afterItem.spends), self or creature, once per turn, Honed from level 14 |
| `faerun-f8-a-bladesong` |  |  | Bladesinger: Bladesong refused with a Shield, ends when a Shield is donned |
| `faerun-f8-a-bloodthirst` |  |  | Scion of the Three: Bloodthirst reaction window (a hostile creature seen is Bloodied and not killed outright) |
| `faerun-f8-a-genies-spellfire` |  |  | Aura of Elemental Shielding (chosen Resistance) and Crown of Spellfire (form with Innate Sorcery) |
| `faerun-f8-a-winter-walker` |  |  | Winter Walker: Hunter's Rime (temporary Hit Points, no Disengage) and Frozen Haunt (form until the spell ends) |
| `faerun-f8-b1-cult-dragon` |  |  | Cult of the Dragon Initiate: Terror's 24-hour immunity (success and end of effect), Inspired by Fear once |
| `faerun-f8-b1-harper` |  |  | Harper Teamwork: the Help action gives the enemy Disadvantage on its first saving throw |
| `faerun-f8-b1-lords-alliance` |  |  | Lords' Alliance Agent: Inspiring Strike on a Critical Hit once per turn, Reassert Honor's Advantage |
| `faerun-f8-b1-tyro` |  |  | Tyro of the Gauntlet: Stand as One stops an ally's push with a Reaction, Vigilant gives Disadvantage after Ready |
| `faerun-f8-b2-fairy-trickster` |  |  | Fairy Trickster: Flustering Strike after a hit (Wisdom save, Disadvantage on saves), Faerie Trod Trotter after Disengage |
| `faerun-f8-b2-orders-resilience` |  |  | Order's Resilience: Advantage on Strength saves for the bearer and an active ally within 5 feet (aura pair) |
| `faerun-f8-b2-spellfire-adept` |  |  | Spellfire Adept: Hit Dice added to a Radiant spell's damage, once per turn (hitDiceDamage radiant) |
| `faerun-f8-b2-street-justice` |  |  | Street Justice: Headlock (allies' Advantage on the grappled), Sturdy Knot (proficiency on the escape DC) |
| `faerun-f8-b2-zhentarim-ruffian` |  |  | Zhentarim Ruffian: Exploit Opening (two damage rolls on an Opportunity Attack), Family First (Advantage on Initiative) |
| `faerun-f8-c-bloodied` |  |  | Bloodied counts at 0 Hit Points (one reader for facts, pick-targets, variants, self-care) |
| `faerun-f8-c-boons` |  |  | Boon of Bountiful Health (+5 temporary HP, maximum Hit Dice) and Boon of the Furious Storm (Immunity while Bloodied, Disadvantage to the saves) |
| `faerun-f8-c-revelry` |  |  | Boon of Revelry: Inspire the Dance (no components, concentration kept), Make Them Sing (no Verbal spell when Charmed by the Dance) |
| `faerun-f8-c-terror` |  |  | Boon of Terror: Flee, Fools! (window when a Frightened creature starts its turn, flight on a failed save, one use) |
| `faerun-f8-c-wonder` |  |  | Domestic Wonder: Mechanical Determination (save at 0 HP, not against lightning) |
| `faerun-f8-effulgent-absorb` |  |  | Effulgent Spheres: Absorb Energy gives the Resistance to the chosen type before the damage lands, once per Reaction |
| `faerun-f8-effulgent-bolt` |  |  | Effulgent Spheres: Energy Blast spends its sphere hit or miss, the last sphere ends the spell |
| `faerun-f8-effulgent-cast` |  |  | Effulgent Spheres: the cast sets the spheres to the spell's level, the Core no longer refuses it at 0 spheres |
| `faerun-f8-effulgent-hand` |  |  | Effulgent Spheres: Absorb Energy used by hand asks the type and places that effect only |
| `faerun-f8-effulgent-joueur` |  |  | player's client: the Absorb Energy window opens for the owner, who answers |
| `faerun-f8-holy-star-cast` |  |  | Holy Star of Mystra: the mote belongs to the caster, the bolt is a choice, later bolts cost no slot |
| `faerun-f8-holy-star-concentration` |  |  | Holy Star of Mystra: a deflected concentration spell hangs on its caster's concentration |
| `faerun-f8-holy-star-cover` |  |  | Holy Star of Mystra: Three-Quarters Cover is a floor, a creature or a wall can only raise it |
| `faerun-f8-holy-star-joueur` |  |  | player's client: the Holy Star deflection window opens for the owner, who answers |
| `faerun-f8-holy-star-reflect` |  |  | Holy Star of Mystra: a succeeded save against a single-target spell of level 7 or lower can be deflected at its caster |
| `faerun-f8-holy-star-save` |  |  | Holy Star of Mystra: the caster's own DC and level in the replay, +5 on Dexterity saves |
| `faerun-f8-mythal` |  |  | Mythal Touched: the Mythal Ward reaction and its d20 table (AC, dissipation, burst, stun, gravity), no use: no window |
| `faerun-f8-simbul-cast` |  |  | Simbul's Synostodweomer: the effect is placed on the touched creature, one hour, with the caster's modifier |
| `faerun-f8-simbul-core-slots` |  |  | Simbul's Synostodweomer: a smite or a readied spell spends a slot with no card, and offers the dice once |
| `faerun-f8-simbul-deflect` |  |  | Simbul's Synostodweomer: the replay of a deflected spell is not a cast with a slot |
| `faerun-f8-simbul-distant` |  |  | Simbul's Synostodweomer: Distant Spell makes its fixed touch 30 feet |
| `faerun-f8-simbul-duration` |  |  | Simbul's Synostodweomer: the Hit Dice are offered for an hour, not after |
| `faerun-f8-simbul-heal` |  |  | Simbul's Synostodweomer: the Hit Dice chosen are spent and healed with the caster's stored modifier |
| `faerun-f8-simbul-joueur` |  |  | player's client: the Synostodweomer window opens for the owner, and a forged answer spends nothing |
| `faerun-f8-simbul-more` |  |  | Simbul's Synostodweomer: a Pact slot, a scroll, a recast, two casts, two effects, an unlinked token |
| `faerun-f8-simbul-qualify` |  |  | Simbul's Synostodweomer: only a cast with a spell slot, by the bearer, offers the Hit Dice |
| `faerun-f8-simbul-sizes` |  |  | Simbul's Synostodweomer: dice of several sizes are asked size by size, within the slot's level |
| `faits-etat-liste` |  |  | target.hasStatus [Entravé, Empoigné] (#253) |
| `faits-soi-soleil-eau` |  | §484 | soleil, eau courante, dégâts d'un trait au début du tour |
| `fall-no-opportunity` |  |  | a fall provokes no Opportunity Attack |
| `familier` |  | §107 | actions de base, vision, poche dimensionnelle |
| `fee-ange` |  | §92 §438 | Foulée des fées, Échappatoire brumeuse, Ange vengeur |
| `fenetre-degats-dnd5e` |  | §556 | dnd5e's damage dialog for the engine's damage (#173): bonus, forced critical, closed, per client |
| `fenetre-degats-roublard` |  | §556 §558 | Rogue's damage in dnd5e's damage dialog (#173): Sneak Attack row, forced critical, the « ask » question first |
| `fenetre-tir` | Arène des refus | §518 | tirer par une fenêtre, attaque forcée malgré un abri total (§518) |
| `fenetres-sans-delai` |  | §290 §568 | le MJ voit qui il attend, et force |
| `feu-gregeois` |  | §49 | En feu, dégâts au début du tour, s'éteindre à terre |
| `fey-step-moods` | Arène des refus | §884 | Fey Step of the fey spirits: the jump, then the effect of the mood |
| `file-mj-vide` |  | §568 | the GM queue stays open when empty, faded until hovered |
| `fin-de-combat` | Arène des refus | §555 | signaux pour les voisins (§555) |
| `fin-generique-enchantement` |  | §521 | les profils de Gourdin magique restent (#246) |
| `fin-sur-degats` |  | §16.7 | Motif hypnotique cesse, Fou rire rejoue sa sauvegarde |
| `fins-de-sorts-suite` |  | §42.2 | Assassin imaginaire, Sphère de vitriol, léthargie de Hâte, Châtiment de fournaise |
| `fins-de-sorts` |  | §42.2 | Fou rire de Tasha (PHB), Lenteur, Sanctuaire |
| `fins-et-durees` |  | §79 | Charme-monstre cesse sur les dégâts du lanceur, marque du Rayon traçant jusqu'à la fin de son tour |
| `fins-generiques` |  | §258 | armure enfilée, personne d'affecté, lien trop loin |
| `first-spell-player` | Arène des refus |  | the first spell of a player after a page load does not build the actor of every unlinked token of the world |
| `fly-spell` |  | §224 | the Speed with the spell, the token lands or falls at its end (GM, player, NPC, two casters) |
| `flying-status-fall` |  |  | token HUD, GM and player, in and out of combat |
| `formation-armure-effet` |  | §214 | armor training given by an Active Effect lets the wearer cast |
| `forme-gazeuse` |  | §269 | ni attaque ni sort |
| `forme-limitee` |  | §498 | forme prise pour 10 rounds : retour automatique avec PV gardés et emplacements dépensés partagés, ou retour à la main par le menu (§498, brique B18) |
| `forme-sauvage-concentration` |  |  | concentration held, broken and started in a Wild Shape follows the druid on revert (#370) |
| `forme-sauvage` |  | §16.39 | prendre une forme, la quitter, la perdre à 0 PV |
| `fount-of-moonlight-light` |  |  | its light, on every client, gone with the spell (GM, player, NPC, two casters) |
| `frappe-occulte` |  | §47 | proposée au toucher, emplacement de pacte, À terre, une fois par tour |
| `frappe-piegeuse` |  | §206 | proposée après un coup d'arme, jet de Force, Avantage des créatures Grandes |
| `french-monster-rules` | Arène des refus | §889 §891 | on a French sheet, a monster's Advantage by its condition and a teleport that quotes its target |
| `frise-flash-pv-silencieux` |  |  | initiative card: no flash for the players on the GM's silent HP changes (Combat UI) |
| `furtivite-bg3` |  | §184 | BG3 : repéré en pleine lumière, tests à l'entrée dans le noir, doute puis repéré |
| `furtivite-ecran` | Arène de la vision | §185 | une créature cachée n'est plus dessinée chez ses ennemis, ses alliés la voient (§185) |
| `furtivite-localisee` | Arène de la vision |  | vibrations : case connue d'une créature cachée, non vue, toujours cachée (#107) |
| `furtivite-repaire` | Redbrand Hideout [30x20] | §184 §186 | BG3 dans le repaire : pièce sombre, doute puis repéré, pièce éclairée |
| `furtivite` |  | §15.2 §185 | caché (DD, invisible pour les ennemis seuls), fin à l'attaque et au sort verbal |
| `gaseous-form-flight` |  |  | the cloud takes off, uses no object, comes down at the end (GM, player, two casters) |
| `group-roll-forced-mode-player` | Arène des refus |  | requested roll: a forced Advantage or Disadvantage wins over the opposite mode of the sheet, GM side and player side |
| `guerrier` |  | §21 | Fougue, Décalage tactique, Attaques avisées, Héros du champ d'honneur, Armes à deux mains, Armes de jet |
| `guidance-counterspelled` |  |  | Search and check window, player and GM (spec VIS-181, ROL-156) |
| `guidance-refused-d4` |  | §838 | Guidance not cast (cancelled inside antimagic, or lost) gives no 1d4: Search and check window, player and GM (spec VIS-181, ROL-156) |
| `hadar-piegeuse` |  | §80 | Faim de Hadar (froid au début du tour, acide à la fin) et Frappe piégeuse (dégâts au début du tour) |
| `heroic-before-verdict-climb` | Escalade |  | Heroic Inspiration before the verdict: the climbing check of the house rules, asked of the player |
| `heroic-before-verdict-contest` |  |  | Heroic Inspiration before the verdict: a contest, on the target's side and on the author's |
| `heroic-before-verdict-escape` |  |  | Heroic Inspiration before the verdict: freeing a creature, getting out of a swallower, hiding under the BG3 rules |
| `heroic-before-verdict` |  | §282 | Heroic Inspiration before the verdict: reading a scroll, Dispel Magic's check, Hide (player and GM) |
| `heroique-beaucoup-de-des` |  | §572 | Heroic Inspiration, ten damage dice as tiles, timeout keeps |
| `heroique` |  | §282 | Inspiration héroïque (attaque, dégâts) |
| `hp-cost-given-up-player` | Arène des refus |  | player: a cost in Hit Points is paid once the use is applied, never when it is given up (hpCost) |
| `hp-cost-given-up` | Arène des refus |  | a cost in Hit Points is paid once the use is applied, never when it is given up (hpCost) |
| `huile-au-sol` |  | §188 | lancer, flaque, embrasement, toile qui brûle |
| `huile` |  | §54 | couvert d'huile, puis le feu l'enflamme |
| `indomptable` |  | §485 | rejouer en réaction la sauvegarde d'un effet porté, au choix du MJ (§485) |
| `initiative-hidden-frightened` | Arène des refus | §821 | Hidden gives Advantage, Frightened gives Disadvantage, on every way to roll it (audit §821) |
| `injonction-monstre` | keep | §16.59 §40.3 | Lâche sur un monstre : l'équipement tombe, ses attaques non |
| `injonction` |  | §16.59 §40.3 | Rampe, Halte, Approche, Fuis, Lâche |
| `interrupted-approach` |  |  | a click attack cut short by a trap noticed on the way: the player is told, the second click attacks |
| `invocation-autre-scene` |  |  | a summon that leaves on another scene than the fight's first leaves no row in the initiative (region teleport) |
| `invocation-droits` |  | §542 | alerte au chargement, alerte MJ, diagnostic (issue #43) |
| `invocation-silencieuse` |  | §552 | Appel de familier va jusqu'au choix de la créature, une invocation impossible le dit (§552) |
| `invocations-ciblees` | Arène des invocations | §393 §118 §388 | cadavre relevé par Doigt de mort et Animation des morts, bête morte refusée (Arène des invocations) |
| `invocations-duree` |  | §198 | la Main du mage disparaît à la fin de sa durée, la monture reste |
| `invocations-forme` |  | §383 | la forme se choisit quand la barre saute la fenêtre de dnd5e (Céleste, Élémentaire) |
| `invocations-zero` |  | §259 | une monture d'Appel de destrier disparaît à 0 PV |
| `issue-172-elemental-attunement-player` |  |  | Elemental Attunement at the player's client: activation, type, save, pull, end |
| `issue-172-elemental-attunement` |  |  | Elemental Attunement: reach, damage type instead of a second die, push, Flurry of Blows, end |
| `issue-287-se-relever` |  |  | standing up names the creature (no « undefined ») |
| `issue-288-abri-monture` |  |  | a rider and its mount never cover each other |
| `issue-297-phb3-sort-lance` |  |  | the Handbook 3.0.0 diagnostic keeps the Spell Changes of a spell cast by a feature |
| `issue-306-glas` | Arène des refus | §23 | Toll the Dead: d12 against a wounded target |
| `issue-317-barre-main-secondaire-joueur` |  | §604 | Combat UI weapon set from a player client: the main-hand button attacks in the main-hand mode, whatever the player's earlier rolls left in dnd5e's memory (issue #317, §604) |
| `issue-317-barre-main-secondaire` |  | §532 | Combat UI weapon set, two Light weapons: the main-hand button attacks in the main-hand mode, the off-hand button in dnd5e's off-hand mode, whatever dnd5e remembers (issue #317, §5… |
| `issue-320-arme-composante` | Arène des refus | §663 §409 §642 §665 | A weapon as the spell's Material component, a weapon a feature makes a Spellcasting Focus: the free hand of the Somatic component (Core §663, #320) |
| `issue-346-lame-chanteur` |  | §652 §662 | Bladesinger's Extra Attack: a Wizard cantrip in place of an attack (Arène des sorts) |
| `issue-347-griffe-pourrissante` |  | §650 | Rotting Claw: Paralyzed only on an already Poisoned target, never Poisoned (Spell Arena) |
| `issue-348-esprits-invoques` |  | §651 | PHB summon spirits: Multiattack count from "this spell's level" (Aberration, Construct, Dragon, Beast) |
| `issue-349-souffle-petrifiant` |  | §658 | Gorgon's Petrifying Breath: Restrained first, Petrified only on the second failure (Spell Arena) |
| `issue-355-faerun-damage-types` |  |  | Adventures in Faerûn attacks with no damage type: the Hill Giant's Tree Club gets Bludgeoning and meets resistance |
| `issue-355-mm-damage-types` |  |  | Monster Manual attacks with no damage type: Grave Strike's 3d8 Necrotic and Ritual Sickle's Slashing meet resistance |
| `issue-355-phandelver-damage-types` |  |  | Phandelver and Below attacks with no damage type: each gets its type, Projected Claw and the Troglodyte's Bite meet resistance |
| `issue-355-ravenloft-damage-types` |  |  | Ravenloft attacks with no damage type: Dreadful Swipe gets Necrotic and meets resistance |
| `issue-355-toa-damage-types` |  |  | Tomb of Annihilation attacks with no damage type: each gets its type, the Shadow Demon's Claws and the Mace meet resistance |
| `issue-368-dynamite` |  | §363 | Stick of Dynamite: the data fix keeps the damage part's dice and type; one stick 3d6, three sticks 5d6 |
| `issue-389-undo-death-failures` | Arène de test |  | undoing damage removes the death saving throw failures it added, and only those |
| `issue-400-long-range-notice` | Arène des refus |  | the long-range notice is shown once for the first attack (use, then its roll) |
| `issue-406-legendary-cost` |  |  | a legendary action used with dnd5e's consumption costs its amount once |
| `issue-409-celestial-revelation` |  |  | Celestial Revelation: the extra damage in each form, its type from the form, ended from the token menu |
| `issue-411-rider-zero-hp` |  |  | a rider dropped to 0 HP in combat: one Prone, the fall announced (SUM-77) |
| `issue-418-double-click` |  |  | a double click gives one use, its refused double ignored in silence; a use given up takes its double with it |
| `issue-418-extra-attack` |  |  | with Extra Attack, a double click gives both attacks of one action, a third meets the window |
| `issue-418-foreign-window` |  |  | a use given up frees its creature at once, even while an unrelated window stays open |
| `issue-418-player` |  |  | a player's double click gives one use (the GM writes the spending), its double ignored in silence |
| `issue-421-gm-void-step-keep` | keep |  | the GM drags a creature off Restored Keep's roof: jump, move down or cancel |
| `issue-421-gm-void-step` |  |  | the GM drags a creature into the void: jump, move down or cancel |
| `issue-421-void-fall` |  |  | a player drags a creature off a ledge: « Jump? » — yes falls, no stops on the edge |
| `issue-433-carried-no-opportunity` |  |  | a creature that cannot move by itself is dragged without an Opportunity Attack |
| `issue-435-summon-vanish-once` |  |  | a summon that vanishes with its dead caster is removed once (one notice, no console error) |
| `issue-436-multiattack-swap` |  |  | Multiattack swap: Roar replaces an attack inside the plan (Lion), an attack beyond the plan is refused |
| `issue-439-multiattack-outside-options` |  |  | Multiattack: an attack outside both options is refused (Planetar), one inside the plan stays covered |
| `issue-441-size-limit-mid-sentence` |  |  | size limit written mid-sentence: Warp's Prone applies to a Large target, not to a Gargantuan one |
| `issue-453-carte-disparue` |  |  | carte d'attaque disparue avant les fenêtres de dégâts (#453) |
| `issue-461-smite-counterspell-joueur` |  |  | Counterspell against a player's smite, and a player's Counterspell against a smite |
| `issue-461-smite-counterspell` |  |  | a smite spell chosen on a hit can be answered with Counterspell |
| `issue-463-consent` |  |  | the target's player says whether it is willing, the GM for an NPC or an absent player |
| `issue-463-form-again` |  |  | Polymorph used again: the form still to be chosen is asked, nothing is spent |
| `issue-463-form-ends` |  |  | Polymorph ended by Dispel Magic or Moonbeam, cast from a wand |
| `issue-463-form` |  |  | Polymorph: the form chosen after a failed save, the true form at the end of the spell |
| `issue-463-polymorph` |  |  | Polymorph: the form after a failed save, the willing creature |
| `issue-464-psychic-blade-second-attack` |  | §727 | Psychic Blade: the turn's second attack is the Bonus Attack (Bonus Action, 1d4), by click and by the menu |
| `issue-465-lucky-reaction` | Arène des refus |  | Lucky: imposing Disadvantage costs a Luck Point, not the Reaction |
| `issue-466-riposte-player` |  |  | Riposte, on the player's client: the reaction, then the weapon he picks |
| `issue-466-riposte-weapon` |  |  | Riposte: the player picks the weapon of the reaction attack |
| `issue-467-free-cast-forward` | Arène des refus |  | a spell's own free casting does not count as a spell cast with a slot |
| `issue-47-mode-du-jet` |  |  | mode du jet d'attaque : décidé, lancé, affiché |
| `issue-471-grapple-cap` |  |  | a monster's grapple "from one of N" limbs holds N creatures at most (#471) |
| `issue-475-bloodthirst-reach` |  |  | Bloodthirst's attack out of reach: nothing spent on « Cancel » |
| `issue-475-riposte-reach-player` |  |  | Riposte out of reach, on the player's client: cancel, attack anyway, a late answer |
| `issue-475-riposte-reach` |  |  | Riposte out of reach: the die and the Reaction are spent only once the attack is confirmed |
| `issue-487-psychic-veil` |  |  | Psychic Veil: ends on damage really dealt or a forced save, not on a miss, an immune target or damage to oneself |
| `issue-488-inspiring-smite-player` |  |  | Inspiring Smite from a player: he divides 2d8 + Paladin level, one Channel Divinity spent |
| `issue-488-inspiring-smite` |  |  | Inspiring Smite: the paladin divides the Temporary Hit Points |
| `issue-491-poisoned-attack` | Arène des refus | §820 | Poisoned, Heavily Encumbered, 2014 Exhaustion: Disadvantage on attack rolls |
| `issue-492-text-ending-wins` |  | §840 | the ending read from the text wins over the item's one-turn expiry (Spell Arena) |
| `issue-510-plain-word-status-ending` |  | §840 | the ending of a curse's or a mark's own text holds (Spell Arena) |
| `issue-519-bladesong-grip-rolls` |  |  | Bladesong and a Versatile weapon with real attack rolls, GM and player clients |
| `issue-519-bladesong-grip-window` |  |  | Bladesong ends on the grip rolled in dnd5e's attack window |
| `issue-531-enemy-turn-end-player` |  |  | a Reaction at the end of an enemy's turn never takes the one of the character's new turn |
| `issue-531-enemy-turn-end-reaction` |  |  | a Reaction at the end of an enemy's turn never takes the one of the reactor's new turn |
| `issue-533-own-damage-player` |  |  | own spell's damage: no Reaction against oneself, the protective ones stay offered |
| `issue-533-own-damage-reaction` |  |  | own spell's damage: no Reaction against oneself, the protective ones stay offered |
| `issue-540-ready-once-cut` |  | §211 | around the square where a readied action cuts the walk |
| `issue-540-ready-once-player` |  | §211 | a readied action is offered once, with a player |
| `issue-540-ready-once` |  | §211 | a readied action is offered once, within range |
| `issue-544-forced-teleport-wall` | Arène des refus |  | a teleport forced behind a wall lands on the chosen space, GM and player |
| `issue-547-flyer-floor-edge` |  |  | a big flyer keeps its elevation past the edge of a raised floor, GM and player |
| `item-light-effect-player` |  |  | an item's own light effect wins over DAS's light, player side: a customised lamp |
| `item-light-effect` |  |  | an item's own light effect wins over DAS's light: torch, lamp, Light cantrip |
| `item-verdict` |  |  | what the engine reads for an item, layer by layer; a registered table, a redundant one |
| `jet-automatique-application` |  |  | damage applied or validated by the GM, side by side, older values kept (#455) |
| `jet-automatique-attaque` |  |  | each attack and damage switch is obeyed, on and off, whatever the browser had stored (#455) |
| `jet-automatique-chanceux` |  |  | the Lucky box, every ray of a spell, an attack held by a question (#455) |
| `jet-automatique-degats` | Arène des refus |  | damage on click for the GM's creatures only: GM dialog, player automatic (#455) |
| `jets-de-journal` | Arène des refus | §536 | inline journal checks → engine's requested roll (§536) |
| `jets-demandes-bloques` |  | §638 §242 | a requested roll whose roll was deleted can be rolled again; the GM closes a stale request |
| `jets-demandes-fenetre-joueur` | Arène des refus |  | requested roll: dnd5e's window on the player's screen closes when the GM rolls for them, not once the dice are leaving |
| `jets-demandes` |  | §242 | test de groupe, DD caché, un jet par ligne, mode du système |
| `killed-outright-dead-once` |  |  | killed outright by an item that kills at 0 Hit Points: the Dead condition is created once (Core#514) |
| `kyllian-description-tchat` |  |  | the usage card shows the Chat Description when filled, the full one otherwise (dnd5e) |
| `lame-assoiffee` |  | §16.25 | Lame assoiffée |
| `lame-de-feu-flamme-tenue` |  | §640 §567 §554 §75 | Flame Blade with Produce Flame's flame and a sword in hand: the flame is one of the hand choices, put away it ends (Core §640, §567, Combat UI §76) |
| `lame-de-feu-joueur` |  | §554 §106 §603 §567 | Flame Blade cast by a player: the slot level window opens (§554) |
| `lame-de-feu-mains-joueur` |  | §567 §75 §76 | Flame Blade cast by a player with both hands full: window and countdown at the player, line in the GM queue, locked summoned set (Core §567, Combat UI §75, §76) |
| `lame-de-feu-mains` |  | §567 §75 §76 §554 | Flame Blade needs a free hand: asked before the cast (countdown, GM queue), a locked summoned set apart from the numbered sets (Core §567, Combat UI §75, §76) |
| `lame-de-feu` |  | §554 §106 §405 | Flame Blade ready to use: slot level window, favorite, damage at the cast level, removal (§554) |
| `lancement-combat-hud` |  |  | a creature added through the token HUD joins the same tracker, never a second one |
| `lancement-combat-masque` |  |  | mask a creature from the players, frames and hover on the canvas |
| `lancement-combat-musique` |  | §397 | the combat music, and the music from before back when the combat ends |
| `lancement-combat-revele` | Arène de la vision | §397 | an unseen NPC enters hidden and is shown once a player's creature sees it |
| `lancer-main-secondaire` |  | §240 §241 | au menu, action Bonus |
| `lanceur-parti-effets` |  |  | a caster gone to another scene: its effects on other creatures and its area still act, and end with its concentration |
| `lanceur-parti-enchantement` |  |  | an unlinked caster gone to another scene: the enchantment on its weapon, its effects on an unlinked creature |
| `late-answers-player` |  |  | an answer given while the window is open counts, whatever the window delay |
| `late-answers-rolls-player` |  |  | an answer given while the window is open counts, whatever the window delay |
| `lecture-48h` |  | §458 | le +2 à la fin de la lecture, une fois (onUsesSpent) |
| `legendary-ask-changes` |  |  | legendary actions asked after each turn: the fight changes meanwhile |
| `legendary-ask-gm` |  |  | legendary actions asked after each turn: the GM's side |
| `legendary-ask-player` | Arène des refus |  | legendary actions asked after each turn: a player ends their turn |
| `legendary-incapacitated` |  | §821 | an Incapacitated creature can't take a legendary action (§821) |
| `legendary-rays-cost` |  |  | a legendary action costs its shown amount once, however many rays it makes |
| `lenteur-attaque` |  | §267 | une seule attaque par action Attaquer |
| `lenteur-lanceur` |  | §616 | Slow does not hinder its own caster (d100, Reactions, action or Bonus Action, one attack); a slowed creature still is |
| `liane-traction` |  | §502 | Liane avide : la cible touchée est tirée vers la liane invoquée et agrippée par elle ; une seule à la fois, l'ancienne relâchée (§502, brique B22) |
| `ligne-emanation-marques` |  |  | the squares' heights and the marks of a tilted Line and an Emanation (#380 step 8b-2, plan 2) |
| `ligne-emanation-volume` |  |  | the Line and the Emanation as true volumes (#380 step 8a) |
| `ligne-vise-token` |  |  | the mouse tilts a Line toward the token under it, never held (#380 step 8b-1) |
| `ligne-visee-effets` |  | §634 | each look alone and together (§634) |
| `los-between-levels` | keep |  | a target seen from a rampart is not refused as out of sight (Discord, Kai) |
| `lot-c12-ravenloft` |  | §447 | Forme ombrale, Toucher de la mort, Courroux sauvage (aura, Représailles, fin), Seconde peau |
| `lucky-before-return` |  |  | Lucky before the roll: the point of a requested roll that does not count comes back, once (#468) |
| `lucky-before-save` |  |  | Lucky before the roll: a saving throw asked by a spell, on the player's client (#468) |
| `lucky-before-window` |  |  | Lucky before the roll: the button in dnd5e's roll window, GM's side and player's side (#468) |
| `lumiere-vive-scene` |  |  | la case de l'illumination globale dans la configuration de scène |
| `lumieres-duree` |  | §121 | durée, extinction, huile, torche consumée |
| `lumieres` |  | §52 §121 | lampe, lanterne sourde, torche par la boîte à amadou |
| `lutte` |  | §15.2 | repoussé, agrippé, choix fait d'avance |
| `lycanthropes-nuee` |  | §521 | #252, #248 |
| `mage-hand` |  |  | floats, vanishes beyond 30 ft (push, displacement, placement, scene), replaced, commanded with an action |
| `magicien` |  | §28 | Sort mineur appuyé, Façonneur de sorts, Évocation améliorée, Calque illusoire |
| `main-libre` | Arène des refus | §409 | composante somatique, Mage de guerre, Neutralisé et sort long |
| `mains-liste-unique` |  | §642 §409 §567 §584 | One list of held hands: Somatic component with a spell weapon in hand, War Caster, emblem on the Shield, torch, hands rule off, cast anyway (Core §642) |
| `maitre-de-guerre-2` |  | §90 | Attaque précise, Embuscade, Frappe commandée, Chassé-croisé, Balayage |
| `maitre-de-guerre` |  | §87 | Croc-en-jambe, Attaque provocante (dé de supériorité, sauvegarde) |
| `maitre-tacticien` |  | §537 | standing mastery per weapon, chosen from the token menu (issue #160) |
| `malediction` |  | §37 | caractéristique, attaques, actions, résilience |
| `manoeuvres-ca-duree` |  | §89 §90 §669 | rolled AC bonus ends at the start of the Fighter's next turn |
| `marche-interrompue` |  | §99 §166 | clic ailleurs, pause |
| `marque-du-sacrifice` |  | §456 | retirée, elle laisse son Désavantage de Sagesse (leavesEffects) |
| `marque` |  | §16.12 | Rayon traçant consommé par l'attaque suivante, Moquerie cruelle par la sienne |
| `menu-categories` |  |  | the entries come in categories, with a line between two (spec MNU-80 to MNU-83) |
| `menu-clic-milieu` |  |  | the middle click opens the menu, every right-click on an actor is Foundry's (issue #460) |
| `menu-hud-colonne` |  |  | combat, target, visibility, lock, front or back, configure on the menu's token only (issue #460) |
| `menu-hud-etats` |  |  | prone, overlay, exhaustion, concentration, two sources (issue #460) |
| `menu-hud-joueur` |  | §102 | own token only, their HUD's controls, Shift on their own token (issue #460) |
| `menu-hud-niveaux` | keep |  | actor menu: Token HUD column, elevation and bar fields, level and movement palettes on the menu's token only (issue #460) |
| `menu-maj-clic-droit` |  | §16.44 | plain right-click to Foundry's Token HUD, Shift opens the menu (issue #460) |
| `menu-mj-sans-token-jeton` |  |  | the GM with no token in hand gets the menu of a token (issue #470) |
| `menu-mj-sans-token` |  |  | the GM with no token in hand gets the menu of a cell and of a door (issue #470) |
| `menu-portraits-contour` |  |  | stacked elements: the frame on the scene and the keyboard in the column (MNU-120 to MNU-122) |
| `menu-portraits-joueur` |  |  | stacked elements, one portrait each: a player sees only what the scene shows them (MNU-101 to MNU-109) |
| `menu-portraits-mj` |  |  | stacked elements, one portrait each: the GM's side (MNU-101 to MNU-108) |
| `menu-portraits-selection-vue` |  |  | a right-click on a portrait after a pan, on a creature the selected one cannot see, on another level (MNU-112) |
| `menu-portraits-selection` |  |  | a right-click on a portrait selects its creature (MNU-112) |
| `menu-portraits-voisin` |  |  | stacked elements: what a neighbour module declares gets a portrait (MNU-130 to MNU-133) |
| `menu-rouge` |  |  | attacks red, no bar, the rest unchanged, Shift reveals exactly the red ones (issue #460) |
| `metres` | metres | §5.7 | une scène à 1,5 m par case : Vitesse, portée, allonge |
| `meute-invisible` |  | §368 | la meute épargne une créature que le lanceur ne voit pas |
| `minuterie-couleur` |  |  | the bar wears the theme's accent, light, dark and BG3, for the GM and a player (spec SUI-65) |
| `mislead-concentration` |  |  | Mislead: the caster's Invisible ends with his concentration (SUM-19) |
| `modes` | keep | §17.4 | vol, marche, fouissement : élévation cohérente |
| `moine` |  | §24 | Arts martiaux, Déluge de coups, main ouverte, Frappe étourdissante, Défense patiente, Pas du vent, Parade |
| `monster-reach-data` |  |  | Core#523: a missing or wrong reach is fixed at creation and by the diagnostic, a reach typed by hand stays |
| `monster-reach-empty` |  |  | Core#523: dragons whose reach is missing in the compendium attack from their printed reach |
| `monster-reach-forms` |  |  | Core#523: a form whose reach is missing in the compendium attacks from its printed reach (Wild Shape, Polymorph, dnd5e's transformation) |
| `monster-reach-others` |  |  | Core#523: the other monsters whose reach is missing in the compendium attack from their printed reach |
| `monster-reach-right` |  |  | Core#523, controls: monsters whose reach is right attack from their printed reach (Tarrasque, Dragon Turtle's Tail) |
| `monster-reach-wrong` |  |  | Core#523: monsters whose reach is wrong in the compendium attack from their printed reach |
| `monstres-toucher` |  | §18.4 | porte de taille (M3) et sauvegarde sœur (M2) |
| `monture` |  | §490 | monter, déplacement commun, monture contrôlée et ordre, chute (§490, B08) |
| `morsure-agrippe` |  | §504 | au lieu d'infliger les dégâts, l'attaquant agrippe la cible (DD 11 pour s'échapper) ; ou il inflige les dégâts, sans empoignade (§504, brique B24) |
| `mort-explosive` |  | §18.14 | le Méphite explose en mourant |
| `mouvement-couts` |  |  | movement costs: the altitude setting, mode changes, Difficult Terrain, crawling, alternating diagonals |
| `mur-de-feu` |  | §169 §170 §171 | sans diagonale, opaque, face brûlante, traversée, anneau |
| `murmures-fuite` |  | §147 §152 | Murmures dissonants : la fuite par la Réaction |
| `murs-epais` |  | §172 | Mur d'épines, Barrière de lames : sur les cases, ×4, traversée, anneau, abri |
| `murs-fins` |  | §173 | vent, glace, pierre, force, prismatique : sans diagonale, apparition, abri, anneau, couches |
| `negative-energy-flood-targets` |  |  | the save spares an Undead, the Temporary Hit Points anything else (importer-shaped item) |
| `nick-second-offhand` |  | §532 | the Light extra attack once per turn, a second off-hand attack refused then forced |
| `niveau-cinematique-defauts` |  |  | unset settings follow the level's defaults, stored ones keep their value (#423 step 2) |
| `niveau-cinematique` |  |  | runs exactly what Full runs (#423 step 1) |
| `niveau-sort-reaction` |  | §481 | réaction réservée aux sorts de niveau 1 ou moins (§481) |
| `niveau-superieur-attaques` |  | §404 | dés en plus (§404) |
| `niveau-superieur-zones` |  | §406 | Boule de feu à retardement (§406) |
| `niveaux-automatisation` |  | §117 §416 | attaque, sauvegarde, attaque d'opportunité, contenu, au niveau du monde |
| `niveaux` | keep | §14.2 | un plancher arrête la zone et l'attaque |
| `npc-saves-window-concentration` |  |  | Concentration: Advantage, closed on a 1 and a 20, player away, ended behind the window (#363) |
| `npc-saves-window-death` |  |  | Death Saving Throw of a character whose player is away: Advantage, unanswered, healed meanwhile (#363) |
| `npc-saves-window-player-waits` |  |  | a player listed after the GM's creatures does not wait for the GM's answers (#363) |
| `npc-saves-window-player` |  |  | Fireball on two NPCs and a connected player: the GM's windows in turn, the player's own unchanged (#363) |
| `npc-saves-window` | Arène des refus |  | a spell's save: switch on, Advantage clicked, closed, unanswered, scenario tools (#363) |
| `nuee-espace` |  | §505 | nuée : aucun PV temporaire reçu ; une capacité réservée aux créatures dans son espace, refusée (forçable) hors de lui (§505, brique B25) |
| `objet-pilote-autre-scene` |  |  | Spiritual Weapon taken to another scene (region teleport): the concentration goes on; deleted by hand, it ends |
| `objet-pilote-dernier-ordre` |  |  | a turn passed over at the end of the round (piloted object, defeated NPC) does not come back: the next round starts and stays |
| `objet-pilote-lanceur-non-lie` |  |  | an unlinked caster changes scene: what it summoned stays its own and ends with its concentration |
| `objet-pilote-portail-commande` |  |  | a piloted object through a portal during its caster's turn: no free command, the paid one is kept |
| `occultiste` |  | §29 | Décharge répulsive, Buveuse de vie, Âme radieuse, Défenses envoûtantes |
| `ombre-ravenloft` |  | §447 | voir normalement à travers ses propres Ténèbres (Arène de la vision) |
| `opportunite-mains-nues` |  | §428 | un personnage sans arme de mêlée en main |
| `opportunite-pourquoi` |  | §479 | dire pourquoi elle n'est pas proposée |
| `orbe` |  | §16.27 | type choisi, rebond (interactif : choisir un type, puis cliquer la seconde cible) |
| `ouie` |  | §62 | invisible ou dans la brume : entendu ; assourdi ou caché : rien ; cible cachée refusée |
| `pacte` |  | §16.45 | type choisi, Charisme, un seul pacte |
| `paladin` |  | §25 | Châtiment divin, Châtiment de tonnerre (sauvegarde), refus, Vœu d'inimitié |
| `parade-relance` |  | §489 | Parade d'un monstre : l'attaquant relance son jet, le coup est rejugé (§489) |
| `parchemin-objet-pilote` |  |  | a spell's object from the last scroll is commanded, held to its range and dismissed like any other |
| `partage-case` |  | §105 | Forme d'air, Nuée |
| `passifs-releve-2` |  | §236 | aptitudes passives du relevé des trous, niveaux 9 à 20 (Arène des sorts) |
| `passifs-releve` |  | §235 | aptitudes passives du relevé des trous (Arène des sorts) |
| `pastille-curseur` |  | §878 | the badge at the pointer never lies under the cursor image |
| `perf-deplacement` |  |  | a walking token: requests to the server and engine hook time, step by step (baileywiki's report) |
| `perf-planpath-murs` | keep |  | walls and doors: the core is only skipped where it would find nothing (issue #92) |
| `perf-planpath` |  |  | what planPath costs on open ground, same answers without asking dnd5e or the core (issue #92) |
| `perf-vision-glisser` |  |  | dragging tokens with vision: the engine's perception cost, on and bypassed (Tio's report) |
| `perf-vision-rim` |  |  | a crowd on the rim of a darkness: one vision refresh, and a drag along the rim (player) |
| `petite-hutte` |  |  | its area ends with the spell (mark removed, recast, caster leaves, area deleted, 8 hours) |
| `peur-source-transformee` |  |  | Fear, its caster in a Wild Shape in plain sight: Disadvantage kept, no save; a source never placed: Disadvantage kept |
| `phb3` |  | §438 | Manuel des joueurs 3.0.0 : dés du Coup brutal, Affinité élémentaire comptée une fois |
| `piege-jamais-combattant` |  | §16.15 | an object (trap) is never a combatant, a piloted weapon is: launch, Token HUD, createCombatants, explicit option (TRN-161) |
| `pirate-captain-riposte` |  | §19.6 | +3 AC against the triggering attack only (PR #268) |
| `plafond` | Escalade | §192 | Pattes d'araignée, marche au plafond, hors d'allonge, retournement, descente, chute, DD 20 maison |
| `pnj-actions-base-combat` |  | §15.2 | in combat: at the start and when joining; never: none |
| `pnj-actions-base-fin-combat` |  | §15.2 | taken back from unlinked tokens at the end of the combat; kept on request, linked, in another combat |
| `pnj-actions-base-jetons` |  | §15.2 | twenty unlinked tokens of one actor: on each token, never on the directory actor |
| `pnj-actions-base-menu` |  | §15.2 | the GM's token-menu entry; not in mode never, not for a character, not for a player |
| `pnj-actions-base-usage` |  | §15.2 | an NPC Dodges, Shoves, Readies, Hides, Helps and Escapes |
| `porte-chemin-joueur` |  |  | a player's path, drawn then walked, is the same to a far closed door and to a far locked one (MOV-122, MOV-173) |
| `porte-clic-joueur` |  |  | a player's real left click on a door icon: refused from afar, their summon selected too; from close by it opens (MOV-172) |
| `porte-passager` |  | §264 | le passager suit le lanceur |
| `porte-portee-joueur` |  |  | a player opens or closes a door only from close by; the GM, or the setting off: from anywhere (MOV-172) |
| `porte-retenue` |  |  | door held closed by another module: the walk ends at it, with or without another way in |
| `porte-serrure` |  | §244 §247 §243 | crocheter, forcer, clé, DD caché |
| `porte` |  | §18.24 §152 §147 | ouvrir et fermer une porte à distance |
| `portee-au-jet` | Arène des refus | §416 §655 §422 | checked again with the attack mode, not asked twice once forced |
| `potions-action` |  |  | issue #31 |
| `potions-audit` |  | §53 | ce que chacune fait vraiment |
| `potions-dmg` |  | §53 | bues et consommées |
| `potions` |  | §51 | boire, donner, relever, version du Guide |
| `poussee-sans-grille` |  |  | Vague tonnante repousse le Zombi de 10 ft sur une scène sans grille, un mur l'arrête |
| `poussee` |  | §16 | Vague tonnante repousse le Zombi de 10 ft sur un échec |
| `pousser-jusqu-a-metres` | metres | §714 | the "up to" distance question speaks metres (#358 step 3a) |
| `pousser-jusqu-a-pnj` |  | §715 | a GM creature takes the full "up to" distance by default, asks the GM when set to (#358 step 3b) |
| `pousser-jusqu-a` |  | §714 §401 §655 | Repelling Blast, Shield of the Cavalier, Forceful Hand and Push let the player choose the distance (#358 step 3a) |
| `power-word-pain-importer` |  |  | the Constitution save at the end of the bearer's turns |
| `presage` |  | §36 §38.4 | jets notés, attaque, sauvegarde, une fois par tour |
| `pret` |  | §211 | arrive à portée, attaque, sort préparé |
| `prise-polyvalente` | Arène des refus | §149 §584 | one or two hands from what is held |
| `projectile-contresort` |  | §119 | Contresort refusé, une seule fenêtre (§119) |
| `projectiles` |  | §16.27 | Projectile magique, Rayon ardent, Décharge occulte |
| `prone-hoverer-opportunity` |  |  | player |
| `protection-contre-la-mort` |  | §73 | à 1 PV au lieu de 0, puis le sort prend fin |
| `protection-mal-bien-attaque` |  |  | Protection from Evil and Good: an undead attacks the protected target with Disadvantage |
| `protection-mal-bien` |  | §268 | ni Charmé ni Effrayé par un fiélon |
| `pv-flottants-types-separes` |  | §400 | floating damage numbers by type stay apart (§400, three damage types on one hit) |
| `pv-flottants-visibilite` |  |  | floating hit point numbers: who sees them, GM's manual changes silent (GM and player) |
| `rampe` |  | §17.2 | À terre : mode ramper posé et retiré |
| `rangees-sans-details` | Arène des sorts |  | one row per target: dice blocks, no Details button |
| `ravenloft-options` |  | §19.9 | Morsure vampirique, Attraction de la mort, Retour à la vie, Chemin vers la tombe, Sentinelle au seuil de la mort |
| `reaction-area-target` |  |  | acts on the creature it targets, no template, verdict in seconds (REA-77, #443) |
| `reaction-at-zero-hp` | Arène des refus |  | no « damaged » or « missed » window at 0 Hit Points |
| `reaction-condition` | Arène des refus | §19.8 | gaining a condition opens a reaction window |
| `reaction-disengage` | Arène des refus | §133 §179 | a hostile creature disengaging next to you opens a reaction window (Sentinel's line) |
| `reaction-free` | Arène des refus | §129 §489 | a « free » reaction is offered without the Reaction and does not spend it |
| `reaction-late-answer-player` |  | §842 | the reaction still counts; a late answer spends nothing |
| `reaction-legality` | Arène des refus | §408 §418 | legality window: « Use my Reaction » outside its turn, no Reaction left is refused and forceable |
| `reaction-no-preattack` | Arène des refus | §34 | an Opportunity Attack opens no « before the attack » window |
| `reaction-perdue` |  | §501 | réactions multiples : Neutralisé ou Étourdi ne lui ôtent qu'une réaction chacun, avec un avis ; sans la règle, il ne réagit plus (§501, brique B21) |
| `reaction-window-owner` | Arène des refus | §38.6 §418 | the window opens for the reacting creature's player, never for the attacking player |
| `reaction-window-timer` | Arène des refus | §290 §421 §422 | the reaction window has a timer; the GM answers it from the GM queue |
| `reduction` |  | §16.11 §156 §414 §415 | Égide arcanique, Esquive instinctive |
| `refus-clics` | Arène des refus | §411 | attaque, menu, zone hors de portée, téléportation |
| `refused-aid-inspiration-request` |  |  | a help whose cast is cancelled: Bardic Inspiration in the check window, Guidance on a roll requested by the GM (spec ROL-156) |
| `regard-deux-esprits` |  |  | Gaze of Two Minds: spell range measured from the linked creature |
| `regeneration-declaree` |  | §18.13 | montant, types de dégâts déclarés, arrêtée au soleil |
| `regeneration` |  | §18.13 | soin au début du tour, coupée par le feu, troll à 0 PV |
| `reglages-bouton-popout` |  |  | same size in the sidebar and in the popped-out Settings tab (light, dark) |
| `reglages-cadenas` |  |  | the padlock of level-dependent rows: follows the level when open, keeps its value when closed (#424 A2) |
| `reglages-champs` |  |  | compact right-aligned fields, colour picker, visible slider track (dnd5e dark, BG3) |
| `reglages-effacer` |  |  | the tab's defaults button removes the stored values of the visible rows (#424 A1) |
| `reglages-fichier-noms` |  | §881 | the import window names every setting, the Automatic roll table's and the retired ones too (§881) |
| `reglages-fichier-stocke` |  |  | export then import keeps each setting's value and its stored-or-not state (padlocks) (#424 A3) |
| `reglages-fichier` |  | §630 | export to a JSON file and import back, with the confirmation window (§630) |
| `reglages-imposes-clic` |  |  | the GM's « Players » tab by real clicks (SET-36) |
| `reglages-imposes-defauts` |  |  | the imposed value comes before the level's default (SET-40) |
| `reglages-imposes-ecran` |  |  | the player's greyed row, the GM's « Players » tab (SET-36, SET-39) |
| `reglages-imposes-voisin` |  |  | a neighbour's key, Loot & Trade's clickToLoot (SET-35, step 2) |
| `reglages-imposes` |  |  | kept aside, imposed, given back; the GM's value untouched (SET-37, SET-38) |
| `reglages-jet-automatique-ecran` |  |  | the Automatic roll table in en, fr, pt-BR, light and dark, and what a player sees (#455) |
| `reglages-jet-automatique` |  |  | the Automatic roll table: rows, damage switches, Lucky box, levels, defaults, older worlds (#455) |
| `reglages-joueur` |  |  | the GM-only client settings are hidden on a player's client, shown on the GM's (#425) |
| `reglages-recherche` |  |  | the search finds a setting from everyday words, the automatic roll table too (#525) |
| `reglages-vue-note` |  |  | one-time note on the simple view, clickable hidden-changed reminder, view memory out of file and defaults (#386 step 3) |
| `reglages-vue-simple` |  |  | Advanced and House rules switches, search finds everything, defaults only what is shown (#386) |
| `regle-forcee-discrete` | Arène des refus |  | dérogations visibles par toute la table, pas celles du MJ, MJ seulement (issue #178) |
| `regle-forcee` | Arène des refus | §408 | fenêtre de légalité, alerte au MJ, carte marquée |
| `releve-sorts-1` |  | §157 | Flou, Assassin imaginaire, Duel forcé, État cadavérique, châtiments, Repli expéditif |
| `releve-sorts-2` |  | §157 | Melf, Fracassement, Héroïsme, Sommeil, Hâte, Bouclier |
| `releve-sorts-3` |  | §158 | zones qui durent |
| `releve-sorts-4` |  | §159 | auras et invocations |
| `releve-sorts-5` |  | §160 | soins, états, seuils de PV |
| `releve-sorts-6` |  | §161 §403 | invisibilité, Injonction, Télékinésie, Otiluke, Globe, Clignotement, élémentaires mineurs |
| `releve-sorts-7` |  | §162 | Mur de force, Mur de feu, Mur prismatique, Cage de force |
| `releve-sorts-8` |  | §163 | Champ antimagie, Coquille antivie |
| `releve-sorts-9` |  | §164 §309 | Lévitation, Inversion de la gravité, Embruns, Vif carquois, élémentaire, céleste, Grêle d'épines |
| `renvoi-choix` |  | §293 §438 | Renvoi des morts-vivants : liste des créatures à 9 m, Calcination à la place |
| `renvoi-degats` |  | §499 | linceul : l'attaquant au corps à corps subit le même montant de dégâts résistés, rien à distance ni sans auteur, effet dissipé par des dégâts radiants (§499, brique B19) |
| `renvoi` |  | §16.25 | Calcination des morts-vivants |
| `repasse-arc` |  | §353 | Arc du serment : Avantage, abri et longue portée contre l'ennemi juré |
| `repasse-c1` |  | §295 | corrections déclaratives de la repasse (Arène des sorts) |
| `repasse-c10` |  | §305 §438 | invocations : destrier à la mort du lanceur, Compagnon sauvage au Repos long (Arène des sorts) |
| `repasse-c11` |  | §306 | Troisième œil, Illusions améliorées (Arène des sorts) |
| `repasse-c12a` |  | §316 | Rage persistante à l'initiative (Arène des sorts) |
| `repasse-c12b` |  | §309 §403 | Invocation de céleste à la pose, Métal brûlant, Choc de vie, Aura de protection contre la magie, Rage en armure lourde |
| `repasse-c12c` |  | §311 | Compagnon primitif sur ordre, familier sans attaque, Plénitude stellaire (Arène des sorts) |
| `repasse-c12d` |  | §312 | Souffle du dragon donné à l'Allié (Arène des sorts) |
| `repasse-c12e` |  | §308 | Coup brutal, Défense multiattaque, Maléfice occulte, Mot de pouvoir étourdissant, Fragilisation occulte, Vision ombreuse |
| `repasse-c12f` |  | §310 | Défenses envoûtantes, Désintégration, Toucher du médecin, Modification de mémoire (Arène des sorts) |
| `repasse-c12g` |  | §313 | Double illusoire, Main de l'ultime miséricorde, Toucher restaurateur, Concentration parfaite (Arène des sorts) |
| `repasse-c12h` |  | §314 | Décharge répulsive sur un autre tour de magie, vol de Révélation charnelle (Arène des sorts) |
| `repasse-c12i` |  | §315 | Tireur embusqué : un tir raté ne révèle pas (Arène des sorts) |
| `repasse-c12j` |  | §317 | Source d'inspiration au Repos court (Arène des sorts) |
| `repasse-c2` |  | §296 | créatures de votre choix, plafond, réserve à répartir (Arène des sorts) |
| `repasse-c3` |  | §298 | coût d'action : Magie de guerre, Arme sacrée (Arène des sorts) |
| `repasse-c4` |  | §299 §509 | Rage (aptitudes tenues), fins sur Neutralisé (Arène des sorts) |
| `repasse-c5` |  | §300 §531 §540 | zones, émanations, entrées (Arène des sorts) |
| `repasse-c6` |  | §301 | réactions : Interception, Représailles, Chute ralentie, Feuille morte (Arène des sorts) |
| `repasse-c7` |  | §302 | Avantage et Désavantage oubliés (Arène des sorts) |
| `repasse-c8` |  | §303 | Protection contre la mort contre Mot de pouvoir mortel, Aide à pleins PV (Arène des sorts) |
| `repasse-c9` |  | §304 | Faveur du destin regagnée à l'initiative (Arène des sorts) |
| `repasse-k1` |  | §322 | fin des états de monstre lue dans le texte : sauvegarde répétée, fin sur dégâts, second échec (Arène des sorts) |
| `repasse-k10` |  | §331 | Avantage conditionnel des monstres lu dans le texte (Arène des sorts) |
| `repasse-k10b` |  | §334 | Avantage de la condition d'activation, Désavantage contre la créature (Arène des sorts) |
| `repasse-k10c` |  | §334 | À terre seulement après une charge (Arène des sorts) |
| `repasse-k10d` |  | §334 | Désavantage au soleil (Arène des sorts) |
| `repasse-k11` |  | §332 | pas de dégâts sur une réussite quand le texte n'en donne pas (Arène des sorts) |
| `repasse-k12` |  | §333 | capacités propres des monstres lues dans le texte (Arène des sorts) |
| `repasse-k12b` |  | §333 | CA du Miasme, Épuisement, porte « qui voit la créature » (Arène des sorts) |
| `repasse-k12c` |  | §333 | porte Mort-vivant d'un effet de sauvegarde, Invisibilité rompue à l'attaque (Arène des sorts) |
| `repasse-k12d` |  | §333 | Posture défensive lue dans le texte (Arène des sorts) |
| `repasse-k1b` |  | §334 | immunité temporaire après une réussite, porte « qui n'est pas un Mort-vivant » (Arène des sorts) |
| `repasse-k1c` |  | §334 | identifiant par créature, porte « à 0 PV », porte « Charmé » (Arène des sorts) |
| `repasse-k1d` |  | §334 | Esquive : rien sur une réussite (Arène des sorts) |
| `repasse-k2` |  | §323 | mort à 0 PV et paliers de PV lus dans le texte des monstres (Arène des sorts) |
| `repasse-k3` |  | §324 | un seul effet (tiré ou au choix), Domination d'esprit, Malédiction funeste (Arène des sorts) |
| `repasse-k4` |  | §325 | empoignade des monstres : allonge de la prise, DD d'évasion de la donnée (Arène des sorts) |
| `repasse-k5` |  | §326 | actions légendaires : dépense, attaque annoncée gratuite, une par tour (Arène des sorts) |
| `repasse-k6` |  | §327 | Réactions des monstres : parade lue dans le texte, identifiants propres, Réactions perdues (Arène des sorts) |
| `repasse-k6b` |  | §334 | Réactions de monstres proposées d'après leur déclencheur (Arène des sorts) |
| `repasse-k7` |  | §328 | dégâts récurrents, soins bloqués, absorption lus dans le texte des monstres (Arène des sorts) |
| `repasse-k7b` |  | §334 | dégâts au début du tour de la créature qui a posé l'effet (Arène des sorts) |
| `repasse-k7c` |  | §334 | En feu au toucher, Réactions perdues lues dans le texte (Arène des sorts) |
| `repasse-k8` |  | §329 | poussées des monstres lues dans le texte (Arène des sorts) |
| `repasse-k8b` |  | §334 | poussées « pushes the target … away from itself » (Arène des sorts) |
| `repasse-k8c` |  | §466 §329 §715 | poussées que K8 ne lisait pas : Tentacule, Saut mortel, Implosion (Arène des sorts) |
| `repasse-k9` |  | §330 | portes de taille (sauvegarde) et de type lues dans le texte (Arène des sorts) |
| `repasse-marteau` |  | §352 | Marteau de tonnerre : coup de tonnerre autour de la cible touchée |
| `repasse-mj` |  | §366 | Amitié rompue par le lanceur, Avantage aux attaques du Bouffon |
| `repasse-o1` |  | §335 §457 | donnée premium des objets corrigée à la création et par le diagnostic |
| `repasse-o2` |  | §336 | sauvegardes et défenses d'objets (porté et harmonisé, Antidote, Broche de défense) |
| `repasse-o3` |  | §337 | Baguette de paralysie (durée, sauvegarde répétée), Huile de taggit (réveil) |
| `repasse-o4` |  | §338 | lancers qui remplacent une attaque, zone qui prend son origine, invocation d'objet au combat |
| `repasse-o5a` |  | §339 | propriétés Lourde (Désavantage sous 13) et Chargement (un tir par action) |
| `repasse-o5b` |  | §340 | dégâts en plus contre un type de créature (Vengeresse sacrée enchantée, Épée radieuse) |
| `repasse-o5c` |  | §341 | Anneau du bélier (poussée), Bâton percussif et Épée acérée (règles attachées) |
| `repasse-o6` |  | §342 | Anneau d'esquive totale (réaction, porté seulement), réactions d'objets attachées |
| `repasse-o7` |  | §343 | Cape de déplacement, Bracelets de défense, Anneau d'action libre |
| `repasse-o8a` |  | §344 | Sceptre d'absorption et Bâton du thaumaturge : un sort qui ne vise que le porteur est annulé |
| `repasse-o8b` |  | §345 | Dague venimeuse enduite et Tueuse de géants : sauvegarde de la cible au toucher |
| `repasse-o8c` |  | §346 | capuchon de la Lanterne à capuchon, lumière d'une arme enchantée (Langue de feu, Épée sélène) |
| `repasse-o8d` |  | §347 | Bouclier antiprojectiles et Bouclier d'attraction : défenses contre les attaques à distance |
| `repasse-o8e` |  | §348 | Hache du berserker et Arc du serment : Désavantage avec les autres armes |
| `repasse-o8f` |  | §349 | Le Crâne et le Parchemin d'invocation de titan : invocations hostiles |
| `repasse-o8g` |  | §350 | parchemins de sort : liste de classe, test au-dessus du niveau, Utilisation d'objets magiques |
| `repasse-o8h` |  | §351 | Mangonneau : une cible trop près ne peut pas être touchée |
| `repasse-o9a` |  | §354 | poisons, pièges, talismans, Voleuse de vie, Sceptre de suzeraineté, Masse d'anéantissement, Liens de fer, adamantium |
| `repasse-o9b` |  | §355 | Fléau d'ébène, Noirtranchant, Épée voleuse de vie, Demonomicon |
| `repasse-o9c` |  | §356 | Hache du berserker et Épée vengeresse : la colère quand le porteur est blessé |
| `repasse-o9d` |  | §357 | crocheter sans outils de voleur, forcer avec un Pied-de-biche |
| `repasse-o9e` |  | §358 | Bouclier gardesort : Désavantage aux attaques de sort |
| `repasse-o9f` |  | §359 | Huile éthérée sans cible, Menottes, Corde d'enchevêtrement |
| `repasse-o9g` |  | §360 | Anneau d'invisibilité, Le Bouffon |
| `repasse-o9g2` |  | §361 | Cape elfique : Perception passive des ennemis −5 |
| `repasse-o9g3` |  | §362 | Bottes de rapidité : talons claqués, Vitesse doublée, attaques d'opportunité au Désavantage |
| `repasse-o9h` |  | §363 §601 | Poison, othur, pugilistes, résistance, perle, cor, parchemin, poussière, huile, dynamite |
| `repasse-rayons` |  | §334 | rayons oculaires du Tyrannœil (Arène des sorts) |
| `repasse-soins-jiangshi` |  | §460 | Absorption d'énergie du Jiangshi : soin égal aux dégâts nécrotiques (Arène des sorts) |
| `repasse-teleport-apres-attaque` |  | §464 | Griffes de l'Esprit yugoloth : téléportation offerte après l'attaque (Arène des sorts) |
| `repasse-teleport-arrivee` |  | §463 | téléportation avec zone à l'arrivée : Téléportation radieuse (Arène des sorts) |
| `repasse-teleport-contrainte` |  | §465 | destination contrainte : Poursuite, Marche des arbres (Arène des sorts) |
| `repasse-teleport-creatures` |  | §461 | téléportation de soi des créatures à la portée de leur action (Arène des sorts) |
| `repasse-teleport-depart` |  | §462 | téléportation avec zone sur l'espace quitté : Téléportation mortelle (Arène des sorts) |
| `repliques` |  | §16.25 | Image miroir |
| `represailles-sauvegarde` |  | §487 | une sauvegarde réussie contre un sort ouvre la réaction, ratée non (§487) |
| `resistances` |  | §18.9 | à la magie, légendaire |
| `ressources-forcees` | Arène des refus | §410 | emplacement, préparation, utilisations |
| `revele` |  | §16.36 | Poussière d'étoile annule Invisible |
| `review-478-gates` |  |  | Ravenloft creature features: who they reach, what lands |
| `review-478-offers-player` |  |  | Ravenloft: offers and saves, GM's side and player's side |
| `review-478-plans` |  |  | Ravenloft creatures: Multiattack plans and their swaps, the summoned shadow |
| `review-478-turns` |  |  | Ravenloft creature features: ends, turn moments, zones |
| `review-480-ends` |  |  | Monster Manual features: when their effects end |
| `review-480-holds` |  |  | Monster Manual features: holds, sizes, forced moves |
| `review-480-moments` |  |  | Monster Manual features: offers, light, conditions of the target |
| `review-480-player` |  |  | Monster Manual features on a player's character, seen from the player's client |
| `review-480-vortex` |  |  | Monster Manual features: the Invisible Stalker's Vortex |
| `rider-above-mount` |  |  | a rider is drawn above its mount: an aim at the centre of the pair reaches the rider, GM and player |
| `riposte` |  | §16.9 | Bouclier de feu (chaud), Armure d'Agathys |
| `robustesse` |  | §61 | sauvegarde à 0 PV, DD 5 + dégâts, pas sur un critique |
| `rodeur` |  | §26 §223 | Marque du chasseur, Frappe effroyable, Tueur de colosses, Tueur implacable, Chasseur précis |
| `roll-bonus-formula` |  |  | a die added to a failed save when the paying activity has no roll (importer-shaped Favored by the Gods) |
| `rolls-spec-abri` |  |  | half cover: +2 on a Dexterity save that targets its creature, judged from the author; none on Wisdom nor for Sacred Flame |
| `rolls-spec-aides` |  |  | aids in the check window: an Advantage paid by a use, Guidance asked from the window |
| `rolls-spec-baton` |  |  | Staff of Charming: a failed save against an Enchantment spell turned into a success, once until dawn, no charge, no Reaction |
| `rolls-spec-des` |  |  | dice: a natural 1 on an attack, a save, a death save, not Initiative; the Ambush die on the first Initiative only |
| `rolls-spec-heroique` |  |  | Heroic Inspiration on a saving throw: its own card, the save message kept, the verdict on the new total |
| `rolls-spec-intensifie` |  |  | Heightened Spell: the first hostile target, not an ally before it |
| `rolls-spec-joueur` |  |  | the player's side: save window delay, closed window and request card, ability choice, group roll delay, contest (both rolls without a window) |
| `rolls-spec-lutte` |  |  | escaping a grapple: no window, the better skill, the DC on the roll, Inescapable, Powerful Build |
| `rolls-spec-mj` |  |  | GM side: rolled at once, free check, unanswered willing question, Help on a check |
| `rolls-spec-sorts` | Arène des sorts |  | spells: Enthralling Speech on a creature not fought, Magical Ambush |
| `roublard-choix` |  | §223 | Attaque sournoise au choix, activité de l'item |
| `roublard` |  | §20 | Attaque sournoise, Frappe malicieuse, Ruse, Visée appliquée, Esquive totale, Insaisissable, Assassinat |
| `sanctuaire` |  | §16 | le Zombi doit réussir une sauvegarde pour attaquer le Magicien |
| `sans-charge` |  | §77 §410 | Nuage fétide du Dretch, le MJ lance quand même |
| `sans-das-choix` | Arène de l'abjuration | §611 | dnd5e's activity choice is left to the player (Arcane Ward) |
| `sans-das-invocation` |  |  | what a spell cast without DAS places is left to dnd5e: no command, no cost, no « Dismiss » |
| `sans-das-jeton-ordinaire` |  |  | a token placed without DAS enters areas and pays its movement like any other (SUI-83) |
| `sans-das-liste` |  | §395 | the world's list: used by dnd5e alone, no passive rule, back when taken off |
| `sans-das-marque` | Arène des refus | §635 | the mark every user sees on a listed item: sheet row, item sheet, live on the player's client |
| `sans-opportunite` |  | §18.15 | Agile, Rôder |
| `saut-vaincus` |  |  | turn skips defeated NPCs (setting skipDefeatedNpcs) |
| `saut` |  | §208 | longueur avec et sans élan, Bottes, atterrissage, chute automatique |
| `sauvagerie-choix` |  | §516 | Sauvagerie martiale au choix, réglage automatique |
| `sauvagerie-decochee` |  |  | Savage Attacker unticked in the On hit window (GM and player, in and out of combat) |
| `sauvegarde-repetee` |  | §16 §16.8 | Immobilisation de personne, fin de tour du Guerrier |
| `sauvegarde-zone` |  |  | Mains brûlantes sur un Zombi |
| `save-activity-bonus` |  |  | GM and player (#528) |
| `save-mode-both-sides-player` |  |  | the player's window opens on Normal (#526) |
| `save-mode-both-sides` |  |  | the GM's window opens on Normal (#526) |
| `save-own-modifier` |  |  | with Advantage, Portent and cover, alone and together, with and without an activity bonus (#526, #528) |
| `scene-supprimee-vue` |  | §603 | deleted scene viewed by an absent player: world time changes throw nothing once the launcher drops it (Simple Timekeeping) |
| `secours-roles` |  | §597 | a shipped rule reaches a home copy through its role fallbacks, the official item reads its ids |
| `securite-requetes` |  | §471 | seulement ce qu'il a le droit de demander (§471) |
| `shield-every-hit-player` |  |  | the window, its verdict and its default (#452) |
| `shield-every-hit` |  | §138 | Shield is offered on every hit, its button says whether the hit will miss (#452) |
| `shillelagh-weapon-ability` |  |  | Topple's DC and Pole Strike follow the ability of a Shillelagh or pact weapon |
| `sight-from-corners` |  |  | a clear line from one corner of the observer's space is enough to see, on the rim of a darkness (GM and player) |
| `sight-to-corners` |  |  | a clear line to one corner of the target's space is enough to see it, on the rim of a darkness or a fog (GM and player) |
| `silence` |  | §37.4 §226 | effet porté dans la zone, entrée, sortie, fin |
| `smite-counterspell-targets` |  | §125 | a smite countered on the same client: the attack's target put back is not taken by another action |
| `sneak-default-world` |  | §713 | Sneak Attack asks by default, a world already in use keeps automatic |
| `sort-reactif` |  | §16.26 | Mage de guerre (interactif : choisir un sort dans la fenêtre) |
| `sorts-alara` |  | §16.47 | Invisibilité, Assistance, Stabilisation, Restauration partielle, Passage sans trace |
| `sorts-clerc-druide` |  |  | effets au niveau lancé, effets au choix, poison, retour à la vie |
| `sorts-codes` |  | §300 | Protection contre le mal et le bien, Lien de protection, Cécité/surdité, Tempête de neige, Aura de vitalité, Convocation de fée |
| `sorts-courants` |  | §283 | Sphère glacée d'Otiluke, Contamination, Lenteur (échec des sorts somatiques) |
| `sorts-couverts` |  |  | bonus, CA, vitesse, soins, dégâts, cibles |
| `sorts-lot-1` |  | §37.5 | Soins, Lueur d'espoir, Prière, Charme, Apaisement, Couteau de glace, Chauffer le métal, Épines, Vision |
| `sorts-lot-2` |  | §284 §208 | Danse d'Otto, Épine mentale, Aliénation, Prémonition (effets vides dans la donnée) |
| `sorts-lot-3` |  | §285 | Terreur, Mauvais œil, Confusion, Couronne du dément, Fou rire de Tasha (contrôle) |
| `sorts-lot-4` |  | §286 | Nuée de météores, Tempête de feu, Chaîne d'éclairs (zones multiples, cibles choisies) |
| `sorts-lot-5` |  | §287 | Rayon de soleil, Ténèbres qui dissipent les lumières de sort (lumières) |
| `sorts-lot-6` |  | §288 | Flèche de foudre, Dissipation du mal et du bien, Dédale, Coup au but (données du PHB) |
| `sorts-mineurs-seuls` |  | §503 | après une capacité, plus de sort ce tour sauf un sort mineur d'une action : Bénédiction refusée, Trait de feu permis (§503, brique B23) |
| `sorts-restants` |  |  | Représailles infernales, Vigueur arcanique, Foulée brumeuse |
| `souffle-airain-sommeil` |  |  | Brass Dragon's Sleep Breath: Incapacitated, then Unconscious on the second failure (Spell Arena) |
| `souffle-argent-paralysant` |  |  | Silver Dragon's Paralyzing Breath: Incapacitated, then Paralyzed on the second failure (Spell Arena) |
| `souffle-sauvegarde-sans-reponse` |  |  | an unanswered repeated save of a two-stage breath: one card, answered late (Spell Arena) |
| `souffle-second-effet-introuvable` |  |  | a copy whose activities do not cite the second effect: the condition goes onto the first (Spell Arena) |
| `sous-classes-ravenloft` |  | §95 §441 | Patron Mort-vivant, Sorcellerie de l'ombre, Fantôme, Gardien creux |
| `soutien-intention` |  | §15.2 | avantage d'un allié, action préparée |
| `spell-antimagic-limits` | Arène des refus | §436 | Antimagic Field: GM alert for summons, unaffected target named on the card, teleport in or out refused and forceable |
| `spell-cancel-costs-nothing-player` | Arène des refus |  | player: a cast given up before it is applied costs nothing and keeps the concentration held; a confirmed cast costs once |
| `spell-cancel-costs-nothing` | Arène des refus |  | GM: a cast given up before it is applied costs nothing and keeps the concentration held; a confirmed cast costs once |
| `spell-cancel-dynamic-stack` | Arène des refus |  | dynamic stack on: a cast given up over a pile costs nothing, confirmed it costs once (GM and player) |
| `spell-legendary-ask` | Arène des refus | §18.9 | Legendary Resistance on "ask": the GM is asked after a failed save, yes spends one, no keeps the failure |
| `spell-long-casting` | Arène des refus |  | a one-minute spell is cast at once in combat, Action free; refused to an Incapacitated caster |
| `spell-refusals` | Arène des refus | §22 §17.3 §225 §408 | what stops a spell: charm, plane, sight, range in one forceable window; no spell while raging |
| `spent-enchantment-given-up` | Arène des refus |  | an enchantment that lasts one casting is spent by a spell applied, never by a spell given up |
| `sphere-otiluke` |  | §232 | cible consentante, rien ne traverse |
| `spirit-guardians-allies-player` |  |  | a player's ally walks in unslowed, an enemy or an area without DAS is dnd5e's (#476) |
| `spirit-guardians-allies` |  |  | the halved Speed spares the caster and its allies (#476) |
| `spirit-guardians-choice-player` |  |  | cast by a player, the choice opens at the player's (#476) |
| `spirit-guardians-choice-settings` |  |  | the choice: no answer, setting never / mixed / always, area gone (#476) |
| `spirit-guardians-choice` |  | §401 | the caster chooses who is affected, saves and halved Speed follow (#476) |
| `srd61-barbare` |  | §434 §433 | Coup brutal du SRD 6.1 : handicapant, puissant, chancelant, fendant, deux effets |
| `srd61-clerc` |  | §434 §433 | Disciple de la vie du SRD 6.1 : sort enchanté, non enchanté, ancienne forme (bonus compté une fois) |
| `srd61-roublard` |  | §434 §433 | Frappe rusée (Poison) et Frappes sournoises (Assommer) du SRD 6.1 : effet commun, sauvegarde rejouée, fin sur dégâts |
| `stack-unfold-attackable` |  |  | aimed at, attacked by a click, targeted, in the menu, in an area; the creature on it first; GM and player |
| `stack-unfold-badge` |  | §813 | a trap token: its chip is its own image with its state, its menu has no creature's entry, GM and player |
| `stack-unfold-door` |  |  | the dynamic stack: a door whose icon lies on a creature gets its chip, a left click on the chip opens the door, a right click its menu, GM and player |
| `stack-unfold-objects` |  |  | the GM's faded bottom chip, nothing for the player while hidden, never aimed at, GM and player |
| `stack-unfold-sizes` |  |  | the dynamic stack: under a larger chip, a smaller one keeps a band of its own, GM and player |
| `stack-unfold-things` |  |  | the dynamic stack: a chest and a trap a neighbour declares under a creature get their chips, a click opens their menu, GM and player |
| `stack-unfold` |  |  | the dynamic stack: it opens under a resting pointer, each chip picks its creature, the click and the aim take it, GM and player |
| `stale-in-flight-targets-player` | Arène des refus | §125 | a player's client |
| `stale-in-flight-targets` | Arène des refus | §125 §55 | targets set by hand after an action that never settles (Help, a window given up) |
| `succes-a-un-prix-carte-de-demande` | Arène du succès à un prix | §376 | sauvegarde lancée depuis la carte de demande du moteur |
| `succes-a-un-prix` | Arène du succès à un prix | §242 | attaque, pastille, pause, sauvegarde, jet demandé |
| `suivre-hors-d-etat` | keep | §41.3 §656 | a creature that cannot move does not follow (forceable), and stops following when it falls |
| `suivre` | keep | §41.3 | un token en suit un autre, la boucle refusée, l'ordre qui tombe |
| `summons-spec-ends` |  |  | ends of a summon: joining the combat, replaced steed, at 0 HP, hurt, own duration, distance, concentration (SUM-27, 83, 88, 89, 91, 92, 94) |
| `summons-spec-lights` |  |  | Dancing Lights and Invoke Duplicity: shared command, range, image, cast from, distance, ends (SUM-44…47, 52) |
| `summons-spec-pilot` |  |  | piloted objects: command cost, one move and one use, distance, no opportunity attack, end (SUM-38…52) |
| `summons-spec-player` |  |  | player side: lights' cluster, illusion's tether, weapon's turn, dismissal, form request (SUM-24, 38, 44, 45, 52, 117) |
| `summons-spec-pulses-2` |  |  | more pulses: Guardian of Faith on entering, the pack on entering and on ending a turn, the hound's one bite (SUM-55, 57, 59) |
| `summons-spec-pulses` |  |  | pulses: who is hit, once per turn, end of any turn, the elemental's enemies; a new familiar empties the pocket (SUM-53, 56, 60, 61, 65, 68) |
| `summons-spec-sources` |  |  | where a summoned creature is taken from: Monster Manual first, broken links repaired by id (SUM-11, SUM-12) |
| `summons-spec-wildshape` |  |  | Wild Shape's ends: temporary HP kept, Incapacitated, duration, new form, 0 HP (SUM-110…114, 119, 123, T1, T2) |
| `summons-spec-windows` |  |  | the form and profile windows, summons placed on cast, objects out of the combat (SUM-04, 05, 06, 08, 13, 14, 15, 20, 21, 29, 30, 31) |
| `taille` |  | §16.26 | Taille |
| `tashas-bladesong-2014` |  |  | Bladesong kept in light armor, Song of Defense and Song of Victory tied to it (issue #472) |
| `tashas-donnees` |  |  | Tasha's data fixes (simulated) and the Laser Rifle at creation |
| `tashas-namesakes-2014` |  |  | Tasha's 2014 Hand of Harm and Glorious Defense, told apart from the 2024 features of the same name (issue #518) |
| `telekinesie` |  |  | Poussée télékinésique repousse le Zombi de 5 ft sur un échec |
| `teleport-companions` | Arène des refus | §884 | a creature's teleport that moves another one: a willing demon, a rider, a grappled creature |
| `teleport-range-large` | Arène des refus | §891 | a teleport's range is the creature's own displacement: a Huge creature goes no farther than a Medium one |
| `tenaille` |  | §369 | Avantage de part et d'autre, pas sur des côtés voisins, ni avec un allié Neutralisé |
| `tenebres` |  | §16.31 | Ténèbres, Poussière d'étoile, Lumière du jour |
| `tentacules-reussite` |  |  | rien sur une sauvegarde réussie (Manuel et SRD) |
| `terrain-cadavre` |  |  | corpse: a dead creature's square is not Difficult Terrain, a living one's is (MOV-55) |
| `terrain-grele` |  | §261 | le terrain difficile reste jusqu'à la fin du prochain tour du lanceur |
| `terreur-lanceur-parti` |  |  | Fear, its caster in sight, then gone to another scene: Disadvantage and no save, then the opposite |
| `texte-monstres-soleil-durees` |  | §322 §521 | Sensibilité au soleil aux tests, durée d'un effet sans état (#250, #251) |
| `theatre` |  | §220 | automatisations en pause, puis rétablies |
| `theme-carte` |  |  | hit chance pill and GM alert stay dark in the light theme, BG3 ink |
| `theme-fenetres` |  |  | big DAS windows (settings, masteries) follow the theme instead of the site's dark palette |
| `theme-interface` |  |  | table and player choices, themed dialog, repaint, on the map, Combat UI follows |
| `theme-theatre` |  |  | a themed window keeps its theme while Theater of the Mind is on (release notes) |
| `theme-tour` |  |  | right-click menu (on the map), timed and untimed engine windows, countdown bar |
| `thrown-click-beyond-reach` | Arène des refus | §16.29 | thrown in a targeting, walked up to with the plain click (javelin, dagger, handaxe) |
| `tides-of-chaos-wait-player` |  |  | Tides of Chaos, from the player's client: the attack follows the answer without a wait (Core#515) |
| `tides-of-chaos-wait` |  |  | Tides of Chaos: the attack follows the answer without a wait (Core#515) |
| `time-stop-edits` |  |  | previous turn, removed combatants, death and end of combat during the turns in a row |
| `time-stop-ends-early` |  |  | ended early by the GM: no leftover turns in a later round |
| `time-stop-once-per-turn` |  | §664 | once per turn comes back on each turn in a row (Savage Attacker) |
| `time-stop-player` | Arène des refus |  | cast and played by a player, the GM gives the turns back |
| `time-stop-round` |  | §664 | the caster last in the round: the round does not end for the others |
| `time-stop` |  |  | turns in a row, the others frozen meanwhile |
| `tir-au-contact-jet` |  |  | the close-combat Disadvantage is the one rolled |
| `tiroir-etats` |  | §620 | GM token menu: cover conditions exclusive, favourites picked and remembered, none for a player |
| `tour-budget` |  |  | fresh at the start of combat and of the creature's turn, kept on another's, fresh on going back |
| `tours-de-magie` |  | §23 | Rayon de givre, Contact glacial, Éclat mental, Poigne électrique, Glas, Amitié, Frappe assurée |
| `traction` |  |  | Fouet d'épines attire le Zombi de 10 ft au toucher |
| `traduction-creation` |  | §204 | objets et créatures restés en anglais |
| `trait-ensorcele` |  | §16.43 | lien, action Bonus, rupture hors de portée |
| `troc-du-filou` |  | §38.2 | échange de place avec l'illusion, une fois par tour |
| `trousse-de-soins` |  | §50 | stabiliser une créature à 0 PV |
| `turn-back-no-replay` |  | §15.2 §17 §18.13 §212 | fresh budget, no Death Saving Throw, Regeneration or Burning played again (TRN-110) |
| `type-degats-choisi-declaration` |  | §661 | activity.dealsType and damageType "weapon" read the picked type (Core#356, §661) |
| `type-degats-choisi` |  |  | the chosen damage type counts: Elemental Adept, Conjure Minor Elementals' 2d8 (Core#321) |
| `types-immunites` |  | §16.8 | pas un humanoïde, immunisé contre l'Épuisement, contre Empoisonné |
| `ui53-free-casting-bar-player` |  |  | a spell with a free casting in the bar of a player without spell slots left, in combat |
| `ui53-free-casting-bar` |  |  | a spell with a free casting is active in the bar of a character without spell slots, and a click makes it |
| `une-cible-2` |  |  | the one-target part: halved by its target's save, reduced by its Resistance, named on the card (Core#358) |
| `une-cible` |  |  | bonus damage for one target only: Radiant Soul and Celestial Revelation (Core#358) |
| `usage-lifecycle` |  | §636 | begin at the click, end cancelled on Escape, end used at the card (§636) |
| `vague-destructrice` |  | §263 | les alliés du lanceur sont épargnés |
| `vampire-weakness` |  | §484 | sunlight at turn start, running water at turn end, Disadvantage on checks (PR #265) |
| `variantes-attaque` |  | §18.8 | charge, En sang, avantage |
| `verif-drafts-a-manual-dice` | Arène des refus |  | manual dice on a player's client: DAS attack, damage and save wait for the typed result |
| `verif-drafts-b-true-strike-javelin` | Arène des refus |  | True Strike with a javelin: what a click on a far and on an adjacent target does |
| `verif-drafts-c-grate-sight` |  |  | a grate wall: cover degrees, and whether it blocks sight |
| `verif-drafts-de-combat-ui-player` |  |  | Combat UI: exact HP between players in the Party, names in the initiative strip |
| `verrou-forme-porte` |  | §488 | tentative punie et refusée, Régénération suspendue (§488, brique B09) |
| `vision-coeur-couleur` |  |  | issue #318: Truesight shorter than Darkvision keeps its disc in colour (GM and player) |
| `vision-lumiere-regles` |  | §16.48 §184 | twilight, Adjust darkness regions, a token without its own vision, the scene padding (Vision spec) |
| `vision-refus-forces` | Arène des refus | §62 §15.2 §408 | Hide while seen, a Hidden target, two reasons in one window: refused, then forced (Vision spec) |
| `vision-tenebres` |  | §62 | Ténèbres, Vision du diable, vision dans le noir, vision véritable, vision aveugle (Arène de la vision) |
| `vision-zones` |  |  | brume, Silence, murs (vue, son), vibrations et vol (Arène de la vision) |
| `vision` |  |  | non vu, invisible, aveuglé |
| `vol-menu` | keep | §238 | s'envoler et atterrir selon la Vitesse de vol |
| `zero-pv` |  | §17 | dégâts à 0 PV (échec), jet contre la mort au début du tour |
| `zone-cadres-visee` |  |  | while an area is aimed, the creatures it would take are framed (#380, plan 1) |
| `zone-duree-volume` |  |  | a lasting area tests the true ball and the floors each time it acts (#380 step 2) |
| `zone-duree` |  |  | Rayon de lune, fin de tour du Zombi dedans |
| `zone-etiquette-visee` |  |  | a label under the mouse says what an area aims at (#380 step 7) |
| `zone-hauteur-etiquettes` |  |  | while a key is held, each area shows how high and how low it reaches (#416) |
| `zone-hauteur-marques` |  |  | while a key is held, each token in an area is marked with why it is reached or not (#416 step H2) |
| `zone-hauteurs-visee` |  |  | H held while aiming shows the aimed area's heights by square (#380) |
| `zone-lanceur-non-lie` |  |  | an unlinked caster changes scene: its areas and its spells' traces end with its concentration |
| `zone-multi-niveaux` | keep |  | an instant area crosses into another level only where it reaches it, cut by walls (#380 step 9a amended) |
| `zone-murs-accord` |  |  | the engine's wall cut takes the same creatures as the core's, wall by wall (#380 step 9a) |
| `zone-niveau-visee` | keep |  | a Fireball from a balcony at the courtyard below lands on the lower level (#380 step 4) |
| `zone-soeur` |  | §16 §16.8 | Nuage nauséabond, début de tour du Guerrier dedans |
| `zone-sur-soi` |  | §47 §531 §438 | émanation posée sur le lanceur sans clic (Esprits gardiens) |
| `zone-un-lancement` |  |  | a lasting area's later damage belongs to its cast: no once-per-cast bonus again on a tick (Core#358) |
| `zone-visee-verticale` |  |  | a Fireball thrown 30 ft down is centred on the token aimed at (#380 step 4) |
| `zone-visee-volant` |  |  | an area cast at a point takes its height from the token or ground aimed at (#380 step 4) |
| `zones-spec-deplacement` |  |  | moving Moonbeam: same turn, cost, too far, who may move it |
| `zones-spec-pose` |  |  | grid circle, who is inside, targets shown, instant area hidden at resolution |
| `zones-spec-visee` |  |  | Escape gives up an aimed area; using Moonbeam again moves its area |
| `zones-visibilite` |  | §530 | spell areas visible to everyone / GM / Region layer: the setting applies to activity areas only, never shows more (§530) |

## `ravenloft/`

| Scénario | Scène | § | Ce qu'il vérifie |
|---|---|---|---|
| `benediction` |  | §16.25 | Bénédiction du Ténébreux |
| `brume-vampirique` |  | §105 | Forme brumeuse, Drain de vie, Caresse dévitalisante |
| `drain` |  | §18.16 §105 | Absorption de vie, Morsure du Vampire, Drain d'énergie |
| `fiches-2014` |  |  | Attaques multiples sans identifiant ou traduites, sauvegarde au toucher |
| `pj-quatre` |  | §65 | Échappée agile au choix, Eau bénite, Suggestion, Anneau de chaleur maudit |

## `to-fix/`

| Scénario | Scène | § | Ce qu'il vérifie |
|---|---|---|---|
| `arcana-illusory-dragon-breath-first` |  |  | Illusory Dragon: the breath first, on the turn it is cast, takes the Bonus Action |
| `arcana-panacea-both-conditions` | Arène des refus |  | Master Transmuter's Panacea ends Poisoned and Petrified together |
| `audit-taille-g` |  |  | melee reach and cover around Large creatures (swarm, Ogre, controls), square and gridless scenes |
| `phb-second-lot-limits` |  |  | Player's Handbook, second lot: what three entries do not carry |
| `ravenloft-features-open` |  |  | Ravenloft creature features: Trapped Ground's end, Transfer Harm's podling |
