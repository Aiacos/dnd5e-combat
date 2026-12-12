/**
 * A small English / French lexicon of rule terms for the text reader: abilities, damage types, conditions, sizes, area shapes,
 * spell schools, rarities, header labels. Words of the rules, not sentences of any book. Keys are dnd5e's own
 * (`CONFIG.DND5E.abilities`, `damageTypes`, `conditionTypes`, `actorSizes`, `areaTargetTypes`, `spellSchools`, `itemRarity`).
 *
 * Pure.
 */

export const LEXICON = Object.freeze({
  ability: {
    str: { en: ["strength"], fr: ["force"] },
    dex: { en: ["dexterity"], fr: ["dextérité"] },
    con: { en: ["constitution"], fr: ["constitution"] },
    int: { en: ["intelligence"], fr: ["intelligence"] },
    wis: { en: ["wisdom"], fr: ["sagesse"] },
    cha: { en: ["charisma"], fr: ["charisme"] }
  },
  damageType: {
    acid: { en: ["acid"], fr: ["acide", "d'acide"] },
    bludgeoning: { en: ["bludgeoning"], fr: ["contondants", "contondant"] },
    cold: { en: ["cold"], fr: ["froid", "de froid"] },
    fire: { en: ["fire"], fr: ["feu", "de feu"] },
    force: { en: ["force"], fr: ["force", "de force"] },
    lightning: { en: ["lightning"], fr: ["foudre", "de foudre"] },
    necrotic: { en: ["necrotic"], fr: ["nécrotiques", "nécrotique"] },
    piercing: { en: ["piercing"], fr: ["perforants", "perforant"] },
    poison: { en: ["poison"], fr: ["poison", "de poison"] },
    psychic: { en: ["psychic"], fr: ["psychiques", "psychique"] },
    radiant: { en: ["radiant"], fr: ["radiants", "radiant"] },
    slashing: { en: ["slashing"], fr: ["tranchants", "tranchant"] },
    thunder: { en: ["thunder"], fr: ["tonnerre", "de tonnerre"] }
  },
  condition: {
    blinded: { en: ["blinded"], fr: ["aveuglé", "aveuglée"] },
    charmed: { en: ["charmed"], fr: ["charmé", "charmée"] },
    deafened: { en: ["deafened"], fr: ["assourdi", "assourdie"] },
    frightened: { en: ["frightened"], fr: ["effrayé", "effrayée"] },
    grappled: { en: ["grappled"], fr: ["agrippé", "agrippée"] },
    incapacitated: { en: ["incapacitated"], fr: ["neutralisé", "neutralisée"] },
    invisible: { en: ["invisible"], fr: ["invisible"] },
    paralyzed: { en: ["paralyzed"], fr: ["paralysé", "paralysée"] },
    petrified: { en: ["petrified"], fr: ["pétrifié", "pétrifiée"] },
    poisoned: { en: ["poisoned"], fr: ["empoisonné", "empoisonnée"] },
    prone: { en: ["prone"], fr: ["à terre"] },
    restrained: { en: ["restrained"], fr: ["entravé", "entravée"] },
    stunned: { en: ["stunned"], fr: ["étourdi", "étourdie"] },
    unconscious: { en: ["unconscious"], fr: ["inconscient", "inconsciente"] }
  },
  size: {
    tiny: { en: ["tiny"], fr: ["très petite", "très petit", "tp"] },
    sm: { en: ["small"], fr: ["petite", "petit"] },
    med: { en: ["medium"], fr: ["moyenne", "moyen"] },
    lg: { en: ["large"], fr: ["grande", "grand"] },
    huge: { en: ["huge"], fr: ["très grande", "très grand", "tg"] },
    grg: { en: ["gargantuan"], fr: ["gigantesque"] }
  },
  shape: {
    sphere: { en: ["sphere"], fr: ["sphère"] },
    radius: { en: ["emanation"], fr: ["émanation"] },
    cone: { en: ["cone"], fr: ["cône"] },
    cube: { en: ["cube"], fr: ["cube"] },
    cylinder: { en: ["cylinder"], fr: ["cylindre"] },
    line: { en: ["line"], fr: ["ligne"] },
    // dnd5e's `square` (a rect template on the ground: Entangle, Grease) and `circle` (a flat circle: Earthquake).
    square: { en: ["square"], fr: ["carré"] },
    circle: { en: ["circle"], fr: ["cercle"] }
  },
  school: {
    abj: { en: ["abjuration"], fr: ["abjuration"] },
    con: { en: ["conjuration"], fr: ["invocation"] },
    div: { en: ["divination"], fr: ["divination"] },
    enc: { en: ["enchantment"], fr: ["enchantement"] },
    evo: { en: ["evocation"], fr: ["évocation"] },
    ill: { en: ["illusion"], fr: ["illusion"] },
    nec: { en: ["necromancy"], fr: ["nécromancie"] },
    trs: { en: ["transmutation", "transformation"], fr: ["transmutation"] }
  },
  rarity: {
    common: { en: ["common"], fr: ["commun", "commune", "courant", "courante"] },
    uncommon: { en: ["uncommon"], fr: ["peu commun", "peu commune", "peu courant", "peu courante"] },
    rare: { en: ["rare"], fr: ["rare"] },
    veryRare: { en: ["very rare"], fr: ["très rare"] },
    legendary: { en: ["legendary"], fr: ["légendaire"] },
    artifact: { en: ["artifact"], fr: ["artéfact", "artefact"] }
  },
  creatureType: {
    aberration: { en: ["aberration", "aberrations"], fr: ["aberration", "aberrations"] },
    beast: { en: ["beast", "beasts"], fr: ["bête", "bêtes"] },
    celestial: { en: ["celestial", "celestials"], fr: ["céleste", "célestes"] },
    construct: { en: ["construct", "constructs"], fr: ["créature artificielle", "créatures artificielles", "artificiel", "artificiels"] },
    dragon: { en: ["dragon", "dragons"], fr: ["dragon", "dragons"] },
    elemental: { en: ["elemental", "elementals"], fr: ["élémentaire", "élémentaires"] },
    fey: { en: ["fey"], fr: ["fée", "fées"] },
    fiend: { en: ["fiend", "fiends"], fr: ["fiélon", "fiélons"] },
    giant: { en: ["giant", "giants"], fr: ["géant", "géants"] },
    humanoid: { en: ["humanoid", "humanoids"], fr: ["humanoïde", "humanoïdes"] },
    monstrosity: { en: ["monstrosity", "monstrosities"], fr: ["monstruosité", "monstruosités"] },
    ooze: { en: ["ooze", "oozes"], fr: ["vase", "vases"] },
    plant: { en: ["plant", "plants"], fr: ["plante", "plantes"] },
    undead: { en: ["undead"], fr: ["mort-vivant", "morts-vivants"] }
  },
  // Stat blocks (core/text/statblock.mjs): skills, senses, speeds, languages — `CONFIG.DND5E.skills`, `senses`, `movementTypes`,
  // `languages` keys.
  skill: {
    acr: { en: ["acrobatics"], fr: ["acrobaties"] },
    ani: { en: ["animal handling"], fr: ["dressage"] },
    arc: { en: ["arcana"], fr: ["arcanes"] },
    ath: { en: ["athletics"], fr: ["athlétisme"] },
    dec: { en: ["deception"], fr: ["tromperie"] },
    his: { en: ["history"], fr: ["histoire"] },
    ins: { en: ["insight"], fr: ["intuition", "perspicacité"] },
    itm: { en: ["intimidation"], fr: ["intimidation"] },
    inv: { en: ["investigation"], fr: ["investigation"] },
    med: { en: ["medicine"], fr: ["médecine"] },
    nat: { en: ["nature"], fr: ["nature"] },
    prc: { en: ["perception"], fr: ["perception"] },
    prf: { en: ["performance"], fr: ["représentation"] },
    per: { en: ["persuasion"], fr: ["persuasion"] },
    rel: { en: ["religion"], fr: ["religion"] },
    slt: { en: ["sleight of hand"], fr: ["escamotage"] },
    ste: { en: ["stealth"], fr: ["discrétion"] },
    sur: { en: ["survival"], fr: ["survie"] }
  },
  sense: {
    darkvision: { en: ["darkvision"], fr: ["vision dans le noir", "vision dans les ténèbres"] },
    blindsight: { en: ["blindsight"], fr: ["vision aveugle"] },
    tremorsense: { en: ["tremorsense"], fr: ["perception des vibrations"] },
    truesight: { en: ["truesight"], fr: ["vision véritable", "vision lucide"] }
  },
  movement: {
    walk: { en: ["walk"], fr: ["marche"] },
    burrow: { en: ["burrow"], fr: ["creusement", "fouissement"] },
    climb: { en: ["climb"], fr: ["escalade"] },
    fly: { en: ["fly"], fr: ["vol"] },
    swim: { en: ["swim"], fr: ["nage"] }
  },
  language: {
    common: { en: ["common"], fr: ["commun"] },
    draconic: { en: ["draconic"], fr: ["draconique"] },
    dwarvish: { en: ["dwarvish"], fr: ["nain"] },
    elvish: { en: ["elvish"], fr: ["elfique"] },
    giant: { en: ["giant"], fr: ["géant"] },
    gnomish: { en: ["gnomish"], fr: ["gnome"] },
    goblin: { en: ["goblin"], fr: ["gobelin"] },
    halfling: { en: ["halfling"], fr: ["halfelin"] },
    orc: { en: ["orc"], fr: ["orque"] },
    sign: { en: ["common sign language", "sign language"], fr: ["langue des signes commune", "langue des signes"] },
    aarakocra: { en: ["aarakocra"], fr: ["aarakocra"] },
    abyssal: { en: ["abyssal"], fr: ["abyssal"] },
    cant: { en: ["thieves' cant"], fr: ["argot des voleurs"] },
    celestial: { en: ["celestial"], fr: ["céleste"] },
    deep: { en: ["deep speech"], fr: ["profond"] },
    druidic: { en: ["druidic"], fr: ["druidique"] },
    gith: { en: ["gith"], fr: ["gith"] },
    gnoll: { en: ["gnoll"], fr: ["gnoll"] },
    infernal: { en: ["infernal"], fr: ["infernal"] },
    primordial: { en: ["primordial"], fr: ["primordial"] },
    aquan: { en: ["aquan"], fr: ["aquatique"] },
    auran: { en: ["auran"], fr: ["aérien"] },
    ignan: { en: ["ignan"], fr: ["igné"] },
    terran: { en: ["terran"], fr: ["terreux"] },
    sylvan: { en: ["sylvan"], fr: ["sylvestre"] },
    undercommon: { en: ["undercommon"], fr: ["commun des profondeurs"] }
  }
});

