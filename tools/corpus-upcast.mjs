/**
 * The higher-level and cantrip-upgrade paragraphs of the open-licence corpus (`tools/corpus-web.mjs`), read by `readText`: how many
 * become data, and the families of those kept as text.
 *
 *   node tools/corpus-upcast.mjs [<output.md>] [--shape compact|open5e|…] [--examples <n>]
 *
 * A paragraph counts as read when the reader gives `statements.upcast` with a `what` other than "other" (a spell of level 1 or
 * more) or `statements.cantripScaling` (a cantrip). The family of an unread paragraph is a rough guess from its words, only to sort
 * the report. Uses the cache `corpus-web.mjs` downloads (run it once first).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readText } from "../module/scripts/core/text/spell-text.mjs";
import { DOCUMENTS, SHAPES } from "./corpus-web.mjs";

/** A rough family for a higher-level paragraph, from its words: only to sort what is left. */
export function familyOf(text) {
  const t = String(text ?? "").toLowerCase();
  if ( /\b(damage|healing|hit points?)\b[^.]*\bincreases? by \d+d\d+|\bextra \d+d\d+|\badditional \d+d\d+/.test(t) ) return "dice";
  if ( /\b(dart|ray|beam|bolt|missile|projectile|mote|orb|arrow|blade|duplicate)s?\b/.test(t) && /\b(one|two|three|an?) (more|additional)\b/.test(t) ) return "projectiles";
  if ( /\b(one|two|three|an?) (additional|more) (creature|target|willing creature|object|humanoid)s?\b|\badditional (creature|target)s?\b/.test(t) ) return "targets";
  if ( /\b(radius|size|length|width|area|cube|sphere|cone|line|wall)\b[^.]*\bincreases? by \d+ (feet|foot)\b/.test(t) ) return "area";
  if ( /\bduration\b|\blasts?\b|\bconcentration\b|\b\d+ (hours?|minutes?|days?)\b/.test(t) ) return "duration";
  if ( /\b(5th|11th|17th) level\b|\blevel 5\b/.test(t) ) return "cantrip";
  return "other";
}

const pct = (a, b) => b ? `${Math.round(100 * a / b)} %` : "—";

/** One spell, one shape: `{ has, read, what, paragraph }`. */
export function upcastOf(spell, shape="compact") {
  if ( !spell.higher_level ) return { has: false };
  const r = readText({ text: SHAPES[shape](spell) });
  const up = r.statements.upcast;
  const cantrip = r.statements.cantripScaling;
  const read = (spell.level === 0) ? !!cantrip : !!(up && (up.what !== "other"));
  return { has: true, read, what: (spell.level === 0) ? (cantrip ? "cantrip" : null) : (up?.what ?? null), paragraph: spell.higher_level };
}

if ( process.argv[1]?.endsWith("corpus-upcast.mjs") ) {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => { const i = args.indexOf(name); return (i >= 0) ? args[i + 1] : fallback; };
  const shape = opt("--shape", "compact");
  const examples = Number(opt("--examples", 8));
  const out = args.find((a, i) => !a.startsWith("--") && !["--shape", "--examples"].includes(args[i - 1])) ?? null;
  const cache = join(tmpdir(), "das-corpus-web", "open5e-spells.json");
  if ( !existsSync(cache) ) { console.error("No cache: run `node tools/corpus-web.mjs` once first."); process.exit(1); }
  const spells = JSON.parse(readFileSync(cache, "utf8"));

  const byDoc = {};
  const unread = {};
  const whats = {};
  for ( const s of spells ) {
    const u = upcastOf(s, shape);
    if ( !u.has ) continue;
    const d = byDoc[s.document?.key] ??= { total: 0, read: 0 };
    d.total++;
    if ( u.read ) { d.read++; whats[u.what] = (whats[u.what] ?? 0) + 1; continue; }
    (unread[familyOf(u.paragraph)] ??= []).push({ doc: s.document?.key, key: s.key, text: u.paragraph });
  }
  const total = Object.values(byDoc).reduce((n, d) => n + d.total, 0);
  const read = Object.values(byDoc).reduce((n, d) => n + d.read, 0);
  const lines = [`# Paragraphes « niveau supérieur » lus (${new Date().toISOString().slice(0, 10)}, forme ${shape})`, "",
    `Généré par \`tools/corpus-upcast.mjs\` sur le corpus de \`tools/corpus-web.mjs\` (${Object.keys(DOCUMENTS).join(", ")}).`, "",
    `**Lus : ${pct(read, total)} (${read}/${total})**`, "", "| Document | Lus |", "|---|---|",
    ...Object.entries(byDoc).map(([k, d]) => `| ${k} | ${pct(d.read, d.total)} (${d.read}/${d.total}) |`), "",
    `Lus par sorte : ${Object.entries(whats).map(([k, n]) => `${k} ${n}`).join(", ")}`, "", "## Restés en texte, par famille", "",
    "| Famille | Nombre |", "|---|---|",
    ...Object.entries(unread).sort((a, b) => b[1].length - a[1].length).map(([f, l]) => `| ${f} | ${l.length} |`), ""];
  for ( const [f, list] of Object.entries(unread).sort((a, b) => b[1].length - a[1].length) ) {
    lines.push(`### ${f} (${list.length})`, "");
    for ( const x of list.slice(0, examples) ) lines.push(`- \`${x.doc}/${x.key}\` : ${x.text.replace(/\s+/g, " ").slice(0, 260)}`);
    lines.push("");
  }
  if ( out ) writeFileSync(out, lines.join("\n") + "\n");
  console.log(lines.slice(4, 12 + Object.keys(byDoc).length + Object.keys(unread).length).join("\n"));
}
