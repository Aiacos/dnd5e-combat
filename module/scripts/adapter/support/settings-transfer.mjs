/**
 * §630: what Foundry knows of a setting, for the export and import of the DAS settings (rules in core/support/settings-transfer.mjs). Reads
 * `game.settings.settings` (the registered configs) and writes through `game.settings.set` only.
 */
import { MODULE_ID } from "../../constants.mjs";
import { portableKeys, sameValue } from "../../core/support/settings-transfer.mjs";
import { isStored, removeStored } from "./settings-store.mjs";

/**
 * The kind of a setting's value. Its `type` is a class (`Number`, `Boolean`, `String`, `Object`, `Array`…) or, since V12, a DataField
 * instance (`new NumberField({ min, max, step })`, `new ColorField()`…), which a neighbour module may use: both are understood.
 * @returns {"Boolean"|"Number"|"String"|"Color"|"Object"|"Array"|string}
 */
export function kindOf(s) {
  const t = s?.type;
  const fields = foundry.data.fields;
  if ( t instanceof fields.ColorField ) return "Color";
  if ( t instanceof fields.NumberField ) return "Number";
  if ( t instanceof fields.BooleanField ) return "Boolean";
  if ( t instanceof fields.StringField ) return "String";
  if ( t instanceof fields.ArrayField ) return "Array";
  if ( t instanceof fields.ObjectField ) return "Object";
  return t?.name ?? String(t);
}

/** A numeric setting's bounds: its `range`, else a NumberField's own `min` / `max` / `step`; null when it has none. */
export function rangeOf(s) {
  if ( s?.range ) return s.range;
  const t = s?.type;
  if ( (t instanceof foundry.data.fields.NumberField) && Number.isFinite(t.min) && Number.isFinite(t.max) ) {
    return { min: t.min, max: t.max, step: Number.isFinite(t.step) ? t.step : "any" };
  }
  return null;
}

/** The accepted values of a setting with choices (its `choices`, else a StringField's own), as strings; null when free. */
function choicesOf(s) {
  let choices = s?.choices ?? ((s?.type instanceof foundry.data.fields.StringField) ? s.type.choices : null);
  if ( typeof choices === "function" ) {
    try { choices = choices(); } catch { choices = null; }
  }
  if ( Array.isArray(choices) ) return choices.map(String);
  return (choices && (typeof choices === "object")) ? Object.keys(choices) : null;
}

/** A JSON copy: what the file holds and what the import compares (a setting's value can be a live object). */
const json = value => ((value === undefined) ? undefined : JSON.parse(JSON.stringify(value)));

/** The registered config of a setting, or null. */
export const settingConfig = (ns, key) => game.settings.settings.get(`${ns}.${key}`) ?? null;

/** What the rules need to know of a registered setting (core/support/settings-transfer.mjs, `checkValue`). */
export function describeSetting(s) {
  const def = (typeof s.default === "function") ? undefined : s.default;
  return { scope: s.scope ?? "client", kind: kindOf(s), choices: choicesOf(s), range: rangeOf(s), default: json(def),
    requiresReload: !!s.requiresReload, name: s.name ?? "" };
}

/**
 * The modules of the settings window as the export and the import see them. `sources`: `[{ namespace, shown, portable }]` (the
 * window's registry). Returns `{ [id]: { title, version, settings: { [key]: descriptor + value + stored } } }` — only the keys that
 * travel, each with its current value for this user (a client or user setting is this user's own), and whether that value is stored
 * here or only the default read (#424 A3).
 */
export function readModules(sources) {
  const out = {};
  for ( const { namespace, shown=[], portable=[] } of sources ) {
    const mod = game.modules.get(namespace);
    if ( !mod?.active ) continue;
    const registered = [...game.settings.settings.values()].filter(s => s.namespace === namespace).map(s => s.key);
    const settings = {};
    for ( const key of portableKeys({ shown, portable, registered }) ) {
      const s = settingConfig(namespace, key);
      let value;
      try { value = json(game.settings.get(namespace, key)); } catch { continue; }
      settings[key] = { ...describeSetting(s), value, stored: isStored(s.id) };
    }
    out[namespace] = { title: mod.title ?? namespace, version: mod.version ?? null, settings };
  }
  return out;
}

/** The file's header: this world, Foundry and the system. */
export function exportHeader() {
  return {
    now: new Date().toISOString(),
    world: { id: game.world?.id ?? null, title: game.world?.title ?? null },
    coreVersion: game.version ?? null,
    system: { id: game.system?.id ?? null, version: game.system?.version ?? null }
  };
}

/**
 * Writes the changes of an import plan, one `game.settings.set` each, or (#424 A3, `action: "remove"`) the removal of the stored value.
 * A key that is not a registered setting is never written (checked again here: the plan may be old); a world setting needs the GM.
 * A write whose value equals the one read is still done when nothing is stored here (the file stored it). Returns `{ applied, failed, reload }`.
 * @param {Array<{ns: string, key: string, to: any, action?: "write"|"remove"}>} changes
 */
export async function writeSettings(changes) {
  let applied = 0;
  let reload = false;
  const failed = [];
  for ( const { ns, key, to, action } of changes ) {
    const s = settingConfig(ns, key);
    if ( !s ) { failed.push({ ns, key, reason: "unknown" }); continue; }
    if ( (s.scope === "world") && !game.user.isGM ) { failed.push({ ns, key, reason: "gm" }); continue; }
    try {
      if ( action === "remove" ) {
        const done = await removeStored(s.id);
        if ( !done.removed ) continue;
        applied += 1;
        if ( done.reload ) reload = true;
        continue;
      }
      if ( sameValue(json(game.settings.get(ns, key)), to) && isStored(s.id) ) continue;
      await game.settings.set(ns, key, to);
      applied += 1;
      if ( s.requiresReload ) reload = true;
    }
    catch (err) {
      console.warn(`${MODULE_ID} | settings import: ${ns}.${key} not written`, err);
      failed.push({ ns, key, reason: "error" });
    }
  }
  return { applied, failed, reload };
}
