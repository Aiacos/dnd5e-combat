/**
 * Creature stat blocks written out as text, for the stat-block reader (core/text/statblock.mjs). SRD 5.2 (2024 layout) and
 * SRD 5.1 (2014 layout) creatures, CC-BY-4.0 — see README.md in this folder —, and invented ones (French included). Each comes
 * with what a reading must find.
 */

export const STATBLOCKS = [
  {
    id: "goblin-warrior-2024", layout: "2024", language: "en",
    text: `Goblin Warrior
Small Fey (Goblinoid), Chaotic Neutral
AC 15 Initiative +2 (12)
HP 10 (3d6)
Speed 30 ft.
MOD SAVE MOD SAVE MOD SAVE
Str 8 −1 −1 Dex 15 +2 +2 Con 10 +0 +0
Int 10 +0 +0 Wis 8 −1 −1 Cha 8 −1 −1
Skills Stealth +6
Gear Leather Armor, Scimitar, Shield, Shortbow
Senses Darkvision 60 ft.; Passive Perception 9
Languages Common, Goblin
CR 1/4 (XP 50; PB +2)
Traits
Nimble Escape. The goblin can take the Disengage or Hide action as a Bonus Action on each of its turns.
Actions
Scimitar. Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Slashing damage, plus 2 (1d4) Slashing damage if the attack roll had Advantage.
Shortbow. Ranged Attack Roll: +4, range 80/320 ft. Hit: 5 (1d6 + 2) Piercing damage, plus 2 (1d4) Piercing damage if the attack roll had Advantage.`,
    expect: { name: "Goblin Warrior", size: "sm", type: "fey", ac: 15, hp: 10, cr: 0.25, pb: 2, abilities: { dex: 15, str: 8 },
      entries: ["Nimble Escape", "Scimitar", "Shortbow"], attacks: { Scimitar: 4, Shortbow: 4 }, warnings: [] }
  },
  {
    id: "wolf-2024", layout: "2024", language: "en",
    text: `Wolf
Medium Beast, Unaligned
AC 12 Initiative +2 (12)
HP 11 (2d8 + 2)
Speed 40 ft.
MOD SAVE MOD SAVE MOD SAVE
Str 14 +2 +2 Dex 15 +2 +2 Con 12 +1 +1
Int 3 −4 −4 Wis 12 +1 +1 Cha 6 −2 −2
Skills Perception +5, Stealth +4
Senses Darkvision 60 ft.; Passive Perception 15
Languages None
CR 1/4 (XP 50; PB +2)
Traits
Pack Tactics. The wolf has Advantage on an attack roll against a creature if at least one of the wolf's allies is within 5 feet of the creature and the ally doesn't have the Incapacitated condition.
Actions
Bite. Melee Attack Roll: +4, reach 5 ft. Hit: 7 (2d4 + 2) Piercing damage. If the target is a Medium or smaller creature, it has the Prone condition.`,
    expect: { name: "Wolf", size: "med", type: "beast", ac: 12, hp: 11, cr: 0.25, skills: { prc: 5, ste: 4 }, entries: ["Pack Tactics", "Bite"],
      attacks: { Bite: 4 }, warnings: [] }
  },
  {
    id: "ogre-2024", layout: "2024", language: "en",
    text: `Ogre
Large Giant, Chaotic Evil
AC 11 Initiative −1 (9)
HP 68 (8d10 + 24)
Speed 40 ft.
MOD SAVE MOD SAVE MOD SAVE
Str 19 +4 +4 Dex 8 −1 −1 Con 16 +3 +3
Int 5 −3 −3 Wis 7 −2 −2 Cha 7 −2 −2
Gear Greatclub, Javelins (4)
Senses Darkvision 60 ft.; Passive Perception 8
Languages Common, Giant
CR 2 (XP 450; PB +2)
Actions
Greatclub. Melee Attack Roll: +6, reach 5 ft. Hit: 13 (2d8 + 4) Bludgeoning damage.
Javelin. Melee or Ranged Attack Roll: +6, reach 5 ft. or range 30/120 ft. Hit: 11 (2d6 + 4) Piercing damage.`,
    expect: { name: "Ogre", size: "lg", type: "giant", ac: 11, hp: 68, cr: 2, entries: ["Greatclub", "Javelin"], attacks: { Greatclub: 6, Javelin: 6 },
      warnings: [] }
  },
  {
    id: "skeleton-2024", layout: "2024", language: "en",
    text: `Skeleton
Medium Undead, Lawful Evil
AC 14 Initiative +3 (13)
HP 13 (2d8 + 4)
Speed 30 ft.
MOD SAVE MOD SAVE MOD SAVE
Str 10 +0 +0 Dex 16 +3 +3 Con 15 +2 +2
Int 6 −2 −2 Wis 8 −1 −1 Cha 5 −3 −3
Vulnerabilities Bludgeoning
Immunities Poison; Exhaustion, Poisoned
Gear Shortbow, Shortsword
Senses Darkvision 60 ft.; Passive Perception 9
Languages Understands Common plus one other language but can't speak
CR 1/4 (XP 50; PB +2)
Actions
Shortsword. Melee Attack Roll: +5, reach 5 ft. Hit: 6 (1d6 + 3) Piercing damage.
Shortbow. Ranged Attack Roll: +5, range 80/320 ft. Hit: 6 (1d6 + 3) Piercing damage.`,
    expect: { name: "Skeleton", size: "med", type: "undead", ac: 14, hp: 13, cr: 0.25, vulnerabilities: ["bludgeoning"], immunities: ["poison"],
      conditionImmunities: ["exhaustion", "poisoned"], entries: ["Shortsword", "Shortbow"], attacks: { Shortsword: 5, Shortbow: 5 }, warnings: [] }
  },
  {
    id: "ghoul-2024", layout: "2024", language: "en",
    text: `Ghoul
Medium Undead, Chaotic Evil
AC 12 Initiative +2 (12)
HP 22 (5d8)
Speed 30 ft.
MOD SAVE MOD SAVE MOD SAVE
Str 13 +1 +1 Dex 15 +2 +2 Con 10 +0 +0
Int 7 −2 −2 Wis 10 +0 +0 Cha 6 −2 −2
Immunities Poison; Charmed, Exhaustion, Poisoned
Senses Darkvision 60 ft.; Passive Perception 10
Languages Common
CR 1 (XP 200; PB +2)
Actions
Multiattack. The ghoul makes two Bite attacks.
Bite. Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Piercing damage plus 3 (1d6) Necrotic damage.
Claw. Melee Attack Roll: +4, reach 5 ft. Hit: 4 (1d4 + 2) Slashing damage. If the target is a creature that isn't an Undead or Elf, it is subjected to the following effect. Constitution Saving Throw: DC 10. Failure: The target has the Paralyzed condition until the end of its next turn.`,
    expect: { name: "Ghoul", size: "med", type: "undead", ac: 12, hp: 22, cr: 1, conditionImmunities: ["charmed", "exhaustion", "poisoned"],
      entries: ["Multiattack", "Bite", "Claw"], attacks: { Bite: 4, Claw: 4 }, saves: { Claw: ["con", 10] }, warnings: [] }
  },
  {
    id: "giant-spider-2024", layout: "2024", language: "en",
    text: `Giant Spider
Large Beast, Unaligned
AC 14 Initiative +3 (13)
HP 26 (4d10 + 4)
Speed 30 ft., Climb 30 ft.
MOD SAVE MOD SAVE MOD SAVE
Str 14 +2 +2 Dex 16 +3 +3 Con 12 +1 +1
Int 2 −4 −4 Wis 11 +0 +0 Cha 4 −3 −3
Skills Perception +4, Stealth +7
Senses Darkvision 60 ft.; Passive Perception 14
Languages None
CR 1 (XP 200; PB +2)
Traits
Spider Climb. The spider can climb difficult surfaces, including along ceilings, without needing to make an ability check.
Web Walker. The spider ignores movement restrictions caused by webs, and the spider knows the location of any other creature in contact with the same web.
Actions
Bite. Melee Attack Roll: +5, reach 5 ft. Hit: 7 (1d8 + 3) Piercing damage plus 7 (2d6) Poison damage.
Web (Recharge 5–6). Dexterity Saving Throw: DC 13, one creature the spider can see within 60 feet. Failure: The target has the Restrained condition until the web is destroyed (AC 10; HP 5; Vulnerability to Fire damage; Immunity to Poison and Psychic damage).`,
    expect: { name: "Giant Spider", size: "lg", type: "beast", ac: 14, hp: 26, cr: 1, speed: { walk: 30, climb: 30 },
      entries: ["Spider Climb", "Web Walker", "Bite", "Web"], attacks: { Bite: 5 }, saves: { Web: ["dex", 13] }, usage: { Web: { recharge: 5 } }, warnings: [] }
  },
  {
    id: "owlbear-2024", layout: "2024", language: "en",
    text: `Owlbear
Large Monstrosity, Unaligned
AC 13 Initiative +1 (11)
HP 59 (7d10 + 21)
Speed 40 ft., Climb 40 ft.
MOD SAVE MOD SAVE MOD SAVE
Str 20 +5 +5 Dex 12 +1 +1 Con 17 +3 +3
Int 3 −4 −4 Wis 12 +1 +1 Cha 7 −2 −2
Skills Perception +5
Senses Darkvision 60 ft.; Passive Perception 15
Languages None
CR 3 (XP 700; PB +2)
Actions
Multiattack. The owlbear makes two Rend attacks.
Rend. Melee Attack Roll: +7, reach 5 ft. Hit: 14 (2d8 + 5) Slashing damage.`,
    expect: { name: "Owlbear", size: "lg", type: "monstrosity", ac: 13, hp: 59, cr: 3, entries: ["Multiattack", "Rend"], attacks: { Rend: 7 }, warnings: [] }
  },
  {
    id: "bandit-captain-2024", layout: "2024", language: "en",
    text: `Bandit Captain
Medium or Small Humanoid, Neutral
AC 15 Initiative +3 (13)
HP 52 (8d8 + 16)
Speed 30 ft.
MOD SAVE MOD SAVE MOD SAVE
Str 15 +2 +4 Dex 16 +3 +5 Con 14 +2 +2
Int 14 +2 +2 Wis 11 +0 +2 Cha 14 +2 +2
Skills Athletics +4, Deception +4
Gear Pistol, Scimitar, Studded Leather Armor
Senses Passive Perception 10
Languages Common, Thieves' Cant
CR 2 (XP 450; PB +2)
Actions
Multiattack. The bandit makes two attacks, using Scimitar and Pistol in any combination.
Scimitar. Melee Attack Roll: +5, reach 5 ft. Hit: 6 (1d6 + 3) Slashing damage.
Pistol. Ranged Attack Roll: +5, range 30/90 ft. Hit: 8 (1d10 + 3) Piercing damage.
Reactions
Parry. Trigger: The bandit is hit by a melee attack roll while holding a weapon. Response: The bandit adds 2 to its AC against that attack, possibly causing it to miss.`,
    expect: { name: "Bandit Captain", size: "med", type: "humanoid", ac: 15, hp: 52, cr: 2, saves: { str: true, dex: true, wis: true },
      languages: ["common", "cant"], entries: ["Multiattack", "Scimitar", "Pistol", "Parry"], attacks: { Scimitar: 5, Pistol: 5 }, warnings: [] }
  },
  {
    id: "mummy-2024", layout: "2024", language: "en",
    text: `Mummy
Medium or Small Undead, Lawful Evil
AC 11 Initiative −1 (9)
HP 58 (9d8 + 18)
Speed 20 ft.
MOD SAVE MOD SAVE MOD SAVE
Str 16 +3 +3 Dex 8 −1 −1 Con 15 +2 +2
Int 6 −2 −2 Wis 12 +1 +3 Cha 12 +1 +1
Vulnerabilities Fire
Immunities Necrotic, Poison; Charmed, Exhaustion, Frightened, Paralyzed, Poisoned
Senses Darkvision 60 ft.; Passive Perception 11
Languages Common plus two other languages
CR 3 (XP 700; PB +2)
Actions
Multiattack. The mummy makes two Rotting Fist attacks and uses Dreadful Glare.
Rotting Fist. Melee Attack Roll: +5, reach 5 ft. Hit: 8 (1d10 + 3) Bludgeoning damage plus 10 (3d6) Necrotic damage. If the target is a creature, it is cursed. While cursed, the target can't regain Hit Points, its Hit Point maximum doesn't return to normal when finishing a Long Rest, and its Hit Point maximum decreases by 10 (3d6) every 24 hours that elapse. A creature dies and turns to dust if reduced to 0 Hit Points by this attack.
Dreadful Glare. Wisdom Saving Throw: DC 11, one creature the mummy can see within 60 feet. Failure: The target has the Frightened condition until the end of the mummy's next turn. Success: The target is immune to this mummy's Dreadful Glare for 24 hours.`,
    expect: { name: "Mummy", size: "med", type: "undead", ac: 11, hp: 58, cr: 3, vulnerabilities: ["fire"], immunities: ["necrotic", "poison"],
      entries: ["Multiattack", "Rotting Fist", "Dreadful Glare"], attacks: { "Rotting Fist": 5 }, saves: { "Dreadful Glare": ["wis", 11] }, warnings: [] }
  },
  {
    id: "adult-red-dragon-2024", layout: "2024", language: "en",
    text: `Adult Red Dragon
Huge Dragon (Chromatic), Chaotic Evil
AC 19 Initiative +12 (22)
HP 256 (19d12 + 133)
Speed 40 ft., Climb 40 ft., Fly 80 ft.
MOD SAVE MOD SAVE MOD SAVE
Str 27 +8 +8 Dex 10 +0 +6 Con 25 +7 +7
Int 16 +3 +3 Wis 13 +1 +7 Cha 23 +6 +6
Skills Perception +13, Stealth +6
Immunities Fire
Senses Blindsight 60 ft., Darkvision 120 ft.; Passive Perception 23
Languages Common, Draconic
CR 17 (XP 18,000, or 20,000 in lair; PB +6)
Traits
Legendary Resistance (3/Day, or 4/Day in Lair). If the dragon fails a saving throw, it can choose to succeed instead.
Actions
Multiattack. The dragon makes three Rend attacks. It can replace one attack with a use of Spellcasting to cast Scorching Ray.
Rend. Melee Attack Roll: +14, reach 10 ft. Hit: 13 (1d10 + 8) Slashing damage plus 5 (2d4) Fire damage.
Fire Breath (Recharge 5–6). Dexterity Saving Throw: DC 21, each creature in a 60-foot Cone. Failure: 59 (17d6) Fire damage. Success: Half damage.
Spellcasting. The dragon casts one of the following spells, requiring no Material components and using Charisma as the spellcasting ability (spell save DC 20, +12 to hit with spell attacks):
At Will: Command (level 2 version), Detect Magic, Scorching Ray
1/Day: Fireball (level 6 version)
Legendary Actions
Legendary Action Uses: 3 (4 in Lair). Immediately after another creature's turn, the dragon can expend a use to take one of the following actions. The dragon regains all expended uses at the start of each of its turns.
Commanding Presence. The dragon uses Spellcasting to cast Command (level 2 version). The dragon can't take this action again until the start of its next turn.
Fiery Rays. The dragon uses Spellcasting to cast Scorching Ray. The dragon can't take this action again until the start of its next turn.
Pounce. The dragon moves up to half its Speed, and it makes one Rend attack.`,
    expect: { name: "Adult Red Dragon", size: "huge", type: "dragon", ac: 19, hp: 256, cr: 17, pb: 6, speed: { walk: 40, climb: 40, fly: 80 },
      saves: { dex: true, wis: true }, legendaryActions: 3, legendaryResistances: 3,
      entries: ["Legendary Resistance", "Multiattack", "Rend", "Fire Breath", "Spellcasting", "Commanding Presence", "Fiery Rays", "Pounce"],
      attacks: { Rend: 14 }, saves2: { "Fire Breath": ["dex", 21] }, usage: { "Fire Breath": { recharge: 5 } }, warnings: [] }
  },
  // SRD 5.1 (2014 layout).
  {
    id: "goblin-2014", layout: "2014", language: "en",
    text: `Goblin
Small humanoid (goblinoid), neutral evil
Armor Class 15 (leather armor, shield)
Hit Points 7 (2d6)
Speed 30 ft.
STR DEX CON INT WIS CHA
8 (-1) 14 (+2) 10 (+0) 10 (+0) 8 (-1) 8 (-1)
Skills Stealth +6
Senses darkvision 60 ft., passive Perception 9
Languages Common, Goblin
Challenge 1/4 (50 XP)
Nimble Escape. The goblin can take the Disengage or Hide action as a bonus action on each of its turns.
Actions
Scimitar. Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.
Shortbow. Ranged Weapon Attack: +4 to hit, range 80/320 ft., one target. Hit: 5 (1d6 + 2) piercing damage.`,
    expect: { name: "Goblin", size: "sm", type: "humanoid", ac: 15, acNote: "leather armor, shield", hp: 7, cr: 0.25, pb: 2,
      entries: ["Nimble Escape", "Scimitar", "Shortbow"], sections: ["traits", "actions", "actions"], attacks: { Scimitar: 4, Shortbow: 4 }, warnings: [] }
  },
  {
    id: "ghoul-2014", layout: "2014", language: "en",
    text: `Ghoul
Medium undead, chaotic evil
Armor Class 12
Hit Points 22 (5d8)
Speed 30 ft.
STR DEX CON INT WIS CHA
13 (+1) 15 (+2) 10 (+0) 7 (-2) 10 (+0) 6 (-2)
Damage Immunities poison
Condition Immunities charmed, exhaustion, poisoned
Senses darkvision 60 ft., passive Perception 10
Languages Common
Challenge 1 (200 XP)
Actions
Multiattack. The ghoul makes two attacks: one with its bite and one with its claws.
Bite. Melee Weapon Attack: +2 to hit, reach 5 ft., one creature. Hit: 9 (2d6 + 2) piercing damage.
Claws. Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 7 (2d4 + 2) slashing damage. If the target is a creature other than an elf or undead, it must succeed on a DC 10 Constitution saving throw or be paralyzed for 1 minute. The target can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success.`,
    expect: { name: "Ghoul", size: "med", type: "undead", ac: 12, hp: 22, cr: 1, immunities: ["poison"], conditionImmunities: ["charmed", "exhaustion", "poisoned"],
      entries: ["Multiattack", "Bite", "Claws"], attacks: { Bite: 2, Claws: 4 }, saves: { Claws: ["con", 10] },
      // SRD 5.1's ghoul bite reads +2 to hit: the reader reports it, it does not fix it.
      warnings: ["toHit"] }
  },
  {
    id: "young-red-dragon-2014", layout: "2014", language: "en",
    text: `Young Red Dragon
Large dragon, chaotic evil
Armor Class 18 (natural armor)
Hit Points 178 (17d10 + 85)
Speed 40 ft., climb 40 ft., fly 80 ft.
STR DEX CON INT WIS CHA
23 (+6) 10 (+0) 21 (+5) 14 (+2) 11 (+0) 19 (+4)
Saving Throws Dex +4, Con +9, Wis +4, Cha +8
Skills Perception +8, Stealth +4
Damage Immunities fire
Senses blindsight 30 ft., darkvision 120 ft., passive Perception 18
Languages Common, Draconic
Challenge 10 (5,900 XP)
Actions
Multiattack. The dragon makes three attacks: one with its bite and two with its claws.
Bite. Melee Weapon Attack: +10 to hit, reach 10 ft., one target. Hit: 17 (2d10 + 6) piercing damage plus 3 (1d6) fire damage.
Claw. Melee Weapon Attack: +10 to hit, reach 5 ft., one target. Hit: 13 (2d6 + 6) slashing damage.
Fire Breath (Recharge 5-6). The dragon exhales fire in a 30-foot cone. Each creature in that area must make a DC 17 Dexterity saving throw, taking 56 (16d6) fire damage on a failed save, or half as much damage on a successful one.`,
    expect: { name: "Young Red Dragon", size: "lg", type: "dragon", ac: 18, acNote: "natural armor", hp: 178, cr: 10, pb: 4,
      saves: { dex: true, con: true, wis: true, cha: true }, entries: ["Multiattack", "Bite", "Claw", "Fire Breath"], attacks: { Bite: 10, Claw: 10 },
      saves2: { "Fire Breath": ["dex", 17] }, usage: { "Fire Breath": { recharge: 5 } }, warnings: [] }
  },
  // Invented creatures.
  {
    id: "loup-de-braise-fr", layout: "2024", language: "fr",
    text: `Loup de braise
Élémentaire de taille M, neutre
CA 13 Initiative +3 (13)
PV 33 (6d8 + 6)
Vitesse 12 m
MOD JS MOD JS MOD JS
For 14 +2 +2 Dex 16 +3 +3 Con 12 +1 +1
Int 5 −3 −3 Sag 12 +1 +1 Cha 7 −2 −2
Compétences Discrétion +5, Perception +3
Immunités Feu ; Empoisonné
Sens vision dans le noir 18 m ; Perception passive 13
Langues comprend l'igné mais ne parle pas
FP 1 (PX 200 ; BM +2)
Traits
Corps ardent. Une créature qui touche le loup ou le frappe avec une attaque au corps à corps alors qu'elle se trouve à 1,50 m ou moins de lui subit 3 (1d6) dégâts de feu.
Actions
Morsure. Jet d'attaque au corps à corps : +5, allonge 1,50 m. Touché : 7 (1d8 + 3) dégâts perforants plus 3 (1d6) dégâts de feu.
Souffle de cendres (recharge 5-6). Jet de sauvegarde de Dextérité : DD 11, chaque créature dans un cône de 4,50 m. Échec : 10 (3d6) dégâts de feu. Réussite : moitié des dégâts.`,
    expect: { name: "Loup de braise", size: "med", type: "elemental", ac: 13, hp: 33, cr: 1, speed: { walk: 40 }, immunities: ["fire"], conditionImmunities: ["poisoned"],
      senses: { darkvision: 60 }, entries: ["Corps ardent", "Morsure", "Souffle de cendres"], attacks: { Morsure: 5 }, saves2: { "Souffle de cendres": ["dex", 11] },
      usage: { "Souffle de cendres": { recharge: 5 } }, warnings: ["metresConverted"] }
  },
  {
    id: "cinder-hound-invented", layout: "2024", language: "en",
    text: `Cinder Hound
Medium Elemental, Neutral
AC 13 Initiative +3 (13)
HP 33 (6d8 + 6)
Speed 40 ft., Fly 30 ft. (hover)
MOD SAVE MOD SAVE MOD SAVE
Str 14 +2 +2 Dex 16 +3 +3 Con 12 +1 +1
Int 5 −3 −3 Wis 12 +1 +1 Cha 7 −2 −2
Resistances Cold
Immunities Fire; Poisoned
Senses Darkvision 60 ft.; Passive Perception 11
Languages Understands Ignan but can't speak, Telepathy 60 ft.
CR 1 (XP 200; PB +2)
Traits
Smoldering Hide. A creature that touches the hound or hits it with a melee attack while within 5 feet of it takes 3 (1d6) Fire damage.
Actions
Bite. Melee Attack Roll: +5, reach 5 ft. Hit: 7 (1d8 + 3) Piercing damage plus 3 (1d6) Fire damage.
Ash Breath (Recharge 5–6). Dexterity Saving Throw: DC 11, each creature in a 15-foot Cone. Failure: 10 (3d6) Fire damage, and the target has the Blinded condition until the end of its next turn. Success: Half damage only.
Bonus Actions
Flicker (2/Day). The hound teleports up to 30 feet to an unoccupied space it can see.`,
    expect: { name: "Cinder Hound", size: "med", type: "elemental", ac: 13, hp: 33, cr: 1, speed: { walk: 40, fly: 30 }, hover: true, resistances: ["cold"],
      entries: ["Smoldering Hide", "Bite", "Ash Breath", "Flicker"], attacks: { Bite: 5 }, saves2: { "Ash Breath": ["dex", 11] },
      usage: { "Ash Breath": { recharge: 5 }, Flicker: { perDay: 2 } }, warnings: [] }
  }
];

