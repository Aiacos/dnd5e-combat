/**
 * The content schema (SPEC §13, S4): what an item can declare to the engine, wherever it
 * comes from — content shipped with the module, world overlay, flag of the item — and how these
 * layers combine. Validation here, not in Foundry: a wrong entry is refused on
 * write (runtime/content/content.mjs) and ignored on read, never half applied.
 *
 * An ENTRY, keyed by dnd5e identifier:
 *   {
 *     triggers?: [{ on, if?, do, via? }]        declarations of the registry (core/engine/triggers.mjs); `via: "effect"`:
 *                                               carried by the effects that the item applies (repeated save); #291 (§569):
 *                                               `oncePerCast: true` on a `preDamageRoll` bonus — one damage roll per cast ;
 *                                               Core#358 (DAM-11): `oneTarget: true` on a `preDamageRoll` bonus (with `ask`) — the
 *                                               part goes to one target only, picked in the window, else the first that justifies
 *                                               it ; Arcana lot 9 (6b, core/summons/summon-source.mjs):
 *                                               `reactor: "familiar" | "summon"` (+ `summonedBy?: <item identifier(s)>`) — a
 *                                               creature the item's actor summoned reacts with the item's "use" activity (its
 *                                               Reaction spent, the item's actor pays; Warlike Familiar); moment `takesDamage` +
 *                                               `damageTypes?: [types]` — the creature itself before damage it takes, `reduce` by a
 *                                               "use" or a `formula` rolled from its own data (Heat Tolerant) ; Heroes of Faerun F5: `passive: true`
 *                                               (+ `oncePerTurn: true`) on takesDamage — the `reduce` formula is taken off with
 *                                               no window and no Reaction, before the window (Spellfire Spark, runtime/damage/passive-reductions.mjs)
 *     aura?: { radius?, units?, affects?, includeSelf?, effect?, radiusFormula?, changes?, types?, whileActive?, pair? }   (`pair: true`, Faerun F8: only a non-Incapacitated ally gets it; the bearer's copy holds only while one does)
 *                                               `includeSelf`: does the bearer get a copy too? Written, it decides (#352,
 *                                               §659: `false` = allies only, never the bearer); left out, no — except for an
 *                                               `ally` aura whose effect an activity of the item names (an activity effect,
 *                                               never transferred to the bearer by dnd5e): then yes (core/areas/aura.mjs) ;
 *                                               `changes`: the changes of the copy, in place of the item's effect
 *                                               (effect absent, empty or wrong in the Monster Manual, §18.12) — the copy then
 *                                               carries no condition; `types`: only these creature types;
 *                                               Arcana lot 9 (6b): `carrier: "familiar" | "summon"` (+ `summonedBy?`) — centred
 *                                               on that summon of the item's actor, `affects: "summoner"` then the actor,
 *                                               `ally` / `enemy` judged from the actor's side, not the summon's token (#359);
 *                                               `within?: { distance, units }` — off while the summon is farther from its
 *                                               summoner; `copiesResistances: true` — the copy carries the summon's damage
 *                                               Resistances (Vestige Power); `healingDiceMin: n` — "heal" dice rolled under n count
 *                                               n (Soothing Familiar)
 *     onHit?: { save: <activity id> | "sole" }   attack that imposes a save (adapter/engine/usage.mjs); `"sole"`: the only
 *                                               save of the item, when its id is not fixed (activity added by an
 *                                               enchantment: Sword of Wounding)
 *     choice?: { effects: "one", prompt?, pool? }  EXCLUSIVE effects: the author chooses one (Hex); `pool`:
 *                                               { <activity id>: [effect ids of the item] } — effects of the item
 *                                               that an activity offers without linking them (§37, Bestow Curse: "Curse
 *                                               Ability" and its six abilities); K3 (§324): `roll: true` — rolled on a die,
 *                                               one face per effect, in the order of `order` ("Chaos Blade": 1d4);
 *                                               §504 (B24): `{ outcome: ["damage", "grapple"], grapple?: { escapeDc } }` — on an
 *                                               attack that hits, the author chooses the damage, or a grapple in its place (no
 *                                               damage, Grappled at the stated escape DC); `choice` in advance on use: no question
 *     teleport?: { distance, units, activity? } the use teleports the user (§16.10, B11): the destination is
 *                                               chosen at once, at most `distance` away — for an item without a dnd5e
 *                                               "teleport" activity (the whole PHB: Misty Step is a utility there);
 *                                               §461: without `distance` or `units`, the range of `activity` (as a length)
 *                                               makes the distance (monster features, read in their text);
 *                                               `then`: id of an activity of the item used on arrival (§67 quater);
 *                                               `passengers: { count, within?, units? }` (§264): up to `count` non-hostile
 *                                               creatures within `within` (5 ft) leave with it, placed next to it (Dimension Door);
 *                                               §884: `rider: true` — who shares its space goes too, unasked, and stays on it (a
 *                                               steed); `grappled: true` — a creature it grapples, asked, the grapple holds;
 *                                               `mover: { within, units, subtype? }` (§884): the user or a willing creature within
 *                                               `within` teleports — asked, the user first ("itself or a willing demon");
 *                                               `targets: { count, within, units }` (§884): the activity affects creatures chosen after
 *                                               the jump, near the new space (Fey Step, Mirthful) — no aim before the use;
 *                                               `maxLight: "dim"|"dark"` (§367): departure and arrival no more lit than that
 *                                               (Shadow Step);
 *                                               `area: "left"` (§462): the activity's area is placed automatically around the space
 *                                               left, before the jump, and does not catch its author ("Deathly Teleport");
 *                                               `"arrival"` (§463): around it, once arrived ("Radiant Teleport");
 *                                               `{ near, units }` (§884): placed with the mouse once arrived, at most `near` from
 *                                               the new space (Fey Step, Tricksy);
 *                                               `after: "attack"` (§464): offered once the attack is judged, hit or
 *                                               missed, not on use (Claws of the Yugoloth Spirit);
 *                                               `destination: { near, within, units, trigger? }` (§465): the arrival within
 *                                               `within` of a seen creature (`trigger`: the designated target first;
 *                                               "Pursuit", "Waking Dream") or of a plant (`"plant"`, reminder to the GM;
 *                                               Tree Stride); without distance or range, near a creature is enough
 *     lineDash?: { reach, units, activity? }    straight-line rush (§57): on use, the arrival
 *                                               cell is chosen (up to the Speed, unoccupied, in sight, in a straight line
 *                                               through creatures, without Opportunity Attacks); the activity (default: the one
 *                                               used) plays on each creature within `reach` of a space crossed — without a
 *                                               template (core/movement/dash.mjs)
 *     movable?: { distance, units, cost? }      the spell's area moves (§16.14, B18: Moonbeam, "a Magic action
 *                                               on your later turns, up to 18 m"): recasting the spell
 *                                               when its area is already there moves it to the clicked cell, at the price of
 *                                               the activation of the activity, without a slot; `cost: "none"` — at no
 *                                               cost, on one's turn, from the turn of the placement (the area follows the
 *                                               caster's movement: Summon Celestial)
 *     summon?: { initiative: "after"|"own"|"none", pilot?, endsSpell?, untargeted?, chooseCount?, wakes? }
 *                                               §385: `untargeted` — accepted, without effect: since §394 a summon is aimed
 *                                               only on request (`targetedSummon`); `chooseCount` — "up to N" creatures:
 *                                               the caster chooses how many ; `wakes: true` (Heroes of Faerun F3) — the creature arrives awake
 *                                               in the "Choose the form" window (with the level), N depending on the spell's level:
 *                                               true = the `count` of the profile, or a formula (§387, Animate Dead).
 *                                               the summoned creatures enter combat (§16.13, B12): `after` =
 *                                               "shares your Initiative and takes its turn right after yours" (Summon X);
 *                                               `own` = "rolls its own Initiative" (Find Familiar); `none` =
 *                                               does not enter combat (Arcane Eye, Dancing Lights: they do not act).
 *                                               `replaces: true` (§230): a new summon dismisses the previous ones of the same
 *                                               item (Find Steed: "the steed is replaced by the new one");
 *                                               `minLevels: { <activité>: n }` (§230): this activity can only be cast from
 *                                               spell level n — its free casting (at the base level) is not one.
 *                                               O8f (§349) `hostile: true`: the creature is hostile to all ("The Skull", "Scroll
 *                                               of Titan Summoning") — Hostile token, no owning player nor pilot.
 *                                               §305 `vanishesWithCaster: true`: it disappears when its caster dies (Find
 *                                               Steed, Primal Companion); `endsOnLongRest: true`: it leaves on the Long Rest of
 *                                               its caster (Wild Companion).
 *                                               `familiar: true` (§107): a familiar — basic actions except the attack, vision
 *                                               enabled, its master can dismiss it into its pocket dimension and recall it.
 *                                               `pilot: { cost, distance, units, onCast? }` (§16.15, B19): an object that
 *                                               the caster commands on its turn (Spiritual Weapon) — a command costs `cost`,
 *                                               opens a move of `distance` and `uses` uses (1); F5: `moveCost` pays the
 *                                               move separately, `moveWith: "caster"` if the caster has moved; `onCast`: "use" | "command", the
 *                                               command offered on the turn of the cast; `occupies: false`: the object
 *                                               does not occupy its space (Bigby's Hand); `shared: true`: one command
 *                                               holds for all the objects of the spell ("move the lights");
 *                                               `cluster: { distance, units }`: each stays within this distance of another;
 *                                               `leash: true`: an object that leaves the spell's range disappears;
 *                                               `bonusWith: <identifier>`: a command costs a Bonus Action while the
 *                                               caster carries that item and has one left, `cost` otherwise;
 *                                               `tether: { distance, units }`: it only moves within this distance of the
 *                                               caster (Invoke Duplicity: 36 m).
 *                                               `flies: { speed, altitude, units }`: the creature hovers, placed `altitude`
 *                                               above the ground with that Fly Speed (Mage Hand: a floating hand)
 *                                               `lasts: { value, units }`: the creature disappears after this duration
 *                                               of world time (formula on the item's data; Wild Companion).
 *                                               And, for the summon: `mimic: true` (the token takes the caster's image),
 *                                               `endsIfIncapacitated: true` (it ends if the caster is Incapacitated),
 *                                               `castFrom: true` (the caster casts its spells from its cell: the range
 *                                               is measured from either). `endsSpell: true`: removing
 *                                               the object ends the spell's concentration; `endsAtZero: true`:
 *                                               the object at 0 HP too; `vanishesAtZero: true`: the creature
 *                                               disappears at 0 HP, the spell goes on (§259: summoning spells
 *                                               of the PHB 2024); `vanishesAfterDamage: n`: it disappears when
 *                                               its pulses have dealt n damage in total (Guardian of Faith).
 *                                               `pulse: { item, radius, units }`: a creature
 *                                               that ends its turn within `radius` of the object takes the activity of its
 *                                               item `item` (identifier; Flaming Sphere: "flames"); `on`: the
 *                                               moments (turnEnd by default; enter: a creature comes within range; turnStart:
 *                                               it starts its turn within range;
 *                                               casterTurnStart: at the start of the caster's turn, against ONE enemy within range
 *                                               (§159); moves: the object comes within range of it; `stopsOnContact` (§403): it
 *                                               then stops for the turn, Flaming Sphere), once per turn and per
 *                                               creature; `affects: "enemy"`: only the caster's enemies;
 *                                               `seenBy: "caster"`: only a creature that the caster sees (§368)
 *     burst?: { activity, radius, units, from?, affects?, excludesOrigin?, fallenDisadvantage? }
 *                                               after the attack roll, hit or missed, the engine plays the sister activity
 *                                               `activity` on the target and each creature within `radius` of it (§16.19:
 *                                               the explosion of Ice Knife); `from`: after those activities
 *                                               (ids), and on a target that took damage (Heat Metal, §16.21) — or that was
 *                                               healed, after healing (C12-b: "Life Shock"); `affects: "enemy"`: the caster's
 *                                               enemies only, the target excluded. Arcana lot 9 (Detonate): `excludesOrigin:
 *                                               true` — the creature the burst starts from is not caught; `fallenDisadvantage:
 *                                               true` (with `from`) — the creatures caught save with Disadvantage when the
 *                                               activity dropped that creature to 0 Hit Points
 *     recast?: true                             recasting the spell while its concentration holds reuses it, without a
 *                                               slot or new concentration (Call Lightning, §16.21)
 *     obscures?: true | { fromPulse }           the area placed by the item is Heavily Obscured (Fog Cloud, §16.24) —
 *                                               `fromPulse`: from this replay of `casterPulse` on (Storm of Vengeance):
 *                                               sight does not pass through it; Blindsight and Tremorsense do
 *                                               (§14.1, adapter/vision/vision.mjs)
 *     silences?: true                           the area placed by the item makes silence (Silence, issue #42): no sound is
 *                                               born in it or passes through it — one hears neither what is inside, nor through it
 *                                               (adapter/vision/hearing.mjs)
 *     usageLimits?: { <activity id>: { oncePerTurn?, whenEmpty?, lowestSlot?, noDialog?, cost?, unmoved?, whileEffect?,
 *       unlessEffect?,
 *                                               automatic?, light?, movement? } }
 *                                               use limits that dnd5e does not control (§16.40, core/turn/limits.mjs):
 *                                               once on each of your turns; only if the item `whenEmpty` has no use
 *                                               left; `lowestSlot`: the lowest slot, without a window;
 *                                               `noDialog`: without dnd5e's window; `cost`: the cost of the 2024 rule ("free":
 *                                               none, §298: Sacred Weapon)
 *                                               when dnd5e's data says otherwise ("Flames": Bonus Action)
 *                                               (Wild Resurgence); `unmoved`: only without having moved this turn (Steady
 *                                               Aim, §20); `whileEffect` (§486): only under the effect of an item of this
 *                                               identifier, or of an effect of this id (a list = one of them), forceable
 *                                               refusal otherwise; `unlessEffect`: only outside these effects; `automatic`: the
 *                                               engine already plays this activity by itself, using it by hand is refused
 *                                               (forceable). An activity added by an enchantment (randomly drawn id) is
 *                                               read under the id of the original activity (adapter/turn/limits.mjs,
 *                                               `riderOriginId`); `light`: ["dim", "dark"]… — only in one of these lights (One with
 *                                               Shadows); Arcana lot 7 (F6): `movement: { distance, units }` —
 *                                               in combat, the use costs that much of the turn's movement (Portal Jumper: 15 ft),
 *                                               refused (forceable) when less is left
 *     effectsExpire?: "longRest"|"shortRest"    the effects that the item applies end on this rest of the bearer (dnd5e's
 *                                               native expiry, `duration.expiry`) — Prayer of Healing, §16.38
 *     revealsInvisible?: true                   the bearer of an effect of the item "can't benefit from the Invisible
 *                                               condition" (Starry Wisp, Faerie Fire, §16.36): the simulated
 *                                               vision and the flat condition judge it as if it were not
 *     light?: { on, effect?, bright?, dim?, units?, darkness?, dispels?, carried?, single?, color?, animation?, activity?, sunlight? }
 *                                               light or darkness of the spell (§16.31, core/vision/light.mjs). `on`: "area" = a
 *                                               source on the placed area, which follows it and leaves with it (`darkness: true`:
 *                                               magical darkness of the area's radius, which blocks sight like fog,
 *                                               except Truesight and Devil's Sight; `dispels: n`: dispels the
 *                                               darkness of level ≤ n that it covers); "effect" = the item's effects (`effect`: this one only)
 *                                               make their bearer shine; "summon" = the summoned object carries its light,
 *                                               `carried`: at cast time, the player chooses "on the ground" or "on me" (the
 *                                               caster shines) and the colour (§16.35);
 *                                               "wall" (§170) = a row of sources on each side of a wall laid by
 *                                               points (Wall of Fire), which are born, follow and leave with it;
 *                                               "caster" (§287) = on the activity `activity` (else any), the caster
 *                                               shines as long as its concentration lasts (Sunbeam); `darkness` +
 *                                               `dispels: n`: the darkness dispels the spell lights of level ≤ n
 *                                               that it covers (Darkness);
 *                                               `single`: recasting the spell puts out the previous one. Radii in Foundry's
 *                                               convention (`dim` = outer radius of the Dim Light).
 *                                               Core#289 `sunlight`: the light is sunlight (`self.inSunlight`, Sunlight
 *                                               Sensitivity, Vampire Weakness) — `"bright"`: only its Bright Light (Daylight:
 *                                               "The sunlight's area is Bright Light"), `true`: all of it (Sunbeam)
 *     saveAdvantage?: string[]                  the bearer of the item has Advantage on saves against an activity that
 *                                               applies one of these conditions (Fey Ancestry: `charmed`, §16.25);
 *                                               `"magic"`: against a spell or a magical effect (Magic Resistance, §18.9)
 *     saveIgnoresCover?: true                   the item's Dexterity save does not receive the target's cover bonus
 *                                               (Sacred Flame; core/attack/save-cover.mjs)
 *     attackIgnoresCover?: true | "half"        the item's attacks ignore Half Cover and Three-Quarters Cover of their target
 *                                               (`"half"`: Half Cover only); Total Cover stays. `rangedFeat.cover` holds for the
 *                                               bearer and all its attacks of a kind, this key for the item alone
 *     saveAutoSuccessAgainst?: ["magic"]        the bearer of the item automatically succeeds on its saves against a spell or a
 *                                               magical effect ("Greater Magic Resistance")
 *     spellAttacksMiss?: true                   the attack rolls of spells automatically miss the bearer of the item: it is out
 *                                               of reach of a spell with an attack roll ("Greater Magic Resistance")
 *     saveResist?: { activity, schools?, singleTarget? }
 *                                               the bearer of the item can turn into a success a failed save against a
 *                                               spell (of these schools; that targets only it), on the uses of this
 *                                               activity of the item — asked, never automatic (Staff of Charming)
 *     lowersSave?: { activity }                 Arcana family 3: when a creature the bearer sees succeeds on the first save of a
 *                                               spell the bearer cast, the bearer may use this activity (paid as its data says)
 *                                               and subtract its roll from that save, once per cast (Tenacious Spell;
 *                                               core/rolls/lowers-save.mjs)
 *     saveReflect?: { activity, schools?, singleTarget? }
 *                                               the same shape, for a successful save: the Reaction and 1 charge of the item
 *                                               turn the spell back on its caster, as if the bearer had cast it
 *     onFell?: { activity?, radius, units, whileEffect?, nearOnly? }
 *                                               when an enemy drops to 0 HP under the bearer's blows, or within `radius` of
 *                                               it, the activity (default: the item's first heal) plays (Dark One's
 *                                               Blessing, §16.25). Arcana lot 9 (6c, Spirit Lantern): `whileEffect` — only while
 *                                               the bearer carries that effect of the item; `nearOnly` — only within `radius`.
 *                                               Several items with `onFell` on one creature each play.
 *     bonusAttack?: { after, melee? }          after a weapon attack of the author that `after` ("critical": a Critical
 *                                               Hit; "felled": a target dropped to 0 HP) — in melee if
 *                                               `melee` —, the same weapon attacks again as a Bonus Action, on its turn
 *                                               (Great Weapon Master, "Hew", §16.26)
 *     reactiveSpell?: true                      the bearer can answer an Opportunity Attack trigger with a spell of one action
 *                                               that targets only the creature that is leaving (War Caster, §16.26)
 *     freeSomatic?: true                        the bearer performs Somatic components with weapons or a shield in hand (War
 *                                               Caster, §409: the free-hand check does not refuse it)
 *     weaponMaterial?: "weapon" | "melee" | "proficient"   #320: on a spell — its Material component is a weapon ("melee": a Melee
 *                                               one; §663 "proficient": one the caster is proficient with); the
 *                                               hand that holds such a weapon suffices for the Somatic component (Booming Blade,
 *                                               True Strike)
 *     weaponFocus?: { weapons, proficient?, class?, list? }   #320: on a feature — a held weapon is a Spellcasting Focus for its
 *                                               bearer: `weapons` "any" | "melee" | "standard" (Simple or Martial), `proficient`:
 *                                               only a weapon the bearer is proficient with, `class`: only for the spells of that
 *                                               class (Training in War and Song, Martial Training, Battle Ready); `list`
 *                                               (§665, with `class`): any spell on that class's spell list, whatever
 *                                               class it is cast as (Martial Training)
 *     projectiles?: { count, attack }           several projectiles per cast (§16.27) — `count`: formula (data of
 *                                               the scaled activity: `@item.level`, `@details.level`); `attack`:
 *                                               false = they hit automatically, split between the targets (Magic
 *                                               Missile); true = one attack per projectile, chained by the engine;
 *                                               `onePerTarget` (§403): never two on the same creature (Steel Wind Strike)
 *                                               (Scorching Ray, Eldritch Blast)
 *     chain?: { radius, units }                §286: the targets after the first must be within `radius` of it (Chain
 *                                               Lightning) — refused at aiming, flagged at the legality check
 *     leap?: { radius, units, max }             on a double on the damage dice of an attack that hits, the spell leaps
 *                                               to another target within `radius` of the last, never targeted by this
 *                                               cast, `max` times at most (formula: `@item.level`) — Chromatic Orb, §16.27
 *     duplicates?: true                         the item's effects on its bearer are duplicates (Mirror Image, §16.25):
 *                                               a hit that reaches it can hit a duplicate in its place
 *     healMax?: true                            a creature that bears an effect of the item regains the maximum of a heal
 *                                               (Beacon of Hope, §16.24)
 *     bolt?: { radius, units }                  the placed area (the item's template) is reduced to a circle of this radius around
 *                                               its centre, then removed after the resolution (Call Lightning, §16.21)
 *     casterPulse?: { at, by: [{ from, to?, activity, max?, use?, pay? }], ground?, away?, untilSpent? }
 *                                               §91: at the start (`at: "turnStart"`) or at the end (`"turnEnd"`) of the caster's
 *                                               turn, the lasting area replays a sister activity on what is inside — that of the
 *                                               entry whose [from, to] contains the number of the replay (1 = the first turn after
 *                                               placement: Storm of Vengeance, turns 2, 3, 4, 5–10); `max`: at most that many
 *                                               targets (the bolts: 6, the caster's enemies first); `use`: the activity is USED by
 *                                               the caster (its consumptions, without target or area: a counter); `ground`: only
 *                                               the creatures on the ground (Earthquake); `pay`: the activity's consumptions paid
 *                                               before the replay (a counter that its dice read); `away: { distance, units }`: the
 *                                               area first moves away from the caster; `untilSpent`: the spell ends when the item
 *                                               has no use left (Tsunami)
 *     atZero?: { activity, save?: { ability, dc }, whileEffect? }
 *                                               §95: dropped to 0 HP without being killed outright, the bearer can get back up —
 *                                               the activity USED (its consumptions set the HP: Necrotic Husk; or its heal, on it:
 *                                               "Lingering Wrath", Strength of the Grave), after the `save` succeeded (DC:
 *                                               formula, `@damage` = the damage taken); `whileEffect`: only if it bears an
 *                                               effect of the item of this identifier (transformed by "Wild Wrath")
 *     afterSneak?: { activity, radius, units }  §95: right after Sneak Attack damage on its turn, the activity (damage) on
 *                                               ANOTHER creature within `radius` of the first (Wails from the Grave)
 *     afterCast?: rule | rule[]                 Arcana Unleashed (F1): right after the bearer casts one of its own spells, the
 *                                               item's `activity` offered to its owner ("No" first; `ask: false`: played without
 *                                               asking), or one expended use regained (`regain: true`). Rule:
 *                                               `{ activity (or a list, on the caster: one chosen) | regain,
 *                                               ask?, target? (self | spellTarget | creature), creatureTypes?, scaling? ("slot": at
 *                                               the slot's level), healBonus? ("slot": the slot's level added to the activity's
 *                                               healing), school?, slot? (cast with a spell slot), minLevel?, castTime?
 *                                               (action | bonus | reaction), does? (heal | cure | summon: any of them), ownTurn? }`
 *                                               (Abjuration Adept, Undead Vitality, Instinctive Charm's recharge —
 *                                               core/spells/after-cast.mjs)
 *     afterRollBonus?: { item, activity }       Arcana Unleashed (F3): when the `rollBonus` of the bearer's item `item`
 *                                               (identifier) turns a failed roll into a success (DC known), this item's activity is
 *                                               offered (Indomitable Teleport after Indomitable —
 *                                               adapter/characters/inspiration.mjs)
 *     enchantmentSpent?: true                   Arcana (Prismatic Rune): an enchantment this item places on another item is spent
 *                                               by that item's use — removed once the use is settled
 *                                               (runtime/items/spent-enchantments.mjs)
 *     locksExhaustion?: true                    Arcana lot 8 (F8): a creature that carries an effect of this item gains no
 *                                               Exhaustion level (Iron Body); a raise is refused, with a notice
 *     exhaustionOnUse?: { item, by? }           Arcana lot 8 (F8): using an activity of the item `item` (identifier) removes `by`
 *                                               (1) Exhaustion levels if any; the Exhaustion the data makes it consume is not
 *                                               consumed (Grave Power on Arcane Recovery)
 *     temporaryExhaustion?: true | { max? }     Arcana lot 9 (6c): the Exhaustion an effect of this item gives never goes above
 *                                               `max` (1–6; a notice at the cap), and the levels it gave are taken back when the
 *                                               caster's concentration on the item ends (Waves of Exhaustion)
 *     hitDiceDamage?: { school?, max?, oncePerTurn?, damageType? }
 *                                               Arcana lot 9 (6c): before the damage roll of a spell the bearer casts (of
 *                                               `school`), up to `max` (2) unexpended Hit Point Dice of one size are offered, spent
 *                                               and added to the roll; `oncePerTurn` (Evocation Adept, Fueled Evocation —
 *                                               core/damage/hit-dice-damage.mjs)
 *     weaponDamage?: { activity, ammunition? }  Arcana lot 8 (F13): the activity's damage roll adds the damage of an equipped
 *                                               weapon (that fires ammunition, with `ammunition`) — a save replacing the attack
 *                                               roll (Piercing Shot, Seeking Shot)
 *     zoneGroup?: true                          Arcana lot 7 (F11): the areas one cast places (several templates, Grave Ground:
 *                                               four 10-foot squares) are one area — a creature is affected once per turn across
 *                                               them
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
 *                                               `activity` is used, without a question, on each creature placed (its healing
 *                                               rolled, its effects applied). Rule: `{ activity, school?, slot?, minLevel? }`,
 *                                               filters read on the summoning spell at the summon level (Durable Summons —
 *                                               core/summons/on-summon.mjs)
 *     searchBonus?: { formula?, advantage? }    §94: on the Search action (runtime/vision/search.mjs), a die added to the check
 *                                               (`formula`: "Watchers", 1d4) or Advantage (`advantage`: "Keen Eye" — one use of
 *                                               the item, spent only if the check finds someone)
 *     lifesteal?: { damageType?, fraction? }    §120: the author regains HP equal to a share (`fraction`, 1 by default; rounded
 *                                               down) of the damage of this type that the item deals (Vampiric Touch: half
 *                                               the Necrotic damage) — runtime/damage/lifesteal.mjs
 *     savageAttacker?: true  (also Faerun F8 B2: headlock, sturdyKnot, exploitOpening, familyFirst = true)  §129: once per turn, on a weapon's damage roll, its dice rolled twice, the
 *                                               better kept (Savage Attacker) — runtime/characters/feats.mjs
 *     initiativeSwap?: true                     §129: right after its Initiative roll, the creature can swap its Initiative with
 *                                               that of an ally in the combat (Alert) — runtime/rolls/roll-bonus.mjs
 *     healingRerolls?: true                     §129: on the healing dice of a spell of the creature, a 1 is rerolled once (Healer)
 *     effectWhile?: { <effect id>: { if: { armor?, notArmor?, oneHanded?, inCombat?, abilityAtLeast?, concentratingOn?, boosted? },
 *                                               changes? } }
 *                                               Arcana lot 5: `concentratingOn: [schools]` — concentrating on a spell of one of
 *                                               them ; `boosted: ability` — the item's Ability Score Improvement raised it
 *                                               (Conjuration Adept) §130: the item's transferred effect is active only if the
 *                                               condition holds for the bearer (Defense, Dueling…); `changes` rewrites the changes
 *                                               of the effect (broken data); without `if` (§295), only the changes are rewritten,
 *                                               the effect stays active or not as the player chooses —
 *                                               runtime/characters/effect-while.mjs
 *     rangedFeat?: { kind, cover?, closeCombat?, longRange?, offhandModifier?, spellRange? }
 *                                               §131: shooting feats — for a kind of attack (`kind`: "weapon" = ranged attack
 *                                               with a weapon, "crossbow" = crossbow, "spell" = a spell's attack roll): Half Cover
 *                                               and Three-Quarters Cover ignored, no Disadvantage next to an enemy or at long
 *                                               range, the modifier to the damage of the Light attack, the spell's range extended
 *                                               (`spellRange`) `cover: "half"`: only Half Cover is ignored (Wand of the War Mage)
 *     peerlessAim?: true                        §135: a missed attack hits instead, once until the next turn (Combat Prowess)
 *     fortifiedHealing?: true                   §135: + Con to the HP regained, once per turn (Boon of Fortitude)
 *     overwhelmingStrike?: true                 §135: on a critical, damage equal to the score of the ability increased by
 *                                               the item (Boon of Irresistible Offense)
 *     spellRecall?: true                        §135: 1d4 equal to the level of a slot 1–4: it is not expended (Boon of Spell
 *                                               Recall)
 *     lastStandHeal?: { activity }              §135: at 0 HP, 1 HP + half the maximum, on the uses of the activity (Last Stand)
 *     elementalAdept?: true                     §134: spells of the chosen type (flag of the item) — Resistance ignored, 1 → 2 on
 *                                               the dice
 *     ignoresResistance?: { types, from?, if? } §134: the damage of these types that the bearer deals ignores Resistance
 *                                               (Poisoner);
 *                                               §447 `from`: only that of these activities of the item, or of the spell they cast
 *                                               ("Touch of Death"); `if`: a condition on the author (`source`) and the activity
 *     rollDisadvantage?: { on, if? }            §484: the bearer makes these rolls (`on`: "check" — checks, skills and Initiative
 *                                               included —, "save") with Disadvantage when `if` holds on it (`self.inSunlight`)
 *     rollAdvantage?: { on, if?, uses?, proficient? }
 *                                               the same, with Advantage (Bloodied Frenzy: "while Bloodied, Advantage on saving
 *                                               throws", `self.hasStatus: "bloodied"`). Arcana lot 9: `uses` (activity id) — paid
 *                                               with one of its uses, offered (the roll's dialog preselects Advantage, the use is
 *                                               spent if the roll is made with it); `proficient: true` — a check with a skill or
 *                                               tool the bearer is proficient in (Helpful Friend, with `self.familiarNear`)
 *     fleeOnFailedSave?: true                   §147: failed save → the target flees the caster with its Reaction (Dissonant
 *                                               Whispers)
 *     ritualAdept?: {class: string}           §139: Ritual Adept — the Ritual spells of this spellbook, unprepared, as a Ritual out
 *                                               of combat
 *     slotRecovery?: {class: string, maxLevel?: number, activity?: id}
 *                                               §139: Arcane Recovery on a Short Rest (half the class level);
 *                                               `activity`: the activity of the item that counts the use, when
 *                                               the item has none itself (the Druid's Natural Recovery)
 *     reactiveStrike?: true                     §136: Reactive Strike (Polearm Master) against whoever enters the reach of the held
 *                                               polearm
 *     onApproach?: { activity, distance, units? }  Arcana family 2: when a hostile creature enters a space within `distance` of the
 *                                               bearer (`units`, feet by default), its move stops there and the bearer is offered
 *                                               `activity` of the item as a Reaction (its area posed on the bearer); worn and
 *                                               attuned items only (Dissuader, Repel)
 *     opportunityDisadvantage?: true | { whileEffect }  §134: Opportunity Attacks against the bearer have Disadvantage (Speedy);
 *                                               O9g (§362) `whileEffect`: while this effect that came from the item is on the
 *                                               bearer (Boots of Speed)
 *     quickStand?: { value, units }             §134: standing up costs this movement (at most half the Speed; Athlete)
 *     quickSearch?: true                        §134: the Search action is taken as a Bonus Action when it is free (Observant)
 *     haltOnReaction?: { effect }               §133: an attack made as a Reaction (Opportunity Attack) that hits applies this
 *                                               effect of the item to the target (Sentinel, Halt: Speed 0)
 *     spellDamageTypes?: { class?, types, from?, cost? }
 *                                               survey of the gaps: a spell of this class (§447: without a class, any spell) that
 *                                               deals damage can take one of these types, offered with its types
 *                                               as a choice before the roll (Psychic Spells); `from`: only a spell that
 *                                               deals one of these types; `cost`: the activity of the item that pays for the
 *                                               change, offered as long as there is enough left (Transmuted Spell)
 *     spellDamageRerolls?: { activity, count }  Empowered Spell: after the damage roll of a spell of the bearer, this activity
 *                                               (which pays) rerolls up to `count` dice (formula), the lowest; the new ones count
 *     turnStartHeal?: { activity, bloodied? }   Survivor: at the start of each of its turns, the bearer that has at least 1 HP
 *                                               (and, with `bloodied`, half its HP or fewer) uses this healing activity
 *     deathSaveCritical?: number                Survivor: the d20 from which a Death Saving Throw counts as a natural 20
 *     endsOwnConditions?: string[] | { statuses?, at?, exhaustion?, uses? }
 *                                               §236: at the end of each of its turns, the bearer ends one of these conditions
 *                                               (Self-Restoration: Charmed, Frightened, Poisoned); §278: `at: "turnStart"` (at the
 *                                               start), `exhaustion` (failing a condition, one Exhaustion level), `uses` (one use
 *                                               of the item each time) — core/effects/self-care.mjs
 *     regainOnInitiative?: { item, upTo } | { items?, exhaustion?, uses? }
 *                                               §236: on the Initiative roll, the uses of the item go back up to `upTo` at least
 *                                               (Superior Inspiration); §278: `items` (identifiers: all their uses
 *                                               come back), `exhaustion` (levels removed), `uses` (one use of the item, only
 *                                               if there is something to regain)
 *     grantsConditionImmunities?: string[]      §295: condition Immunities that the item gives without an effect in its data
 *                                               (Nature's Ward: Poisoned) — in the held effect of `grantsSpeeds`
 *                                               (runtime/movement/speed-grants.mjs)
 *     saveAutoSuccess?: { types?, fighting?, sizeAtLeast? }  §402: automatic success — these creature types (Flesh to Stone),
 *                                               a creature that the caster is fighting (`fighting`: Enthrall, "False
 *                                               Friends"), or a creature at least of this size (`sizeAtLeast`: "Falling Net")
 *     saveAutoFail?: { types }                 automatic failure — these creature types (Blight: a Plant), without a roll
 *     fadesOnLongRest?: [effect ids]     §402: one of these effects drops on each Long Rest (Raise Dead: −4 that decreases)
 *     onUsesSpent?: { activity?, effects }   §458: when the uses of the item are exhausted, these effects of the item are applied
 *                                               to its bearer, once (the books with 48 hours of reading: +2 to an ability score)
 *     leavesEffects?: [effect ids]       §456: when the item leaves the sheet, these effects of the item are applied to the former
 *                                               bearer ("Mark of Sacrifice" removed: Disadvantage on Wisdom saves for 24 h); not
 *                                               during a replacement by the diagnostic (option `replacing`)
 *     magicEvasion?: true                  §402: the spell's borne effect cancels the damage of a successful save against magic that would
 *                                               give half (Circle of Power, Elminster's Elusion); a failure stays whole (F2)
 *     saveAdvantageFrom?: { types, statuses }  §402: Advantage on saves against these conditions applied by these types
 *                                               (Protection from Evil and Good)
 *     breathAdvantage?: { types }               Advantage on saves against the breath ("…-breath" feature) of a creature
 *                                               of these types, for whoever wears the item (Dragon Scale Mail)
 *     leash?: { distance, units }        §402: the creature that bears an effect of the item does not willingly move away from
 *                                               the caster beyond it (Compelled Duel)
 *     mount?: { rider?, controlled? }    §490 (B08): the creature that carries the item can be mounted — by the actor `rider` alone
 *                                               (id), else by a smaller allied creature; controlled (default): it acts right after
 *                                               its rider and only takes Dash / Disengage / Dodge without an order;
 *                                               `controlled: false`: independent mount. Shared movement, fall of the rider
 *                                               (runtime/summons/mount.mjs)
 *     commands?: { actor | identifier, distance, units, cost? }  §490 (B08): the item commands a non-summoned companion (actor id,
 *                                               or identifier of an item it carries) within range — commanded for this round
 *     durationByLevel?: [{ from, seconds?, concentration? }]  §403: duration of the effects and of the concentration by slot;
 *                                               without `seconds`: until dispelled; `concentration: false`: dnd5e does not start it
 *                                               (Bestow Curse: 10 min at level 4, 8 h without Concentration at level 5…) —
 *                                               runtime/spells/cantrips.mjs
 *     zoneLasts?: { seconds, until? }      §403: the area of an activity of the item lasts this long (world time), even
 *                                               instantaneous, and replays what its triggers say (Symbol: the 18 m sphere, 10
 *                                               minutes); `until: "nextTurnEnd"` (§884): in combat, until the end of its
 *                                               creature's next turn; the seconds count out of combat only
 *     formLock?: true                      §403: in the lasting area, no "transform" activity (Moonbeam: "can't
 *                                               take a different form" — legality issue, runtime/turn/turn.mjs)
 *     formLock?: { worn: true, onAttempt?, forms? }  B09 (§488): while the item is worn (equipped, or on the sheet if it cannot be
 *                                               equipped), its bearer does not change form: each attempt ("transform" activity,
 *                                               `changesForm`, activity of an item named in `forms`, effect of such an item
 *                                               switched on by hand) is refused, forceable, and inflicts `onAttempt` on it
 *                                               (`damage` steps, `to: "bearer"`, formula or activity of the item) —
 *                                               core/items/form-lock.mjs, runtime/items/form-lock.mjs
 *     suspends?: ["regeneration"]          B09 (§488): while the item is worn, these traits of its bearer do not work
 *                                               (collar that prevents regenerating) — adapter/items/form-lock.mjs `suspendedBy`
 *     windward?: true                      §403: in the lasting area, each metre toward the caster costs two (Gust of Wind;
 *                                               core/movement/windward.mjs, refusal before the step, extra cost noted in the
 *                                               budget: `windward`)
 *     keepsSpeed?: true                    §403: the bearer of an effect of the item does not have its Speed reduced by a magical
 *                                               effect applied afterwards (Freedom of Movement; core/movement/speed-floor.mjs, on
 *                                               application in runtime/spells/cantrips.mjs)
 *     compels?: true                       §403: Compulsion — on the caster's turn, a direction (Bonus Action); the target walks
 *                                               there on its turn, then repeats its save (`resave` with `ifCompelled`,
 *                                               runtime/spells/compulsion.mjs)
 *     checkPoses?: true                    §402: a check activity applies its effects to the target, without a check (Maze:
 *                                               "Banished")
 *     quietPose?: true                          §300: the lasting area does not act when placed — only at the declared moments
 *                                               (Sleet Storm, Stinking Cloud: those already inside save at the start of their
 *                                               turn)
 *     brutalStrike?: { options?, count? }       C12-e: Brutal Strike — options offered with Reckless Attack (`push`: push;
 *                                               `effect`: effect of the item applied to the target hit, or list of identifiers —
 *                                               §433: the first that a Brutal Strike item of the actor carries), number of options
 *                                               per hit (runtime/characters/barbarian.mjs)
 *     dataFixes?: [{ path, value, from? } | { effect, path, value, from? } | { effect, create, unless? }]
 *                                               O1 (§335): fixes to the premium data of the item (cost, charges, DC, damage, worn
 *                                               effects, missing effect), written by the active GM at creation and by the
 *                                               diagnostic — core/content/data-fixes.mjs
 *                                               `unless`: the effect is not created if the data already carries this other effect
 *                                               (a version of the module that added it since: Guide 3.0.0)
 *     spellFixes?: { <id of a "cast" activity>: [fixes] }
 *                                               the same fixes, for the copy of the spell that this activity of the item casts
 *                                               (Wand of Fear: "Fear (18 m Cone)")
 *     includesOrigin?: true                     O4 (§338): the item's "self" area also catches its origin (Dust of Sneezing and
 *                                               Choking)
 *     absorbsDamage?: string[]                  K7 (§328): the bearer of the item turns these damage types into healing, before
 *                                               Resistances and Immunities (the golems' Acid, Fire, Lightning Absorption)
 *     regainOnShortRest?: Array<string | { item, uses }>   C12-j: on a Short Rest, the uses of these items (identifiers) come back
 *                                               (Font of Inspiration, Improved Warding Flare; runtime/characters/grimoire.mjs);
 *                                               `{ item, uses }`: only that number of uses (core/characters/rest-regain.mjs)
 *     sniper?: true                             C12-i: hidden, a missed attack roll does not reveal the bearer (Skulker,
 *                                               runtime/vision/hide.mjs)
 *     hiddenCasting?: true                      Arcana family 4: hidden, casting a spell with a Verbal component or making a spell
 *                                               attack does not end the Hide condition if the bearer ends its turn behind
 *                                               Three-Quarters or Total Cover from every enemy (Spell Subterfuge,
 *                                               runtime/vision/hide.mjs)
 *     hidesBehindLarger?: true                  Naturally Stealthy (Halfling): an enemy whose sight passes through a creature
 *                                               at least one size larger than the bearer does not prevent it from hiding
 *     summonEffectsOnCaster?: true              C12-g: the effects of the summon activity go to the caster, linked to its
 *                                               concentration, not to the summoned creature (Mislead: the caster becomes Invisible)
 *     grants?: { from, activity }               C12-d: the targets of the activity `from` receive a copy of the item reduced to
 *                                               `activity`, at the caster's DC and level, until its concentration ends
 *                                               (Dragon's Breath, runtime/spells/grants.mjs)
 *     killsAtZero?: true | { types?, sizeAtMost?, activities? }
 *                                               C12-f: a creature that the item's damage reduces to 0 HP dies (Disintegrate);
 *                                               K2 (§323): only of these types ("a Humanoid"), of this size at most, by these
 *                                               activities (the disintegration ray among the Eye Rays)
 *     retort?: { damageType }                   C12-f: the item's reaction failed by the attacker sends back to it the damage that
 *                                               the bearer takes (Beguiling Defenses, runtime/engine/reactions.mjs)
 *     enterOnPose?: true                        C12-b: a lasting area, placed by an activity that resolves nothing itself: the
 *                                               creatures it covers when appearing enter it (Summon Celestial; §438:
 *                                               Spirit Guardians 3.0.0). Nothing when the activity that places is the one that
 *                                               replays
 *     hitDefense?: true                         C12-e: whoever hits the bearer with an attack roll has Disadvantage on its other
 *                                               rolls against it during this turn (Defensive Tactics: Multiattack Defense)
 *     effectsFirst?: true                       §303: the activity's effects applied before its damage or its healing (Aid: max HP
 *                                               raised first, else the healing is capped at the earlier max HP)
 *     healRaisesMax?: true                      with `effectsFirst`: the healing rolled also raises the Hit Point maximum by as
 *                                               much, in the effect applied before it (Heroes' Feast)
 *     zoneBound?: true                          §300: the item's effects only hold in one of its areas (Spirit Guardians: the
 *                                               halved Speed drops on leaving the Emanation; runtime/areas/areas.mjs)
 *     duringRage?: { enable?, post?, disable?, copiesEnd?, oneOption?, cures?, onStart? }  §299: effects of the item held by the
 *                                               bearer's Rage —
 *                                               enabled / applied on entering, removed at the end, conditions cured, activity
 *                                               played on entering (Mindless Rage, "Predator's Rage", Primal Knowledge, Vitality of
 *                                               the Tree) — runtime/characters/barbarian.mjs;
 *                                               `oneOption` (Core#98): a single option of the item per Rage, a second is a
 *                                               forceable issue (runtime/turn/turn.mjs `useIssues`, core/turn/limits.mjs
 *                                               `secondRageOption`)
 *     spellsInAttack?: { minLevel?, maxLevel, class?, attacks? }  §298: a spell of one action, of level `maxLevel` at most (and of
 *                                               this class),
 *                                               is cast in place of `attacks` attacks (1 by default) of the Attack action (War
 *                                               Magic, Extra Attack of Valor, Improved War Magic: 2).
 *                                               §652: one casting per Attack action; `minLevel` (default 0): below it, a forceable
 *                                               refusal
 *     zoneMax?: number                          §296: at most this number of creatures in the item's area, the nearest to its
 *                                               centre (Slow, Mass Cure Wounds: "up to six") — core/areas/area.mjs
 *     healPool?: { activities, cap?: "halfMax", temp?: true, formula? }
 *                                               §296: the healing roll of these activities is a pool split in equal shares between
 *                                               the chosen targets (Preserve Life: capped at half the max HP; `temp`: as Temporary
 *                                               Hit Points, Inspiring Smite) — runtime/effects/cure.mjs, core/health/pools.mjs
 *     multiattackPlan?: { options: [[{ n, refs, except? }]], replace?: [{ n, refs, of? }], extra?: [{ refs }] }
 *                                               B01: on the Multiattack item, the declared plan replaces the reading of the text —
 *                                               exclusive options, groups of at most `n` attacks quoting a key of `refs` and none
 *                                               of `except` (`identifier:<id>`, `id:`, `name:`, `kind:attack|melee|ranged`…) —
 *                                               core/monsters/multiattack.mjs
 *     flurryStrikes?: number                    §295: the bearer of the item strikes this number of times with Flurry of Blows
 *                                               (Heightened Focus: 3)
 *     effectDurations?: { <effect id>: { seconds } | { formula, units } }  §295: the duration of an effect of the item when
 *                                               applied, when the data is wrong
 *                                               ("Intimidating Presence": one minute, not one round); O9h: `{ formula, units }` —
 *                                               rolled once per
 *                                               use, the same for all the targets (Dust of Disappearance: 2d4 minutes)
 *     grantsResistances?: string[]              §236: the Resistances that the item gives without an effect in its data (Avatar of
 *                                               Battle) — an effect held on the actor, like `grantsSpeeds`
 *     scoreFloor?: string[]                     §236: a check or a save with these abilities is at least their score
 *                                               (Indomitable Might: Strength)
 *     cantripRange?: { class, add, requires? }  §236: a cantrip of the class, with a range of at least 3 m, reaches farther
 *                                               by `add` — if the actor has the item `requires` (Improved Elemental Fury)
 *     fleetStep?: { item, activity }            §236: after a Bonus Action other than this one, the item's activity is free
 *                                               once that turn (Fleet Step: Step of the Wind)
 *     extraFirstTurn?: { minus }                §236: a second turn in the first round, at Initiative minus `minus`, unless
 *                                               Surprised (Thief's Reflexes)
 *     combatInspiration?: true                  survey of the gaps: the creature that bears this bard's Bardic Inspiration can add
 *                                               its die to the damage of its hit, or to its AC with its Reaction when it is
 *                                               hit (Combat Inspiration, College of Valor; adapter/characters/inspiration.mjs)
 *     critMove?: true                           survey of the gaps: as soon as a Critical Hit is scored, on its turn, half its
 *                                               Speed more without Opportunity Attacks (Remarkable Athlete)
 *     keepsConcentration?: string[] | true | { school }  survey of the gaps: taking damage does not break concentration on these
 *                                               items (identifiers) — no concentration roll when all the bearer's concentration
 *                                               comes from them (Relentless Hunter: Hunter's Mark); Arcana lot 5: `true` — any
 *                                               concentration (Boon of the Iron Mind) ; `{ school }` — on spells of that school (or
 *                                               a list), Focused Conjuration
 *     concentration?: { limit, loseAll?: true } §494 (B14): the creature holds up to `limit` concentrations at once (effect held on
 *                                               the actor, runtime/movement/speed-grants.mjs); `loseAll`: a failed roll,
 *                                               Incapacitated, 0 HP make them all drop (already the rule of dnd5e and of the
 *                                               engine: the key declares it, the loss is announced)
 *     concentrationBreaker?: true | "item"      §133: the concentrating creature that the bearer wounds has Disadvantage on its
 *                                               next concentration roll (Mage Slayer); `"item"`: only when the damage comes
 *                                               from an activity of this item, equipped and attuned if it requires it (a magic
 *                                               weapon)
 *     interposeShield?: true                    §133: successful Dexterity save against damage halved, shield
 *                                               held: the Reaction to take none of it (Shield Master)
 *     piercer?: true                            §132: Piercer — once per turn, one die of a Piercing attack rerolled (the
 *                                               lowest); one more die on a Piercing critical — runtime/characters/feats.mjs
 *     critMark?: { damageType, side }           §132: a Critical Hit of this type puts a mark on the target until the start of the
 *                                               author's next turn: "against" = Advantage against it (Crusher), "by" =
 *                                               Disadvantage on its attacks (Slasher)
 *     grappleDamage?: { formula, damageType, grapplers? }
 *                                               §132: at the start of each of the author's turns, this damage to each creature it
 *                                               grapples (Unarmed Fighting); `grapplers: true`: to those that grapple it too (the
 *                                               Barbed Devil's Barbed Hide)
 *     rerollInitiative?: { atMost }             §120: on each Initiative roll, a d20 of `atMost` or lower can be rerolled
 *                                               (question), the new one
 *                                               kept ("Survivor", "Hypervigilance": 9) — runtime/rolls/roll-bonus.mjs
 *     onNatural1?: { activity }                 §93: right after a D20 Test of the creature whose d20 shows 1, it uses
 *                                               the activity (Dark Gifts of Ravenloft: its save, on itself)
 *     zoneEnd?: { activity }                    §91: when the item's lasting area ends (concentration, duration, removed), the
 *                                               caster uses the activity, its area centred on the one that drops (Delayed Blast
 *                                               Fireball: the bead explodes)
 *     atTurnStart?: { activity }                at the start of the caster's turn, as long as the spell's concentration holds,
 *                                               the activity is offered (aiming open): Aura of Vitality (§16.21)
 *     absorb?: { activeAfter?, recharge? }      pool that absorbs the damage before the HP (§16.11, B14: Arcane
 *                                               Ward): its HP are the uses of the item; `activeAfter` = id
 *                                               of the activity that creates it (without a use spent, no pool);
 *                                               `recharge: { school, perLevel }` = a spell of this school cast with a
 *                                               slot gives it back `perLevel` × the level of the slot
 *     ranges?: { <activity id>: { value, units, touch? } | { units: "self" } }
 *                                               the range of the rule when dnd5e's data says otherwise (Witch
 *                                               Bolt: "self" in the data, 18 m in the PHB 2024)
 *     tether?: { attack, activity, range }      link with the creature targeted by the activity `attack`, hit or missed (§16.43,
 *                                               Witch Bolt): the activity `activity` only targets it (start of turn,
 *                                               right-click menu); beyond `range` or behind Total Cover, the
 *                                               concentration drops
 *     damageShield?: { effects | worn, formula, oncePerTurn? }
 *                                               the bearer of an effect of the item (`effects`: id of the profile → damage type)
 *                                               reduces the damage of this type by `formula` (Resistance, §16.46); `worn` (a damage
 *                                               type): the bearer of the item itself, equipped (and attuned if required) — a
 *                                               ring that "reduces the Cold damage taken by 2d8" (§65)
 *     rangedDefense?: { ac?, resistance?, attract? }   O8d (§347): worn (and attuned) — `ac`: AC bonus against ranged
 *                                               attack rolls; `resistance`: Resistance to the damage of attacks with a ranged
 *                                               weapon; `attract` (ft): an attack with a ranged weapon against a creature within
 *                                               this distance of the bearer targets the bearer instead (curse).
 *     exclusiveWeapon?: true | { whileEffect } O8e (§348): the item attuned, its bearer has Disadvantage on attacks with its other
 *                                               weapons — always, or while a living creature of the scene bears the effect
 *                                               `whileEffect` of the item (Oathbow: the sworn enemy)
 *     minRange?: { value, units }               O8h (§351): minimum range — a target within this distance is a blocking legality
 *                                               issue, like out of range (Mangonel, Trebuchet: 18 m)
 *     swornEnemy?: { effect }                   §353: a ranged attack with the weapon against the target that bears this effect
 *                                               that came from it (Oathbow) — Advantage, Half or Three-Quarters Cover ignored, no
 *                                               Disadvantage at long range
 *     devours?: true                            §355: a creature (neither Construct nor Undead) that the weapon drops to 0 HP is
 *                                               killed
 *                                               and its bearer gains Temporary Hit Points equal to its Hit Point maximum
 *                                               (Blackrazor)
 *     critFeeds?: { amount }                    §355: a Critical Hit of the weapon on a creature (neither Construct nor Undead)
 *                                               gives its bearer these Temporary Hit Points (Sword of Life Stealing: 15)
 *     maxSpellDamageVs?: string[]               §355: the item in the inventory, the damage of its bearer's spells against these
 *                                               creature types is maximized (Demonomicon of Iggwilv: Fiend)
 *     wrath?: { kind, save: { ability, dc } }   §356: attuned cursed weapon — wounded by another creature (in combat for
 *                                               `vengeance`), the bearer makes the save; failed, a "Berserk" /
 *                                               "Vengeance" mark against the author of the damage, lifted at the start of its turn
 *                                               when the wrath ends (runtime/items/wrath.mjs)
 *     hardToPerceive?: true                     O9g (§361): worn and attuned, Perception to spot the bearer has Disadvantage
 *                                               (passive −5; Cloak of Elvenkind)
 *     gmAlert?: { key | text, activities? } | [...]  §364: when the item (or these activities) is used, the GM is alerted to what
 *                                               is left to them (banner at the top of their screen, whispered card in DAS colours)
 *                                               — `key`: the text `DND5ECOMBAT.AlerteMJ.<key>`, `{actor}` and `{item}` filled in;
 *                                               `text`: a text as is (world overlay, neighbour module). runtime/table/gm-alert.mjs
 *     coats?: { activity, damage, damageTypes, seconds, ammunition? }  O9h (§363): the activity `activity` coats a weapon (or
 *                                               `ammunition` pieces of ammunition) of the bearer, as chosen; during `seconds`, the
 *                                               first damage roll of this weapon that
 *                                               carries one of the `damageTypes` receives the dice of the activity `damage`, then
 *                                               the coating drops (Basic Poison; runtime/items/coatings.mjs)
 *     castDuration?: { seconds }                O9h (§363): the spells that the item casts last this long (effects and areas; Oil
 *                                               of Slipperiness: 8 hours)
 *     backfire?: { after, chance, activity, destroys? }  O9h (§363): after one of the activities `after`, a d100; on `chance` % or
 *                                               lower, the damage activity `activity` strikes the bearer, and the item is destroyed
 *                                               (`destroys`; Horn of Blasting)
 *     breaksOn?: ("attack"|"damage"|"spell")[] the item's effects end when their bearer makes an attack roll, deals
 *                                               damage or casts a spell (Invisibility, §16.47)
 *                                               #487: also "dealsDamage" — once the engine has applied damage from the bearer to
 *                                               another creature, a weapon hit or Graze included; a miss, or a hit that deals
 *                                               nothing, does not end it (Psychic Veil) — and "save", "forcesSave"
 *     breaksOnActivity?: { [activityId]: ("attack"|"damage"|"dealsDamage"|"spell"|"save"|"forcesSave")[] }
 *                                               §438: like `breaksOn`, but only for the effects applied by this activity
 *                                               ("Vanishing Step": Invisible drops, "Taunted" — applied by the same item — stays)
 *     breaksOnOrigin?: ("attack"|"damage"|"forcesSave")[]
 *                                               §366: the item's effects end on every creature when the one who applied
 *                                               them makes an attack roll, a damage roll or forces a save through ANOTHER
 *                                               item (Friends) — runtime/effects/breaks.mjs, active GM
 *     breaksOnOrigin?: { on: ("attack"|"damage"|"forcesSave")[], against?: "any"|"bearer" }
 *                                               the same, written as an object: `against: "bearer"` — only a gesture whose targets
 *                                               include the bearer ends its effect (Beguiling Shot, Arcana Unleashed). The origin
 *                                               is the creature `chosenOrigin` named, when it did
 *     chosenOrigin?: { distance, units }        Arcana Unleashed (Beguiling Shot): when an effect of the item is placed on another
 *                                               creature, the item's owner chooses the creature it comes from — itself, or an ally
 *                                               within `distance` of the bearer (flag `originActor` on the effect). Read as the
 *                                               charmer of a Charmed effect and as the origin of `breaksOnOrigin`
 *                                               (runtime/effects/chosen-origin.mjs)
 *     noReactions?: true                        the bearer of an effect of the item cannot take Reactions (Arms of
 *                                               Hadar, §16.47)
 *     actionOrBonus?: true                      the bearer of an effect of the item takes only an action OR a Bonus Action on its
 *                                               turn, not both (§77: the Dretch's Fetid Cloud, Slow)
 *     potionEffect?: <effect id>                 the spell that the potion casts applies only this effect (§53: Growth →
 *                                               "enlarge" of Enlarge/Reduce, Diminution → "reduce")
 *     effectStatuses?: { <effect id>: string[] | { set: string[] } }  §96: conditions added to this effect of the item when it is
 *                                               applied ("Craven Spirit": the "Frightened" effect of the data lacks the condition);
 *                                               §334: `set` replaces them (Petrification Ray: the "Restrained" effect carries
 *                                               Petrified)
 *     effectChanges?: { <effect id>: [{ key, type, value, replace?, unlessKey? }] }
 *                                               changes added to this effect of the item when it is applied (§53: Flying, Climbing
 *                                               — the data does not give the speed); `value: "@walk"` = the bearer's walking speed;
 *                                               `unlessKey`: not if the effect already carries a change of this other key (§433);
 *                                               `replace`: replaces the change of the same key that the effect already carries
 *                                               (§195: "Pattes d'araignée", whose formula does not give the Speed); `ifCaster`:
 *                                               only if the caster carries an item of this identifier (C12-e: "Eldritch Hex")
 *     castTargets?: true                        the spell that the potion casts targets normally (§53: Animal Friendship —
 *                                               "you can cast the spell" on a Beast), instead of the drinker
 *     curesAll?: string[]                       the use ends ALL these conditions on the target (§53: Elixir of Health,
 *                                               Potion of Vitality; "exhaustion" resets Exhaustion to zero)
 *     cures?: string[]                          the use ends ONE of these conditions on the target, as chosen (Lesser
 *                                               Restoration, §16.47)
 *     curesOn?: <activity id>                   §288: `cures` only for this activity (Break Enchantment)
 *     endActivity?: { <effect id>: { activity, radius, units } }
 *                                               §367: when this effect of the item drops (duration, break, removal), the item's
 *                                               activity is used on the creatures within `radius` of its bearer, itself excluded,
 *                                               without spending anything ("Shadow Spirit": "Emanate and End") —
 *                                               runtime/effects/endings.mjs, active GM
 *     noRangedWeapons?: true | { fromPulse }   §367: in the item's area, no ranged attack with a weapon (neither from the
 *                                               area, nor into it); `fromPulse`: from this replay of `casterPulse` on (Storm of
 *                                               Vengeance, turns 5 to 10) — legality issue, runtime/turn/turn.mjs
 *     drawsOnEnd?: { <effect id>: <table uuid> }  §289: when this effect of the item drops, the table is drawn ("Living Shadow":
 *                                               "Shadow's Will" at the start of the turn)
 *     catalyst?: { save, cast, effect }         §289: "Second Skin" — the GM declares the catalyst (token menu); at the start of
 *                                               the bearer's next turn, the save `save`; failed, the activity `cast` if a use is
 *                                               left, else the effect `effect`
 *     endsOnUse?: [activity ids]                §288: using one of these activities ends the spell — the caster's concentration
 *                                               on the item drops (Dismissal, Break Enchantment of Dispel Evil and Good)
 *     advantageIfFighting?: true                Advantage on the target's save if it is in combat against the caster
 *                                               or its allies (Charm Person, §16.47)
 *     emanation?: { on, affects?, sees?, self?, seen?, radius?, radiusFormula?, units?, activity?, whileActive?, atStart? }
 *                                               monster aura that acts (§18.11, M7): at the end of the bearer's turn
 *                                               (`on: "ownTurnEnd"`, Fire Aura) or at the start of the turn of a creature that is
 *                                               in it (`"turnStart"`, Stench), the item's activity (default: the first
 *                                               save, damage or attack) plays on it. Radius: the template or the range
 *                                               of the activity; `affects`: "enemy" ("of its choice"), "ally", "choice" (§401, F5); `self`: the bearer too; `seen: "bearer"`: that it sees; `sees`: the creature
 *                                               must see the bearer. The English text says the rest (core/monsters/emanation.mjs);
 *                                               §92: `radiusFormula` (read on the bearer, with `units`: the Paladin's Aura of
 *                                               Protection); `whileActive`: only while an effect of the item is on the
 *                                               bearer (Avenging Angel); §447 `atStart` (with `whileActive`): it also acts as soon
 *                                               as this effect arrives on the bearer ("Wild Wrath": "when you transform")
 *     afterTeleport?: { spells, options: [{ activity, around? }] }
 *                                               §92: after a self-teleport by one of these spells (identifiers), the additional
 *                                               effect of the creature's choice (Fey Step) — the activity used on
 *                                               it, or (`around: "left"|"arrival"`) on the creatures within 1.5 m of the cell
 *                                               left or of arrival
 *     regeneration?: true|{ amount?, needsHp?, stoppedBy?, silveredBy?, stoppedByItems?, stoppedWhile?, survivesZero?, critical? }
 *                                               Regeneration of a monster (§18.13): the item's healing activity plays at the start
 *                                               of the turn; what stops it and "dies only at 0 HP without regenerating" are read
 *                                               in the English text (core/monsters/regeneration.mjs). B04: the declared shape wins,
 *                                               key by key, over this reading — `amount` (number or formula, in place of that of
 *                                               the activity), `needsHp` (at least 1 HP), `stoppedBy` / `silveredBy` (damage types;
 *                                               from a silvered weapon), `stoppedByItems` (identifiers of the items whose damage
 *                                               stops it: "holy-water"), `stoppedWhile` ("sunlight", "runningWater": does not work
 *                                               while the creature is in it), `survivesZero`, `critical` (a Critical Hit stops it)
 *     fortitude?: true                          Undead Fortitude (MM 2024, §61): damage that drops the bearer to
 *                                               0 HP makes it roll a Constitution save (DC 5 + damage taken), unless
 *                                               Radiant damage or Critical Hit; on a success, it stays at 1 HP
 *                                               (core/monsters/fortitude.mjs)
 *     onDamageTaken?: { types, effect }         the bearer that takes damage of one of these types receives this effect of the
 *                                               item, without Reaction or question ("Freeze", Aversion to Fire;
 *                                               core/damage/damage-traits.mjs)
 *     reducesForcedMove?: { distance, units }   the bearer can take its Reaction to shorten by as much a move forced on it
 *                                               (push, pull) — Dwarven Plate; asked, never automatic
 *     castFromBearer?: { distance, units }      the caster's spell range is also measured from a creature carrying an effect
 *                                               of the item, when within that distance of the caster (Gaze of Two Minds)
 *     extraTurns?: { formula }                  in combat, the use gives its author this number of turns in a row: the
 *                                               combat comes back to it at the end of each (Time Stop; core/turn/extra-turns.mjs)
 *     damageByCount?: { <activity id>: { from: <activity id>, formulas: [formula, …] } }
 *                                               the activity's damage by the number created at the `from` activity (1 + its
 *                                               scaling), noted on the item (Ring of Shooting Stars;
 *                                               core/damage/damage-by-count.mjs)
 *     hitInstead?: { activity: <id> | "sole" }  an attack of the item: asked when it is used, before the roll, the author may give
 *                                               up the damage for this sibling save — on a hit the save is played against the
 *                                               target, on a miss nothing (Energy Bow, Arrow of Restraint;
 *                                               core/attack/hit-instead.mjs); `"sole"`: the item's only save (an activity added by
 *                                               an enchantment)
 *     targetedSummon?: true                      §394: the summon activity is aimed with a click (Finger of Death: the corpse);
 *                                               without it, a summon never aims, whatever its data says
 *     placesSummons?: true                       §109: the summon is always placed, even when the activity says otherwise
 *                                               (`summon.prompt: false`: "place" box unticked, which the use without a
 *                                               window no longer lets one tick — Conjure Animals)
 *     sharesSpace?: "enter"|"mutual"            §105: enters the cell of another creature and stops there; "mutual":
 *                                               the reverse too (Swarm) — by its presence on the sheet, or by the effect
 *                                               of a spell (Gaseous Form; adapter/movement/space-sharing.mjs)
 *     noOpportunity?: "always"|"flying"|"afterUse"|"whileEffect"
 *                                               does not provoke Opportunity Attacks (§18.15): always ("Agile"),
 *                                               while it bears an effect of the item (§74, Zephyr Strike),
 *                                               while flying (Flyby), or the rest of the turn after using the item
 *                                               ("moves … without provoking Opportunity Attacks", read in the text)
 *     drain?: true                              drain of the Hit Point maximum (§18.16): "equal to the [Necrotic] damage taken", or
 *                                               a formula on a failed save; the vampire regains what it drains — read
 *                                               in the English text (core/monsters/drain.mjs)
 *     swallow?: true                            Swallow / Engulf (§18.17): the effect of the item that carries Total Cover (or
 *                                               Grappled) makes the target a swallowed creature — placed inside the swallower,
 *                                               which carries it; damage each turn, regurgitation threshold, read in the English
 *                                               text (core/monsters/swallow.mjs)
 *     saveDamage?: { <activity id>: "none"|"half" }   §92: the damage on a successful save, when the data says otherwise
 *                                               than the rule ("Dreadful Step": "or take 2d10" — nothing on a success)
 *     savedEffects?: string[]                   effect ids of the item applied only on a SUCCESSFUL save (and never on a
 *                                               failure): Ray of Enfeeblement — "on a successful save, Disadvantage on its next
 *                                               attack roll"; dnd5e's data puts both effects on the activity, without
 *                                               `onSave`
 *     sharedHp?: true                           the creatures of the scene that carry an item of this identifier share their HP
 *                                               (§19.5: any damage taken by a member is subtracted from the common HP) —
 *                                               the difference taken by one is carried over to the others (core/monsters/coven.mjs)
 *     secondPhase?: { activity }                at 0 HP, no Dead condition: the item's "transform" activity (id) changes the
 *                                               creature into the form of its profile, at its max HP, same token (same Initiative),
 *                                               conditions kept (§19.5: second phase)
 *     afterUse?: { onlyCantrips: true | { castTime: "action"|"bonus" }, activity? }
 *                                               §503 (B23): after the use of this item (or of the activity `activity`,
 *                                               a spell cast by a "cast" activity included), on its turn: no more spells this
 *                                               turn, except a cantrip (with this casting time) — forceable refusal
 *     grapples?: { one?: true, max?: number, by?: "summon" }  §502 (B22): `one` — only one creature grappled at a time by the effects of this
 *                                               item (a new grapple releases the old one, with a notice); `max` (#471) — N creatures at
 *                                               most, one hit more grapples nobody (read from the text of a monster's attack); `by: "summon"` — the
 *                                               grapple is held by the grappler's summon (the vine): it holds as long as the latter
 *                                               is on the scene and is not Incapacitated, whatever the distance to the grappler
 *     changesForm?: { activity, keepHp? }       on the use of this "transform" activity (id), the creature takes the form of its
 *                                               profile like a second phase (same token, max HP of the form, conditions kept unless
 *                                               `keepConditions: false`) — a true form revealed at will (§76); `keepHp` (§78, here
 *                                               and in
 *                                               `secondPhase`): the form keeps the current HP ("its game statistics are the same
 *                                               in each form": a lycanthrope), 0 HP included
 *                                               §498 (B18): `revertAfter: { rounds | seconds, auto? }` — the form lasts this long
 *                                               (world time, one round = 6 s), then the token takes back its original form (actor,
 *                                               appearance, HP kept if `keepHp`, else the earlier ones) with notice and sound;
 *                                               `auto: false`: only a reminder to the GM, return through "Revert form" (token menu,
 *                                               always offered); `shareSpellSlots: true`: the slots spent in one form stay spent in
 *                                               the other
 *     failMargins?: { <effect id>: { min?, max? } }
 *                                               the effect of the save activity only goes to whoever failed it by `min` or more
 *                                               (and by `max` at most): "if a creature fails the save by 5 or more, it is also
 *                                               Frightened" (§19.6); an outcome step says so through `margin`
 *     orders?: string[]                         orders at the author's choice, imposed on whoever fails the save, played on its
 *                                               turn (Command: approach, drop, flee, grovel, halt — core/spells/orders.mjs, §16.59)
 *     resize?: { <effect id>: <steps> }         the effect changes the size of whoever receives it by this number of categories
 *                                               (+1: Enlarge, -1: Reduce, §16.58); dnd5e resizes the token
 *     reactions?: { perRound, loseOne? }        reactions per round, no more than one per game turn (for example three);
 *                                               §501 `loseOne: true`: Incapacitated or a `noReactions` effect takes only one from
 *                                               it (when the effect is applied), instead of all
 *     lastStand?: { threshold }                 reaction when the HP drop to `threshold` or lower (fact `target.hpAtMost`): its
 *                                               effects drop; at 0 HP, played automatically, the creature stays at 1 HP (Ravenloft
 *                                               amulet) — the item has uses, one each time
 *     forOneAttack?: true                       the effects that the item applies to its bearer only hold for the attack that
 *                                               opened the reaction: removed as soon as the AC is reread (Parry: "+5 to its AC
 *                                               against one attack")
 *     basicActions?: { <activity id>: "dash"|"disengage"|"dodge"|"hide" | [...] | { choose: [...] } }
 *                                               the activity takes this basic action, at the cost of its activation ("Quick Step":
 *                                               Dash or Disengage as a Bonus Action; the Rogue's Cunning Action: Hide too, §20);
 *                                               a list: all at once (Patient Defense); `{ choose }`: only one, chosen by
 *                                               the author on use (Nimble Escape: Disengage OR Hide, §65)
 *     ignoresCloseCombat?: true                 the bearer of the item has no Disadvantage on ranged attacks when an enemy is next
 *                                               to it (feature declared by a third-party creature module)
 *     (aura) whileActive?: true                 the aura is held only while the caster bears an effect of the item
 *                                               (concentration included): Pass without Trace, §16.47
 *     hitDiceHeal?: { activity, base }          after `activity`, spend Hit Dice to heal oneself (`base` dice, +1 per
 *                                               slot level above the spell's: Arcane Vigor, §16.46)
 *     pact?: { damageTypes, ability? }          pact weapon (§16.45): the damage type is chosen at the pact among
 *                                               `damageTypes` (or the normal type), the weapon's attacks read `ability`
 *     enchantTarget?: "weapon" | "ownWeapon" ("ownWeapon": one's own weapons, or a summoned weapon — §16.45)
 *     enchantTarget (weapon)                  the enchantment targets the weapon of a chosen creature (§16.41, Elemental Weapon):
 *                                               a click on the creature (self included), then the list of its weapons
 *     trace?: true | { activity?, show?, attack? }
 *                                               (§16.41) `activity`: only for this activity (Flame Blade: "Evoke
 *                                               a blade", not the attack); `show`: the icon on the token; `attack`:
 *                                               the attack activity offered in the right-click menu while the trace is there.
 *                                               A trace of a concentration spell drops with it.
 *     trace (true)                              the use leaves on the caster a "trace" effect (name, image, duration of
 *                                               the item) that carries its `via: "effect"` declarations — for a spell that
 *                                               applies no effect (Armor of Agathys, §16.9)
 *     empower?: { damageType, effect, excludeTypes? }
 *                                               bite that empowers (§19.9, the Dhampir's Vampiric Bite): when the item's weapon
 *                                               deals `damageType` damage to a creature of a type other than `excludeTypes`,
 *                                               and the item has a use left, the author chooses: regain as many HP,
 *                                               or receive the effect `effect` of the item, its changes worth this amount, until
 *                                               its next attack roll or ability check (1 minute)
 *     discharge?: { effect, formula, damageTypes, sees? }
 *                                               the effect `effect` of the item, applied to a creature, can be spent by its caster
 *                                               when it or an ally (`sees`: that it sees) hits it with an attack roll: the effect
 *                                               ends and the target takes `formula` (caster's data), of a type as chosen
 *                                               (Path to the Grave, §19.9)
 *     sneakAttack?: true | { dice?, anyWeapon?, alwaysVs? }
 *                                               Sneak Attack (§20): once per turn, the item's dice (its first damage
 *                                               part, else ⌈rogue level / 2⌉d6) are added to an attack that hits with a
 *                                               Finesse or ranged weapon, with Advantage or an ally within 1.5 m of the target;
 *                                               object (§72, NPC): `dice` ("5d6"), `anyWeapon` (any weapon), `alwaysVs` (creature
 *                                               types against which neither Advantage nor an ally is required: ["undead"])
 *     sneakBonus?: { formula, firstRound? }     one more part when the Sneak Attack hits (of the weapon's type); `firstRound`:
 *                                               only in the first round of the combat (Assassinate: "equal to your Rogue level")
 *     cunningStrikes?: { <key>: { cost, activity?, requires?, sizeAtMost?, withdraw?, keepsHidden? } }
 *                                               Cunning Strike (§20): effects paid in Sneak Attack dice, chosen by the author
 *                                               before its damage; `activity`: the item's save played on the target after the
 *                                               damage; `requires`: identifier of an item that the author must have (Poisoner's
 *                                               Kit); `sizeAtMost`: maximum size of the target; `withdraw`: the author
 *                                               moves up to half its Speed without provoking Opportunity Attacks
 *     cunningStrikeMax?: number                 number of Cunning Strike effects per Sneak Attack (Improved Cunning Strike: 2)
 *     evasion?: true                            Evasion (§20): Dexterity save for half damage — nothing on a
 *                                               success, half on a failure; not if the bearer is Incapacitated
 *     evasion: "effect"                         Arcana family 2: the same Evasion, for whoever bears an effect the item placed (its
 *                                               own effect or an aura copy), not for the item's owner as such (Aura of Evasion)
 *     avoidance?: true                          §334: Avoidance (Displacer Beast) — like `evasion`, for any save for half damage
 *     elusive?: true                            Elusive (§20): no attack roll has Advantage against the bearer, unless
 *                                               it is Incapacitated
 *     holdsStill?: true                         after the use, the user's Speed is 0 until the end of the turn (Steady
 *                                               Aim, §20)
 *     hpCost?: { formula, damageType?, irreducible?, activities? }
 *                                               issue #276: using the item (or these activities) costs its user hit points — the
 *                                               formula is rolled on the user, typed by `damageType` (its resistance applies)
 *                                               unless `irreducible` (resistance, immunity and reductions ignored) —
 *                                               core/health/hp-cost.mjs
 *     grantsAction?: true                       the use gives one more action to the turn budget (Action Surge, §21)
 *     movesAfter?: string | { item, disengage? } after a Bonus Action use of the item of this identifier, half the
 *                                               Speed as extra movement, without Opportunity Attacks (Tactical Shift, §21);
 *                                               `disengage: false`: with nothing about Opportunity Attacks (Instinctive Pounce,
 *                                               §22)
 *     rage?: { effect }                         the Barbarian's Rage (§22): the effect of the item that carries it; the engine
 *                                               holds its duration
 *     persistentRage?: true                     the Rage does not have to be kept up, and only Unconscious ends it (§22)
 *     reckless?: true                           Reckless Attack (§22): on the first Strength attack of the turn, the choice to
 *                                               attack recklessly
 *     relentless?: { activity }                 Relentless Rage (§22): at 0 HP in Rage, the item's save (id); on a success, 2 × the
 *                                               Barbarian level in HP
 *     studiedAttacks?: true                     a missed attack roll gives Advantage on the next one against the same creature,
 *                                               until the end of the next turn (Studied Attacks, §21)
 *     heroicWarrior?: true                      in combat, Heroic Inspiration at the start of its turn if it does not have it (§21)
 *     greatWeaponFighting?: true                damage dice of a two-handed melee weapon: 1 and 2 count as 3 (§21)
 *       | { spells: "slot", uses?, status? }    Arcana lot 9 (Erupting Spellpower): offered before the damage roll of a spell cast
 *                                               with a spell slot, paid with a use of `uses`: every die counts 1 and 2 as 3, and
 *                                               each creature the roll damages gains the condition `status` (core/damage/surge.mjs)
 *     thrownDamage?: number                     bonus to the damage of a ranged attack with a thrown weapon (§21)
 *     ownMastery?: true                         §727: the wielder uses this weapon's own mastery property without Weapon Mastery
 *                                               (Psychic Blade, no base weapon) — runtime/attack/mastery.mjs
 *     vanishes?: true                           §727: a thrown attack with this weapon spends nothing and leaves nothing behind
 *                                               (Psychic Blade) — runtime/attack/mastery.mjs; neighbours read it by `api.content.of`
 *     effectEnds?: { <effect id> | "status:<condition>": "casterTurnStart"|"casterTurnEnd"|"bearerTurnStart"|"bearerTurnEnd"
 *                    |"currentTurnEnd" }
 *                                               (`status:stunned`: the condition applied by a `status` step of the item, §157)
 *                                               the item's effect drops at the start of the caster's next turn, at the end of its
 *                                               next turn, at the start or at the end of the bearer's next turn (Ray of Frost,
 *                                               Chill Touch, §23; lethargy of Haste, §42.2)
 *     actionEnds?: { <effect id>: { by: "bearer"|"other", roll?: "save"|"check", verb?: "wake", status?: "prone" } }
 *                                               an action ends this effect of the item (§43.2) — `by: "bearer"`: the
 *                                               bearer (`roll: "save"`: it repeats the spell's save, Otto's Irresistible
 *                                               Dance; `roll: "check"`: the check written in the item's text; without `roll`:
 *                                               the effect drops, Gaseous Form); `by: "other"`: another creature next to it
 *                                               (without `roll`: shaking a sleeper — `verb: "wake"` for the label; `roll:
 *                                               "check"`: Ensnaring Strike); `status`: the condition the bearer gives itself by
 *                                               ending it (§49,
 *                                               Alchemist's Fire: "by giving yourself the Prone condition"); §288: `spell` — the
 *                                               effect dropped, the spell ends (caster's concentration); `turnStart` — the action
 *                                               is offered to the bearer at the start of its turn (Maze: banished, its token is
 *                                               hidden)
 *     afterSmite?: { effect, smites? }           §273: when one of the named smites (identifiers; all without `smites`) of its
 *                                               bearer
 *                                               hits, this effect of the item is applied to it ("Shielding Smite")
 *     wardsConditions?: { types?, statuses }     §268: the bearer of an effect of the item is immune to these conditions when they
 *                                               come from a creature of these types, from any source without `types` (Protection from Evil and Good)
 *     noAttacksOrSpells?: true                  §269: the bearer of an effect of the item can neither attack nor cast (Gaseous
 *                                               Form) — a legality issue, the item itself excepted; `noObjects?: true`: nor use the objects it carries
 *     noTeleport?: true                         the bearer of an effect of the item cannot teleport (Dimensional
 *                                               Shackles): forceable refusal of the teleports that the engine knows
 *     noSpells?: true                           §284: the bearer of an effect of the item can neither cast spells nor take the
 *                                               Magic action (Befuddlement) — a legality issue on spells and magic items
 *     panic?: { effect?, drop?, endsAt? }      §285: the bearer of an effect of the item (`effect`: that one) takes the Dash action
 *                                               and moves away from the caster on each of its turns; `drop`: it drops what it holds
 *                                               on the failed save; `endsAt` ({ distance, units }): the effect ends at this
 *                                               distance from the caster, out of its sight (Fear, Eyebite)
 *     confusion?: <effect id>                   §285: the bearer of this effect rolls 1d10 at the start of its turn (Confusion
 *                                               table)
 *     noBonus?: <effect id>                     §285: the bearer of this effect has no Bonus Action (Confusion)
 *     forcedAttack?: <effect id>                §285: at the start of its turn, the bearer must make a melee attack against a
 *                                               creature that the caster chooses (reminder; Crown of Madness)
 *     upkeep?: true                             §285: on its later turns, the caster maintains the spell with a Magic action (menu
 *                                               of its token), else its concentration drops at the end of its turn (Crown of
 *                                               Madness)
 *     keepsProne?: true                         §285: the bearer of an effect of the item cannot end the Prone condition
 *                                               (Tasha's Hideous Laughter)
 *     knownToOrigin?: true                      §284: the bearer of an effect of the item cannot Hide from the item's caster, and
 *                                               the Invisible condition is of no use to it against the caster (Mind Spike)
 *     singleAttack?: true                       §267: the bearer of an effect of the item makes only one attack per Attack action
 *                                               (Slow; an NPC with Multiattack keeps its plan)
 *     spellFailure?: { chance, component? }     §283: a spell cast by the bearer of an effect of the item fails on a d100 ≤ chance
 *                                               (only if it has the named component: Slow, 25 % for "somatic") — nothing
 *                                               is cast or spent, like a countered spell (runtime/engine/gates.mjs)
 *     spellFailure?: { save, component? }       Arcana family 3: instead of the d100, a saving throw of this ability (`con`)
 *                                               against the spell save DC of the effect's origin; failed, the spell is lost
 *                                               before anything is spent (slot kept, action lost), as above (Power Word Pain)
 *     untypedDamage?: <type>                    §283: a damage roll of the item that the data leaves without a type takes this one,
 *                                               before the roll (Otiluke's Freezing Sphere: 10d6 without a type → Cold; Resistances
 *                                               and Immunities apply)
 *     banishes?: [effect ids]                   §265: these effects of the item transport their bearer to a demiplane — token and
 *                                               combatant hidden while they last, return to the space left (or to the nearest
 *                                               free one) when they drop (Banishment, Banishing Smite)
 *     endsWhen?: { armor?: "any"|"heavy"|[light|medium|heavy], apart?: { distance, units, at?: "move"|"casterTurnEnd" }, zeroHp?:
 *       true|"bearer"|"caster"|"either",
 *                  unaffected?: "failedSave"|"noHits"|"noTargets", spell?: true, casterTargetsOther?: true, allyDamages?: true,
 *                  healedByMagic?: true, tempHpGone?: true|[effect ids], usesSpent?: [effect ids], unperceived?: true, reused?: true, leavesArea?: true }
 *                                               §258: generic ends (core/effects/endings.mjs, runtime/effects/endings.mjs) — the
 *                                               item's effect
 *                                               ends when its bearer dons armor (`heavy`: heavy; Mage Armor, Rage),
 *                                               when bearer and caster are separated by more than `apart` (on each move, or
 *                                               at the end of the caster's turn: Warding Bond, Compelled Duel), when one of the two
 *                                               drops to 0 HP (`zeroHp` ; `"caster"` : the caster only, Warding Bond);
 *                                               `unaffected`: the use affected nobody, the
 *                                               concentration drops (setting `endUnaffected`); `spell`: the end holds for the whole
 *                                               spell (its concentration, or its effects on each creature), not for this bearer
 *                                               alone; §270 `casterTargetsOther`: the caster attacks another creature, or casts a
 *                                               spell on another enemy; `allyDamages`: an ally of the caster wounds the bearer
 *                                               (Compelled Duel); §495 `healedByMagic`: the bearer receives magical healing (spell,
 *                                               magic item, potion, feature declared `magical`); Arcana lot 4 `tempHpGone`: the
 *                                               bearer's Temporary Hit Points run out ("as long as it has Temporary Hit Points":
 *                                               Durable Summons); F2: a list of effect ids limits it to those effects; `unperceived`: the bearer can neither see nor hear the caster,
 *                                               judged when a token moves and at each turn change (Hypnotic Presence); `reused`:
 *                                               the activity that placed the effect is used again by its owner (Grasping Shot:
 *                                               "until you use this option again"); `leavesArea`: the
 *                                               bearer of a caster mark stands outside every area the mark holds (Tiny Hut: "the
 *                                               spell ends if you leave the Emanation"; adapter/areas/held-areas.mjs)
 *     effectThen?: { <effect id>: <effect id> }
 *                                               when the first effect of the item ends on a creature, the second is applied to it
 *                                               (Haste: "when the spell ends, the target is Incapacitated…", §42.2)
 *     blocksHealing?: true                      the bearer of an effect of the item does not regain HP (Chill Touch, §23)
 *     blocksTempHp?: true | [effect ids]       §505 (B25): does not receive Temporary Hit Points — the creature that carries the
 *                                               trait, or the bearer
 *                                               of an effect of the item (swarms: "can't gain Temporary Hit Points")
 *     noOpportunityAttacks?: true|string[]      the bearer of an effect of the item (or of these effects: Staggering Blow) makes no
 *                                               Opportunity Attacks (Shocking Grasp)
 *     byWounds?: { healthy, wounded }           two activities (ids): the damage is that of `wounded` against a wounded target,
 *                                               of `healthy` otherwise, whichever is used (Toll the Dead, §23)
 *     oneAttack?: true                          the item's enchantment holds for one attack: the attack is offered at once, and
 *                                               the enchantment drops after it (True Strike, §23)
 *     martialArts?: true                        Martial Arts (§24): an Unarmed Strike can be paid for with the Bonus Action
 *     flurry?: { activity, strikes, weapons? }  Flurry of Blows (§24): the activity (or one of a list, §438) opens `strikes` free
 *                                               strikes;
 *                                               `weapons`: weapon attacks too (War Priest, §27)
 *     stunningStrike?: { activity, focus }      Stunning Strike (§24): after a hit, once per turn, the item's save
 *                                               against one use of the item `focus` (identifier)
 *     openHand?: { addle, push, topple }        Open Hand Technique (§24): after a hit of the Flurry, one of the three activities
 *     smite?: { damage, fiends?, save?, effect?, ranged?, burst?, saveAtMostHp?, replaces?, onMiss?, blast? }
 *                                               smite spell (§25): offered on the damage roll of a melee hit, its dice
 *                                               (activity `damage`, or `fiends` against a Fiend or an Undead) are added to the
 *                                               roll, then the save `save` plays on the target; `effect`: the item's effect applied
 *                                               to the target hit, without a save (burn of Searing Smite, §42.2);
 *                                               `saveAtMostHp` (§262): the save only plays if the hit leaves the target at this
 *                                               number of HP or fewer (Banishing Smite: 50); §288: `replaces` — its dice
 *                                               replace those of the weapon; `onMiss: "half"` — offered after a miss too, the
 *                                               target takes half; `blast` — each creature within `radius` of the target makes the
 *                                               save `ability` against the dice of the activity `activity`, half on a success
 *                                               (Lightning Arrow)
 *     healsDownedMax?: true                     the bearer of the item heals for the maximum of the dice a creature at 0 HP, with a
 *                                               spell or a Channel Divinity (Return to Life of the Grave Domain, §19.9)
 *     dispel?: true                             Dispel Magic (§37.2): the ongoing spells on the targets end —
 *                                               automatically up to level 3 or that of the slot, else through a check with
 *                                               the spellcasting ability against DC 10 + level (core/spells/dispel.mjs)
 *     dispel?: { upTo, beyond?, keepBySlot? }   §496: bounded dispelling — automatically up to level `upTo` (whatever
 *                                               the slot); beyond, `beyond: "none"`: nothing, without a check, `"check"` (default):
 *                                               the check above; `keepBySlot: true`: the creature concentrating on a spell that
 *                                               would end can, with its Reaction, expend a slot of level 1+ to keep it
 *     counter?: { level? }                      counterspell in the 2014 manner (§66, SRD 5.1): the item, used in reaction at the
 *                                               `castsSpell` gate, automatically makes a spell of level `level` or lower fail
 *                                               (default: the item's level); beyond, check with the spellcasting ability of the one
 *                                               who counters, DC 10 + the spell's level (core/spells/counter.mjs) — no save by the
 *                                               caster
 *     contest?: { activity?, skill, against | dc, effect, exclusive? }
 *                                               contest (§72, Insightful Fighting): the author rolls `skill`, the target the
 *                                               best of `against` (on its player's client if connected); won, the effect `effect`
 *                                               of the activity is applied to it (`exclusive`: those applied elsewhere drop)
 *                                               `dc` instead of `against`: a fixed DC, without a roll from the target (Chain, Rope)
 *     escapeCheck?: { ability?, skill?, dc, dcByActivity? }
 *                                               the check that frees a creature from the Restrained effect this item placed, when
 *                                               the item's text gives it without an enricher (Chain: Acrobatics DC 18) — read
 *                                               before the text (adapter/effects/escape.mjs); `dc`: a number or a roll-data formula;
 *                                               `dcByActivity`: { activity id → DC } when the DC follows the activity that placed
 *                                               the effect (a trap with one activity per level bracket), `dc` otherwise
 *     zoneCharges?: n                           the lasting area drops after n triggers (§75); §303: or a formula of the cast
 *                                               level (Cordon of Arrows: "2 * @item.level")
 *     pendingDie?: { activity, against: "melee"|"target" }  §89: the activity promises its die to the next damage roll of an
 *                                               attack of the author this turn, in melee or against the designated target (Lunging
 *                                               Attack, the Battle Master's Feinting Attack; runtime/characters/maneuver-dice.mjs)
 *     maxDamage?: { activity, weapons?, refundOnHit? }  §279: the activity promises the maximum of the dice to the author's next
 *                                               attack this turn with a weapon of these kinds (`weapons`: "unarmed", "simpleM",
 *                                               "improv"… — WEAPON_KINDS); on a hit, `refundOnHit` gives back the uses that the
 *                                               activity cost; on a miss, the promise is lost
 *                                               (runtime/characters/maneuver-dice.mjs)
 *     hitFollowUp?: { use: [{ item, activity }], choose?, weapons? }
 *                                               §373: after a hit (attack with these kinds of weapon), the author can
 *                                               use for free against the target still standing up to `choose` (1) of the
 *                                               listed activities (item by identifier) — Crusher: Grapple or Shove of
 *                                               the Unarmed Strike. Several items: a single question, the union of the
 *                                               activities, the greatest `choose`
 *     maxNextHit?: true | <effect id>           §279: the bearer of an effect of the item takes the maximum of the dice of the next
 *                                               attack that
 *                                               hits it, then the effect ends; §372: an id — only the bearer of this effect
 *     grappleSize?: { bonus?, dragFree? }       §281: the author counts as `bonus` sizes larger for Grapple and Shove; it drags
 *                                               at no extra cost a victim at most `dragFree` sizes larger than it ("Heavyweight": 1
 *                                               and 0)
 *     inescapable?: true | { activity }         §281: the saves against its Grapple or its Shove, and the checks to escape its
 *                                               grip, have Disadvantage ("Inexorable"); §374: `{ activity }` — only if
 *                                               the grappler wants it, before the roll, by paying what this activity of the item
 *                                               costs
 *     grappleCover?: "half"|"threeQuarters"     §281: while it grapples a creature, this cover against the attacks of the creatures
 *                                               it does not grapple ("Flesh Shield"); fact `source.grappledByTarget` to react at
 *                                               the end of the turn of an enemy it grapples (`enemyTurnEnd`)
 *     weaponDamageTypes?: { weapons, types }    §279: an attack of the author with a weapon of these kinds can take one of these
 *                                               damage types, offered with its own before the roll (like `spellDamageTypes`)
 *     attunedStrike?: { reach, types, save, move }  #172: the feature enchants itself through dnd5e; while it is on, the bearer's Unarmed
 *                                               Strikes reach `reach` farther and may deal one of `types`; after such a hit, the save of
 *                                               the activity `save` is offered, a failure pushes or pulls up to `move` (keys-monk.mjs)
 *     rolledAc?: { activity, effect, to? }      §89: the activity rolls the die of its `roll` and applies the item's effect to the
 *                                               author, the AC bonus written in it (Evasive Footwork); §90 `to: "choose"`: on the
 *                                               author or on the targeted creature, as the author chooses (Bait and Switch)
 *     swapPlaces?: { activity, teleport?, maxSize? }
 *                                               §90: the activity swaps the places of the author and of the targeted creature (Bait
 *                                               and Switch: 1.5 m of the author's movement, without Opportunity Attacks). Arcana
 *                                               lot 7 (F6): `activity` may be a list; `teleport: true` — a teleport swap as far as
 *                                               the activity reaches, no movement spent, nothing without a target (Benign
 *                                               Transposition, Fiendish Swap); `maxSize` (with `teleport`): the other creature is
 *                                               at most this size (forceable)
 *     sweep?: { activity }                      §90: after a melee hit (weapon, unarmed), the author can deal the die
 *                                               of the activity, of the hit's type, to another creature within 1.5 m of the target
 *                                               and within reach, if the roll would have hit it (Sweeping Attack); the activity
 *                                               pays
 *     commandStrike?: { activity }              §90: the activity orders the targeted creature to make a weapon attack with its
 *                                               Reaction, its die promised to the damage (Commander's Strike; with
 *                                               `replacesAttack`)
 *     selfZone?: { <activity id>: { type, size, units } }   the template of an activity that has none in the data (§86,
 *                                               Yolande's Regal Presence: 10 ft emanation on self) — placed automatically (§47);
 *                                               §91: outside a self range, placed with the mouse (Forbiddance)
 *     zoneAffects?: "enemy"|"ally"              whom the item's area affects, when the data does not say (§86: "a
 *                                               creature that you can see… you can force it" — allies spared)
 *     casterEffects?: { <activity id>: [effect ids] | { choose: [ids] } }   F2: on use, these effects (F5: one of them, chosen) on the caster
 *                                               (tied to its concentration); to be listed in `dropsEffects` too, so that the area does not give them
 *                                               to the creatures it covers (Cacophonic Shield: the Resistance is the caster's)
 *     zoneCarries?: [effect ids]             F2: the item's area carries these effects of the item to every creature it affects (neither the spared
 *                                               ones nor the caster) while it stays in it, and removes them when it leaves or when the area ends
 *                                               (Dirge: the block on healing; Spellfire Storm: the loss of spells)
 *     dropsEffects?: [effect ids]             §334: these effects of the item are never applied — the data has the wrong condition
 *                                               ("Draconic Strike": Prone instead of Frightened, which the text applies)
 *     noDamage?: [activity ids]                 the engine does not roll the damage of these activities (§81, Ensnaring Strike: the
 *                                               data puts some on the save, the text only gives some at the start of turns)
 *     wardsAtZero?: true                        the spell's effect makes the bearer drop to 1 HP instead of 0, then ends (§73,
 *                                               Death Ward)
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
 *     stableAtZero?: true                       a target that the attack drops to 0 HP is Stable: neither Death Saving
 *                                               Throw nor death, even an NPC (§71, the Vampire Familiar's "Umbral Dagger")
 *     effectsIf?: condition                     the attack's effects only pass if the condition holds for the target,
 *                                               judged after the damage (§71: `{ "target.atZero": true }`)
 *     storm?: { bonus? }                        storm (§70, Call Lightning): the item's area is a cloud that
 *                                               stays (concentration); each cast aims a bolt (`bolt`) under it;
 *                                               `bonus`: dice added when the storm was already there (question at casting);
 *                                               `strike` (§469): the activity of the bolt when that of the casting only
 *                                               places the cloud (Handbook 3.0.0); `stormStrike`: its "storm already
 *                                               there" variant, which already carries the extra die (no `bonus` added)
 *     difficultTerrain?: { types?, cost?, fromPulse? }
 *                                               the spell's area is Difficult Terrain (§69) — `fromPulse`: only from
 *                                               this replay of `casterPulse` on (Storm of Vengeance); `cost` (§172): another
 *                                               multiplier than ×2 (Wall of Thorns: ×4), through the "movement cost"
 *                                               behavior of the V14 core in place of dnd5e's; else the behavior
 *                                               `dnd5e.difficultTerrain` set on the region if the data does not have it
 *                                               (premium Player's Handbook: Entangle, Spike Growth…); magical;
 *                                               `lingers: "casterNextTurnEnd"` (§261): an instantaneous area leaves this
 *                                               terrain until the end of the caster's next turn (Ice Storm);
 *                                               `enemiesOnly` (§403): the caster's disposition passes at no cost
 *                                               (Conjure Minor Elementals: "for your enemies")
 *     encloses?: true                           §232: an effect of this item encloses its target (Otiluke's Resilient Sphere) —
 *                                               nothing reaches it from outside, it reaches nothing outside ("not affected"
 *                                               resolutions, clicks refused).
 *     willingFails?: true                       §232, #463: a willing creature may fail the save without a roll — each target that is not
 *                                               an enemy is asked when the resolution opens (its player, else the GM).
 *     zoneEffects?: true                        the activity's effects are borne while one is in its area (§37.4,
 *                                               Silence): `applyActiveEffect` behavior of the core (adapter/areas/zone-effects.mjs)
 *     rollBonus?: { activity, on, skills? }     a die that the creature adds to ITS roll, after seeing it (§38, Dark One's Own
 *                                               Luck): the activity's roll (`roll.formula`), which spends its consumptions;
 *                                               #354 `formula: "2d4"` — the dice, when the activity pays the use but carries no
 *                                               roll (an importer's utility activity); it wins over the activity's own formula ;
 *                                               `on`: "save" (failed, read by the engine), "attack" (missed, §90 Precision Attack),
 *                                               "check" (any check, as soon as rolled), "initiative" (§90); `skills`: the only
 *                                               skills whose check counts (Ambush: ["ste"]); §94 `statuses`: a
 *                                               save only to avoid or end one of these conditions ("Survivor");
 *                                               §129 `luck: true` — no die of the activity: the d20 is rerolled and the better
 *                                               kept (Lucky: Advantage, decided after seeing the roll); the positive difference is
 *                                               added; survey of the gaps `reroll: { bonus, during }` — without an activity: the
 *                                               d20 rerolled, `bonus` added, the new roll imposed, once per effect of the item
 *                                               `during` (Fanatical Focus: failed save in Rage, bonus of the Rage damage)
 *                                               §280: `reroll: { bonus?, advantage? }` WITH an activity — it pays for the reroll
 *                                               of a failed roll, the new one imposed (Indomitable); `advantage: true` — the new
 *                                               roll has Advantage (Countercharm); `failRefund: true` — the die added to a check
 *                                               that still fails
 *                                               (DC known): what the activity cost comes back, the item loses one use
 *                                               ("Bravado");
 *                                               `abilities` also holds for checks (the check's ability)
 *                                               `spellAttack: true` — only a spell's attack roll (Seeking Spell)
 *                                               Arcana lot 5 (F3/F5), every option opt-in: `on: ["concentration"]` — a failed
 *                                               Concentration saving throw (Ring of Dedicated Focus; with `succeed`: Scholar's
 *                                               Anchoring Bangle) ; `reroll.natural: n` — offered on that natural d20 only (Lucky
 *                                               Foot: 1) ; `magic: true` — a save against a spell or a magical effect (Spell
 *                                               Resistant) ; `withItem: true` — an attack made with this item (Keyholes Dagger) ;
 *                                               `others: { range, units, allies? }` — also another creature's failed roll, a
 *                                               creature the bearer sees within range (Arcane Omens, Reweave Fate; a Reaction is
 *                                               spent when the activity is one; Arcana lot 9, `allies: true`: an ally's roll only,
 *                                               not the bearer's own — Defensive Divination) ; `then: <activity>` — used on the
 *                                               creature whose roll it was once the roll succeeds (Reweave Fate) ; `destroys: true`
 *                                               — the item is removed once the activity has spent its last use (Lucky Foot)
 *     transpose?: { summon }                    swap one's place with the piloted summon of the item `summon` (identifier),
 *                                               when the Bonus Action creates or moves it (§38.2, Trickster's Transposition;
 *                                               core/summons/pilot.mjs)
 *     portent?: { dice }                        Portent (§36): `dice` d20s noted on each Long Rest (Portent: 2; Greater
 *                                               Portent: 3), which can replace a D20 Test (core/characters/portent.mjs)
 *     metamagic?: { activity, kind }            Metamagic option (§32): the activity records `kind` for the next spell of
 *                                               the sorcerer (`METAMAGIC_KINDS`)
 *     endurance?: true | { effect?, tempHp?, restores? }
 *                                               Relentless Endurance (§31): dropped to 0 HP without being killed outright, the
 *                                               bearer stays at 1 HP, one use of the item spent; §371: then `effect` (effect of the
 *                                               item) applied to it, `tempHp` (formula, actor's data) as Temporary Hit Points if
 *                                               they exceed its own, the uses of the items `restores` (identifiers) given back
 *     replacesAttack?: true | string[]          the activity replaces one attack of the Attack action (Breath Weapon, §31); a list:
 *                                               these activities only (§188, Oil: the throw, not the spreading on the ground)
 *     hitRider?: { damage?, effect?, status?, sizeAtMost?, slot?, weapon?, oncePerTurn?, save?, item?, whileActive?, ammunition? }
 *       | [...]
 *                                               Arcana lot 6: `ammunition: true` — only an attack that fires ammunition;
 *                                               `oncePerTurn: "<key>"` — one mark per turn shared by every item that names it
 *                                               boon offered on the damage roll of an attack that hits, against one
 *                                               use of the item (Giant Ancestry, §31): the dice of the activity
 *                                               `damage`, then the effect `effect` of the item or the condition `status` applied to
 *                                               the target (of size `sizeAtMost` at most — the damage holds whatever the size).
 *                                               `slot: "pact"`: costs a Pact Magic slot instead of a use (dice
 *                                               read at the slot's level); `weapon`: only with a weapon enchanted
 *                                               by the item of this identifier ("pact-of-the-blade"); `oncePerTurn` (Eldritch
 *                                               Smite, §47 bis); §78: `save` — the item's save activity,
 *                                               played afterwards against the target still standing; `item` — only with
 *                                               the weapon of this identifier; §129 `unarmed` — only an Unarmed Strike;
 *                                               `push` — the target hit is pushed `{ distance, units }` away (Tavern
 *                                               Brawler); §132 `melee`, `shield` (shield equipped), `damageType` (the attack deals
 *                                               some), `sizeAbove` (target at most N sizes larger); an item without a maximum of
 *                                               uses is
 *                                               offered without counting ("Dive": for the GM to judge the trajectory); §87: `pays`
 *                                               — the identifier of the item one use of which pays for the boon (the maneuvers: the
 *                                               dice of `combat-superiority`); `weaponDamage` — the dice have the weapon's damage
 *                                               type; a boon with `sizeAtMost` only plays its save against a target small enough
 *                                               §372: a list of exclusive options of the same item (at least two, each with
 *                                               `name`, the activity that names it), which share its "once per turn" mark;
 *                                               `formula` — dice of its own ("1d12"); `weapons` — only an attack with these
 *                                               kinds of weapon (`WEAPON_KINDS`); `perTurn: { count, while }` — the limit per
 *                                               turn goes to `count` while an effect of the item `while` is borne (with
 *                                               `oncePerTurn`)
 *     cellWall?: true                           §172: wall one cell thick (Wall of Thorns, Blade Barrier) — laid on a
 *                                               row of cells (centres, no diagonal, ends extended by half a cell); its
 *                                               ring, drawn from a disc, is a band inside the circle
 *     coverThrough?: degree | { degree, against }  §172: the area gives this cover ("half", "threeQuarters", "total") to whoever is
 *                                               behind it (a line between the attacker and the target that crosses it, neither of
 *                                               them inside) — Blade Barrier; `against: "rangedWeapon"` (§173): against
 *                                               ranged attacks with a weapon only (Wind Wall: the projectiles miss)
 *     thinWall?: true                           §173: a thin wall (Wind Wall, Wall of Stone, of Ice, of Force, Prismatic Wall) —
 *                                               laid without diagonals; on appearing, the creatures whose space touches the wall
 *                                               are in the area; one "enters" it by crossing it; the disc of a globe becomes a thin
 *                                               ring
 *     wallAura?: { distance, units, activity, on }  §173: an area of `distance` on both sides of the wall, which replays the sister
 *                                               activity at the moments `on` (Prismatic Wall: blinding save within 6 m)
 *     wallSide?: { distance, units }          §169: wall with a burning face (Wall of Fire) — laid without diagonals; on appearing,
 *                                               save by the creatures whose space touches the wall; afterwards, without a save:
 *                                               whoever crosses it (once per turn), whoever ends its turn within `distance` of the
 *                                               burning side (separate region, flippable from the caster's menu)
 *     pointWall?: false                         §162: a "wall" template that is not a wall (portals, doors) — no laying by points
 *     walls?: { move?: false, sight?: true, activities? }  §162: the area placed by the item raises core walls (along a wall laid
 *                                               by points, else on its outline): they stop movement (unless `move: false`) and,
 *                                               with `sight`, sight and light; `activities`: only the areas of these activities
 *     blink?: <effect id>                         §161: Blink — the spell's effect carries the duration; 1d6 at the end of the
 *                                               turn, 4–6: Ethereal until the start of the next turn (runtime/spells/blink.mjs)
 *     globe?: { radius, units, maxLevel, everywhere? }  §161: while the caster bears an effect of the item, a spell of level
 *                                               `maxLevel`
 *                                               or lower cast from outside the Emanation affects nobody in it (Globe of
 *                                               Invulnerability);
 *                                               §163 `everywhere`: wherever it is cast from, and no spell is cast in it (Antimagic
 *                                               Field)
 *     magical?: true                            §436: the item's activities are magical (Magic action, magical effect of a
 *                                               monster): dnd5e's `antimagic` status refuses them to whoever stands in it and
 *                                               protects whoever stands in it
 *     antimagicZone?: true                      §436: the region of an activity of the item receives the system's `dnd5e.antimagic`
 *                                               behavior when the activity lacks it (the Handbook's Antimagic Field, Antimagic
 *                                               Cone)
 *     recastCost?: "bonus"|"action"             §164: the cost of a recast during concentration (Swift Quiver: a Bonus Action)
 *     levitate?: { effect, height, units }      §164: the bearer rises by `height` as the effect is applied, comes down as it drops
 *     takesFlight?: { effects, only? }          these effects make their bearer fly; it lands or falls at their end (keys-flight.mjs)
 *     prismatic?: { indigo, violet }            §164: a d8 per target chooses the colour — 1 to 5: the damage type (Fire, Acid,
 *                                               Lightning, Poison, Cold); 6: the effect `indigo`, 7: the effect `violet`, without
 *                                               damage; 8: two rays (Prismatic Spray); `all` (§173): all the layers at once
 *                                               (Prismatic Wall crossed); `activities`: only for these activities
 *     barrier?: { radius, units, exceptTypes? }  §163: a creature (outside `exceptTypes`) does not enter the Emanation, nor strikes
 *                                               into it in melee without reach (Antilife Shell, adapter/areas/barriers.mjs)
 *                                               O9h (§363): `onlyTypes` — only these creatures are stopped; `shields` — they affect
 *                                               nothing inside (no action reaches them there); `endsOnContact` — the emanation
 *                                               drops if its bearer moves in such a way as to put one inside (Scroll of Protection)
 *     seesInvisible?: true                      §161: the bearer of an effect of the item sees Invisible creatures (See
 *                                               Invisibility) — simulated vision and flat condition of the attack
 *     seesThroughOwnDarkness?: true             §447: the bearer sees normally through the magical darkness (`light.darkness`)
 *                                               that one of ITS spells placed: rules (`canSee`, `canSeePoint`, search) and screen
 *                                               (the "Devil's Sight" mode, without limit in this darkness) — "Power of Shadow"
 *     oncePerCastRules?: true                   #291 (§569): the dnd5e rule bonuses (`dnd5e.bonus`, dnd5e 6.1) of this item's
 *                                               effects go to one damage roll per cast, not to every ray or dart (Elemental
 *                                               Affinity: Fire, Player's Handbook 3.0.0) — runtime/spells/once-per-cast.mjs
 *     sense?: {…} | [{…}]                       a sense that the item gives its bearer, outside those of its sheet
 *                                               (core/vision/senses.mjs)
 *       kind: "locate" | "sight"                `locate` — the position of the target is known without it being seen (it stays
 *                                               "unseen" for the attack); `sight` — counts as a sight: not of an Invisible
 *                                               target, nor through fog or an area of darkness. A declared sight
 *                                               IGNORES LIGHT: it sees in ordinary darkness up to its range, and, without
 *                                               `needs: "sight"`, even when its bearer is Blinded — closer to Blindsight
 *                                               than to sight; add `needs: "sight"` for it to go out when Blinded
 *       range: 30, units?: "ft"                 rule range, converted to the grid
 *       via?: "effect", fromEffect?: "<id>"     carried by an effect of the item on its bearer (a spell, an activated power), that
 *                                               one only if `fromEffect`; without `via`: by possession of the item
 *       walls?: false                           false — passes through walls; absent — a sight wall stops it
 *       detects?: <condition>                   facts about the target (`target.*`); absent — any creature
 *       magic?: true | "<school>"               magical sense, from a spell of this school: `wardsDetection` can stop it
 *       reveals?: "presence" | "aura"           `presence` — the presence is known, not the position; `aura` — the creature already
 *                                               seen that carries what the sense detects is marked, nothing more
 *       through?: ["darkness"]                  for `sight`: this sight pierces darkness (never fog)
 *       needs?: "sight" | "hearing"             off while the bearer is Blinded (`sight`) or Deafened (`hearing`)
 *     wardsDetection?: ["magic" | "<school>"…]  the bearer of an effect of the item is not found by magical senses (`magic`),
 *                                               or by those of the spells of these schools
 *     detectedAs?: ["<creature type>"…]         for the senses (`sense.detects`), the owner of the item also counts as these
 *                                               types — never for the attack or the save
 *     senseNeeds?: { <mode>: "sight"|"hearing" }  this sense of the owner's sheet (detection mode: `blindsight`…) is off
 *                                               while it is Blinded (`sight`) or Deafened (`hearing`)
 *     hpTiers?: [{ atMost?, damage?: false, effects?, statuses? }]
 *                                               §160: the outcome by the target's HP BEFORE the damage — the first tier that holds
 *                                               (`atMost` absent: all); none: neither damage nor effect. `damage: false`: no
 *                                               damage; `effects`: only these effects of the activity; `statuses`: conditions
 *                                               applied ("dead": HP to 0); K2 (§323): `zero: true` — HP to 0, the 0 HP rule decides
 *                                               (Death Gaze); `activities`: the tier only holds for these activities of the item
 *     endsCurses?: string[]                     §160: the use ends on the target the effects that came from items of these
 *                                               identifiers (Remove Curse: Bestow Curse, Hex)
 *     tempHpPool?: number                       §160: that many Temporary Hit Points split in equal shares between the targets
 *                                               (Power Word Fortify: 120)
 *     standsWithReaction?: true | "moving"      §401: a Prone target can stand up with its Reaction (Power Word Heal); the
 *                                               question goes to its player, else to the GM; "moving": only if its Speed is not 0
 *     revivesFull?: true                        §160: the target comes back at its Hit Point maximum (Resurrection, True
 *                                               Resurrection)
 *     noActions?: <effect id>                     §158: the bearer of this effect of the item has neither action nor Bonus Action
 *                                               (Stinking Cloud)
 *     oneThingPerTurn?: <effect id>               Daze: the bearer of this effect of the item does only one thing on its turn —
 *                                               move, an action or a Bonus Action (core/turn/one-thing.mjs)
 *     noDash?: <effect id>                      Arcana family 3: the bearer of this effect of the item can't take the Dash action
 *                                               (a forceable refusal of the activities that take it, and of `takeBasicAction`;
 *                                               Uncertain Footing)
 *     limitedAction?: <effect id>                 §157: the bearer of this effect of the item has, on each of its turns, a limited
 *                                                        action
 *                                               (Haste:
 *                                               one weapon attack only, Dash, Disengage or Hide) — core/turn/turn.mjs
 *     saveDisadvantageFor?: string[]            §157: the targets of these creature types make the item's save with Disadvantage
 *                                               (Shatter: "construct")
 *     saveDisadvantageAgainst?: { subtypes }    the bearer of the item (equipped, attuned if it requires it) makes with
 *                                                        Disadvantage the
 *                                               saves imposed by a creature of these subtypes (Demon Armor)
 *     spellSaveDisadvantage?: <effect id>       the bearer of this effect of the item makes its saving throws against the spells of
 *                                               the creature that placed it with Disadvantage, as long as it lasts (Focused Strike)
 *     halfOnMiss?: true                         §157: the item's missed attack deals half its damage, without effect (Melf's Acid
 *                                               Arrow: "on a miss, half as much of the initial damage only") — like Potent Cantrip
 *     potentCantrip?: true                      Potent Cantrip (§28): a damage cantrip of the bearer, missed or saved against,
 *                                                        deals
 *                                               half the damage, without effect
 *     sculptSpells?: true | { school?, count?, self?, area?, features?, bonded? }
 *                                               Sculpt Spells (§28): in an Evocation spell with a save of the bearer, up to
 *                                               1 + its level allies succeed automatically and take nothing. Arcana lot 9 (F14),
 *                                               the object form: `school` (null: any), a fixed `count`, `self` (the caster too),
 *                                               `area` (only with a template), `features` (a feature's or item's activity too),
 *                                               `bonded` (only the wearer of an item of the same identifier, one use spent on each)
 *                                               — core/characters/sculpt.mjs
 *     givesInspiration?: { activity, self? }    Arcana lot 9 (F15): using that activity gives Heroic Inspiration to its targets
 *                                                        (`self`:
 *                                               to the user, the targets ignored)
 *     supremeHealing?: true                     the bearer heals for the maximum of the dice with a spell or a Channel Divinity
 *                                                        (§27)
 *     stabilizes?: true                         using the item stabilizes the target at 0 HP, without a check (Healer's Kit, §50)
 *     carriedLight?: { bright, dim, units, angle?, animation?, burn?, fuel?, sunlight?, hands?: false, worn?: true }
 *                                               a light source that one carries (§52: lamp, lanterns, torch, candle) —
 *                                               its utility activity lights it or puts it out; `angle`: a cone (Bullseye Lantern);
 *                                               `sunlight` (Core#289): its light is sunlight, as `light.sunlight` (Sun Blade)
 *     kindles?: true                            the item lights or puts out a carried source, as chosen (Tinderbox, §52)
 *     scatter?: true                            §187: an object spread on the ground (Caltrops, Ball Bearings) — its area lasts
 *                                                        with no duration,
 *                                               does not act when placed, stops whoever enters it on its first cell and is picked
 *                                               up out of combat
 *     flammable?: { damage, type, rounds, seconds, on, ground?, frees? }
 *                                               §188: the item's area catches fire (Fire damage taken inside, fire area placed on
 *                                               it, flame carried into contact) and burns `rounds` rounds — until the end of the
 *                                               same turn — or `seconds` out of combat: `damage` of `type` at the moments `on`,
 *                                               once per turn, then it disappears; `ground`: the area stays on the ground until
 *                                               then (Oil, no duration); `frees`: the condition it applied drops with it (Web)
 *     climbsCeilings?: true                     §194: the item (or the effect it applied) gives walking on ceilings
 *     grantsSpeeds?: { <speed>: "walk" | number }
 *                                               §195: the bearer has this speed ("equal to your Speed": "walk"), through an effect
 *                                               that the active GM keeps on the actor while the item is there — the data has none
 *                                               (Athlete)
 *     climbsOnTurn?: true                       §195: "Run on the wall" — vertical surfaces during its turn, without a check,
 *                                                        without
 *                                               armor or shield; it falls if it ends its turn on the wall (Acrobatic Movement)
 *     slippery?: true                           §195: the item's area is a slippery surface (Grease, Oil)
 *     notOnSlippery?: true                      §195: the item does not give walking on ceilings on a slippery surface (Slippers)
 *     discipleOfLife?: true                    a healing spell cast with a slot restores 2 + the slot's level more to
 *                                               each creature healed (§27)
 *     blessedHealer?: true                      the same spell, if it heals another creature, restores 2 + the level to the caster
 *                                                        (§27)
 *     targets?: { types?, unaffectedIf? }       whom the action can affect (§16.8): `types` = creature types allowed
 *                                               ("a Humanoid"); `unaffectedIf` = condition (facts of the moment, the
 *                                               target as `target`) that leaves it out of reach (Sleep: immunity
 *                                               to Exhaustion) — neither save, nor damage, nor effect
 *     spellTargets?: { <"cast" activity id>: { types?, unaffectedIf? } }
 *                                               what the item says about the targets of the spell that this activity casts (Ring of
 *                                               Animal Influence: "Fear (affects only Beasts)") — added to `targets` of the spell
 *   }
 *
 * The STEPS of a declaration (SPEC §16, one building block each):
 *   { type: "use", target?: "source", activity? }        reaction: offer the reaction activity
 *   { type: "replay", activity? }                        lasting area: replay the activity (or a sister, by id)
 *   { type: "damage", formula, damageType }              bonus damage; damageType "weapon" = the weapon's
 *   { type: "damage", to: "source", formula?, damageType?, activity? }
 *                                                        riposte (§16.9, B9: isHit moment): the attacker takes this
 *                                                        damage — a formula and its type, or the item's damage
 *                                                        activity (id), at the level at which the spell was cast
 *   { type: "damage", to: "source", same: true | "resisted", damageType? }
 *                                                        §499 (B19): riposte of the same amount — at the isDamaged moment only,
 *                                                        `via: "effect"`: the author of the damage taken (noted on application)
 *                                                        takes as much, by type (or under `damageType`); "resisted": only the
 *                                                        parts that the bearer halved. The facts
 *                                                        `activity.*` and `damage.hasType` of the isDamaged moment of a borne
 *                                                        effect read the activity and the types of this damage
 *   { type: "save", to: "source", activity }             §86, riposte through a save (isHit moment): the attacker makes
 *                                                        the save of this activity of the item, its effects if it
 *                                                        fails it (Holy Aura: Blinded)
 *   { type: "move", mode: "push"|"pull"|"choose", distance, units }   forced movement of the target (moments hit, failedSave);
 *                                                             `choose` (#172): the author picks push or pull, up to that distance;
 *                                                        `distance`: a number, or a formula read on the source
 *                                                        ("5 + 5 * @flags.dnd5e.summon.mod", Forceful Hand);
 *                                                        `follow: true`: the source follows the target (same offset)
 *   { type: "move", mode: "random", distance, units, directions?, ifBlocked?, minSpeed? }
 *                                                        §497: in a direction rolled on a die (visible 1dN, N = number of
 *                                                        `directions` among n, ne, e, se, s, sw, w, nw; all eight by default),
 *                                                        without Opportunity Attacks (Infestation); `ifBlocked: "stay"`: nothing
 *                                                        if the whole distance is not free (by default `stop`: as far
 *                                                        as possible); `minSpeed` (in `units`): nothing if the target's Speed
 *                                                        is lower
 *   { type: "status", status }                           native condition applied to the target (moments hit, failedSave)
 *   { type: "breakConcentration" }                       §91: the target's concentration is broken (moments hit, failedSave;
 *                                                        Earthquake)
 *   { type: "mark", mark, label, seconds? }              §54: a mark applied to the target (moments hit, failedSave) — a
 *                                                        named effect (`label`: translation key), attached to the item, of
 *                                                        `seconds` seconds (Oil: "covered in oil", 1 minute)
 *   { type: "resave", …, tally: { successes, failures, status?, replaces?, effect? } }
 *                                                        §43.1: counter — the effect only drops at `successes` successes; at
 *                                                        `failures` failures no more save is replayed, the effect stays
 *                                                        and receives the condition `status` (Petrification: "petrified")
 *                                                        ; `replaces`: the condition that `status` replaces (#349, "Petrified
 *                                                        instead of the Restrained condition")
 *                                                        ; `effect` : an item effect (needs `status`, not with `replaces`) placed on the
 *                                                        bearer at the failure threshold through the ordinary application path (its own
 *                                                        duration, immunities, origin) while the counted effect ends; a bearer immune to
 *                                                        `status` gets nothing placed and the counted effect still ends (two-stage breaths)
 *   { type: "resave", …, stages: [{ effect?, status? }, …], onSuccess?: "down"|"end", critEnds?: true }
 *                                                        §495: ladder of conditions — each failure goes up one stage (an effect of
 *                                                        the item `effect`, applied separately and removed with the effect, and/or
 *                                                        a condition `status` added to the effect); each success goes down one
 *                                                        stage and, at stage 0, the effect drops (`onSuccess: "end"`: it drops at
 *                                                        once); `critEnds`: a natural 20 makes it drop
 *   { type: "resave", keep?, onFail?, unlessSeesOrigin?, advantage? } the creature replays the save; on a success, the effect drops
 *                                                        (`keep: true`: it stays); `onFail: "dodge"`: on a failure, it takes the
 *                                                        Dodge action (§37, Bestow Curse: "Cursed Actions");
 *                                                        `unlessSeesOrigin: true`: only if it does not see the caster
 *                                                        (Fear: "ends its turn without line of sight to you", §42.2);
 *                                                        `ifCompelled: true`: only after the imposed walk (§403, Compulsion)
 *                                                        `exhaustion: n` (1–6): each failed save also adds n levels of
 *                                                        Exhaustion to the bearer (Arcana, Vision of Elapsing Eons)
 *                                                        (moments startOfTurn, endOfTurn, isDamaged, with `via: "effect"`)
 *   { type: "resave", own: "choose", advantage? }        §485: reaction of the item (no `via`, with its `use` step, moment
 *                                                        enemyTurnEnd only) — the reactor replays the save of an effect it
 *                                                        bears, chosen by its player (Indomitable); to be conditioned by
 *                                                        { "self.hasSavableEffect": true }
 *   { type: "consume", side: "target"|"source" }         the mark drops at the first attack roll it concerns (§16.12,
 *                                                        B10): `target` = the one the target bears (Guiding Bolt: "the
 *                                                        next attack against it"); `source` = the one the
 *                                                        attacker bears (Vicious Mockery: "its next attack") —
 *                                                        preAttackRoll moment, `via: "effect"`
 *   { type: "uncrit" }                                   with a `use` reaction (isHit, allyIsHit): if it is taken, a Critical
 *                                                        Hit is only a hit (Sentinel at Death's Door, §19.9)
 *   { type: "reroll" }                                   §489: with a `use` reaction (isHit, allyIsHit): if it is taken,
 *                                                        the attacker rerolls its attack roll and keeps the new one — the
 *                                                        hit is judged again (a monster's Parry); "no effect against a
 *                                                        Critical Hit": { "hit.critical": false }. The riposte on a
 *                                                        critical failure of the new roll: isMissed, `free`, facts
 *                                                        { "attack.rerolled": true, "attack.fumble": true }
 *   { type: "reroll", keep: "lower" }                    Arcana lot 9: the lower of the two rolls stands (Defensive Divination,
 *                                                        allyIsHit)
 *   { type: "use", …, free: true }                       §489: the use costs the budget nothing (the riposte that is
 *                                                        part of a reaction already taken)
 *   { type: "endCondition" }                             with a `use` reaction at the gainsCondition moment: if it is
 *                                                        taken, the condition received ends (§19.8)
 *   { type: "reduce", formula }                          Arcana lot 9 (6b), takesDamage only: the bearer's Reaction rolls the
 *                                                        formula (its own roll data) and takes it off the damage of the
 *                                                        declaration's `damageTypes`, before application (Heat Tolerant)
 *   { type: "halve" }                                    with a `use` reaction at the isHit moment: if it is taken, the
 *                                                        target takes only half the attack's damage (§16.11,
 *                                                        B14: Uncanny Dodge)
 *   { type: "damage", to: "origin", formula?, damageType? }
 *                                                        the caster of the borne effect takes damage — without a formula, the
 *                                                        same amount as the bearer has just taken (isDamaged, via: "effect":
 *                                                        Warding Bond, §16.11)
 *   { type: "damage", formula, damageType, onSave? }     at an outcome (moments hit, failedSave): the target reached takes this
 *                                                        damage, rolled by the engine; `onSave: "half"` (failedSave):
 *                                                        half on a successful save, else nothing ("extra" damage of the
 *                                                        spells cast by creatures of a third-party module)
 *   { type: "damage", to: "bearer", formula?, damageType?, activity? }
 *                                                        on the turn of the bearer of an effect (startOfTurn, endOfTurn, via:
 *                                                        "effect"): it takes this damage — a formula and its type, or the item's
 *                                                        damage activity, at the cast level (Melf's Acid Arrow: "2d4 Acid
 *                                                        damage at the end of its next turn")
 *   { type: "damage", to: "self", formula?, damageType?, activity? }
 *                                                        §484: on the turn of the bearer of a TRAIT (startOfTurn, endOfTurn,
 *                                                        without via): it takes this damage, when `if` holds on it
 *                                                        (`self.inSunlight`: Sunlight Hypersensitivity, 20 Radiant at the start of
 *                                                        its turn in sunlight)
 *   { type: "lift", height, units }                   §164: at an outcome (failedSave) — the target rises to elevation `height`;
 *                                                        when the item's area drops, it falls (1d6 Bludgeoning per 3 m, 20d6 at
 *                                                        most, Prone)
 *   { type: "disarm" }                                   at an outcome (failedSave): the target drops its wielded melee
 *                                                        weapon (unequipped) — a disarm
 *   { type: "use", …, advantage: true }                  the reaction is played with Advantage (Riposte)
 *   `margin: { min?, max? }` on an outcome step          only if the target failed by `min` or more ("Chain": Prone at 5)
 *   { type: "remove" }                                   the effect that carries the declaration drops (§16, B8: Sleep,
 *                                                        Hypnotic Pattern end on damage; with `via: "effect"`)
 *   { type: "remove", currentTurn: true }                #351: at endOfTurn, the effect ends with the very turn it was placed in
 *                                                        ("on the current turn": Steady Aim); without it, it waits for the next
 *   { type: "attackBonus", formula }                     added to the attack roll ("-1d4": "Defensive Veil", §16.46;
 *                                                        preAttackRoll moment)
 *   { type: "advantage" } · { type: "disadvantage" }     a reason for Advantage or Disadvantage on the attack
 *                                                        (preAttackRoll moment; core/effects/conditions.mjs, `declared`)
 *                                                        Arcana lot 9: also with a `use` reaction before an attack roll
 *                                                        (enemyAttacks, allyAttacks, attacks: the attacker's own window — Trip) or
 *                                                        before a saving throw (allySaves, enemySaves: Prescient Intervention),
 *                                                        given to that roll
 *   { type: "interpose" }                                with a `use` reaction at the allyIsDamaged moment: the reactor takes the
 *                                                        damage in place of the creature (§78, a lycanthrope's "Interpose"; the
 *                                                        effects stay with it)
 *   { type: "redirect" }                                 §375: with a `use` reaction at the isMissed moment: the attacker makes the
 *                                                        same attack again, free, against a creature that the reactor grapples
 *                                                        ("Flesh Shield"); offered only if it grapples one
 *   { type: "cancelForSelf", ifSourceFails? }          §493 (B13): with a `use` reaction at the inArea moment: the area's damage
 *                                                        is not applied to the reactor (it alone; the other creatures of the area
 *                                                        take it); `ifSourceFails: true` — only if the author fails the
 *                                                        save of the reaction activity, which must target the source (`target:
 *                                                        "source"`: "Insect Shield", the creature's DC, Int / Wis / Cha as chosen)
 *   { type: "absorb" }                                   with a `use` reaction at the allyIsDamaged moment: the reactor's pool (key
 *                                                        `absorb`, Arcane Ward) takes the creature's damage (§38, Projected Ward)
 *   { type: "use", target: "self", activity }          §72: the reaction targets the reactor itself (Death Ward
 *                                                        cast by the "Charm Bracelet"); several `use` of the same item:
 *                                                        one button per activity, named after it
 *   { type: "use", acBonus: 5 }                          Core#452 (moment isHit): the AC this reaction gives until its bearer's next
 *                                                        turn (Shield; the effect itself comes from the activity). Its button says
 *                                                        whether the hit will miss; when it will not, the default is not to react
 *   { type: "use", target: "source", approach: true }    the reaction first reaches the source: out of reach, the reactor
 *                                                        approaches it up to its Speed, without Opportunity Attacks (§67,
 *                                                        "move up to its Speed toward the attacker and attack it")
 *   { type: "use", …, consume: false }                  the reaction is used without consuming anything of itself (the pool pays)
 *   { type: "bonus", formula }                           with a `use` reaction before an ally's attack roll (allyAttacks):
 *                                                        the die, rolled openly, added to the roll (Cosmic Omen, Weal)
 *   { type: "retarget", within, units }                 Arcana lot 8 (F12): with a `use` at the attackMisses moment — the same
 *                                                        attack again, free, against another creature the attacker sees within
 *                                                        `within` of the one missed (Curving Shot). A `use` step may carry
 *                                                        `cost: "bonus"|"action"` (paid with that instead of the Reaction)
 *   { type: "withdraw", fraction }                     Arcana family 4: with a `use` at the isMissed moment — the reactor moves
 *                                                        away from the source, up to `fraction` of its Speed, without provoking
 *                                                        Opportunity Attacks (as far as it can, the engine's path; Masterful Shots:
 *                                                        0.5)
 *   { type: "strike", attack: "ranged"|"melee" }       Arcana family 4: with a `use` at the isMissed moment, after `withdraw` — a
 *                                                        free attack with a held weapon of that kind against the source, if the
 *                                                        source is within the weapon's range (long range included) (Masterful
 *                                                        Shots)
 *   { type: "miss", ifSourceFails: true }               Arcana family 4: the attack misses only if the attacker fails the saving
 *                                                        throw of the reaction's activity (a `use` with target: "source")
 *   { type: "deflect" }                                  Arcana family 4: with a `miss` at the isHit moment — the attack made to
 *                                                        miss lands on another creature within its range (not the attacker, not the
 *                                                        reactor), with the same natural d20; several: the reactor chooses; none:
 *                                                        the attack is lost (Instinctive Charm)
 *   { type: "crit" }                                     Arcana family 5: alone in a `preDamageRoll` declaration with `ask` — the
 *                                                        author chooses, in the window before its damage roll (one target), to turn
 *                                                        the hit into a Critical Hit; `ask.uses` is spent with that choice (Namer's
 *                                                        Needle). Not offered on a hit already critical, nor on a target that can't
 *                                                        be critically hit
 *   { type: "drainSlot" }                                Arcana lot 9 (6c): outcome step (hit, failedSave, savedSave) — the
 *                                                        target's highest-level unexpended spell slot (a Pact Magic slot at its
 *                                                        level, after a spell slot of the same level) is expended (Taisus, Brain
 *                                                        Drain)
 *   { type: "explode", activity }                        Arcana lot 9 (6c): `seesDrop` only, without via — the creature that
 *                                                        dropped explodes: the item's activity on every creature within its
 *                                                        template's radius of it (not it), `@scaling` its unexpended Hit Point
 *                                                        Dice; with a `use` step first (a cost), or alone (`free`, or paid with the
 *                                                        Reaction). Death's Master
 *   { type: "ward", activity? }                          the attacker must succeed on the item's save (sister
 *                                                        activity by id, else the first save one) or loses its
 *                                                        attack (isAttacked moment, with `via: "effect"`)
 *
 * Pure functions, no dependency on Foundry.
 */

export * from "./enums.mjs";
export { validateEntry, validateTable, validateSources, validateAliases, aliasConflicts } from "./entry.mjs";
export { SELECTOR_HEADS, SELECTOR_TYPES, isSelector, parseSelector, hasSelectors, resolveEntry, resolveSelector, locateSelector, selectorName, shapeSignature } from "./selectors.mjs";
export { applyRoles, validateRoles } from "./roles.mjs";
export { mergeEntries } from "./merge.mjs";
