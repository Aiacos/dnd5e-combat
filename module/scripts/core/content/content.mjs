/**
 * Le schéma du contenu (SPEC §13, S4) : ce qu'un item peut déclarer au moteur, d'où que cela
 * vienne — contenu livré avec le module, surcouche du monde, flag de l'item — et comment ces
 * couches se combinent. Validation ici, pas dans Foundry : une entrée fausse est refusée à
 * l'écriture (runtime/content/content.mjs) et ignorée à la lecture, jamais appliquée à moitié.
 *
 * Une ENTRÉE, indexée par identifiant dnd5e :
 *   {
 *     triggers?: [{ on, if?, do, via? }]        déclarations du registre (core/engine/triggers.mjs) ; `via: "effect"` :
 *                                               portée par les effets que l'item pose (sauvegarde répétée) ; #291 (§569):
 *                                               `oncePerCast: true` on a `preDamageRoll` bonus — one damage roll per cast ;
 *                                               Core#358 (DAM-11): `oneTarget: true` on a `preDamageRoll` bonus (with `ask`) — the part
 *                                               goes to one target only, picked in the window, else the first that justifies it ;
 *                                               Arcana lot 9 (6b, core/summons/summon-source.mjs): `reactor: "familiar" | "summon"`
 *                                               (+ `summonedBy?: <item identifier(s)>`) — a creature the item's actor summoned
 *                                               reacts with the item's "use" activity (its Reaction spent, the item's actor
 *                                               pays; Warlike Familiar); moment `takesDamage` + `damageTypes?: [types]` — the
 *                                               creature itself before damage it takes, `reduce` by a "use" or a `formula`
 *                                               rolled from its own data (Heat Tolerant) ; Heroes of Faerun F5: `passive: true`
 *                                               (+ `oncePerTurn: true`) on takesDamage — the `reduce` formula is taken off with
 *                                               no window and no Reaction, before the window (Spellfire Spark, runtime/damage/passive-reductions.mjs)
 *     aura?: { radius?, units?, affects?, includeSelf?, effect?, radiusFormula?, changes?, types?, whileActive?, pair? }   (`pair: true`, Faerun F8: only a non-Incapacitated ally gets it; the bearer's copy holds only while one does)
 *                                               `includeSelf`: does the bearer get a copy too? Written, it decides (#352,
 *                                               §659: `false` = allies only, never the bearer); left out, no — except for an
 *                                               `ally` aura whose effect an activity of the item names (an activity effect,
 *                                               never transferred to the bearer by dnd5e): then yes (core/areas/aura.mjs) ;
 *                                               `changes` : les changements de la copie, à la place de l'effet de l'item
 *                                               (effet absent, vide ou faux dans le Monster Manual, §18.12) — la copie ne
 *                                               porte alors aucun état ; `types` : seulement ces types de créature ;
 *                                               Arcana lot 9 (6b): `carrier: "familiar" | "summon"` (+ `summonedBy?`) — centred
 *                                               on that summon of the item's actor, `affects: "summoner"` then the actor,
 *                                               `ally` / `enemy` judged from the actor's side, not the summon's token (#359);
 *                                               `within?: { distance, units }` — off while the summon is farther from its
 *                                               summoner; `copiesResistances: true` — the copy carries the summon's damage Resistances
 *                                               (Vestige Power); `healingDiceMin: n` — "heal" dice rolled under n count n (Soothing Familiar)
 *     onHit?: { save: <id d'activité> | "sole" } attaque qui impose une sauvegarde (adapter/engine/usage.mjs) ; `"sole"` : la seule
 *                                               sauvegarde de l'item, quand son id n'est pas fixe (activité ajoutée par un
 *                                               enchantement : Épée de blessure)
 *     choice?: { effects: "one", prompt?, pool? }  effets EXCLUSIFS : l'auteur en choisit un (Maléfice) ; `pool` :
 *                                               { <id d'activité> : [ids d'effets de l'item] } — des effets de l'item
 *                                               qu'une activité propose sans les relier (§37, Malédiction : « Curse
 *                                               Ability » et ses six caractéristiques) ; K3 (§324) : `roll: true` — tiré au dé,
 *                                               une face par effet, dans l'ordre de `order` (Lame du chaos : 1d4) ;
 *                                               §504 (B24) : `{ outcome: ["damage", "grapple"], grapple?: { escapeDc } }` — sur une
 *                                               attaque qui touche, l'auteur choisit les dégâts, ou une empoignade à leur place (aucun
 *                                               dégât, Agrippé au DD d'évasion dit) ; `choice` d'avance à l'utilisation : pas de question
 *     teleport?: { distance, units, activity? } l'utilisation téléporte l'utilisateur (§16.10, B11) : la destination se
 *                                               choisit aussitôt, à `distance` au plus — pour un item sans activité
 *                                               « teleport » de dnd5e (tout le PHB : Foulée brumeuse y est utilitaire) ;
 *                                               §461 : sans `distance` ni `units`, la portée de `activity` (en longueur)
 *                                               fait la distance (capacités de monstres, lues dans leur texte) ;
 *                                               `then` : id d'une activité de l'item utilisée à l'arrivée (§67 quater) ;
 *                                               `passengers: { count, within?, units? }` (§264) : jusqu'à `count` créatures non
 *                                               hostiles à `within` (5 ft) partent avec lui, posées à son contact (Porte dimensionnelle) ;
 *                                               `maxLight: "dim"|"dark"` (§367) : départ et arrivée pas plus éclairés (Marche dans l'ombre) ;
 *                                               `area: "left"` (§462) : la zone de l'activité se pose d'office autour de l'espace
 *                                               quitté, avant le saut, et ne prend pas son auteur (Téléportation mortelle) ;
 *                                               `"arrival"` (§463) : autour de lui, une fois arrivé (Téléportation radieuse) ;
 *                                               `after: "attack"` (§464) : offerte une fois l'attaque jugée, touchée ou
 *                                               ratée, pas à l'utilisation (Griffes de l'esprit yugoloth) ;
 *                                               `destination: { near, within, units, trigger? }` (§465) : l'arrivée à
 *                                               `within` d'une créature vue (`trigger` : la cible désignée d'abord ;
 *                                               Poursuite, Rêve éveillé) ou d'une plante (`"plant"`, rappel au MJ ;
 *                                               Marche des arbres) ; sans distance ni portée, près d'une créature suffit
 *     lineDash?: { reach, units, activity? }    ruée en ligne droite (§57) : à l'utilisation, la case
 *                                               d'arrivée se choisit (jusqu'à la Vitesse, inoccupée, en vue, en ligne droite à
 *                                               travers les créatures, sans attaque d'opportunité) ; l'activité (défaut : celle
 *                                               utilisée) joue sur chaque créature à `reach` ou moins d'un espace traversé — sans
 *                                               gabarit (core/movement/dash.mjs)
 *     movable?: { distance, units, cost? }      la zone du sort se déplace (§16.14, B18 : Rayon de lune, « une action
 *                                               Magie lors de vos tours suivants, 18 m au plus ») : relancer le sort
 *                                               quand sa zone est déjà là la déplace vers la case cliquée, au prix de
 *                                               l'activation de l'activité, sans emplacement ; `cost: "none"` — sans rien
 *                                               coûter, à son tour, dès le tour de la pose (la zone suit le déplacement du
 *                                               lanceur : Invocation de céleste)
 *     summon?: { initiative: "after"|"own"|"none", pilot?, endsSpell?, untargeted?, chooseCount?, wakes? }
 *                                               §385 : `untargeted` — accepté, sans effet : depuis §394 une invocation ne se vise
 *                                               que sur demande (`targetedSummon`) ; `chooseCount` — « jusqu'à N » créatures :
 *                                               le lanceur choisit combien ; `wakes: true` (Heroes of Faerun F3) — la créature arrive réveillée
 *                                               dans la fenêtre « Choisir la forme » (avec le niveau), N selon le niveau du sort :
 *                                               true = le `count` du profil, ou une formule (§387, Animation des morts).
 *                                               les créatures invoquées entrent au combat (§16.13, B12) : `after` =
 *                                               « partage votre initiative et joue juste après vous » (Summon X) ;
 *                                               `own` = « lance sa propre initiative » (Appel de familier) ; `none` =
 *                                               n'entre pas au combat (Œil magique, Lumières dansantes : ils n'agissent pas).
 *                                               `replaces: true` (§230) : une nouvelle invocation renvoie les précédentes du même
 *                                               item (Appel de destrier : « le destrier est remplacé par le nouveau ») ;
 *                                               `minLevels: { <activité>: n }` (§230) : cette activité ne se lance qu'à partir
 *                                               du niveau de sort n — son incantation gratuite (au niveau de base) n'en est pas une.
 *                                               O8f (§349) `hostile: true` : la créature est hostile à tous (Le Crâne, Parchemin
 *                                               d'invocation de titan) — token Hostile, aucun joueur propriétaire ni pilote.
 *                                               §305 `vanishesWithCaster: true` : elle disparaît à la mort de son lanceur (Appel de
 *                                               destrier, Compagnon primitif) ; `endsOnLongRest: true` : elle part au Repos long de
 *                                               son lanceur (Compagnon sauvage).
 *                                               `familiar: true` (§107) : un familier — actions de base sauf l'attaque, vision
 *                                               activée, son maître peut le congédier dans sa poche dimensionnelle et l'en rappeler.
 *                                               `pilot: { cost, distance, units, onCast? }` (§16.15, B19) : un objet que
 *                                               le lanceur commande à son tour (Arme spirituelle) — une commande coûte `cost`,
 *                                               ouvre un déplacement de `distance` et `uses` utilisations (1) ; F5 : `moveCost` paie le
 *                                               déplacement à part, `moveWith: "caster"` s'il a bougé ; `onCast` : « use » | « command », la
 *                                               commande offerte au tour du lancement ; `occupies: false` : l'objet
 *                                               n'occupe pas son espace (Main de Bigby) ; `shared: true` : une commande
 *                                               vaut pour tous les objets du sort (« déplacer les lumières ») ;
 *                                               `cluster: { distance, units }` : chacun reste à cette distance d'un autre ;
 *                                               `leash: true` : un objet qui sort de la portée du sort disparaît ;
 *                                               `bonusWith: <identifier>`: a command costs a Bonus Action while the
 *                                               caster carries that item and has one left, `cost` otherwise;
 *                                               `tether: { distance, units }` : il ne se déplace qu'à cette distance du
 *                                               lanceur (Duplicité : 36 m).
 *                                               `flies: { speed, altitude, units }`: the creature hovers, placed `altitude`
 *                                               above the ground with that Fly Speed (Mage Hand: a floating hand)
 *                                               `lasts: { value, units }` : la créature disparaît au bout de cette durée
 *                                               d'heure du monde (formule sur les données de l'item ; Compagnon sauvage).
 *                                               Et, pour l'invocation : `mimic: true` (le token prend l'image du lanceur),
 *                                               `endsIfIncapacitated: true` (elle cesse si le lanceur est Neutralisé),
 *                                               `castFrom: true` (le lanceur lance ses sorts depuis sa case : la portée
 *                                               se mesure depuis l'un ou l'autre). `endsSpell: true` : retirer
 *                                               l'objet met fin à la concentration du sort ; `endsAtZero: true` :
 *                                               l'objet à 0 PV aussi ; `vanishesAtZero: true` : la créature
 *                                               disparaît à 0 PV, le sort continue (§259 : sorts d'invocation
 *                                               du PHB 2024) ; `vanishesAfterDamage: n` : elle disparaît quand
 *                                               ses pulsations ont infligé n dégâts au total (Gardien de la foi).
 *                                               `pulse: { item, radius, units }` : une créature
 *                                               qui finit son tour à `radius` de l'objet subit l'activité de son
 *                                               item `item` (identifiant ; Sphère de feu : « flames ») ; `on` : les
 *                                               moments (turnEnd par défaut ; enter : une créature arrive à portée ; turnStart : elle commence son tour à portée ;
 *                                               casterTurnStart : au début du tour du lanceur, contre UN ennemi à portée (§159) ;
 *                                               moves : l'objet arrive à portée d'elle ; `stopsOnContact` (§403) : il s'arrête
 *                                               alors pour le tour, Sphère de feu), une fois par tour et par
 *                                               créature ; `affects: "enemy"` : seulement les ennemis du lanceur ;
 *                                               `seenBy: "caster"` : seulement une créature que le lanceur voit (§368)
 *     burst?: { activity, radius, units, from?, affects?, excludesOrigin?, fallenDisadvantage? }
 *                                               après le jet d'attaque, touché ou raté, le moteur joue l'activité sœur
 *                                               `activity` sur la cible et chaque créature à `radius` d'elle (§16.19 :
 *                                               l'explosion du Couteau de glace) ; `from` : après ces activités-là
 *                                               (ids), et sur une cible qui a subi des dégâts (Métal brûlant, §16.21) — ou qui a été
 *                                               soignée, après un soin (C12-b : Choc de vie) ; `affects: "enemy"` : les ennemis du
 *                                               lanceur seulement, la cible exclue. Arcana lot 9 (Detonate): `excludesOrigin:
 *                                               true` — the creature the burst starts from is not caught; `fallenDisadvantage:
 *                                               true` (with `from`) — the creatures caught save with Disadvantage when the
 *                                               activity dropped that creature to 0 Hit Points
 *     recast?: true                             relancer le sort tant que sa concentration tient le réutilise, sans
 *                                               emplacement ni nouvelle concentration (Appel de la foudre, §16.21)
 *     obscures?: true | { fromPulse }           la zone posée par l'item obscurcit fortement (Nappe de brouillard, §16.24) —
 *                                               `fromPulse` : à partir de ce rejeu de `casterPulse` (Tempête vengeresse) :
 *                                               la vue ne la traverse pas ; vision aveugle et perception des vibrations, si
 *                                               (§14.1, adapter/vision/vision.mjs)
 *     silences?: true                           la zone posée par l'item fait le silence (Silence, issue #42) : aucun son n'y
 *                                               naît ni ne la traverse — on n'entend ni ce qui est dedans, ni à travers
 *                                               (adapter/vision/hearing.mjs)
 *     usageLimits?: { <id d'activité>: { oncePerTurn?, whenEmpty?, lowestSlot?, noDialog?, cost?, unmoved?, whileEffect?, unlessEffect?,
 *                                               automatic?, light?, movement? } }
 *                                               limites d'utilisation que dnd5e ne contrôle pas (§16.40, core/turn/limits.mjs) :
 *                                               une fois à chacun de vos tours ; seulement si l'item `whenEmpty` n'a plus
 *                                               d'utilisation ; `lowestSlot` : l'emplacement le plus bas, sans fenêtre ;
 *                                               `noDialog` : sans la fenêtre de dnd5e ; `cost` : le coût de la règle 2024 (« free » :
 *                                               aucun, §298 : Arme sacrée)
 *                                               quand les données de dnd5e disent autre chose (Flammes : action Bonus)
 *                                               (Regain sauvage) ; `unmoved` : seulement sans s'être déplacé ce tour (Visée
 *                                               stable, §20) ; `whileEffect` (§486) : seulement sous l'effet d'un item de cet
 *                                               identifiant, ou d'un effet de cet id (une liste = l'un d'eux), refus forçable
 *                                               sinon ; `unlessEffect` : seulement hors de ces effets ; `automatic` : le
 *                                               moteur joue déjà cette activité de lui-même, la lancer à la main est refusé
 *                                               (forçable). Une activité ajoutée par un enchantement (id tiré au hasard) se
 *                                               lit sous l'id de l'activité d'origine (adapter/turn/limits.mjs, `riderOriginId`) ;
 *                                               `light` : ["dim", "dark"]… — seulement dans l'une de ces lumières (Ne faire
 *                                               qu'un avec les ombres) ; Arcana lot 7 (F6): `movement: { distance, units }` —
 *                                               in combat, the use costs that much of the turn's movement (Portal Jumper: 15 ft),
 *                                               refused (forceable) when less is left
 *     effectsExpire?: "longRest"|"shortRest"    les effets que l'item pose prennent fin à ce repos du porteur (expiration
 *                                               native de dnd5e, `duration.expiry`) — Prière de guérison, §16.38
 *     revealsInvisible?: true                   le porteur d'un effet de l'item « ne peut pas bénéficier de l'état
 *                                               Invisible » (Poussière d'étoile, Lueurs féeriques, §16.36) : la vision
 *                                               simulée et l'état forfaitaire le jugent comme s'il ne l'était pas
 *     light?: { on, bright?, dim?, units?, darkness?, dispels?, carried?, single?, color?, animation?, activity?, sunlight? }
 *                                               lumière ou ténèbres du sort (§16.31, core/vision/light.mjs). `on` : « area » = une
 *                                               source sur la zone posée, qui la suit et part avec elle (`darkness: true` :
 *                                               ténèbres magiques du rayon de la zone, qui bloquent la vue comme la brume,
 *                                               sauf vision véritable et Vision du diable ; `dispels: n` : dissipe les
 *                                               ténèbres de niveau ≤ n qu'elle recouvre) ; « effect » = les effets de l'item
 *                                               font briller leur porteur ; « summon » = l'objet invoqué porte sa lumière,
 *                                               `carried` : au lancement, le joueur choisit « au sol » ou « sur moi » (le
 *                                               lanceur brille) et la couleur (§16.35) ;
 *                                               « wall » (§170) = une rangée de sources de chaque côté d'un mur posé par
 *                                               points (Mur de feu), qui naissent, suivent et partent avec lui ;
 *                                               « caster » (§287) = à l'activité `activity` (sinon toute), le lanceur
 *                                               brille tant que dure sa concentration (Rayon de soleil) ; `darkness` +
 *                                               `dispels: n` : les ténèbres dissipent les lumières de sort de niveau ≤ n
 *                                               qu'elles recouvrent (Ténèbres) ;
 *                                               `single` : relancer le sort éteint le précédent. Rayons en convention de
 *                                               Foundry (`dim` = rayon extérieur de la lumière faible).
 *                                               Core#289 `sunlight`: the light is sunlight (`self.inSunlight`, Sunlight
 *                                               Sensitivity, Vampire Weakness) — `"bright"`: only its Bright Light (Daylight:
 *                                               "The sunlight's area is Bright Light"), `true`: all of it (Sunbeam)
 *     saveAdvantage?: string[]                  le porteur de l'item a l'avantage aux sauvegardes contre une activité qui
 *                                               pose l'un de ces états (Ascendance féerique : `charmed`, §16.25) ;
 *                                               `"magic"` : contre un sort ou un effet magique (Résistance à la magie, §18.9)
 *     saveIgnoresCover?: true                   la sauvegarde de Dextérité de l'item ne reçoit pas le bonus d'abri de la cible
 *                                               (Flamme sacrée ; core/attack/save-cover.mjs)
 *     attackIgnoresCover?: true | "half"        les attaques de l'item ignorent l'abri partiel et aux trois quarts de leur cible
 *                                               (`"half"` : le partiel seul) ; l'abri total reste. `rangedFeat.cover` vaut pour le
 *                                               porteur et toutes ses attaques d'un genre, cette clé pour l'item seul
 *     saveAutoSuccessAgainst?: ["magic"]        le porteur de l'item réussit d'office ses sauvegardes contre un sort ou un effet
 *                                               magique (Résistance supérieure à la magie)
 *     spellAttacksMiss?: true                   les jets d'attaque des sorts ratent d'office le porteur de l'item : il est hors
 *                                               d'atteinte d'un sort à jet d'attaque (Résistance supérieure à la magie)
 *     saveResist?: { activity, schools?, singleTarget? }
 *                                               le porteur de l'objet peut changer en réussite une sauvegarde ratée contre un
 *                                               sort (de ces écoles ; qui ne cible que lui), sur les utilisations de cette
 *                                               activité de l'objet — demandé, jamais d'office (Bâton d'envoûtement)
 *     lowersSave?: { activity }                 Arcana family 3: when a creature the bearer sees succeeds on the first save of a
 *                                               spell the bearer cast, the bearer may use this activity (paid as its data says)
 *                                               and subtract its roll from that save, once per cast (Tenacious Spell;
 *                                               core/rolls/lowers-save.mjs)
 *     saveReflect?: { activity, schools?, singleTarget? }
 *                                               la même forme, pour une sauvegarde réussie : la Réaction et 1 charge de l'objet
 *                                               retournent le sort contre son lanceur, comme si le porteur l'avait lancé
 *     onFell?: { activity?, radius, units, whileEffect?, nearOnly? }
 *                                               quand un ennemi tombe à 0 PV sous les coups du porteur, ou à `radius` de
 *                                               lui, l'activité (défaut : le premier soin de l'item) joue (Bénédiction du
 *                                               Ténébreux, §16.25). Arcana lot 9 (6c, Spirit Lantern): `whileEffect` — only while
 *                                               the bearer carries that effect of the item; `nearOnly` — only within `radius`.
 *                                               Several items with `onFell` on one creature each play.
 *     bonusAttack?: { after, melee? }          après une attaque d'arme de l'auteur qui `after` ("critical" : un coup
 *                                               critique ; "felled" : une cible tombée à 0 PV) — au corps à corps si
 *                                               `melee` —, la même arme attaque de nouveau pour une action Bonus, à son tour
 *                                               (Maître d'armes lourdes, « Taille », §16.26)
 *     reactiveSpell?: true                      le porteur peut répondre à une attaque d'opportunité par un sort d'une action
 *                                               qui ne vise que la créature qui s'en va (Mage de guerre, §16.26)
 *     freeSomatic?: true                        le porteur fait les composantes somatiques avec armes ou bouclier en main (Mage de
 *                                               guerre, §409 : le contrôle de main libre ne le refuse pas)
 *     weaponMaterial?: "weapon" | "melee" | "proficient"   #320: on a spell — its Material component is a weapon ("melee": a Melee one;
 *                                               §663 "proficient": one the caster is proficient with); the
 *                                               hand that holds such a weapon suffices for the Somatic component (Booming Blade,
 *                                               True Strike)
 *     weaponFocus?: { weapons, proficient?, class?, list? }   #320: on a feature — a held weapon is a Spellcasting Focus for its bearer:
 *                                               `weapons` "any" | "melee" | "standard" (Simple or Martial), `proficient`: only a
 *                                               weapon the bearer is proficient with, `class`: only for the spells of that class
 *                                               (Training in War and Song, Martial Training, Battle Ready); `list`
 *                                               (§665, with `class`): any spell on that class's spell list, whatever
 *                                               class it is cast as (Martial Training)
 *     projectiles?: { count, attack }           plusieurs projectiles par lancement (§16.27) — `count` : formule (données de
 *                                               l'activité mise à l'échelle : `@item.level`, `@details.level`) ; `attack` :
 *                                               false = ils touchent d'office, répartis entre les cibles (Projectile
 *                                               magique) ; true = une attaque par projectile, enchaînées par le moteur ;
 *                                               `onePerTarget` (§403) : jamais deux sur la même créature (Frappe du vent d'acier)
 *                                               (Rayon ardent, Décharge occulte)
 *     chain?: { radius, units }                §286 : les cibles après la première doivent être à `radius` d'elle (Chaîne
 *                                               d'éclairs) — refusées à la visée, signalées au contrôle de légalité
 *     leap?: { radius, units, max }             sur un double aux dés de dégâts d'une attaque qui touche, le sort rebondit
 *                                               vers une autre cible à `radius` de la dernière, jamais visée par ce
 *                                               lancement, `max` fois au plus (formule : `@item.level`) — Orbe chromatique, §16.27
 *     duplicates?: true                         les effets de l'item sur son porteur sont des répliques (Image miroir, §16.25) :
 *                                               un coup qui le touche peut toucher une réplique à sa place
 *     healMax?: true                            une créature qui porte un effet de l'item regagne le maximum d'un soin
 *                                               (Lueur d'espoir, §16.24)
 *     bolt?: { radius, units }                  la zone posée (gabarit de l'item) est ramenée à un cercle de ce rayon autour
 *                                               de son centre, puis retirée après la résolution (Appel de la foudre, §16.21)
 *     casterPulse?: { at, by: [{ from, to?, activity, max?, use?, pay? }], ground?, away?, untilSpent? }
 *                                               §91 : au début (`at: "turnStart"`) ou à la fin (`"turnEnd"`) du tour du lanceur, la
 *                                               zone qui dure rejoue une activité sœur sur ce qui est dedans — celle de l'entrée dont
 *                                               [from, to] contient le numéro du rejeu (1 = le premier tour après la pose : Tempête
 *                                               vengeresse, tours 2, 3, 4, 5–10) ; `max` : au plus tant de cibles (les éclairs : 6,
 *                                               les ennemis du lanceur d'abord) ; `use` : l'activité est UTILISÉE par le lanceur (ses
 *                                               consommations, sans cible ni zone : un compteur) ; `ground` : seulement les créatures
 *                                               au sol (Tremblement de terre) ; `pay` : les consommations de l'activité payées avant le
 *                                               rejeu (un compteur que ses dés lisent) ; `away: { distance, units }` : la zone
 *                                               s'éloigne d'abord du lanceur ; `untilSpent` : le sort prend fin quand l'item n'a plus
 *                                               d'utilisation (Tsunami)
 *     atZero?: { activity, save?: { ability, dc }, whileEffect? }
 *                                               §95 : tombé à 0 PV sans être tué sur le coup, le porteur peut se relever — l'activité
 *                                               UTILISÉE (ses consommations fixent les PV : Cosse nécrotique ; ou son soin, sur lui :
 *                                               Courroux persistant, Force du tombeau), après la sauvegarde `save` réussie (DD :
 *                                               formule, `@damage` = les dégâts subis) ; `whileEffect` : seulement s'il porte un
 *                                               effet de l'item de cet identifiant (transformé par Courroux sauvage)
 *     afterSneak?: { activity, radius, units }  §95 : juste après des dégâts d'Attaque sournoise à son tour, l'activité (dégâts) sur une
 *                                               AUTRE créature à `radius` de la première (Lamentations d'outre-tombe)
 *     afterCast?: rule | rule[]                 Arcana Unleashed (F1): right after the bearer casts one of its own spells, the
 *                                               item's `activity` offered to its owner ("No" first; `ask: false`: played without
 *                                               asking), or one expended use regained (`regain: true`). Rule: `{ activity (or a list,
 *                                               on the caster: one chosen) | regain,
 *                                               ask?, target? (self | spellTarget | creature), creatureTypes?, scaling? ("slot": at
 *                                               the slot's level), healBonus? ("slot": the slot's level added to the activity's
 *                                               healing), school?, slot? (cast with a spell slot), minLevel?, castTime?
 *                                               (action | bonus | reaction), does? (heal | cure | summon: any of them), ownTurn? }`
 *                                               (Abjuration Adept, Undead Vitality, Instinctive Charm's recharge — core/spells/after-cast.mjs)
 *     afterRollBonus?: { item, activity }       Arcana Unleashed (F3): when the `rollBonus` of the bearer's item `item` (identifier)
 *                                               turns a failed roll into a success (DC known), this item's activity is offered
 *                                               (Indomitable Teleport after Indomitable — adapter/characters/inspiration.mjs)
 *     enchantmentSpent?: true                   Arcana (Prismatic Rune): an enchantment this item places on another item is spent by
 *                                               that item's use — removed once the use is settled (runtime/items/spent-enchantments.mjs)
 *     locksExhaustion?: true                    Arcana lot 8 (F8): a creature that carries an effect of this item gains no Exhaustion
 *                                               level (Iron Body); a raise is refused, with a notice
 *     exhaustionOnUse?: { item, by? }           Arcana lot 8 (F8): using an activity of the item `item` (identifier) removes `by` (1)
 *                                               Exhaustion levels if any; the Exhaustion the data makes it consume is not consumed
 *                                               (Grave Power on Arcane Recovery)
 *     temporaryExhaustion?: true | { max? }     Arcana lot 9 (6c): the Exhaustion an effect of this item gives never goes above `max`
 *                                               (1–6; a notice at the cap), and the levels it gave are taken back when the caster's
 *                                               concentration on the item ends (Waves of Exhaustion)
 *     hitDiceDamage?: { school?, max?, oncePerTurn?, damageType? }
 *                                               Arcana lot 9 (6c): before the damage roll of a spell the bearer casts (of `school`),
 *                                               up to `max` (2) unexpended Hit Point Dice of one size are offered, spent and added to
 *                                               the roll; `oncePerTurn` (Evocation Adept, Fueled Evocation — core/damage/hit-dice-damage.mjs)
 *     weaponDamage?: { activity, ammunition? }  Arcana lot 8 (F13): the activity's damage roll adds the damage of an equipped weapon
 *                                               (that fires ammunition, with `ammunition`) — a save replacing the attack roll
 *                                               (Piercing Shot, Seeking Shot)
 *     zoneGroup?: true                          Arcana lot 7 (F11): the areas one cast places (several templates, Grave Ground:
 *                                               four 10-foot squares) are one area — a creature is affected once per turn across them
 *     ammunitionHit?: { activity, wounds? }     Arcana Unleashed (F7): on an ammunition item — when an attack that fired it hits,
 *                                               its activity is played on each creature hit (a save activity: its saving throw;
 *                                               another: used on the creature, so the item's `dispel`, `noReactions`… apply);
 *                                               `wounds: true`: only a hit that dealt damage (runtime/attack/ammunition-hit.mjs)
 *     spellComponents?: rule | rule[]           Arcana Unleashed (F10): spells the bearer casts without some components. Rule:
 *                                               `{ waive: ("vocal"|"somatic"|"material")[], school?, slot?: true (cast with a
 *                                               slot), granted?: <advancement id> (the spell this item granted), atWill?: true
 *                                               (with granted: cast without a slot), costly?: true (a costly or consumed
 *                                               material too) }`. A waived V: no Silence, the caster stays
 *                                               hidden; a waived S: no free hand; nothing left: no Counterspell (as Subtle Spell).
 *                                               An equipment item counts worn (attuned if required) — core/spells/components.mjs
 *     onSummon?: rule | rule[]                  Arcana Unleashed (F2): when a spell of the bearer summons creatures, the item's
 *                                               `activity` is used, without a question, on each creature placed (its healing rolled,
 *                                               its effects applied). Rule: `{ activity, school?, slot?, minLevel? }`, filters read on
 *                                               the summoning spell at the summon level (Durable Summons — core/summons/on-summon.mjs)
 *     searchBonus?: { formula?, advantage? }    §94 : à l'action Chercher (runtime/vision/search.mjs), un dé ajouté au test (`formula` :
 *                                               Guetteurs, 1d4) ou l'Avantage (`advantage` : Œil vif — une utilisation de l'item,
 *                                               dépensée seulement si le test trouve quelqu'un)
 *     lifesteal?: { damageType?, fraction? }    §120 : l'auteur regagne des PV égaux à une part (`fraction`, 1 par défaut ; arrondi
 *                                               inférieur) des dégâts de ce type que l'item inflige (Caresse du vampire : la moitié
 *                                               des dégâts nécrotiques) — runtime/damage/lifesteal.mjs
 *     savageAttacker?: true  (also Faerun F8 B2: headlock, sturdyKnot, exploitOpening, familyFirst = true)  §129 : une fois par tour, au jet de dégâts d'une arme, ses dés lancés deux fois, le
 *                                               meilleur gardé (Sauvagerie martiale) — runtime/characters/feats.mjs
 *     initiativeSwap?: true                     §129 : juste après son jet d'initiative, la créature peut échanger son initiative avec celle
 *                                               d'un allié du combat (Vigilant) — runtime/rolls/roll-bonus.mjs
 *     healingRerolls?: true                     §129 : aux dés de soins d'un sort de la créature, un 1 est relancé une fois (Guérisseur)
 *     effectWhile?: { <id d'effet>: { if: { armor?, notArmor?, oneHanded?, inCombat?, abilityAtLeast?, concentratingOn?, boosted? }, changes? } }
 *                                               Arcana lot 5: `concentratingOn: [schools]` — concentrating on a spell of one of them ;
 *                                               `boosted: ability` — the item's Ability Score Improvement raised it (Conjuration Adept)
 *                                               §130 : l'effet transféré de l'item n'est actif que si la condition tient pour le porteur
 *                                               (Défense, Duel…) ; `changes` réécrit les changements de l'effet (données cassées) ; sans
 *                                               `if` (§295), seuls les changements sont réécrits, l'effet reste actif ou non au choix du joueur —
 *                                               runtime/characters/effect-while.mjs
 *     rangedFeat?: { kind, cover?, closeCombat?, longRange?, offhandModifier?, spellRange? }
 *                                               §131 : dons de tir — pour un genre d'attaque (`kind` : "weapon" = attaque à distance
 *                                               avec une arme, "crossbow" = arbalète, "spell" = jet d'attaque d'un sort) : l'abri partiel
 *                                               et aux trois quarts ignoré, pas de Désavantage au contact d'un ennemi ni à longue portée,
 *                                               le modificateur aux dégâts de l'attaque Légère, la portée du sort allongée (`spellRange`)
 *                                               `cover: "half"` : seul l'abri partiel est ignoré (Baguette du mage de guerre)
 *     peerlessAim?: true                        §135 : une attaque ratée touche à la place, une fois jusqu'au prochain tour (Prouesse martiale)
 *     fortifiedHealing?: true                   §135 : + Con aux PV regagnés, une fois par tour (Faveur de vigueur)
 *     overwhelmingStrike?: true                 §135 : sur un critique, des dégâts égaux à la valeur de la caractéristique augmentée par
 *                                               l'item (Faveur d'attaque irrésistible)
 *     spellRecall?: true                        §135 : 1d4 égal au niveau d'un emplacement 1–4 : il n'est pas dépensé (Rappel des sorts)
 *     lastStandHeal?: { activity }              §135 : à 0 PV, 1 PV + la moitié du maximum, sur les utilisations de l'activité (Dernier carré)
 *     elementalAdept?: true                     §134 : sorts du type choisi (flag de l'item) — résistance ignorée, 1 → 2 aux dés
 *     ignoresResistance?: { types, from?, if? } §134 : les dégâts de ces types que le porteur inflige ignorent la résistance (Empoisonneur) ;
 *                                               §447 `from` : seulement ceux de ces activités de l'item, ou du sort qu'elles font lancer
 *                                               (Toucher de la mort) ; `if` : une condition sur l'auteur (`source`) et l'activité
 *     rollDisadvantage?: { on, if? }            §484 : le porteur fait ces jets (`on` : "check" — tests, compétences et initiative
 *                                               comprises —, "save") avec le Désavantage quand `if` tient sur lui (`self.inSunlight`)
 *     rollAdvantage?: { on, if?, uses?, proficient? }
 *                                               the same, with Advantage (Bloodied Frenzy: "while Bloodied, Advantage on saving
 *                                               throws", `self.hasStatus: "bloodied"`). Arcana lot 9: `uses` (activity id) — paid with
 *                                               one of its uses, offered (the roll's dialog preselects Advantage, the use is spent if the
 *                                               roll is made with it); `proficient: true` — a check with a skill or tool the bearer is
 *                                               proficient in (Helpful Friend, with `self.familiarNear`)
 *     fleeOnFailedSave?: true                   §147 : sauvegarde ratée → la cible fuit le lanceur par sa Réaction (Murmures dissonants)
 *     ritualAdept?: {class: string}           §139 : Savoir rituel — les sorts rituels de ce grimoire, non préparés, en rituel hors combat
 *     slotRecovery?: {class: string, maxLevel?: number, activity?: id}
 *                                               §139 : Restauration magique au Repos court (moitié du niveau de la classe) ;
 *                                               `activity` : l'activité de l'item qui compte l'utilisation, quand
 *                                               l'item n'en a pas lui-même (Ressourcement du Druide)
 *     reactiveStrike?: true                     §136 : Attaque réactive (Maître d'hast) contre qui entre dans l'allonge de l'arme d'hast tenue
 *     onApproach?: { activity, distance, units? }  Arcana family 2: when a hostile creature enters a space within `distance` of the
 *                                               bearer (`units`, feet by default), its move stops there and the bearer is offered
 *                                               `activity` of the item as a Reaction (its area posed on the bearer); worn and attuned
 *                                               items only (Dissuader, Repel)
 *     opportunityDisadvantage?: true | { whileEffect }  §134 : les attaques d'opportunité contre le porteur ont le Désavantage (Rapide) ;
 *                                               O9g (§362) `whileEffect` : tant que cet effet venu de l'item est sur le porteur (Bottes de rapidité)
 *     quickStand?: { value, units }             §134 : se relever coûte ce déplacement (au plus la moitié de la Vitesse ; Athlète)
 *     quickSearch?: true                        §134 : l'action Chercher se prend par une action Bonus quand elle est libre (Observateur)
 *     haltOnReaction?: { effect }               §133 : une attaque en Réaction (attaque d'opportunité) qui touche pose cet effet de
 *                                               l'item sur la cible (Sentinelle, Halte : Vitesse 0)
 *     spellDamageTypes?: { class?, types, from?, cost? }
 *                                               relevé des trous : un sort de cette classe (§447 : sans classe, tout sort) qui
 *                                               inflige des dégâts peut prendre l'un de ces types, proposé avec ses types
 *                                               au choix avant le jet (Sorts psychiques) ; `from` : seulement un sort qui
 *                                               inflige l'un de ces types ; `cost` : l'activité de l'item qui paie le
 *                                               changement, proposé tant qu'il reste de quoi (Sort transmuté)
 *     spellDamageRerolls?: { activity, count }  Sort renforcé : après le jet de dégâts d'un sort du porteur, cette activité (qui
 *                                               paie) relance jusqu'à `count` dés (formule), les plus bas ; les nouveaux comptent
 *     turnStartHeal?: { activity, bloodied? }   Survivant : au début de chacun de ses tours, le porteur qui a au moins 1 PV (et,
 *                                               avec `bloodied`, la moitié de ses PV ou moins) utilise cette activité de soins
 *     deathSaveCritical?: number                Survivant : le d20 à partir duquel une sauvegarde contre la mort vaut un 20 naturel
 *     endsOwnConditions?: string[] | { statuses?, at?, exhaustion?, uses? }
 *                                               §236 : à la fin de chacun de ses tours, le porteur met fin à l'un de ces états
 *                                               (Auto-restauration : Charmé, Effrayé, Empoisonné) ; §278 : `at: "turnStart"` (au début),
 *                                               `exhaustion` (à défaut d'un état, un niveau d'Épuisement), `uses` (une utilisation de
 *                                               l'item chaque fois) — core/effects/self-care.mjs
 *     regainOnInitiative?: { item, upTo } | { items?, exhaustion?, uses? }
 *                                               §236 : au jet d'initiative, les utilisations de l'item remontent à `upTo` au moins
 *                                               (Inspiration supérieure) ; §278 : `items` (identifiants : toutes leurs utilisations
 *                                               reviennent), `exhaustion` (niveaux retirés), `uses` (une utilisation de l'item, seulement
 *                                               s'il y a quelque chose à regagner)
 *     grantsConditionImmunities?: string[]      §295 : immunités d'état que l'item donne sans effet dans ses données (Protégé de dame
 *                                               Nature : Empoisonné) — dans l'effet tenu de `grantsSpeeds` (runtime/movement/speed-grants.mjs)
 *     saveAutoSuccess?: { types?, fighting?, sizeAtLeast? }  §402 : réussite d'office — ces types de créature (Pétrification),
 *                                               une créature que le lanceur combat (`fighting` : Discours captivant, Faux
 *                                               amis), ou une créature au moins de cette taille (`sizeAtLeast` : Filet tombant)
 *     saveAutoFail?: { types }                 échec d'office — ces types de créature (Flétrissement : une Plante), sans jet
 *     fadesOnLongRest?: [ids d'effets]   §402 : un de ces effets tombe à chaque Repos long (Rappel à la vie : −4 qui diminue)
 *     onUsesSpent?: { activity?, effects }   §458 : quand les utilisations de l'item sont épuisées, ces effets de l'item sont posés
 *                                               sur son porteur, une fois (les livres à 48 heures de lecture : +2 à une caractéristique)
 *     leavesEffects?: [ids d'effets]     §456 : quand l'item quitte la fiche, ces effets de l'item sont posés sur l'ancien porteur (Marque
 *                                               du sacrifice retirée : Désavantage aux sauvegardes de Sagesse 24 h) ; pas lors d'un
 *                                               remplacement par le diagnostic (option `replacing`)
 *     magicEvasion?: true                  §402 : l'effet porté du sort annule les dégâts d'une sauvegarde réussie contre la magie, qui en donnerait la moitié (Cercle de pouvoir, Dérobade d'Elminster) ; un échec reste entier (F2)
 *     saveAdvantageFrom?: { types, statuses }  §402 : Avantage aux sauvegardes contre ces états posés par ces types (Protection contre le mal et le bien)
 *     breathAdvantage?: { types }               Avantage aux sauvegardes contre le souffle (capacité « …-breath ») d'une créature
 *                                               de ces types, pour qui porte l'objet (Armure d'écailles de dragon)
 *     leash?: { distance, units }        §402 : la créature qui porte un effet de l'item ne s'éloigne pas volontairement du lanceur au-delà (Duel forcé)
 *     mount?: { rider?, controlled? }    §490 (B08) : la créature qui porte l'item peut être montée — par l'acteur `rider` seul (id), sinon
 *                                               par une créature alliée plus petite ; contrôlée (défaut) : elle agit juste après son
 *                                               cavalier et ne prend que Foncer / Se désengager / Esquiver sans ordre ; `controlled: false` :
 *                                               monture indépendante. Déplacement commun, chute du cavalier (runtime/summons/mount.mjs)
 *     commands?: { actor | identifier, distance, units, cost? }  §490 (B08) : l'item ordonne à un compagnon non invoqué (id d'acteur,
 *                                               ou identifiant d'un item qu'il porte) à portée — commandé pour ce round
 *     durationByLevel?: [{ from, seconds?, concentration? }]  §403 : durée des effets et de la concentration selon l'emplacement ;
 *                                               sans `seconds` : jusqu'à dissipation ; `concentration: false` : dnd5e ne la commence pas
 *                                               (Malédiction : 10 min au niveau 4, 8 h sans Concentration au niveau 5…) — runtime/spells/cantrips.mjs
 *     zoneLasts?: { seconds }              §403 : la zone d'une activité de l'item dure ce temps (heure du monde), même instantanée, et
 *                                               rejoue ce que ses déclencheurs disent (Symbole : la sphère de 18 m, 10 minutes)
 *     formLock?: true                      §403 : dans la zone qui dure, pas d'activité « transform » (Rayon de lune : « ne peut pas
 *                                               prendre une autre forme » — souci de légalité, runtime/turn/turn.mjs)
 *     formLock?: { worn: true, onAttempt?, forms? }  B09 (§488) : tant que l'objet est porté (équipé, ou sur la fiche s'il ne s'équipe
 *                                               pas), son porteur ne change pas de forme : chaque tentative (activité « transform »,
 *                                               `changesForm`, activité d'un item nommé dans `forms`, effet d'un tel item allumé à la
 *                                               main) est refusée, forçable, et lui inflige `onAttempt` (étapes `damage`, `to: "bearer"`,
 *                                               formule ou activité de l'objet) — core/items/form-lock.mjs, runtime/items/form-lock.mjs
 *     suspends?: ["regeneration"]          B09 (§488) : tant que l'objet est porté, ces traits de son porteur ne fonctionnent pas
 *                                               (collier qui empêche de se régénérer) — adapter/items/form-lock.mjs `suspendedBy`
 *     windward?: true                      §403 : dans la zone qui dure, chaque mètre vers le lanceur en coûte deux (Bourrasque ;
 *                                               core/movement/windward.mjs, refus avant le pas, surcoût noté au budget : `windward`)
 *     keepsSpeed?: true                    §403 : le porteur d'un effet de l'item ne voit pas sa Vitesse réduite par un effet magique posé
 *                                               ensuite (Liberté de mouvement ; core/movement/speed-floor.mjs, à la pose dans runtime/spells/cantrips.mjs)
 *     compels?: true                       §403 : Compulsion — au tour du lanceur, une direction (action Bonus) ; la cible y marche à son
 *                                               tour, puis rejoue sa sauvegarde (`resave` avec `ifCompelled`, runtime/spells/compulsion.mjs)
 *     checkPoses?: true                    §402 : une activité de test (check) pose ses effets sur la cible, sans test (Dédale : « Banished »)
 *     quietPose?: true                          §300 : la zone qui dure n'agit pas à sa pose — seulement aux moments déclarés
 *                                               (Tempête de neige, Nuage nauséabond : ceux qui sont déjà dedans sauvegardent au début de leur tour)
 *     brutalStrike?: { options?, count? }       C12-e : Coup brutal — options offertes avec Témérité (`push` : poussée ; `effect` :
 *                                               effet de l'item posé sur la cible touchée, ou liste d'identifiants — §433 : le premier qu'un
 *                                               item de Coup brutal de l'acteur porte), nombre d'options par coup (runtime/characters/barbarian.mjs)
 *     dataFixes?: [{ path, value, from? } | { effect, path, value, from? } | { effect, create, unless? }]
 *                                               O1 (§335) : corrections de la donnée premium de l'objet (coût, charges, DD, dégâts, effets
 *                                               portés, effet manquant), écrites par le MJ actif à la création et par le diagnostic — core/content/data-fixes.mjs
 *                                               `unless` : l'effet n'est pas créé si la donnée porte déjà cet autre effet (une
 *                                               version du module qui l'a ajouté depuis : Guide 3.0.0)
 *     spellFixes?: { <id d'activité « cast »>: [corrections] }
 *                                               les mêmes corrections, pour la copie du sort que cette activité de l'item lance
 *                                               (Baguette de terreur : « Terreur (cône de 18 m) »)
 *     includesOrigin?: true                     O4 (§338) : la zone « personnelle » de l'item prend aussi son origine (Poudre à éternuer)
 *     absorbsDamage?: string[]                  K7 (§328) : le porteur de l'item change ces types de dégâts en soin, avant résistances et
 *                                               immunités (Absorption de l'acide, du feu, de la foudre des golems)
 *     regainOnShortRest?: Array<string | { item, uses }>   C12-j : au Repos court, les utilisations de ces items (identifiants) reviennent
 *                                               (Source d'inspiration, Éclat protecteur amélioré ; runtime/characters/grimoire.mjs) ;
 *                                               `{ item, uses }` : seulement ce nombre d'utilisations (core/characters/rest-regain.mjs)
 *     sniper?: true                             C12-i : caché, un jet d'attaque raté ne révèle pas le porteur (Discret, runtime/vision/hide.mjs)
 *     hiddenCasting?: true                      Arcana family 4: hidden, casting a spell with a Verbal component or making a spell
 *                                               attack does not end the Hide condition if the bearer ends its turn behind
 *                                               Three-Quarters or Total Cover from every enemy (Spell Subterfuge, runtime/vision/hide.mjs)
 *     hidesBehindLarger?: true                  Discrétion naturelle (Halfelin) : un ennemi dont la vue passe par une créature
 *                                               d'au moins une taille de plus que le porteur ne l'empêche pas de se cacher
 *     summonEffectsOnCaster?: true              C12-g : les effets de l'activité d'invocation vont au lanceur, liés à sa concentration,
 *                                               pas à la créature invoquée (Double illusoire : le lanceur devient Invisible)
 *     grants?: { from, activity }               C12-d : les cibles de l'activité `from` reçoivent une copie de l'item réduite à
 *                                               `activity`, au DD et au niveau du lanceur, jusqu'à la fin de sa concentration
 *                                               (Souffle du dragon, runtime/spells/grants.mjs)
 *     killsAtZero?: true | { types?, sizeAtMost?, activities? }
 *                                               C12-f : une créature que les dégâts de l'item réduisent à 0 PV meurt (Désintégration) ;
 *                                               K2 (§323) : seulement de ces types (« un Humanoïde »), de cette taille au plus, par ces
 *                                               activités (le rayon désintégrant parmi les Rayons oculaires)
 *     retort?: { damageType }                   C12-f : la réaction de l'item ratée par l'attaquant lui renvoie les dégâts que le
 *                                               porteur subit (Défenses envoûtantes, runtime/engine/reactions.mjs)
 *     enterOnPose?: true                        C12-b : une zone qui dure, posée par une activité qui ne résout rien elle-même : les
 *                                               créatures qu'elle recouvre en apparaissant y entrent (Invocation de céleste ; §438 :
 *                                               Esprits gardiens 3.0.0). Rien quand l'activité qui pose est celle qui rejoue
 *     hitDefense?: true                         C12-e : qui touche le porteur d'un jet d'attaque a le Désavantage à ses autres jets
 *                                               contre lui pendant ce tour (Tactiques défensives : Défense multiattaque)
 *     effectsFirst?: true                       §303 : les effets de l'activité posés avant ses dégâts ou son soin (Aide : PV max relevés
 *                                               d'abord, sinon le soin est plafonné aux PV max d'avant)
 *     healRaisesMax?: true                      avec `effectsFirst` : le soin tiré relève aussi les PV maximum d'autant, dans
 *                                               l'effet posé avant lui (Festin des héros)
 *     zoneBound?: true                          §300 : les effets de l'item ne tiennent que dans une de ses zones (Esprits gardiens : la
 *                                               Vitesse divisée par deux tombe à la sortie de l'émanation ; runtime/areas/areas.mjs)
 *     duringRage?: { enable?, post?, disable?, copiesEnd?, oneOption?, cures?, onStart? }  §299 : effets de l'item tenus par la Rage du porteur —
 *                                               activés / posés à l'entrée, retirés à la fin, états guéris, activité jouée à l'entrée
 *                                               (Rage aveugle, Rage du prédateur, Savoir primal, Vitalité de l'Arbre) — runtime/characters/barbarian.mjs ;
 *                                               `oneOption` (Core#98) : une seule option de l'item par Rage, une seconde est un souci
 *                                               forçable (runtime/turn/turn.mjs `useIssues`, core/turn/limits.mjs `secondRageOption`)
 *     spellsInAttack?: { minLevel?, maxLevel, class?, attacks? }  §298 : un sort d'une action, de niveau `maxLevel` au plus (et de cette classe),
 *                                               se lance à la place de `attacks` attaques (1 par défaut) de l'action Attaquer (Magie
 *                                               de guerre, Attaque supplémentaire de la Vaillance, Magie de guerre améliorée : 2).
 *                                               §652: one casting per Attack action; `minLevel` (default 0): below it, a forceable refusal
 *     zoneMax?: number                          §296 : au plus ce nombre de créatures dans la zone de l'item, les plus proches de son
 *                                               centre (Lenteur, Soins de groupe : « jusqu'à six ») — core/areas/area.mjs
 *     healPool?: { activities, cap?: "halfMax", temp?: true, formula? }
 *                                               §296 : le jet de soin de ces activités est une réserve répartie à parts égales entre les
 *                                               cibles choisies (Survivance : plafond à la moitié des PV max ; `temp` : en PV temporaires,
 *                                               Châtiment exaltant) — runtime/effects/cure.mjs, core/health/pools.mjs
 *     multiattackPlan?: { options: [[{ n, refs, except? }]], replace?: [{ n, refs, of? }], extra?: [{ refs }] }
 *                                               B01 : sur l'item Attaques multiples, le plan déclaré remplace la lecture du texte —
 *                                               options exclusives, groupes de `n` attaques au plus citant une clé de `refs` et aucune
 *                                               d'`except` (`identifier:<id>`, `id:`, `name:`, `kind:attack|melee|ranged`…) — core/monsters/multiattack.mjs
 *     flurryStrikes?: number                    §295 : le porteur de l'item frappe ce nombre de fois au Déluge de coups (Credo accru : 3)
 *     effectDurations?: { <id d'effet>: { seconds } | { formula, units } }  §295 : la durée d'un effet de l'item à sa pose, quand la donnée se trompe
 *                                               (Présence intimidante : une minute, pas un round) ; O9h : `{ formula, units }` — tirée une fois par
 *                                               utilisation, la même pour toutes les cibles (Poussière de disparition : 2d4 minutes)
 *     grantsResistances?: string[]              §236 : les Résistances que l'item donne sans effet dans ses données (Avatar de la
 *                                               bataille) — un effet tenu sur l'acteur, comme `grantsSpeeds`
 *     scoreFloor?: string[]                     §236 : un test ou une sauvegarde de ces caractéristiques vaut au moins leur valeur
 *                                               (Puissance indomptable : Force)
 *     cantripRange?: { class, add, requires? }  §236 : un tour de magie de la classe, d'une portée d'au moins 3 m, porte plus loin
 *                                               de `add` — si l'acteur a l'item `requires` (Fureur élémentaire améliorée)
 *     fleetStep?: { item, activity }            §236 : après une action Bonus autre que celle-ci, l'activité de l'item est gratuite
 *                                               une fois ce tour-là (Pas véloce : Pas du vent)
 *     extraFirstTurn?: { minus }                §236 : un second tour au premier round, à l'initiative moins `minus`, sauf Surpris
 *                                               (Réflexes du voleur)
 *     combatInspiration?: true                  relevé des trous : la créature qui porte l'Inspiration bardique de ce barde peut en
 *                                               ajouter le dé aux dégâts de son coup, ou à sa CA par sa Réaction quand elle est
 *                                               touchée (Inspiration de combat, Collège de la vaillance ; adapter/characters/inspiration.mjs)
 *     critMove?: true                           relevé des trous : sitôt un coup critique porté, à son tour, la moitié de sa Vitesse
 *                                               en plus sans attaque d'opportunité (Athlète remarquable)
 *     keepsConcentration?: string[] | true | { school }  relevé des trous : subir des dégâts ne rompt pas la concentration sur ces items
 *                                               (identifiants) — pas de jet de concentration quand toute la concentration du porteur
 *                                               vient d'eux (Chasseur implacable : Marque du chasseur) ; Arcana lot 5: `true` — any
 *                                               concentration (Boon of the Iron Mind) ; `{ school }` — on spells of that school (or a
 *                                               list), Focused Conjuration
 *     concentration?: { limit, loseAll?: true } §494 (B14) : la créature tient jusqu'à `limit` concentrations à la fois (effet tenu sur
 *                                               l'acteur, runtime/movement/speed-grants.mjs) ; `loseAll` : un jet raté, Neutralisé, 0 PV les font
 *                                               toutes tomber (déjà la règle de dnd5e et du moteur : la clé le déclare, la perte est annoncée)
 *     concentrationBreaker?: true | "item"      §133 : la créature concentrée que le porteur blesse a le Désavantage à son prochain
 *                                               jet de concentration (Tueur de mages) ; `"item"` : seulement quand le dégât vient
 *                                               d'une activité de cet objet, équipé et harmonisé s'il le demande (une arme magique)
 *     interposeShield?: true                    §133 : sauvegarde de Dextérité réussie contre des dégâts réduits de moitié, bouclier
 *                                               tenu : la Réaction pour n'en subir aucun (Maître des boucliers)
 *     piercer?: true                            §132 : Perforeur — une fois par tour, un dé d'une attaque perforante relancé (le plus
 *                                               bas) ; un dé de plus au critique perforant — runtime/characters/feats.mjs
 *     critMark?: { damageType, side }           §132 : un coup critique de ce type pose une marque sur la cible jusqu'au début du
 *                                               prochain tour de l'auteur : "against" = Avantage contre elle (Cogneur), "by" =
 *                                               Désavantage à ses attaques (Trancheur)
 *     grappleDamage?: { formula, damageType, grapplers? }
 *                                               §132 : au début de chaque tour de l'auteur, ces dégâts à chaque créature qu'il agrippe
 *                                               (Combat à mains nues) ; `grapplers: true` : à celles qui l'agrippent aussi (Peau
 *                                               barbelée du Diable barbelé)
 *     rerollInitiative?: { atMost }             §120 : à chaque jet d'initiative, un d20 de `atMost` ou moins peut être relancé (question), le nouveau
 *                                               gardé (Survivant, Hypervigilance : 9) — runtime/rolls/roll-bonus.mjs
 *     onNatural1?: { activity }                 §93 : juste après un Test d20 de la créature dont le d20 fait 1, elle utilise
 *                                               l'activité (Dons sombres de Ravenloft : sa sauvegarde, sur elle-même)
 *     zoneEnd?: { activity }                    §91 : quand la zone qui dure de l'item prend fin (concentration, durée, retirée), le
 *                                               lanceur utilise l'activité, sa zone centrée sur celle qui tombe (Boule de feu à
 *                                               retardement : la bille explose)
 *     atTurnStart?: { activity }                au début du tour du lanceur, tant que la concentration du sort tient,
 *                                               l'activité est proposée (visée ouverte) : Aura de vitalité (§16.21)
 *     absorb?: { activeAfter?, recharge? }      réserve qui absorbe les dégâts avant les PV (§16.11, B14 : Égide
 *                                               arcanique) : ses PV sont les utilisations de l'item ; `activeAfter` = id
 *                                               de l'activité qui la crée (sans utilisation dépensée, pas de réserve) ;
 *                                               `recharge: { school, perLevel }` = un sort de cette école lancé avec un
 *                                               emplacement lui rend `perLevel` × le niveau de l'emplacement
 *     ranges?: { <id d'activité>: { value, units, touch? } | { units: "self" } }
 *                                               la portée de la règle quand les données de dnd5e disent autre chose (Trait
 *                                               ensorcelé : « personnelle » dans les données, 18 m au PHB 2024)
 *     tether?: { attack, activity, range }      lien avec la créature visée par l'activité `attack`, touchée ou ratée (§16.43,
 *                                               Trait ensorcelé) : l'activité `activity` ne vise qu'elle (début de tour,
 *                                               menu du clic droit) ; au-delà de `range` ou derrière un abri total, la
 *                                               concentration tombe
 *     damageShield?: { effects | worn, formula, oncePerTurn? }
 *                                               le porteur d'un effet de l'item (`effects` : id du profil → type de dégâts)
 *                                               réduit les dégâts de ce type de `formula` (Résistance, §16.46) ; `worn` (un type de
 *                                               dégâts) : le porteur de l'item lui-même, équipé (et harmonisé s'il le faut) — un
 *                                               anneau qui « réduit les dégâts de froid subis de 2d8 » (§65)
 *     rangedDefense?: { ac?, resistance?, attract? }   O8d (§347) : porté (et harmonisé) — `ac` : bonus de CA contre les jets
 *                                               d'attaque à distance ; `resistance` : Résistance aux dégâts des attaques avec une arme à
 *                                               distance ; `attract` (ft) : une attaque avec une arme à distance contre une créature à cette
 *                                               distance du porteur le vise à sa place (malédiction).
 *     exclusiveWeapon?: true | { whileEffect } O8e (§348) : l'item harmonisé, son porteur a le Désavantage aux attaques avec ses autres
 *                                               armes — toujours, ou tant qu'une créature vivante de la scène porte l'effet `whileEffect`
 *                                               de l'item (Arc du serment : l'ennemi juré)
 *     minRange?: { value, units }               O8h (§351) : portée minimale — une cible à cette distance ou moins est un souci de
 *                                               légalité bloquant, comme hors de portée (Mangonneau, Trébuchet : 18 m)
 *     swornEnemy?: { effect }                   §353 : une attaque à distance avec l'arme contre la cible qui porte cet effet venu
 *                                               d'elle (Arc du serment) — Avantage, abri partiel ou aux trois quarts ignoré, pas de
 *                                               Désavantage à longue portée
 *     devours?: true                            §355 : une créature (ni Créature artificielle ni Mort-vivant) que l'arme fait tomber à 0 PV est tuée
 *                                               et son porteur gagne des PV temporaires égaux à son maximum de PV (Noirtranchant)
 *     critFeeds?: { amount }                    §355 : un coup critique de l'arme sur une créature (ni Créature artificielle ni Mort-vivant)
 *                                               donne à son porteur ces PV temporaires (Épée voleuse de vie : 15)
 *     maxSpellDamageVs?: string[]               §355 : l'objet dans l'inventaire, les dégâts des sorts de son porteur contre ces types de
 *                                               créature sont maximisés (Demonomicon d'Iggwilv : Fiélon)
 *     wrath?: { kind, save: { ability, dc } }   §356 : arme maudite harmonisée — blessé par une autre créature (en combat pour
 *                                               `vengeance`), le porteur fait la sauvegarde ; ratée, une marque « Folie furieuse » /
 *                                               « Vengeance » contre l'auteur des dégâts, levée au début de son tour quand la colère
 *                                               prend fin (runtime/items/wrath.mjs)
 *     hardToPerceive?: true                     O9g (§361) : porté et harmonisé, la Perception pour repérer le porteur a le Désavantage
 *                                               (passive −5 ; Cape elfique)
 *     gmAlert?: { key | text, activities? } | [...]  §364 : à l'utilisation de l'item (ou de ces activités), le MJ est alerté de ce qui lui
 *                                               revient (bandeau en haut de son écran, carte chuchotée aux couleurs de DAS) — `key` : le texte
 *                                               `DND5ECOMBAT.AlerteMJ.<key>`, `{actor}` et `{item}` remplis ; `text` : un texte tel quel
 *                                               (surcouche du monde, module voisin). runtime/table/gm-alert.mjs
 *     coats?: { activity, damage, damageTypes, seconds, ammunition? }  O9h (§363) : l'activité `activity` enduit une arme (ou `ammunition`
 *                                               munitions) du porteur, au choix ; pendant `seconds`, le premier jet de dégâts de cette arme qui
 *                                               porte l'un des `damageTypes` reçoit les dés de l'activité `damage`, puis l'enduit tombe
 *                                               (Poison standard ; runtime/items/coatings.mjs)
 *     castDuration?: { seconds }                O9h (§363) : les sorts que l'objet fait lancer durent ce temps (effets et zones ; Huile
 *                                               d'insaisissabilité : 8 heures)
 *     backfire?: { after, chance, activity, destroys? }  O9h (§363) : après l'une des activités `after`, un d100 ; `chance` % ou moins,
 *                                               l'activité de dégâts `activity` frappe le porteur, et l'objet est détruit (`destroys` ; Cor de
 *                                               dévastation)
 *     breaksOn?: ("attack"|"damage"|"spell")[] les effets de l'item cessent quand leur porteur fait un jet d'attaque, inflige des
 *                                               dégâts ou lance un sort (Invisibilité, §16.47)
 *                                               #487: also "dealsDamage" — once the engine has applied damage from the bearer to
 *                                               another creature, a weapon hit or Graze included; a miss, or a hit that deals
 *                                               nothing, does not end it (Psychic Veil) — and "save", "forcesSave"
 *     breaksOnActivity?: { [activityId]: ("attack"|"damage"|"dealsDamage"|"spell"|"save"|"forcesSave")[] }
 *                                               §438 : comme `breaksOn`, mais seulement pour les effets posés par cette activité
 *                                               (Foulée évanescente : l'Invisible tombe, Nargué — posé par le même item — reste)
 *     breaksOnOrigin?: ("attack"|"damage"|"forcesSave")[]
 *                                               §366 : les effets de l'item cessent sur toute créature quand celui qui les a
 *                                               posés fait un jet d'attaque, un jet de dégâts ou impose une sauvegarde par un AUTRE
 *                                               item (Amitié) — runtime/effects/breaks.mjs, MJ actif
 *     breaksOnOrigin?: { on: ("attack"|"damage"|"forcesSave")[], against?: "any"|"bearer" }
 *                                               the same, written as an object: `against: "bearer"` — only a gesture whose targets
 *                                               include the bearer ends its effect (Beguiling Shot, Arcana Unleashed). The origin is
 *                                               the creature `chosenOrigin` named, when it did
 *     chosenOrigin?: { distance, units }        Arcana Unleashed (Beguiling Shot): when an effect of the item is placed on another
 *                                               creature, the item's owner chooses the creature it comes from — itself, or an ally
 *                                               within `distance` of the bearer (flag `originActor` on the effect). Read as the charmer
 *                                               of a Charmed effect and as the origin of `breaksOnOrigin` (runtime/effects/chosen-origin.mjs)
 *     noReactions?: true                        le porteur d'un effet de l'item ne peut pas prendre de Réaction (Tentacules de
 *                                               Hadar, §16.47)
 *     actionOrBonus?: true                      le porteur d'un effet de l'item ne prend qu'une action OU une action Bonus à son
 *                                               tour, pas les deux (§77 : Nuage fétide du Dretch, Lenteur)
 *     potionEffect?: <id d'effet>                le sort que la potion fait lancer ne pose que cet effet (§53 : Croissance →
 *                                               « agrandir » d'Agrandissement/rapetissement, Rapetissement → « rapetisser »)
 *     effectStatuses?: { <id d'effet>: string[] | { set: string[] } }  §96 : états ajoutés à cet effet de l'item quand il est posé
 *                                               (Esprit couard : l'effet « Frightened » de la donnée n'a pas l'état) ; §334 : `set`
 *                                               les remplace (Rayon pétrifiant : l'effet « Restrained » porte Pétrifié)
 *     effectChanges?: { <id d'effet>: [{ key, type, value, replace?, unlessKey? }] }
 *                                               changements ajoutés à cet effet de l'item quand il est posé (§53 : Vol, Escalade —
 *                                               les données ne donnent pas la vitesse) ; `value: "@walk"` = la vitesse au sol du porteur ;
 *                                               `unlessKey` : pas si l'effet porte déjà un changement de cette autre clé (§433) ;
 *                                               `replace` : remplace le changement de même clé que porte déjà l'effet (§195 : Pattes
 *                                               d'araignée, dont la formule ne donne pas la Vitesse) ; `ifCaster` : seulement si le
 *                                               lanceur porte un item de cet identifiant (C12-e : Maléfice occulte)
 *     castTargets?: true                        le sort que la potion fait lancer vise normalement (§53 : Amitié avec les animaux —
 *                                               « vous pouvez lancer le sort » sur une bête), au lieu du buveur
 *     curesAll?: string[]                       l'utilisation fait cesser TOUS ces états sur la cible (§53 : Élixir de santé,
 *                                               Potion de vitalité ; « exhaustion » remet l'Épuisement à zéro)
 *     cures?: string[]                          l'utilisation fait cesser UN de ces états sur la cible, au choix (Restauration
 *                                               partielle, §16.47)
 *     curesOn?: <id d'activité>                 §288 : `cures` seulement pour cette activité (Rupture d'enchantement)
 *     endActivity?: { <id d'effet>: { activity, radius, units } }
 *                                               §367 : quand cet effet de l'item tombe (durée, rupture, retrait), l'activité de
 *                                               l'item est utilisée sur les créatures à `radius` de son porteur, lui exclu, sans
 *                                               rien dépenser (Esprit de l'ombre : « Emanate and End ») — runtime/effects/endings.mjs, MJ actif
 *     noRangedWeapons?: true | { fromPulse }   §367 : dans la zone de l'item, pas d'attaque à distance avec une arme (ni depuis la
 *                                               zone, ni vers elle) ; `fromPulse` : à partir de ce rejeu de `casterPulse` (Tempête de
 *                                               vengeance, tours 5 à 10) — souci de légalité, runtime/turn/turn.mjs
 *     drawsOnEnd?: { <id d'effet>: <uuid de table> }  §289 : quand cet effet de l'item tombe, la table est tirée (Ombre vivante :
 *                                               « Volonté de l'ombre » au début du tour)
 *     catalyst?: { save, cast, effect }         §289 : Seconde peau — le MJ déclare le catalyseur (menu du token) ; au début du tour
 *                                               suivant du porteur, la sauvegarde `save` ; ratée, l'activité `cast` s'il reste une
 *                                               utilisation, sinon l'effet `effect`
 *     endsOnUse?: [ids d'activité]              §288 : utiliser l'une de ces activités met fin au sort — la concentration du
 *                                               lanceur sur l'item tombe (Renvoi, Rupture d'enchantement de Dissipation du mal et du bien)
 *     advantageIfFighting?: true                avantage à la sauvegarde de la cible si elle est en combat contre le lanceur
 *                                               ou ses alliés (Charme-personne, §16.47)
 *     emanation?: { on, affects?, sees?, self?, seen?, radius?, radiusFormula?, units?, activity?, whileActive?, atStart? }
 *                                               aura de monstre qui agit (§18.11, M7) : à la fin du tour du porteur
 *                                               (`on: "ownTurnEnd"`, Aura de feu) ou au début du tour d'une créature qui s'y
 *                                               trouve (`"turnStart"`, Puanteur), l'activité de l'item (défaut : la première
 *                                               sauvegarde, dégâts ou attaque) joue sur elle. Rayon : le gabarit ou la portée
 *                                               de l'activité ; `affects` : "enemy" (« de son choix »), "ally", "choice" (§401, F5) ; `self` : le porteur aussi ; `seen: "bearer"` : qu'il voit ; `sees` : la créature
 *                                               doit voir le porteur. Le texte anglais dit le reste (core/monsters/emanation.mjs) ;
 *                                               §92 : `radiusFormula` (lue sur le porteur, avec `units` : l'Aura de protection
 *                                               du Paladin) ; `whileActive` : seulement tant qu'un effet de l'item est sur le
 *                                               porteur (Ange vengeur) ; §447 `atStart` (avec `whileActive`) : elle agit aussi dès
 *                                               que cet effet arrive sur le porteur (Courroux sauvage : « quand vous vous transformez »)
 *     afterTeleport?: { spells, options: [{ activity, around? }] }
 *                                               §92 : après une téléportation de soi par l'un de ces sorts (identifiants), l'effet
 *                                               supplémentaire au choix de la créature (Foulée des fées) — l'activité utilisée sur
 *                                               elle, ou (`around: "left"|"arrival"`) sur les créatures à 1,50 m de la case
 *                                               quittée ou d'arrivée
 *     regeneration?: true|{ amount?, needsHp?, stoppedBy?, silveredBy?, stoppedByItems?, stoppedWhile?, survivesZero?, critical? }
 *                                               Régénération d'un monstre (§18.13) : l'activité de soin de l'item joue au début
 *                                               du tour ; ce qui la coupe et « ne meurt qu'à 0 PV sans régénérer » se lisent
 *                                               dans le texte anglais (core/monsters/regeneration.mjs). B04 : la forme déclarée l'emporte,
 *                                               clé par clé, sur cette lecture — `amount` (nombre ou formule, à la place de celle de
 *                                               l'activité), `needsHp` (au moins 1 PV), `stoppedBy` / `silveredBy` (types de dégâts ;
 *                                               d'une arme argentée), `stoppedByItems` (identifiants des objets dont les dégâts la
 *                                               coupent : "holy-water"), `stoppedWhile` ("sunlight", "runningWater" : ne fonctionne
 *                                               pas tant que la créature y est), `survivesZero`, `critical` (un coup critique la coupe)
 *     fortitude?: true                          Robustesse de la non-vie (MM 2024, §61) : des dégâts qui font tomber le porteur à
 *                                               0 PV lui font jeter une sauvegarde de Constitution (DD 5 + dégâts subis), sauf
 *                                               dégâts radiants ou coup critique ; réussie, il reste à 1 PV (core/monsters/fortitude.mjs)
 *     onDamageTaken?: { types, effect }         le porteur qui subit des dégâts d'un de ces types reçoit cet effet de l'item, sans
 *                                               Réaction ni question (Gel, Aversion au feu ; core/damage/damage-traits.mjs)
 *     reducesForcedMove?: { distance, units }   le porteur peut prendre sa Réaction pour raccourcir d'autant un déplacement subi
 *                                               (poussée, traction) — Harnois nain ; demandé, jamais d'office
 *     castFromBearer?: { distance, units }      the caster's spell range is also measured from a creature carrying an effect
 *                                               of the item, when within that distance of the caster (Gaze of Two Minds)
 *     extraTurns?: { formula }                  en combat, l'utilisation donne à son auteur ce nombre de tours d'affilée : le
 *                                               combat revient à lui à la fin de chacun (Arrêt du temps ; core/turn/extra-turns.mjs)
 *     damageByCount?: { <activity id>: { from: <activity id>, formulas: [formula, …] } }
 *                                               the activity's damage by the number created at the `from` activity (1 + its
 *                                               scaling), noted on the item (Ring of Shooting Stars; core/damage/damage-by-count.mjs)
 *     hitInstead?: { activity: <id> | "sole" }  an attack of the item: asked when it is used, before the roll, the author may give
 *                                               up the damage for this sibling save — on a hit the save is played against the
 *                                               target, on a miss nothing (Energy Bow, Arrow of Restraint; core/attack/hit-instead.mjs);
 *                                               `"sole"`: the item's only save (an activity added by an enchantment)
 *     targetedSummon?: true                      §394 : l'activité d'invocation se vise d'un clic (Doigt de mort : le cadavre) ;
 *                                               sans elle, une invocation ne vise jamais, quoi que disent ses données
 *     placesSummons?: true                       §109 : l'invocation se place toujours, même quand l'activité dit le contraire
 *                                               (`summon.prompt: false` : case « placer » décochée, que l'utilisation sans
 *                                               fenêtre ne laisse plus cocher — Invocation d'animaux)
 *     sharesSpace?: "enter"|"mutual"            §105 : entre dans la case d'une autre créature et s'y arrête ; "mutual" :
 *                                               l'inverse aussi (Nuée) — par sa présence sur la fiche, ou par l'effet
 *                                               d'un sort (Forme gazeuse ; adapter/movement/space-sharing.mjs)
 *     noOpportunity?: "always"|"flying"|"afterUse"|"whileEffect"
 *                                               ne provoque pas d'attaque d'opportunité (§18.15) : toujours (Agile),
 *                                               tant qu'il porte un effet de l'item (§74, Frappe du zéphyr),
 *                                               en volant (Vol rasant), ou le reste du tour après avoir utilisé l'item
 *                                               (« moves … without provoking Opportunity Attacks », lu dans le texte)
 *     drain?: true                              drain du maximum de PV (§18.16) : « égal aux dégâts [nécrotiques] subis », ou une
 *                                               formule sur une sauvegarde ratée ; le vampire regagne ce qu'il draine — lu
 *                                               dans le texte anglais (core/monsters/drain.mjs)
 *     swallow?: true                            Avaler / Engloutir (§18.17) : l'effet de l'item qui porte l'abri total (ou
 *                                               Agrippé) fait de la cible un avalé — posée dans l'avaleur, qui l'emporte ;
 *                                               dégâts à chaque tour, seuil de régurgitation, lus dans le texte anglais
 *                                               (core/monsters/swallow.mjs)
 *     saveDamage?: { <id d'activité>: "none"|"half" }  §92 : les dégâts sur une sauvegarde réussie, quand la donnée dit autre chose
 *                                               que la règle (Foulée effroyable : « sous peine de subir 2d10 » — rien sur une réussite)
 *     savedEffects?: string[]                   ids d'effets de l'item posés seulement sur une sauvegarde RÉUSSIE (et jamais sur un
 *                                               échec) : Rayon affaiblissant — « sur une réussite, Désavantage à son prochain jet
 *                                               d'attaque » ; les données de dnd5e mettent les deux effets sur l'activité, sans
 *                                               `onSave`
 *     sharedHp?: true                           les créatures de la scène qui portent un item de cet identifiant partagent leurs PV
 *                                               (§19.5 : tout dégât subi par un membre est retiré des PV communs) —
 *                                               l'écart subi par l'une est reporté sur les autres (core/monsters/coven.mjs)
 *     secondPhase?: { activity }                à 0 PV, pas de Mort : l'activité « transform » de l'item (id) change la créature dans
 *                                               la forme de son profil, à ses PV max, même token (même initiative), états gardés
 *                                               (§19.5 : seconde phase)
 *     afterUse?: { onlyCantrips: true | { castTime: "action"|"bonus" }, activity? }
 *                                               §503 (B23) : après l'utilisation de cet item (ou de l'activité `activity`,
 *                                               un sort lancé par une activité « cast » compris), à son tour : plus de sort ce
 *                                               tour, sauf un sort mineur (de ce temps d'incantation) — refus forçable
 *     grapples?: { one?: true, max?: number, by?: "summon" }  §502 (B22) : `one` — une seule créature agrippée à la fois par les effets de cet item (une
 *                                               nouvelle empoignade relâche l'ancienne, avec un avis) ; `max` (#471) — N creatures at most,
 *                                               one hit more grapples nobody (read from the text of a monster's attack) ; `by: "summon"` — l'empoignade est
 *                                               tenue par l'invocation de l'agrippeur (la liane) : elle tient tant que celle-ci est sur la
 *                                               scène et n'est pas neutralisée, quelle que soit la distance à l'agrippeur
 *     changesForm?: { activity, keepHp? }       à l'utilisation de cette activité « transform » (id), la créature prend la forme de son
 *                                               profil comme une seconde phase (même token, PV max de la forme, états gardés sauf
 *                                               `keepConditions: false`) — une vraie forme révélée à volonté (§76) ; `keepHp` (§78, ici et dans
 *                                               `secondPhase`) : la forme garde les PV actuels (« son profil reste le même
 *                                               dans chaque forme » : un lycanthrope), à 0 PV compris
 *                                               §498 (B18) : `revertAfter: { rounds | seconds, auto? }` — la forme dure ce temps (temps
 *                                               du monde, un round = 6 s), puis le token reprend sa forme d'origine (acteur, apparence,
 *                                               PV gardés si `keepHp`, sinon ceux d'avant) avec avis et son ; `auto: false` : seulement un
 *                                               rappel au MJ, retour par « Reprendre sa forme » (menu du token, toujours offert) ;
 *                                               `shareSpellSlots: true` : les emplacements dépensés sous une forme le restent sous l'autre
 *     failMargins?: { <id d'effet>: { min?, max? } }
 *                                               l'effet de l'activité de sauvegarde ne va qu'à qui l'a ratée de `min` ou plus (et de
 *                                               `max` au plus) : « si une créature rate le jet de 5 ou plus, elle est aussi
 *                                               Effrayée » (§19.6) ; une étape d'issue le dit par `margin`
 *     orders?: string[]                         ordres au choix de l'auteur, imposés à qui rate la sauvegarde, joués à son tour
 *                                               (Injonction : approach, drop, flee, grovel, halt — core/spells/orders.mjs, §16.59)
 *     resize?: { <id d'effet>: <crans> }        l'effet change la taille de celui qui le reçoit de ce nombre de catégories
 *                                               (+1 : Agrandissement, -1 : Rapetissement, §16.58) ; dnd5e redimensionne le token
 *     reactions?: { perRound, loseOne? }        réactions par round, pas plus d'une par tour de jeu (par exemple trois) ;
 *                                               §501 `loseOne: true` : Neutralisé ou un effet `noReactions` ne lui en ôte qu'une
 *                                               (à la pose de l'effet), au lieu de toutes
 *     lastStand?: { threshold }                 réaction quand les PV tombent à `threshold` ou moins (fait `target.hpAtMost`) : ses
 *                                               effets tombent ; à 0 PV, jouée d'office, la créature reste à 1 PV (Amulette de
 *                                               Ravenloft) — l'item a des utilisations, une par fois
 *     forOneAttack?: true                       les effets que l'item pose sur son porteur ne valent que pour l'attaque qui a ouvert la
 *                                               réaction : retirés sitôt la CA relue (Parade : « +5 à sa CA contre une attaque »)
 *     basicActions?: { <id d'activité>: "dash"|"disengage"|"dodge"|"hide" | [...] | { choose: [...] } }
 *                                               l'activité prend cette action de base, au coût de son activation (Pas rapide : Foncer
 *                                               ou Se désengager par une action Bonus ; Ruse du Roublard : Se cacher aussi, §20) ;
 *                                               une liste : toutes à la fois (Défense patiente) ; `{ choose }` : une seule, au choix de
 *                                               l'auteur à l'utilisation (Échappée agile : Se désengager OU Se cacher, §65)
 *     ignoresCloseCombat?: true                 le porteur de l'item n'a pas le Désavantage au tir quand un ennemi est au contact
 *                                               (capacité déclarée par un module de créatures tiers)
 *     (aura) whileActive?: true                 l'aura n'est tenue que tant que le lanceur porte un effet de l'item
 *                                               (concentration comprise) : Passage sans trace, §16.47
 *     hitDiceHeal?: { activity, base }          après `activity`, dépenser des dés de vie pour se soigner (`base` dés, +1 par
 *                                               niveau d'emplacement au-delà du sort : Vigueur arcanique, §16.46)
 *     pact?: { damageTypes, ability? }          arme de pacte (§16.45) : le type de dégâts se choisit au pacte parmi
 *                                               `damageTypes` (ou le type normal), les attaques de l'arme lisent `ability`
 *     enchantTarget?: "weapon" | "ownWeapon" (« ownWeapon » : ses propres armes, ou une arme invoquée — §16.45)
 *     enchantTarget (weapon)                  l'enchantement vise l'arme d'une créature choisie (§16.41, Arme élémentaire) :
 *                                               un clic sur la créature (soi compris), puis la liste de ses armes
 *     trace?: true | { activity?, show?, attack? }
 *                                               (§16.41) `activity` : seulement pour cette activité (Lame de feu : « Invoquer
 *                                               une lame », pas l'attaque) ; `show` : l'icône sur le token ; `attack` :
 *                                               l'activité d'attaque offerte au menu du clic droit tant que la trace est là.
 *                                               Une trace d'un sort à concentration tombe avec elle.
 *     trace (true)                              l'utilisation laisse sur le lanceur un effet « trace » (nom, image, durée de
 *                                               l'item) qui porte ses déclarations `via: "effect"` — pour un sort qui
 *                                               ne pose aucun effet (Armure d'Agathys, §16.9)
 *     empower?: { damageType, effect, excludeTypes? }
 *                                               morsure qui renforce (§19.9, Morsure vampirique du Dhampir) : quand l'arme de l'item
 *                                               inflige des dégâts de `damageType` à une créature d'un autre type que `excludeTypes`,
 *                                               et qu'il reste une utilisation à l'item, l'auteur choisit : regagner autant de PV,
 *                                               ou recevoir l'effet `effect` de l'item, ses changements valant ce montant, jusqu'à
 *                                               son prochain jet d'attaque ou de caractéristique (1 minute)
 *     discharge?: { effect, formula, damageTypes, sees? }
 *                                               l'effet `effect` de l'item, posé sur une créature, peut être dépensé par son lanceur
 *                                               quand lui ou un allié (`sees` : qu'il voit) la touche d'un jet d'attaque : l'effet
 *                                               cesse et la cible subit `formula` (données du lanceur), d'un type au choix
 *                                               (Chemin vers la tombe, §19.9)
 *     sneakAttack?: true | { dice?, anyWeapon?, alwaysVs? }
 *                                               Attaque sournoise (§20) : une fois par tour, les dés de l'item (sa première part de
 *                                               dégâts, sinon ⌈niveau de roublard / 2⌉d6) s'ajoutent à une attaque qui touche avec une
 *                                               arme de Finesse ou à distance, avec l'Avantage ou un allié à 1,50 m de la cible ;
 *                                               objet (§72, PNJ) : `dice` (« 5d6 »), `anyWeapon` (toute arme), `alwaysVs` (types de
 *                                               créature contre lesquels ni Avantage ni allié ne sont requis : ["undead"])
 *     sneakBonus?: { formula, firstRound? }     une part de plus quand l'Attaque sournoise touche (du type de l'arme) ; `firstRound` :
 *                                               seulement au premier round du combat (Assassinat : « égaux à votre niveau de Roublard »)
 *     cunningStrikes?: { <clé>: { cost, activity?, requires?, sizeAtMost?, withdraw?, keepsHidden? } }
 *                                               Frappes rusées (§20) : effets payés en dés d'Attaque sournoise, choisis par l'auteur
 *                                               avant ses dégâts ; `activity` : la sauvegarde de l'item jouée sur la cible après les
 *                                               dégâts ; `requires` : identifiant d'un item que l'auteur doit avoir (trousse
 *                                               d'empoisonneur) ; `sizeAtMost` : taille maximale de la cible ; `withdraw` : l'auteur
 *                                               se déplace de la moitié de sa Vitesse sans provoquer d'attaque d'opportunité
 *     cunningStrikeMax?: number                 nombre de Frappes rusées par Attaque sournoise (Frappe rusée améliorée : 2)
 *     evasion?: true                            Dérobade (§20) : sauvegarde de Dextérité pour la moitié des dégâts — rien sur une
 *                                               réussite, la moitié sur un échec ; pas si le porteur est Neutralisé
 *     evasion: "effect"                         Arcana family 2: the same Evasion, for whoever bears an effect the item placed (its own
 *                                               effect or an aura copy), not for the item's owner as such (Aura of Evasion)
 *     avoidance?: true                          §334 : Esquive (Bête éclipsante) — comme `evasion`, pour toute sauvegarde à moitié des dégâts
 *     elusive?: true                            Insaisissable (§20) : aucun jet d'attaque n'a l'Avantage contre le porteur, sauf
 *                                               s'il est Neutralisé
 *     holdsStill?: true                         après l'utilisation, la Vitesse de l'utilisateur est 0 jusqu'à la fin du tour (Visée
 *                                               stable, §20)
 *     hpCost?: { formula, damageType?, irreducible?, activities? }
 *                                               issue #276: using the item (or these activities) costs its user hit points — the
 *                                               formula is rolled on the user, typed by `damageType` (its resistance applies) unless
 *                                               `irreducible` (resistance, immunity and reductions ignored) — core/health/hp-cost.mjs
 *     grantsAction?: true                       l'utilisation donne une action de plus au budget du tour (Fougue, §21)
 *     movesAfter?: string | { item, disengage? } après une utilisation par action Bonus de l'item de cet identifiant, la moitié de la
 *                                               Vitesse en déplacement de plus, sans attaque d'opportunité (Décalage tactique, §21) ;
 *                                               `disengage: false` : sans rien sur les attaques d'opportunité (Bond instinctif, §22)
 *     rage?: { effect }                         la Rage du Barbare (§22) : l'effet de l'item qui la porte ; le moteur tient sa durée
 *     persistentRage?: true                     la Rage n'a pas à être entretenue, et seul Inconscient y met fin (§22)
 *     reckless?: true                           Témérité (§22) : à la première attaque de Force du tour, le choix d'attaquer avec témérité
 *     relentless?: { activity }                 Rage implacable (§22) : à 0 PV en Rage, la sauvegarde de l'item (id) ; réussie, 2 × le
 *                                               niveau de Barbare en PV
 *     studiedAttacks?: true                     un jet d'attaque raté donne l'Avantage au prochain contre la même créature, jusqu'à la
 *                                               fin du prochain tour (Attaques avisées, §21)
 *     heroicWarrior?: true                      en combat, l'Inspiration héroïque au début de son tour s'il ne l'a pas (§21)
 *     greatWeaponFighting?: true                dés de dégâts d'une arme de corps à corps à deux mains : 1 et 2 comptent 3 (§21)
 *       | { spells: "slot", uses?, status? }    Arcana lot 9 (Erupting Spellpower): offered before the damage roll of a spell cast with a
 *                                               spell slot, paid with a use of `uses`: every die counts 1 and 2 as 3, and each creature
 *                                               the roll damages gains the condition `status` (core/damage/surge.mjs)
 *     thrownDamage?: number                     bonus aux dégâts d'une attaque à distance avec une arme de lancer (§21)
 *     ownMastery?: true                         §727: the wielder uses this weapon's own mastery property without Weapon Mastery
 *                                               (Psychic Blade, no base weapon) — runtime/attack/mastery.mjs
 *     vanishes?: true                           §727: a thrown attack with this weapon spends nothing and leaves nothing behind
 *                                               (Psychic Blade) — runtime/attack/mastery.mjs; neighbours read it by `api.content.of`
 *     effectEnds?: { <id d'effet> | "status:<état>": "casterTurnStart"|"casterTurnEnd"|"bearerTurnStart"|"bearerTurnEnd"
 *                    |"currentTurnEnd" }
 *                                               (`status:stunned` : l'état posé par une étape `status` de l'item, §157)
 *                                               l'effet de l'item tombe au début du prochain tour du lanceur, à la fin de son prochain
 *                                               tour, au début ou à la fin du prochain tour du porteur (Rayon de givre, Contact
 *                                               glacial, §23 ; léthargie de Hâte, §42.2)
 *     actionEnds?: { <id d'effet>: { by: "bearer"|"other", roll?: "save"|"check", verb?: "wake", status?: "prone" } }
 *                                               une action fait cesser cet effet de l'item (§43.2) — `by: "bearer"` : le
 *                                               porteur (`roll: "save"` : il rejoue la sauvegarde du sort, Danse irrésistible
 *                                               d'Otto ; `roll: "check"` : le test écrit dans le texte de l'item ; sans `roll` :
 *                                               l'effet tombe, Forme gazeuse) ; `by: "other"` : une autre créature au contact
 *                                               (sans `roll` : secouer un dormeur — `verb: "wake"` pour le libellé ; `roll:
 *                                               "check"` : Frappe piégeuse) ; `status` : l'état que le porteur se donne en y mettant fin (§49,
 *                                               feu grégeois : « en vous infligeant l'état À terre ») ; §288 : `spell` — l'effet
 *                                               tombé, le sort prend fin (concentration du lanceur) ; `turnStart` — l'action est
 *                                               proposée au porteur au début de son tour (Dédale : banni, son token est caché)
 *     afterSmite?: { effect, smites? }           §273 : quand l'un des châtiments nommés (identifiants ; tous sans `smites`) de son porteur
 *                                               touche, cet effet de l'item est posé sur lui (Châtiment de protection)
 *     wardsConditions?: { types?, statuses }     §268 : le porteur d'un effet de l'item est immunisé contre ces états quand ils viennent
 *                                               d'une créature de ces types, de toute source sans `types` (Protection contre le Mal et le Bien)
 *     noAttacksOrSpells?: true                  §269 : le porteur d'un effet de l'item ne peut ni attaquer ni lancer de sorts (Forme
 *                                               gazeuse) — un souci de légalité, l'item lui-même excepté
 *     noTeleport?: true                         le porteur d'un effet de l'item ne peut pas se téléporter (Entraves
 *                                               dimensionnelles) : refus forçable des téléportations que le moteur connaît
 *     noSpells?: true                           §284 : le porteur d'un effet de l'item ne peut ni lancer de sorts ni prendre l'action
 *                                               Magie (Aliénation) — un souci de légalité sur les sorts et les objets magiques
 *     panic?: { effect?, drop?, endsAt? }      §285 : le porteur d'un effet de l'item (`effect` : celui-là) prend l'action Foncer et
 *                                               s'éloigne du lanceur à chacun de ses tours ; `drop` : il lâche ce qu'il tient sur la
 *                                               sauvegarde ratée ; `endsAt` ({ distance, units }) : l'effet cesse à cette distance
 *                                               du lanceur, hors de sa vue (Terreur, Mauvais œil)
 *     confusion?: <id d'effet>                  §285 : le porteur de cet effet lance 1d10 au début de son tour (table de Confusion)
 *     noBonus?: <id d'effet>                    §285 : le porteur de cet effet n'a pas d'action Bonus (Confusion)
 *     forcedAttack?: <id d'effet>               §285 : au début de son tour, le porteur doit attaquer au corps à corps une créature que
 *                                               le lanceur choisit (rappel ; Couronne du dément)
 *     upkeep?: true                             §285 : à ses tours suivants, le lanceur entretient le sort par une action Magie (menu
 *                                               de son token), sinon sa concentration tombe à la fin de son tour (Couronne du dément)
 *     keepsProne?: true                         §285 : le porteur d'un effet de l'item ne peut pas mettre fin à l'état À terre
 *                                               (Fou rire de Tasha)
 *     knownToOrigin?: true                      §284 : le porteur d'un effet de l'item ne peut pas se Cacher du lanceur de l'item, et
 *                                               l'état Invisible ne lui sert à rien contre lui (Épine mentale)
 *     singleAttack?: true                       §267 : le porteur d'un effet de l'item ne fait qu'une attaque par action Attaquer
 *                                               (Lenteur ; un PNJ à Attaques multiples garde son plan)
 *     spellFailure?: { chance, component? }     §283 : un sort lancé par le porteur d'un effet de l'item échoue sur un d100 ≤ chance
 *                                               (seulement s'il a la composante nommée : Lenteur, 25 % pour « somatic ») — rien
 *                                               n'est lancé ni dépensé, comme un sort contré (runtime/engine/gates.mjs)
 *     spellFailure?: { save, component? }       Arcana family 3: instead of the d100, a saving throw of this ability (`con`)
 *                                               against the spell save DC of the effect's origin; failed, the spell is lost
 *                                               before anything is spent (slot kept, action lost), as above (Power Word Pain)
 *     untypedDamage?: <type>                    §283 : un jet de dégâts de l'item que la donnée laisse sans type prend celui-ci, avant le
 *                                               jet (Sphère glacée d'Otiluke : 10d6 sans type → froid ; résistances et immunités jouent)
 *     banishes?: [ids d'effet]                  §265 : ces effets de l'item transportent leur porteur dans un demi-plan — token et
 *                                               combattant cachés tant qu'ils durent, retour à l'espace quitté (ou au plus proche
 *                                               libre) quand ils tombent (Bannissement, Châtiment bannissant)
 *     endsWhen?: { armor?: "any"|"heavy"|[light|medium|heavy], apart?: { distance, units, at?: "move"|"casterTurnEnd" }, zeroHp?: true|"bearer"|"caster"|"either",
 *                  unaffected?: "failedSave"|"noHits"|"noTargets", spell?: true, casterTargetsOther?: true, allyDamages?: true,
 *                  healedByMagic?: true, tempHpGone?: true|[ids d effet], usesSpent?: [ids d effet], unperceived?: true, reused?: true, leavesArea?: true }
 *                                               §258 : fins génériques (core/effects/endings.mjs, runtime/effects/endings.mjs) — l'effet de l'item
 *                                               cesse quand son porteur enfile une armure (`heavy` : lourde ; Armure du mage, Rage),
 *                                               quand porteur et lanceur sont séparés de plus de `apart` (à chaque déplacement, ou
 *                                               à la fin du tour du lanceur : Lien de garde, Duel forcé), quand l'un des deux tombe à
 *                                               0 PV (`zeroHp` ; `"caster"` : the caster only, Warding Bond) ; `unaffected` : l'utilisation n'a affecté personne, la
 *                                               concentration tombe (réglage `endUnaffected`) ; `spell` : la fin vaut pour tout le
 *                                               sort (sa concentration, ou ses effets sur chaque créature), pas pour ce seul porteur ;
 *                                               §270 `casterTargetsOther` : le lanceur attaque une autre créature, ou lance un sort sur
 *                                               un autre ennemi ; `allyDamages` : un allié du lanceur blesse le porteur (Duel forcé) ;
 *                                               §495 `healedByMagic` : le porteur reçoit un soin magique (sort, objet magique, potion,
 *                                               capacité dite `magical`) ; Arcana lot 4 `tempHpGone`: the bearer's Temporary Hit
 *                                               Points run out ("as long as it has Temporary Hit Points": Durable Summons); F2: a list of effect ids limits it to those effects;
 *                                               `unperceived`: the bearer can neither see nor hear the caster, judged when a token
 *                                               moves and at each turn change (Hypnotic Presence); `reused`: the activity that placed
 *                                               the effect is used again by its owner (Grasping Shot: "until you use this option again"); `leavesArea`: the
 *                                               bearer of a caster mark stands outside every area the mark holds (Tiny Hut: "the
 *                                               spell ends if you leave the Emanation"; adapter/areas/held-areas.mjs)
 *     effectThen?: { <id d'effet>: <id d'effet> }
 *                                               quand le premier effet de l'item cesse sur une créature, le second y est posé
 *                                               (Hâte : « quand le sort prend fin, la cible est Neutralisée… », §42.2)
 *     blocksHealing?: true                      le porteur d'un effet de l'item ne regagne pas de PV (Contact glacial, §23)
 *     blocksTempHp?: true | [ids d'effets]     §505 (B25) : ne reçoit pas de PV temporaires — la créature qui porte le trait, ou le porteur
 *                                               d'un effet de l'item (nuées : « can't gain Temporary Hit Points »)
 *     noOpportunityAttacks?: true|string[]      le porteur d'un effet de l'item (ou de ces effets : Coup chancelant) ne fait pas
 *                                               d'attaque d'opportunité (Poigne électrique)
 *     byWounds?: { healthy, wounded }           deux activités (ids) : les dégâts sont ceux de `wounded` contre une cible blessée,
 *                                               de `healthy` sinon, quelle que soit celle utilisée (Glas, §23)
 *     oneAttack?: true                          l'enchantement de l'item vaut pour une attaque : l'attaque est offerte aussitôt, et
 *                                               l'enchantement tombe après elle (Frappe assurée, §23)
 *     martialArts?: true                        Arts martiaux (§24) : une frappe à mains nues peut se payer de l'action Bonus
 *     flurry?: { activity, strikes, weapons? }  Déluge de coups (§24) : l'activité (ou l'une d'une liste, §438) ouvre `strikes` frappes gratuites ;
 *                                               `weapons` : des attaques d'arme aussi (Prêtre de guerre, §27)
 *     stunningStrike?: { activity, focus }      Frappe étourdissante (§24) : après un coup, une fois par tour, la sauvegarde de l'item
 *                                               contre une utilisation de l'item `focus` (identifiant)
 *     openHand?: { addle, push, topple }        Technique de la main ouverte (§24) : après un coup du Déluge, l'une des trois activités
 *     smite?: { damage, fiends?, save?, effect?, ranged?, burst?, saveAtMostHp?, replaces?, onMiss?, blast? }
 *                                               sort de châtiment (§25) : proposé au jet de dégâts d'un coup au corps à corps, ses dés
 *                                               (activité `damage`, ou `fiends` contre un Fiélon ou un Mort-vivant) s'ajoutent au jet,
 *                                               puis la sauvegarde `save` joue sur la cible ; `effect` : l'effet de l'item posé sur
 *                                               la cible touchée, sans sauvegarde (brûlure du Châtiment de fournaise, §42.2) ;
 *                                               `saveAtMostHp` (§262) : la sauvegarde ne joue que si le coup laisse la cible à ce
 *                                               nombre de PV ou moins (Châtiment bannissant : 50) ; §288 : `replaces` — ses dés
 *                                               remplacent ceux de l'arme ; `onMiss: "half"` — offert aussi après un raté, la cible
 *                                               subit la moitié ; `blast` — chaque créature à `radius` de la cible fait la sauvegarde
 *                                               `ability` contre les dés de l'activité `activity`, moitié sur une réussite (Flèche de
 *                                               foudre)
 *     healsDownedMax?: true                     le porteur de l'item soigne au maximum des dés une créature à 0 PV, avec un sort ou
 *                                               une Conduit divin (Retour à la vie du Domaine de la Tombe, §19.9)
 *     dispel?: true                             Dissipation de la magie (§37.2) : les sorts en cours sur les cibles cessent —
 *                                               d'office jusqu'au niveau 3 ou à celui de l'emplacement, sinon par un test de
 *                                               la caractéristique d'incantation contre DD 10 + niveau (core/spells/dispel.mjs)
 *     dispel?: { upTo, beyond?, keepBySlot? }   §496 : dissipation bornée — d'office jusqu'au niveau `upTo` (quel que soit
 *                                               l'emplacement) ; au-delà, `beyond: "none"` : rien, sans test, `"check"` (défaut) :
 *                                               le test ci-dessus ; `keepBySlot: true` : la créature concentrée sur un sort qui
 *                                               cesserait peut, par sa Réaction, dépenser un emplacement de niveau 1+ pour le garder
 *     counter?: { level? }                      contresort à la manière de 2014 (§66, SRD 5.1) : l'item, utilisé en réaction à la
 *                                               porte `castsSpell`, fait échouer d'office un sort de niveau `level` ou moins (défaut :
 *                                               le niveau de l'item) ; au-delà, test de la caractéristique d'incantation de celui
 *                                               qui contre, DD 10 + le niveau du sort (core/spells/counter.mjs) — pas de sauvegarde du lanceur
 *     contest?: { activity?, skill, against | dc, effect, exclusive? }
 *                                               test en opposition (§72, Combat perspicace) : l'auteur jette `skill`, la cible la
 *                                               meilleure de `against` (chez son joueur s'il est connecté) ; gagné, l'effet `effect`
 *                                               de l'activité est posé sur elle (`exclusive` : ceux posés ailleurs tombent)
 *                                               `dc` instead of `against`: a fixed DC, without a roll from the target (Chain, Rope)
 *     escapeCheck?: { ability?, skill?, dc, dcByActivity? }
 *                                               the check that frees a creature from the Restrained effect this item placed, when
 *                                               the item's text gives it without an enricher (Chain: Acrobatics DC 18) — read
 *                                               before the text (adapter/effects/escape.mjs); `dc`: a number or a roll-data formula;
 *                                               `dcByActivity`: { activity id → DC } when the DC follows the activity that placed
 *                                               the effect (a trap with one activity per level bracket), `dc` otherwise
 *     zoneCharges?: n                           la zone qui dure tombe après n déclenchements (§75) ; §303 : ou une formule du niveau de lancement (Cordon de flèches : « 2 * @item.level »)
 *     pendingDie?: { activity, against: "melee"|"target" }  §89 : l'activité promet son dé au prochain jet de dégâts d'une
 *                                               attaque de l'auteur ce tour-ci, au corps à corps ou contre la cible désignée (Fente,
 *                                               Feinte du Maître de guerre ; runtime/characters/maneuver-dice.mjs)
 *     maxDamage?: { activity, weapons?, refundOnHit? }  §279 : l'activité promet le maximum des dés à la prochaine attaque de l'auteur
 *                                               ce tour-ci avec une arme de ces genres (`weapons` : "unarmed", "simpleM", "improv"… —
 *                                               WEAPON_KINDS) ; touchée, `refundOnHit` rend les utilisations que l'activité a coûtées ;
 *                                               ratée, la promesse est perdue (runtime/characters/maneuver-dice.mjs)
 *     hitFollowUp?: { use: [{ item, activity }], choose?, weapons? }
 *                                               §373 : après un coup qui touche (attaque de ces genres d'arme), l'auteur peut
 *                                               utiliser gratuitement contre la cible encore debout jusqu'à `choose` (1) des
 *                                               activités listées (item par identifiant) — Cogneur : Agripper ou Pousser de
 *                                               l'Attaque à mains nues. Plusieurs items : une seule question, la réunion des
 *                                               activités, le plus grand `choose`
 *     maxNextHit?: true | <id d'effet>          §279 : le porteur d'un effet de l'item subit le maximum des dés de la prochaine attaque qui
 *                                               le touche, puis l'effet cesse ; §372 : un id — seulement le porteur de cet effet
 *     grappleSize?: { bonus?, dragFree? }       §281 : l'auteur compte comme `bonus` tailles de plus pour Agripper et Pousser ; il traîne
 *                                               sans surcoût une victime d'au plus `dragFree` tailles de plus que lui (Poids lourd : 1 et 0)
 *     inescapable?: true | { activity }         §281 : les sauvegardes contre sa Lutte ou sa Bousculade, et les tests pour échapper à sa
 *                                               prise, ont le Désavantage (Inexorable) ; §374 : `{ activity }` — seulement si
 *                                               l'agrippeur le veut, avant le jet, en payant ce que coûte cette activité de l'item
 *     grappleCover?: "half"|"threeQuarters"     §281 : tant qu'il agrippe une créature, cet abri contre les attaques des créatures qu'il
 *                                               n'agrippe pas (Bouclier de chair) ; fait `source.grappledByTarget` pour réagir à la fin du
 *                                               tour d'un ennemi qu'il agrippe (`enemyTurnEnd`)
 *     weaponDamageTypes?: { weapons, types }    §279 : une attaque de l'auteur avec une arme de ces genres peut prendre l'un de ces types de
 *                                               dégâts, proposé avec le sien avant le jet (comme `spellDamageTypes`)
 *     attunedStrike?: { reach, types, save, move }  #172: the feature enchants itself through dnd5e; while it is on, the bearer's Unarmed
 *                                               Strikes reach `reach` farther and may deal one of `types`; after such a hit, the save of
 *                                               the activity `save` is offered, a failure pushes or pulls up to `move` (keys-monk.mjs)
 *     rolledAc?: { activity, effect, to? }      §89 : l'activité lance le dé de son `roll` et pose l'effet de l'item sur l'auteur, le
 *                                               bonus de CA écrit dedans (Jeu de jambes évasif) ; §90 `to: "choose"` : sur l'auteur
 *                                               ou sur la créature visée, au choix de l'auteur (Chassé-croisé)
 *     swapPlaces?: { activity, teleport?, maxSize? }
 *                                               §90 : l'activité échange les places de l'auteur et de la créature visée (Chassé-croisé :
 *                                               1,50 m de déplacement de l'auteur, sans attaque d'opportunité). Arcana lot 7 (F6):
 *                                               `activity` may be a list; `teleport: true` — a teleport swap as far as the activity
 *                                               reaches, no movement spent, nothing without a target (Benign Transposition, Fiendish
 *                                               Swap); `maxSize` (with `teleport`): the other creature is at most this size (forceable)
 *     sweep?: { activity }                      §90 : après un coup au corps à corps (arme, mains nues), l'auteur peut infliger le dé
 *                                               de l'activité, du type du coup, à une autre créature à 1,50 m de la cible et à son
 *                                               allonge, si le jet l'aurait touchée (Balayage) ; l'activité paie
 *     commandStrike?: { activity }              §90 : l'activité ordonne à la créature visée une attaque d'arme par sa Réaction, son
 *                                               dé promis aux dégâts (Frappe commandée ; avec `replacesAttack`)
 *     selfZone?: { <id d'activité>: { type, size, units } }  le gabarit d'une activité qui n'en a pas dans la donnée (§86,
 *                                               Présence royale de Yolande : émanation de 10 ft sur soi) — posé d'office (§47) ;
 *                                               §91 : hors de portée personnelle, posé à la souris (Interdiction)
 *     zoneAffects?: "enemy"|"ally"              qui la zone de l'item affecte, quand la donnée ne le dit pas (§86 : « une
 *                                               créature que vous voyez… vous pouvez la forcer » — les alliés épargnés)
 *     casterEffects?: { <id d'activité>: [ids d'effet] | { choose: [ids] } }   F2 : à l'utilisation, ces effets (F5 : l'un d'eux, au choix) sur le lanceur
 *                                               (liés à sa concentration) ; à lister aussi dans `dropsEffects` pour que la zone ne les donne pas
 *                                               aux créatures qu'elle recouvre (Bouclier cacophonique : la Résistance est celle du lanceur)
 *     zoneCarries?: [ids d'effet]            F2 : la zone de l'item porte ces effets de l'item à toute créature qu'elle affecte (ni les épargnées ni
 *                                               le lanceur) tant qu'elle s'y tient, et les retire à sa sortie ou quand la zone finit
 *                                               (Chant funèbre : le blocage des soins ; Tempête de feu-de-sort : la perte des sorts)
 *     dropsEffects?: [ids d'effet]            §334 : ces effets de l'item ne sont jamais posés — la donnée se trompe d'état (Frappe
 *                                               draconique : À terre au lieu d'Effrayé, que le texte fait poser)
 *     noDamage?: [ids d'activité]               le moteur ne lance pas les dégâts de ces activités (§81, Frappe piégeuse : la
 *                                               donnée en met sur la sauvegarde, le texte n'en donne qu'au début des tours)
 *     wardsAtZero?: true                        l'effet du sort fait tomber à 1 PV au lieu de 0, puis prend fin (§73,
 *                                               Protection contre la mort)
 *     wardsAtZero?: { activity, for, summonedBy?, teleport? }
 *                                               Arcana lot 9 (6b): `for: "self" | "familiar" | "summon"` would drop to 0 HP —
 *                                               held at 1 while the item's actor decides; its Reaction + that activity (paid,
 *                                               `reduceOnly`): back to its HP maximum, then `teleport: { distance, units }`
 *                                               optional; declined: the rest of the damage (Vestige Recovery)
 *     summonZone?: { <activity id>: { carrier, summonedBy?, within?, reaction? } }
 *                                               Arcana lot 9 (6b): that activity's emanation comes from the summon
 *                                               (`carrier`), refused (forceable) when absent, farther than `within` or, with
 *                                               `reaction: true`, without its Reaction — which the use spends (Elemental
 *                                               Familiar, Energy Pulse)
 *     stableAtZero?: true                       une cible que l'attaque fait tomber à 0 PV est Stabilisée : ni jet contre
 *                                               la mort ni mort, même un PNJ (§71, Dague des ombres du Familier de vampire)
 *     effectsIf?: condition                     les effets de l'attaque ne passent que si la condition tient pour la cible,
 *                                               jugée après les dégâts (§71 : `{ "target.atZero": true }`)
 *     storm?: { bonus? }                        orage (§70, Appel de la foudre) : la zone de l'item est un nuage qui
 *                                               reste (concentration) ; chaque lancement vise un éclair (`bolt`) dessous ;
 *                                               `bonus` : dés ajoutés quand l'orage était déjà là (question à l'incantation) ;
 *                                               `strike` (§469) : l'activité de l'éclair quand celle de l'incantation ne
 *                                               fait que poser le nuage (Manuel 3.0.0) ; `stormStrike` : sa variante « orage
 *                                               déjà là », qui porte déjà le dé en plus (pas de `bonus` ajouté)
 *     difficultTerrain?: { types?, cost?, fromPulse? }
 *                                               la zone du sort est un terrain difficile (§69) — `fromPulse` : seulement à partir
 *                                               de ce rejeu de `casterPulse` (Tempête vengeresse) ; `cost` (§172) : un autre
 *                                               multiplicateur que ×2 (Mur d'épines : ×4), par le comportement « coût de
 *                                               déplacement » du cœur V14 à la place de celui de dnd5e ; sinon comportement
 *                                               `dnd5e.difficultTerrain` posé sur la région si les données ne l'ont pas
 *                                               (Manuel des joueurs premium : Enchevêtrement, Croissance d'épines…) ; magique ;
 *                                               `lingers: "casterNextTurnEnd"` (§261) : une zone instantanée laisse ce
 *                                               terrain jusqu'à la fin du prochain tour du lanceur (Tempête de grêle) ;
 *                                               `enemiesOnly` (§403) : la disposition du lanceur passe sans frais
 *                                               (Invocation d'élémentaires mineurs : « pour vos ennemis »)
 *     encloses?: true                           §232 : un effet de cet item enferme sa cible (Sphère résiliente d'Otiluke) — rien ne
 *                                               l'atteint du dehors, elle n'atteint rien dehors (résolutions « non affecté », clics refusés).
 *     willingFails?: true                       §232, #463: a willing creature may fail the save without a roll — each target that is not
 *                                               an enemy is asked when the resolution opens (its player, else the GM).
 *     zoneEffects?: true                        les effets de l'activité sont portés tant qu'on est dans sa zone (§37.4,
 *                                               Silence) : comportement `applyActiveEffect` du cœur (adapter/areas/zone-effects.mjs)
 *     rollBonus?: { activity, on, skills? }     un dé que la créature ajoute à SON jet, après l'avoir vu (§38, Chance du
 *                                               ténébreux) : le jet de l'activité (`roll.formula`), qui dépense ses consommations ;
 *                                               #354 `formula: "2d4"` — the dice, when the activity pays the use but carries no
 *                                               roll (an importer's utility activity); it wins over the activity's own formula ;
 *                                               `on` : "save" (ratée, lue par le moteur), "attack" (ratée, §90 Attaque précise),
 *                                               "check" (tout test, sitôt lancé), "initiative" (§90) ; `skills` : les seules
 *                                               compétences dont le test compte (Embuscade : ["ste"]) ; §94 `statuses` : une
 *                                               sauvegarde seulement pour éviter ou finir l'un de ces états (Survivant) ;
 *                                               §129 `luck: true` — pas de dé de l'activité : le d20 est relancé et le meilleur
 *                                               gardé (Chanceux : l'Avantage, décidé après avoir vu le jet) ; s'ajoute l'écart positif ;
 *                                               relevé des trous `reroll: { bonus, during }` — sans activité : le d20 relancé, `bonus`
 *                                               ajouté, le nouveau jet imposé, une fois par effet de l'item `during` (Concentration
 *                                               fanatique : sauvegarde ratée en Rage, bonus des dégâts de Rage)
 *                                               §280 : `reroll: { bonus?, advantage? }` AVEC une activité — elle paie la relance
 *                                               d'un jet raté, le nouveau imposé (Inébranlable) ; `advantage: true` — le nouveau
 *                                               jet a l'Avantage (Contre-charme) ; `failRefund: true` — le dé ajouté à un test qui reste raté
 *                                               (DD connu) : ce que l'activité a coûté revient, l'item perd une utilisation (Fanfaronnade) ;
 *                                               `abilities` vaut aussi pour les tests (caractéristique du test)
 *                                               `spellAttack: true` — seulement le jet d'attaque d'un sort (Sort chercheur)
 *                                               Arcana lot 5 (F3/F5), every option opt-in: `on: ["concentration"]` — a failed
 *                                               Concentration saving throw (Ring of Dedicated Focus; with `succeed`: Scholar's Anchoring
 *                                               Bangle) ; `reroll.natural: n` — offered on that natural d20 only (Lucky Foot: 1) ;
 *                                               `magic: true` — a save against a spell or a magical effect (Spell Resistant) ;
 *                                               `withItem: true` — an attack made with this item (Keyholes Dagger) ; `others: { range,
 *                                               units, allies? }` — also another creature's failed roll, a creature the bearer sees within
 *                                               range (Arcane Omens, Reweave Fate; a Reaction is spent when the activity is one; Arcana
 *                                               lot 9, `allies: true`: an ally's roll only, not the bearer's own — Defensive Divination) ; `then:
 *                                               <activity>` — used on the creature whose roll it was once the roll succeeds (Reweave Fate)
 *                                               ; `destroys: true` — the item is removed once the activity has spent its last use
 *                                               (Lucky Foot)
 *     transpose?: { summon }                    échanger sa place avec l'invocation pilotée de l'item `summon` (identifiant),
 *                                               quand l'action Bonus la crée ou la déplace (§38.2, Troc du filou ; core/summons/pilot.mjs)
 *     portent?: { dice }                        Présage (§36) : `dice` d20 notés à chaque Repos long (Présage : 2 ; Présage
 *                                               supérieur : 3), qui peuvent remplacer un Test d20 (core/characters/portent.mjs)
 *     metamagic?: { activity, kind }            option de Métamagie (§32) : l'activité retient `kind` pour le prochain sort de
 *                                               l'ensorceleur (`METAMAGIC_KINDS`)
 *     endurance?: true | { effect?, tempHp?, restores? }
 *                                               Acharnement (§31) : tombé à 0 PV sans être tué sur le coup, le porteur reste à 1 PV,
 *                                               une utilisation de l'item dépensée ; §371 : puis `effect` (effet de l'item) posé sur
 *                                               lui, `tempHp` (formule, données de l'acteur) en PV temporaires s'ils dépassent les
 *                                               siens, les utilisations des items `restores` (identifiants) rendues
 *     replacesAttack?: true | string[]          l'activité remplace une attaque de l'action Attaquer (Souffle, §31) ; une liste : ces
 *                                               activités seulement (§188, Huile : le lancer, pas l'étalage au sol)
 *     hitRider?: { damage?, effect?, status?, sizeAtMost?, slot?, weapon?, oncePerTurn?, save?, item?, whileActive?, ammunition? } | [...]
 *                                               Arcana lot 6: `ammunition: true` — only an attack that fires ammunition;
 *                                               `oncePerTurn: "<key>"` — one mark per turn shared by every item that names it
 *                                               faveur proposée au jet de dégâts d'une attaque qui touche, contre une
 *                                               utilisation de l'item (Ascendance gigante, §31) : les dés de l'activité
 *                                               `damage`, puis l'effet `effect` de l'item ou l'état `status` posés sur la
 *                                               cible (de taille `sizeAtMost` au plus — les dégâts valent quelle que soit la taille).
 *                                               `slot: "pact"` : coûte un emplacement de pacte au lieu d'une utilisation (dés
 *                                               lus au niveau de l'emplacement) ; `weapon` : seulement avec une arme enchantée
 *                                               par l'item de cet identifiant (« pact-of-the-blade ») ; `oncePerTurn` (Frappe
 *                                               occulte, §47 bis) ; §78 : `save` — l'activité de sauvegarde de l'item,
 *                                               jouée ensuite contre la cible encore debout ; `item` — seulement avec
 *                                               l'arme de cet identifiant ; §129 `unarmed` — seulement une attaque à mains nues ;
 *                                               `push` — la cible touchée est repoussée de `{ distance, units }` (Bagarreur de
 *                                               tavernes) ; §132 `melee`, `shield` (bouclier équipé), `damageType` (l'attaque en
 *                                               inflige), `sizeAbove` (cible d'au plus N tailles de plus) ; un item sans maximum d'utilisations se
 *                                               propose sans compter (Piqué : au MJ de juger la trajectoire) ; §87 : `pays` —
 *                                               l'identifiant de l'item dont une utilisation paie la faveur (les manœuvres : les dés
 *                                               de `combat-superiority`) ; `weaponDamage` — les dés ont le type de dégâts de l'arme ;
 *                                               une faveur à `sizeAtMost` ne joue sa sauvegarde que contre une cible assez petite
 *                                               §372 : une liste d'options exclusives du même item (au moins deux, chacune avec
 *                                               `name`, l'activité qui la nomme), qui partagent sa marque « une fois par tour » ;
 *                                               `formula` — des dés propres (« 1d12 ») ; `weapons` — seulement une attaque de ces
 *                                               genres d'arme (`WEAPON_KINDS`) ; `perTurn: { count, while }` — la limite par
 *                                               tour passe à `count` tant qu'un effet de l'item `while` est porté (avec
 *                                               `oncePerTurn`)
 *     cellWall?: true                           §172 : mur d'une case d'épaisseur (Mur d'épines, Barrière de lames) — posé sur une
 *                                               rangée de cases (centres, sans diagonale, bouts prolongés d'une demi-case) ; son
 *                                               anneau, tiré d'un disque, est une bande à l'intérieur du cercle
 *     coverThrough?: degré | { degree, against }  §172 : la zone donne cet abri (« half », « threeQuarters », « total ») à qui est
 *                                               derrière elle (une ligne entre l'attaquant et la cible qui la traverse, ni l'un ni
 *                                               l'autre dedans) — Barrière de lames ; `against: "rangedWeapon"` (§173) : contre les
 *                                               seules attaques à distance avec une arme (Mur de vent : les projectiles ratent)
 *     thinWall?: true                           §173 : un mur fin (Mur de vent, de pierre, de glace, de force, prismatique) — posé
 *                                               sans diagonale ; à l'apparition, les créatures dont l'espace touche le mur sont dans la
 *                                               zone ; on y « entre » en le traversant ; le disque d'un globe devient un anneau fin
 *     wallAura?: { distance, units, activity, on }  §173 : une zone de `distance` des deux côtés du mur, qui rejoue l'activité sœur
 *                                               aux moments `on` (Mur prismatique : sauvegarde d'aveuglement à 6 m)
 *     wallSide?: { distance, units }          §169 : mur à face brûlante (Mur de feu) — posé sans diagonale ; à l'apparition, sauvegarde
 *                                               des créatures dont l'espace touche le mur ; ensuite, sans sauvegarde : qui le traverse
 *                                               (une fois par tour), qui finit son tour à `distance` du côté brûlant (région à part,
 *                                               retournable depuis le menu du lanceur)
 *     pointWall?: false                         §162 : un gabarit « wall » qui n'est pas un mur (portails, portes) — pas de pose par points
 *     walls?: { move?: false, sight?: true, activities? }  §162 : la zone posée par l'item lève des murs du cœur (le long d'un mur posé
 *                                               par points, sinon sur son pourtour) : ils arrêtent le déplacement (sauf `move: false`) et,
 *                                               avec `sight`, la vue et la lumière ; `activities` : seulement les zones de ces activités
 *     blink?: <id d'effet>                        §161 : Clignotement — l'effet du sort porte la durée ; 1d6 en fin de tour, 4–6 : Éthéré
 *                                               jusqu'au début du tour suivant (runtime/spells/blink.mjs)
 *     globe?: { radius, units, maxLevel, everywhere? }  §161 : tant que le lanceur porte un effet de l'item, un sort de niveau `maxLevel`
 *                                               ou moins lancé de l'extérieur de l'Émanation n'y affecte personne (Globe d'invulnérabilité) ;
 *                                               §163 `everywhere` : d'où qu'il soit lancé, et aucun sort ne s'y lance (Champ antimagie)
 *     magical?: true                            §436 : les activités de l'item sont magiques (action Magie, effet magique d'un monstre) :
 *                                               le statut `antimagic` de dnd5e les refuse à qui s'y tient et en protège qui s'y tient
 *     antimagicZone?: true                      §436 : la région d'une activité de l'item reçoit le comportement `dnd5e.antimagic` du
 *                                               système quand l'activité ne l'a pas (Champ antimagie du Manuel, Cône antimagie)
 *     recastCost?: "bonus"|"action"             §164 : le coût d'une relance pendant la concentration (Vif carquois : une action Bonus)
 *     levitate?: { effect, height, units }      §164 : le porteur de l'effet s'élève de `height` à la pose, redescend quand il tombe (Lévitation)
 *     prismatic?: { indigo, violet }            §164 : un d8 par cible choisit la couleur — 1 à 5 : le type des dégâts (feu, acide,
 *                                               foudre, poison, froid) ; 6 : l'effet `indigo`, 7 : l'effet `violet`, sans dégâts ; 8 : deux
 *                                               rayons (Embruns prismatiques) ; `all` (§173) : toutes les couches à la fois (Mur
 *                                               prismatique traversé) ; `activities` : seulement pour ces activités
 *     barrier?: { radius, units, exceptTypes? }  §163 : une créature (hors `exceptTypes`) n'entre pas dans l'Émanation, ni n'y frappe au
 *                                               corps à corps sans allonge (Coquille antivie, adapter/areas/barriers.mjs)
 *                                               O9h (§363) : `onlyTypes` — seules ces créatures sont arrêtées ; `shields` — elles n'affectent
 *                                               rien dedans (aucune action ne les y atteint) ; `endsOnContact` — l'émanation tombe si son
 *                                               porteur se déplace de façon à en mettre une dedans (Parchemin de protection)
 *     seesInvisible?: true                      §161 : le porteur d'un effet de l'item voit les créatures Invisibles (Détection de
 *                                               l'invisibilité) — vision simulée et état forfaitaire de l'attaque
 *     seesThroughOwnDarkness?: true             §447 : le porteur voit normalement à travers les ténèbres magiques (`light.darkness`)
 *                                               qu'un de SES sorts a posées : règles (`canSee`, `canSeePoint`, recherche) et écran
 *                                               (le mode « Vision du diable », sans limite dans ces ténèbres) — Pouvoir de l'ombre
 *     oncePerCastRules?: true                   #291 (§569): the dnd5e rule bonuses (`dnd5e.bonus`, dnd5e 6.1) of this item's effects go
 *                                               to one damage roll per cast, not to every ray or dart (Elemental Affinity: Fire,
 *                                               Player's Handbook 3.0.0) — runtime/spells/once-per-cast.mjs
 *     sense?: {…} | [{…}]                       un sens que l'item donne à son porteur, hors de ceux de sa fiche (core/vision/senses.mjs)
 *       kind: "locate" | "sight"                `locate` — la position de la cible est connue sans qu'elle soit vue (elle reste
 *                                               « non vue » pour l'attaque) ; `sight` — compte comme une vue : pas d'une cible
 *                                               Invisible, ni à travers une brume ou une zone de ténèbres. Une vue déclarée
 *                                               IGNORE LA LUMIÈRE : elle voit dans le noir ordinaire jusqu'à sa portée, et, sans
 *                                               `needs: "sight"`, même quand son porteur est Aveuglé — plus proche d'une vision
 *                                               aveugle que de la vue ; ajouter `needs: "sight"` pour qu'elle s'éteigne Aveuglé
 *       range: 30, units?: "ft"                 portée de règle, convertie à la grille
 *       via?: "effect", fromEffect?: "<id>"     porté par un effet de l'item sur son porteur (un sort, un pouvoir activé), celui-là
 *                                               seulement si `fromEffect` ; sans `via` : par la possession de l'item
 *       walls?: false                           false — traverse les murs ; absent — un mur de vue l'arrête
 *       detects?: <condition>                   faits sur la cible (`target.*`) ; absent — toute créature
 *       magic?: true | "<école>"                sens magique, d'un sort de cette école : `wardsDetection` peut l'arrêter
 *       reveals?: "presence" | "aura"           `presence` — la présence est sue, pas la position ; `aura` — la créature déjà vue
 *                                               qui porte ce que le sens détecte est marquée, rien de plus
 *       through?: ["darkness"]                  pour `sight` : cette vue perce les ténèbres (jamais une brume)
 *       needs?: "sight" | "hearing"             éteint tant que le porteur est Aveuglé (`sight`) ou Assourdi (`hearing`)
 *     wardsDetection?: ["magic" | "<école>"…]   le porteur d'un effet de l'item n'est pas trouvé par les sens magiques (`magic`),
 *                                               ou par ceux des sorts de ces écoles
 *     detectedAs?: ["<type de créature>"…]      pour les sens (`sense.detects`), le possesseur de l'item compte aussi comme ces
 *                                               types — jamais pour l'attaque ni la sauvegarde
 *     senseNeeds?: { <mode>: "sight"|"hearing" }  ce sens de la fiche du possesseur (mode de détection : `blindsight`…) est éteint
 *                                               tant qu'il est Aveuglé (`sight`) ou Assourdi (`hearing`)
 *     hpTiers?: [{ atMost?, damage?: false, effects?, statuses? }]
 *                                               §160 : l'issue selon les PV de la cible AVANT les dégâts — le premier palier qui tient
 *                                               (`atMost` absent : tous) ; aucun : ni dégâts ni effet. `damage: false` : pas de dégâts ;
 *                                               `effects` : seuls ces effets de l'activité ; `statuses` : états posés (« dead » : PV à 0) ;
 *                                               K2 (§323) : `zero: true` — PV à 0, la règle des 0 PV décide (Regard mortel) ;
 *                                               `activities` : le palier ne vaut que pour ces activités de l'item
 *     endsCurses?: string[]                     §160 : l'utilisation fait cesser sur la cible les effets venus d'items de ces
 *                                               identifiants (Délivrance des malédictions : Malédiction, Maléfice)
 *     tempHpPool?: number                       §160 : autant de PV temporaires partagés à parts égales entre les cibles (Mot de pouvoir
 *                                               fortifiant : 120)
 *     standsWithReaction?: true | "moving"      §401 : une cible À terre peut se relever par sa Réaction (Mot de pouvoir guérisseur) ; la
 *                                               question va à son joueur, sinon au MJ ; "moving" : seulement si sa Vitesse n'est pas 0
 *     revivesFull?: true                        §160 : la cible revient à son maximum de PV (Résurrection, Résurrection suprême)
 *     noActions?: <id d'effet>                    §158 : le porteur de cet effet de l'item n'a ni action ni action Bonus (Nuage nauséabond)
 *     oneThingPerTurn?: <id d'effet>              Hébétement : le porteur de cet effet de l'item ne fait à son tour qu'une chose —
 *                                               se déplacer, une action ou une action Bonus (core/turn/one-thing.mjs)
 *     noDash?: <effect id>                      Arcana family 3: the bearer of this effect of the item can't take the Dash action
 *                                               (a forceable refusal of the activities that take it, and of `takeBasicAction`;
 *                                               Uncertain Footing)
 *     limitedAction?: <id d'effet>                §157 : le porteur de cet effet de l'item a, à chacun de ses tours, une action limitée (Hâte :
 *                                               une seule attaque d'arme, Foncer, Se désengager ou Se cacher) — core/turn/turn.mjs
 *     saveDisadvantageFor?: string[]            §157 : les cibles de ces types de créature font la sauvegarde de l'item avec le Désavantage
 *                                               (Fracassement : « construct »)
 *     saveDisadvantageAgainst?: { subtypes }    le porteur de l'objet (équipé, harmonisé s'il l'exige) fait avec le Désavantage les
 *                                               sauvegardes qu'impose une créature de ces sous-types (Armure démoniaque)
 *     spellSaveDisadvantage?: <effect id>       the bearer of this effect of the item makes its saving throws against the spells of
 *                                               the creature that placed it with Disadvantage, as long as it lasts (Focused Strike)
 *     halfOnMiss?: true                         §157 : l'attaque de l'item ratée inflige la moitié de ses dégâts, sans effet (Flèche acide de
 *                                               Melf : « sur un échec, la moitié des dégâts initiaux seulement ») — comme le Sort mineur appuyé
 *     potentCantrip?: true                      Sort mineur appuyé (§28) : un tour de magie à dégâts du porteur, raté ou sauvegardé, fait
 *                                               la moitié des dégâts, sans effet
 *     sculptSpells?: true | { school?, count?, self?, area?, features?, bonded? }
 *                                               Façonneur de sorts (§28) : dans un sort d'Évocation à sauvegarde du porteur, jusqu'à
 *                                               1 + son niveau alliés réussissent d'office et ne subissent rien. Arcana lot 9 (F14), the
 *                                               object form: `school` (null: any), a fixed `count`, `self` (the caster too), `area`
 *                                               (only with a template), `features` (a feature's or item's activity too), `bonded`
 *                                               (only the wearer of an item of the same identifier, one use spent on each) — core/characters/sculpt.mjs
 *     givesInspiration?: { activity, self? }    Arcana lot 9 (F15): using that activity gives Heroic Inspiration to its targets (`self`:
 *                                               to the user, the targets ignored)
 *     supremeHealing?: true                     le porteur soigne au maximum des dés avec un sort ou une Conduit divin (§27)
 *     stabilizes?: true                         utiliser l'item stabilise la cible à 0 PV, sans test (trousse de soins, §50)
 *     carriedLight?: { bright, dim, units, angle?, animation?, burn?, fuel?, sunlight?, hands?: false, worn?: true }
 *                                               une source de lumière que l'on porte (§52 : lampe, lanternes, torche, bougie) —
 *                                               son activité utilitaire l'allume ou l'éteint ; `angle` : un cône (lanterne sourde) ;
 *                                               `sunlight` (Core#289): its light is sunlight, as `light.sunlight` (Sun Blade)
 *     kindles?: true                            l'item allume ou éteint une source portée, au choix (boîte à amadou, §52)
 *     scatter?: true                            §187 : un objet qu'on répand au sol (chausse-trapes, billes) — sa zone dure sans durée,
 *                                               n'agit pas à la pose, arrête qui y entre sur sa première case et se ramasse hors combat
 *     flammable?: { damage, type, rounds, seconds, on, ground?, frees? }
 *                                               §188 : la zone de l'item s'embrase (dégâts de feu reçus dedans, zone de feu posée dessus,
 *                                               flamme portée au contact) et brûle `rounds` rounds — jusqu'à la fin du même tour — ou
 *                                               `seconds` hors combat : `damage` de `type` aux moments `on`, une fois par tour, puis elle
 *                                               disparaît ; `ground` : la zone reste au sol jusque-là (Huile, sans durée) ; `frees` : l'état
 *                                               qu'elle posait tombe avec elle (Toile d'araignée)
 *     climbsCeilings?: true                     §194 : l'item (ou l'effet qu'il a posé) donne la marche au plafond
 *     grantsSpeeds?: { <vitesse>: "walk" | number }
 *                                               §195 : le porteur a cette vitesse (« égale à votre Vitesse » : "walk"), par un effet que
 *                                               le MJ actif tient sur l'acteur tant que l'item y est — les données n'en ont pas (Athlète)
 *     climbsOnTurn?: true                       §195 : « Courir sur le mur » — surfaces verticales pendant son tour, sans test, sans
 *                                               armure ni bouclier ; il tombe s'il finit son tour au mur (Mouvement acrobatique)
 *     slippery?: true                           §195 : la zone de l'item est une surface glissante (Graisse, Huile)
 *     notOnSlippery?: true                      §195 : l'item ne donne pas la marche au plafond sur une surface glissante (Pantoufles)
 *     discipleOfLife?: true                    un sort de soin lancé par un emplacement rend 2 + le niveau de l'emplacement de plus à
 *                                               chaque créature soignée (§27)
 *     blessedHealer?: true                      le même sort, s'il soigne une autre créature, rend 2 + le niveau au lanceur (§27)
 *     targets?: { types?, unaffectedIf? }       qui l'action peut affecter (§16.8) : `types` = types de créature permis
 *                                               (« un Humanoïde ») ; `unaffectedIf` = condition (faits du moment, la
 *                                               cible en `target`) qui la laisse hors d'atteinte (Sommeil : immunité
 *                                               à l'Épuisement) — ni sauvegarde, ni dégâts, ni effet
 *     spellTargets?: { <id d'activité « cast »>: { types?, unaffectedIf? } }
 *                                               ce que l'item dit des cibles du sort que cette activité lance (Anneau d'influence
 *                                               animale : « Terreur (n'affecte que les Bêtes) ») — s'ajoute à `targets` du sort
 *   }
 *
 * Les ÉTAPES d'une déclaration (SPEC §16, une brique chacune) :
 *   { type: "use", target?: "source", activity? }        réaction : proposer l'activité de réaction
 *   { type: "replay", activity? }                        zone qui dure : rejouer l'activité (ou une sœur, par id)
 *   { type: "damage", formula, damageType }              dégâts bonus ; damageType "weapon" = celui de l'arme
 *   { type: "damage", to: "source", formula?, damageType?, activity? }
 *                                                        riposte (§16.9, B9 : moment isHit) : l'attaquant subit ces
 *                                                        dégâts — une formule et son type, ou l'activité de dégâts
 *                                                        de l'item (id), au niveau où le sort a été lancé
 *   { type: "damage", to: "source", same: true | "resisted", damageType? }
 *                                                        §499 (B19) : riposte du même montant — au seul moment isDamaged,
 *                                                        `via: "effect"` : l'auteur des dégâts subis (noté à l'application)
 *                                                        en subit autant, par type (ou sous `damageType`) ; "resisted" : les
 *                                                        seules parts que le porteur a réduites de moitié. Les faits
 *                                                        `activity.*` et `damage.hasType` du moment isDamaged d'un effet porté
 *                                                        lisent l'activité et les types de ces dégâts
 *   { type: "save", to: "source", activity }             §86, riposte par une sauvegarde (moment isHit) : l'attaquant fait
 *                                                        la sauvegarde de cette activité de l'item, ses effets s'il la
 *                                                        rate (Aura sacrée : Aveuglé)
 *   { type: "move", mode: "push"|"pull"|"choose", distance, units }   déplacement forcé de la cible (moments hit, failedSave) ;
 *                                                             `choose` (#172): the author picks push or pull, up to that distance ;
 *                                                        `distance` : un nombre, ou une formule lue sur la source
 *                                                        (« 5 + 5 * @flags.dnd5e.summon.mod », Main puissante) ;
 *                                                        `follow: true` : la source suit la cible (même décalage)
 *   { type: "move", mode: "random", distance, units, directions?, ifBlocked?, minSpeed? }
 *                                                        §497 : dans une direction tirée au dé (1dN visible, N = nombre de
 *                                                        `directions` parmi n, ne, e, se, s, sw, w, nw ; les huit par défaut),
 *                                                        sans attaque d'opportunité (Infestation) ; `ifBlocked: "stay"` : rien
 *                                                        si la distance entière n'est pas libre (par défaut `stop` : aussi loin
 *                                                        que possible) ; `minSpeed` (en `units`) : rien si la Vitesse de la
 *                                                        cible est plus faible
 *   { type: "status", status }                           état natif posé sur la cible (moments hit, failedSave)
 *   { type: "breakConcentration" }                       §91 : la concentration de la cible est rompue (moments hit, failedSave ;
 *                                                        Tremblement de terre)
 *   { type: "mark", mark, label, seconds? }              §54 : une marque posée sur la cible (moments hit, failedSave) — un
 *                                                        effet nommé (`label` : clé de traduction), rattaché à l'item, de
 *                                                        `seconds` secondes (Huile : « couverte d'huile », 1 minute)
 *   { type: "resave", …, tally: { successes, failures, status?, replaces?, effect? } }
 *                                                        §43.1 : compteur — l'effet ne tombe qu'à `successes` réussites ; à
 *                                                        `failures` échecs plus aucune sauvegarde n'est rejouée, l'effet reste
 *                                                        et reçoit l'état `status` (Pétrification : « petrified »)
 *                                                        ; `replaces` : l'état que `status` remplace (#349, « Petrified instead
 *                                                        of the Restrained condition »)
 *                                                        ; `effect` : an item effect (needs `status`, not with `replaces`) placed on the
 *                                                        bearer at the failure threshold through the ordinary application path (its own
 *                                                        duration, immunities, origin) while the counted effect ends; a bearer immune to
 *                                                        `status` gets nothing placed and the counted effect still ends (two-stage breaths)
 *   { type: "resave", …, stages: [{ effect?, status? }, …], onSuccess?: "down"|"end", critEnds?: true }
 *                                                        §495 : échelle d'états — chaque échec monte d'un palier (un effet de
 *                                                        l'item `effect`, posé à part et retiré avec l'effet, et/ou un état
 *                                                        `status` ajouté à l'effet) ; chaque réussite redescend d'un palier et,
 *                                                        au palier 0, l'effet tombe (`onSuccess: "end"` : il tombe d'un coup) ;
 *                                                        `critEnds` : un 20 naturel le fait tomber
 *   { type: "resave", keep?, onFail?, unlessSeesOrigin?, advantage? } la créature rejoue la sauvegarde ; réussie, l'effet tombe (`keep:
 *                                                        true` : il reste) ; `onFail: "dodge"` : ratée, elle prend l'action
 *                                                        Esquiver (§37, Malédiction : « Cursed Actions ») ;
 *                                                        `unlessSeesOrigin: true` : seulement si elle ne voit pas le lanceur
 *                                                        (Terreur : « termine son tour sans ligne de vue sur vous », §42.2) ;
 *                                                        `ifCompelled: true` : seulement après la marche imposée (§403, Compulsion)
 *                                                        `exhaustion: n` (1–6): each failed save also adds n levels of
 *                                                        Exhaustion to the bearer (Arcana, Vision of Elapsing Eons)
 *                                                        (moments startOfTurn, endOfTurn, isDamaged, avec `via: "effect"`)
 *   { type: "resave", own: "choose", advantage? }        §485 : réaction de l'item (pas de `via`, avec son étape `use`, moment
 *                                                        enemyTurnEnd seul) — le réacteur rejoue la sauvegarde d'un effet qu'il
 *                                                        porte, choisi par son joueur (Indomptable) ; à conditionner par
 *                                                        { "self.hasSavableEffect": true }
 *   { type: "consume", side: "target"|"source" }         la marque tombe au premier jet d'attaque qu'elle concerne (§16.12,
 *                                                        B10) : `target` = celle que porte la cible (Rayon traçant : « la
 *                                                        prochaine attaque contre elle ») ; `source` = celle que porte
 *                                                        l'attaquant (Moquerie cruelle : « sa prochaine attaque ») —
 *                                                        moment preAttackRoll, `via: "effect"`
 *   { type: "uncrit" }                                   avec une réaction `use` (isHit, allyIsHit) : si elle est prise, un coup
 *                                                        critique n'est plus qu'un coup (Sentinelle au seuil de la mort, §19.9)
 *   { type: "reroll" }                                   §489 : avec une réaction `use` (isHit, allyIsHit) : si elle est prise,
 *                                                        l'attaquant relance son jet d'attaque et garde le nouveau — le
 *                                                        coup est rejugé (Parade d'un monstre) ; « sans effet contre un
 *                                                        coup critique » : { "hit.critical": false }. La riposte sur un
 *                                                        échec critique du nouveau jet : isMissed, `free`, faits
 *                                                        { "attack.rerolled": true, "attack.fumble": true }
 *   { type: "reroll", keep: "lower" }                    Arcana lot 9: the lower of the two rolls stands (Defensive Divination, allyIsHit)
 *   { type: "use", …, free: true }                       §489 : l'utilisation ne coûte rien au budget (la riposte qui fait
 *                                                        partie d'une réaction déjà prise)
 *   { type: "endCondition" }                             avec une réaction `use` au moment gainsCondition : si elle est
 *                                                        prise, l'état subi cesse (§19.8)
 *   { type: "reduce", formula }                          Arcana lot 9 (6b), takesDamage only: the bearer's Reaction rolls the
 *                                                        formula (its own roll data) and takes it off the damage of the
 *                                                        declaration's `damageTypes`, before application (Heat Tolerant)
 *   { type: "halve" }                                    avec une réaction `use` au moment isHit : si elle est prise, la
 *                                                        cible ne subit que la moitié des dégâts de l'attaque (§16.11,
 *                                                        B14 : Esquive instinctive)
 *   { type: "damage", to: "origin", formula?, damageType? }
 *                                                        le lanceur de l'effet porté subit des dégâts — sans formule, le
 *                                                        même montant que le porteur vient de subir (isDamaged, via: "effect" :
 *                                                        Lien protecteur, §16.11)
 *   { type: "damage", formula, damageType, onSave? }     à une issue (moments hit, failedSave) : la cible atteinte subit ces
 *                                                        dégâts, lancés par le moteur ; `onSave: "half"` (failedSave) : la
 *                                                        moitié sur une sauvegarde réussie, sinon rien (dégâts « en plus » des
 *                                                        sorts lancés par des créatures d'un module tiers)
 *   { type: "damage", to: "bearer", formula?, damageType?, activity? }
 *                                                        au tour du porteur d'un effet (startOfTurn, endOfTurn, via: "effect") :
 *                                                        il subit ces dégâts — une formule et son type, ou l'activité de dégâts
 *                                                        de l'item, au niveau de lancement (Flèche acide de Melf : « 2d4 dégâts
 *                                                        d'acide à la fin de son prochain tour »)
 *   { type: "damage", to: "self", formula?, damageType?, activity? }
 *                                                        §484 : au tour du porteur d'un TRAIT (startOfTurn, endOfTurn, sans via) : il
 *                                                        subit ces dégâts, quand `if` tient sur lui (`self.inSunlight` :
 *                                                        Hypersensibilité au soleil, 20 radiants au début de son tour au soleil)
 *   { type: "lift", height, units }                   §164 : à une issue (failedSave) — la cible monte à `height` d'élévation ; quand
 *                                                        la zone de l'item tombe, elle chute (1d6 contondants par 3 m, 20d6 au plus, À terre)
 *   { type: "disarm" }                                   à une issue (failedSave) : la cible lâche son arme de corps à corps
 *                                                        maniée (dés-équipée) — un désarmement
 *   { type: "use", …, advantage: true }                  la réaction se joue avec l'Avantage (Riposte)
 *   `margin: { min?, max? }` sur une étape d'issue       seulement si la cible a raté de `min` ou plus (Chaîne : À terre à 5)
 *   { type: "remove" }                                   l'effet qui porte la déclaration tombe (§16, B8 : Sommeil,
 *                                                        Motif hypnotique cessent sur dégâts ; avec `via: "effect"`)
 *   { type: "remove", currentTurn: true }                #351: at endOfTurn, the effect ends with the very turn it was placed in
 *                                                        ("on the current turn": Steady Aim); without it, it waits for the next
 *   { type: "attackBonus", formula }                     ajoutée au jet d'attaque (« -1d4 » : Voile défensif, §16.46 ;
 *                                                        moment preAttackRoll)
 *   { type: "advantage" } · { type: "disadvantage" }     une raison d'avantage ou de désavantage à l'attaque
 *                                                        (moment preAttackRoll ; core/effects/conditions.mjs, `declared`)
 *                                                        Arcana lot 9: also with a `use` reaction before an attack roll
 *                                                        (enemyAttacks, allyAttacks, attacks: the attacker's own window — Trip) or
 *                                                        before a saving throw (allySaves, enemySaves: Prescient Intervention), given
 *                                                        to that roll
 *   { type: "interpose" }                                avec une réaction `use` au moment allyIsDamaged : le réacteur prend les dégâts
 *                                                        à la place de la créature (§78, Interposition d'un garou ; les effets restent à elle)
 *   { type: "redirect" }                                 §375 : avec une réaction `use` au moment isMissed : l'attaquant refait la même
 *                                                        attaque, gratuite, contre une créature que le réacteur agrippe (Bouclier de
 *                                                        chair) ; proposée seulement s'il en agrippe une
 *   { type: "cancelForSelf", ifSourceFails? }          §493 (B13) : avec une réaction `use` au moment inArea : les dégâts de la zone
 *                                                        ne sont pas appliqués au réacteur (lui seul ; les autres créatures de la zone
 *                                                        les subissent) ; `ifSourceFails: true` — seulement si l'auteur rate la
 *                                                        sauvegarde de l'activité de réaction, qui doit viser la source (`target:
 *                                                        "source"` : Bouclier d'insectes, DD de la créature, Int / Sag / Cha au choix)
 *   { type: "absorb" }                                   avec une réaction `use` au moment allyIsDamaged : la réserve du réacteur (clé
 *                                                        `absorb`, Égide arcanique) prend les dégâts de la créature (§38, Égide projetée)
 *   { type: "use", target: "self", activity }          §72 : la réaction vise le réacteur lui-même (Protection contre la mort
 *                                                        lancée par le Bracelet de charme) ; plusieurs `use` d'un même item :
 *                                                        un bouton par activité, nommé d'après elle
 *   { type: "use", acBonus: 5 }                          Core#452 (moment isHit): the AC this reaction gives until its bearer's next
 *                                                        turn (Shield; the effect itself comes from the activity). Its button says
 *                                                        whether the hit will miss; when it will not, the default is not to react
 *   { type: "use", target: "source", approach: true }    la réaction rejoint d'abord la source : hors d'allonge, le réacteur
 *                                                        s'en approche jusqu'à sa vitesse, sans attaque d'opportunité (§67,
 *                                                        « se déplacer jusqu'à sa vitesse vers l'attaquant et l'attaquer »)
 *   { type: "use", …, consume: false }                  la réaction s'utilise sans rien consommer d'elle-même (la réserve paie)
 *   { type: "bonus", formula }                           avec une réaction `use` avant le jet d'attaque d'un allié (allyAttacks) :
 *                                                        le dé, lancé en clair, ajouté au jet (Présage cosmique, Fortune)
 *   { type: "retarget", within, units }                 Arcana lot 8 (F12): with a `use` at the attackMisses moment — the same attack again,
 *                                                        free, against another creature the attacker sees within `within` of the one missed
 *                                                        (Curving Shot). A `use` step may carry `cost: "bonus"|"action"` (paid with that
 *                                                        instead of the Reaction)
 *   { type: "withdraw", fraction }                     Arcana family 4: with a `use` at the isMissed moment — the reactor moves away
 *                                                        from the source, up to `fraction` of its Speed, without provoking Opportunity
 *                                                        Attacks (as far as it can, the engine's path; Masterful Shots: 0.5)
 *   { type: "strike", attack: "ranged"|"melee" }       Arcana family 4: with a `use` at the isMissed moment, after `withdraw` — a free
 *                                                        attack with a held weapon of that kind against the source, if the source is
 *                                                        within the weapon's range (long range included) (Masterful Shots)
 *   { type: "miss", ifSourceFails: true }               Arcana family 4: the attack misses only if the attacker fails the saving
 *                                                        throw of the reaction's activity (a `use` with target: "source")
 *   { type: "deflect" }                                  Arcana family 4: with a `miss` at the isHit moment — the attack made to miss
 *                                                        lands on another creature within its range (not the attacker, not the
 *                                                        reactor), with the same natural d20; several: the reactor chooses; none:
 *                                                        the attack is lost (Instinctive Charm)
 *   { type: "crit" }                                     Arcana family 5: alone in a `preDamageRoll` declaration with `ask` — the author
 *                                                        chooses, in the window before its damage roll (one target), to turn the hit
 *                                                        into a Critical Hit; `ask.uses` is spent with that choice (Namer's Needle).
 *                                                        Not offered on a hit already critical, nor on a target that can't be
 *                                                        critically hit
 *   { type: "drainSlot" }                                Arcana lot 9 (6c): outcome step (hit, failedSave, savedSave) — the target's
 *                                                        highest-level unexpended spell slot (a Pact Magic slot at its level, after
 *                                                        a spell slot of the same level) is expended (Taisus, Brain Drain)
 *   { type: "explode", activity }                        Arcana lot 9 (6c): `seesDrop` only, without via — the creature that dropped
 *                                                        explodes: the item's activity on every creature within its template's
 *                                                        radius of it (not it), `@scaling` its unexpended Hit Point Dice; with a
 *                                                        `use` step first (a cost), or alone (`free`, or paid with the Reaction).
 *                                                        Death's Master
 *   { type: "ward", activity? }                          l'attaquant doit réussir la sauvegarde de l'item (activité
 *                                                        sœur par id, sinon la première de sauvegarde) ou perd son
 *                                                        attaque (moment isAttacked, avec `via: "effect"`)
 *
 * Fonctions pures, aucune dépendance à Foundry.
 */

export * from "./enums.mjs";
export { validateEntry, validateTable, validateSources, validateAliases, aliasConflicts } from "./entry.mjs";
export { SELECTOR_HEADS, SELECTOR_TYPES, isSelector, parseSelector, hasSelectors, resolveEntry, resolveSelector, locateSelector, selectorName, shapeSignature } from "./selectors.mjs";
export { applyRoles, validateRoles } from "./roles.mjs";
export { mergeEntries } from "./merge.mjs";
