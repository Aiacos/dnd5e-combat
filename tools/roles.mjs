/**
 * Role fallbacks of the shipped rules (journal §597): proves, and writes, `module/scripts/content/roles.mjs`.
 *
 * For each shipped identifier of a family, every 16-character id its rule cites that lives on the official item (an activity or an
 * effect of a copy of that identifier in the premium modules or the system packs) gets a fallback selector, chosen data first, then
 * by name — never by rank. A selector is kept only when it designates exactly that id on EVERY official copy that carries the id
 * (shipped `dataFixes` applied, as at creation, and without them, as on a copy they never reached — when both are possible). An entry
 * gets its `roles` only when every such id has one; otherwise it is listed and keeps its ids alone.
 * Lorenzo's DDB Importer fixtures (tests/fixtures/selectors/) are a second constraint: when the identifier is there, a selector that
 * designates exactly one thing there too is preferred.
 *
 * Reads a COPY of the LevelDB packs (nothing is written into Foundry's data). The table written into the repository holds ids and
 * selectors only — no text of the books.
 *   node tools/roles.mjs <Foundry Data> --family spells            proof only (exit 1 when a shipped fallback no longer holds)
 *   node tools/roles.mjs <Foundry Data> --family spells --write    and write the family's fallbacks into content/roles.mjs
 *   node tools/roles.mjs <Foundry Data> --check                    every shipped fallback, against the installed data
 */
