/**
 * §630: export and import of the DAS settings as one JSON file (the GM copies a configuration from one world to another). Pure: no
 * Foundry access. The adapter describes each setting (`describe`, adapter/support/settings-transfer.mjs), the runtime asks the window which
 * modules and keys it shows (runtime/support/settings-transfer.mjs), this file decides what a file holds and what an import would change.
 *
 * WHAT TRAVELS (the testable rule, `portableKeys`): a key of a module of the DAS settings window that is
 *  - shown in that window (registered with `config: true`, then adopted by the window), or
 *  - declared portable by its module: an object setting edited through one of its own windows that is plain configuration (the Core:
 *    `floatTheme`, `factions`; a neighbour: `registerWindow({ portable })`);
 * and whose key does not look like a secret (`SECRET`). Everything else stays: internal state and « already seen » markers, per-world
 * records keyed by actor, item or scene, client memories. Scope « world » is the table's; « client » and « user » are « my own
 * display settings », exported and imported only when asked.
 *
 * STORED OR NOT (#424 A3, version 2): `settings` still holds every value, readable by eye; `unset` lists, per group and module, the keys
 * whose value was only the default read (nothing stored: the row followed the automation level). An import stores what was stored and
 * removes the stored value of an unset key, so export then import changes nothing, padlocks included. A key absent from the file is
 * left alone. A version 1 file has no `unset`: every value is written, as before.
 */

export const SETTINGS_FILE_FORMAT = "das-settings";
export const SETTINGS_FILE_VERSION = 2;

/** A key that looks like a credential never travels, even when shown or declared. */
const SECRET = /(secret|password|passwd|api[-_]?key|credential|auth[-_]?token|access[-_]?token)/i;

/** The two halves of a file: the table's settings, and the exporting user's own. */
export const scopeGroup = scope => ((scope === "world") ? "world" : "client");

/**
 * The keys of one module that travel. `shown`: the keys its settings window shows; `portable`: the ones it declares; `registered`:
 * the keys registered under its namespace right now (a declared key that is not registered is dropped).
 * @param {{ shown?: Iterable<string>, portable?: Iterable<string>, registered: Iterable<string> }} source
 * @returns {string[]} sorted
 */
export function portableKeys({ shown=[], portable=[], registered }) {
  const here = new Set(registered);
  const keys = new Set([...shown, ...portable]);
  return [...keys].filter(k => here.has(k) && !SECRET.test(k)).sort();
}

/** Deep equality of two JSON values (the order of an object's keys does not matter). */
export function sameValue(a, b) {
  if ( Object.is(a, b) ) return true;
  if ( (typeof a !== "object") || (typeof b !== "object") || (a === null) || (b === null) ) return false;
  if ( Array.isArray(a) !== Array.isArray(b) ) return false;
  if ( Array.isArray(a) ) return (a.length === b.length) && a.every((v, i) => sameValue(v, b[i]));
  const ka = Object.keys(a), kb = Object.keys(b);
  return (ka.length === kb.length) && ka.every(k => Object.hasOwn(b, k) && sameValue(a[k], b[k]));
}

const plainObject = v => (typeof v === "object") && (v !== null) && !Array.isArray(v);
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * Why a value cannot be written to a setting, or null when it can. `descriptor` (from the adapter): `{ kind, choices, range, default }`
 * — `kind`: `Boolean` | `Number` | `String` | `Color` | `Object` | `Array` | another class name; `choices`: the accepted values
 * (strings) or null; `range`: `{ min, max }` or null.
 * @returns {null|"type"|"choice"|"range"}
 */
