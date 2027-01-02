# Contenu par identifiant

> Généré par `npm run reference` (`tools/reference.mjs`) : ne pas modifier à la main. `npm test` échoue si cette page n'est plus à jour.

1573 identifiants dnd5e ont une entrée dans le contenu livré (`content/`, schéma `core/content/content.mjs`). Cette page
répond à « quels items utilisent telle clé » ; ce qu'une clé veut dire est dans le schéma (`core/content/entry.mjs`). Pour un item
précis en jeu : `api.content.of(item)`, `api.content.inspect(actor)`.

## Clés d'une entrée

| Clé | Entrées | Exemples |
|---|---|---|
| `absorb` | 1 | `arcane-ward` |
| `actionEnds` | 31 | `black-tentacles`, `blossom-rod`, `catnap`, `earthquake`, `ensnaring-strike`, `essence-of-ether`, … |
| `actionOrBonus` | 6 | `abjure-foes`, `coward-spirit`, `fetid-cloud`, `mm-beholder-eye-rays`, `slow`, `wardaway` |
| `advantageIfFighting` | 6 | `charm-monster`, `charm-person`, `dominate-beast`, `dominate-monster`, `dominate-person`, `modify-memory` |
| `afterCast` | 18 | `abjuration-adept`, `arcane-artist`, `atonement`, `battle-magic`, `beguiling-magic`, `dispelling-recovery`, … |
| `afterItem` | 8 | `crown-of-spellfire`, `elemental-smite`, `frozen-haunt`, `group-recovery`, `hunters-rime`, `moons-inspiration`, … |
| `afterRollBonus` | 1 | `indomitable-teleport` |
| `afterSmite` | 1 | `smite-of-protection` |
| `afterSneak` | 2 | `soul-trinkets`, `wails-from-the-grave` |
| `afterTeleport` | 2 | `aura-of-malevolence`, `steps-of-the-fey` |
| `ammunitionHit` | 10 | `dispelling-ammunition-arrow`, `dispelling-ammunition-bolt`, `dispelling-ammunition-bullet-firearm`, `dispelling-ammunition-bullet-sling`, `dispelling-ammunition-needle`, `goading-ammunition-arrow`, … |
| `antimagicZone` | 2 | `antimagic-cone`, `antimagic-field` |
| `atInitiative` | 1 | `purple-dragon-rook` |
| `attackIgnoresCover` | 2 | `soul-reap`, `spellfire-flare` |
| `attunedStrike` | 1 | `elemental-attunement` |
| `atTurnStart` | 5 | `aura-of-vitality`, `enervation`, `phantasmal-force`, `regrowth`, `witch-bolt` |
| `atZero` | 6 | `ancient-might`, `necrotic-husk`, `power-of-shadow`, `undying-sentinel`, `wow-arcanist-doan-arcane-bubble`, `wow-baron-ashbury-dark-archangel-form` |
| `aura` | 25 | `aura-of-alacrity`, `aura-of-authority`, `aura-of-bravery`, `aura-of-courage`, `aura-of-deathly-endurance`, `aura-of-devotion`, … |
| `avoidance` | 1 | `avoidance` |
| `backfire` | 1 | `horn-of-blasting` |
| `banishes` | 9 | `banishing-blast`, `banishing-shot`, `banishing-smite`, `banishment`, `maze`, `wow-green-dragonflight-dragon-dream-banishment`, … |
| `barrier` | 15 | `antilife-shell`, `scroll-of-protection-aberration-enchanted`, `scroll-of-protection-beast-enchanted`, `scroll-of-protection-celestial-enchanted`, `scroll-of-protection-construct-enchanted`, `scroll-of-protection-dragon-enchanted`, … |
| `basicActions` | 14 | `adrenaline-rush`, `boon-of-speed`, `conjure-woodland-beings`, `cunning-action`, `deathless-agility`, `evasive-footwork`, … |
| `blessedHealer` | 1 | `blessed-healer` |
| `blink` | 1 | `blink` |
| `blocksForcedMove` | 1 | `tyro-of-the-gauntlet` |
| `blocksHealing` | 9 | `chill-touch`, `dirge`, `mm-beholder-eye-rays`, `pale-tincture`, `rhw-viktra-mordenheim-syringe`, `swarm`, … |
| `blocksTempHp` | 1 | `swarm` |
| `bolt` | 1 | `call-lightning` |
| `bonusAttack` | 1 | `great-weapon-master` |
| `breaksOn` | 13 | `boon-of-the-night-spirit`, `cold-caster`, `dust-of-disappearance`, `harper-teamwork`, `invisibility`, `mind-sliver`, … |
| `breaksOnActivity` | 2 | `moons-inspiration`, `steps-of-the-fey` |
| `breaksOnOrigin` | 2 | `beguiling-shot`, `friends` |
| `breathAdvantage` | 1 | `dragon-scale-mail-enchanted` |
| `brutalStrike` | 3 | `brutal-strike`, `improved-brutal-strike`, `improved-brutal-strike-2` |
| `burns` | 1 | `alchemists-fire` |
| `burst` | 4 | `detonate`, `heat-metal`, `ice-knife`, `jolt-to-life` |
| `byWounds` | 1 | `toll-the-dead` |
| `cantripRange` | 1 | `improved-elemental-fury` |
| `cantripVitality` | 1 | `improved-blessed-strikes` |
| `carriedLight` | 16 | `adventurers-ring`, `bright-fungal-cloak`, `bullseye-lantern`, `candle`, `flame-tongue-enchanted`, `helm-of-brilliance-enchanted`, … |
| `castDuration` | 1 | `oil-of-slipperiness` |
| `casterEffects` | 3 | `cacophonic-shield`, `elemental-suffusion`, `holy-star-of-mystra` |
| `casterPulse` | 8 | `cloudkill`, `delayed-blast-fireball`, `doomtide`, `earthquake`, `emerald-blossom`, `incendiary-cloud`, … |
| `castFromBearer` | 1 | `gaze-of-two-minds` |
| `castOption` | 1 | `blessing-of-moonlight` |
| `castTargets` | 1 | `potion-of-animal-friendship` |
| `catalyst` | 1 | `second-skin` |
| `cellWall` | 2 | `blade-barrier`, `wall-of-thorns` |
| `chain` | 1 | `chain-lightning` |
| `checkPoses` | 1 | `maze` |
| `choice` | 27 | `antipathy-sympathy`, `beguiling-magic`, `bestow-curse`, `blindness-deafness`, `blur`, `broom-of-flying`, … |
| `chosenOrigin` | 1 | `beguiling-shot` |
| `climbsOnTurn` | 1 | `acrobatic-movement` |
| `coats` | 1 | `poison-basic` |
| `combatInspiration` | 1 | `combat-inspiration` |
| `commandStrike` | 2 | `commanders-strike`, `xmm-gnoll-pack-lord-incite-rampage` |
| `compels` | 1 | `compulsion` |
| `concentrationBreaker` | 2 | `mage-breaker`, `mage-slayer` |
| `confusion` | 1 | `confusion` |
| `contest` | 2 | `chain`, `rope` |
| `counter` | 2 | `absorption-ioun-stone`, `greater-absorption-ioun-stone` |
| `coverFloor` | 1 | `holy-star-of-mystra` |
| `coverThrough` | 3 | `blade-barrier`, `prismatic-wall`, `wind-wall` |
| `critFeeds` | 1 | `sword-of-life-stealing-enchanted` |
| `critMark` | 2 | `crusher`, `slasher` |
| `critMove` | 1 | `remarkable-athlete` |
| `cunningStrikeMax` | 1 | `improved-cunning-strike` |
| `cunningStrikes` | 4 | `cunning-strike`, `devious-strikes`, `strike-fear`, `supreme-sneak` |
| `cures` | 17 | `boon-of-speed`, `dispel-evil-and-good`, `divine-power`, `greater-restoration`, `hand-of-healing`, `lay-on-hands`, … |
| `curesAll` | 7 | `elixir-of-health`, `hand-of-ultimate-mercy`, `heal`, `keoghtoms-ointment`, `mass-heal`, `potion-of-vitality`, … |
| `curesOn` | 7 | `dispel-evil-and-good`, `divine-power`, `hand-of-healing`, `lay-on-hands`, `master-transmuter`, `physicians-touch`, … |
| `damageByCount` | 1 | `ring-of-shooting-stars` |
| `damageShield` | 2 | `resistance`, `ring-of-warmth` |
| `dataFixes` | 205 | `alchemists-fire`, `animate-dead`, `antilife-shell`, `antimatter-rifle`, `antitoxin`, `armor-of-vulnerability`, … |
| `deathSaveCritical` | 1 | `survivor` |
| `devours` | 1 | `blackrazor` |
| `difficultTerrain` | 20 | `black-tentacles`, `blade-barrier`, `conjure-minor-elementals`, `earthquake`, `entangle`, `evards-black-tentacles`, … |
| `discharge` | 1 | `path-to-the-grave` |
| `discipleOfLife` | 1 | `disciple-of-life` |
| `dispel` | 6 | `dispel-magic`, `dispelling-ammunition-arrow`, `dispelling-ammunition-bolt`, `dispelling-ammunition-bullet-firearm`, `dispelling-ammunition-bullet-sling`, `dispelling-ammunition-needle` |
| `drain` | 9 | `bite`, `draining-kiss`, `draining-swipe`, `energy-drain`, `fell-word`, `life-drain`, … |
| `drawsOnEnd` | 1 | `living-shadow` |
| `dropsEffects` | 8 | `cacophonic-shield`, `dirge`, `draconic-strike`, `elemental-suffusion`, `holy-star-of-mystra`, `mage-breaker`, … |
| `duplicates` | 1 | `mirror-image` |
| `durationByLevel` | 1 | `bestow-curse` |
| `duringRage` | 7 | `doomhammer`, `mindless-rage`, `power-of-the-wilds`, `primal-knowledge`, `primordial-bond`, `rage-of-the-wilds`, … |
| `effectChanges` | 34 | `brutal-strike`, `caltrops`, `contagion`, `elemental-epitome`, `fool`, `gaseous-form`, … |
| `effectDurations` | 12 | `blessing-of-the-trickster`, `clairvoyant-combatant`, `cold-caster`, `cult-of-the-dragon-initiate`, `dragonscarred`, `dust-of-disappearance`, … |
| `effectEnds` | 104 | `aberrant-anatomy`, `aversion-to-fire`, `booming-blade`, `boon-of-bloodshed`, `brutal-strike`, `celestial-revelation`, … |
| `effectNoVerbal` | 1 | `boon-of-revelry` |
| `effectsExpire` | 4 | `blessing-of-the-trickster`, `prayer-of-healing`, `rhw-rudolph-van-richten-silver-sword-cane`, `xmm-sahuagin-baron-fiendish-blood` |
| `effectsFirst` | 3 | `aid`, `flask-of-the-titans`, `heroes-feast` |
| `effectsIf` | 28 | `elemental-familiar`, `esoteric-ward`, `flurry`, `hammer-of-thunderbolts-enchanted`, `mm-werebear-bite`, `mm-wereboar-gore`, … |
| `effectStatuses` | 10 | `coward-spirit`, `death-curse`, `divine-word`, `mm-beholder-eye-rays`, `mm-pseudodragon-sting`, `poisoned-needle`, … |
| `effectThen` | 4 | `cult-of-the-dragon-initiate`, `dragonscarred`, `haste`, `rhw-yithian-mind-swap` |
| `effectWhile` | 19 | `aspect-of-the-wilds`, `boon-of-desperate-resilience`, `boon-of-the-furious-storm`, `boon-of-the-night-spirit`, `bracers-of-defense`, `conjuration-adept`, … |
| `elementalAdept` | 1 | `elemental-adept` |
| `elusive` | 1 | `elusive` |
| `emanation` | 23 | `avenging-angel`, `boon-of-the-bright-sun`, `death-burst`, `death-throes`, `deathly-stench`, `elemental-suffusion`, … |
| `empower` | 1 | `vampiric-bite` |
| `enchantmentSpent` | 1 | `prismatic-rune` |
| `enchantTarget` | 5 | `booming-blade`, `elemental-weapon`, `magic-weapon`, `pact-of-the-blade`, `true-strike` |
| `encloses` | 3 | `bead-of-force`, `otilukes-resilient-sphere`, `resilient-sphere` |
| `endActivity` | 2 | `shade-spirit`, `wow-lich-king-arthas-defile` |
| `endsCurses` | 2 | `greater-restoration`, `remove-curse` |
| `endsOnUse` | 3 | `dispel-evil-and-good`, `freezing-trap`, `mooncloak` |
| `endsOwnConditions` | 2 | `rhw-inquisitor-of-the-sword-metabolic-control`, `self-restoration` |
| `endsWhen` | 64 | `animated-shield`, `banishment`, `bestow-curse`, `bladesong`, `boon-of-the-bright-sun`, `bulwark-of-force`, … |
| `endurance` | 2 | `relentless-endurance`, `wow-prince-tortheldrin-fel-metamorphosis` |
| `enterOnPose` | 1 | `conjure-celestial` |
| `escapeCheck` | 5 | `chain`, `dmg-falling-net-trap`, `rope`, `xmm-cloaker-attach`, `xmm-darkmantle-crush` |
| `etherealShift` | 2 | `ethereal-jaunt`, `ethereal-stride` |
| `evasion` | 3 | `aura-of-evasion`, `evasion`, `leading-evasion` |
| `exclusiveWeapon` | 3 | `berserker-axe-enchanted`, `oathbow-enchanted`, `sword-of-vengeance-enchanted` |
| `exhaustionOnUse` | 1 | `grave-power` |
| `exploitOpening` | 1 | `zhentarim-ruffian` |
| `extraFirstTurn` | 1 | `thiefs-reflexes` |
| `extraTurns` | 1 | `time-stop` |
| `fadesOnLongRest` | 2 | `raise-dead`, `resurrection` |
| `failMargins` | 3 | `lolths-sting`, `mm-homunculus-bite`, `spiders-sting` |
| `familyFirst` | 1 | `zhentarim-ruffian` |
| `flammable` | 2 | `oil`, `web` |
| `fleeNow` | 1 | `boon-of-terror` |
| `fleeOnFailedSave` | 1 | `dissonant-whispers` |
| `fleetStep` | 1 | `fleet-step` |
| `flurry` | 4 | `battle-magic`, `monks-focus`, `swift-quiver`, `war-priest` |
| `flurryStrikes` | 1 | `heightened-focus` |
| `forcedAttack` | 1 | `crown-of-madness` |
| `formLock` | 1 | `moonbeam` |
| `forOneAttack` | 2 | `mm-riposte`, `xmm-warrior-commander-counterattack` |
| `fortifiedHealing` | 1 | `boon-of-fortitude` |
| `fortitude` | 2 | `mechanical-determination`, `undead-fortitude` |
| `freeCast` | 5 | `divine-intervention`, `genie-magic`, `mind-magic`, `tome-of-the-stilled-tongue`, `xmm-adult-brass-dragon-blazing-light` |
| `freeSomatic` | 1 | `war-caster` |
| `givesInspiration` | 4 | `arcane-artist`, `arcane-undertaker`, `cult-of-the-dragon-initiate`, `drunkards-luck` |
| `globe` | 4 | `antimagic-field`, `globe-of-invulnerability`, `leomunds-tiny-hut`, `tiny-hut` |
| `gmAlert` | 49 | `abjure-foes`, `antilife-shell`, `antimagic-field`, `boon-of-fate`, `compulsion`, `conjure-elemental`, … |
| `grants` | 1 | `dragons-breath` |
| `grantsAction` | 1 | `action-surge` |
| `grantsConditionImmunities` | 4 | `ancient-might`, `inspiring-commander`, `natures-ward`, `ring-of-free-action` |
| `grantsResistances` | 3 | `avatar-of-battle`, `necrotic-husk`, `thought-shield` |
| `grantsSpeeds` | 5 | `athlete`, `cloak-of-arachnida`, `gloves-of-swimming-and-climbing`, `ring-of-elemental-command-air`, `slippers-of-spider-climbing` |
| `grappleDamage` | 2 | `barbed-hide`, `unarmed-fighting` |
| `grapples` | 3 | `rhw-boneless-smother`, `xmm-animated-rug-of-smothering-smother`, `xmm-giant-octopus-tentacles` |
| `grappleSize` | 3 | `xmm-bugbear-stalker-abduct`, `xmm-bugbear-warrior-abduct`, `xmm-grell-abduct` |
| `greatWeaponFighting` | 2 | `boon-of-erupting-spellpower`, `great-weapon-fighting` |
| `halfOnMiss` | 2 | `acid-arrow`, `melfs-acid-arrow` |
| `haltOnReaction` | 2 | `relentless-avenger`, `sentinel` |
| `hardToPerceive` | 1 | `cloak-of-elvenkind` |
| `headlock` | 1 | `street-justice` |
| `healingRerolls` | 1 | `healer` |
| `healMax` | 1 | `beacon-of-hope` |
| `healPool` | 4 | `clockwork-cavalcade`, `inspiring-smite`, `mass-heal`, `preserve-life` |
| `healRaisesMax` | 1 | `heroes-feast` |
| `healsDownedMax` | 1 | `circle-of-mortality` |
| `heldEffect` | 1 | `quivering-palm` |
| `helpEffect` | 1 | `harper-teamwork` |
| `helpReach` | 1 | `harper-agent` |
| `helpSwap` | 1 | `emerald-enclave-fledgling` |
| `heroicWarrior` | 1 | `heroic-warrior` |
| `hiddenCasting` | 1 | `spell-subterfuge` |
| `hidesBehindLarger` | 1 | `naturally-stealthy` |
| `hitDefense` | 1 | `defensive-tactics` |
| `hitDiceDamage` | 2 | `evocation-adept`, `spellfire-adept` |
| `hitDiceHeal` | 1 | `arcane-vigor` |
| `hitDiceMaximum` | 1 | `boon-of-bountiful-health` |
| `hitInstead` | 1 | `energy-bow-enchanted` |
| `hitRider` | 32 | `banishing-shot`, `beguiling-shot`, `charger`, `crusher`, `diamond-staff`, `disarming-attack`, … |
| `holdsStill` | 1 | `steady-aim` |
| `hpTiers` | 6 | `divine-word`, `power-word-kill`, `power-word-pain`, `power-word-stun`, `wail-of-the-banshee`, `xmm-incubus-nightmare` |
| `ignoresResistance` | 12 | `boon-of-irresistible-offense`, `fingers-of-frost`, `frigid-explorer`, `grave-power`, `grave-touched`, `hot-streak`, … |
| `includesOrigin` | 3 | `bag-of-beans`, `dust-of-disappearance`, `dust-of-sneezing-and-choking` |
| `inescapable` | 1 | `xmm-mimic-pseudopod` |
| `initiativeSwap` | 1 | `alert` |
| `interposeShield` | 1 | `shield-master` |
| `jump` | 11 | `athlete`, `boots-of-striding-and-springing`, `jump`, `monks-focus`, `second-story-work`, `wow-scarlet-champion-herod-heroic-leap`, … |
| `keepsConcentration` | 4 | `boon-of-revelry`, `boon-of-the-iron-mind`, `focused-conjuration`, `relentless-hunter` |
| `keepsProne` | 2 | `hideous-laughter`, `tashas-hideous-laughter` |
| `keepsSpeed` | 2 | `divine-shield`, `freedom-of-movement` |
| `killsAtZero` | 3 | `disintegrate`, `frostmourne`, `sphere-of-annihilation` |
| `kindles` | 1 | `tinderbox` |
| `knownToOrigin` | 1 | `mind-spike` |
| `lastStandHeal` | 1 | `boon-of-recovery` |
| `leap` | 1 | `chromatic-orb` |
| `leash` | 1 | `compelled-duel` |
| `leavesEffects` | 1 | `mark-of-sacrifice` |
| `levitate` | 1 | `levitate` |
| `lifesteal` | 5 | `consume-energy`, `devouring-plague`, `enervation`, `touch-of-the-grave`, `vampiric-touch` |
| `light` | 22 | `book-of-exalted-deeds`, `continual-flame`, `darkness`, `daylight`, `doomtide`, `faerie-fire`, … |
| `limitedAction` | 1 | `haste` |
| `locksExhaustion` | 1 | `iron-body` |
| `lowersSave` | 1 | `modify-magic` |
| `magical` | 30 | `animate-trees`, `captains-charm`, `darkness-aura`, `deathly-teleport`, `ethereal-jaunt`, `ethereal-stride`, … |
| `magicEvasion` | 2 | `circle-of-power`, `elusion` |
| `markSplash` | 1 | `superior-hunters-prey` |
| `martialArts` | 1 | `martial-arts` |
| `maxSpellDamageVs` | 1 | `demonomicon-of-iggwilv` |
| `metamagic` | 7 | `careful-spell`, `distant-spell`, `extended-spell`, `heightened-spell`, `quickened-spell`, `subtle-spell`, … |
| `metamagicRules` | 2 | `arcane-apotheosis`, `sorcery-incarnate` |
| `minRange` | 2 | `mangonel`, `trebuchet` |
| `movable` | 3 | `cloud-of-daggers`, `conjure-celestial`, `moonbeam` |
| `movesAfter` | 6 | `instinctive-pounce`, `tactical-shift`, `xmm-giant-hyena-rampage`, `xmm-gnoll-demoniac-rampage`, `xmm-gnoll-fang-of-yeenoghu-rampage`, `xmm-gnoll-pack-lord-rampage` |
| `multiattackPlan` | 15 | `rhw-cthulhu-multiattack`, `rhw-ebonbane-multiattack`, `rhw-harkon-lukas-multiattack`, `rhw-inquisitor-of-the-mind-fire-multiattack`, `rhw-loup-garou-multiattack`, `rhw-relentless-nightmare-multiattack`, … |
| `mythalTable` | 1 | `mythal-touched` |
| `noActions` | 1 | `stinking-cloud` |
| `noAttacksOrSpells` | 2 | `gaseous-form`, `wind-walk` |
| `noBonus` | 3 | `confusion`, `ice-spear`, `xmm-umber-hulk-confusing-gaze` |
| `noDamage` | 10 | `avenger-spirit`, `bestow-curse`, `commanders-strike`, `ensnaring-strike`, `feinting-attack`, `geas`, … |
| `noDash` | 1 | `uncertain-footing` |
| `noDisengage` | 1 | `hunters-rime` |
| `noObjects` | 2 | `gaseous-form`, `wind-walk` |
| `noOpportunity` | 22 | `agile`, `blazing-movement`, `bubble-dash`, `charging-horn`, `engulf`, `entangling-trail`, … |
| `noOpportunityAttacks` | 5 | `brutal-strike`, `gaseous-form`, `improved-brutal-strike`, `open-hand-technique`, `shocking-grasp` |
| `noRangedWeapons` | 1 | `storm-of-vengeance` |
| `noReactions` | 14 | `arms-of-hadar`, `confusion`, `deaths-master`, `fetid-cloud`, `goading-ammunition-arrow`, `goading-ammunition-bolt`, … |
| `noSpells` | 7 | `befuddlement`, `magic-binding-chains`, `wow-anti-spell-tome-anti-spell-field`, `wow-blue-dragonflight-dragon-spellfreeze-breath`, `wow-blue-dragonflight-drake-spellfreeze-breath`, `wow-blue-dragonflight-whelp-spellfreeze-breath`, … |
| `noTeleport` | 1 | `dimensional-shackles` |
| `notOnSlippery` | 1 | `slippers-of-spider-climbing` |
| `obscures` | 10 | `cloudkill`, `eversmoking-bottle`, `fog-cloud`, `grenade-smoke`, `incendiary-cloud`, `sleet-storm`, … |
| `onApproach` | 1 | `dissuader` |
| `oncePerCastRules` | 5 | `elemental-affinity-acid`, `elemental-affinity-cold`, `elemental-affinity-fire`, `elemental-affinity-lightning`, `elemental-affinity-poison` |
| `onDamageTaken` | 5 | `aversion-to-fire`, `freeze`, `rhw-waxwork-meltable`, `xmm-abominable-yeti-fear-of-fire`, `xmm-yeti-fear-of-fire` |
| `oneAttack` | 2 | `booming-blade`, `true-strike` |
| `oneThingPerTurn` | 1 | `devious-strikes` |
| `onFell` | 2 | `dark-ones-blessing`, `spirit-lantern` |
| `onHit` | 3 | `dagger-of-venom`, `sword-of-wounding-enchanted`, `wow-edwin-vancleef-scimitar` |
| `onNatural1` | 6 | `aberrant-anatomy`, `echoing-soul`, `gathered-whispers`, `living-shadow`, `symbiotic-being`, `watchers` |
| `onReady` | 1 | `tyro-of-the-gauntlet` |
| `onSpellSave` | 2 | `absorb-spells`, `blessing-of-moonlight` |
| `onSummon` | 1 | `durable-summons` |
| `onUsesSpent` | 6 | `manual-of-bodily-health`, `manual-of-gainful-exercise`, `manual-of-quickness-of-action`, `tome-of-clear-thought`, `tome-of-leadership-and-influence`, `tome-of-understanding` |
| `openHand` | 1 | `open-hand-technique` |
| `opportunityDisadvantage` | 3 | `boots-of-speed`, `speedy`, `wow-illidan-stormrage-agile-movement` |
| `orders` | 1 | `command` |
| `overchannel` | 1 | `overchannel` |
| `overwhelmingStrike` | 1 | `boon-of-irresistible-offense` |
| `ownMastery` | 1 | `psychic-blade` |
| `pact` | 1 | `pact-of-the-blade` |
| `panic` | 2 | `eyebite`, `fear` |
| `peerlessAim` | 1 | `boon-of-combat-prowess` |
| `pendingDie` | 2 | `feinting-attack`, `lunging-attack` |
| `persistentRage` | 1 | `persistent-rage` |
| `pickTargets` | 16 | `aura-of-vitality`, `beacon-of-hope`, `bloodthirst`, `channel-divinity`, `channel-divinity-cleric`, `clockwork-cavalcade`, … |
| `piercer` | 1 | `piercer` |
| `placesSummons` | 6 | `animate-dead`, `conjure-animals`, `grasping-vine`, `phantom-steed`, `project-image`, `summon-undead` |
| `pointWall` | 5 | `arcane-gate`, `demiplane`, `gate`, `magnificent-mansion`, `mordenkainens-magnificent-mansion` |
| `portent` | 2 | `greater-portent`, `portent` |
| `potentCantrip` | 1 | `potent-cantrip` |
| `potionEffect` | 2 | `potion-of-diminution`, `potion-of-growth` |
| `prismatic` | 2 | `prismatic-spray`, `prismatic-wall` |
| `projectiles` | 6 | `eldritch-blast`, `flurry`, `magic-missile`, `scorching-ray`, `spellfire-flare`, `steel-wind-strike` |
| `quickSearch` | 1 | `observant` |
| `quickStand` | 2 | `athlete`, `orders-resilience` |
| `quietPose` | 8 | `cacophonic-shield`, `control-water`, `dirge`, `magic-circle`, `sleet-storm`, `spirit-guardians`, … |
| `rage` | 1 | `rage` |
| `rangedDefense` | 2 | `arrow-catching-shield`, `shield-of-missile-attraction` |
| `rangedFeat` | 5 | `1-wand-of-the-war-mage-enchanted`, `crossbow-expert`, `improved-illusions`, `sharpshooter`, `spell-sniper` |
| `ranges` | 22 | `bastion-of-law`, `dragons-breath`, `dynamite-stick`, `elder-champion`, `hand-of-healing`, `hand-of-ultimate-mercy`, … |
| `reactions` | 2 | `reactive`, `reactive-heads` |
| `reactiveSpell` | 1 | `war-caster` |
| `reactiveStrike` | 1 | `polearm-master` |
| `recast` | 8 | `alter-self`, `call-lightning`, `expeditious-retreat`, `flame-blade`, `holy-star-of-mystra`, `swift-quiver`, … |
| `recastCost` | 2 | `flame-blade`, `swift-quiver` |
| `reckless` | 1 | `reckless-attack` |
| `reducesForcedMove` | 1 | `dwarven-plate-enchanted` |
| `regainOnInitiative` | 8 | `archdruid`, `boon-of-fate`, `deaths-friend`, `perfect-focus`, `persistent-rage`, `soul-shatter`, … |
| `regainOnShortRest` | 3 | `dread-incarnate`, `font-of-inspiration`, `improved-warding-flare` |
| `regainOnSlotRecovery` | 1 | `bladesong` |
| `regeneration` | 1 | `regeneration` |
| `relentless` | 1 | `relentless-rage` |
| `replacesAttack` | 7 | `acid`, `alchemists-fire`, `breath-weapon`, `commanders-strike`, `holy-water`, `net`, … |
| `rerollInitiative` | 1 | `survivor-ravenloft` |
| `resize` | 2 | `enlarge-reduce`, `large-form` |
| `retort` | 1 | `beguiling-defenses` |
| `revealsInvisible` | 3 | `faerie-fire`, `starry-wisp`, `xmm-sahuagin-baron-fiendish-blood` |
| `revivesFull` | 4 | `resurrection`, `true-resurrection`, `wow-arcanist-doan-arcane-bubble`, `wow-baron-ashbury-dark-archangel-form` |
| `ritualAdept` | 1 | `ritual-adept` |
| `rollAdvantage` | 1 | `familiar-friend` |
| `rollBonus` | 38 | `ambush`, `arcane-omens`, `boon-of-fate`, `boon-of-fortunes-favor`, `built-for-success`, `commanding-presence`, … |
| `rollDisadvantage` | 5 | `sunlight-weakness`, `vampire-weakness`, `xmm-myconid-adult-sun-sickness`, `xmm-myconid-sovereign-sun-sickness`, `xmm-myconid-sprout-sun-sickness` |
| `rolledAc` | 2 | `bait-and-switch`, `evasive-footwork` |
| `savageAttacker` | 2 | `savage-attacker`, `soldier-feature` |
| `saveAdvantage` | 22 | `aura-of-purity`, `beguiling-twist`, `belt-of-dwarvenkind`, `brave`, `circle-of-power`, `dwarven-resilience`, … |
| `saveAdvantageFrom` | 1 | `protection-from-evil-and-good` |
| `saveAdvantageSize` | 1 | `ensnaring-strike` |
| `saveAutoFail` | 1 | `blight` |
| `saveAutoSuccess` | 8 | `enthrall`, `falling-net`, `flesh-to-stone`, `friends`, `mirror-of-life-trapping`, `wardaway`, … |
| `saveAutoSuccessAgainst` | 1 | `greater-magic-resistance` |
| `saveDamage` | 15 | `black-tentacles`, `contact-other-plane`, `evards-black-tentacles`, `highmountain-tauren-lineage`, `holy-water`, `pale-tincture`, … |
| `savedEffects` | 8 | `dirge`, `flesh-to-stone`, `heat-metal`, `mace-of-disruption`, `namers-needle`, `ottos-irresistible-dance`, … |
| `saveDisadvantageAgainst` | 1 | `demon-armor-enchanted` |
| `saveDisadvantageFor` | 5 | `arcanists-bestiary`, `overwhelming-radiance`, `shatter`, `talisman-of-pure-good`, `talisman-of-ultimate-evil` |
| `saveIgnoresCover` | 1 | `sacred-flame` |
| `saveReflect` | 2 | `holy-star-of-mystra`, `staff-of-charming` |
| `saveResist` | 1 | `staff-of-charming` |
| `savesCharges` | 1 | `use-magic-device` |
| `scatter` | 2 | `ball-bearings`, `caltrops` |
| `scoreFloor` | 1 | `indomitable-might` |
| `sculptSpells` | 3 | `boon-companions-bands`, `evocation-sculptor`, `sculpt-spells` |
| `searchBonus` | 4 | `eyes-of-the-eagle`, `robe-of-eyes`, `sharp-eye-ravenloft`, `watchers` |
| `seesInvisible` | 1 | `see-invisibility` |
| `seesThroughOwnDarkness` | 1 | `power-of-shadow` |
| `selfZone` | 7 | `conjure-minor-elementals`, `conjure-woodland-beings`, `consecration`, `emerald-blossom`, `forbiddance`, `upheaval`, … |
| `sense` | 8 | `channel-divinity`, `channel-divinity-paladin`, `detect-evil-and-good`, `detect-magic`, `detect-poison-and-disease`, `detect-thoughts`, … |
| `sharesCondition` | 1 | `harper-teamwork` |
| `sharesSpace` | 7 | `air-form`, `fire-form`, `gaseous-form`, `misty-form`, `swarm`, `water-form`, … |
| `silences` | 1 | `silence` |
| `singleAttack` | 1 | `slow` |
| `slippery` | 2 | `grease`, `oil` |
| `slotRecovery` | 2 | `arcane-recovery`, `natural-recovery` |
| `smite` | 11 | `banishing-smite`, `blinding-smite`, `divine-smite`, `ensnaring-strike`, `hail-of-thorns`, `lightning-arrow`, … |
| `sneakAttack` | 1 | `sneak-attack` |
| `sneakBonus` | 1 | `assassinate` |
| `sniper` | 1 | `skulker` |
| `spellAttacksMiss` | 1 | `greater-magic-resistance` |
| `spellComponents` | 12 | `boon-of-revelry`, `enchantment-adept`, `illusion-adept`, `mastered-abjuration`, `mastered-conjuration`, `mastered-divination`, … |
| `spellDamageRerolls` | 1 | `empowered-spell` |
| `spellDamageTypes` | 3 | `grave-touched`, `psychic-spells`, `transmuted-spell` |
| `spellFailure` | 4 | `power-word-pain`, `slow`, `spellfire-storm`, `xmm-arch-hag-tongue-twister` |
| `spellFixes` | 1 | `wand-of-fear` |
| `spellRecall` | 1 | `boon-of-spell-recall` |
| `spellSaveDisadvantage` | 1 | `focused-strike` |
| `spellSaveDisadvantageTypes` | 1 | `boon-of-the-furious-storm` |
| `spellsInAttack` | 5 | `bladesinger-extra-attack`, `improved-war-magic`, `mystic-fighting-style`, `valor-extra-attack`, `war-magic` |
| `spellTargets` | 4 | `ring-of-animal-influence`, `rod-of-the-sleepwalker`, `trident-of-fish-command`, `wave` |
| `stabilizes` | 1 | `healers-kit` |
| `stableAtZero` | 2 | `umbral-dagger`, `xmm-phase-spider-bite` |
| `standsWithReaction` | 2 | `lordly-resolve`, `power-word-heal` |
| `storm` | 1 | `call-lightning` |
| `studiedAttacks` | 1 | `studied-attacks` |
| `stunningStrike` | 1 | `stunning-strike` |
| `sturdyKnot` | 1 | `street-justice` |
| `summon` | 104 | `animate-dead`, `animate-objects`, `arcane-eye`, `arcane-hand`, `arcane-sword`, `au-illusory-dragon`, … |
| `summonEffectsOnCaster` | 1 | `mislead` |
| `summonZone` | 1 | `elemental-familiar` |
| `supremeHealing` | 1 | `supreme-healing` |
| `swallow` | 3 | `engulf`, `swallow`, `xmm-haunting-revenant-invitation` |
| `swapPlaces` | 4 | `aun-benign-transposition`, `bait-and-switch`, `benign-transposition`, `divine-power` |
| `sweep` | 1 | `sweeping-attack` |
| `swornEnemy` | 1 | `oathbow-enchanted` |
| `takesFlight` | 2 | `fly`, `gaseous-form` |
| `targetedSummon` | 2 | `finger-of-death`, `negative-energy-flood` |
| `targets` | 56 | `animal-friendship`, `blossom-rod`, `book-of-vile-darkness`, `calm-emotions`, `cause-fear`, `channel-divinity`, … |
| `teleport` | 24 | `arcane-charge`, `bloodthirst`, `boon-of-dimensional-travel`, `clouds-jaunt`, `deathly-teleport`, `dimension-door`, … |
| `tempHpBonus` | 1 | `boon-of-bountiful-health` |
| `tempHpPool` | 1 | `power-word-fortify` |
| `temporaryExhaustion` | 1 | `waves-of-exhaustion` |
| `tether` | 2 | `enervation`, `witch-bolt` |
| `thinWall` | 5 | `prismatic-wall`, `wall-of-force`, `wall-of-ice`, `wall-of-stone`, `wind-wall` |
| `thrownDamage` | 1 | `thrown-weapon-fighting` |
| `trace` | 13 | `armor-of-agathys`, `blade-ward`, `dispel-evil-and-good`, `entropic-embrace`, `fey-step-fuming`, `flame-blade`, … |
| `transformsOnFail` | 1 | `polymorph` |
| `transpose` | 1 | `tricksters-transposition` |
| `triggers` | 459 | `abjure-foes`, `absorb-elements`, `absorption-ioun-stone`, `acid-arrow`, `air-element`, `ancient-might`, … |
| `turnStartHeal` | 2 | `rhw-inquisitor-of-the-sword-metabolic-control`, `survivor` |
| `untypedDamage` | 3 | `freezing-sphere`, `mm-wight-life-drain`, `otilukes-freezing-sphere` |
| `upkeep` | 1 | `crown-of-madness` |
| `usageLimits` | 28 | `action-surge`, `bladesong`, `cloak-of-shadows`, `dragonscarred`, `effulgent-spheres`, `flame-blade`, … |
| `useMark` | 1 | `celestial-revelation` |
| `vanishes` | 1 | `psychic-blade` |
| `wallAura` | 1 | `prismatic-wall` |
| `walls` | 7 | `forcecage`, `prismatic-wall`, `wall-of-fire`, `wall-of-force`, `wall-of-ice`, `wall-of-stone`, … |
| `wallSide` | 1 | `wall-of-fire` |
| `wardsAtZero` | 2 | `death-ward`, `vestige-recovery` |
| `wardsConditions` | 3 | `lordly-resolve`, `magic-circle`, `protection-from-evil-and-good` |
| `wardsDetection` | 3 | `mind-blank`, `nondetection`, `sequester` |
| `weaponAbilityIfHigher` | 2 | `bladesong`, `shillelagh` |
| `weaponDamage` | 2 | `piercing-shot`, `seeking-shot` |
| `weaponFocus` | 3 | `battle-ready`, `martial-training`, `training-in-war-and-song` |
| `weaponMaterial` | 5 | `booming-blade`, `conjure-barrage`, `conjure-volley`, `steel-wind-strike`, `true-strike` |
| `willingFails` | 5 | `enlarge-reduce`, `levitate`, `otilukes-resilient-sphere`, `polymorph`, `resilient-sphere` |
| `windward` | 1 | `gust-of-wind` |
| `wrath` | 2 | `berserker-axe-enchanted`, `sword-of-vengeance-enchanted` |
| `zoneAffects` | 22 | `brute-spirit`, `cacophonic-shield`, `conjure-barrage`, `conjure-volley`, `conjure-woodland-beings`, `consecration`, … |
| `zoneBound` | 1 | `spirit-guardians` |
| `zoneCarries` | 2 | `dirge`, `spellfire-storm` |
| `zoneCharges` | 1 | `cordon-of-arrows` |
| `zoneEffects` | 4 | `jallarzis-storm-of-radiance`, `magic-circle`, `silence`, `storm-of-radiance` |
| `zoneEnd` | 1 | `delayed-blast-fireball` |
| `zoneGroup` | 1 | `grave-ground` |
| `zoneLasts` | 6 | `antimagic-cone`, `fey-step-tricksy`, `rhw-ivan-dilisnya-trapped-ground`, `starfall`, `symbol`, `xmm-giant-octopus-ink-cloud` |
| `zoneMax` | 2 | `decanter-of-endless-water`, `slow` |

