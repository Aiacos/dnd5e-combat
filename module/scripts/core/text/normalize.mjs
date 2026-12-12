/**
 * Text cleaning for the on-demand text reader (core/text/spell-text.mjs): whatever the GM's text went through — an item description
 * (HTML with dnd5e enrichers), an importer's markup, Markdown, a copy from a PDF — comes out as plain sentences the readers
 * can match, with a record of what was repaired. Also: the language of the text, the markup it carried, the signs of a damaged
 * copy (two page columns mixed) and a fingerprint of the cleaned text.
 *
 * Pure: strings in, plain objects out. Nothing here knows Foundry.
 */

const ENTITIES = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", rsquo: "'", lsquo: "'", rdquo: "\"", ldquo: "\"",
  mdash: " - ", ndash: "-", minus: "-", hellip: "...", times: "x", eacute: "é", egrave: "è", agrave: "à", ecirc: "ê", ccedil: "ç",
  ocirc: "ô", ucirc: "û", icirc: "î", acirc: "â", ugrave: "ù", iuml: "ï", euml: "ë", oelig: "œ", laquo: "\"", raquo: "\"" };

/** Rule references whose id is several words run together. */
const REFERENCES = { difficultterrain: "Difficult Terrain", lightlyobscured: "Lightly Obscured", heavilyobscured: "Heavily Obscured",
  dimlight: "Dim Light", brightlight: "Bright Light", halfcover: "Half Cover", threequarterscover: "Three-Quarters Cover",
  totalcover: "Total Cover", temporaryhitpoints: "Temporary Hit Points", temphp: "Temporary Hit Points",
  opportunityattack: "Opportunity Attack", opportunityattacks: "Opportunity Attacks" };

const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const ABILITY_NAMES = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

/** The markups found in a raw text, in a fixed order. `plain` alone when there is none. */
export function detectMarkup(raw) {
  const s = String(raw ?? "");
  const found = [];
  if ( /<\/?(?:p|div|span|strong|em|b|i|ul|ol|li|br|h[1-6]|table|tr|td|th|section|a)\b[^>]*>/i.test(s) ) found.push("html");
  if ( /&(?:amp;)?Reference\[|\[\[\/?[a-z]+[^\]]*\]\]|@UUID\[|@Compendium\[|@Embed\[/i.test(s) ) found.push("enrichers");
  if ( /\{@[a-zA-Z]+ [^}]*\}/.test(s) ) found.push("curlyTags");
  if ( /(^|\n)\s{0,3}#{1,6} \S|\*\*[^*\n]+\*\*|(^|\n)\s*[-*] \S|(^|\s)_[^_\n]+_(?=\s|[.,;:]|$)/.test(s) && !found.includes("html") ) found.push("markdown");
  return found.length ? found : ["plain"];
}

/** dnd5e enrichers and document links, said as the words a reader would see on the rendered sheet. */
function resolveEnrichers(s) {
  return s
    .replace(/&(?:amp;)?Reference\[([A-Za-z-]+)[^\]]*\](?:\{([^}]*)\})?/g, (_, id, label) => label || REFERENCES[id.toLowerCase()] || cap(id))
    .replace(/@(?:UUID|Compendium|Embed)\[[^\]]*\]\{([^}]*)\}/g, "$1")
    .replace(/@(?:UUID|Compendium|Embed)\[[^\]]*\]/g, "")
    .replace(/\[\[\/damage ([^\]]*)\]\](?:\{([^}]*)\})?/g, (_, body, label) => {
      if ( label ) return label;
      // Several parts: "2d6 type=fire & 1d4 type=cold".
      return body.split(/\s*&\s*/).map(part => {
        const type = part.match(/\btype=([a-z|/]+)/i)?.[1]?.split(/[|/]/)[0];
        const formula = part.replace(/\b[a-z]+=\S+/gi, "").replace(/\baverage\b/gi, "").trim().split(/\s+(?=[a-z]+$)/i);
        const bare = formula[0].trim();
        const named = type ?? ((formula[1] && /^[a-z]+$/i.test(formula[1])) ? formula[1] : null);
        return `${bare || "..."}${named ? ` ${cap(named)}` : ""}`;
      }).join(" plus ");
    })
    .replace(/\[\[\/(?:save|check|skill|tool)\b([^\]]*)\]\](?:\{([^}]*)\})?/g, (_, body, label) => {
      if ( label ) return label;
      const ability = body.match(/\b(?:ability=)?(str|dex|con|int|wis|cha)\b/i)?.[1]?.toLowerCase();
      const dc = body.match(/\bdc=(\d+)/i)?.[1];
      return `${dc ? `DC ${dc} ` : ""}${ability ? ABILITY_NAMES[ability] : "..."}`;
    })
    .replace(/\[\[\/(?:r|roll|pr|gmr|br|sr)\s+([^\]#]*?)(?:#[^\]]*)?\]\](?:\{([^}]*)\})?/g, (_, formula, label) => label || formula.trim())
    .replace(/\[\[\s*lookup[^\]]*\]\](?:\{([^}]*)\})?/gi, (_, label) => label || "...")
    .replace(/\[\[[^\]]*\]\](?:\{([^}]*)\})?/g, (_, label) => label || "...");
}

