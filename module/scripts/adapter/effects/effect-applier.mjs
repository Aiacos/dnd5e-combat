/**
 * §628 — The GM's effect applier: what is read from Foundry and dnd5e.
 *
 * The list of effects is an index kept in memory for the session, on the GM's client only, built the first time the window asks
 * for it: one `getIndex` per compendium with the embedded effects asked as index fields (measured on 2026-12-04, Foundry 14.371:
 * 41 Item compendiums, 2 669 effects, half a second — against ten seconds and hundreds of megabytes to load the documents).
 * Nothing of a compendium is stored anywhere: an effect's document is read when the GM applies it.
 */
import { MODULE_ID } from "../../constants.mjs";
import { eligibleStatuses } from "../../core/effects/quick-conditions.mjs";
import { bareCopy, rowsFromActorIndex, rowsFromIndex, rowsFromStatuses, rowsFromWorldItems } from "../../core/effects/effect-applier.mjs";
import { logQuiet } from "../../quiet.mjs";

/** The index fields that describe an embedded effect (client/documents/collections/compendium-collection.mjs `getIndex`). */
const EFFECT_FIELDS = ["name", "img", "type", "transfer", "statuses", "duration"];

let cache = null;      // { rows, at }
let building = null;   // the promise of the index being built
let creatureCache = null;      // the same for the bestiaries, read only when the GM asks for them
let creatureBuilding = null;

/** The title of the package a compendium comes from. */
function sourceOf(pack) {
  const { packageType, packageName } = pack.metadata ?? {};
  if ( packageType === "world" ) return game.world?.title ?? "";
  if ( packageType === "system" ) return game.system?.title ?? "";
  return game.modules.get(packageName)?.title ?? packageName ?? "";
}

/** The rows of one compendium, or none when it cannot be read (a broken compendium must not empty the whole list). */
async function rowsOfPack(pack) {
  const meta = { id: pack.collection, type: pack.documentName, label: pack.title ?? pack.metadata?.label ?? pack.collection, source: sourceOf(pack) };
  try {
    if ( pack.documentName === "ActiveEffect" ) {
      const index = await pack.getIndex({ fields: EFFECT_FIELDS.filter(f => !["name", "img", "type"].includes(f)) });
      return rowsFromIndex(meta, Array.from(index));
    }
    const index = await pack.getIndex({ fields: EFFECT_FIELDS.map(f => `effects.${f}`) });
    let entries = Array.from(index, e => ({ _id: e._id, name: e.name, type: e.type, effects: e.effects ?? [] }));
    // A server that does not project the dotted fields of an embedded collection: the whole collection asked as one field gives
    // name, icon and type; what is missing (transfer, duration) is then read when the effect is picked.
    if ( entries.some(e => e.effects.some(x => x && !x.name)) ) {
      const whole = await pack.getIndex({ fields: ["effects"] });
      entries = Array.from(whole, e => ({ _id: e._id, name: e.name, type: e.type, effects: e.effects ?? [] }));
    }
    return rowsFromIndex(meta, entries);
  } catch(err) {
    console.warn(`${MODULE_ID} | effect applier: compendium ${pack.collection} not indexed`, err);
    return [];
  }
}

/**
 * The rows of one bestiary (measured on 2026-12-04, Foundry 14.371: the effects of the actors' items come through the index too —
 * 16 Actor compendiums, 5 858 effects, 0.8 s; 2 481 = 2 481 against the documents of one of them).
 */
async function rowsOfActorPack(pack) {
  const meta = { id: pack.collection, label: pack.title ?? pack.metadata?.label ?? pack.collection, source: sourceOf(pack) };
  try {
    const index = await pack.getIndex({ fields: [...EFFECT_FIELDS.map(f => `effects.${f}`), ...EFFECT_FIELDS.map(f => `items.effects.${f}`), "items.name", "items.type"] });
    return rowsFromActorIndex(meta, Array.from(index, e => ({ _id: e._id, name: e.name, effects: e.effects ?? [], items: e.items ?? [] })));
  } catch(err) {
    console.warn(`${MODULE_ID} | effect applier: bestiary ${pack.collection} not indexed`, err);
    return [];
  }
}

/** The rows of the statuses, read at each call: a module may declare one while the world runs. */
export function statusRows() {
  const statuses = eligibleStatuses(CONFIG.statusEffects).map(s => ({ ...s, name: game.i18n.localize(s.name) }));
  return rowsFromStatuses(statuses);
}