export function checkValue(descriptor, value) {
  const { kind, choices=null, range=null } = descriptor ?? {};
  if ( value === undefined ) return "type";
  switch ( kind ) {
    case "Boolean": if ( typeof value !== "boolean" ) return "type"; break;
    case "Number":
      if ( (typeof value !== "number") || !Number.isFinite(value) ) return "type";
      if ( range && (Number.isFinite(range.min) && (value < range.min) || Number.isFinite(range.max) && (value > range.max)) ) return "range";
      break;
    case "String": if ( typeof value !== "string" ) return "type"; break;
    case "Color": if ( (typeof value !== "string") || ((value !== "") && !HEX.test(value)) ) return "type"; break;
    case "Object": if ( !plainObject(value) ) return "type"; break;
    case "Array": if ( !Array.isArray(value) ) return "type"; break;
    default: {
      // An unknown class: the value must at least be of the same JSON kind as the default.
      const def = descriptor?.default;
      const jsonKind = v => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
      if ( (def !== undefined) && (jsonKind(value) !== jsonKind(def)) ) return "type";
    }
  }
  if ( choices && !choices.some(c => String(c) === String(value)) ) return "choice";
  return null;
}

/**
 * The file. `modules`: `[{ id, title, version, settings: [{ key, scope, value, stored }] }]` (`stored: false`: only the default read) — only the portable keys, already read;
 * `includeClient`: the « my own display settings » box. A module keeps its header line even when none of its settings travel.
 * @param {object} input
 * @param {string} input.now            ISO date.
 * @param {{ id: string, title: string }} input.world
 * @param {string} input.coreVersion   The Foundry core's version.
 * @param {{ id: string, version: string }} input.system
 * @param {Array<object>} input.modules
 * @param {boolean} [input.includeClient]
 * @returns {object}
 */
export function buildSettingsFile({ now, world, coreVersion, system, modules, includeClient=false }) {
  const settings = { world: {}, client: {} };
  const unset = { world: {}, client: {} };
  for ( const mod of modules ) {
    for ( const { key, scope, value, stored=true } of mod.settings ?? [] ) {
      const group = scopeGroup(scope);
      if ( (group === "client") && !includeClient ) continue;
      (settings[group][mod.id] ??= {})[key] = value;
      if ( !stored ) (unset[group][mod.id] ??= []).push(key);
    }
  }
  return {
    format: SETTINGS_FILE_FORMAT,
    version: SETTINGS_FILE_VERSION,
    exported: now,
    world: { id: world?.id ?? null, title: world?.title ?? null },
    foundry: coreVersion ?? null,
    system: { id: system?.id ?? null, version: system?.version ?? null },
    modules: modules.map(m => ({ id: m.id, title: m.title ?? m.id, version: m.version ?? null })),
    includesClient: !!includeClient,
    settings,
    unset
  };
}

/** The file's name: `das-settings-<world id>-<date>.json`. */
export function settingsFileName(worldId, now) {
  const safe = String(worldId ?? "world").replace(/[^a-z0-9_-]+/gi, "-").slice(0, 40) || "world";
  return `das-settings-${safe}-${String(now ?? "").slice(0, 10) || "export"}.json`;
}

/**
 * Reads a file (its text, or an already parsed object). Returns `{ file }` or `{ error }`: `json` (not JSON), `format` (not a DAS
 * settings file), `version` (made by a newer Core), `shape` (the settings part is not two maps of modules).
 * @returns {{ file?: object, error?: "json"|"format"|"version"|"shape" }}
 */
export function readSettingsFile(input) {
  let data = input;
  if ( typeof input === "string" ) {
    try { data = JSON.parse(input); } catch { return { error: "json" }; }
  }
  if ( !plainObject(data) || (data.format !== SETTINGS_FILE_FORMAT) ) return { error: "format" };
  if ( !Number.isInteger(data.version) || (data.version < 1) ) return { error: "format" };
  if ( data.version > SETTINGS_FILE_VERSION ) return { error: "version" };
  const s = data.settings;
  if ( !plainObject(s) ) return { error: "shape" };
  for ( const group of ["world", "client"] ) {
    if ( s[group] === undefined ) continue;
    if ( !plainObject(s[group]) || !Object.values(s[group]).every(plainObject) ) return { error: "shape" };
    const u = data.unset?.[group];
    if ( (u !== undefined) && (!plainObject(u) || !Object.values(u).every(Array.isArray)) ) return { error: "shape" };
  }
  return { file: data };
}