## Déclencheurs : moment → action

| Moment → action | Entrées | Exemples |
|---|---|---|
| `allyAttacks → advantage` | 1 | `divination-adept` |
| `allyAttacks → bonus` | 1 | `cosmic-omen` |
| `allyAttacks → use` | 2 | `cosmic-omen`, `divination-adept` |
| `allyIsDamaged → absorb` | 1 | `projected-ward` |
| `allyIsDamaged → use` | 2 | `lords-alliance-agent`, `projected-ward` |
| `allyIsHit → halve` | 2 | `sentinel-at-deaths-door`, `wow-warding-maneuver` |
| `allyIsHit → penalty` | 6 | `bend-luck`, `cutting-words`, `glorious-defense`, `tce-glorious-defense`, `warlike-familiar`, `wow-warding-maneuver` |
| `allyIsHit → reduce` | 2 | `interception`, `psionic-power` |
| `allyIsHit → reroll` | 1 | `defensive-divination` |
| `allyIsHit → uncrit` | 1 | `sentinel-at-deaths-door` |
| `allyIsHit → use` | 12 | `bend-luck`, `cutting-words`, `defensive-divination`, `glorious-defense`, `interception`, `psionic-power`, … |
| `allySaves → advantage` | 1 | `divination-adept` |
| `allySaves → use` | 1 | `divination-adept` |
| `attackHits → inspire` | 1 | `lords-alliance-agent` |
| `attackHits → use` | 7 | `lords-alliance-agent`, `martialists-quarterstaff`, `spell-duelists-trophy`, `xmm-giant-hyena-rampage`, `xmm-gnoll-demoniac-rampage`, `xmm-gnoll-fang-of-yeenoghu-rampage`, … |
| `attackMisses → retarget` | 1 | `curving-shot` |
| `attackMisses → use` | 1 | `curving-shot` |
| `attacks → advantage` | 2 | `martialists-quarterstaff`, `tides-of-chaos` |
| `attacks → use` | 2 | `martialists-quarterstaff`, `tides-of-chaos` |
| `becomesBloodied → use` | 3 | `harvest-undead`, `xmm-black-pudding-split`, `xmm-ochre-jelly-split` |
| `castsSpell → use` | 4 | `absorption-ioun-stone`, `counterspell`, `greater-absorption-ioun-stone`, `xmm-haunting-revenant-haunted-zone` |
| `creatureStartsTurn → use` | 1 | `boon-of-terror` |
| `dealsDamage → use` | 5 | `blood-amulet`, `cold-caster`, `dragonscarred`, `entropic-embrace`, `touch-of-the-grave` |
| `dropsNear → use` | 1 | `boon-of-the-soul-drinker` |
| `endOfTurn → damage` | 9 | `acid-arrow`, `melfs-acid-arrow`, `phantasmal-killer`, `spell-mimicry-vitriolic-sphere`, `vampire-weakness`, `vitriolic-sphere`, … |
| `endOfTurn → remove` | 13 | `acid-arrow`, `command`, `fey-step-fuming`, `guided-prayer`, `melfs-acid-arrow`, `moonlight-step`, … |
| `endOfTurn → resave` | 56 | `beguiling-magic`, `bellows-of-strangulation`, `blinding-smite`, `blindness-deafness`, `carrion-crawler-mucus`, `cause-fear`, … |
| `enemyAttacked → use` | 1 | `soul-of-vengeance` |
| `enemyAttacks → disadvantage` | 4 | `divination-adept`, `protection`, `warding-flare`, `wow-bear-form-growl` |
| `enemyAttacks → intercept` | 1 | `arrow-catching-shield` |
| `enemyAttacks → penalty` | 1 | `cosmic-omen` |
| `enemyAttacks → use` | 6 | `arrow-catching-shield`, `cosmic-omen`, `divination-adept`, `protection`, `warding-flare`, `wow-bear-form-growl` |
| `enemyDisengages → use` | 1 | `sentinel` |
| `enemySaves → disadvantage` | 1 | `divination-adept` |
| `enemySaves → use` | 1 | `divination-adept` |
| `enemyTurnEnd → use` | 2 | `inspiring-movement`, `xmm-octopus-ink-cloud` |
| `enter → replay` | 3 | `ball-bearings`, `caltrops`, `prismatic-wall` |
| `enter,turnEnd → replay` | 31 | `black-tentacles`, `blade-barrier`, `cacophonic-shield`, `cloud-of-daggers`, `cloudkill`, `conjure-celestial`, … |
| `enter,turnStart → replay` | 3 | `sleet-storm`, `web`, `zone-of-truth` |
| `failedSave → banish` | 2 | `dispel-evil-and-good`, `divine-word` |
| `failedSave → breakConcentration` | 5 | `disruptive-tune`, `earthquake`, `sleet-storm`, `thunderous-greatclub`, `wow-springvales-specter-screams-of-the-past` |
| `failedSave → disarm` | 3 | `disarming-attack`, `frightening-appearance`, `heat-metal` |
| `failedSave → drainSlot` | 1 | `brain-drain` |
| `failedSave → lift` | 2 | `mythal-touched`, `reverse-gravity` |
| `failedSave → mark` | 7 | `oil`, `rhw-ivan-dilisnya-deadly-contraption`, `wow-akumai-caustic-bile`, `wow-felhound-drink-magic`, `wow-thrall-spirit-wolf-strike`, `xmm-bearded-devil-infernal-glaive`, … |
| `failedSave → move` | 19 | `crown-of-the-ogre-king`, `dissuader`, `elemental-attunement`, `elemental-smite`, `forceful-hand`, `gust-of-wind`, … |
| `failedSave → revertForm` | 1 | `moonbeam` |
| `failedSave → status` | 25 | `brute-spirit`, `cinnamon-dragon`, `crown-of-the-ogre-king`, `decanter-of-endless-water`, `earthquake`, `grasping-hand`, … |
| `failsAgainst → use` | 1 | `mythal-touched` |
| `falls → cancel` | 1 | `ring-of-feather-falling` |
| `falls → reduce` | 1 | `slow-fall` |
| `falls → use` | 2 | `ring-of-feather-falling`, `slow-fall` |
| `falls,allyFalls → cancel` | 1 | `feather-fall` |
| `falls,allyFalls → use` | 1 | `feather-fall` |
| `frightens → use` | 1 | `cult-of-the-dragon-initiate` |
| `helpsCheck → use` | 1 | `arcane-safeguard` |
| `hit → damage` | 1 | `xmm-triceratops-gore` |
| `hit → mark` | 4 | `booming-blade`, `rhw-carrion-stalker-tentacle`, `xmm-balor-lightning-blade`, `xmm-worg-bite` |
| `hit → move` | 7 | `repelling-blast`, `ring-of-the-ram`, `shield-of-the-cavalier`, `thorn-whip`, `vine-attack`, `xmm-elemental-cultist-elemental-claw`, … |
| `hit → status` | 9 | `eldritch-smite`, `giant-slayer-enchanted`, `hammer-of-thunderbolts-enchanted`, `mace-of-smiting`, `sword-of-sharpness-enchanted`, `vine-attack`, … |
| `isAttacked → disadvantage` | 3 | `limited-foresight`, `lucky`, `shadowy-dodge` |
| `isAttacked → use` | 3 | `limited-foresight`, `lucky`, `shadowy-dodge` |
| `isAttacked → ward` | 1 | `sanctuary` |
| `isDamaged → damage` | 2 | `thought-shield`, `warding-bond` |
| `isDamaged → remove` | 34 | `abjure-foes`, `animal-friendship`, `armor-of-agathys`, `avenging-angel`, `blossom-rod`, `calm-emotions`, … |
| `isDamaged → resave` | 6 | `dominate-beast`, `dominate-monster`, `dominate-person`, `hideous-laughter`, `symbiotic-being`, `tashas-hideous-laughter` |
| `isDamaged → use` | 14 | `absorb-elements`, `boon-of-energy-resistance`, `fount-of-moonlight`, `hellish-rebuke`, `mist-walker`, `retaliation`, … |
| `isHit → damage` | 7 | `armor-of-agathys`, `avenger-spirit`, `blistering-scales`, `corrosive-form`, `death-armor`, `demon-spikes`, … |
| `isHit → deflect` | 1 | `instinctive-charm` |
| `isHit → halve` | 9 | `beguiling-defenses`, `elemental-rebuke`, `go-to-ground`, `rhw-bodytaker-plant-transfer-harm`, `sentinel-at-deaths-door`, `toxic-escape`, … |
| `isHit → miss` | 6 | `illusory-self`, `instinctive-charm`, `moment-of-prescience`, `spell-thief`, `unbreakable-majesty`, `xmm-goblin-hexer-jinx` |
| `isHit → penalty` | 8 | `bend-luck`, `cutting-words`, `gathered-whispers`, `glorious-defense`, `parry`, `quarterstaff-of-the-acrobat`, … |
| `isHit → reduce` | 6 | `deflect-attacks`, `deflect-blow`, `gloves-of-missile-snaring`, `parry-maneuver`, `psionic-power`, `stones-endurance` |
| `isHit → resist` | 1 | `superior-hunters-defense` |
| `isHit → save` | 1 | `holy-aura` |
| `isHit → uncrit` | 1 | `sentinel-at-deaths-door` |
| `isHit → use` | 34 | `beguiling-defenses`, `bend-luck`, `chilling-retribution`, `cutting-words`, `defensive-duelist`, `deflect-attacks`, … |
| `isMissed → strike` | 1 | `masterful-shots` |
| `isMissed → use` | 2 | `masterful-shots`, `riposte` |
| `isMissed → withdraw` | 1 | `masterful-shots` |
| `isTargeted → cancel` | 2 | `rod-of-absorption`, `staff-of-the-magi` |
| `isTargeted → use` | 3 | `rod-of-absorption`, `shield`, `staff-of-the-magi` |
| `moves → replay` | 1 | `spike-growth` |
| `movesWillingly → damage` | 2 | `booming-blade`, `rhw-ivan-dilisnya-deadly-contraption` |
| `movesWillingly → remove` | 2 | `booming-blade`, `rhw-ivan-dilisnya-deadly-contraption` |
| `preAttackRoll → advantage` | 45 | `assassinate`, `avenging-angel`, `bloodied-frenzy`, `boon-of-bloodshed`, `clairvoyant-combatant`, `distracting-strike`, … |
| `preAttackRoll → attackBonus` | 3 | `blade-ward`, `brutal-strike`, `improved-brutal-strike` |
| `preAttackRoll → consume` | 21 | `boon-of-bloodshed`, `brutal-strike`, `distracting-strike`, `feinting-attack`, `fey-step-fuming`, `guided-prayer`, … |
| `preAttackRoll → disadvantage` | 49 | `bestow-curse`, `blur`, `book-of-exalted-deeds`, `cacophonic-shield`, `clairvoyant-combatant`, `cloak-of-displacement`, … |
| `preDamageRoll → crit` | 1 | `namers-needle` |
| `preDamageRoll → damage` | 46 | `ancient-might`, `arcane-overload`, `axe-of-the-dwarvish-lords`, `bestow-curse`, `blessed-strikes`, `blessed-strikes-potent-spellcasting`, … |
| `preDamageRoll → maximize` | 2 | `boon-of-exquisite-radiance`, `boon-of-poison-mastery` |
| `savedSave → mark` | 12 | `cult-of-the-dragon-initiate`, `dragonscarred`, `eyebite`, `mm-werebear-bite`, `mm-wereboar-gore`, `mm-wererat-bite`, … |
| `savedSave → move` | 1 | `bead-of-force` |
| `savedSave → status` | 1 | `wow-ragnaros-magma-blast` |
| `seesBloodied → use` | 1 | `bloodthirst` |
| `seesDrop → explode` | 1 | `deaths-master` |
| `seesDrop → use` | 5 | `boon-of-bloodshed`, `deaths-master`, `divine-reaper`, `expendable-minions`, `soul-fragments` |
| `startOfTurn → damage` | 25 | `air-element`, `aura-of-life`, `burnt-othur-fumes`, `earth-element`, `ensnaring-strike`, `festering-blast`, … |
| `startOfTurn → resave` | 8 | `air-element`, `bestow-curse`, `burnt-othur-fumes`, `earth-element`, `fire-element`, `searing-smite`, … |
| `takesDamage → reduce` | 5 | `backlash`, `geothermal-vent`, `song-of-defense`, `spellfire-spark`, `tce-song-of-defense` |
| `takesDamage → resist` | 1 | `effulgent-spheres` |
| `takesDamage → use` | 1 | `effulgent-spheres` |
| `turnEnd → replay` | 2 | `gust-of-wind`, `hunger-of-hadar` |
| `turnStart → replay` | 3 | `consecration`, `hunger-of-hadar`, `stinking-cloud` |

