/**
 * §729: the before/after guard of the world diagnostic. A summary of what a sheet (or a world item) must never lose unannounced,
 * and the losses between two summaries. Pure: the runtime reads the document and its derived values (runtime/diagnostic/guard.mjs).
 *
 * What goes down, disappears or is unset is a loss. What a repair adds (basic actions, a higher HP max) is not — except a power (§885): an
 * effect newly at work, a resistance, an immunity, a vulnerability, a language or a light the sheet did not have. Those are listed apart
 * (`gainsOf`): the runtime asks the item's own original whether it gives them (runtime/diagnostic/reference.mjs), and refuses the rest.
 * Derived values that effects move (HP max, ability scores, spell slots max) are held only for a task that does not touch
 * effects (`effects: false`); their stored values always are.
 */
import { hasFreeCasts } from "./free-casts.mjs";
import { changeKeys, isAwake, isSensitive, ridersOf } from "./effect-roles.mjs";

const num = v => Number(v) || 0;
const filled = v => (v !== undefined) && (v !== null) && (v !== "") && !((typeof v === "object") && !Object.keys(v).length);

/** The values recorded in an item's advancements: `{ [advancementId]: { title, keys } }`, the keys of a filled value. */
function advancementsOf(advancement) {
  const out = {};
  for ( const a of Object.values(advancement ?? {}) ) {
    const value = a?.value ?? {};
    const keys = Object.keys(value).filter(k => filled(value[k]));
    if ( keys.length ) out[a._id] = { title: a.title || a.type || "?", keys };
  }
  return out;
}

/** The effects at work on this document by themselves: `[{ id, name, keys }]`, `keys` the changes ("key|value"). */
function passivesOf(data) {
  const asleep = ridersOf(data).effect;
  return (data.effects ?? []).filter(e => isAwake(e) && !asleep.has(e._id)).map(e => ({ id: e._id, name: e.name, keys: changeKeys(e) }));
}

const coinsOf = currency => Object.fromEntries(Object.entries(currency ?? {}).map(([k, v]) => [k, num(v)]));

/** What an item must keep. Spells a cast activity caches are left out: dnd5e recreates them under other ids. */
export function itemSummary(item) {
  const s = item.system ?? {};
  const isClass = item.type === "class";
  return { id: item._id, name: item.name, type: item.type, levels: isClass ? num(s.levels) : null, hdSpent: isClass ? num(s.hd?.spent) : null,
    quantity: (s.quantity === undefined) ? null : num(s.quantity), equipped: !!s.equipped, attuned: !!s.attuned,
    identified: s.identified !== false, spent: num(s.uses?.spent), advancements: advancementsOf(s.advancement),
    currency: coinsOf(s.currency), container: s.container ?? null, prepared: (item.type === "spell") ? num(s.prepared) : 0, freeCasts: hasFreeCasts(item),
    passives: passivesOf(item) };
}

/** What a creature never gains from a repair, as stored on its sheet. */
const GAINED_TRAITS = ["dr", "di", "dv", "ci", "languages"];

const listed = (traits, key) => [...(traits?.[key]?.value ?? [])].map(String);

/**
 * The summary of an actor: its stored data (`toObject()`) and the derived values read after preparation.
 * @param {object} source
 * @param {{ level?: number, hpMax?: number, slots?: object, abilities?: object, applied?: string[] }} [derived]
 *   `applied`: the sensitive changes of the effects at work on the creature now, each a JSON text `[item id or "", effect id, key, value]`.
 */
