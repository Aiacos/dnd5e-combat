/**
 * Measure of the text reader (core/text/spell-text.mjs) against spells whose right answer is known: the entries the engine ships for
 * them. For each spell: does the reader propose what the shipped entry declares, what does it propose that the entry does not
 * have (a likely false positive), what does it miss.
 *
 *   node tools/mesure-lecteur.mjs <spells source folder> <output.md> [--premium <packs folder of a premium module>]
 *
 * The source folder holds the dnd5e system's spell sources (YAML, one file per spell: SRD 5.2, CC-BY-4.0). `--premium` adds the
 * spells of an installed premium module, read from a COPY of its LevelDB packs. The output quotes fragments of the texts read:
 * it goes OUTSIDE the public repository (the private notes), never into it.
 */
import { cpSync, mkdirSync, readdirSync, readFileSync, statSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import * as yaml from "js-yaml";
import { SHIPPED } from "../module/scripts/content/index.mjs";
import { readText } from "../module/scripts/core/text/spell-text.mjs";
import { declaredIn, BRICKS } from "../module/scripts/core/text/bricks.mjs";

const args = process.argv.slice(2);
const premiumAt = args.indexOf("--premium");
const premium = (premiumAt >= 0) ? args.splice(premiumAt, 2)[1] : null;
const [src, out] = args;
if ( !src || !out ) { console.error("usage: node tools/mesure-lecteur.mjs <spells source folder> <output.md> [--premium <packs folder>]"); process.exit(1); }

/** Keys that are not rules of the spell: data repairs, and what is left to the GM. */
const NOT_RULES = ["dataFixes", "spellFixes", "gmAlert"];
const list = v => [v ?? []].flat();

const spells = [];
const walk = dir => {
  for ( const f of readdirSync(dir) ) {
    const p = join(dir, f);
    if ( statSync(p).isDirectory() ) walk(p);
    else if ( f.endsWith(".yml") ) {
      const doc = yaml.load(readFileSync(p, "utf8"));
      if ( doc?.type === "spell" ) spells.push({ origin: "srd", item: doc, effects: doc.effects ?? [] });
    }
  }
};
walk(src);

if ( premium ) {
  const { ClassicLevel } = await import("classic-level");
  const tmp = mkdtempSync(join(tmpdir(), "mesure-lecteur-"));
  const copy = join(tmp, "spells");
  mkdirSync(copy, { recursive: true });
  for ( const f of readdirSync(join(premium, "spells")) ) if ( f !== "LOCK" ) cpSync(join(premium, "spells", f), join(copy, f));
  const db = new ClassicLevel(copy, { valueEncoding: "json" });
  const items = [], effectsOf = new Map();
  for await ( const [key, value] of db.iterator() ) {
    if ( key.startsWith("!items.effects!") ) {
      const id = key.split("!")[2].split(".")[0];
      effectsOf.set(id, [...(effectsOf.get(id) ?? []), value]);
    } else if ( key.startsWith("!items!") && (value.type === "spell") ) items.push(value);
  }
  await db.close();
  rmSync(tmp, { recursive: true, force: true });
  const known = new Set(spells.map(s => s.item.system?.identifier));
  for ( const item of items ) if ( !known.has(item.system?.identifier) ) spells.push({ origin: "premium", item, effects: effectsOf.get(item._id) ?? [] });
}

const rows = [];
for ( const { origin, item, effects } of spells ) {
  const id = item.system?.identifier;
  if ( !id ) continue;
  const activities = Object.values(item.system.activities ?? {}).map(a => ({ id: a._id, type: a.type, name: a.name ?? "",
    effects: (a.effects ?? []).map(e => e._id), onSave: a.damage?.onSave ?? null, activation: a.activation ?? {}, template: !!a.target?.template?.type }));
  const fx = effects.map(e => ({ id: e._id, statuses: e.statuses ?? [] }));
  const reading = readText({ html: item.system.description?.value ?? "", activities, effects: fx });
  const entry = SHIPPED[id] ?? null;
  const ruleKeys = entry ? Object.keys(entry).filter(k => !NOT_RULES.includes(k)) : [];
  const proposals = reading.mechanics.filter(m => ["recipe", "engine"].includes(m.support) && !m.covered);
  // What the shipped entry declares, one item per trigger and per other key.
  const declared = [];
  for ( const key of ruleKeys ) {
    if ( key === "triggers" ) for ( const t of list(entry.triggers) ) declared.push({ key, trigger: t, label: `triggers ${list(t.on).join("+")} → ${list(t.do).map(s => s.type).join("+")}` });
    else declared.push({ key, label: key });
  }
  const matches = (p, d) => d.trigger ? declaredIn(p.kind, p.values, { triggers: [d.trigger] }) : list(p.key).includes(d.key);
  for ( const d of declared ) d.found = proposals.some(p => matches(p, d));
  for ( const p of proposals ) p.confirmed = declared.some(d => matches(p, d));
  rows.push({ id, origin, entry: !!ruleKeys.length, declared, proposals, unread: reading.unread, none: reading.mechanics.filter(m => m.support === "none"),
    covered: reading.mechanics.filter(m => ["recipe", "engine"].includes(m.support) && m.covered) });
}

/** Is a declared rule one the reader has a line for (core/text/bricks.mjs)? The others are bricks no reader looks for. */
const READER_KEYS = new Set(Object.values(BRICKS).flatMap(b => list(b.key)).filter(k => k !== "triggers"));
const PROBES = { resave: ["repeatSave", "repeatSaveOnce"], remove: ["endsOnDamage"], status: ["outcomeStatus"], move: ["forcedMove"], replay: ["lastingZone"],
  use: ["reaction"], damage: ["bonusDamage", "retaliation", "turnDamage"], advantage: ["attackModifier"], disadvantage: ["attackModifier"] };
const inScope = d => {
  if ( !d.trigger ) return READER_KEYS.has(d.key);
  const steps = list(d.trigger.do);
  if ( steps.length !== 1 ) return false;
  const values = { on: list(d.trigger.on)[0], moments: list(d.trigger.on), mode: steps[0].mode ?? steps[0].type, status: steps[0].status };
  return (PROBES[steps[0].type] ?? []).some(kind => declaredIn(kind, values, { triggers: [d.trigger] }));
};
const sum = (xs, f) => xs.reduce((n, x) => n + f(x), 0);
const withEntry = rows.filter(r => r.entry);
const without = rows.filter(r => !r.entry);
const declaredAll = withEntry.flatMap(r => r.declared.map(d => ({ ...d, id: r.id })));
const proposalsAll = rows.flatMap(r => r.proposals.map(p => ({ ...p, id: r.id, entry: r.entry })));
const exact = proposalsAll.filter(p => p.confidence === "exact");
const guess = proposalsAll.filter(p => p.confidence === "guess");
const pct = (a, b) => b ? `${Math.round(100 * a / b)} %` : "—";
const count = (xs, f) => { const m = new Map(); for ( const x of xs ) m.set(f(x), (m.get(f(x)) ?? 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]); };

const lines = [];
lines.push(`# Mesure du lecteur de texte (${new Date().toISOString().slice(0, 10)})`, "");
lines.push(`Généré par \`tools/mesure-lecteur.mjs\`. ${rows.length} sorts lus (${rows.filter(r => r.origin === "srd").length} du SRD 5.2${premium ? `, ${rows.filter(r => r.origin === "premium").length} d'un module premium` : ""}), comparés aux entrées livrées par le moteur (\`SHIPPED\`).`, "");
lines.push("Une « proposition » est une mécanique lue que les données dnd5e de l'objet ne résolvent pas déjà et pour laquelle le moteur a une brique (recette, ou clé sans recette). « Confirmée » : l'entrée livrée du sort déclare la même chose. « En trop » : l'entrée livrée ne l'a pas — soit un faux positif du lecteur, soit une règle que l'entrée exprime autrement (à lire dans la liste).", "");
lines.push("## Chiffres", "");
lines.push("| | |", "|---|---|");
lines.push(`| Sorts avec une entrée de règles livrée | ${withEntry.length} |`);
lines.push(`| Sorts sans entrée de règles (les données suffisent, ou hors combat) | ${without.length} |`);
lines.push(`| Règles déclarées par les entrées livrées (une par déclencheur, une par autre clé) | ${declaredAll.length} |`);
lines.push(`| … que le lecteur propose aussi | ${declaredAll.filter(d => d.found).length} (${pct(declaredAll.filter(d => d.found).length, declaredAll.length)}) |`);
lines.push(`| … qu'il ne propose pas (manques) | ${declaredAll.filter(d => !d.found).length} |`);
const scoped = declaredAll.filter(inScope);
lines.push(`| Règles livrées DANS LE CHAMP du lecteur (une brique qu'il sait chercher) | ${scoped.length} |`);
lines.push(`| … qu'il propose | ${scoped.filter(d => d.found).length} (${pct(scoped.filter(d => d.found).length, scoped.length)}) |`);
lines.push(`| Sorts à entrée livrée dont TOUTES les règles sont proposées | ${withEntry.filter(r => r.declared.every(d => d.found)).length} / ${withEntry.length} |`);
lines.push(`| Sorts à entrée livrée dont AU MOINS UNE règle est proposée | ${withEntry.filter(r => r.declared.some(d => d.found)).length} / ${withEntry.length} |`);
lines.push(`| Propositions du lecteur | ${proposalsAll.length} |`);
lines.push(`| … lues mot pour mot | ${exact.length}, dont ${exact.filter(p => p.confirmed).length} confirmées (${pct(exact.filter(p => p.confirmed).length, exact.length)}) |`);
lines.push(`| … devinées | ${guess.length}, dont ${guess.filter(p => p.confirmed).length} confirmées (${pct(guess.filter(p => p.confirmed).length, guess.length)}) |`);
lines.push(`| Propositions en trop sur un sort SANS entrée de règles | ${proposalsAll.filter(p => !p.entry).length} (mot pour mot : ${exact.filter(p => !p.entry).length}) |`);
lines.push(`| Propositions en trop sur un sort AVEC entrée | ${proposalsAll.filter(p => p.entry && !p.confirmed).length} (mot pour mot : ${exact.filter(p => p.entry && !p.confirmed).length}) |`);
lines.push(`| Propositions écartées parce que la donnée dnd5e fait déjà pareil | ${sum(rows, r => r.covered.length)} |`);
lines.push(`| Mécaniques lues sans brique | ${sum(rows, r => r.none.length)} |`);
lines.push(`| Phrases à mots de règle non comprises | ${sum(rows, r => r.unread.length)} sur ${rows.filter(r => r.unread.length).length} sorts |`, "");
lines.push("## Propositions par mécanique", "", "| Mécanique | Proposées | Confirmées | En trop |", "|---|---|---|---|");
for ( const [kind, n] of count(proposalsAll, p => p.kind) ) {
  const of = proposalsAll.filter(p => p.kind === kind);
  lines.push(`| \`${kind}\` | ${n} | ${of.filter(p => p.confirmed).length} | ${of.filter(p => !p.confirmed).length} |`);
}
lines.push("", "## Manques par brique (ce que les entrées livrées déclarent et que le lecteur ne propose pas)", "", "| Brique | Manques | Trouvées |", "|---|---|---|");
for ( const [label, n] of count(declaredAll.filter(d => !d.found), d => d.label) ) lines.push(`| \`${label}\` | ${n} | ${declaredAll.filter(d => d.found && (d.label === label)).length} |`);
lines.push("", "## Propositions en trop, mot pour mot (à relire : faux positif ou règle exprimée autrement)", "");
for ( const p of exact.filter(p => !p.confirmed) ) lines.push(`- \`${p.id}\`${p.entry ? "" : " (sans entrée)"} — \`${p.kind}\` ${JSON.stringify(p.values)} — « ${p.fragment.slice(0, 110)} »`);
lines.push("", "## Propositions en trop, devinées", "");
for ( const p of guess.filter(p => !p.confirmed) ) lines.push(`- \`${p.id}\`${p.entry ? "" : " (sans entrée)"} — \`${p.kind}\` ${JSON.stringify(p.values)} — « ${p.fragment.slice(0, 110)} »`);
lines.push("", "## Manques, sort par sort", "");
for ( const r of withEntry.filter(r => r.declared.some(d => !d.found)) ) lines.push(`- \`${r.id}\` : ${r.declared.filter(d => !d.found).map(d => `\`${d.label}\``).join(", ")}`);
lines.push("", "## Mécaniques sans brique", "");
for ( const r of rows.filter(r => r.none.length) ) lines.push(`- \`${r.id}\` : ${r.none.map(m => `\`${m.kind}\``).join(", ")}`);
writeFileSync(out, lines.join("\n") + "\n");
console.log(lines.slice(6, 26).join("\n"));