## Merging layers

An item's effective entry is built from layers, the later one winning: text read from an NPC feature, enchantment, shipped
content, tables registered by other modules (`api.content.register`, in registration order), world override, the item's own
flags. Layers are not merged "key by key" in one way: each key has its strategy (`core/content/merge.mjs`, `MERGE`).

**Replaced whole** (303 keys): every key not listed below. The upper layer's value stands alone — a table that declares
`dataFixes` or `spellFixes` under an identifier removes the ones shipped for it.

| Strategy | What the upper layer does | Keys |
|---|---|---|
| `copy` | an object replaced whole | `afterSneak`, `afterUse`, `chosenOrigin`, `commandStrike`, `commands`, `contest`, `counter`, `difficultTerrain`, `duringRage`, `escapeCheck`, `grappleSize`, `healPool`, `lastStand`, `lifesteal`, `maxDamage`, `mount`, `onNatural1`, `pendingDie`, `reactions`, `rerollInitiative`, `rolledAc`, `searchBonus`, `spellsInAttack`, `storm`, `swapPlaces`, `sweep`, `weaponDamageTypes`, `weaponFocus`, `zoneEnd` |
| `deep` | a nested object replaced whole | `afterCast`, `afterTeleport`, `atZero`, `casterPulse`, `effectStatuses`, `onSummon`, `selfZone`, `summonZone` |
| `list` | a list replaced whole | `absorbsDamage`, `breaksOn`, `coverFloor`, `cures`, `curesAll`, `dropsEffects`, `grantsConditionImmunities`, `noDamage`, `orders`, `regainOnShortRest`, `saveAdvantage`, `savedEffects`, `zoneCarries` |
| `shallow` | an object merged field by field: the fields the upper layer names replace the lower layer's, the others stay | `absorb`, `actionEnds`, `atTurnStart`, `aura`, `basicActions`, `blocksForcedMove`, `bolt`, `bonusAttack`, `breaksOnActivity`, `burst`, `changesForm`, `choice`, `cunningStrikes`, `damageShield`, `discharge`, `drawsOnEnd`, `effectChanges`, `effectDurations`, `effectEnds`, `effectThen`, `emanation`, `empower`, `endActivity`, `endsWhen`, `failMargins`, `grapples`, `helpEffect`, `hitDiceHeal`, `hpCost`, `leap`, `light`, `lineDash`, `movable`, `mythalTable`, `onFell`, `onHit`, `onReady`, `pact`, `projectiles`, `ranges`, `resize`, `saveDamage`, `secondPhase`, `sharesCondition`, `sneakBonus`, `summon`, `targets`, `teleport`, `tether`, `usageLimits` |
| `trace` | an object merged field by field, or a plain value that replaces it | `trace` |
| `triggers` | the list of declarations replaced whole (a single declaration counts as a list of one) | `triggers` |

