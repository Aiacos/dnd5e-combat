/**
 * §729: the before/after guard of the world diagnostic. A summary of what a sheet (or a world item) must never lose unannounced,
 * and the losses between two summaries. Pure: the runtime reads the document and its derived values (runtime/diagnostic/guard.mjs).
 *
 * Only losses count: what goes down, disappears or is unset. What a repair adds (basic actions, effects, a higher HP max) is never a
 * loss. Derived values that effects move (HP max, ability scores, spell slots max) are held only for a task that does not touch
 * effects (`effects: false`); their stored values always are.
 */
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

/** What an item must keep. Spells a cast activity caches are left out: dnd5e recreates them under other ids. */
export function itemSummary(item) {
  const s = item.system ?? {};
  const isClass = item.type === "class";
  return { id: item._id, name: item.name, type: item.type, levels: isClass ? num(s.levels) : null, hdSpent: isClass ? num(s.hd?.spent) : null,
    quantity: (s.quantity === undefined) ? null : num(s.quantity), equipped: !!s.equipped, attuned: !!s.attuned,
    identified: s.identified !== false, spent: num(s.uses?.spent), advancements: advancementsOf(s.advancement) };
}

const listed = (traits, key) => [...(traits?.[key]?.value ?? [])].map(String);

/**
 * The summary of an actor: its stored data (`toObject()`) and the derived values read after preparation.
 * @param {object} source
 * @param {{ level?: number, hpMax?: number, slots?: object, abilities?: object }} [derived]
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
    currency: Object.fromEntries(Object.entries(sys.currency ?? {}).map(([k, v]) => [k, num(v)])),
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
