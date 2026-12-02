/**
 * What a text says that dnd5e's own data can hold — a saving throw and its ability, an attack roll, damage, an area, half damage
 * on a save, healing, scaling with the slot or with character level. Small independent readers, English and French through the
 * lexicon (core/text/lexicon.mjs); each returns the value, the exact fragment it read and where it stands in the text.
 *
 * These are data statements, not rules: an item that already carries them needs nothing more. The rule readers live in
 * core/spell-text.mjs.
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
      out.push({ ability, ...(dc ? { dc: Number(dc) } : {}), ...at(m) });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** An attack roll: `{ range: "melee"|"ranged", spell: boolean, bonus? }`. */
export function readAttacks(text) {
  const out = [];
  const patterns = [
    [/\b(melee|ranged) (spell|weapon) attack\b(?:\s*:\s*\+(\d+) to hit)?/gi, m => ({ range: m[1].toLowerCase(), spell: /spell/i.test(m[2]), bonus: m[3] })],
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
      const type = keyOf("damageType", m[2]);
      if ( !type ) continue;
      out.push({ formula: tidy(m[1]).trim(), type, ...at(m) });
    }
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
  // "a Line 100 feet long and 5 feet wide", "100-foot-long, 5-foot-wide Line".
  for ( const m of text.matchAll(new RegExp(String.raw`\bLine(?: of [a-z ]+?)? (${NUM}) (?:feet|foot) long and (${NUM}) (?:feet|foot) wide`, "gi")) ) {
    add(m, "line", m[1], "ft", { width: [m[2], "ft"] });
  }
  for ( const m of text.matchAll(new RegExp(String.raw`\b(${NUM})-foot-long,? (?:and )?(${NUM})-foot-wide Line\b`, "gi")) ) {
    add(m, "line", m[1], "ft", { width: [m[2], "ft"] });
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

/**
 * Scaling with the spell slot, in its simple form: "The damage increases by 1d6 for each spell slot level above 3" →
 * `{ what: "damage"|"healing", formula, above }`. Anything else under the heading ("You can target one additional creature…")
 * comes back as `{ what: "other" }`, to be shown and left to the GM.
 */
export function readUpcast(text) {
  const heading = /\b(?:Using a High(?:er)?-Level Spell Slot|At Higher Levels|Emplacement de niveau supérieur|Aux niveaux supérieurs)\s*[.:]?\s*/i.exec(text);
  if ( !heading ) return null;
  const rest = text.slice(heading.index + heading[0].length).split("\n")[0];
  const base = heading.index + heading[0].length;
  const m = /\b(?:All )?[Tt]he (?:[A-Za-z]+ )?(damage|healing)(?: \([^)]*\))? increases by (\d+d\d+) for each (?:spell )?slot level above (?:the )?(\d)(?:st|nd|rd|th)?\b/.exec(rest)
    ?? /\b(?:les |ces )?(dégâts|soins)\b[^.]*? augmentent de (\d+d\d+) (?:par|pour chaque) niveau d'emplacement (?:de sort )?(?:au-delà|supérieur au|au-dessus) (?:du |de )?(?:niveau )?(\d)/i.exec(rest);
  if ( !m ) return { what: "other", fragment: rest.trim(), start: base, end: base + rest.length };
  return { what: /damage|dégâts/i.test(m[1]) ? "damage" : "healing", formula: m[2], above: Number(m[3]),
    fragment: m[0], start: base + m.index, end: base + m.index + m[0].length };
}

/** Cantrip scaling: "The damage increases by 1d10 when you reach levels 5 (2d10), 11 (3d10), and 17 (4d10)" → `{ formula }`. */
export function readCantripScaling(text) {
  const m = /\b(?:Cantrip Upgrade\s*[.:]?\s*)?The damage increases by (\d+d\d+) when you reach levels? 5\b[^.]*/i.exec(text)
    // The older form: "This spell's damage increases when you reach certain levels. At 5th level, … an extra 1d8 …".
    ?? /\bThis spell['’]s damage increases (?:by (\d+d\d+) )?when you reach (?:certain|higher|5th) levels?\b[^.]*\.(?:\s*At 5th level\b[^.]*?\b(?:an extra |by |deals? |to )(\d+d\d+))?/i.exec(text)
    ?? /\b(?:Amélioration de sort mineur\s*[.:]?\s*)?(?:Les|Ces) dégâts augmentent de (\d+d\d+) (?:lorsque|quand) vous atteignez (?:le |les )?niveaux? 5\b[^.]*/i.exec(text);
  const formula = m ? (m[1] ?? m[2] ?? null) : null;
  return formula ? { formula, ...at(m) } : null;
}
