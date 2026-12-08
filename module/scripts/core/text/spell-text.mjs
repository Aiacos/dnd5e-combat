/**
 * The on-demand text reader for spells, features and magic items: what a description asks for, said as mechanics the engine
 * knows — each with the exact fragment it was read from, how sure the reading is, and what the engine has for it (a recipe, a
 * schema key no recipe writes yet, dnd5e's own data, or nothing).
 *
 * It PROPOSES; it never applies. Unlike the NPC text layer (core/monsters/monster-layer.mjs), nothing here is read at use time or merged
 * into an item's content: a caller shows the reading to the GM, who checks and saves. Its readers reuse those of
 * core/monsters/monster-text.mjs where a spell says things the way a stat block does (repeated saves, effects ending on damage, pushes
 * and pulls) and add what spells say their own way (a zone that lasts, damage each turn, scaling, statements with no brick).
 *
 * Rule readers know ENGLISH only; the result says so (`language.rules`). Data statements (save, damage, area, header) are read
 * in English and French through the lexicon. Creature stat blocks are recognized (`nature: "creature"`) and not read.
 *
 * Pure: strings and plain objects.
 */

import { readEndings, monsterPushes } from "../monsters/monster-text.mjs";
import { RECIPES } from "../content/recipes.mjs";
import { normalizeText, detectLanguage, detectDamage, fingerprint, sentencesOf } from "./normalize.mjs";
import { alternation, keyOf, tidyFormula as tidy } from "./lexicon.mjs";
import { readHeader, secondItemAt } from "./header.mjs";
import { readSaves, readAttacks, readDamage, readAreas, readHalf, readHealing, readUpcast, readCantripScaling, readTarget } from "./statements.mjs";
import { brickFor, declaredIn } from "./bricks.mjs";
import { readStatBlock, looksLikeStatBlock } from "./statblock.mjs";

/** Version of the reading's shape: a stored draft carries it. */
export const READING_VERSION = 1;

/** The language the rule readers know. */
export const RULES_LANGUAGE = "en";

const COND = alternation("condition", "en");
const TYPE = alternation("damageType", "en");
const CREATURE = alternation("creatureType", "en");
const DICE = String.raw`\d+d\d+(?:\s*[+-]\s*\d+)?`;
const SUBJECT = String.raw`(?:it|the target|that target|a target|each target|the creature|that creature|a creature|an affected (?:target|creature)|the affected (?:target|creature))`;

