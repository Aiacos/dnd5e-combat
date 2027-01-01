/**
 * Issue #257: the release note of one version (module/scripts/content/releases.mjs, §439) rendered as Markdown for the body of
 * its GitHub release. Pure: the caller hands the note, the English lang table and the display names; nothing is read here.
 * Sections, always in this order, empty ones left out (template: prive/NOTES-DE-VERSION.md): New features (title, paragraph,
 * screenshot), Fixes, Changes, Spells and features by name (folded), Compatibility, Risks and recommended checks, map credits.
 */
import { countsText, creditsText, imageUrl, nameCounts, NAME_KINDS, noteSections } from "../../module/scripts/core/support/release-notes.mjs";

/** Display names of the ids a note's `tested` block lists. An id missing here is shown as is. */
export const DISPLAY_NAMES = Object.freeze({
  "dnd-players-handbook": "Player's Handbook (2024)",
  "dnd-monster-manual": "Monster Manual (2024)",
  "dnd-dungeon-masters-guide": "Dungeon Master's Guide (2024)",
  "dnd-ravenloft-horrors-within": "Ravenloft: The Horrors Within",
  "dnd-tomb-annihilation": "Tomb of Annihilation",
  "dnd-phandelver-below": "Phandelver and Below: The Shattered Obelisk",
  "dnd-adventures-faerun": "Forgotten Realms: Adventures in Faerûn",
  "dnd-heroes-borderlands": "Heroes of the Borderlands",
  "dnd-heroes-faerun": "Heroes of Faerûn",
  "dnd-arcana-unleashed": "Arcana Unleashed",
  "dnd-tashas-cauldron": "Tasha's Cauldron of Everything (2014)",
  "dnd5e": "SRD (dnd5e system)",
  "darsh-dnd-ui": "DAS · Combat UI",
  "darsh-loot": "DAS · Loot & Trade",
  "dnd5e-lumiere": "DAS · Shadows & Ambience",
  "darsh-animations": "DAS · Animations",
  "darsh-homebrew": "DAS · Homebrew",
  "darsh-npc": "DAS · Automated NPC",
  "darsh-controller": "DAS · Controller"
});

const PREFIX = "DND5ECOMBAT.";

/** Finds the note of `version`, or null. */
export function findRelease(releases, version) {
  return releases.find(r => r.version === version) ?? null;
}

/** The text of a lang key, `{name}` placeholders filled; throws on a missing key so a release never ships a raw key. */
function text(lang, key, data = {}) {
  const value = lang[PREFIX + key];
  if ( typeof value !== "string" || !value ) throw new Error(`missing English text « ${PREFIX + key} »`);
  return value.replace(/\{(\w+)\}/g, (m, k) => (k in data ? String(data[k]) : m));
}

/** A `when` condition in plain words, or "" when there is none. */
export function describeWhen(when, names = DISPLAY_NAMES) {
  if ( !when ) return "";
  const parts = [];
  if ( when.module ) {
    let s = `${names[when.module] ?? when.module} is active`;
    if ( when.min && when.below ) s += ` (from ${when.min}, before ${when.below})`;
    else if ( when.min ) s += ` (${when.min} or later)`;
    else if ( when.below ) s += ` (before ${when.below})`;
    parts.push(s);
  }
  if ( when.system ) parts.push(`dnd5e is ${when.system} or later`);
  return parts.length ? `Only when ${parts.join(" and ")}.` : "";
}

const refs = list => (list?.length ? ` (${list.join(", ")})` : "");

/** One bulleted section, or nothing when empty. */
function listSection(out, titleKey, entries, lang) {
  if ( !entries.length ) return;
  out.push(`## ${text(lang, titleKey)}`, "");
  for ( const e of entries ) out.push(`- ${text(lang, `Nouveautes.Point.${e.id}`)}${refs(e.refs)}`);
  out.push("");
}

function features(out, note, entries, lang) {
  if ( !entries.length ) return;
  out.push(`## ${text(lang, "Nouveautes.Section.fonctions")}`, "");
  for ( const f of entries ) {
    const title = text(lang, `Nouveautes.Fonction.${f.id}.Titre`);
    out.push(`### ${title}`, "", `${text(lang, `Nouveautes.Fonction.${f.id}.Texte`)}${refs(f.refs)}`, "");
    if ( f.image ) out.push(`![${title}](${imageUrl(note.version, f.image)})`, "");
  }
}