/** Importers' curly tags: `{@damage 2d6}`, `{@condition prone}`, `{@spell fireball|source}` → their visible words. */
function resolveCurlyTags(s) {
  let out = s;
  for ( let i = 0; (i < 4) && /\{@[a-zA-Z]+ [^{}]*\}/.test(out); i++ ) {
    out = out.replace(/\{@([a-zA-Z]+) ([^{}]*)\}/g, (_, tag, body) => {
      const parts = body.split("|");
      if ( /^(?:dc)$/i.test(tag) ) return `DC ${parts[0]}`;
      if ( /^(?:hit)$/i.test(tag) ) return `${/^[+-]/.test(parts[0]) ? "" : "+"}${parts[0]}`;
      return (parts[2] || parts[0]).trim();
    });
  }
  return out.replace(/\{@(?:h|atk [a-z,]+)\}/g, "");
}

/** A Markdown link or image, `[label](url)` / `![alt](url)`; the url may hold one level of parentheses. */
const LINK = /(!?)\[([^\]\n]*)\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+"[^"\n]*")?\)/g;
/** A bare web address. Its trailing punctuation belongs to the sentence. */
const BARE_URL = /<?\b(?:https?:\/\/|www\.)[^\s<>"]*[^\s<>".,;:!?)\]]>?/gi;

/**
 * Links said as their visible words, whatever the markup around them (a page copied as Markdown, a forum post, a chat message):
 * `[Concentration](https://…)` → "Concentration", an image → nothing, a bare address → nothing. A line that held nothing but links
 * (a book tag, a breadcrumb under a title) is marked so it stays a line of its own: `LINK_LINE` at its start, dropped later.
 */
function resolveLinks(s, repairs) {
  const lines = s.split("\n").map(line => {
    let found = 0;
    const out = line.replace(LINK, (_, image, label) => { found++; return image ? "" : label; })
      .replace(BARE_URL, () => { found++; return ""; });
    if ( !found ) return line;
    repairs.links += found;
    // Only links (and the separators a page puts between them) on the line: a tag line.
    const bare = line.replace(LINK, "").replace(BARE_URL, "").replace(/[\s|·•,;/>-]+/g, "");
    return (!bare && out.trim()) ? `${LINK_LINE}${out.replace(/[ \t]+/g, " ").trim()}` : out.replace(/[ \t]{2,}/g, " ").replace(/ +([,.;:])/g, "$1");
  });
  return lines.join("\n");
}

/** Marks a line that only held links (see `resolveLinks`); never left in the cleaned text. */
const LINK_LINE = "\u0001";

/** A metadata line a page prints after the description (class lists, sources, tags). */
const TRAILING_LABEL = /^[ \t]*(?:Classes?|Subclasses?|Spell Lists?|Available For|Sources?|Tags?)[ \t]*:/i;

/**
 * Header labels that start a line of their own, in the languages the reader knows: such a line is a paragraph, so a value the reader
 * cannot parse never runs into the description. Also the metadata a page prints after a description (`Classes:`, `Source:`).
 */
