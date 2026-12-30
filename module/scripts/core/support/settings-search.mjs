/**
 * #525: the search of the DAS settings window, from everyday words (spec `SETTINGS.md`, SET-43 to SET-46). Pure: the texts come
 * already translated, and so does the list of words to ignore (« turn off », « the »…: lang key `Reglages.RechercheIgnores`).
 */

const fold = text => String(text ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const wordsOf = text => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** A word without its final plural mark (s, French x); a short word or one in « ss » is left alone. */
const singular = word => (word.length > 3) ? word.replace(/(?<!s)s$|x$/, "") : word;

/**
 * What a typed query looks for: its phrase as typed (accents and case aside), and its words without the ignored ones and without
 * plurals. A query made only of ignored words keeps them all.
 * @param {string} query
 * @param {string} [ignored]   Words to ignore, separated by spaces.
 */
export function parseQuery(query, ignored="") {
  const all = wordsOf(query);
  const skip = new Set(wordsOf(ignored));
  const useful = all.filter(word => !skip.has(word));
  return { phrase: fold(query).trim(), words: (useful.length ? useful : all).map(singular) };
}

/** Is every word of the query the start of a word of this text? The exact phrase, anywhere in it, counts too. */
function holds({ phrase, words }, text) {
  if ( fold(text).includes(phrase) ) return true;
  const there = wordsOf(text);
  return !!words.length && words.every(word => there.some(t => t.startsWith(word)));
}

/** Is every word of the query a whole word of this text, plural aside? « stacks »: « Dynamic stack », not « stacked elements ». */
function holdsWhole({ words }, text) {
  const there = new Set(wordsOf(text).map(singular));
  return !!words.length && words.every(word => there.has(word));
}

/**
 * How well a parsed query finds an entry: 3 by whole words of one of its names, 2 by one of its names, 1 by its names and help
 * together, 0 not at all. An empty query finds everything.
 * @param {{phrase: string, words: string[]}} parsed
 * @param {{names: string[], help?: string}} entry
 */
export function searchScore(parsed, { names, help="" }) {
  if ( names.some(name => holdsWhole(parsed, name)) ) return 3;
  if ( names.some(name => holds(parsed, name)) ) return 2;
  return holds(parsed, [...names, help].join(" ")) ? 1 : 0;
}

/**
 * The results' groups, best first: the best scores lead their group, and the group holding the best one leads the others. Ties keep the
 * window's order (stable sort).
 * @param {{found: {score: number}[]}[]} groups
 */
export function rankGroups(groups) {
  const best = group => Math.max(...group.found.map(f => f.score));
  return groups.filter(group => group.found.length)
    .map(group => ({ ...group, found: group.found.toSorted((a, b) => b.score - a.score) }))
    .sort((a, b) => best(b) - best(a));
}