/** How many names each kind of a list holds: `{ spells: 3, … }`. Creatures: their features are counted, not the creatures. */
export function countNames(list) {
  const size = value => (Array.isArray(value) ? value.length : Object.values(value).reduce((n, v) => n + size(v), 0));
  return Object.fromEntries(Object.entries(list ?? {}).map(([kind, sources]) => [kind, size(sources)]).filter(([, n]) => n));
}

/**
 * The spells and features of the version by name, one folded block per list, one paragraph per kind and premium content.
 * `byName`: docs/releases/<version>/names.json, `{ added, fixed }` → kind → module id → names, or for creatures
 * `{ creature: [features] }`. Throws when a note that counts names has no list, or when the two disagree.
 */
function namesSection(out, note, byName, lang, names) {
  const lists = nameCounts(note);
  if ( !lists.length ) return;
  const label = kind => text(lang, `Nouveautes.Noms.${kind}`);
  out.push(`## ${text(lang, "Nouveautes.Noms.Titre")}`, "");
  for ( const l of lists ) {
    const counted = countNames(byName?.[l.list]);
    if ( NAME_KINDS.some(k => (counted[k] ?? 0) !== (note.names[l.list][k] ?? 0)) ) {
      throw new Error(`names.${l.list} of the note does not match docs/releases/${note.version}/names.json: ${JSON.stringify(counted)}`);
    }
    const detail = countsText(l.kinds, label);
    out.push(`<details><summary>${text(lang, `Nouveautes.Noms.${l.list}`, { total: l.total, detail })}</summary>`, "");
    for ( const { kind } of l.kinds ) for ( const [source, value] of Object.entries(byName[l.list][kind]) ) {
      const list = Array.isArray(value) ? value.join(", ") : Object.entries(value).map(([who, what]) => `${who}: ${what.join(", ")}`).join("; ");
      out.push(`**${label(kind).replace(/\s*:$/, "")}, ${names[source] ?? source}** — ${list}.`, "");
    }
    out.push("</details>", "");
  }
}

function compatibility(out, note, names) {
  const tested = note.tested ?? {};
  const name = id => names[id] ?? id;
  out.push("## Compatibility", "");
  out.push(`- Tested with Foundry VTT ${tested.foundry} and dnd5e ${tested.system}`);
  const books = Object.entries(tested.books ?? {});
  if ( books.length ) out.push(`- Premium content: ${books.map(([id, v]) => `${name(id)} ${v}`).join(", ")}`);
  const modules = Object.entries(tested.modules ?? {});
  if ( modules.length ) out.push(`- Other DAS modules, this version or later: ${modules.map(([id, v]) => `${name(id)} ${v}`).join(", ")}`);
  out.push("");
}

function risksAndChecks(out, note, lang, names) {
  const risks = note.risks ?? [];
  const checks = note.checks ?? [];
  if ( !risks.length && !checks.length ) return;
  out.push("## Risks and recommended checks", "");
  for ( const r of risks ) {
    const when = describeWhen(r.when, names);
    const title = text(lang, `Nouveautes.Risque.${r.id}.Titre`).replace(/[.:]\s*$/, "");
    out.push(`- **${title}** — ${text(lang, `Nouveautes.Risque.${r.id}.Texte`)}${when ? ` _${when}_` : ""}`);
  }
  for ( const c of checks ) {
    const when = describeWhen(c.when, names);
    out.push(`- World Diagnostic: ${text(lang, `Diagnostic.Verif.${c.id}.Nom`)}${when ? ` _${when}_` : ""}`);
  }
  out.push("");
}

/**
 * The Markdown body of a note.
 * @param {object} note     one entry of RELEASES
 * @param {object} lang     module/lang/en.json, parsed
 * @param {object} [names]  display names of module ids
 * @param {object|null} [byName]  docs/releases/<version>/names.json, parsed (required when the note has `names`)
 * @returns {string}
 */
export function releaseMarkdown(note, lang, names = DISPLAY_NAMES, byName = null) {
  if ( !note ) throw new Error("no release note");
  const s = noteSections(note);
  const out = [];
  features(out, note, s.features, lang);
  listSection(out, "Nouveautes.Section.corrections", s.fixes, lang);
  listSection(out, "Nouveautes.Section.changements", s.changes, lang);
  listSection(out, "Nouveautes.NouveautesTitre", s.legacy, lang);
  namesSection(out, note, byName, lang, names);
  compatibility(out, note, names);
  risksAndChecks(out, note, lang, names);
  const credits = creditsText(note);
  if ( credits ) out.push(text(lang, "Nouveautes.Credits", { list: credits }), "");
  return out.join("\n");
}