import { cpSync, mkdirSync, readdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ClassicLevel } from "classic-level";
import { SHIPPED, SOURCES } from "../module/scripts/content/index.mjs";
import { ROLES } from "../module/scripts/content/roles.mjs";
import { locateSelector, selectorName } from "../module/scripts/core/content/selectors.mjs";
import { withDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { applyRoles } from "../module/scripts/core/content/roles.mjs";

const args = process.argv.slice(2);
const data = args.find(a => !a.startsWith("--") && (args[args.indexOf(a) - 1] !== "--family"));
const family = args.includes("--family") ? args[args.indexOf("--family") + 1] : null;
const write = args.includes("--write");
const check = args.includes("--check");
if ( !data || (!family && !check) ) {
  console.error("usage: node tools/roles.mjs <Foundry Data> (--family spells|feats|monsters|items [--write] | --check)");
  process.exit(1);
}
const FAMILIES = ["spells", "feats", "monsters", "items"];
if ( family && !FAMILIES.includes(family) ) { console.error(`family: ${FAMILIES.join(", ")}`); process.exit(1); }

/* ---- the official items: premium modules and system packs, read from a copy ---- */
const tmp = mkdtempSync(join(tmpdir(), "das-roles-"));
async function read(dir, fn) {
  const copy = join(tmp, String(Math.random()).slice(2));
  mkdirSync(copy, { recursive: true });
  for ( const f of readdirSync(dir) ) if ( f !== "LOCK" ) cpSync(join(dir, f), join(copy, f), { recursive: true });
  const db = new ClassicLevel(copy, { valueEncoding: "json" });
  for await ( const [key, value] of db.iterator() ) fn(key, value);
  await db.close();
}
const PACKS = [];
for ( const m of ["dnd-players-handbook", "dnd-dungeon-masters-guide", "dnd-monster-manual", "dnd-ravenloft-horrors-within", "dnd-heroes-borderlands"] ) {
  const dir = join(data, "modules", m, "packs");
  if ( existsSync(dir) ) for ( const p of readdirSync(dir) ) PACKS.push({ origin: m, pack: p, dir: join(dir, p) });
}
for ( const p of readdirSync(join(data, "systems/dnd5e/packs")) ) PACKS.push({ origin: "dnd5e", pack: p, dir: join(data, "systems/dnd5e/packs", p) });

const kebab = name => String(name ?? "").replaceAll(/(\w+)([\\|/])(\w+)/g, "$1-$3").normalize("NFD").replace(/[̀-ͯ]/g, "")
  .trim().toLowerCase().replace(/[\s-]+/g, "-").replace(/[^a-z0-9-]/g, "");
const copies = new Map();   // identifier → official copies
for ( const { origin, pack, dir } of PACKS ) {
  const items = [];
  const effects = new Map();
  await read(dir, (key, v) => {
    if ( key.startsWith("!items.effects!") || key.startsWith("!actors.items.effects!") ) {
      const owner = key.split("!")[2].split(".").slice(0, -1).join(".");
      if ( !effects.has(owner) ) effects.set(owner, []);
      effects.get(owner).push(v);
    }
    else if ( key.startsWith("!items!") ) items.push({ item: v, actorId: null });
    else if ( key.startsWith("!actors.items!") ) items.push({ item: v, actorId: key.split("!")[2].split(".")[0] });
  });
  for ( const { item, actorId } of items ) {
    const ident = (actorId ? SOURCES[`${actorId}.${item._id}`] : null) ?? SOURCES[item._id] ?? (item.system?.identifier || kebab(item.name));
    if ( !copies.has(ident) ) copies.set(ident, []);
    copies.get(ident).push({ at: `${origin}/${pack}${actorId ? `@${actorId}` : ""}`, actorId, item,
      effects: effects.get(actorId ? `${actorId}.${item._id}` : item._id) ?? [] });
  }
}
rmSync(tmp, { recursive: true, force: true });

/* ---- the shape a selector resolves against: adapter/content/content.mjs `shapeOf` on a PREPARED item ---- */
const WEAPON_ATTACK = { simpleM: "melee", simpleR: "ranged", martialM: "melee", martialR: "ranged", siege: "ranged" };
function tags(a, item) {
  const t = new Set();
  for ( const ab of (a.save?.ability ?? []) ) t.add(ab);
  if ( (typeof a.check?.ability === "string") && a.check.ability ) t.add(a.check.ability);
  for ( const part of [...(a.damage?.parts ?? []), ...(a.healing ? [a.healing] : [])] ) for ( const type of (part?.types ?? []) ) t.add(type);
  if ( a.type === "attack" ) {
    // dnd5e AttackActivityData#prepareData: value ||= item attackType ?? "melee"; classification ||= item attackClassification ?? "weapon".
    t.add(a.attack?.type?.value || ((item.type === "weapon") ? WEAPON_ATTACK[item.system?.type?.value] : null) || "melee");
    t.add(a.attack?.type?.classification || ((item.type === "spell") ? "spell" : "weapon"));
  }
  return [...t].filter(x => typeof x === "string");
}
function shape(item, effects) {
  const bySort = (a, b) => (a.sort ?? 0) - (b.sort ?? 0);
  const acts = Object.entries(item.system?.activities ?? {}).map(([id, a]) => ({ ...a, _id: a._id ?? id })).sort(bySort);
  return {
    activities: acts.map(a => ({ id: a._id, type: a.type, name: a.name ?? "", tags: tags(a, item),
      effects: (a.effects ?? []).map(e => e._id ?? e.id).filter(Boolean) })),
    effects: [...effects].sort(bySort).map(e => ({ id: e._id, name: e.name ?? "", tags: [...(e.statuses ?? [])] }))
  };
}
const fixed = (c, fixes) => {
  const { data: f } = withDataFixes({ ...c.item, effects: c.effects }, fixes);
  return { ...c, item: f, effects: f.effects ?? [] };
};
const carries = (c, id) => Object.keys(c.item.system?.activities ?? {}).includes(id) || c.effects.some(e => e._id === id);

/* ---- Lorenzo's DDB Importer fixtures ---- */
const ddb = JSON.parse(readFileSync(new URL("../tests/fixtures/selectors/ddb-importer.json", import.meta.url), "utf8")).items;
const fixtureShape = item => ({
  activities: [...item.activities].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).map(a => ({ id: a.id, type: a.type, effects: a.effects ?? [],
    tags: [...new Set([...(a.save?.abilities ?? []), ...(a.check?.ability ? [a.check.ability] : []), ...(a.damage ?? []), a.attack?.type,
      a.attack?.classification].filter(Boolean))] })),
  effects: [...item.effects].map(e => ({ id: e.id, tags: e.statuses ?? [] }))
});

/* ---- the ids a rule cites ---- */
const ID = /^[A-Za-z0-9]{16}$/;
function cited(value, acc=new Set()) {
  if ( typeof value === "string" ) { if ( ID.test(value) ) acc.add(value); }
  else if ( Array.isArray(value) ) value.forEach(v => cited(v, acc));
  else if ( value && (typeof value === "object") ) for ( const [k, v] of Object.entries(value) ) {
    if ( (k === "dataFixes") || (k === "roles") ) continue;
    if ( ID.test(k) ) acc.add(k);
    cited(v, acc);
  }
  return acc;
}