function worldRows() {
  const items = Array.from(game.items ?? [], item => ({ uuid: item.uuid, name: item.name, type: item.type,
    effects: Array.from(item.effects, e => ({ _id: e.id, uuid: e.uuid, name: e.name, img: e.img, type: e.type, transfer: e.transfer,
      statuses: Array.from(e.statuses ?? []), duration: e._source?.duration ?? {} })) }));
  return rowsFromWorldItems(items, game.world?.title ?? "");
}

/**
 * Every row the applier can offer: statuses (fresh), then the effects of the world's items and of the Item and ActiveEffect
 * compendiums (from the session's index). `{ refresh: true }` rebuilds the index. `{ creatures: true }`: the effects of the Actor
 * compendiums (the bestiaries) too, last, from their own index.
 * @returns {Promise<{ rows: object[], packs: number, ms: number, at: number, creatures: { rows: number, packs: number, ms: number }|null }>}
 */
export async function effectRows({ refresh=false, creatures=false }={}) {
  if ( refresh ) { cache = null; creatureCache = null; }
  if ( creatures && !creatureCache ) {
    creatureBuilding ??= (async () => {
      const started = performance.now();
      const packs = game.packs.filter(p => p.documentName === "Actor");
      const lists = await Promise.all(packs.map(rowsOfActorPack));
      return { rows: lists.flat(), packs: packs.length, ms: Math.round(performance.now() - started) };
    })().finally(() => { creatureBuilding = null; });
    creatureCache = await creatureBuilding;
  }
  if ( !cache ) {
    building ??= (async () => {
      const started = performance.now();
      const packs = game.packs.filter(p => ["Item", "ActiveEffect"].includes(p.documentName));
      const lists = await Promise.all(packs.map(rowsOfPack));
      return { rows: lists.flat(), packs: packs.length, ms: Math.round(performance.now() - started), at: Date.now() };
    })().finally(() => { building = null; });
    cache = await building;
  }
  const beasts = creatures ? creatureCache : null;
  return { ...cache, rows: [...statusRows(), ...worldRows(), ...cache.rows, ...(beasts?.rows ?? [])],
    creatures: beasts ? { rows: beasts.rows.length, packs: beasts.packs, ms: beasts.ms } : null };
}

/** Forgets the index: the next opening rebuilds it (a compendium changed). */
export function forgetEffectIndex() {
  cache = null;
  creatureCache = null;
}

/**
 * The effect of a row, read from its compendium or from the world: `{ data, changes, item }` — the creation data source
 * (`toObject()`), how many changes it has and its item's name — or null when it is gone.
 */
export async function loadRowEffect(row) {
  if ( !row?.uuid ) return null;
  const effect = await fromUuid(row.uuid).catch(logQuiet);
  if ( effect?.documentName !== "ActiveEffect" ) return null;
  const data = effect.toObject();
  const item = (effect.parent?.documentName === "Item") ? effect.parent.name : null;
  return { data, changes: (data.system?.changes ?? data.changes ?? []).length, item };
}

/** The creation data of the bare copy of a row's loaded effect. */
export const copyOf = (row, loaded, duration) => bareCopy(loaded.data, { scope: MODULE_ID, uuid: row.uuid, item: loaded.item ?? row.itemName ?? null, duration });

/** The statuses of `ids` this actor is immune to (dnd5e: `system.traits.ci`). */
export function immuneTo(actor, ids) {
  const immunities = actor?.system?.traits?.ci?.value;
  if ( !immunities?.has ) return [];
  return (ids ?? []).filter(id => immunities.has(id));
}

/** The effects of this actor the applier placed from this row (a status: the status' own effect). */
export function appliedOn(actor, row) {
  if ( !actor ) return [];
  if ( row.status ) {
    // The effect `toggleStatusEffect` made: dnd5e gives each status a static effect id; without one, the effect of that status alone.
    const fixed = CONFIG.statusEffects.find(s => s.id === row.status)?._id ?? null;
    const own = fixed ? actor.effects.get(fixed) : null;
    if ( own ) return [own];
    return actor.effects.filter(e => e.statuses.has(row.status) && !e.origin && (e.parent === actor)).slice(0, 1);
  }
  return actor.effects.filter(e => e.getFlag(MODULE_ID, "applied")?.from === row.uuid);
}