const LINE_LABELS = /^[ \t]*(?:Casting Time|Range(?:\/Area)?|Components?|Duration|Level|School|Temps d'incantation|Portée|Composantes?|Durée|Classes?|Subclasses?|Spell Lists?|Available For|Sources?|Tags?)[ \t]*:/i;

/**
 * Line breaks that are paragraph breaks although a single newline marks them: before and after a tag line, before a line that starts
 * with a header label, and after it when the next line starts a new sentence (a capital letter: a copy that wraps a value cuts it
 * in the middle, and the rest starts with a lower-case word or a number).
 */
function keepLines(s) {
  const lines = s.split("\n");
  const out = [];
  lines.forEach((line, i) => {
    const prev = lines[i - 1];
    const tag = line.startsWith(LINK_LINE);
    const label = LINE_LABELS.test(line.replace(LINK_LINE, ""));
    const afterTag = prev?.startsWith(LINK_LINE);
    const afterLabel = (prev !== undefined) && LINE_LABELS.test(prev.replace(LINK_LINE, "")) && /^[ \t]*[\p{Lu}"']/u.test(line);
    if ( (i > 0) && line.trim() && prev?.trim() && (tag || label || afterTag || afterLabel) ) out.push("");
    out.push(line.replace(LINK_LINE, ""));
  });
  return out.join("\n");
}

function decodeEntities(s) {
  return s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);
}

/**
 * The cleaned text. Paragraphs are kept as line breaks (`\n`); inside a paragraph, everything is one line with single spaces.
 * @param {string} raw
 * @returns {{text: string, markup: string[], repairs: {ligatures: number, hyphenations: number, dashes: number, lineBreaks: number}}}
 */
export function normalizeText(raw) {
  const source = String(raw ?? "");
  const markup = detectMarkup(source);
  const repairs = { ligatures: 0, hyphenations: 0, dashes: 0, lineBreaks: 0, links: 0 };
  let s = source.replace(/\r\n?/g, "\n").replaceAll(LINK_LINE, "");
  if ( markup.includes("enrichers") ) s = resolveEnrichers(s);
  if ( markup.includes("curlyTags") ) s = resolveCurlyTags(s);
  if ( markup.includes("html") || /<[a-z/][^>]*>/i.test(s) ) {
    s = s.replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li|h[1-6]|tr|section|ul|ol|table|blockquote)>/gi, "\n\n")
      .replace(/<(?:p|div|li|h[1-6]|tr|section|blockquote)\b[^>]*>/gi, "\n\n")
      .replace(/<\/(?:td|th)>/gi, " ")
      .replace(/<[^>]+>/g, "");
  }
  s = decodeEntities(s);
  // Links, for every markup: a page copied as text keeps its Markdown links even when nothing else marks it as Markdown.
  s = keepLines(resolveLinks(s, repairs));
  if ( markup.includes("markdown") ) {
    s = s.replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, "").replace(/\*\*\*([^*\n]+)\*\*\*/g, "$1").replace(/\*\*([^*\n]+)\*\*/g, "$1")
      .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,;:]|$)/g, "$1$2").replace(/(^|\s)_([^_\n]+)_(?=\s|[.,;:]|$)/g, "$1$2")
      .replace(/^[ \t]*>[ \t]?/gm, "").replace(/^[ \t]*[-*][ \t]+/gm, "");
  }
  repairs.ligatures = (s.match(/[ﬀ-ﬆ]/g) ?? []).length;
  // NFKC folds ligatures (ﬁ → fi), non-breaking and thin spaces, full-width forms; it leaves accents composed.
  s = s.normalize("NFKC").replace(/[­​-‍⁠﻿]/g, "");
  repairs.dashes = (s.match(/[‐-―−]/g) ?? []).length;
  s = s.replace(/[‘’‚ʼ]/g, "'").replace(/[“”„«»]/g, "\"")
    .replace(/\s*[—―]\s*/g, " - ").replace(/[‐-–−]/g, "-").replace(/…/g, "...");
  // A word cut at the end of a line ("crea-" / "ture"): joined. After a digit ("30-" / "foot") the hyphen is a real one.
  s = s.replace(/(\p{L})-[ \t]*\n[ \t]*(\p{Ll})/gu, (_, a, b) => { repairs.hyphenations++; return a + b; })
    .replace(/(\d)-[ \t]*\n[ \t]*(\p{L})/gu, "$1-$2");
  s = columnLabels(s);
  const paragraphs = s.split(/\n[ \t]*\n+/).map(p => {
    repairs.lineBreaks += (p.trim().match(/\n/g) ?? []).length;
    return p.replace(/\s+/g, " ").trim();
  }).filter(Boolean);
  // French typography puts a space before ":" ";" "!" "?": dropped, so labels read the same in both languages.
  const text = paragraphs.join("\n").replace(/ +([:;!?])/g, "$1").replace(/ +([.,])(?=\s|$)/g, "$1");
  return { text, markup, repairs };
}