/* ---- the family of an identifier ---- */
const familyOf = list => {
  // By what dnd5e says the item is, not by where it lies: a premade character carries class features and gear, a stat block
  // carries natural weapons, and the monster-feature packs hold creature features out of any actor.
  const kind = c => {
    const { type } = c.item;
    const sub = c.item.system?.type?.value ?? "";
    if ( type === "spell" ) return "spells";
    if ( type === "weapon" ) return sub === "natural" ? "monsters" : "items";
    if ( ["equipment", "consumable", "tool", "loot", "container"].includes(type) ) return "items";
    if ( (type === "feat") && (sub === "monster") ) return "monsters";
    if ( type === "feat" ) return (sub || !c.actorId) ? "feats" : "monsters";
    return "feats";
  };
  const kinds = new Set(list.map(kind));
  return ["spells", "items", "feats", "monsters"].find(k => kinds.has(k));
};

/* ---- one fallback ---- */
const subsets = list => {
  const out = [[]];
  for ( const x of list ) for ( const s of [...out] ) if ( s.length < 3 ) out.push([...s, x]);
  return out.sort((a, b) => a.length - b.length);
};
const words = w => w.map(x => `:${x}`).join("");
function candidates(id, s0) {
  const act = s0.activities.find(a => a.id === id);
  const eff = s0.effects.find(e => e.id === id);
  const out = [];
  if ( act ) {
    for ( const w of subsets(act.tags) ) out.push({ selector: `@${act.type}${words(w)}`, by: "data" });
    for ( const w of subsets(act.tags) ) if ( w.length ) out.push({ selector: `@any${words(w)}`, by: "data" });
    const nm = selectorName(act.name);
    if ( nm && !/^\d+$/.test(nm) ) out.push({ selector: `@${act.type}:${nm}`, by: "name" });
  }
  else if ( eff ) {
    for ( const w of subsets(eff.tags) ) out.push({ selector: `@effect${words(w)}`, by: "data" });
    for ( const a of s0.activities.filter(a => a.effects.includes(id)) ) {
      for ( const aw of subsets(a.tags) ) for ( const ew of subsets(eff.tags) ) out.push({ selector: `@${a.type}${words(aw)}/effect${words(ew)}`, by: "data" });
    }
    const nm = selectorName(eff.name);
    if ( nm && !/^\d+$/.test(nm) ) out.push({ selector: `@effect:${nm}`, by: "name" });
  }
  return out;
}
/** Whether a selector designates `id` on every carrier, with the shipped fixes; `raw`: also on the carriers as the data ships. */
function holds(selector, id, withFixes, raw) {
  const ok = shapes => shapes.every(s => locateSelector(selector, s).id === id);
  return { fixed: ok(withFixes), raw: ok(raw) };
}
function chooseFor(id, ident, carriers, fixes) {
  const withFixes = carriers.map(c => { const f = fixed(c, fixes); return shape(f.item, f.effects); });
  const raw = carriers.map(c => shape(c.item, c.effects));
  const fixture = ddb[ident] ? fixtureShape(ddb[ident]) : null;
  const held = candidates(id, withFixes[0]).map(c => ({ ...c, ...holds(c.selector, id, withFixes, raw),
    ddb: fixture ? locateSelector(c.selector, fixture) : null })).filter(c => c.fixed);
  if ( !held.length ) return null;
  // Data before name; held without the fixes before with them only; one thing on the DDB fixture before none or several.
  const score = c => ((c.by === "data") ? 0 : 4) + (c.raw ? 0 : 2) + ((c.ddb && !c.ddb.id) ? 1 : 0);
  return held.sort((a, b) => score(a) - score(b))[0];
}