/**
 * What an import would do, nothing written. `here`: the modules of this world's settings window, `{ [id]: { version, settings: {
 * [key]: { scope, kind, choices, range, default, requiresReload, value } } } }` — only the portable keys, with their current value.
 * `includeClient`: the « my own display settings » box.
 *
 * Returns `{ changes, same, ignored, versions }`:
 *  - `changes`: `[{ ns, key, scope, from, to, requiresReload, action }]`, the settings the import would change — `action`
 *    "write" (a value, stored even when equal to the one read here but not stored), or "remove" (#424 A3: unset in a version 2 file,
 *    stored here: its stored value removed, `to` the default read here);
 *  - `same`: how many file values already equal the current one (and its stored-or-not state, for a version 2 file);
 *  - `ignored`: `[{ ns, key, reason, value }]` — `module` (not installed or not in the window here; `key` null), `unknown` (not a
 *    setting that travels here), `client` (one of « my own » settings, box not ticked), `type`, `choice`, `range` (`checkValue`);
 *  - `versions`: `[{ ns, file, here }]`, the modules whose version differs from the file's.
 * Sorted by module then key, so the window and the tests read them in the same order.
 */
export function planImport(file, here, { includeClient=false }={}) {
  const changes = [];
  const ignored = [];
  let same = 0;
  const seenModules = new Set();
  const marks = (file?.version ?? 1) >= 2;   // #424 A3: a version 1 file has no stored-or-not marks
  const unsetIn = (group, ns, key) => marks && (Array.isArray(file?.unset?.[group]?.[ns]) && file.unset[group][ns].includes(key));
  for ( const group of ["world", "client"] ) {
    for ( const [ns, values] of Object.entries(file?.settings?.[group] ?? {}) ) {
      // Own keys only: a file naming `constructor` or `__proto__` reaches nothing inherited.
      const mod = Object.hasOwn(here, ns) ? here[ns] : null;
      if ( !mod ) {
        if ( !seenModules.has(ns) ) ignored.push({ ns, key: null, reason: "module", value: null });
        seenModules.add(ns);
        continue;
      }
      for ( const [key, value] of Object.entries(values) ) {
        const s = (mod.settings && Object.hasOwn(mod.settings, key)) ? mod.settings[key] : null;
        if ( !s ) { ignored.push({ ns, key, reason: "unknown", value }); continue; }
        if ( (scopeGroup(s.scope) === "client") && !includeClient ) { ignored.push({ ns, key, reason: "client", value }); continue; }
        const bad = checkValue(s, value);
        if ( bad ) { ignored.push({ ns, key, reason: bad, value }); continue; }
        const base = { ns, key, scope: s.scope, from: s.value, requiresReload: !!s.requiresReload };
        if ( unsetIn(group, ns, key) ) {
          if ( s.stored ) changes.push({ ...base, to: s.default, action: "remove" });
          else same += 1;
          continue;
        }
        if ( sameValue(value, s.value) && (!marks || (s.stored !== false)) ) { same += 1; continue; }
        changes.push({ ...base, to: value, action: "write" });
      }
    }
  }
  const versions = [];
  for ( const m of Array.isArray(file?.modules) ? file.modules : [] ) {
    const mod = (m && Object.hasOwn(here, String(m.id))) ? here[m.id] : null;
    if ( mod && (String(m.version ?? "") !== String(mod.version ?? "")) ) versions.push({ ns: m.id, file: m.version ?? null, here: mod.version ?? null });
  }
  const order = (a, b) => String(a.ns).localeCompare(String(b.ns)) || String(a.key ?? "").localeCompare(String(b.key ?? ""));
  return { changes: changes.sort(order), same, ignored: ignored.sort(order), versions: versions.sort(order) };
}

/** Does applying these changes need a reload? */
export const importNeedsReload = changes => changes.some(c => c.requiresReload);