## Recognizing an item, citing its activities

The same spell or feature does not always arrive with the same data: an importer, a homebrew copy or a third-party compendium
may give it another identifier, and gives its activities and effects other document ids. Two tools keep one rule working on all
of them.

### Aliases

`api.content.register(source, table, { aliases })`, `aliases: { "foreign-identifier": "engine-identifier" }`. An item whose
identifier (its own, its compendium source's, or the one read from its name) is a registered alias is read under the engine
identifier, with every rule declared there. `api.content.identifierOf(item)` then returns `from: "alias"` and the foreign
identifier in `alias`; `api.content.verdict(item)` shows both. `api.content.validateAliases(aliases)` returns the errors of a
table, `api.content.aliases()` lists what is registered.

- An alias is followed once: the target of an alias is never itself looked up as an alias, and a table that chains two is refused.
- An identifier the engine ships content for cannot be an alias: it belongs to the item that carries it.
- A registered source (`sources`, an exact document id) is read before any alias.
- Two tables giving one foreign identifier two targets: the table registered last wins. The result of `register` lists them in
  `aliasConflicts`.
- An alias whose target has no content yet is kept (the content may be registered later, or the engine may handle that identifier
  in code). The result of `register` lists them in `aliasesWithoutContent`.
- Aliases follow their table: registering the source again replaces them, `unregister` removes them.

### Role selectors

> **Not final.** This grammar will change before it is released: a selector will designate first by the data of the activity or
> effect (a save ability, a damage type, an attack kind, a status), a selector that matches several activities without a rank will
> designate nothing instead of the first one, and names will be discouraged. Do not ship content that relies on the forms below yet.

Wherever an entry takes the 16-character id of an activity or an effect of the item — as a value, in a list or as a key
(`usageLimits`, `ranges`, `effectChanges`…) — it also takes a selector, turned into the item's real id when the entry is read for
that item:

| Selector | Designates |
|---|---|
| `@save` | the item's only save activity (any activity type: `attack`, `cast`, `check`, `damage`, `enchant`, `forward`, `heal`, `order`, `save`, `summon`, `transform`, `utility`; `@any`: any type) |
| `@save:wis` | its only Wisdom save activity |
| `@damage:fire`, `@attack:ranged`, `@attack:spell` | its only activity dealing Fire damage, its only ranged attack, its only spell attack |
| `@effect:restrained` | its only effect that carries the Restrained status |
| `@save:wis/effect`, `@save/effect:prone` | the only effect its Wisdom save applies; the effect with Prone that its save applies |
| `@save:wis:2` | its second Wisdom save activity (a rank, always last: the last resort) |
| `@save:on-a-failed-save` | the save activity of that name, in kebab-case |

**Which form to prefer.** Data first: a word after the head is what the activity or the effect must show — a save or check
ability (`str`…`cha`), a damage or healing type (`fire`, `healing`, `temphp`…), an attack kind (`melee`, `ranged`) or classification
(`weapon`, `spell`, `unarmed`), a status id for an effect (`prone`, `restrained`…). Several words must all hold (`@any:fire:ranged`).
A rank is the last resort: two tools do not always order or count activities alike, and an update that adds one shifts every
rank after it. A name is weaker still: names change with the language (Babele translates them) and from one tool to another.

**Fail closed.** Without a rank, a selector designates something only when exactly one activity (or effect) matches. Zero or
several: it designates nothing — never a guess. A rank picks the n-th of what matches, in the order the item sheet shows (`sort`,
then the order of the data).

- A selector that designates nothing never fails in play and never applies half a rule: in `triggers`, the declaration that
  cites it is left out; as a direct key of a map, that pair only; anywhere else, the whole entry key. `api.content.verdict(item)`
  lists them in `unresolved`, with why: `none` (nothing matches) or `several` (more than one, and no rank).
- `api.content.verdict(item).selectors` lists each selector that resolved, with the id it designates on this item.
- In a map, a written id wins over a selector that resolves to the same id.
- Each table is resolved against the item before the layers are merged, so a selector and an id that designate the same activity
  merge as one. World overrides and item flags take selectors too.
- A string that is exactly a selector is read as one wherever it stands in an entry.
- Shipped content keeps citing ids: they are the ids of the official documents, and nothing changes for them. Where a role
  selector can stand in for one safely, it is added beside it as a fallback (`roles`, below).

#### Role fallbacks (`roles`)

An entry may add `roles: { "<activity or effect id>": "<selector>" }` beside its rule, whose body keeps citing ids. It is how a
shipped rule reaches a copy of the same item that another tool brought with other ids (an importer, a home copy):

- **The id first.** When the item carries every id of `roles`, the entry is read exactly as written, and no selector is resolved.
- **Only when an id is missing** is its selector read, **all or nothing**: every missing id must designate exactly one activity or
  effect, one the entry does not cite already and no other fallback took; then the missing ids are replaced by those, as values and
  as map keys (`dataFixes` aside). If one of them does not resolve, the entry is read as written.
- A fallback takes no rank (refused by validation): on another layout a rank would pick the wrong activity silently.
- `api.content.verdict(item).roles` says, for each id, which of the two designated it: `via: "id"`, `"selector"` (with `to`, the
  id on this item), or `"none"` (with `reason`: `none`, `several`, `taken`, or `blocked` when another missing id did not resolve).
- The shipped fallbacks live in `module/scripts/content/roles.mjs`, generated and proved against the official items by
  `node tools/roles.mjs <Foundry Data> --family <family>` (`--check`: every shipped fallback still holds).