/* ---- the identifiers ---- */
const shipped = Object.entries(SHIPPED).filter(([ident, entry], i, all) => {
  // An SRD alias copy (content/index.mjs SRD_ALIASES) is the same object as its target: written once, under the target.
  return !all.some(([other, e], j) => (j < i) && (e === entry));
});
const proofs = [];
const unsafe = [];
const table = {};
for ( const [ident, entry] of shipped ) {
  const list = copies.get(ident) ?? [];
  if ( !list.length ) continue;
  const fam = familyOf(list);
  if ( family && (fam !== family) ) continue;
  if ( check && !ROLES[ident] ) continue;
  const onItem = [...cited(entry)].filter(id => list.some(c => carries(c, id) || carries(fixed(c, entry.dataFixes), id)));
  if ( !onItem.length ) continue;
  const roles = {};
  const fails = [];
  for ( const id of onItem ) {
    const carriers = list.filter(c => carries(fixed(c, entry.dataFixes), id));
    const pick = chooseFor(id, ident, carriers, entry.dataFixes);
    if ( !pick ) { fails.push(id); continue; }
    roles[id] = pick.selector;
    proofs.push({ ident, id, selector: pick.selector, by: pick.by, raw: pick.raw, carriers: carriers.map(c => c.at),
      ddb: pick.ddb ? (pick.ddb.id ? "one" : pick.ddb.reason) : "-" });
  }
  if ( fails.length ) { unsafe.push({ ident, fails }); continue; }
  table[ident] = Object.fromEntries(Object.entries(roles).sort(([a], [b]) => a.localeCompare(b)));
}

/* ---- the whole fallback, played on the DDB Importer fixtures (what an importer brings): which ids it lands on ---- */
const onFixtures = Object.entries(table).filter(([ident]) => ddb[ident]).map(([ident, roles]) => {
  const fixtureItem = ddb[ident];
  const sh = fixtureShape(fixtureItem);
  const ids = new Set([...sh.activities.map(a => a.id), ...sh.effects.map(e => e.id)]);
  const { roles: lines } = applyRoles({ ...SHIPPED[ident], roles }, id => ids.has(id), selector => locateSelector(selector, sh));
  return { ident, lines };
});

/* ---- the proof ---- */
for ( const p of proofs ) {
  console.log(`${p.ident}  ${p.id} → ${p.selector}  [${p.by}${p.raw ? "" : ", with dataFixes only"}; DDB: ${p.ddb}]  holds on ${p.carriers.join(", ")}`);
}
console.log(`\n${Object.keys(table).length} identifiers with fallbacks (${proofs.filter(p => table[p.ident]).length} ids; ` +
  `${proofs.filter(p => table[p.ident] && (p.by === "name")).length} by name, ${proofs.filter(p => table[p.ident] && !p.raw).length} with dataFixes only)`);
for ( const { ident, lines } of onFixtures ) console.log(`DDB fixture ${ident}: ${lines.map(l => `${l.id} ${l.via}${l.to && (l.to !== l.id) ? ` → ${l.to}` : ""}${l.reason ? ` (${l.reason})` : ""}`).join("; ")}`);
if ( unsafe.length ) console.log(`no safe fallback, ids kept alone (${unsafe.length}): ${unsafe.map(u => `${u.ident} (${u.fails.join(", ")})`).join("; ")}`);

if ( check ) {
  // Every shipped fallback must still be what this run proves; an entry that lost one (or gained an id) is a failure.
  const wrong = Object.keys(ROLES).filter(ident => JSON.stringify(ROLES[ident]) !== JSON.stringify(table[ident] ?? null));
  if ( wrong.length ) { console.error(`\nshipped fallbacks that no longer hold: ${wrong.join(", ")}`); process.exit(1); }
  console.log("\nevery shipped fallback holds");
}
if ( write ) {
  const kept = Object.fromEntries(Object.entries(ROLES).filter(([ident]) => {
    const list = copies.get(ident) ?? [];
    return !list.length || (familyOf(list) !== family);
  }));
  const all = Object.fromEntries(Object.entries({ ...kept, ...table }).sort(([a], [b]) => a.localeCompare(b)));
  const file = new URL("../module/scripts/content/roles.mjs", import.meta.url);
  const head = readFileSync(file, "utf8").split("export const ROLES")[0];
  const body = Object.entries(all).map(([ident, roles]) => `  ${JSON.stringify(ident)}: { ${Object.entries(roles).map(([id, sel]) => `${JSON.stringify(id)}: ${JSON.stringify(sel)}`).join(", ")} }`);
  writeFileSync(file, `${head}export const ROLES = Object.freeze({\n${body.join(",\n")}\n});\n`);
  console.log(`\nwritten: ${Object.keys(all).length} identifiers in module/scripts/content/roles.mjs`);
}