const EN_WORDS = ["the", "of", "and", "you", "your", "target", "creature", "saving", "throw", "damage", "within", "takes", "each", "until", "that", "with", "on", "is", "feet"];
const FR_WORDS = ["le", "la", "les", "des", "une", "un", "vous", "votre", "cible", "créature", "jet", "sauvegarde", "dégâts", "dans", "subit", "chaque", "jusqu", "qui", "avec", "est", "du", "au", "en"];

/** Labels some pages print in capitals alone on their line, the value on the next line. */
const COLUMN_LABELS = { "LEVEL": "Level", "CASTING TIME": "Casting Time", "RANGE/AREA": "Range/Area", "RANGE": "Range", "COMPONENTS": "Components",
  "DURATION": "Duration", "SCHOOL": "School", "ATTACK/SAVE": "Attack/Save", "DAMAGE/EFFECT": "Damage/Effect" };

/**
 * A header laid out in columns ("LEVEL" / "1st" / "CASTING TIME" / "1 Action" …) said the way labels are read everywhere else
 * ("Level: 1st", "Casting Time: 1 Action"). Only when at least three such labels stand alone on their line: a word in capitals in a
 * description is left alone.
 */
function columnLabels(s) {
  const re = new RegExp(`^[ \\t]*(${Object.keys(COLUMN_LABELS).map(k => k.replace("/", "\\/")).join("|")})[ \\t]*\\n[ \\t]*(\\S[^\\n]*)$`, "gm");
  if ( (s.match(re) ?? []).length < 3 ) return s;
  return s.replace(re, (_, label, value) => `${COLUMN_LABELS[label]}: ${value.trim()}`);
}

/**
 * The language of a text, by its commonest small words. A `hint` ("en", "fr") wins only when the text itself does not decide.
 * @returns {{language: "en"|"fr"|"unknown", detected: "en"|"fr"|"unknown", hinted: string|null, sure: boolean}}
 */
export function detectLanguage(text, hint=null) {
  const words = String(text ?? "").toLowerCase().match(/[\p{L}]+/gu) ?? [];
  let en = 0, fr = 0;
  for ( const w of words ) {
    if ( EN_WORDS.includes(w) ) en++;
    if ( FR_WORDS.includes(w) ) fr++;
  }
  const total = en + fr;
  const detected = (total < 3) ? "unknown" : ((en >= fr * 1.5) ? "en" : ((fr >= en * 1.5) ? "fr" : "unknown"));
  const hinted = ["en", "fr"].includes(hint) ? hint : null;
  return { language: (detected === "unknown") ? (hinted ?? "unknown") : detected, detected, hinted, sure: detected !== "unknown" };
}

