/**
 * Petits tests partagés par les validateurs du contenu. Fonctions pures, aucune dépendance à Foundry.
 */
export const isObject = v => (typeof v === "object") && (v !== null) && !Array.isArray(v);
/** A 16-character document id, and nothing else: a document, an actor (never a role selector). */
export const isDocId = v => (typeof v === "string") && /^[A-Za-z0-9]{16}$/.test(v);

/** The dnd5e activity types a selector can name (dnd5e 6.0, `CONFIG.DND5E.activityTypes`). */
export const SELECTOR_TYPES = Object.freeze(["attack", "cast", "check", "damage", "enchant", "forward", "heal", "order", "save", "summon",
  "transform", "utility"]);

/** The heads of a selector: an activity type, `any` (an activity of any type), `effect` (an effect of the item). */
export const SELECTOR_HEADS = Object.freeze([...SELECTOR_TYPES, "any", "effect"]);

const WORD = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const RANK = /^[1-9][0-9]*$/;
const HEAD = new RegExp(`^@(${SELECTOR_HEADS.join("|")})((?::[^:/]+)*)(?:/effect((?::[^:/]+)*))?$`);

/** One segment's arguments (`:wis:2`): words (data or a name), then at most one rank, last. Null when malformed. */
function segment(text) {
  const parts = text ? text.slice(1).split(":") : [];
  const words = [];
  let rank = null;
  for ( const [i, part] of parts.entries() ) {
    if ( RANK.test(part) && (i === parts.length - 1) ) rank = Number(part);
    else if ( WORD.test(part) ) words.push(part);
    else return null;
  }
  return { words, rank };
}

/**
 * A role selector, read: see ./selectors.mjs, which resolves it. Here so that this file, which every validator imports, knows the
 * grammar without importing anything.
 *   @save, @save:wis, @damage:fire, @attack:ranged, @save:wis:2, @effect:restrained, @save:wis/effect, @save/effect:prone
 * `head`: an activity type, `any` or `effect`. `words`: what the activity or effect must show (a save ability, a damage type, an
 * attack kind, a status, or its name in kebab-case). `rank`: the n-th of what is left (last resort). `effect`: the `/effect` tail —
 * an effect that the activity applies, with its own words and rank.
 * @returns {{head: string, words: string[], rank: number|null, effect: {words: string[], rank: number|null}|null}|null}
 */
export function readSelector(value) {
  if ( (typeof value !== "string") || (value.charCodeAt(0) !== 64) ) return null;
  const m = value.match(HEAD);
  if ( !m ) return null;
  const own = segment(m[2]);
  if ( !own ) return null;
  const tail = value.includes("/effect") ? segment(m[3] ?? "") : null;
  if ( value.includes("/effect") && (!tail || (m[1] === "effect")) ) return null;
  return { head: m[1], words: own.words, rank: own.rank, effect: tail };
}

/**
 * What an entry accepts wherever it cites an activity or an effect of the item: its 16-character id, or a role selector that is
 * turned into that id when the entry is read for an item (adapter/content/content.mjs).
 */
export const isId = v => (typeof v === "string") && (/^[A-Za-z0-9]{16}$/.test(v) || !!readSelector(v));
