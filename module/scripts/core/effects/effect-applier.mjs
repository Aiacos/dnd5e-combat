/**
 * §628 — The GM's effect applier (user's request, 2026-12-04): what is decided without Foundry.
 *
 * The applier lists every active effect the world can show — the statuses of `CONFIG.statusEffects`, the effects embedded in the
 * items of the Item compendiums, the effects of the ActiveEffect compendiums and those of the world's items — as plain rows, built
 * from compendium INDEXES (no document is loaded to list them). A row is searched by its own name and by its item's name, picked,
 * given a duration, and copied onto the actors of the chosen tokens.
 *
 * A copied effect is "bare": its changes, statuses, icon and duration, with NO origin item. The engine's rules that an item
 * declares (damage on each turn, repeated save, ends when…) are read through an effect's origin item: they do not follow a bare
 * effect, by design — there is no caster, no DC, no cast level. The window says so before applying.
 */

/** The kinds a row can be of — also the filter chips of the window, in this order. */
export const ROW_KINDS = Object.freeze(["status", "spell", "feat", "equipment", "creature", "world", "other"]);

/** dnd5e item types gathered under each kind (anything else: "other"). */
const ITEM_KINDS = Object.freeze({
  spell: "spell", feat: "feat", weapon: "equipment", equipment: "equipment", consumable: "equipment", tool: "equipment",
  loot: "equipment", container: "equipment"
});

/** The kind of an effect carried by an item of this dnd5e type. */
export const kindOfItemType = type => ITEM_KINDS[type] ?? "other";