/** Words that make a sentence look like a rule: one that carries them and that no reader understood is reported. */
const CUES = /\bsav(?:e|es|ing throw)\b|\bdamage\b|\bcondition\b|\bAdvantage\b|\bDisadvantage\b|\bSpeed\b|\bHit Points?\b|\bcan(?:'t|not)\b|\battack rolls?\b|\bteleports?\b|\bResistance\b|\bImmunity\b|\bVulnerability\b|\bat the (?:start|end) of\b|\bAC\b|\bReactions?\b|\bBonus Action\b|\b(?:Heavily|Lightly) ?Obscured\b|\b(?:Bright|Dim) ?Light\b|\bDarkness\b|\bInvisible\b|\bimmune\b|\b(?:aren't|isn't|not) affected\b|\bno effect on\b|\bDifficult ?Terrain\b|\bcover\b|\bflames?\b|\bignites?\b|\bextinguish/i;

/** The bearer (not an area) hidden from sight. */
const SELF_OBSCURED = /\b(?:you|the target|it) (?:to )?(?:are|is|become|becomes)\s+(?:\w+ ){0,3}?(?:Heavily|Lightly) ?Obscured\b[^.,;]*/i;
/** Light changed in the scene: dimmed, darkened, lit, put out. */
const LIGHT_CHANGE = /\b(?:Bright|Dim) ?Light\b[^.]*?\b(?:becomes?|turns? into|is replaced by) (?:Dim ?Light|Darkness|Bright ?Light)\b|\bturns? (?:Bright|Dim) ?Light\b[^.]*?\binto (?:Dim ?Light|Darkness|Bright ?Light)\b[^.]*|\b(?:sheds?|emits?|gives? off) (?:Bright|Dim) ?Light\b[^.]*|\bmagical Darkness\b[^.]*|\b(?:douses?|snuffs? out|extinguish[a-z]*) [^.]*?\b(?:lights?|light sources|torches|candles)\b/i;
/** The scene itself: flames put out or lit, objects set on fire. */
const SCENE_EFFECT = /\bextinguish[a-z]* [^.]*?\bflames?\b[^.,;]*|\b(?:ignites?|igniting|sets? on fire|catch(?:es)? fire)\b[^.,;]*|\bflammable objects?\b[^.,;]*/i;

/** §620: rule words of a clause left beside what a sentence's readers took (targeting, movement, attacks, criticals, conditions). */
const RESIDUE = /\b(?:push(?:ed|es)?|pull(?:ed|s)?|teleport(?:s|ed)?|leaps?|melee|ranged|critical hit|bonus action|barriers?|ability modifier|knocked|if (?:it|the target|the creature) is (?:within|more than) \d+ feet)\b/i;

/** Sentences that only finish a rule read in the sentence before: never reported as not understood. */
const TAILS = /\bisn't (?:pushed|pulled)\b[^.]*\.?$|^On a successful save, the spell ends(?: on (?:that|the) (?:creature|target))?\.?$|^On a failed save, the spell continues\.?$|\bmakes this save only once per turn\b/i;


/**
 * The rule readers. Each takes a sentence and its context and returns mechanics `{ kind, values, confidence, fragment? }`
 * (`fragment`: the part of the sentence it read, the whole sentence when omitted).
 * @type {Array<(sentence: string, ctx: object) => object[]>}
 */
const RULE_READERS = [
  // A save repeated at the end (start) of each turn; a second save that decides (Sleep); a save repeated on damage.
  function repeatedSave(s, ctx) {
    const out = [];
    const read = readEndings(s);
    const again = new RegExp(String.raw`\bAt the (end|start) of each of its turns(?: and each time it takes damage)?, ${SUBJECT} (?:can )?(?:repeats?|makes?|make) (?:the|another|a new|an?) (?:[A-Z][a-z]+ )?sav`, "i").exec(s)
      ?? new RegExp(String.raw`\b${SUBJECT} (?:can )?(?:repeats?|makes? another) (?:the |this )?(?:[A-Z][a-z]+ )?sav(?:e|ing throw) at the (end|start) of each of its turns`, "i").exec(s);
    // "… makes another Constitution save at the end of each of its turns, ending the effect on itself on a success."
    const loose = /\b(?:repeats?|makes? another|makes? an?) [^.]*?\bat the (end|start) of each of its turns, ending the (?:spell|effect|condition)\b/i.exec(s);
    if ( read.resave?.tally ) out.push({ kind: "repeatSaveOnce", values: { on: read.resave.on }, confidence: "exact" });
    else if ( /\buntil the end of its next turn, at which point it must repeat the save\b/i.test(s) ) out.push({ kind: "repeatSaveOnce", values: { on: "endOfTurn" }, confidence: "exact" });
    else if ( read.resave ) out.push({ kind: "repeatSave", values: { on: read.resave.on }, confidence: "exact" });
    else if ( loose ) out.push({ kind: "repeatSave", values: { on: (loose[1].toLowerCase() === "end") ? "endOfTurn" : "startOfTurn" }, confidence: "exact" });
    else if ( again ) out.push({ kind: "repeatSave", values: { on: (again[1].toLowerCase() === "end") ? "endOfTurn" : "startOfTurn" }, confidence: "exact" });
    else {
      // Any other order of the same words, with a described subject: "A stunned target can make an Intelligence saving throw at the end
      // of each of its turns", "At the start of each of its turns, the Restrained target repeats the save". The bearer's turns ("its",
      // "their"), never the caster's ("your turns": a zone that strikes again). Exact only when the spell calls for a save and this
      // sentence says a success ends it: otherwise the end may come after a count of successes (a tally, said in a later sentence).
      const turns = /\bat the (end|start) of (?:each of|every one of) (?:its|their) turns\b/i.exec(s);
      const saves = /\b(?:can )?(?:repeats?|makes?(?: another)?|make another|attempts?) (?:the |another |a new |an? |this |that )?(?:[A-Z][a-z]+ )?(?:saving throw|save)\b/i.exec(s);
      if ( turns && saves && !/\byou (?:can )?(?:make|repeat|attempt)/i.test(s) ) {
        const ends = /\bending (?:the|this) (?:spell|effect|condition)\b/i.test(s) && !/\b(?:three|successes|failures)\b/i.test(s);
        out.push({ kind: "repeatSave", values: { on: (turns[1].toLowerCase() === "end") ? "endOfTurn" : "startOfTurn" }, confidence: (ctx?.has?.save && ends) ? "exact" : "guess" });
      }
      // "If a frightened creature ends its turn in a place where it can't see you, it can repeat the saving throw": a condition on the turn.
      else if ( /\bends its turn\b[^.]*?,\s*(?:it|the (?:target|creature)) (?:can )?(?:repeat|make another)s? (?:the |its )?(?:saving throw|save)\b/i.test(s) ) {
        out.push({ kind: "repeatSave", values: { on: "endOfTurn" }, confidence: "guess" });
      }
    }
    const second = new RegExp(String.raw`\bfails the second save, (?:it|the target) has the (${COND}) condition\b`, "i").exec(s);
    if ( second ) out.push({ kind: "repeatSaveOnce", values: { on: "endOfTurn", status: second[1].toLowerCase() }, confidence: "exact" });
    if ( read.resaveOnDamage || /\b(?:Whenever|Each time) (?:the target|it) takes damage, (?:it|the target) (?:can )?(?:repeats?|makes another)\b/i.test(s) || /\beach time it takes damage, (?:it|the target) (?:repeats|makes another|makes a new)\b|\band each time it takes damage, (?:it|the target) makes another\b/i.test(s) ) {
      out.push({ kind: "repeatSave", values: { on: "isDamaged" }, confidence: "exact" });
    }
    return out;
  },

  // The effect ends when its bearer takes damage.
  function endsOnDamage(s) {
    if ( readEndings(s).endsOnDamage || new RegExp(String.raw`\b(?:the spell|the effect|this effect|this spell) ends (?:early )?(?:on|for) (?:an?|the|that) (?:affected )?(?:target|creature) if it takes (?:any )?damage\b`, "i").test(s) ) {
      return [{ kind: "endsOnDamage", values: {}, confidence: "exact" }];
    }
    if ( /\bIf (?:it|the target) takes (?:any )?damage(?: or [^,.]*)?, (?:this|the) spell ends\b/i.test(s) ) return [{ kind: "endsOnDamage", values: {}, confidence: "exact" }];
    // "until you or your allies damage it": only damage from one side ends it — the brick ends it on any damage.
    if ( /\buntil (?:the spell ends or until )?you or your (?:allies|companions) (?:damage|deal damage to) (?:it|the target)\b|\bends if you or your (?:allies|companions) (?:damage|deal damage to)\b|\bIf you or one of your (?:allies|companions) deals? damage to (?:the target|it), the spells? ends\b/i.test(s) ) {
      return [{ kind: "endsOnDamage", values: { by: "originSide" }, confidence: "guess" }];
    }
    return [];
  },

  // A condition on a failed save, or on a hit. 2024 wording ("On a failed save, the target has the Blinded condition", "Failure:"),
  // 2014 wording in lowercase ("If it fails the saving throw, it is charmed", "On a failure", "or be frightened"), and a condition
  // said alone in the sentence after the save ("The target also has the Prone condition") — that last one is a guess.
  function outcomeStatus(s, ctx) {
    const out = [];
    const LIST = String.raw`((?:${COND})(?:(?:,| and| or|, and|, or) (?:the )?(?:${COND}))*)`;
    const HAS = String.raw`(?:has|have|gains?|be|becomes?|is|are)(?: the| knocked)?`;
    const forms = [
      [new RegExp(String.raw`\bmust succeed on an? [A-Z][a-z]+ saving throw(?: against your spell save DC)?,? or (?:${SUBJECT} )?(?:(?:drop|take|takes) [^.]*? and )?${HAS} ${LIST}\b`, "i"), "failedSave"],
      [new RegExp(String.raw`\bOn (?:a )?(?:failed save|failure), ${SUBJECT} (?:takes? [^.]*?,? and (?:(?:it|they|the target|the creature) )?)?(?:also )?${HAS} ${LIST}\b`, "i"), "failedSave"],
      // "On a failed save, a creature is also pushed 10 feet … and has the Prone condition": the condition after another consequence.
      [new RegExp(String.raw`\bOn (?:a )?(?:failed save|failure), ${SUBJECT} [^.]*?\b(?:has|have|gains?) the ((?:${COND})(?:(?: and| or) (?:${COND}))*) conditions?\b`, "i"), "failedSave"],
      [new RegExp(String.raw`\bOn a hit, ${SUBJECT} [^.]*?\b(?:has|have|gains?) the ((?:${COND})(?:(?: and| or) (?:${COND}))*) conditions?\b`, "i"), "hit"],
      [new RegExp(String.raw`\b(?:Failure|Failed Save)\s*:\s*[^.]*?\b(?:has|have|is) (?:the )?((?:${COND})(?:(?: and| or) (?:${COND}))*)(?: conditions?)?\b`, "i"), "failedSave"],
      [new RegExp(String.raw`\bOn a hit, ${SUBJECT} (?:takes? [^.]*?,? and )?${HAS} ${LIST}\b`, "i"), "hit"],
      // 2014: "If it fails the saving throw, it is charmed by you", "Unless the save succeeds, the target is charmed". Not "fails its
      // saves three times" (a count of failures: repeatSaveOnce).
      [new RegExp(String.raw`\b(?:If ${SUBJECT} fails (?:the|its|this|that) (?!second|third|next)(?:[A-Z][a-z]+ )?(?:saving throw|save)\b|Unless the (?:saving throw|save) succeeds),\s*${SUBJECT} (?:also )?${HAS} ${LIST}\b`, "i"), "failedSave"]
    ];
    // The condition alone, in the sentence after the one that calls for the save: "The target also has the Prone condition."
    const after = /\bmust succeed on an? [A-Z][a-z]+ saving throw\b|\bOn (?:a )?failed save\b|\bFailure\s*:|\bmakes? an? [A-Z][a-z]+ saving throw\b/i.test(ctx.previous ?? "")
      && !/\bsav(?:e|es|ing throw)\b|\bsucce|\bhit\b|\bwhile\b|\bif\b/i.test(s);
    if ( after ) forms.push([new RegExp(String.raw`^(?:${SUBJECT}) (?:also )?${HAS} ${LIST}\b`, "i"), "failedSave", "guess"]);
    for ( const [re, on, sure] of forms ) {
      const m = re.exec(s);
      if ( !m ) continue;
      const names = [...m[1].matchAll(new RegExp(COND, "gi"))].map(x => x[0].toLowerCase());
      const choice = /\bor\b/i.test(m[1]);
      const size = /\bIf the target is (?:an? )?(Tiny|Small|Medium|Large|Huge) or smaller\b/i.exec(s)?.[1];
      const condition = size ? [{ fact: "target.sizeAtMost", arg: keyOf("size", size, "en") }] : null;
      for ( const status of [...new Set(names)] ) {
        const held = statusCarried(ctx, on, status);
        out.push({ kind: "outcomeStatus", values: { on, status, ...(condition ? { condition } : {}) }, confidence: (choice || sure) ? "guess" : "exact", fragment: m[0],
          ...(held ? { covered: { by: "data", reason: "activityEffect" } } : {}) });
      }
      break;
    }
    return out;
  },

  // Pushed, pulled. The parsing of the move itself is the stat-block reader's (monsterPushes); when it happens is the spell's.
  function forcedMove(s, ctx) {
    // §621: "you can pull it up to 10 feet closer to you", "you can push it up to 10 feet away": the caster moves the target.
    const active = /\byou can (pull|push) (?:it|the target|that creature|the creature) (?:up to )?(\d+) feet (?:closer to you|toward you|away(?: from you)?)\b/i.exec(s);
    if ( active ) {
      const moment = momentOf(s, ctx);
      if ( !moment.on ) return [];
      const size = /\bif (?:it|the target) is (Tiny|Small|Medium|Large|Huge) or smaller\b/i.exec(s)?.[1];
      const sizeAtMost = size ? { tiny: "tiny", small: "sm", medium: "med", large: "lg", huge: "huge" }[size.toLowerCase()] : null;
      return [{ kind: "forcedMove", confidence: "guess", fragment: active[0],
        values: { on: moment.on, mode: active[1].toLowerCase(), distance: Number(active[2]), units: "ft", ...(sizeAtMost ? { condition: [{ fact: "target.sizeAtMost", arg: sizeAtMost }] } : {}) } }];
    }
    if ( !/\b(?:pushed|pulled|pushes|pulls)\b/i.test(s) || /\bobjects?\b[^.]*\b(?:are|is) (?:pushed|pulled)\b/i.test(s) ) return [];
    const [move] = monsterPushes(s, { attack: true });
    if ( !move ) return [];
    const step = move.do[0];
    const moment = momentOf(s, ctx);
    if ( !moment.on ) return [];
    const size = move.if?.["target.sizeAtMost"];
    // §620: the fragment is the move itself, so a clause beside it ("… if it is within 5 feet of you") keeps its own status.
    const said = /\b(?:be )?(?:pushed|pulled|pushes|pulls) (?:the target |it )?(?:up to )?\d+ feet(?: straight| in a straight line)? (?:away from|toward) (?:you|it|itself|the [a-z]+)\b/i.exec(s);
    return [{ kind: "forcedMove", confidence: (moment.sure && !step.upTo && !step.toward) ? "exact" : "guess",
      values: { on: moment.on, mode: step.mode, distance: step.distance, units: step.units, ...(size ? { condition: [{ fact: "target.sizeAtMost", arg: size }] } : {}) },
      ...(said ? { fragment: said[0] } : {}) }];
  },

  // Damage at the start (end) of each of the bearer's turns.
  function turnDamage(s) {
    const m = new RegExp(String.raw`\btak(?:es?|ing) (${DICE}) (${TYPE}) damage at the (start|end) of each of its turns\b`, "i").exec(s);
    const n = new RegExp(String.raw`\bAt the (start|end) of each of its turns(?: until the spell ends)?, ${SUBJECT} takes (${DICE}) (${TYPE}) damage\b`, "i").exec(s);
    if ( m ) return [{ kind: "turnDamage", values: { on: `${m[3].toLowerCase()}OfTurn`, formula: tidy(m[1]).trim(), damageType: m[2].toLowerCase() }, confidence: "exact", fragment: m[0] }];
    if ( n ) return [{ kind: "turnDamage", values: { on: `${n[1].toLowerCase()}OfTurn`, formula: tidy(n[2]).trim(), damageType: n[3].toLowerCase() }, confidence: "exact", fragment: n[0] }];
    return [];
  },

  // An area that lasts: who enters it, or starts or ends a turn in it, undergoes the spell again.
  function lastingZone(s) {
    const first = /\b(?:enters?|moves? into) [^.]*?\bfor the first time on a turn or (starts|ends) its turn (?:there|in (?:it|the area))/i.exec(s)
      ?? /\bThe first time a creature enters [^.]*?\bon a turn or (starts|ends) its turn (?:there|in (?:it|the area))/i.exec(s)
      ?? /\benters? (?:the |its |that )?(?:spell's )?(?:area|[A-Za-z]+)(?: for the first time on a turn)? or (starts|ends) its turn (?:there|in (?:it|the area))/i.exec(s);
    if ( first ) return [{ kind: "lastingZone", values: { moments: ["enter", /^start/i.test(first[1]) ? "turnStart" : "turnEnd"] }, confidence: "exact", fragment: first[0] }];
    const stays = /\b(?:A|Each|Any) creature (?:that |who )?(starts|ends) its turn (?:in|within) (?:the|this|that|its) [A-Za-z' ]+?,? (?:must|takes|makes|is|has)\b/i.exec(s);
    if ( stays ) return [{ kind: "lastingZone", values: { moments: [/^start/i.test(stays[1]) ? "turnStart" : "turnEnd"] }, confidence: "guess", fragment: stays[0] }];
    return [];
  },

  // Teleporting oneself.
  function teleport(s, ctx) {
    const m = /\b(?:you )?teleport(?:s|ing)? up to (\d+) feet to an unoccupied space (?:that )?(?:you|it) can see\b/i.exec(s);
    if ( m ) return [{ kind: "teleport", values: { distance: Number(m[1]), units: "ft" }, confidence: "exact", fragment: m[0] }];
    const loose = /\b(?:you|it) (?:can )?teleports? up to (\d+) feet\b/i.exec(s);
    if ( loose ) return [{ kind: "teleport", values: { distance: Number(loose[1]), units: "ft" }, confidence: "guess", fragment: loose[0] }];
    // §621: the caster teleports anywhere within the spell's range ("You teleport yourself to an unoccupied space you can see within
    // range"): the range is the distance. Word for word only for a space the caster sees.
    const within = /\bYou (?:can )?teleport(?: yourself)? to (an unoccupied space (?:that )?you can see|a location|a spot|an unoccupied space) within range\b/i.exec(s);
    const range = ctx?.range;
    if ( within && (range?.units === "ft") && Number(range.value) ) {
      return [{ kind: "teleport", values: { distance: Number(range.value), units: "ft" }, confidence: /you can see/i.test(within[1]) ? "exact" : "guess", fragment: within[0] }];
    }
    // Teleports the recipe cannot place: another creature, a destination beside a target — by hand.
    const other = /\bteleports? (?:each|one|the|that|a|every) (?:affected |other |willing )*(?:targets?|creatures?|objects?)\b[^.]*|\b(?:it|the creature|the target|that creature) teleports? to\b[^.]*|\bteleport to an unoccupied space (?:that )?you can see within \d+ feet of (?:one of )?the targets?\b[^.]*/i.exec(s);
    if ( other ) return [{ kind: "teleportOther", values: {}, confidence: "exact" }];
    // Teleportation forbidden in or out of an area ("Nothing can teleport into or out of the warded area").
    const blocked = /\b(?:can(?:'|no)t|cannot|no one can|Nothing can|creatures can't) (?:enter or exit the area using )?teleport(?:ation)?\b|\busing teleportation\b/i.exec(s);
    if ( blocked ) return [{ kind: "blocksTeleport", values: {}, confidence: "exact" }];
    // Any other teleport the text describes (a group, a destination prepared beforehand): by hand.
    // Not a teleport on later turns or of the spell's own area or creature (`laterTurnsAction`, `movableZone` read those).
    if ( /\bteleport(?:s|ed|ing)?\b/i.test(s) && !/\bteleportation circle\b|\blater turns\b|\bin this way again\b|\bteleport (?:the|it|this) (?!target\b|creature\b)/i.test(s) ) return [{ kind: "teleportOther", values: {}, confidence: "guess" }];
    return [];
  },

  // §621: forced movement the recipe cannot place — from or toward an area's centre, upward, to one side, a distance by formula, an
  // object moved: understood, played by hand.
  function forcedMoveOther(s) {
    const m = /\b(?:pushed|pulled) (?:up to \d+ feet )?(?:\d+ feet )?(?:away from|toward) the cent(?:er|re)\b[^.,;]*|\bpulled \d+ feet higher\b[^.,;]*|\bpushed to one side\b[^.]*|\bpush(?:es)? the target up to \d+ feet plus\b[^.]*|\b(?:(?:The|An?|Each) )?(?:unsecured )?objects?\b[^.]*?\b(?:is|are) (?:pushed|pulled)\b[^.]*|\battempts to push\b[^.]*|\bpull the object\b[^.]*/i.exec(s);
    return m ? [{ kind: "forcedMoveOther", values: {}, confidence: "exact", fragment: m[0].trim() }] : [];
  },

  // Extra damage on the bearer's hits.
  function bonusDamage(s) {
    const m = new RegExp(String.raw`\b(?:deals?|dealing|takes?) an extra (${DICE}) (${TYPE}) damage\b`, "i").exec(s);
    // §620: extra damage on a critical hit is the attack's critical damage (below), not damage on every hit.
    if ( m && /\bcritical hit\b/i.test(s) ) return [];
    return m ? [{ kind: "bonusDamage", values: { formula: tidy(m[1]).trim(), damageType: m[2].toLowerCase(), scope: "all" }, confidence: "guess" }] : [];
  },

  // §620: the attack's critical hit — its threshold ("scores a critical hit if the number on the d20 is 18 or higher": dnd5e's
  // `attack.critical.threshold`) and its extra damage ("On a critical hit, … an extra 8d12 force damage": `damage.critical.bonus`).
  function critical(s) {
    const out = [];
    const range = /\bscores? a critical hit (?:if|when|on) (?:the (?:number on the )?d20 (?:roll )?is |a roll of )(\d+) or higher\b/i.exec(s)
      ?? /\bcritical hit (?:range|on a roll of) (\d+)[–-]20\b/i.exec(s);
    if ( range ) out.push({ kind: "critThreshold", values: { threshold: Number(range[1]) }, confidence: "exact", fragment: range[0] });
    const extra = new RegExp(String.raw`\bOn a critical hit, [^.]*?\b(?:deals?|takes?|dealing) an extra (${DICE}) (${TYPE}) damage\b`, "i").exec(s);
    if ( extra ) out.push({ kind: "critExtra", values: { formula: tidy(extra[1]).trim(), damageType: extra[2].toLowerCase() }, confidence: "exact", fragment: extra[0] });
    return out;
  },

  // Advantage or Disadvantage on attack rolls against the affected creature.
  // `side`: the attacks against the bearer of the item's effect, or its own. Exact only when the effect has a bearer the item makes
  // (a target of its save or attack, or the caster of a "Self" spell) and nothing narrows the rule: a creature type, an aura, one
  // attack ("the next attack roll"), only some attacks ("Strength-based"), against the caster only ("against you" from the target).
  // Nor under concentration: the caster's concentration effect comes from the same item, and the engine's `target.hasEffect` /
  // `source.hasEffect` count it (adapter/engine/facts.mjs `hasEffectFrom`, seen on the bench 2026-12-03): the caster would bear the rule too.
  function attackModifier(s, ctx) {
    const out = [];
    const held = !ctx?.concentration;
    const narrowed = /\b(?:if|while|when|whenever|unless|until the (?:start|end) of|next attack roll|in the (?:aura|area|cylinder|sphere|emanation)|within the|-based|of those types|of your choice)\b/i;
    const carried = ctx?.has?.save || ctx?.has?.attack;
    const seen = /\bif the attacker can see (?:it|the target|the creature|that creature)\b/i.test(s) ? [{ fact: "source.seesTarget" }] : null;
    const bare = s.replace(/,? if the attacker can see (?:it|the target|the creature|that creature)\b/i, "");
    // "Attack rolls against the target have Advantage", "Any creature has Disadvantage on attack rolls against you".
    const against = new RegExp(String.raw`\bAttack rolls (?:made )?against (the target|it|an affected creature(?: or object)?|that creature|the creature|you|them) (?:have|has|are made with) (Advantage|Disadvantage)\b`, "i").exec(s)
      ?? new RegExp(String.raw`\b(?:any creature|creatures|other creatures|each creature|attackers)( [^,.]*?)? (?:has|have) (Advantage|Disadvantage) on attack rolls (?:made )?against (you|it|the target|them|that creature)\b`, "i").exec(s);
    if ( against ) {
      const mode = (against[2] ?? "").toLowerCase();
      const who = (against[3] ?? against[1] ?? "").toLowerCase();
      const onYou = who === "you";
      const sure = held && !narrowed.test(bare) && (onYou ? ctx?.self : carried) && !(against[1] && against[3] && /\S/.test(against[1]));
      out.push({ kind: "attackModifier", values: { mode, carrier: "effect", side: "againstBearer", ...(seen ? { condition: seen } : {}) }, confidence: sure ? "exact" : "guess", fragment: against[0] });
      return out;
    }
    // "The target has Disadvantage on attack rolls", "You make attack rolls with Advantage": the bearer's own attacks.
    const by = new RegExp(String.raw`\b(?:${SUBJECT}|you) (?:also )?(?:has|have) (Advantage|Disadvantage) on attack rolls\b(?! against)`, "i").exec(s)
      ?? /\b(?:You|It|The target) makes? (?:[A-Z][a-z]+(?:- and [A-Z][a-z]+)?-based )?attack rolls with (advantage|disadvantage)\b/i.exec(s);
    if ( by ) {
      const onYou = /^you\b/i.test(by[0]);
      const sure = held && !narrowed.test(s) && (onYou ? ctx?.self : carried);
      out.push({ kind: "attackModifier", values: { mode: by[1].toLowerCase(), carrier: "effect", side: "byBearer" }, confidence: sure ? "exact" : "guess", fragment: by[0] });
    }
    return out;
  },

  // A feature's or an item's owner has Advantage on saves against conditions or magic ("You have Advantage on saving throws against
  // being Charmed"). A spell gives it through an effect, for a while: there it is only a guess (the recipe is the owner's).
  function saveAdvantage(s, ctx) {
    const m = new RegExp(String.raw`\b(?:you|it|the (?:wearer|bearer|wielder)|${SUBJECT}) (?:also )?(?:has|have|gains?) Advantage on (?:all )?saving throws (?:you make |it makes |made )?(?:to avoid or end |against (?:being )?)((?:(?:the )?(?:${COND})(?:,| or| and|, or|, and)? ?)+)(?:conditions?)?|\b(?:you|it|the (?:wearer|bearer|wielder)) (?:also )?(?:has|have|gains?) Advantage on saving throws against (spells(?: and (?:other )?magical effects)?|magic)\b`, "i").exec(s);
    if ( !m ) return [];
    const statuses = m[1] ? [...m[1].matchAll(new RegExp(COND, "gi"))].map(x => x[0].toLowerCase()) : [];
    const magic = !!m[2];
    const sure = (ctx?.nature !== "spell") && !/\b(?:if|while|when|whenever|unless|in the (?:aura|area))\b/i.test(s);
    return [{ kind: "saveAdvantage", values: { statuses: [...new Set(statuses)], magic }, confidence: sure ? "exact" : "guess", fragment: m[0] }];
  },

  // Whoever hits the bearer takes damage. "A creature that hits you with a melee attack takes 2d8 fire damage", "Whenever a creature
  // within 5 feet of you hits you with an attack, …, dealing it 1d10 cold damage": melee or any attack, a distance or none.
  function retaliation(s, ctx) {
    const m = new RegExp(String.raw`\b(?:a|any|each|the) creature (?:that |who )?(?:is )?(?:within (\d+) (?:feet|foot) of you )?(?:that |who )?(?:hits|strikes) you with (an? (?:melee |ranged )?(?:weapon |spell )?attack)(?: roll)?\b([^.]*?)\b(?:takes|dealing it|deals it|deal it|deals the attacker|dealing the attacker)\s+(?:\d+ \()?(${DICE})\)? (${TYPE}) damage\b`, "i").exec(s);
    if ( m && !/\branged\b/i.test(m[2]) ) {
      const near = m[1] ?? /\bwithin (\d+) (?:feet|foot) of you\b/i.exec(m[3])?.[1];
      const condition = near ? [{ fact: "target.within", arg: { distance: Number(near), units: "ft" } }] : null;
      // A spell with no effect of its own leaves nothing on the caster that could carry the rule: the engine marks the caster.
      const trace = !(ctx.effects ?? []).length;
      return [{ kind: "retaliation", values: { formula: tidy(m[4]).trim(), damageType: m[5].toLowerCase(), carrier: "effect", meleeOnly: /\bmelee\b/i.test(m[2]),
        ...(condition ? { condition } : {}) }, confidence: "exact", fragment: m[0] },
        ...(trace ? [{ kind: "casterMark", values: {}, confidence: "exact", fragment: m[0] }] : [])];
    }
    // A creature's trait, said in the third person: "A creature that touches the hound or hits it with a melee attack while
    // within 5 feet of it takes 3 (1d6) Fire damage." The feature itself carries it (the touch is left to the text).
    const npc = new RegExp(String.raw`\b(?:a|any) creature (?:that |who )?(?:touches (?:it|the [a-z]+(?: [a-z]+)?) or )?(?:hits|strikes) (?:it|the [a-z]+(?: [a-z]+)?) with a melee attack(?: roll)?[^.]*?\btakes (?:\d+ \()?(${DICE})\)? (${TYPE}) damage\b`, "i").exec(s);
    return npc ? [{ kind: "retaliation", values: { formula: tidy(npc[1]).trim(), damageType: npc[2].toLowerCase(), carrier: "item", meleeOnly: true }, confidence: "guess" }] : [];
  },

  // Only some creature types can be targeted.
  function targetTypes(s) {
    const m = new RegExp(String.raw`\b(?:Choose (?:an?|one)|One|An?) ((?:${CREATURE})(?:(?:,| or|, or) (?:an? )?(?:${CREATURE}))*) (?:that |of your choice )?(?:that )?you can see within range\b`, "i").exec(s);
    if ( !m ) return [];
    const types = [...m[1].matchAll(new RegExp(CREATURE, "gi"))].map(x => keyOf("creatureType", x[0], "en")).filter(Boolean);
    return types.length ? [{ kind: "targetTypes", values: { types: [...new Set(types)] }, confidence: "exact", fragment: m[0] }] : [];
  },

  // Some creature types are left out: "Undead and constructs aren't affected by this spell", "The spell has no effect on undead".
  function unaffectedTypes(s) {
    const list = String.raw`((?:${CREATURE})(?:(?:,| and| or|, and|, or) (?:${CREATURE}))*)`;
    const m = new RegExp(String.raw`(?:^|\b(?:but|and|while|However,?) )${list} (?:creatures )?(?:are not|aren't|is not|isn't|can(?:'|no)t be) affected\b`, "i").exec(s)
      ?? new RegExp(String.raw`\b(?:has|have) no effect on ${list}\b`, "i").exec(s);
    if ( !m ) return [];
    const types = [...new Set([...m[1].matchAll(new RegExp(CREATURE, "gi"))].map(x => keyOf("creatureType", x[0], "en")).filter(Boolean))];
    return types.length ? [{ kind: "unaffectedTypes", values: { types }, confidence: "exact", fragment: m[0].trim() }] : [];
  },

  // Some creature types save with Disadvantage (or fail, or succeed, outright): "Plants make this saving throw with Disadvantage".
  function saveByCreatureType(s, ctx) {
    const list = String.raw`((?:${CREATURE})(?:(?:,| and| or|, and|, or) (?:${CREATURE}))*)`;
    const m = new RegExp(String.raw`(?:^|\b(?:but|and|while) )(?:an? )?${list} (?:creatures? )?(?:makes?|rolls?) (?:this|the|that|its|their) (?:saving throw|save) with (Disadvantage)\b`, "i").exec(s)
      ?? new RegExp(String.raw`(?:^|\b(?:but|and|while) )(?:an? )?${list} (?:creatures? )?(?:has|have) (Disadvantage) on (?:this|the|that|its|their) (?:saving throw|save)\b`, "i").exec(s)
      ?? new RegExp(String.raw`(?:^|\b(?:but|and|while) )(?:an? )?${list} (?:creatures? )?(automatically (?:fails?|succeeds?)) (?:on )?(?:this|the|that|its|their) (?:saving throw|save)\b`, "i").exec(s);
    if ( !m ) return [];
    const types = [...new Set([...m[1].matchAll(new RegExp(CREATURE, "gi"))].map(x => keyOf("creatureType", x[0], "en")).filter(Boolean))];
    const saveMode = /^dis/i.test(m[2]) ? "disadvantage" : (/fail/i.test(m[2]) ? "autoFail" : "autoSuccess");
    return types.length ? [{ kind: "saveByCreatureType", values: { types, saveMode }, confidence: ctx.has.save ? "exact" : "guess", fragment: m[0].trim() }] : [];
  },

  // What the bearer of the effect cannot do.
  function restrictions(s) {
    const list = [];
    if ( /\bcan(?:'|no)t take (?:any )?(?:Bonus Actions or )?Reactions\b/i.test(s) ) list.push("noReactions");
    if ( /\b(?:either )?an action or a Bonus Action,? (?:but )?not both\b/i.test(s) ) list.push("actionOrBonus");
    if ( /\bcan(?:'|no)t regain Hit Points\b/i.test(s) ) list.push("blocksHealing");
    if ( /\bcan(?:'|no)t (?:make|take) Opportunity Attacks\b/i.test(s) ) list.push("noOpportunityAttacks");
    return list.length ? [{ kind: "restrictions", values: { restrictions: list }, confidence: "exact" }] : [];
  },

  // The effect ends when its bearer attacks, deals damage or casts a spell.
  function breaksOn(s) {
    const m = /\b(?:the spell|the effect|this effect|this spell|the invisibility|it) ends (?:early )?(?:for (?:a|the|that) (?:target|creature) )?(?:immediately )?(?:if|after|when) (?:the target|it|you|that (?:target|creature)|the (?:warded|protected|affected|chosen) (?:creature|target)) ([^.]*)/i.exec(s);
    if ( !m ) return [];
    const breaks = [];
    if ( /\b(?:makes? an attack|attacks?)\b/i.test(m[1]) ) breaks.push("breakAttack");
    if ( /\bdeals? damage\b/i.test(m[1]) ) breaks.push("breakDamage");
    if ( /\bcasts? a spell\b/i.test(m[1]) ) breaks.push("breakSpell");
    return breaks.length ? [{ kind: "breaksOn", values: { breaks }, confidence: "exact" }] : [];
  },

  function halfOnMiss(s) {
    return /\bOn a miss,[^.]*\bhalf as much\b/i.test(s) ? [{ kind: "halfOnMiss", values: {}, confidence: "exact" }] : [];
  },

  function effectsExpire(s) {
    const m = /\buntil (?:you|the target|it) finish(?:es)? a (Long|Short) Rest\b/i.exec(s);
    return (m && !/\bcan(?:'|no)t\b|\bagain\b/i.test(s)) ? [{ kind: "effectsExpire", values: { rest: `${m[1].toLowerCase()}Rest` }, confidence: "guess", fragment: m[0] }] : [];
  },

  // Ends conditions on the target: "end one condition on it: Blinded, Deafened, Paralyzed, or Poisoned" (one, the user picks),
  // "ends the Blinded and Poisoned conditions" (all).
  function cures(s) {
    const m = new RegExp(String.raw`\bend(?:s|ing)? (one|all|every|the) (?:condition|conditions)?(?: on (?:it|the target|the creature))?\s*:?\s*((?:(?:the |, |,? (?:and|or) )*(?:${COND}))+)`, "i").exec(s)
      ?? new RegExp(String.raw`\bend(?:s|ing)? the ((?:(?:, |,? (?:and|or) )*(?:${COND}))+) conditions? on (?:it|the target|the creature)\b`, "i").exec(s);
    // Not "it can't end the Prone condition on itself", "doesn't end the Poisoned condition".
    if ( !m || /\b(?:can(?:'|no)t|doesn't|does not|don't|won't|never)\b[^.]*$/i.test(s.slice(0, m.index)) ) return [];
    const list = m[2] ?? m[1];
    const statuses = [...new Set([...list.matchAll(new RegExp(COND, "gi"))].map(x => x[0].toLowerCase()))];
    if ( !statuses.length ) return [];
    const one = /^one$/i.test(m[1] ?? "") || /\bor\b/i.test(list);
    return [{ kind: "cures", values: { statuses, cureMode: one ? "oneOf" : "allOf" }, confidence: (statuses.length > 1) || one ? "exact" : "guess", fragment: m[0] }];
  },

  // "… ignores Resistance to Fire damage".
  function ignoresResistance(s) {
    const m = new RegExp(String.raw`\bignores? Resistance to ((?:(?:, |,? (?:and|or) )*(?:${TYPE}))+) damage\b`, "i").exec(s);
    if ( !m ) return [];
    const types = [...new Set([...m[1].matchAll(new RegExp(TYPE, "gi"))].map(x => x[0].toLowerCase()))];
    return [{ kind: "ignoresResistance", values: { types }, confidence: "exact", fragment: m[0] }];
  },

  // "… ignores Half Cover and Three-Quarters Cover" (attack rolls); a save that ignores cover is guessed.
  function ignoreCover(s) {
    const m = /\bignores? (Half Cover(?: and Three-Quarters Cover)?|Three-Quarters Cover|cover)\b/i.exec(s);
    if ( !m ) return [];
    const save = /\bsav(?:e|ing throw)/i.test(s) && !/\battack roll/i.test(s);
    return [{ kind: "ignoreCover", values: { roll: save ? "savingThrow" : "attackRoll", cover: /^Half Cover$/i.test(m[1]) ? "halfOnly" : "anyPartial" },
      confidence: (/\battack rolls?\b/i.test(s) && /Half Cover/i.test(m[1])) ? "exact" : "guess", fragment: m[0] }];
  },

  // "You regain Hit Points equal to half the amount of Necrotic damage dealt".
  function lifesteal(s) {
    const m = new RegExp(String.raw`\b(?:you|the caster|it) regains? (?:a number of )?Hit Points equal to (half|the amount of|all) (?:of )?(?:the amount of )?(?:(${TYPE}) )?damage (?:dealt|it deals|you deal)\b`, "i").exec(s);
    if ( !m ) return [];
    return [{ kind: "lifesteal", values: { percent: /^half$/i.test(m[1]) ? 50 : 100, ...(m[2] ? { damageType: m[2].toLowerCase() } : {}) }, confidence: "exact", fragment: m[0] }];
  },

  // "… doesn't provoke Opportunity Attacks" — when it holds is guessed: after the use, unless the sentence ties it to the effect.
  function noOpportunity(s) {
    const m = /\b(?:your|its|the target's) movement doesn['’]t provoke Opportunity Attacks\b|\bdoesn['’]t provoke Opportunity Attacks\b|\bwithout provoking Opportunity Attacks\b/i.exec(s);
    if ( !m ) return [];
    const situation = /\b(?:for the duration|until the spell ends|while)\b/i.test(s) ? "whileEffect" : "afterUse";
    return [{ kind: "noOpportunity", values: { situation }, confidence: "guess", fragment: m[0] }];
  },

  // --- what the engine plays and no recipe writes ---
  // §611: the condition it ends is named in the sentence ("A Restrained creature can take an action…") or is the only one read
  // before; the check is the one the text writes, against the spell save DC (the engine reads it from the item's text, §16.54).
  function actionEnds(s, ctx) {
    const own = /\bcan (?:take|use) (?:an|its) action to (?:make|attempt) an? ([A-Z][a-z]+)(?: (?:or [A-Z][a-z]+ )?\([A-Za-z ]+\))?(?: or [A-Z][a-z]+(?: \([A-Za-z ]+\))?)? (check|saving throw)\b/i.exec(s);
    if ( own ) {
      const named = new RegExp(String.raw`\b(?:an?|the|each|any) (${COND}) (?:creature|target)\b|\b(?:creature|target) (?:that is )?(${COND}) by\b`, "i").exec(s.slice(0, own.index + 1));
      const status = (named?.[1] ?? named?.[2] ?? "").toLowerCase() || ((ctx?.statuses?.length === 1) ? ctx.statuses[0] : null);
      const roll = /saving throw/i.test(own[2]) ? "save" : "check";
      const shared = /\bor (?:someone|another creature|a creature)\b/i.test(s);
      const dc = /\bagainst (?:your|the) spell(?:'s)? save DC\b/i.test(s);
      const sure = !!status && (roll === "check") && dc && !shared && (ctx?.nature === "spell");
      // Restrained with a written check: the engine already offers that escape from the item's text (§16.54, adapter/effects/escape.mjs).
      const escape = (status === "restrained") && (roll === "check") ? { covered: { by: "rules", reason: "escapeWritten" } } : {};
      return [{ kind: "actionEnds", values: { by: "bearer", roll, ...(status ? { status } : {}) }, confidence: sure ? "exact" : "guess", fragment: own[0], ...escape }];
    }
    const other = /\b(?:someone|another creature|a creature)(?: else)?(?: within \d+ feet of it)? (?:takes|uses) an action to (?:shake|wake|rouse|free)\b/i.exec(s);
    return other ? [{ kind: "actionEnds", values: { by: "other" }, confidence: "guess", fragment: other[0] }] : [];
  },
  function difficultTerrain(s, ctx) {
    // §613: the item's area made difficult terrain. Not a creature crossing it ("can move across", "as if they were", "unaffected by",
    // "without it counting as"), nor terrain made ordinary again. Exact with an area read; said of "the area" or "the ground" without
    // one, a guess. "for your enemies" / "for creatures other than you": the caster's side passes freely (`enemiesOnly`).
    const m = /\b(?:is|are|becomes?|into|counts? as) Difficult ?Terrain\b(?: (?:for (?:your enemies|creatures (?:other than you|hostile to you))))?/i.exec(s);
    if ( !m ) return [];
    if ( /\b(?:move across|moving across|as if (?:they|it) were|unaffected by|without it counting|into (?:ordinary|normal) terrain|already Difficult ?Terrain)\b/i.test(s) ) return [];
    // §622: also a wall's space ("The wall's space is Difficult Terrain").
    const zone = /\b(?:the|that|its|this) (?:area|ground|Sphere|Cube|Cylinder|Emanation|square|circle)\b|\bthe ground\b|\b(?:the wall's|its) space\b/i.test(s.slice(0, m.index + m[0].length));
    if ( !ctx.has.area && !zone ) return [];
    const values = /\bfor (?:your enemies|creatures (?:other than you|hostile to you))/i.test(m[0]) ? { enemiesOnly: true } : {};
    // Something the caster may do ("you can turn…", "or vice versa"), not what the area is: a guess.
    const option = /\b(?:you can|can also|you may|or vice versa|as you choose)\b/i.test(s);
    return [{ kind: "difficultTerrain", values, confidence: (ctx.has.area && !option) ? "exact" : "guess", fragment: m[0] }];
  },
  function movableZone(s) {
    // §621: also "teleport the Cube up to 30 feet".
    const m = /\b(?:move|teleport) (?:the|it|this) (?:Cylinder|Cube|Sphere|Emanation|Cone|Line|area|cloud|fog|beam|wall) up to (\d+) feet\b/.exec(s);
    return m ? [{ kind: "movableZone", values: { distance: Number(m[1]), units: "ft" }, confidence: "guess", fragment: m[0] }] : [];
  },
  function obscures(s, ctx) {
    // The caster (or the target) hidden, not an area: nothing in the engine plays it (see `noBrick`).
    if ( SELF_OBSCURED.test(s) ) return [];
    const m = /\bHeavily ?Obscured\b/i.exec(s);
    if ( !m ) return [];
    // §613: said of "the area" without an area read: a guess.
    const zone = /\b(?:the|that|its|this) (?:area|Sphere|Cube|Cylinder|Emanation)\b/i.test(s.slice(0, m.index));
    if ( !ctx.has.area && !zone ) return [];
    return [{ kind: "obscures", values: {}, confidence: ctx.has.area ? "exact" : "guess", fragment: m[0] }];
  },

  // §613: the item's light, or magical darkness filling its area (content `light`). "sheds Bright Light in a 20-foot radius and Dim
  // Light for an additional 20 feet" gives bright 20, dim 40 (dim is the whole radius). Shed by the target of the spell: the bearer
  // of its effect, exact. Shed by the caster, by a thing ("the object", "the sphere", "it"), or light filling the area: a guess —
  // where the engine puts the source is the GM's choice. Magical darkness filling the area: exact.
  function light(s, ctx) {
    const reading = readLight(s, ctx);
    return reading ? [reading] : [];
  },

  // --- what dnd5e holds in an effect's changes ---
  // Said with what a caller needs to build the effect (the paste path of a no-code tool builds it as dnd5e data): Resistance /
  // Immunity / Vulnerability to damage types, a bonus to AC or a minimum AC, a Speed changed or a Fly Speed granted, Temporary Hit
  // Points, Advantage or Disadvantage on listed saving throws. A plain statement is `exact`; one the sentence makes conditional
  // ("while…", "if…", "when…") or a choice ("as you choose", "or") is a `guess`: a caller proposes it unticked.
  function activeEffect(s, ctx) {
    const out = [];
    // A choice said in the sentence before ("a warm shield or a chill shield, as you choose. The warm shield grants…") makes each
    // option a guess too.
    // "A creature of your choice" picks a target, not an option: not a choice.
    const conditional = /\b(?:if|while|when|whenever|as you choose|choose (?:one|which|between|either)|instead|against)\b/i.test(s)
      || /\b(?:as you choose|choose (?:one|which|between|either)|either)\b/i.test(ctx?.previous ?? "");
    const push = (what, m, detail={}, sure=true) => out.push({ kind: "activeEffect", values: { what, ...detail },
      confidence: (sure && !conditional) ? "exact" : "guess", fragment: m[0].trim() });
    const TYPES = String.raw`((?:${TYPE})(?:(?:,| and| or|, and|, or) (?:${TYPE}))*)`;
    const typesOf = list => [...new Set([...list.matchAll(new RegExp(TYPE, "gi"))].map(x => x[0].toLowerCase()))];
    const trait = new RegExp(String.raw`\b(?:has|have|gains?|grants? (?:you|it|the target|that creature|the creature)|gives? (?:you|it|the target)) (Resistance|Immunity|Vulnerability) to ${TYPES} damage\b`, "gi");
    // Two statements of one trait in one sentence ("the warm shield grants Resistance to Cold, the chill shield to Fire") are options.
    const traits = [...s.matchAll(trait)];
    for ( const m of traits ) push(m[1].toLowerCase(), m, { types: typesOf(m[2]) }, (traits.length < 2) && !/\bor\b/i.test(m[2]));
    const ac = /(?:^|\s)([+-]\d+) (?:bonus|penalty) to (?:AC|Armor Class)\b/i.exec(s) ?? /\bgains? a ([+-]\d+) bonus to (?:its |your )?(?:AC|Armor Class)\b/i.exec(s);
    if ( ac ) push("ac", ac, { bonus: Number(ac[1]) * (/penalty/i.test(ac[0]) && (Number(ac[1]) > 0) ? -1 : 1) });
    const acMin = /\b(?:AC|Armor Class) can(?:'|’|no)t be less than (\d+)\b/i.exec(s);
    if ( acMin ) push("acMin", acMin, { value: Number(acMin[1]) });
    const speed = /\bSpeed (?:(is halved)|(is doubled)|increases by (\d+) feet|(?:is reduced|decreases) by (\d+) feet|(?:becomes|is) 0|of 0)\b/i.exec(s);
    if ( speed ) {
      const detail = speed[1] ? { op: "multiply", value: 0.5 } : speed[2] ? { op: "multiply", value: 2 } : speed[3] ? { op: "add", value: Number(speed[3]) }
        : speed[4] ? { op: "add", value: -Number(speed[4]) } : { op: "override", value: 0 };
      push("speed", speed, { movement: "walk", ...detail }, !/\b(?:becomes|is) 0|of 0\b/i.test(speed[0]));
    }
    const fly = /\b(?:gains?|has|have|grants? (?:you|it|the target)) a (?:Fly(?:ing)? Speed|flying speed) of (\d+) feet\b/i.exec(s);
    if ( fly ) push("speed", fly, { movement: "fly", op: "upgrade", value: Number(fly[1]) });
    // §620: also a second trait of the same bearer ("has Resistance to Psychic damage, as well as Advantage on … saving throws").
    const roll = /\b(?:has|have|as well as|and) (Advantage|Disadvantage) on ((?:(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)(?:,| and| or|, and|, or)? ?)*)saving throws\b(?! (?:to|against|made|that|you make))/i.exec(s);
    if ( roll ) {
      const abilities = [...roll[2].matchAll(/Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma/gi)].map(x => keyOf("ability", x[0], "en")).filter(Boolean);
      push("saveMode", roll, { abilities: abilities.length ? abilities : ["str", "dex", "con", "int", "wis", "cha"], mode: /^adv/i.test(roll[1]) ? 1 : -1 }, !/\bor\b/i.test(roll[2]));
    }
    const other = /\b(?:has|have) (?:Advantage|Disadvantage) on (?:[A-Z][a-z]+ )?(?:attack rolls(?=,| and| or)|ability checks|[A-Z][a-z]+ checks)\b/i.exec(s);
    if ( other ) out.push({ kind: "activeEffect", values: { what: "roll" }, confidence: "guess", fragment: other[0] });
    const bonus = /\badds? (\d*d\d+) to (?:the|its|that) (?:attack roll|saving throw|ability check|save)\b/i.exec(s);
    if ( bonus ) out.push({ kind: "activeEffect", values: { what: "rollBonus" }, confidence: "guess", fragment: bonus[0] });
    const temp = /\bgains? (\d+|\d+d\d+(?:\s*\+\s*\d+)?) Temporary Hit Points\b/i.exec(s);
    if ( temp ) push("tempHp", temp, { formula: tidy(temp[1]).trim() });
    return out;
  },

  // --- nothing in the engine: reported, never invented ---
  function noBrick(s, ctx) {
    const out = [];
    const willing = /\bwillingly moves?\b/i.exec(s);
    if ( willing ) {
      // What a brick for it will need: how far, what damage, whether the effect then ends. "If the target willingly moves 5 feet or
      // more before then, the target takes 1d8 thunder damage, and the spell ends."
      const far = /\bwillingly moves? (\d+) (?:feet|foot)\b/i.exec(s);
      const hurt = new RegExp(String.raw`\btakes? (${DICE}) (${TYPE}) damage\b`, "i").exec(s.slice(willing.index));
      const values = { ...(far ? { distance: Number(far[1]), units: "ft" } : {}), ...(hurt ? { formula: tidy(hurt[1]).trim(), damageType: hurt[2].toLowerCase() } : {}),
        ...(/\b(?:the spell|the effect|it) ends\b/i.test(s.slice(willing.index)) ? { ends: true } : {}) };
      out.push({ kind: "willinglyMoves", values, confidence: (far && hurt) ? "exact" : "guess" });
    }
    // §621: also "On each of your turns before the spell ends, you can use a bonus action to teleport in this way again".
    const later = /\b(?:take|use) an? (?:Bonus Action|Magic action|action) on (?:each of )?(?:your |a )?(?:later|subsequent) turns?\b|\bAs an? (?:Bonus Action|Magic action|action) on (?:each of )?your later turns\b|\bOn each of your turns\b[^.]*?\b(?:use|take) an? (?:Bonus Action|Magic action|action)\b[^.]*\bagain\b/i.exec(s);
    if ( later && !/\bmove the [A-Za-z]+ up to \d+ feet\b/i.test(s) ) out.push({ kind: "laterTurnsAction", values: {}, confidence: "exact" });
    // The bearer hidden from sight: "you are heavily obscured to creatures more than 10 feet away".
    const hidden = SELF_OBSCURED.exec(s);
    if ( hidden ) out.push({ kind: "obscuredSelf", values: {}, confidence: "exact", fragment: hidden[0].trim() });
    // Light changed around: "Dim Light within 30 feet of you becomes Darkness", "sheds Bright Light in a 20-foot radius".
    const light = readLight(s, ctx) ? null : LIGHT_CHANGE.exec(s);
    if ( light ) out.push({ kind: "lightChange", values: {}, confidence: "exact", fragment: light[0].trim() });
    // The scene itself: flames put out or lit, objects set on fire.
    const scene = SCENE_EFFECT.exec(s);
    if ( scene && !(light && (scene.index >= light.index) && (scene.index < light.index + light[0].length)) ) {
      out.push({ kind: "sceneEffect", values: {}, confidence: "exact", fragment: scene[0].trim() });
    }
    const commanded =/\bfollow the command\b|\bmust use its (?:action|movement|turn)\b|\btakes the Dash action and moves away\b|\bspends its turn moving away\b/i.exec(s);
    if ( commanded ) out.push({ kind: "commandedTurn", values: {}, confidence: "exact" });
    // §622: a wall the spell raises (the engine plays walls — `thinWall`, `cellWall`, `walls` — and no recipe writes them yet), and
    // what the text says of it afterwards ("The wall provides Three-Quarters Cover", "The wall can have any shape").
    const raised = /\b(?:An?|One) (?:[A-Za-z-]+ ){0,4}wall\b[^.]*?\b(?:appears|springs into existence|rises|forms)\b|\bYou (?:create|conjure|raise|make) (?:an?|one) (?:[A-Za-z-]+ ){0,4}wall\b|\bwall of [a-z]+ (?:appears|springs into existence)\b/i.exec(s);
    if ( raised ) ctx.wall = true;
    const said = !raised && (ctx.wall || /\bwall\b/i.test(ctx.name ?? "")) && /^(?:[^.]*?\b)?(?:The|the|this) wall\b(?:'s)?/.test(s)
      && !/\b(?:walls or trees|sections? of wall|floor, wall, or ceiling)\b/i.test(s);
    if ( raised || said ) out.push({ kind: "wall", values: {}, confidence: "exact" });
    // §622: the caster commands creatures it made or controls ("you can take a Bonus Action to mentally command any creature you
    // made", "the demon continues to obey you", "command the target to take a Reaction"): by hand.
    const command = /\b(?:mentally )?command (?:the|any|a|each|that) (?:creatures?|target|servant|undead|devil|demon|spirit)\b|\b(?:continues to |must )?obeys? (?:you|any command|your commands?)\b|\bimmune to your (?:verbal )?commands\b|\bcarry out your commands?\b/i.exec(s);
    if ( command && !commanded ) out.push({ kind: "commandCreature", values: {}, confidence: "exact" });
    // §622: what a Charmed or Frightened creature does, or what ends it, beyond the condition itself ("If the target damages the
    // Charmed creature, …", "While Charmed in this way, …", "regards you as a friendly acquaintance").
    const behaves = /\b(?:the|that|a|an?|each) (?:Frightened or Charmed|Charmed or Frightened|Charmed|Frightened) (?:creature|target)\b|\bWhile (?:Charmed|Frightened)\b|\bregards? you as (?:a |its )?friendly\b|\bcan(?:'|no)t willingly move (?:closer to|toward)\b/i.exec(s);
    if ( behaves ) out.push({ kind: "conditionBehaviour", values: {}, confidence: "exact" });
    // §620: clauses understood and played by hand (nothing in the engine or dnd5e's data holds them).
    // An object the spell creates and the caster then uses (a blade, a hand, a rift): placed by the GM.
    const made = /\bYou (?:create|conjure) an? (?:[a-z-]+ ){0,4}?(?:blade|weapon|sword|hand|orb|rift|construct|object)\b[^.]*/i.exec(s);
    if ( made ) out.push({ kind: "conjured", values: {}, confidence: "exact", fragment: made[0].trim() });
    // Moving what the spell created ("you can move the blade up to 30 feet"), not an area (`movableZone`).
    const moved = /\b(?:you can )?move (?:the|it|this) (?!Cylinder|Cube|Sphere|Emanation|Cone|Line|area|cloud|fog|beam|wall\b)([a-z]+) up to (\d+) feet\b/i.exec(s);
    // The whole sentence: what the caster does with it again ("… and then make up to two melee spell attacks with it again").
    if ( moved && !/^(?:target|creature)$/i.test(moved[1]) ) out.push({ kind: "movesConjured", values: { distance: Number(moved[2]), units: "ft" }, confidence: "exact" });
    const through = /\b(?:can )?(?:harmlessly )?pass(?:es)? through (?:any )?(?:barriers?|walls?|objects?)\b[^.]*/i.exec(s);
    if ( through ) out.push({ kind: "passesBarriers", values: {}, confidence: "exact", fragment: through[0].trim() });
    // A second creature hit by what leaps from the first ("leap from the target to a different creature … within 5 feet of it"),
    // and the damage it takes ("The second creature takes fire damage equal to your spellcasting ability modifier": `@mod`).
    const leap = /\b(?:leap|jump|arc|spread)s? from (?:the|that|its) (?:first )?(?:target|creature) to (?:a|one|another|a different) (?:different )?(?:creature|target)\b[^.]*/i.exec(s);
    const second = new RegExp(String.raw`\b(?:The|That|This) (?:second|other) (?:creature|target) takes (?:(${DICE}) )?(${TYPE}) damage(?: equal to (?:your )?(?:spellcasting ability modifier|the [a-z]+ modifier))?`, "i").exec(s);
    if ( leap ) out.push({ kind: "secondaryTarget", values: {}, confidence: "exact", fragment: leap[0].trim() });
    else if ( second ) out.push({ kind: "secondaryTarget", values: { formula: second[1] ? tidy(second[1]).trim() : (/modifier/i.test(second[0]) ? "@mod" : null), damageType: second[2].toLowerCase() },
      confidence: "exact", fragment: second[0] });
    // Damage dealt only when a further condition holds ("… and then take 1d8 lightning damage if it is within 5 feet of you").
    const only = /\b(?:damage|it takes the damage)\b[^.]*?\b(if (?:it|the target|the creature) is (?:within|more than) \d+ feet of (?:you|it)|only if [^.,]+)/i.exec(s);
    if ( only ) out.push({ kind: "conditionalDamage", values: {}, confidence: "exact", fragment: only[1] });
    return out;
  }
];

/**
 * §613: light shed or magical darkness, as content `light` holds it: `{ on, bright?, dim?, units?, darkness? }`, or null.
 * @param {string} s     a sentence
 * @param {object} ctx   the reading context (`has.area`, `area`, `self`)
 */
function readLight(s, ctx) {
  const mechanic = (values, sure, fragment) => ({ kind: "light", values, confidence: sure ? "exact" : "guess", fragment });
  const dark = /\bmagical Darkness (?:spreads|fills)\b[^.]*|\b(?:fills?|filled with|fill) [^.]*?\bmagical Darkness\b|\b(?:Sphere|Cube|Cylinder|Emanation) of (?:magical )?Darkness\b/i.exec(s);
  if ( dark && ctx?.has?.area && !/\b(?:doesn't|does not|can't|cannot) (?:impede|extinguish)\b|\bcreated by\b/i.test(s) ) {
    return mechanic({ on: "area", darkness: true }, true, dark[0].trim());
  }
  const shed = /\b(?:sheds?|shedding|emits?|emitting|gives? off) (Bright|Dim) ?Light (?:in an? (\d+)-foot radius|out to (\d+) feet)(?: and Dim ?Light (?:for|out to) an additional (\d+) feet)?/i.exec(s);
  if ( shed ) {
    const radius = Number(shed[2] ?? shed[3]);
    const values = /^bright/i.test(shed[1]) ? { bright: radius, dim: radius + Number(shed[4] ?? 0) } : { dim: radius };
    const subject = s.slice(0, shed.index);
    // A creature the spell targets ("the target", "the burning target"): exact. The caster's own body on a Self spell is read too, but
    // as a guess: whether the caster shines through the item's effect (Fire Shield) is the table's choice.
    const target = /\b(?:the (?:[a-z]+ )?(?:target|creature)|each (?:affected )?(?:creature|target))\b/i.test(subject) && !/\b(?:object|weapon|blade|sphere|beam|light|wall|motes?)\b/i.test(subject);
    return mechanic({ on: "effect", ...values, units: "ft" }, target, shed[0]);
  }
  // "The sunlight's area is Bright Light and sheds Dim Light for an additional 60 feet": the area's own radius, then the rest.
  const area = ctx?.area?.size;
  const fills = /\b(?:area is|fills (?:the|that|this) (?:Cylinder|Sphere|Cube|area|Emanation)|(?:Cylinder|Sphere|Cube) (?:is filled with|of)) ?(Bright|Dim) ?Light\b(?:[^.]*?\bDim ?Light for an additional (\d+) feet)?|\b(Bright|Dim) ?Light fills (?:the|that|this) (?:Cylinder|Sphere|Cube|area|Emanation)\b/i.exec(s);
  if ( fills && area ) {
    const kind = fills[1] ?? fills[3];
    const values = /^bright/i.test(kind) ? { bright: area, dim: area + Number(fills[2] ?? 0) } : { dim: area };
    return mechanic({ on: "area", ...values, units: "ft" }, !!fills[2], fills[0]);
  }
  return null;
}

/**
 * §619: a text that offers options ("one of the following effects", "choose one of the following forms"). Only one option applies
 * when the item is used: what is read inside an option is that option's, never the item's whole effect.
 */
const CHOICE_INTRO = /\bone of the following\b|\bchoose (?:one|which|an?) (?:of the following|effect|option|form|mode|benefit)s?\b|\bthe following (?:options|effects|forms|modes|benefits) of your choice\b/i;
// An option's heading on its own: "Primal Beast." — one to five words, capitalized (small words allowed inside), nothing else.
const OPTION_LABEL = /^([A-Z][\w'’-]*(?: (?:of|the|and|or|to|a|an|in|on|[A-Z][\w'’-]*)){0,4})\.$/;

/**
 * The options of a text, or null: `{ intro: sentence, groups: [{ index, label, start, end }] }` (positions in `body`). Options come
 * after the sentence that announces them, up to `cut` (the scaling part). Labelled options ("Primal Beast. …") are one group each;
 * without labels the options cannot be told apart and form one group, `label: null`.
 */
function choiceOptionsOf(body, sentences, cut) {
  const i = sentences.findIndex(x => (x.start < cut) && CHOICE_INTRO.test(x.text));
  if ( i < 0 ) return null;
  const region = sentences.slice(i + 1).filter(x => x.start < cut);
  if ( !region.length ) return null;
  const end = Math.min(cut, body.length, region.at(-1).end);
  const labels = region.filter(x => OPTION_LABEL.test(x.text) && (x.text.length <= 40) && /[A-Z][\w'’-]*\.$/.test(x.text));
  const groups = (labels.length >= 2)
    ? labels.map((x, k) => ({ index: k, label: x.text.slice(0, -1), start: x.start, end: labels[k + 1]?.start ?? end }))
    : [{ index: 0, label: null, start: region[0].start, end }];
  return { intro: sentences[i], groups };
}

/** Does an activity of the kind that resolves at this moment already carry an effect with this condition? */
function statusCarried(ctx, on, status) {
  const type = (on === "hit") ? "attack" : "save";
  const ids = new Set(ctx.activities.filter(a => a.type === type).flatMap(a => a.effects ?? []));
  return ctx.effects.some(e => ids.has(e.id) && (e.statuses ?? []).includes(status));
}

/** When a sentence's consequence happens: on a failed save or on a hit. `sure`: the sentence itself (or the one before) says it. */
function momentOf(sentence, ctx) {
  if ( /\bOn a hit\b|\bHit\s*:/i.test(sentence) ) return { on: "hit", sure: true };
  if ( /\bOn a failed save\b|\bFailure\s*:|\bmust succeed on an? [A-Z][a-z]+ saving throw,? or\b|\bfails? (?:the|its|this|an?) [A-Za-z ]*sav/i.test(sentence) ) return { on: "failedSave", sure: true };
  if ( /\bOn a failed save\b|\bmust succeed on\b|\bmakes? an? [A-Z][a-z]+ saving throw\b/i.test(ctx.previous ?? "") ) return { on: "failedSave", sure: false };
  if ( ctx.has.save && !ctx.has.attack ) return { on: "failedSave", sure: false };
  if ( ctx.has.attack && !ctx.has.save ) return { on: "hit", sure: false };
  return { on: null, sure: false };
}

/**
 * Where a mechanic read in a text stands, in one word a caller can show:
 *  - `recipe`: a recipe of the catalogue writes it — a no-code tool can propose it, ready to tick;
 *  - `native`: dnd5e's own data holds it (the item sheet: save, damage, area, duration, concentration…);
 *  - `manual`: understood, and not automatable here — `reason` `noRecipe` (the engine plays it, no recipe writes it yet) or
 *    `engineCannot` (nothing in the engine does it): the GM handles it at the table.
 * A sentence that carries rule words and that no reader understood is `unread` (see `readText`, `sentences`).
 */
export const MECHANIC_STATUSES = Object.freeze(["recipe", "native", "manual", "unread"]);

/** Why a mechanic is `manual`. */
export const MANUAL_REASONS = Object.freeze(["noRecipe", "engineCannot"]);

function statusOf(m) {
  if ( m.support === "recipe" ) return { status: "recipe", reason: null };
  if ( m.support === "native" ) return { status: "native", reason: null };
  return { status: "manual", reason: (m.support === "engine") ? "noRecipe" : "engineCannot" };
}

/**
 * §612: the stat block a summoning spell prints after its text — its name line, then "Small Beast" (size and type), then the
 * Armor Class line. `start` is where the name line starts in `body`; null when there is none (or the rest does not look like a block).
 */
function embeddedStatBlock(body) {
  // The text is normalized (single line breaks joined): the block is found by its words, "Bestial Spirit Small Beast Armor Class 11",
  // after the end of a sentence or a line.
  const re = /(?:^|(?<=[.!?:)\n]\s*))((?:[A-Z][A-Za-z'’-]+ ){1,4})((?:Tiny|Small|Medium|Large|Huge|Gargantuan)(?: or (?:Tiny|Small|Medium|Large|Huge|Gargantuan))? [A-Za-z ,()-]{3,40}?)\s+(?:Armor Class|AC) \d/g;
  for ( const m of body.matchAll(re) ) {
    const text = body.slice(m.index);
    if ( !looksLikeStatBlock(text) ) continue;
    return { start: m.index, text, name: m[1].trim() };
  }
  return null;
}

/**
 * §612: what of a summoned creature's block grows with the spell's level, in the words of dnd5e's summon activity (summon-data.mjs:
 * `bonuses.ac|hp|attackDamage|saveDamage` formulas, `match.attacks|saves` for the caster's own bonus and DC). `values` holds what
 * it can write; `manual` names what it cannot ("attacks": a number of attacks by level; "hpProfiles": hit points per variant).
 * Null when nothing in the block depends on the spell.
 */
function summonScalingOf(text) {
  const values = {};
  const manual = [];
  const LEVEL = String.raw`(?:the (?:spell's|spell) level|the level of the spell|this spell's level|the spell slot's level)`;
  // The block's text is normalized (its lines joined): fields are found by their words, a field running to the next one.
  const ac = new RegExp(String.raw`\b(?:Armor Class|AC)\s+\d+\s*\+\s*${LEVEL}`, "i").exec(text);
  if ( ac ) values.ac = "@item.level";
  const hpLine = /\b(?:Hit Points|HP)\s+\d[^\n]*?(?=\bSpeed\b|\n|$)/i.exec(text)?.[0] ?? "";
  const hp = /\+\s*(\d+)\s+for each (?:spell )?(?:slot )?level above (\d+)/i.exec(hpLine)
    ?? /\+\s*(\d+)\s+(?:per|for each) spell level above (\d+)/i.exec(hpLine);
  if ( /\bor\b[^\n]*\(/i.test(hpLine) && /Only/i.test(hpLine) ) manual.push("hpProfiles");
  else if ( hp ) values.hp = `${hp[1]} * (@item.level - ${hp[2]})`;
  else if ( new RegExp(String.raw`\+\s*(?:\d+\s*(?:times|×)\s*)?${LEVEL}`, "i").test(hpLine) ) manual.push("hp");
  if ( new RegExp(String.raw`(?:damage|Hit:)[^.\n]*?\+\s*${LEVEL}`, "i").test(text) ) values.attackDamage = "@item.level";
  if ( /\byour spell attack modifier\b|\bBonus equals your spell attack modifier\b/i.test(text) ) values.matchAttacks = true;
  if ( /\byour spell save DC\b|\bequals your spell save DC\b/i.test(text) ) values.matchSaves = true;
  if ( new RegExp(String.raw`\bnumber of [A-Za-z ]*attacks equal to (?:half )?${LEVEL}`, "i").test(text) ) manual.push("attacks");
  return (Object.keys(values).length || manual.length) ? { values, manual } : null;
}

/** A reaction's window, from the sentence that says when it is taken. */
function readReaction(condition, body) {
  const c = String(condition ?? "");
  if ( !c ) return null;
  const outward = /\bThe creature that (?:damaged|hit|attacked) you\b/i.test(body);
  if ( /\b(?:you are|you're|being) hit by an attack(?: roll)?\b|\ban attack(?: roll)? hits you\b|\bhits you with an attack\b/i.test(c) ) return { on: "isHit", target: outward ? "source" : "self", sure: true };
  if ( /\byou (?:take|are dealt) [A-Za-z, ]*damage\b|\bbeing damaged\b|\bdamages? you\b|\bdamaged by\b/i.test(c) ) return { on: "isDamaged", target: outward ? "source" : "self", sure: true };
  if ( /\bmiss(?:es|ed)? you\b/i.test(c) ) return { on: "isMissed", target: outward ? "source" : "self", sure: true };
  return null;
}

/**
 * Read a text.
 * @param {object} input
 * @param {string} [input.html]       an item's description (HTML, enrichers and all) — or
 * @param {string} [input.text]       a pasted text, with or without its header.
 * @param {string} [input.language]   a hint ("en", "fr"), used only when the text itself does not decide.
 * @param {boolean} [input.header]    read a header (name, level, school, casting time…) first. Default: true for `text`, false for `html`.
 * @param {Array<{id: string, type?: string, name?: string, effects?: string[], onSave?: string|null,
 *   activation?: {type?: string, condition?: string}}>} [input.activities]   the item's activities, as plain data.
 * @param {Array<{id: string, statuses?: string[]}>} [input.effects]          the item's effects, as plain data.
 * @param {{value: number|string, units: string}|null} [input.range]   the item's range, as plain data: what a rule "within range"
 *   reads when the text has no header (an item's description). A header's range wins.
 * @param {object|null} [input.entry]     the content the engine already reads for the item (merged layers), to tell what a rule covers.
 * @param {object} [input.recipes]        the recipe catalogue (default: the engine's, as it is now).
 * @returns {{
 *   version: number, text: string, fingerprint: string, markup: string[], repairs: object,
 *   language: {language: string, detected: string, hinted: string|null, sure: boolean, rules: string, rulesRead: boolean},
 *   warnings: Array<{code: string, count?: number, fragment?: string}>,
 *   nature: string, natureSure: boolean, name: object|null, header: Record<string, object>, body: {start: number, end: number},
 *   trailer: Array<{label: string, value: string, fragment: string, start: number, end: number}>,
 *   statements: object, mechanics: object[], unread: Array<{fragment: string, start: number, end: number}>,
 *   sentences: Array<{fragment: string, start: number, end: number, status: string, mechanics: number[]}>
 * }}
 *   `mechanics`: `{ kind, values, confidence: "exact"|"guess", fragment, start, end, support, key, recipe, recipeValues, missing,
 *   covered }` — `support`: see core/text/bricks.mjs; `covered`: null, or `{ by: "data"|"rules", reason }` when the item's own
 *   data or a rule the engine already reads gives the same result.
 *   Each mechanic also has `status` ("recipe" | "native" | "manual") and `reason` (for "manual": "noRecipe" | "engineCannot"),
 *   see `MECHANIC_STATUSES`.
 *   `unread`: sentences that carry rule words and that no reader understood.
 *   `sentences`: every sentence of the body that carries a rule, with ONE status — "unread" when rule words are left that no reader
 *   understood, else "manual" when one of its mechanics is, else "recipe" when one is, else "native" — and the indexes of its mechanics.
 *   `body`: where the description starts and ends in `text`; `trailer`: the metadata a page prints after it ("Classes: …"), not
 *   read as rules.
 */
export function readText({ html=null, text=null, language=null, header=null, activities=[], effects=[], range=null, entry=null, recipes=RECIPES }={}) {
  const raw = html ?? text ?? "";
  const cleaned = normalizeText(raw);
  const lang = detectLanguage(cleaned.text, language);
  const withHeader = header ?? (html === null);
  const head = withHeader ? readHeader(cleaned.text) : { nature: null, sure: false, name: null, fields: {}, body: { text: cleaned.text, start: 0 } };
  const offset = head.body.start;
  // §614: several items pasted at once: only the first is read, the GM is told.
  const second = (head.nature === "spell") ? secondItemAt(head.body.text) : -1;
  if ( second > 0 ) {
    head.body = { ...head.body, text: head.body.text.slice(0, second).trimEnd() };
    head.body.end = head.body.start + head.body.text.length;
  }
  // §612: a summoning spell prints its creature's stat block after its text. The block is read as a creature, and cut from what
  // is read as the spell's rules (its attacks, damage and traits are the creature's, not the spell's).
  const block = (head.nature === "spell") ? embeddedStatBlock(head.body.text) : null;
  const body = block ? head.body.text.slice(0, block.start) : head.body.text;
  // §614: a text that stops on its trailing metadata or a lone heading is not unfinished.
  const warnings = detectDamage(cleaned.text).filter(w => !((w.code === "unfinished") && head.trailer?.length && /[.!?)]\s*$/.test(head.body.text)))
    // The second item's labels are the reason of "duplicateLabels": the warning says it better.
    .filter(w => !((second > 0) && (w.code === "duplicateLabels")));
  if ( second > 0 ) warnings.push({ code: "severalItems", fragment: cleaned.text.slice(offset + second, offset + second + 40) });
  const shift = x => ({ ...x, start: x.start + offset, end: x.end + offset });

  // Data statements, in both languages.
  const statements = {
    saves: readSaves(body).map(shift), attacks: readAttacks(body).map(shift), damage: readDamage(body).map(shift),
    areas: readAreas(body).map(shift), half: readHalf(body), healing: readHealing(body), upcast: readUpcast(body),
    cantripScaling: readCantripScaling(body)
  };
  for ( const key of ["half", "healing", "upcast", "cantripScaling"] ) if ( statements[key] ) statements[key] = shift(statements[key]);
  // The scaling part is data, and it comes last: from the sentence that starts it (its heading, or the scaling sentence itself)
  // to the end, nothing is a rule, and its damage ("At 5th level, … an extra 1d8") is not the spell's damage.
  const sentences = sentencesOf(body);
  const heading = /\b(?:Using a High(?:er)?-Level Spell Slot|At Higher Levels|Cantrip Upgrade)\b/i.exec(body);
  const scalingAt = Math.min(statements.upcast?.start ?? Infinity, statements.cantripScaling?.start ?? Infinity,
    heading ? heading.index + offset : Infinity);
  const cut = sentences.find(x => (x.start + offset <= scalingAt) && (x.end + offset > scalingAt))?.start ?? Infinity;
  const beforeCut = x => (x.start - offset) < cut;
  for ( const key of ["saves", "attacks", "damage", "areas"] ) statements[key] = statements[key].filter(beforeCut);
  // §620: the extra damage of a critical hit is the attack's critical damage (`critExtra`), not the spell's damage.
  statements.damage = statements.damage.filter(d => !/\bOn a critical hit\b[^.]*$/i.test(body.slice(0, d.start - offset)));
  for ( const key of ["half", "healing"] ) if ( statements[key] && !beforeCut(statements[key]) ) statements[key] = null;
  const target = readTarget(body);
  statements.target = (target && beforeCut(shift(target))) ? shift(target) : null;
  if ( head.fields.range?.area ) {
    // §614: "Self (15-foot radius)" (2014): an area centred on the caster, dnd5e's `radius` (an Emanation); "(15-foot cone)" reads
    // as any area.
    const ring = /^(\d+)-foot(?:-| )radius$/i.exec(head.fields.range.area.trim());
    const [area] = ring ? [{ shape: "radius", size: Number(ring[1]), units: "ft", converted: false }] : readAreas(head.fields.range.area);
    // §620: "Self (15-foot radius)" with "one creature of your choice … within 15 feet of you": the radius is how far the spell
    // reaches a creature it picks (a range), not an area — unless the text affects each creature in it.
    const picks = ring && statements.target && (statements.target.range <= Number(ring[1]))
      && !/\b(?:each|every|all|any) (?:other )?creatures?\b[^.]*\bwithin\b/i.test(body.slice(0, Math.max(0, cut)));
    if ( picks ) statements.target.fromRange = true;
    if ( area && !picks && !statements.areas.length ) statements.areas.push({ ...area, start: head.fields.range.start, end: head.fields.range.end, fragment: head.fields.range.fragment });
  }

  const mechanics = [];
  const add = (m, start, end, fragment) => {
    const brick = brickFor(m.kind, m.values, recipes);
    const covered = m.covered ?? (declaredIn(m.kind, m.values, entry) ? { by: "rules", reason: "declared" } : null);
    // A recipe that lacks a required value is a guess, whatever the pattern: the GM has something to fill in.
    const confidence = brick.missing.length ? "guess" : m.confidence;
    mechanics.push({ kind: m.kind, values: m.values, confidence, fragment, start, end, support: brick.support, key: brick.key,
      recipe: brick.recipe, recipeValues: brick.values, missing: brick.missing, covered });
  };

  // Native statements, as mechanics too: one list tells the GM everything that was read.
  const native = (kind, s, values, confidence="exact", covered=null) => add({ kind, values, confidence, covered }, s.start, s.end, s.fragment);
  const saveActivities = activities.filter(a => a.type === "save");
  for ( const s of statements.saves.slice(0, 1) ) native("save", s, { ability: s.ability, ...(s.dc ? { dc: s.dc } : {}) }, "exact", saveActivities.length ? { by: "data", reason: "activity" } : null);
  for ( const s of statements.attacks.slice(0, 1) ) native("attack", s, { range: s.range, spell: s.spell, ...(s.weapon ? { weapon: true } : {}) }, "exact", activities.some(a => a.type === "attack") ? { by: "data", reason: "activity" } : null);
  for ( const s of statements.damage ) native("damage", s, { formula: s.formula, type: s.type }, "exact", activities.length ? { by: "data", reason: "activity" } : null);
  for ( const s of statements.areas.slice(0, 1) ) native("area", s, { shape: s.shape, size: s.size, units: s.units, ...(s.width ? { width: s.width } : {}), ...(s.height ? { height: s.height } : {}), ...(s.fit ? { fit: s.fit } : {}) }, s.fit ? "guess" : "exact", activities.length ? { by: "data", reason: "activity" } : null);
  if ( statements.target ) native("target", statements.target, { count: statements.target.count, type: statements.target.type, range: statements.target.range,
    units: statements.target.units, ...(statements.target.upTo ? { upTo: true } : {}) }, "exact", activities.length ? { by: "data", reason: "activity" } : null);
  if ( statements.healing ) native("healing", statements.healing, { formula: statements.healing.formula, modifier: statements.healing.modifier }, "exact", activities.some(a => a.type === "heal") ? { by: "data", reason: "activity" } : null);
  if ( statements.half ) {
    // The text gives half damage on a save and the data gives none: a rule of the engine (`saveDamage`), not a data statement.
    const none = saveActivities.filter(a => a.onSave === "none");
    if ( saveActivities.length && (none.length === saveActivities.length) && statements.damage.length ) add({ kind: "saveDamage", values: { onSave: "half" }, confidence: "exact" }, statements.half.start, statements.half.end, statements.half.fragment);
    else native("saveHalf", statements.half, {}, "exact", saveActivities.some(a => a.onSave === "half") ? { by: "data", reason: "activity" } : null);
  }
  // A cantrip's "At Higher Levels" paragraph is its upgrade by character level, read below: not a slot scaling left unread.
  if ( statements.upcast && !((statements.upcast.what === "other") && statements.cantripScaling) ) {
    if ( statements.upcast.what === "other" ) native("upcastOther", statements.upcast, {}, "guess");
    else {
      // Every value the reader gave (damage or healing dice, projectiles or targets, area, duration; `also`, `partial`).
      const { fragment: _f, start: _s, end: _e, ...values } = statements.upcast;
      native("upcast", statements.upcast, values, values.partial ? "guess" : "exact", activities.length ? { by: "data", reason: "activity" } : null);
    }
  }
  if ( statements.cantripScaling ) native("cantripScaling", statements.cantripScaling, { formula: statements.cantripScaling.formula,
    ...Object.fromEntries(["dice", "formulas", "all"].filter(k => k in statements.cantripScaling).map(k => [k, statements.cantripScaling[k]])) }, "exact", activities.length ? { by: "data", reason: "activity" } : null);
  if ( head.fields.concentration ) native("concentration", head.fields.concentration, {}, "exact");
  if ( head.fields.duration && (head.fields.duration.confidence === "exact") ) native("duration", head.fields.duration, { units: head.fields.duration.units, value: head.fields.duration.value }, "exact");

  // Rules: English only.
  const rulesRead = (lang.language === RULES_LANGUAGE) || ((lang.language === "unknown") && (lang.hinted !== "fr"));
  const unread = [];
  if ( rulesRead && (head.nature !== "creature") ) {
    // `nature`: a spell, a feat, an item… (who carries a rule); `self`: a "Self" range (the caster bears the effect); `statuses`: the
    // conditions read so far (a later "A Restrained creature can…" or "The target … can make a check" speaks of them).
    const ctx = { activities, effects, previous: "", nature: head.nature, self: head.fields.range?.units === "self", concentration: !!head.fields.concentration, range: head.fields.range ?? range ?? null, name: head.name?.value ?? "",
      get statuses() { return [...new Set(mechanics.filter(m => m.kind === "outcomeStatus").map(m => m.values.status))]; },
      has: { save: !!statements.saves.length || saveActivities.length > 0, attack: !!statements.attacks.length || activities.some(a => a.type === "attack"),
        area: !!statements.areas.length || activities.some(a => a.template) }, area: statements.areas[0] ?? null };
    // The scaling part is data, and it comes last: from the sentence that starts it (its heading, or the scaling sentence itself)
    // to the end, nothing is a rule. "At 5th level, the attack deals an extra 1d8" is scaling, not extra damage on every hit.
    for ( const sentence of sentences ) {
      const start = sentence.start + offset;
      if ( sentence.start >= cut ) { ctx.previous = sentence.text; continue; }
      let found = 0;
      for ( const reader of RULE_READERS ) {
        for ( const m of reader(sentence.text, ctx) ) {
          const at = m.fragment ? Math.max(0, sentence.text.indexOf(m.fragment)) : 0;
          const fragment = m.fragment ?? sentence.text;
          add(m, start + at, start + at + fragment.length, fragment);
          found++;
        }
      }
      // What the data statements read is taken out of the sentence: a rule word left beside them ("… with an attack, dealing it
      // 2d8 piercing damage") is a rule no reader understood — a damage statement never hides it.
      const end = start + sentence.text.length;
      const residue = mechanics.filter(x => (x.support === "native") && (x.start < end) && (x.end > start))
        .reduce((t, x) => t.slice(0, Math.max(0, x.start - start)) + " ".repeat(Math.max(0, Math.min(end, x.end) - Math.max(start, x.start))) + t.slice(Math.min(t.length, x.end - start)), sentence.text);
      if ( !found && (CUES.test(residue) || RESIDUE.test(residue)) && !TAILS.test(sentence.text) ) unread.push({ fragment: sentence.text, start, end });
      ctx.previous = sentence.text;
    }
    // §619: options. The announcing sentence is the choice itself (the engine's `choice` key, no recipe: by hand); every rule read
    // inside an option is that option's — `option: { index, label }`; the GM ticks the option this item keeps.
    const options = choiceOptionsOf(body, sentences, cut);
    if ( options ) {
      const intro = options.intro;
      const u = unread.findIndex(x => x.start === intro.start + offset);
      if ( u >= 0 ) unread.splice(u, 1);
      add({ kind: "choice", values: { options: options.groups.length, labels: options.groups.map(g => g.label).filter(Boolean) }, confidence: "exact" },
        intro.start + offset, intro.end + offset, intro.text);
      for ( const m of mechanics ) {
        if ( (m.support === "native") && (m.kind !== "activeEffect") ) continue;
        const g = options.groups.find(x => (m.start >= x.start + offset) && (m.start < x.end + offset));
        if ( !g ) continue;
        // Tagged only: what was read keeps its confidence (a workshop shows the options apart, the GM unticks the ones the item
        // does not keep). Options that cannot be told apart (no labels) are one group.
        m.option = { index: g.index, label: g.label };
      }
    }
    // §620: every rule clause has a status. A sentence partly read (a save and its damage, a status) can keep a clause no reader
    // took ("… or be pulled up to 10 feet toward you", "if it is within 5 feet of you"): it is reported as not understood, the
    // clause alone (`residue: true`), instead of staying silent beside what was read.
    for ( const sentence of sentences ) {
      if ( sentence.start >= cut ) continue;
      const start = sentence.start + offset;
      const end = start + sentence.text.length;
      if ( unread.some(u => (u.start >= start) && (u.start < end)) || TAILS.test(sentence.text) ) continue;
      const inside = mechanics.filter(x => (x.start < end) && (x.end > start));
      if ( !inside.length ) continue;
      const covered = new Uint8Array(sentence.text.length);
      for ( const x of inside ) covered.fill(1, Math.max(0, x.start - start), Math.min(sentence.text.length, x.end - start));
      const pieces = [];
      for ( let i = 0; i < covered.length; ) {
        if ( covered[i] ) { i++; continue; }
        let j = i;
        while ( (j < covered.length) && !covered[j] ) j++;
        const piece = sentence.text.slice(i, j);
        if ( RESIDUE.test(piece) ) pieces.push({ from: i, to: j, text: piece.trim() });
        i = j;
      }
      if ( !pieces.length ) continue;
      const from = pieces[0].from + sentence.text.slice(pieces[0].from).search(/\S/);
      const to = pieces.at(-1).to;
      unread.push({ fragment: pieces.map(p => p.text).filter(Boolean).join(" … "), start: start + from, end: start + to, residue: true });
    }
    unread.sort((a, b) => a.start - b.start);
    // A reaction's window: the header's casting time, or the condition of a reaction activity.
    const conditions = [head.fields.activation?.type === "reaction" ? head.fields.activation : null,
      ...activities.filter(a => a.activation?.type === "reaction").map(a => ({ condition: a.activation.condition ?? "" }))].filter(Boolean);
    for ( const c of conditions ) {
      const r = readReaction(c.condition, body);
      if ( !r ) continue;
      add({ kind: "reaction", values: { on: r.on, target: r.target }, confidence: "guess" }, c.start ?? 0, c.end ?? 0, c.fragment ?? c.condition);
      break;
    }
  }
  if ( !rulesRead ) warnings.push({ code: "rulesEnglishOnly" });
  if ( head.nature === "creature" ) warnings.push({ code: "creatureNotRead" });
  if ( cleaned.repairs.hyphenations || cleaned.repairs.ligatures ) warnings.push({ code: "repaired", count: cleaned.repairs.hyphenations + cleaned.repairs.ligatures });
  if ( statements.areas.some(a => a.converted) || head.fields.range?.converted ) warnings.push({ code: "metresConverted" });

  // §612: the summoned creature. Its stat block was cut from the rules; it is read as a creature (core/text/statblock.mjs), and
  // what of it grows with the spell's level is said here: `summonScaling` (what dnd5e's summon activity holds: AC, HP, damage
  // bonuses of `@item.level`, the caster's attack and save), and what it cannot hold goes by hand — variants of one creature
  // ("(Air Only)" traits, `summonVariants`), a number of attacks by the spell's level, several profiles of hit points.
  const statBlock = block ? readStatBlock(block.text, { language: "en" }) : null;
  if ( block && rulesRead ) {
    const at = offset + block.start;
    const name = block.name;
    const shares = /\bshares? your initiative\b|\bimmediately after yours\b/i.test(body);
    add({ kind: "summon", values: { name, initiative: shares ? "after" : "own" }, confidence: shares ? "exact" : "guess" }, at, at + name.length, name);
    const scaling = summonScalingOf(block.text);
    if ( scaling ) {
      add({ kind: "summonScaling", values: scaling.values, confidence: "exact" }, at, at + name.length, name);
      if ( scaling.manual.length ) add({ kind: "summonByLevel", values: { what: scaling.manual }, confidence: "exact" }, at, at + name.length, name);
    }
    const variants = [...new Set((statBlock?.entries ?? []).map(e => e.note ?? "").filter(n => /\bOnly$/i.test(n)))];
    if ( variants.length ) add({ kind: "summonVariants", values: { variants }, confidence: "exact" }, at, at + name.length, name);
  }
  // One second-save rule, whatever the number of sentences that tell it (Sleep).
  const once = mechanics.filter(m => m.kind === "repeatSaveOnce");
  if ( once.length > 1 ) {
    Object.assign(once[0].values, ...once.slice(1).map(m => m.values));
    for ( const extra of once.slice(1) ) mechanics.splice(mechanics.indexOf(extra), 1);
  }
  // A cantrip whose damage grows with the caster's level ("…increases by 1d8 when you reach level 5"): a rule's damage of the same die
  // grows with it, said in dnd5e's own words — "(@scaling)d8", the number of dice by the caster's level (dnd5e's cantrip scaling).
  const growth = /^1d(\d+)$/.exec(statements.cantripScaling?.formula ?? "");
  if ( growth ) {
    for ( const m of mechanics.filter(m => m.support !== "native") ) {
      if ( m.values?.formula !== `1d${growth[1]}` ) continue;
      m.values = { ...m.values, formula: `(@scaling)d${growth[1]}` };
      m.recipeValues = brickFor(m.kind, m.values, recipes).values;
    }
  }
  // A rule's own damage ("…dealing it 2d8 piercing damage" of a retaliation) is that rule's value, not damage of the item's activity.
  for ( const d of mechanics.filter(m => m.kind === "damage") ) {
    const owner = mechanics.find(m => (m.support !== "native") && (m.values?.formula === d.values.formula) && (m.start <= d.start) && (m.end >= d.end));
    if ( owner ) mechanics.splice(mechanics.indexOf(d), 1);
  }
  mechanics.sort((a, b) => (a.start - b.start) || a.kind.localeCompare(b.kind));
  // Where each mechanic stands, and each sentence that carries a rule: one status a caller can show without knowing the bricks.
  for ( const m of mechanics ) Object.assign(m, statusOf(m));
  const ruled = [];
  for ( const sentence of sentences ) {
    const start = sentence.start + offset;
    const end = start + sentence.text.length;
    const inside = mechanics.map((m, i) => [m, i]).filter(([m]) => (m.start < end) && (m.end > start) && (m.start >= start - 1));
    const lost = unread.some(u => (u.start >= start) && (u.start < end));
    if ( !inside.length && !lost ) continue;
    const statuses = inside.map(([m]) => m.status);
    const status = lost ? "unread" : (statuses.includes("manual") ? "manual" : (statuses.includes("recipe") ? "recipe" : "native"));
    ruled.push({ fragment: sentence.text, start, end, status, mechanics: inside.map(([, i]) => i) });
  }
  return {
    version: READING_VERSION, text: cleaned.text, fingerprint: fingerprint(head.body.text), markup: cleaned.markup, repairs: cleaned.repairs,
    language: { ...lang, rules: RULES_LANGUAGE, rulesRead },
    warnings, nature: head.nature, natureSure: head.sure, name: head.name, header: head.fields, body: { start: offset, end: offset + head.body.text.length },
    trailer: head.trailer ?? [], statements, mechanics, unread, sentences: ruled,
    // §620: the scaling part (from the sentence that starts it to the end of the rules): data, never a rule.
    scaling: Number.isFinite(cut) ? { start: offset + cut, end: offset + body.length } : null,
    statBlock: block ? { start: offset + block.start, end: offset + head.body.text.length, name: block.name, text: block.text, reading: statBlock } : null
  };
}
