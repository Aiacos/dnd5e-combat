/**
 * What a text says that dnd5e's own data can hold — a saving throw and its ability, an attack roll, damage, an area, half damage
 * on a save, healing, scaling with the slot or with character level. Small independent readers, English and French through the
 * lexicon (core/text/lexicon.mjs); each returns the value, the exact fragment it read and where it stands in the text.
 *
 * These are data statements, not rules: an item that already carries them needs nothing more. The rule readers live in
 * core/text/spell-text.mjs.
 *
 * Pure.
 */

import { alternation, keyOf, toFeet, NUMBER as NUM, tidyFormula as tidy } from "./lexicon.mjs";

const ABILITY = alternation("ability");
const DAMAGE = alternation("damageType");
const SHAPE = alternation("shape");
const DICE = String.raw`\d+d\d+(?:\s*[+-]\s*\d+)?|\d+(?=\s+(?:[A-Za-zé']+\s+)?(?:damage|dégâts))`;
const UNIT = String.raw`(?:feet|foot|ft\.?|mètres?|m|miles?|km)`;

const at = (m, group=0) => {
  const fragment = m[group] ?? m[0];
  const start = m.index + m[0].indexOf(fragment);
  return { fragment, start, end: start + fragment.length };
};

/** A saving throw: `{ ability, dc?, … }`. "Wisdom saving throw", "Dexterity Saving Throw: DC 13", "jet de sauvegarde de Sagesse". */
export function readSaves(text) {
  const out = [];
  const patterns = [
    new RegExp(String.raw`\b(?:DC (\d+) )?(${ABILITY}) sav(?:ing throw|e)(?:\s*:\s*DC (\d+))?`, "gi"),
    new RegExp(String.raw`\bjets? de sauvegarde (?:de |d')(${ABILITY})(?:\s*(?::|,)?\s*DD (\d+))?`, "gi"),
    new RegExp(String.raw`\bsauvegarde (?:de |d')(${ABILITY})(?: DD (\d+))?`, "gi")
  ];
  for ( const [i, re] of patterns.entries() ) {
    for ( const m of text.matchAll(re) ) {
      const word = (i === 0) ? m[2] : m[1];
      const dc = (i === 0) ? (m[1] ?? m[3]) : m[2];
      const ability = keyOf("ability", word);
      if ( !ability || out.some(o => (o.start <= m.index) && (o.end > m.index)) ) continue;
      // §620: "Advantage on Intelligence, Wisdom, and Charisma saving throws", "a +1 bonus to Wisdom saving throws": the bearer's
      // rolls (an effect), not a save the spell imposes.
      const before = text.slice(Math.max(0, m.index - 120), m.index);
      if ( (i === 0) && new RegExp(String.raw`\b(?:Advantage|Disadvantage|bonus|penalty|proficiency) (?:on|to|in|with) (?:(?:all |its |your |their )?(?:${ABILITY})(?:,| and| or|, and|, or)? ?)*$`, "i").test(before) ) continue;
      out.push({ ability, ...(dc ? { dc: Number(dc) } : {}), ...at(m) });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * §620: who the spell picks, and how far: "one creature of your choice that you can see within 15 feet of you", "against one
 * creature within 5 feet of you", "up to three creatures … within 30 feet of you" → `{ count, type: "creature", range, units: "ft" }`.
 * dnd5e's target (`affects.count`) and range hold it.
 */
export function readTarget(text) {
  const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
  const m = /\b(?:(up to) )?(a|an|one|two|three|four|five|six|\d+) (creature|target)s?(?: or object)?(?: of your choice)?(?: that you can see)?(?: and)? within (\d+) feet of you\b/i.exec(text);
  if ( !m ) return null;
  const count = WORDS[m[2].toLowerCase()] ?? Number(m[2]);
  return { count, type: "creature", range: Number(m[4]), units: "ft", ...(m[1] ? { upTo: true } : {}), ...at(m) };
}

/** An attack roll: `{ range: "melee"|"ranged", spell: boolean, bonus? }`. */
export function readAttacks(text) {
  const out = [];
  const patterns = [
    [/\b(melee|ranged) (spell|weapon) attack\b(?:\s*:\s*\+(\d+) to hit)?/gi, m => ({ range: m[1].toLowerCase(), spell: /spell/i.test(m[2]), bonus: m[3] })],
    // §620: "make up to two melee spell attacks": several attacks of one activity.
    [/\bmake (?:up to )?(?:two|three|four|\d+) (melee|ranged) (spell|weapon) attacks\b/gi, m => ({ range: m[1].toLowerCase(), spell: /spell/i.test(m[2]) })],
    [/\b(Melee|Ranged) Attack Roll\s*:\s*\+(\d+)/g, m => ({ range: m[1].toLowerCase(), spell: false, bonus: m[2] })],
    // "make a melee attack with it", "make one melee attack with the weapon used in the spell's casting": a weapon attack.
    [/\bmakes? (?:a|an|one) (melee|ranged) attack (?:roll )?with (?:it|the weapon|that weapon|a weapon)\b/gi, m => ({ range: m[1].toLowerCase(), spell: false, weapon: true })],
    [/\battaque (de sort|d'arme)? ?(au corps à corps|à distance)(?: (de sort|avec un sort))?/gi, m => ({ range: /corps/i.test(m[2]) ? "melee" : "ranged", spell: /sort/i.test(`${m[1] ?? ""}${m[3] ?? ""}`) })],
    [/\bjet d'attaque (au corps à corps|à distance)\s*:\s*\+(\d+)/gi, m => ({ range: /corps/i.test(m[1]) ? "melee" : "ranged", spell: false, bonus: m[2] })]
  ];
  for ( const [re, shape] of patterns ) {
    for ( const m of text.matchAll(re) ) {
      const { bonus, ...rest } = shape(m);
      if ( out.some(o => (o.start <= m.index) && (o.end > m.index)) ) continue;
      out.push({ ...rest, ...(bonus ? { bonus: Number(bonus) } : {}), ...at(m) });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** "1d6 + 2d6" → "3d6" (one die size); dice of several sizes stay a sum ("1d6 + 1d8"). A flat bonus is kept at the end. */
function sumDice(raw) {
  const terms = [...raw.matchAll(/(\d+)d(\d+)/g)];
  const bonus = /\d+d\d+\s*([+-])\s*(\d+)\s*$/.exec(raw);
  const sizes = new Set(terms.map(t => t[2]));
  const dice = (sizes.size === 1) ? `${terms.reduce((n, t) => n + Number(t[1]), 0)}d${terms[0][2]}` : terms.map(t => t[0]).join(" + ");
  return bonus ? `${dice} ${bonus[1]} ${bonus[2]}` : dice;
}

/**
 * Damage: `{ formula, type }`. "8d6 Fire damage", "7 (2d6) Fire damage", "2d8 + 3 Thunder damage", "1d8 dégâts de feu",
 * "2d6 dégâts tranchants". Not an increase ("increases by 1d6": see `readUpcast`), not "half as much damage".
 */
export function readDamage(text) {
  const out = [];
  const en = new RegExp(String.raw`(?:\b\d+ \()?(${DICE})\)? (${DAMAGE})(?:,? (?:or|and) (${DAMAGE}))? damage\b`, "gi");
  const fr = new RegExp(String.raw`(?:\b\d+ \()?(${DICE})\)? (?:points? de )?dégâts (${DAMAGE})`, "gi");
  // "takes Force damage equal to 4d12 plus your spellcasting ability modifier": the type first, then the dice.
  for ( const m of text.matchAll(new RegExp(String.raw`\b(${DAMAGE}) damage equal to (\d+d\d+)`, "gi")) ) {
    const type = keyOf("damageType", m[1]);
    if ( type ) out.push({ formula: m[2], type, ...at(m) });
  }
  for ( const re of [en, fr] ) {
    for ( const m of text.matchAll(re) ) {
      const before = text.slice(Math.max(0, m.index - 40), m.index);
      if ( /\b(?:increases? by|augmentent? de)\s*$/i.test(before) ) continue;
      // §620: "(for a total of 12d12 force damage)" sums damage already read.
      if ( /\bfor a total of\s*$/i.test(before) ) continue;
      const type = keyOf("damageType", m[2]);
      if ( !type ) continue;
      // §614: dice summed before the type ("1d6 + 2d6 Fire damage") are one formula.
      const sum = /((?:\d+d\d+\s*\+\s*)+)$/i.exec(before);
      if ( sum && !out.some(o => (o.end > m.index - sum[1].length) && (o.start < m.index)) ) {
        out.push({ formula: sumDice(sum[1] + m[1]), type, ...at(m), start: m.index - sum[1].length, fragment: sum[1] + m[0] });
        continue;
      }
      out.push({ formula: tidy(m[1]).trim(), type, ...at(m) });
    }
  }
  // §614: damage with no type ("taking 2d6 damage"): read, with an empty type (the GM picks one, or dnd5e leaves it untyped). Not
  // extra damage (a rule, not the item's damage), nor damage whose type is said after it ("of the triggering type").
  for ( const m of text.matchAll(new RegExp(String.raw`\b(?:takes?|taking|deals?|dealing|suffers?) (${DICE}) damage\b(?! of (?:the|that|a|its) )`, "gi")) ) {
    const start = m.index + m[0].indexOf(m[1]);
    if ( out.some(o => (o.start <= start) && (o.end > start)) ) continue;
    out.push({ formula: tidy(m[1]).trim(), type: "", untyped: true, ...at(m) });
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * An area: `{ shape, size, width?, height?, units: "ft", converted }` — dnd5e's template types (`sphere`, `radius` for an
 * Emanation, `cone`, `cube`, `cylinder`, `line`). Sizes in metres are converted to feet and flagged `converted`.
 */
export function readAreas(text) {
  const out = [];
  const add = (m, shapeWord, size, unit, extra={}) => {
    const shape = keyOf("shape", shapeWord);
    const feet = toFeet(size, unit);
    if ( !shape || !feet || out.some(o => (o.start <= m.index) && (o.end > m.index)) ) return;
    // An example or one shape among several the caster picks ("one 50-foot square, … or twenty-five 10-foot squares", "For example,
    // if you affect a 40-foot square") is not the spell's area.
    const sentenceBefore = text.slice(Math.max(0, m.index - 120), m.index).split(/[.!?]\s/).at(-1);
    const sentenceAfter = text.slice(m.index + m[0].length, m.index + m[0].length + 160).split(/[.!?](?:\s|$)/)[0];
    if ( /\b(?:for example|such as)\b/i.test(sentenceBefore) ) return;
    // "one 5-foot square" is one space of the grid (where a creature stands), not an area to place.
    if ( (shape === "square") && (feet.feet <= 5) ) return;
    if ( new RegExp(String.raw`(?:,|\bor) (?:[a-z-]+ ){0,3}${NUM}-(?:foot|feet)\b`, "i").test(sentenceAfter) ) return;
    if ( new RegExp(String.raw`${NUM}-(?:foot|feet)\b[^.]*(?:,|\bor) (?:[a-z-]+ ){1,3}$`, "i").test(sentenceBefore) ) return;
    const more = {};
    for ( const [k, v] of Object.entries(extra) ) {
      const f = v ? toFeet(v[0], v[1]) : null;
      if ( f ) more[k] = f.feet;
    }
    out.push({ shape, size: feet.feet, ...more, units: "ft", converted: feet.converted, ...at(m) });
  };
  // "20-foot-radius Sphere", "5-foot-radius, 40-foot-high Cylinder", "15-foot Cone", "30-foot Emanation", "10-foot Cube".
  // Also with one word between ("10-foot-radius invisible sphere") and in the plural ("ten 10-foot Cubes").
  for ( const m of text.matchAll(new RegExp(String.raw`\b(${NUM})-(foot|feet)(?:-radius)?(?:,? (${NUM})-(?:foot|feet)-high)? (?:[a-z]+ )?(${SHAPE})s?\b`, "gi")) ) {
    add(m, m[4], m[1], "ft", { height: m[3] ? [m[3], "ft"] : null });
  }
  // "in the shape of a cylinder that is 10 feet tall with a 60-foot radius".
  for ( const m of text.matchAll(new RegExp(String.raw`\b(${SHAPE}) that is (${NUM}) (?:feet|foot) (?:tall|high) with a (${NUM})-foot radius\b`, "gi")) ) {
    add(m, m[1], m[3], "ft", { height: [m[2], "ft"] });
  }
  // "a circle with a 5-foot radius", "a sphere of water with a 5-foot radius".
  for ( const m of text.matchAll(new RegExp(String.raw`\b(${SHAPE})(?: of [a-z]+)? with an? (${NUM})-foot radius\b`, "gi")) ) {
    add(m, m[1], m[2], "ft");
  }
  // "a 20-foot-square area" (the hyphenated form; "a 20-foot square" is read above). Not "a 5-foot-square space / section / panel":
  // a place or a piece of something, not the spell's area.
  for ( const m of text.matchAll(new RegExp(String.raw`\b(${NUM})-foot-square area\b`, "gi")) ) add(m, "square", m[1], "ft");
  // A bare radius (2014): "in a 10-foot radius around you" is an Emanation; "in a 30-foot radius centered on a point" has no shape
  // word, the nearest is a Sphere (a guess). Never a light's radius ("Bright Light in a 20-foot radius" is not an area).
  for ( const m of text.matchAll(new RegExp(String.raw`\b(?:in|within) an? (${NUM})-foot radius (around you|centered on you|centered on (?:a|that|the) point)\b`, "gi")) ) {
    if ( /\blight\b[^.,;]*$/i.test(text.slice(Math.max(0, m.index - 40), m.index)) ) continue;
    const self = /you$/i.test(m[2]);
    const before = out.length;
    add(m, self ? "emanation" : "sphere", m[1], "ft");
    if ( !self && (out.length > before) ) out.at(-1).fit = "nearest";
  }
  // "a Line 100 feet long and 5 feet wide", "100-foot-long, 5-foot-wide Line".
  for ( const m of text.matchAll(new RegExp(String.raw`\bLine(?: of [a-z ]+?)? (${NUM}) (?:feet|foot) long and (${NUM}) (?:feet|foot) wide`, "gi")) ) {
    add(m, "line", m[1], "ft", { width: [m[2], "ft"] });
  }
  for ( const m of text.matchAll(new RegExp(String.raw`\b(${NUM})-foot-long,? (?:and )?(${NUM})-foot-wide Line\b`, "gi")) ) {
    add(m, "line", m[1], "ft", { width: [m[2], "ft"] });
  }
  // The width first: "a 5-foot-wide, 60-foot-long Line".
  for ( const m of text.matchAll(new RegExp(String.raw`\b(${NUM})-foot-wide,? (?:and )?(${NUM})-foot-long Line\b`, "gi")) ) {
    add(m, "line", m[2], "ft", { width: [m[1], "ft"] });
  }
  // An area given as box dimensions, with no shape word: "The area can be up to 30 feet long, up to 10 feet wide, and up to 10 feet
  // tall". dnd5e has no box: the nearest of its areas is a Line (length and width), the height kept (`fit: "nearest"`, a guess).
  for ( const m of text.matchAll(new RegExp(String.raw`\b(?:up to )?(${NUM}) (?:feet|foot) long,? (?:and )?(?:up to )?(${NUM}) (?:feet|foot) wide(?:,? (?:and )?(?:up to )?(${NUM}) (?:feet|foot) (?:tall|high|deep))?`, "gi")) ) {
    if ( /\bLine(?: of [a-z ]+?)? $/i.test(text.slice(Math.max(0, m.index - 30), m.index)) ) continue;
    const before = out.length;
    add(m, "line", m[1], "ft", { width: [m[2], "ft"], height: m[3] ? [m[3], "ft"] : null });
    if ( out.length > before ) out.at(-1).fit = "nearest";
  }
  // French: "sphère de 6 m de rayon", "cône de 4,50 m", "cube de 3 m d'arête", "émanation de 3 m", "cylindre de 3 m de rayon et 12 m de haut".
  for ( const m of text.matchAll(new RegExp(String.raw`(?<![A-Za-zÀ-ÿ])(${SHAPE}) de (${NUM}) (${UNIT})(?: de (?:rayon|côté|long)| d'arête)?(?: (?:et|sur) (?:de )?(${NUM}) (${UNIT}) de (haut|large))?`, "gi")) ) {
    const second = m[4] ? { [/haut/i.test(m[6]) ? "height" : "width"]: [m[4], m[5]] } : {};
    add(m, m[1], m[2], m[3], second);
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Half damage on a successful save. */
export function readHalf(text) {
  const m = /\bhalf as much damage(?: only)?(?: on a successful (?:one|save))?|\bSuccess\s*:\s*Half damage|\bon a successful save, (?:a|the) (?:creature|target) takes half(?: as much)? damage|\bla moitié (?:de ces|des) dégâts(?: seulement)?(?: en cas de (?:réussite|jet de sauvegarde réussi))?|\bRéussite\s*:\s*(?:la )?moitié des dégâts/i.exec(text);
  if ( !m ) return null;
  // "On a miss … half as much" is about an attack, not a save.
  if ( /\b(?:On a miss|en cas d'échec de l'attaque)\b[^.]*$/i.test(text.slice(Math.max(0, m.index - 80), m.index)) ) return null;
  return { ...at(m) };
}

/** Healing: `{ formula, modifier: boolean }` — "regains … Hit Points equal to 2d8 plus your spellcasting ability modifier". */
export function readHealing(text) {
  const m = /\bregains? (?:a number of )?Hit Points equal to (\d+d\d+(?:\s*\+\s*\d+)?)( (?:plus|\+) your spellcasting ability modifier)?/i.exec(text)
    ?? /\bregains? (\d+d\d+(?:\s*\+\s*\d+)?)( (?:plus|\+) your spellcasting ability modifier)? Hit Points/i.exec(text)
    ?? /\brécupère (?:un nombre de points de vie égal à )?(\d+d\d+(?:\s*\+\s*\d+)?)( \+ (?:le|votre) modificateur de (?:votre )?caractéristique d'incantation)?/i.exec(text);
  return m ? { formula: tidy(m[1]).trim(), modifier: !!m[2], ...at(m) } : null;
}

/** "one", "two", "an", "deux"… → a number; null when the word is not one. */
const WORD_NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5 };
const countOf = w => /^\d+$/.test(w) ? Number(w) : (WORD_NUMBERS[String(w).toLowerCase()] ?? null);
const COUNT_WORD = String.raw`\d+|an?|one|two|three|four|five|six|une?|deux|trois|quatre`;

/** What one more of each step adds: projectiles (each one a target in dnd5e's data) or targets. */
const PROJECTILES = String.raw`darts?|rays?|beams?|bolts?|orbs?|missiles?|arrows?|motes?|fléchettes?|rayons?`;
const TARGETS = String.raw`(?:willing )?creatures?|targets?|humanoids?|objects?|undead|beasts?|corpses?|créatures?|cibles?|humanoïdes?`;

/**
 * "for each slot level above 1st", "for every two slot levels above the 2nd", "for each spell slot level above 3",
 * "par niveau d'emplacement au-delà du niveau 1": `every` (1 or 2) and `above`.
 */
const STEP = new RegExp(String.raw`,?\s*\b(?:for (?:each|every)|per) (?:(two|2) )?(?:spell )?slot(?: levels?)? (?:above|beyond) (?:the )?(\d)(?:st|nd|rd|th)?\b`
  + String.raw`|,?\s*\b(?:par|pour chaque) niveau d'emplacement (?:de sort )?(?:au-delà|supérieur au|au-dessus) (?:du |de )?(?:niveau )?(\d)`, "i");
/** The 2014 opener, with or without the heading: "When you cast this spell using a spell slot of 2nd level or higher,". */
const OPENER = /\b(?:When|If) you cast this spell using a spell slot of (\d)(?:st|nd|rd|th) level or higher,?\s*|\bLorsque vous lancez ce sort (?:en utilisant|avec) un emplacement de (?:sort de )?niveau (\d) ou supérieur,?\s*/i;
const HEADING = /\b(?:Using a High(?:er)?-Level Spell Slot|At Higher Levels|Emplacement de niveau supérieur|Aux niveaux supérieurs)\s*[.:]?\s*/i;

/**
 * The clauses of what grows with each step, read from the words before the step ("the damage increases by 1d6", "you can target one
 * additional creature", "the radius of the sphere increases by 5 feet", "the duration increases by 1 minute"). A clause whose subject
 * is not understood comes back as `{ what: "other" }`.
 */
function clausesOf(segment) {
  const out = [];
  // One more dart, one additional creature: "you can target one additional creature", "evoke one additional dart and target up to one
  // additional creature" (the first one counts), "une créature supplémentaire".
  const count = new RegExp(String.raw`\b(${COUNT_WORD}) (?:more |additional |extra )?(${PROJECTILES}|${TARGETS})(?: supplémentaires?| de plus)?\b`, "gi");
  for ( const m of segment.matchAll(count) ) {
    if ( !/\b(?:more|additional|extra)\b|supplémentaire|de plus/i.test(m[0]) ) continue;
    const n = countOf(m[1]);
    if ( !n ) continue;
    const projectile = new RegExp(String.raw`^(?:${PROJECTILES})$`, "i").test(m[2]);
    out.push({ what: "count", noun: projectile ? "projectile" : "target", step: n, word: m[2].toLowerCase(), index: m.index, length: m[0].length });
    break;
  }
  // "… increases by <amount>", "deals an extra 1d6 damage", "les dégâts augmentent de 1d6".
  // A bare number ("the combined Challenge Rating increases by 2") is a growth too, of something no data holds: "other".
  const grows = /\b((?:[\p{L}’'()-]+ ){0,6}?)(?:increases?|increase|augmentent|augmente) (?:by|de) (\d+d\d+|\d+ (?:feet|foot|minutes?|hours?|rounds?|days?|m|mètres?)|\d+)\b|\b(?:deals?|takes?|inflige) (?:an? )?(?:(?:extra|additional) )?(\d+d\d+)(?: of [a-z]+)?(?: [a-z]+)? (?:damage|dégâts)\b/giu;
  // "Increase this spell's initial and ongoing damage by 1d4".
  const increase = /\bIncrease (?:this spell['’]s |the )?((?:[a-z]+ ){0,4}?)(damage|healing) by (\d+d\d+)\b/gi;
  for ( const m of segment.matchAll(increase) ) {
    out.push({ what: /healing/i.test(m[2]) ? "healing" : "damage", formula: m[3], ...((m[2] === "damage") ? { all: /\band\b/.test(m[1]) } : {}), index: m.index, length: m[0].length });
  }
  for ( const m of segment.matchAll(grows) ) {
    if ( m[3] ) { out.push({ what: "damage", formula: m[3], index: m.index, length: m[0].length }); continue; }
    const subject = m[1].toLowerCase();
    const amount = m[2];
    // Dice, or a flat amount of damage or healing ("the healing increases by 10").
    const dice = /^\d+d\d+$/.test(amount) || (/^\d+$/.test(amount) && /\b(?:damage|healing|dégâts|soins)\b/.test(subject));
    const unit = /^(\d+) (feet|foot|m|mètres?|minutes?|hours?|rounds?|days?)$/.exec(amount);
    let clause = { what: "other" };
    if ( dice && /\b(?:healing|hit points regained|soins)\b/.test(subject) ) clause = { what: "healing", formula: amount };
    else if ( dice && /\b(?:damage|dégâts)\b/.test(subject) ) clause = { what: "damage", formula: amount, all: /\b(?:both|all|each)\b|\band the\b|\bet les\b/.test(subject) };
    else if ( unit && /^(?:feet|foot|m|mètres?)$/.test(unit[2]) && /\b(?:radius|size|area|cube|sphere|cone|line|length|width|aura|emanation|rayon|zone|taille)\b/.test(subject) ) {
      clause = { what: "area", size: Number(unit[1]), units: /^(?:feet|foot)$/.test(unit[2]) ? "ft" : "m" };
    }
    else if ( unit && /\b(?:duration|durée)\b/.test(subject) ) clause = { what: "duration", value: Number(unit[1]), units: unit[2].replace(/s$/, "") };
    // "the number of targets increases by 1".
    else if ( /^\d+$/.test(amount) && /\bnumber of (?:targets|creatures)\b/.test(subject) ) clause = { what: "count", noun: "target", step: Number(amount), word: "target" };
    out.push({ ...clause, index: m.index, length: m[0].length });
  }
  return out.sort((a, b) => a.index - b.index);
}

/** How many of a noun the spell gives before scaling ("three glowing darts", "up to three creatures", "a humanoid"): a number or null. */
function baseCountOf(body, word, noun) {
  const stem = word.replace(/s$/, "");
  const nouns = (noun === "target") ? String.raw`${stem}s?|creatures?|targets?` : String.raw`${stem}s?`;
  const m = new RegExp(String.raw`\b(?:up to )?(${COUNT_WORD}) (?:[a-z]+ ){0,2}?(?:${nouns})\b`, "i").exec(body);
  return m ? countOf(m[1]) : null;
}

/**
 * Scaling with the spell slot, 2024 and 2014 wordings alike: "The damage increases by 1d6 for each spell slot level above 3", "When you
 * cast this spell using a spell slot of 2nd level or higher, the damage increases by 1d6 for every two slot levels above 2nd" →
 * `{ what, above, every, … }`:
 *  - `damage` / `healing`: `formula` added per step (`all`: the subject names every damage, "Both types of damage");
 *  - `count`: `step` more projectiles or targets per step (`noun` "projectile"|"target", `base` the number before scaling when read);
 *  - `area`: the area's size grows by `size` `units` per step; `duration`: the duration grows by `value` `units` per step.
 * `every`: 2 for "every two slot levels" (absent: each level). `also`: other growths of the same step, of other kinds ("the duration
 * increases by 1 minute and the radius by 10 feet"). `partial`: something else in the paragraph grows or is said, and was not read.
 * Anything else under the heading (no step, a subject not understood, two different growths of the same kind) comes back as
 * `{ what: "other" }`, to be shown and left to the GM.
 */
export function readUpcast(text) {
  const heading = HEADING.exec(text);
  const opener = OPENER.exec(heading ? text.slice(heading.index) : text);
  if ( !heading && !opener ) return null;
  // The paragraph: from the heading (or the 2014 opener alone) to the end of its line.
  const from = heading ? heading.index + heading[0].length : opener.index;
  const line = text.slice(from).split("\n")[0];
  const other = () => ({ what: "other", fragment: line.trim(), start: from, end: from + line.length });
  const open = OPENER.exec(line);
  const bodyStart = open ? open.index + open[0].length : 0;
  const step = STEP.exec(line.slice(bodyStart));
  if ( !step ) return other();
  const above = Number(step[2] ?? step[3]);
  const every = step[1] ? 2 : 1;
  const stepStart = bodyStart + step.index;
  const stepEnd = stepStart + step[0].length;
  // The growth usually comes before the step, in the sentence the step closes ("the damage increases by 1d6 for each slot level
  // above 1st"); else after it, up to the end of that sentence ("For each slot level above 4th, you affect one additional target").
  const cut = line.slice(bodyStart, stepStart).lastIndexOf(". ");
  let segmentAt = (cut >= 0) ? bodyStart + cut + 2 : bodyStart;
  let segment = line.slice(segmentAt, stepStart);
  let clauses = clausesOf(segment);
  let lead = false;
  if ( !clauses.some(c => c.what !== "other") ) {
    const stop = line.indexOf(".", stepEnd);
    const next = line.slice(stepEnd, (stop < 0) ? undefined : stop);
    const following = clausesOf(next);
    if ( following.some(c => c.what !== "other") ) { lead = true; segmentAt = stepEnd; segment = next; clauses = following; }
  }
  const after = lead ? line.slice(segmentAt + segment.length) : line.slice(stepEnd);
  const known = clauses.filter(c => c.what !== "other");
  if ( !known.length ) return other();
  // Two growths of the same kind (the fist's damage and the hand's): which part takes which is not for a reader to guess.
  if ( new Set(known.map(c => c.what)).size !== known.length ) return other();
  const [first, ...also] = known;
  // Something else is said in the paragraph before the sentence read (another upgrade), or grows after it.
  const before = line.slice(bodyStart, lead ? stepStart : segmentAt).replace(/\b(?:In addition|Additionally|Also|De plus)\b,?/gi, "");
  const grows = /\b(?:increases?|augmentent) (?:by|de) \d|\b(?:additional|extra|one more|supplémentaires?)\b/i;
  const partial = (clauses.length > known.length) || STEP.test(after) || grows.test(after) || /\p{L}/u.test(before);
  const { index, length, ...value } = first;
  if ( value.what === "count" ) {
    value.base = baseCountOf(text.slice(0, heading ? heading.index : opener.index), value.word, value.noun);
    delete value.word;
  }
  // The fragment: the step and the clause it scales, whichever comes first.
  const start = from + (lead ? stepStart : segmentAt + index);
  const end = from + (lead ? segmentAt + index + length : stepEnd);
  if ( !value.all ) delete value.all;
  return { ...value, above, ...((every > 1) ? { every } : {}), ...(also.length ? { also: also.map(({ index: _i, length: _l, word: _w, all, ...c }) => (all ? { ...c, all } : c)) } : {}),
    ...(partial ? { partial: true } : {}), fragment: text.slice(start, end), start, end };
}

/** Cantrip scaling: "The damage increases by 1d10 when you reach levels 5 (2d10), 11 (3d10), and 17 (4d10)" → `{ formula }`. */
export function readCantripScaling(text) {
  // §614: two tracks. "The damage increases by one die when you reach level 5 (2d8 or 2d12)…": each damage part gains one die of its
  // own (`dice: 1`, `all`); "The damage increases by 1d8 and the second damage by 1d4…": one formula per part (`formulas`, `all`);
  // "The damage of both increases by 1d8": the same formula on every part (`all`).
  const oneDie = /\b(?:Cantrip Upgrade\s*[.:]?\s*)?(?:The |This )?(?:spell['’]s )?damage increases by one die when you reach (?:levels? 5|5th level)\b[^.]*/i.exec(text);
  if ( oneDie ) return { formula: null, dice: 1, all: true, ...at(oneDie) };
  const two = /\b(?:Cantrip Upgrade\s*[.:]?\s*)?The [a-z ]*?damage increases by (\d+d\d+),? and the [a-z ]+? (?:increases )?by (\d+d\d+),? when you reach levels? 5\b[^.]*/i.exec(text);
  if ( two ) return { formula: two[1], formulas: [two[1], two[2]], all: true, ...at(two) };
  const both = /\b(?:Cantrip Upgrade\s*[.:]?\s*)?(?:The|Both) [a-z ]*?damage[a-z ]*? (?:both|each) increases? by (\d+d\d+) when you reach levels? 5\b[^.]*|\b(?:Cantrip Upgrade\s*[.:]?\s*)?Both [a-z ]+ increase by (\d+d\d+) when you reach levels? 5\b[^.]*/i.exec(text);
  if ( both ) return { formula: both[1] ?? both[2], all: true, ...at(both) };
  const m = /\b(?:Cantrip Upgrade\s*[.:]?\s*)?The damage increases by (\d+d\d+) when you reach levels? 5\b[^.]*/i.exec(text)
    // The older form: "This spell's damage increases when you reach certain levels. At 5th level, … an extra 1d8 …".
    ?? /\b(?:This|The) spell['’]s damage increases (?:by (\d+d\d+) )?when you reach (?:certain|higher|5th) levels?\b[^.]*\.(?:\s*At 5th level\b[^.]*?\b(?:an extra |by |deals? |to )(\d+d\d+))?/i.exec(text)
    ?? /\b(?:Amélioration de sort mineur\s*[.:]?\s*)?(?:Les|Ces) dégâts augmentent de (\d+d\d+) (?:lorsque|quand) vous atteignez (?:le |les )?niveaux? 5\b[^.]*/i.exec(text);
  const formula = m ? (m[1] ?? m[2] ?? null) : null;
  return formula ? { formula, ...at(m) } : null;
}