/** A text made comparable: lower case, no accent, no doubled space. */
export function searchable(text) {
  return String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const durationOf = d => ({
  value: Number.isFinite(d?.value) ? d.value : null,
  units: (typeof d?.units === "string") && d.units ? d.units : null,
  expiry: (typeof d?.expiry === "string") && d.expiry ? d.expiry : null
});

function effectRow(effect, extra) {
  if ( !effect?._id || !effect.name ) return null;
  return {
    name: String(effect.name), img: String(effect.img ?? ""), type: effect.type ?? "base", transfer: effect.transfer === true,
    statuses: Array.isArray(effect.statuses) ? effect.statuses.filter(s => typeof s === "string") : [],
    duration: durationOf(effect.duration), status: null, ...extra
  };
}

/**
 * The rows of one compendium, from its index entries.
 * @param {object} pack
 * @param {string} pack.id                  the collection id ("dnd5e.spells24")
 * @param {"Item"|"ActiveEffect"} pack.type
 * @param {string} [pack.label]             the compendium's title
 * @param {string} [pack.source]            the title of the package that brings it
 * @param {object[]} entries                index entries: an Item entry carries `effects: [{ _id, name, img, type, transfer, statuses,
 *                                          duration }]`; an ActiveEffect entry is the effect itself
 * @returns {object[]}
 */
export function rowsFromIndex(pack, entries) {
  const out = [];
  const where = { pack: pack.id, packLabel: pack.label ?? pack.id, source: pack.source ?? "" };
  for ( const entry of entries ?? [] ) {
    if ( !entry?._id ) continue;
    if ( pack.type === "ActiveEffect" ) {
      const uuid = `Compendium.${pack.id}.ActiveEffect.${entry._id}`;
      const row = effectRow(entry, { key: uuid, uuid, kind: "other", itemName: null, itemType: null, ...where });
      if ( row ) out.push(row);
      continue;
    }
    for ( const effect of Array.isArray(entry.effects) ? entry.effects : [] ) {
      const uuid = `Compendium.${pack.id}.Item.${entry._id}.ActiveEffect.${effect?._id}`;
      const row = effectRow(effect, { key: uuid, uuid, kind: kindOfItemType(entry.type), itemName: String(entry.name ?? ""),
        itemType: entry.type ?? null, ...where });
      if ( row ) out.push(row);
    }
  }
  return out;
}

/**
 * The rows of one Actor compendium (a bestiary), from its index entries: the effects of each creature's items, and the creature's
 * own. Kind `creature`: the window lists them only when the GM asks for the bestiaries.
 * @param {{ id: string, label?: string, source?: string }} pack
 * @param {object[]} entries   index entries: `{ _id, name, effects: [effect], items: [{ _id, name, type, effects: [effect] }] }`
 * @returns {object[]}
 */
export function rowsFromActorIndex(pack, entries) {
  const out = [];
  const where = { pack: pack.id, packLabel: pack.label ?? pack.id, source: pack.source ?? "", kind: "creature" };
  for ( const entry of entries ?? [] ) {
    if ( !entry?._id ) continue;
    const actor = `Compendium.${pack.id}.Actor.${entry._id}`;
    const actorName = String(entry.name ?? "");
    for ( const effect of Array.isArray(entry.effects) ? entry.effects : [] ) {
      const uuid = `${actor}.ActiveEffect.${effect?._id}`;
      const row = effectRow(effect, { key: uuid, uuid, itemName: null, itemType: null, actorName, ...where });
      if ( row ) out.push(row);
    }
    for ( const item of Array.isArray(entry.items) ? entry.items : [] ) {
      if ( !item?._id ) continue;
      for ( const effect of Array.isArray(item.effects) ? item.effects : [] ) {
        const uuid = `${actor}.Item.${item._id}.ActiveEffect.${effect?._id}`;
        const row = effectRow(effect, { key: uuid, uuid, itemName: String(item.name ?? ""), itemType: item.type ?? null, actorName, ...where });
        if ( row ) out.push(row);
      }
    }
  }
  return out;
}

/** Is this the key of a bestiary row (an effect inside an Actor compendium)? */
export const isCreatureKey = key => /^Compendium\.[^.]+\.[^.]+\.Actor\./.test(String(key ?? ""));

/**
 * The rows of the world's own items.
 * @param {{ uuid: string, name: string, type: string, effects: object[] }[]} items   each effect with its own `uuid`
 * @param {string} [label]   how the world is named in the source column
 */
export function rowsFromWorldItems(items, label="") {
  const out = [];
  for ( const item of items ?? [] ) {
    for ( const effect of item.effects ?? [] ) {
      const row = effectRow(effect, { key: effect.uuid, uuid: effect.uuid, kind: "world", itemName: String(item.name ?? ""),
        itemType: item.type ?? null, pack: null, packLabel: label, source: label });
      if ( row && effect.uuid ) out.push(row);
    }
  }
  return out;
}

/**
 * The rows of the statuses (`eligibleStatuses()` of core/effects/quick-conditions.mjs, names already translated).
 * @param {{ id: string, name: string, img: string }[]} statuses
 */
export function rowsFromStatuses(statuses) {
  return (statuses ?? []).map(s => ({
    key: `status:${s.id}`, uuid: null, status: s.id, kind: "status", name: String(s.name), img: String(s.img ?? ""), type: "status",
    transfer: false, statuses: [s.id], duration: durationOf(null), itemName: null, itemType: null, pack: null, packLabel: "", source: ""
  }));
}

/** Can this row be applied to a creature? An enchantment goes on an item: never. */
export const isApplicable = row => !!row && (row.type !== "enchantment");

/**
 * The rows the window shows, in order: enchantments never, passive effects of an item (`transfer`) only when asked, the kind when
 * one is chosen, then the words of the query — each must be in the effect's name or in its item's name. Sorted: a name that starts
 * with the query first, then by name, then by item.
 * @param {object[]} rows
 * @param {object} [filter]
 * @param {string} [filter.query]
 * @param {string|null} [filter.kind]     one of `ROW_KINDS`, or null: all
 * @param {boolean} [filter.passive]      also the passive effects of items
 * @param {number} [filter.limit]         how many rows at most
 * @param {string} [filter.lang]          the locale of the sort
 * @returns {{ rows: object[], total: number }}  `total`: how many matched before the limit
 */
export function filterRows(rows, { query="", kind=null, passive=false, limit=150, lang=undefined, favourites=[], creatures=false }={}) {
  const starred = new Set(favourites ?? []);
  const words = searchable(query).split(" ").filter(Boolean);
  const first = words[0] ?? "";
  const found = [];
  for ( const row of rows ?? [] ) {
    if ( !isApplicable(row) ) continue;
    if ( row.transfer && !passive ) continue;
    if ( (row.kind === "creature") && !creatures ) continue;
    if ( kind && (row.kind !== kind) ) continue;
    const name = searchable(row.name);
    const hay = [name, row.itemName ? searchable(row.itemName) : "", row.actorName ? searchable(row.actorName) : ""].join(" ");
    if ( !words.every(w => hay.includes(w)) ) continue;
    found.push({ row, starts: first && name.startsWith(first) ? 0 : 1, star: starred.has(row.key) ? 0 : 1 });
  }
  found.sort((a, b) => (a.star - b.star) || (a.starts - b.starts) || a.row.name.localeCompare(b.row.name, lang)
    || String(a.row.itemName ?? "").localeCompare(String(b.row.itemName ?? ""), lang)
    || String(a.row.actorName ?? "").localeCompare(String(b.row.actorName ?? ""), lang) || String(a.row.key).localeCompare(String(b.row.key)));
  return { rows: found.slice(0, Math.max(0, limit)).map(f => f.row), total: found.length };
}

/**
 * What the GM is told before applying, as codes: `passive` (an item's passive effect, applied without its item), `marker` (the
 * effect changes nothing by itself: no change, no status), `bare` (an item's effect: the automations of its item do not follow).
 * @param {object} row
 * @param {{ changes?: number }|null} [loaded]   what the loaded effect says (`changes`: how many changes it has); null: not loaded yet
 * @returns {string[]}
 */
export function warningsOf(row, loaded=null) {
  const out = [];
  if ( !row || row.status ) return out;
  if ( row.transfer ) out.push("passive");
  if ( loaded && !loaded.changes && !row.statuses.length ) out.push("marker");
  if ( row.itemName || row.actorName ) out.push("bare");
  return out;
}

/* -------------------------------------------- */
/*  Durations                                   */
/* -------------------------------------------- */

/**
 * The durations offered, in order. `own`: the effect's own. `targetEnd` / `targetStart`: until the end / start of the bearer's next
 * turn (dnd5e's pseudo expiries, dnd5e.mjs `PSEUDO_EXPIRIES`). `combatEnd`: Foundry's event. `shortRest` / `longRest`: dnd5e's
 * rest expiries. `permanent`: until removed. `custom`: a value, a unit and when it ends.
 * The core's unit "turns" is never offered: it counts the turns of ANY combatant (§77).
 */
export const DURATION_PRESETS = Object.freeze(["own", "targetEnd", "targetStart", "round", "minute", "tenMinutes", "hour", "eightHours",
  "day", "combatEnd", "shortRest", "longRest", "permanent", "custom"]);

/** The units and ends a custom duration may have. */
export const CUSTOM_UNITS = Object.freeze(["rounds", "minutes", "hours", "days"]);
export const CUSTOM_EXPIRIES = Object.freeze(["turnStart", "turnEnd"]);

const TIMED = Object.freeze({
  round: { value: 1, units: "rounds" }, minute: { value: 1, units: "minutes" }, tenMinutes: { value: 10, units: "minutes" },
  hour: { value: 1, units: "hours" }, eightHours: { value: 8, units: "hours" }, day: { value: 1, units: "days" }
});
const EVENTS = Object.freeze({ targetEnd: "targetEnd", targetStart: "targetStart", combatEnd: "combatEnd", shortRest: "shortRest",
  longRest: "longRest" });

/**
 * The `duration` data of a preset, or null for the effect's own (nothing is written). A timed duration ends at a turn start, the
 * core's default; an event has no value.
 * @param {string} preset
 * @param {{ value?: number|string, units?: string, expiry?: string }} [custom]
 * @returns {{ value: number|null, units: string, expiry: string|null, expired: false }|null}
 */
export function durationData(preset, custom={}) {
  if ( preset in TIMED ) return { ...TIMED[preset], expiry: "turnStart", expired: false };
  if ( preset in EVENTS ) return { value: null, units: "seconds", expiry: EVENTS[preset], expired: false };
  if ( preset === "permanent" ) return { value: null, units: "seconds", expiry: null, expired: false };
  if ( preset === "custom" ) {
    const value = Math.floor(Number(custom?.value));
    if ( !Number.isFinite(value) || (value < 1) ) return null;
    const units = CUSTOM_UNITS.includes(custom?.units) ? custom.units : "rounds";
    const expiry = CUSTOM_EXPIRIES.includes(custom?.expiry) ? custom.expiry : "turnStart";
    return { value, units, expiry, expired: false };
  }
  return null;
}

/** Is this custom duration one that can be written? */
export const validCustom = custom => durationData("custom", custom) !== null;

/**
 * How a stored duration reads, as `{ kind, value?, units?, expiry? }`: `none` (no duration), `event` (ends at `expiry`, no
 * value) or `timed` (`value` `units`). The window turns it into words.
 */
export function durationSummary(duration) {
  const d = durationOf(duration);
  if ( d.value !== null ) return { kind: "timed", value: d.value, units: d.units ?? "seconds", expiry: d.expiry };
  if ( d.expiry ) return { kind: "event", expiry: d.expiry };
  return { kind: "none" };
}

/* -------------------------------------------- */
/*  The copy                                    */
/* -------------------------------------------- */

/**
 * The creation data of a bare copy of an effect: enabled, not a passive transfer, no origin, the chosen duration, and the mark of
 * the applier under `flags[scope].applied` (`{ from, item }`) — what tells a hand-applied effect from one a real cast placed.
 * `_stats.compendiumSource` / `duplicateSource` keep where it comes from, as dnd5e's own application does.
 * @param {object} source                 the effect's data (`toObject()`)
 * @param {object} options
 * @param {string} options.scope          the module id the mark is written under
 * @param {string} options.uuid           the uuid of the source effect
 * @param {string|null} [options.item]    the name of its item
 * @param {object|null} [options.duration]  `durationData()`; null: the effect's own
 * @returns {object}
 */
export function bareCopy(source, { scope, uuid, item=null, duration=null }) {
  const { _id, folder, sort, origin, start, ...data } = structuredClone(source ?? {});
  data.disabled = false;
  data.transfer = false;
  data.origin = null;
  if ( data.system && ("origin" in data.system) ) delete data.system.origin;
  if ( duration ) data.duration = { ...duration };
  else if ( data.duration ) data.duration = { ...data.duration, expired: false };
  const kept = { ...(data.flags ?? {}) };
  if ( kept.dnd5e ) {
    // What tied the source to a cast (the caster's concentration, a rider's parent) does not follow a bare copy.
    const { dependentOn, ...dnd5e } = kept.dnd5e;
    kept.dnd5e = dnd5e;
  }
  data.flags = { ...kept, [scope]: { ...(kept[scope] ?? {}), applied: { from: uuid, item } } };
  const key = String(uuid).startsWith("Compendium.") ? "compendiumSource" : "duplicateSource";
  data._stats = { [key]: uuid };
  return data;
}

/** Was this effect (its data or document) placed by the applier from `uuid` (absent: from anything)? */
export function isAppliedCopy(effect, scope, uuid=undefined) {
  const mark = effect?.flags?.[scope]?.applied;
  if ( !mark?.from ) return false;
  return (uuid === undefined) || (mark.from === uuid);
}

/**
 * The actors a list of tokens stands for, each once: two tokens linked to the same actor give it once; an unlinked token gives
 * its own actor.
 * @param {{ token: string, actor: string|null }[]} tokens   token uuid and its actor's uuid
 * @returns {{ token: string, actor: string }[]}  the first token of each actor
 */
export function distinctActors(tokens) {
  const seen = new Set();
  const out = [];
  for ( const t of tokens ?? [] ) {
    if ( !t?.actor || seen.has(t.actor) ) continue;
    seen.add(t.actor);
    out.push({ token: t.token, actor: t.actor });
  }
  return out;
}

/**
 * Who receives the effect: everybody, or — unless forced — those who are not immune to one of its statuses.
 * @param {{ actor: string, immune: string[] }[]} targets   per actor, the statuses of the effect it is immune to
 * @param {boolean} forced
 * @returns {{ apply: string[], skipped: string[] }}  actor uuids
 */
export function recipients(targets, forced=false) {
  const apply = [];
  const skipped = [];
  for ( const t of targets ?? [] ) ((t.immune?.length && !forced) ? skipped : apply).push(t.actor);
  return { apply, skipped };
}

/* ---------- Favourites and recents (lot 2) ---------- */

/** How many recently applied rows are remembered. */
export const RECENT_MAX = 8;

/** The key of a status row, as favourites and recents name it. */
export const statusKey = id => `status:${id}`;

/** What is remembered of a row: its key, and enough to show it when its source is gone (a disabled book): name, icon, item. */
export const memoOf = row => ({ key: String(row.key), name: String(row.name ?? ""), img: String(row.img ?? ""), itemName: row.itemName ?? null });

/** A stored list of remembered rows made safe: entries with a key, no duplicate, order kept, `max` at most. */
export function cleanMemos(list, max=Infinity) {
  const out = [];
  for ( const entry of Array.isArray(list) ? list : [] ) {
    if ( !entry || (typeof entry.key !== "string") || !entry.key || out.some(e => e.key === entry.key) ) continue;
    out.push(memoOf(entry));
    if ( out.length >= max ) break;
  }
  return out;
}

/**
 * The effect favourites after adding or removing a row (`on` absent: the opposite of what it is). A new favourite goes last.
 * Statuses are not kept here: their favourites are the quick-conditions drawer's.
 * @returns {object[]}  a new list
 */
export function toggleEffectFavourite(list, row, on=undefined) {
  const current = cleanMemos(list);
  if ( !row?.key || row.status ) return current;
  const has = current.some(e => e.key === row.key);
  const wanted = (on === undefined) ? !has : !!on;
  if ( wanted === has ) return current;
  return wanted ? [...current, memoOf(row)] : current.filter(e => e.key !== row.key);
}

/** The recents after applying a row: it comes first, once, `RECENT_MAX` at most. */
export function pushRecent(list, row, max=RECENT_MAX) {
  if ( !row?.key ) return cleanMemos(list, max);
  return cleanMemos([memoOf(row), ...cleanMemos(list).filter(e => e.key !== row.key)], max);
}

/**
 * What the window shows before the GM types anything: the favourites (the drawer's favourite statuses, then the favourite
 * effects), then the recently applied rows that are not favourites. A remembered effect whose source is not in the index (its
 * compendium is disabled) is shown from what was remembered, `missing: true`; a remembered status that no longer exists is left out,
 * and so is a missing recent.
 * @param {object[]} rows                      every row of the index
 * @param {object} memory
 * @param {string[]} [memory.statuses]         the favourite status ids
 * @param {object[]} [memory.effects]          the favourite effects (memos)
 * @param {object[]} [memory.recents]          the recently applied rows (memos)
 * @returns {{ favourites: object[], recents: object[], keys: string[] }}  `keys`: every favourite key
 */
export function openingRows(rows, { statuses=[], effects=[], recents=[] }={}) {
  const byKey = new Map((rows ?? []).map(row => [row.key, row]));
  const favourites = [];
  for ( const id of statuses ?? [] ) { const row = byKey.get(statusKey(id)); if ( row ) favourites.push(row); }
  for ( const memo of cleanMemos(effects) ) {
    const row = byKey.get(memo.key);
    if ( row && !isApplicable(row) ) continue;
    favourites.push(row ?? { ...memo, missing: true });
  }
  const keys = favourites.map(row => row.key);
  const recent = cleanMemos(recents, RECENT_MAX).map(memo => byKey.get(memo.key)).filter(row => row && isApplicable(row) && !keys.includes(row.key));
  return { favourites, recents: recent, keys };
}
