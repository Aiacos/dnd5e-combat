/**
 * Les énumérations du schéma du contenu (core/content/content.mjs) : versions, types d'étape, moments, valeurs permises. Fonctions pures, aucune dépendance à Foundry.
 */
/** Version du schéma. Une surcouche d'une autre version est ignorée avec un avertissement. */
export const CONTENT_VERSION = 1;

export const STEP_TYPES = Object.freeze(["lift", "disarm", "use", "replay", "damage", "move", "status", "resave", "remove", "halve", "uncrit", "consume", "advantage", "disadvantage", "ward", "attackBonus", "endCondition", "reduce", "miss", "penalty", "bonus", "absorb", "interpose", "mark", "save", "breakConcentration", "cancel", "intercept", "redirect", "retarget", "banish", "revertForm", "reroll", "cancelForSelf", "resist", "withdraw", "strike", "deflect", "crit", "drainSlot", "explode", "maximize", "inspire"]);
/** Les fenêtres « touché » : la créature touchée elle-même, ou une autre qui réagit pour elle (Sentinelle au seuil de la mort). */
export const HIT_WINDOWS = Object.freeze(["isHit", "allyIsHit"]);
/** §301 : les fenêtres de chute, où une réaction réduit (`reduce`) ou annule (`cancel`) les dégâts de chute. */
export const FALL_WINDOWS = Object.freeze(["falls", "allyFalls"]);
/** Les actions de base qu'une activité peut prendre au coût de son activation (`basicActions`). */
export const BASIC_ACTION_KINDS = Object.freeze(["dash", "disengage", "dodge", "hide", "help"]);   // §72 : « help » (Maître des tactiques)
/** Les tailles de dnd5e, de la plus petite à la plus grande (`actorSizes`). */
export const SIZES = Object.freeze(["tiny", "sm", "med", "lg", "huge", "grg"]);
/** Les six caractéristiques (clés dnd5e). */
export const ABILITIES = Object.freeze(["str", "dex", "con", "int", "wis", "cha"]);
/** Les types de dégâts du Manuel des joueurs 2024 (clés dnd5e). */
export const DAMAGE_TYPES = Object.freeze(["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"]);
/** §206 : cette taille est-elle au moins `min` ? Une taille inconnue compte comme Moyenne. */
export const sizeAtLeast = (size, min) => SIZES.indexOf(SIZES.includes(size) ? size : "med") >= SIZES.indexOf(min);
/** Les étapes qui ne valent qu'avant un jet d'attaque (moment preAttackRoll). */
export const ATTACK_STEPS = Object.freeze(["advantage", "disadvantage", "attackBonus"]);
/** §497 : `random` — dans une direction tirée au dé parmi `directions` (Infestation). */
export const MOVE_MODES = Object.freeze(["push", "pull", "choose", "random"]);   // #172 `choose`: the author picks push or pull, and how far
/** §497 : les directions d'un déplacement aléatoire, dans l'ordre d'un 1d8 de Confusion (nord, puis dans le sens des aiguilles d'une montre). */
export const MOVE_DIRECTIONS = Object.freeze(["n", "ne", "e", "se", "s", "sw", "w", "nw"]);
/** §497 : une case d'arrivée bloquée — rester sur place (`stay`), ou aller aussi loin que possible (`stop`, par défaut). */
export const MOVE_IF_BLOCKED = Object.freeze(["stay", "stop"]);
/** Les destinataires d'une étape `damage` : l'attaquant (riposte), le lanceur de l'effet (partage), le porteur (son tour). */
export const DAMAGE_TO = Object.freeze(["source", "origin", "bearer", "self"]);
/** La part des dégâts d'issue sur une sauvegarde réussie (`damage` au moment failedSave). */
export const DAMAGE_ON_SAVE = Object.freeze(["half", "none"]);
/** Les étapes qui ne s'exécutent qu'à l'application d'une résolution (moments hit, failedSave). */
export const OUTCOME_STEPS = Object.freeze(["lift", "move", "status", "disarm", "mark", "breakConcentration", "banish", "revertForm", "drainSlot"]);
export const VIA = Object.freeze(["effect"]);
/** §403 : `summoner` — seulement la créature qui a invoqué le porteur (Invocation d'animaux : « vous avez l'Avantage… à 1,50 m de la meute »). */
export const AURA_AFFECTS = Object.freeze(["ally", "enemy", "any", "summoner"]);
/** §16.47 : ce que fait le porteur d'un effet `breaksOn` pour le faire cesser. */
/** "damage" is read at the use of a damaging activity (never an attack's); "dealsDamage" (#487) once damage was really dealt to another creature, attacks included. */
export const BREAK_MOMENTS = Object.freeze(["attack", "damage", "dealsDamage", "spell", "save", "forcesSave"]);
/** Quand un effet d'item prend fin (`effectEnds`, §23) : au début ou à la fin du prochain tour du lanceur, au début ou à la fin du prochain tour du porteur. */
export const EFFECT_ENDS = Object.freeze(["casterTurnStart", "casterTurnEnd", "bearerTurnStart", "bearerTurnEnd",
  "currentTurnEnd"]);