const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every word of a category in one or both languages, longest first — for an alternation in a pattern. */
export function wordsOf(category, language=null) {
  const langs = language ? [language] : ["en", "fr"];
  const all = Object.values(LEXICON[category] ?? {}).flatMap(entry => langs.flatMap(l => entry[l] ?? []));
  return [...new Set(all)].sort((a, b) => b.length - a.length);
}

/** `(?:word|word|…)` for a category. */
export function alternation(category, language=null) {
  return `(?:${wordsOf(category, language).map(escape).join("|")})`;
}

/** The dnd5e key of a word ("Sagesse" → "wis"), or null. */
export function keyOf(category, word, language=null) {
  const w = String(word ?? "").toLowerCase().trim();
  if ( !w ) return null;
  const langs = language ? [language] : ["en", "fr"];
  for ( const [key, entry] of Object.entries(LEXICON[category] ?? {}) ) {
    if ( langs.some(l => (entry[l] ?? []).includes(w)) ) return key;
  }
  return null;
}

/** Feet per metre as French books of the game round it: 1,50 m is 5 ft. */
const FEET_PER_METRE = 5 / 1.5;

/**
 * A distance in feet from a number written in a text and its unit. Metres are converted the way the game's French books do
 * (1,50 m = 5 ft, 9 m = 30 ft), rounded to the nearest foot.
 * @param {string|number} value  "1,50", "9", 30
 * @param {string} unit          "m", "mètres", "ft", "feet", "foot", "pi", "pieds", "mile(s)", "km"
 * @returns {{feet: number, converted: boolean}|null}
 */
export function toFeet(value, unit) {
  const n = Number(String(value).replace(",", ".").replace(/\s/g, ""));
  if ( !Number.isFinite(n) ) return null;
  const u = String(unit ?? "").toLowerCase();
  if ( /^(?:m|mètres?|metres?)$/.test(u) ) return { feet: Math.round(n * FEET_PER_METRE), converted: true };
  if ( /^(?:km|kilomètres?)$/.test(u) ) return { feet: Math.round(n * 1000 * FEET_PER_METRE), converted: true };
  if ( /^(?:miles?)$/.test(u) ) return { feet: n * 5280, converted: false };
  return { feet: n, converted: false };
}

/** A number as the texts write it, with a decimal point or comma (a regular expression source). */
export const NUMBER = String.raw`\d+(?:[.,]\d+)?`;

/** A dice formula without spaces, then one space around each sign: "1d6 + 2". */
export const tidyFormula = formula => String(formula).replace(/\s+/g, "").replace(/([+-])/g, " $1 ");