export function actorSummary(source, derived={}) {
  const sys = source.system ?? {};
  const proficient = Object.fromEntries([...Object.entries(sys.skills ?? {}).map(([k, v]) => [`skills.${k}`, num(v?.value)]),
    ...Object.entries(sys.tools ?? {}).map(([k, v]) => [`tools.${k}`, num(v?.value)])].filter(([, v]) => v > 0));
  return { kind: "Actor", name: source.name, ownership: { ...(source.ownership ?? {}) }, folder: source.folder ?? null,
    level: num(derived.level), hpMax: num(derived.hpMax), hpOverride: sys.attributes?.hp?.max ?? null,
    slots: { ...(derived.slots ?? {}) }, abilities: { ...(derived.abilities ?? {}) },
    scores: Object.fromEntries(Object.entries(sys.abilities ?? {}).map(([k, v]) => [k, num(v?.value)])), proficient,
    traits: Object.fromEntries(["languages", "weaponProf", "armorProf"].map(k => [k, listed(sys.traits, k)])),
    gained: Object.fromEntries(GAINED_TRAITS.map(k => [k, listed(sys.traits, k)])), applied: [...(derived.applied ?? [])],
    passives: (source.effects ?? []).filter(e => e.disabled !== true).map(e => ({ id: e._id, name: e.name, keys: changeKeys(e) })),
    currency: coinsOf(sys.currency),
    favorites: (sys.favorites ?? []).map(f => f?.id).filter(Boolean),
    items: (source.items ?? []).filter(i => !i.flags?.dnd5e?.cachedFor).map(itemSummary) };
}

/** The summary of a world item: the item itself, plus its folder and ownership. */
export function worldItemSummary(source) {
  return { kind: "Item", name: source.name, ownership: { ...(source.ownership ?? {}) }, folder: source.folder ?? null,
    items: [itemSummary(source)] };
}

/** The access level a user has on a document: their own, else the default. */
const accessOf = (ownership, user) => num(ownership?.[user] ?? ((user === "default") ? 0 : ownership?.default));

/** Losses of one item still there: `push(kind, what, before, after)`. */
function itemLosses(old, now, push) {
  const n = old.name;
  if ( now.type !== old.type ) push("type", n, old.type, now.type);
  if ( (old.levels !== null) && (num(now.levels) < old.levels) ) push("levels", n, old.levels, now.levels);
  if ( (old.hdSpent !== null) && (num(now.hdSpent) > old.hdSpent) ) push("hdSpent", n, old.hdSpent, now.hdSpent);
  if ( (old.quantity !== null) && (num(now.quantity) < old.quantity) ) push("quantity", n, old.quantity, now.quantity);
  for ( const state of ["equipped", "attuned", "identified"] ) if ( old[state] && !now[state] ) push(state, n);
  if ( now.spent > old.spent ) push("spent", n, old.spent, now.spent);
  if ( now.prepared < old.prepared ) push("prepared", n);
  if ( old.freeCasts && !now.freeCasts ) push("freeCasts", n);
  for ( const [k, v] of Object.entries(old.currency ?? {}) ) if ( num(now.currency?.[k]) < v ) push("coins", `${n}|${k}`, v, num(now.currency?.[k]));
  if ( old.container && (now.container !== old.container) ) push("container", n);
  for ( const [id, adv] of Object.entries(old.advancements) ) {
    if ( adv.keys.some(k => !(now.advancements[id]?.keys ?? []).includes(k)) ) push("advancement", n, adv.title);
  }
}

/**
 * What `after` lost from `before` that the task did not announce: `[{ kind, what, before?, after? }]`, empty when nothing.
 * @param {object} before  a summary
 * @param {object|null} after  a summary, null when the root is gone
 * @param {{ removes?: string[], effects?: boolean }} [declared]  items the task removes; whether it touches effects
 */