/** §258 : fins génériques (`endsWhen`) — l'armure enfilée, le moment où la distance au lanceur se juge, ce qui compte comme « personne
 * d'affecté ». */
export const ENDS_ARMOR = Object.freeze(["any", "heavy"]);
export const ENDS_APART_AT = Object.freeze(["move", "casterTurnEnd"]);
export const ENDS_UNAFFECTED = Object.freeze(["failedSave", "noHits", "noTargets"]);
/** Ce qui ouvre une attaque en action Bonus (`bonusAttack.after`). */
export const BONUS_ATTACK_AFTER = Object.freeze(["critical", "felled"]);

export const ENTRY_KEYS = Object.freeze(["smite", "transformsOnFail", "mythalTable", "helpEffect", "sharesCondition", "blocksForcedMove", "onReady", "headlock", "familyFirst", "sturdyKnot", "exploitOpening", "multiattackPlan", "metamagic", "freeCast", "onSpellSave", "castOption", "overchannel", "metamagicRules", "endurance", "replacesAttack", "hitRider", "heldEffect", "potentCantrip", "cantripVitality", "sculptSpells", "supremeHealing", "discipleOfLife", "blessedHealer", "martialArts", "flurry", "stunningStrike", "openHand", "attunedStrike", "effectEnds", "effectThen", "actionEnds", "blocksHealing", "noOpportunityAttacks", "byWounds", "oneAttack", "rage", "persistentRage", "reckless", "relentless", "grantsAction", "movesAfter", "studiedAttacks", "heroicWarrior", "greatWeaponFighting", "thrownDamage", "sneakAttack", "sneakBonus", "cunningStrikes", "cunningStrikeMax", "evasion", "avoidance", "elusive", "holdsStill", "empower", "discharge", "healsDownedMax", "failMargins", "reactions", "lastStand", "forOneAttack", "basicActions", "sharedHp", "secondPhase", "savedEffects", "ignoresCloseCombat", "triggers", "aura", "onHit", "choice", "targets", "trace", "teleport", "lineDash", "absorb", "summon", "movable", "burst", "recast", "atTurnStart", "bolt", "obscures", "silences", "healMax", "duplicates", "saveAdvantage", "onFell", "bonusAttack", "reactiveSpell", "projectiles", "leap", "light", "revealsInvisible", "effectsExpire", "usageLimits", "enchantTarget", "ranges", "tether", "pact", "damageShield", "hitDiceHeal", "breaksOn", "breaksOnActivity", "breaksOnOrigin", "chosenOrigin", "noReactions", "cures", "advantageIfFighting", "emanation", "regeneration", "fortitude", "noOpportunity", "drain", "swallow", "resize", "orders", "portent", "dispel", "counter", "zoneEffects", "rollBonus", "transpose", "stabilizes", "carriedLight", "kindles", "curesAll", "potionEffect", "castTargets", "effectChanges", "difficultTerrain", "storm", "stableAtZero", "effectsIf", "contest", "escapeCheck", "wardsAtZero", "zoneCharges", "noDamage", "dropsEffects", "zoneCarries", "casterEffects", "coverFloor", "selfZone", "zoneAffects", "pendingDie", "rolledAc", "swapPlaces", "sweep", "commandStrike", "casterPulse", "zoneEnd", "afterTeleport", "saveDamage", "onNatural1", "searchBonus", "atZero", "afterSneak", "afterCast", "afterItem", "atInitiative", "helpReach", "helpSwap", "onSummon", "afterRollBonus", "ammunitionHit", "spellComponents", "zoneGroup", "locksExhaustion", "exhaustionOnUse", "weaponDamage", "givesInspiration", "summonZone", "effectStatuses", "changesForm", "actionOrBonus", "sharesSpace", "placesSummons", "targetedSummon", "lifesteal", "rerollInitiative", "savageAttacker", "initiativeSwap", "healingRerolls", "effectWhile", "rangedFeat", "piercer", "critMark", "grappleDamage", "haltOnReaction", "concentrationBreaker", "interposeShield", "elementalAdept", "ignoresResistance", "quickStand", "quickSearch", "opportunityDisadvantage", "peerlessAim", "fortifiedHealing", "overwhelmingStrike", "spellRecall", "savesCharges", "lastStandHeal", "reactiveStrike", "onApproach", "ritualAdept", "slotRecovery", "fleeOnFailedSave", "halfOnMiss", "saveDisadvantageFor", "limitedAction", "oneThingPerTurn", "noActions", "hpTiers", "endsCurses", "tempHpPool", "revivesFull", "standsWithReaction", "seesInvisible", "globe", "blink", "walls", "pointWall", "barrier", "recastCost", "levitate", "prismatic", "wallSide", "cellWall", "coverThrough", "thinWall", "wallAura", "scatter", "flammable", "climbsCeilings", "grantsSpeeds", "climbsOnTurn", "slippery", "notOnSlippery", "saveAdvantageSize", "jump", "burns", "etherealShift", "encloses", "willingFails", "keepsConcentration", "concentration", "spellDamageTypes", "critMove", "combatInspiration", "endsOwnConditions", "regainOnInitiative", "turnStartHeal", "deathSaveCritical", "spellDamageRerolls", "grantsResistances", "scoreFloor", "cantripRange", "fleetStep", "extraFirstTurn", "endsWhen", "banishes", "singleAttack", "wardsConditions", "noAttacksOrSpells", "afterSmite", "maxDamage", "maxNextHit", "weaponDamageTypes", "grappleSize", "inescapable", "grappleCover", "spellFailure", "untypedDamage", "noSpells", "knownToOrigin", "panic", "confusion", "noBonus", "forcedAttack", "upkeep", "keepsProne", "chain", "curesOn", "endsOnUse", "drawsOnEnd", "endActivity", "noRangedWeapons", "catalyst", "pickTargets", "flurryStrikes", "effectDurations", "grantsConditionImmunities", "zoneMax", "healPool", "spellsInAttack", "duringRage", "quietPose", "zoneBound", "effectsFirst", "hitDefense", "brutalStrike", "enterOnPose", "killsAtZero", "retort", "grants", "summonEffectsOnCaster", "sniper", "hiddenCasting", "hidesBehindLarger", "regainOnShortRest", "absorbsDamage", "dataFixes", "includesOrigin", "rangedDefense", "exclusiveWeapon", "minRange", "swornEnemy", "markSplash", "devours", "critFeeds", "maxSpellDamageVs", "wrath", "hardToPerceive", "coats", "castDuration", "backfire", "gmAlert", "hitFollowUp", "checkPoses", "saveAutoSuccess", "saveAutoFail", "fadesOnLongRest", "leavesEffects", "onUsesSpent", "magicEvasion", "saveAdvantageFrom", "leash", "compels", "durationByLevel", "keepsSpeed", "windward", "formLock", "suspends", "zoneLasts", "freeSomatic", "magical", "antimagicZone", "seesThroughOwnDarkness", "oncePerCastRules", "sense", "grapples", "afterUse", "blocksTempHp", "tempHpBonus", "fleeNow", "effectNoVerbal", "spellSaveDisadvantageTypes", "hitDiceMaximum", "temporaryExhaustion", "hitDiceDamage", "enchantmentSpent",
  "mount", "commands",
  "wardsDetection", "detectedAs", "senseNeeds", "rollDisadvantage", "rollAdvantage", "saveIgnoresCover", "attackIgnoresCover", "spellTargets", "noTeleport", "saveAutoSuccessAgainst", "spellAttacksMiss", "healRaisesMax", "breathAdvantage", "spellFixes", "onDamageTaken", "saveDisadvantageAgainst", "spellSaveDisadvantage", "saveResist", "saveReflect", "reducesForcedMove", "castFromBearer", "extraTurns", "damageByCount", "hpCost", "roles", "lowersSave", "noDash", "hitInstead", "weaponMaterial", "weaponFocus", "useMark", "ownMastery", "vanishes",
  "noDisengage", "regainOnSlotRecovery", "weaponAbilityIfHigher"]);