/** A copy as a PDF gives it: lines cut every ~45 characters inside sentences, a word cut by a hyphen, ligatures. */
export function damagedLikePdf(text) {
  let cut = 0;
  return text.split("\n").map(line => {
    if ( line.length < 50 ) return line;
    const words = line.split(" ");
    const out = [];
    let current = "";
    for ( const w of words ) {
      if ( (current.length + w.length > 45) && current ) {
        // Every third cut splits a long word with a hyphen ("crea-" / "ture").
        if ( (++cut % 3 === 0) && (w.length > 7) && /^[a-z]+$/.test(w) ) { out.push(`${current} ${w.slice(0, 4)}-`); current = w.slice(4); continue; }
        out.push(current);
        current = w;
      }
      else current = current ? `${current} ${w}` : w;
    }
    if ( current ) out.push(current);
    return out.join("\n");
  }).join("\n").replace(/fi/g, "ﬁ").replace(/fl/g, "ﬂ");
}

/** A copy with every value of the ability table on its own line, as some web pages give it. */
export function oneValuePerLine(text) {
  return text.split("\n").map(line => {
    if ( /^(?:MOD SAVE|MOD JS)/.test(line) ) return "MOD\nSAVE";
    if ( /^(?:Str|Int|For) \d/.test(line) ) return line.split(/\s+/).join("\n");
    if ( /^STR DEX CON/.test(line) ) return line.split(/\s+/).join("\n");
    if ( /^\d+ \([+-]\d+\)/.test(line) ) return line.replace(/\) /g, ")\n");
    return line;
  }).join("\n");
}

/** The whole text on one line, as a copy from some viewers gives it. */
export const oneLine = text => text.replace(/\n/g, " ");