export function lossesOf(before, after, { removes=[], effects=false }={}) {
  const out = [];
  const push = (kind, what, b, a) => out.push({ kind, what, ...(b === undefined ? {} : { before: b }), ...(a === undefined ? {} : { after: a }) });
  if ( !after ) return [{ kind: "gone", what: before.name }];
  const down = (kind, what, b, a) => { if ( num(a) < num(b) ) push(kind, what, b, a); };
  for ( const user of Object.keys(before.ownership ?? {}) ) down("ownership", user, accessOf(before.ownership, user), accessOf(after.ownership, user));
  if ( before.folder && (after.folder !== before.folder) ) push("folder", before.name);
  const removed = new Set(removes);
  const now = new Map((after.items ?? []).map(i => [i.id, i]));
  for ( const old of before.items ?? [] ) {
    if ( !now.has(old.id) ) { if ( !removed.has(old.id) ) push("missing", old.name); continue; }
    itemLosses(old, now.get(old.id), push);
  }
  if ( before.kind !== "Actor" ) return out;
  down("level", "", before.level, after.level);
  if ( before.hpOverride !== null ) down("hpMax", "", before.hpOverride, after.hpOverride);
  for ( const [k, v] of Object.entries(before.scores) ) down("ability", k, v, after.scores?.[k]);
  for ( const [k, v] of Object.entries(before.proficient) ) down("proficiency", k, v, after.proficient?.[k]);
  for ( const [k, list] of Object.entries(before.traits) ) for ( const v of list ) if ( !after.traits?.[k]?.includes(v) ) push("trait", k, v);
  for ( const [k, v] of Object.entries(before.currency) ) down("currency", k, v, after.currency?.[k]);
  // A favourite of an item removed (announced) or already reported missing is not a loss of its own.
  const gone = id => { const item = String(id).split(".")[2]; return removed.has(item) || (!!item && !now.has(item)); };
  for ( const f of before.favorites ) if ( !after.favorites.includes(f) && !gone(f) ) push("favorite", f);
  if ( !effects ) {
    down("hpMax", "", before.hpMax, after.hpMax);
    for ( const [k, v] of Object.entries(before.abilities) ) down("ability", k, v, after.abilities?.[k]);
    for ( const [k, v] of Object.entries(before.slots) ) down("slots", k, v, after.slots?.[k]);
  }
  return out;
}

/**
 * §885: the powers `after` has that `before` had not: `[{ kind, what, item?, effect?, keys? }]`.
 *  - `effect`: an effect newly at work by itself, on an item (`item`: its id) or on the creature, or one that changes something more;
 *  - `applied`: an effect that was there without being at work (item not worn, not attuned…) and now gives something sensitive;
 *  - `stored`: a resistance, immunity, vulnerability or language written on the sheet itself.
 * @param {object} before  a summary
 * @param {object|null} after  a summary
 */
export function gainsOf(before, after) {
  const out = [];
  if ( !before || !after ) return out;
  const awake = new Set();
  const compare = (now, old, item) => {
    // Each change counts as many times as it was at work: the same power under another id (an item replaced) is not a gain, the same
    // bonus twice is one. The effects that were there first.
    const left = new Map();
    for ( const k of (old ?? []).flatMap(e => e.keys) ) left.set(k, (left.get(k) ?? 0) + 1);
    const take = k => { const n = left.get(k) ?? 0; if ( n ) left.set(k, n - 1); return n > 0; };
    const ids = new Set((old ?? []).map(e => e.id));
    for ( const e of [...(now ?? [])].sort((a, b) => ids.has(b.id) - ids.has(a.id)) ) {
      const keys = e.keys.filter(k => !take(k));
      if ( !keys.length && (e.keys.length || ids.has(e.id)) ) continue;
      if ( !item && !keys.some(k => isSensitive(k.split("|")[0])) ) continue;   // on the creature itself: a spell cast meanwhile is not ours to undo
      awake.add(`${item?.id ?? ""}|${e.id}`);
      out.push({ kind: "effect", what: item ? `${item.name} (${e.name})` : e.name, item: item?.id ?? null, effect: e.id, keys });
    }
  };
  const were = new Map((before.items ?? []).map(i => [i.id, i]));
  for ( const item of after.items ?? [] ) compare(item.passives, were.get(item.id)?.passives, item);
  if ( before.kind !== "Actor" ) return out;
  compare(after.passives, before.passives, null);
  const applied = new Set(before.applied);
  for ( const line of after.applied ) {
    const [item, effect, key, value] = JSON.parse(line);
    if ( applied.has(line) || !isSensitive(key) || awake.has(`${item}|${effect}`) ) continue;
    // The same change was at work through another effect of the same item (an item replaced): not a gain.
    if ( before.applied.some(l => { const [i, , k, v] = JSON.parse(l); return (i === item) && (k === key) && (v === value); }) ) continue;
    out.push({ kind: "applied", what: `${key} ${value}`, item: item || null, effect });
  }
  for ( const [k, list] of Object.entries(after.gained) ) for ( const v of list ) if ( !before.gained[k].includes(v) ) out.push({ kind: "stored", what: `${k} ${v}` });
  return out;
}