export const CHOICE_EFFECTS = Object.freeze(["one"]);
/** §38, §90 : les jets auxquels un `rollBonus` s'ajoute. */
export const ROLL_BONUS_ON = Object.freeze(["save", "check", "attack", "initiative", "concentration"]);
/** §484 : les jets qu'un `rollDisadvantage` frappe — tests de caractéristique (compétences et initiative comprises), sauvegardes. */
export const ROLL_DISADVANTAGE_ON = Object.freeze(["check", "save"]);
/** §37 : ce qu'une sauvegarde répétée ratée impose en plus (`resave.onFail`) : l'action Esquiver (Malédiction). */
export const RESAVE_ON_FAIL = Object.freeze(["dodge"]);
/** §43.2 : qui fait cesser l'effet par une action, par quel jet, sous quel libellé. */
export const ACTION_END_BY = Object.freeze(["bearer", "other"]);
export const ACTION_END_ROLLS = Object.freeze(["save", "check"]);
export const ACTION_END_VERBS = Object.freeze(["wake"]);
/** §49 : l'état que le porteur se donne en mettant fin à l'effet (feu grégeois : « en vous infligeant l'état À terre »). */
export const ACTION_END_STATUSES = Object.freeze(["prone"]);
/** §32 : les options de Métamagie que le moteur applique au sort suivant. */
export const METAMAGIC_KINDS = Object.freeze(["quickened", "careful", "heightened", "distant", "subtle", "twinned", "extended"]);
/** Les repos qui mettent fin aux effets d'un item (`effectsExpire`) : les événements d'expiration de dnd5e (config.mjs:4750). */
export const EFFECT_EXPIRIES = Object.freeze(["longRest", "shortRest"]);

export const PILOT_COSTS = Object.freeze(["action", "bonus", "free"]);
export const PULSE_MOMENTS = Object.freeze(["turnEnd", "enter", "moves", "turnStart", "casterTurnStart"]);
export const PILOT_ON_CAST = Object.freeze(["use", "command"]);

/** §279 : les genres d'arme qu'une règle peut nommer — « unarmed » (frappe à mains nues) et les types d'arme de dnd5e (config.mjs). */
export const WEAPON_KINDS = Object.freeze(["unarmed", "simpleM", "simpleR", "martialM", "martialR", "natural", "improv", "siege"]);