const HEADER_LABELS = /\b(?:Casting Time|Range|Components?|Duration|Temps d'incantation|Portée|Composantes?|Durée)\s*:/g;
const ABBREVIATIONS = /\b(?:ft|e\.g|i\.e|vs|etc|p|pp|no|cf|max|min|approx)\.$/i;

/**
 * Signs that a copy was damaged on its way — most often a PDF selection that took two page columns at once. Nothing is repaired:
 * a mixed copy cannot be untangled safely, it is reported so the GM copies again, one column at a time.
 *  - `duplicateLabels`: a header label twice ("Range:" of two spells);
 *  - `labelInSentence`: a header label in the middle of the description;
 *  - `brokenSentences`: several sentences that start with a lowercase word (the other column cut in);
 *  - `unfinished`: the text stops in the middle of a sentence.
 * @param {string} text  a cleaned text (`normalizeText`)
 * @returns {Array<{code: string, count?: number, fragment?: string}>}
 */
export function detectDamage(text) {
  const s = String(text ?? "");
  const out = [];
  const labels = [...s.matchAll(HEADER_LABELS)];
  const seen = new Map();
  for ( const m of labels ) seen.set(m[0].toLowerCase(), (seen.get(m[0].toLowerCase()) ?? 0) + 1);
  const twice = [...seen.entries()].filter(([, n]) => n > 1);
  if ( twice.length ) out.push({ code: "duplicateLabels", count: twice.length, fragment: twice[0][0] });
  // A label after the description started: more than 200 characters of prose before it, and no label right before.
  if ( labels.length ) {
    const first = labels[0].index;
    const late = labels.find(m => (m.index - first) > 400 && !labels.some(o => (o.index < m.index) && (m.index - o.index) < 160));
    if ( late ) out.push({ code: "labelInSentence", fragment: s.slice(Math.max(0, late.index - 30), late.index + late[0].length).trim() });
  }
  let broken = 0, sample = null;
  for ( const m of s.matchAll(/(\S+)([.!?])[ \n]+(\p{Ll}[\p{L}']*)/gu) ) {
    // Not an abbreviation ("5 ft. away"), a number, nor an ellipsis (an unresolved lookup reads "...").
    if ( ABBREVIATIONS.test(m[1] + m[2]) || /^\d/.test(m[1]) || /\.$/.test(m[1]) || (m[1] === "..") ) continue;
    broken++;
    sample ??= s.slice(Math.max(0, m.index - 20), m.index + m[0].length + 20).trim();
  }
  if ( broken >= 2 ) out.push({ code: "brokenSentences", count: broken, fragment: sample });
  // The metadata a page prints after the description ("Classes: Druid, Ranger") ends no sentence: not a cut.
  const lines = s.trim().split("\n");
  while ( (lines.length > 1) && (!lines.at(-1).trim() || TRAILING_LABEL.test(lines.at(-1))) ) lines.pop();
  const tail = lines.join("\n").trim();
  if ( (tail.length > 80) && !/[.!?)"\]]$/.test(tail) ) out.push({ code: "unfinished", fragment: tail.slice(-40) });
  return out;
}

/**
 * A fingerprint of a text: two texts that differ only by case, spacing, punctuation or markup have the same one, a changed
 * word changes it. Not a cryptographic hash — it tells "the text this was read from has changed", nothing else.
 * @param {string} text  a cleaned text (`normalizeText`)
 * @returns {string}  "t1:" + 16 hexadecimal digits, or "" for an empty text
 */
export function fingerprint(text) {
  const s = String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if ( !s ) return "";
  let h1 = 0xdeadbeef ^ s.length, h2 = 0x41c6ce57 ^ s.length;
  for ( let i = 0; i < s.length; i++ ) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `t1:${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

/** Sentences of a cleaned text, each with its position: `{ text, start, end }`. Abbreviations ("5 ft.") do not cut. */
export function sentencesOf(text) {
  const s = String(text ?? "");
  const out = [];
  let start = 0;
  const push = end => {
    const piece = s.slice(start, end);
    const lead = piece.length - piece.trimStart().length;
    const trimmed = piece.trim();
    if ( trimmed ) out.push({ text: trimmed, start: start + lead, end: start + lead + trimmed.length });
    start = end;
  };
  for ( const m of s.matchAll(/[.!?]["')\]]?(?=\s|$)|\n/g) ) {
    const end = m.index + m[0].length;
    if ( m[0] !== "\n" && ABBREVIATIONS.test(s.slice(Math.max(0, m.index - 6), m.index + 1)) ) continue;
    push(end);
  }
  push(s.length);
  return out;
}
