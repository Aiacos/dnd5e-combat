/**
 * Statuses declared by other modules (§625): the pure part — shape of a definition, validation, what is written into dnd5e, and
 * the merge of several sources. Nothing here knows Foundry: adapter/effects/statuses.mjs writes, runtime/effects/statuses.mjs keeps the registry.
 *
 * A definition:
 *   { id, name, img?, description?, kind?: "condition" | "marker", hud?, order?, statuses?: [implied status ids],
 *     riders?: [status ids applied beside it], changes?: [{ key, value, type? | mode?, priority? }],
 *     effects?: [keys of dnd5e's CONFIG.DND5E.conditionEffects it joins], exclusiveGroup?, immunity? }
 *
 * Where it goes in dnd5e 6.1 (dnd5e.mjs `_configureStatusEffects`):
 *  - kind "condition": `CONFIG.DND5E.conditionTypes` — listed on the sheet, in the condition immunities, on the token HUD;
 *  - kind "marker" with `immunity`: `conditionTypes` too, flagged `pseudo` (immunities and HUD, not the sheet's list — as dnd5e's
 *    own Bleeding or Burning);
 *  - kind "marker" without: `CONFIG.DND5E.statusEffects` — the token HUD only.
 *
 * The id has no dash: dnd5e reads a status of `conditionEffects` as `<id>-<level>` (`hasConditionEffect` splits on "-"). Its effect
 * id is dnd5e's own (`staticID("dnd5e" + id)`: 16 characters, cut or padded), so two ids sharing their first 11 characters would
 * be one effect: refused.
 */

export const STATUS_KINDS = Object.freeze(["condition", "marker"]);

/** The keys of a definition. */
export const STATUS_KEYS = Object.freeze(["id", "name", "img", "description", "kind", "hud", "order", "statuses", "riders", "changes",
  "effects", "exclusiveGroup", "immunity"]);

/** Exclusive groups a declared status may not join: dnd5e's cover statuses, which the engine reads by id. */
export const RESERVED_GROUPS = Object.freeze(["cover"]);

/** The icon of a status declared without one (a Foundry core icon). */
export const DEFAULT_STATUS_IMG = "icons/svg/aura.svg";

/** The shape of a status id: letters and digits, starting with a lowercase letter, 2 to 32 characters. */
export const STATUS_ID = /^[a-z][a-zA-Z0-9]{1,31}$/;

/** What a rule writes after `status:` (core/content/extras.mjs): any status id, dnd5e's, the engine's or a declared one. */
export const STATUS_REFERENCE = /^status:[a-z][a-zA-Z0-9]*$/;

export const isStatusId = id => (typeof id === "string") && STATUS_ID.test(id);

/** dnd5e's static effect id for a status (dnd5e.mjs `staticID`): "dnd5e" + id, cut or padded with "0" to 16 characters. */
export function staticIdOf(id) {
  const raw = `dnd5e${id}`;
  return (raw.length >= 16) ? raw.substring(0, 16) : raw.padEnd(16, "0");
}

const isObject = value => !!value && (typeof value === "object") && !Array.isArray(value);
const isIdList = value => Array.isArray(value) && value.every(v => (typeof v === "string") && !!v);

/** The modes Foundry's effect changes took as numbers, and the types that replaced them (V14). */
const CHANGE_TYPES = Object.freeze(["custom", "multiply", "add", "downgrade", "upgrade", "override", "subtract"]);

function changeErrors(change) {
  if ( !isObject(change) ) return ["{ key, value, type? }"];
  const errors = [];
  if ( (typeof change.key !== "string") || !change.key.trim() ) errors.push("key: a data path");
  if ( !["string", "number"].includes(typeof change.value) ) errors.push("value: a string or a number");
  if ( ("type" in change) && ((typeof change.type !== "string") || !(CHANGE_TYPES.includes(change.type) || change.type.startsWith("custom."))) ) {
    errors.push(`type: ${CHANGE_TYPES.join(" | ")}`);
  }
  if ( ("mode" in change) && !(Number.isInteger(change.mode) && (change.mode >= 0) && (change.mode <= 5)) ) errors.push("mode: 0 to 5");
  if ( ("priority" in change) && (change.priority !== null) && !Number.isFinite(change.priority) ) errors.push("priority: a number");
  for ( const key of Object.keys(change) ) if ( !["key", "value", "type", "mode", "priority", "phase"].includes(key) ) errors.push(`${key}: unknown key`);
  return errors;
}

/**
 * The definition with its defaults, lists copied. A "condition" can always be made an immunity (it is in dnd5e's list).
 * @param {object} definition
 * @returns {object}
 */
export function normalizeStatus(definition) {
  const kind = STATUS_KINDS.includes(definition?.kind) ? definition.kind : "condition";
  const out = {
    id: definition?.id,
    name: (typeof definition?.name === "string") ? definition.name.trim() : definition?.name,
    img: definition?.img || DEFAULT_STATUS_IMG,
    description: definition?.description ?? "",
    kind,
    hud: definition?.hud !== false,
    statuses: [...new Set(definition?.statuses ?? [])],
    riders: [...new Set(definition?.riders ?? [])],
    changes: (definition?.changes ?? []).map(c => ({ ...c })),
    effects: [...new Set(definition?.effects ?? [])],
    immunity: (kind === "condition") ? true : (definition?.immunity === true)
  };
  if ( Number.isFinite(definition?.order) ) out.order = definition.order;
  if ( definition?.exclusiveGroup ) out.exclusiveGroup = definition.exclusiveGroup;
  return out;
}

/**
 * The errors of one definition (empty = valid).
 * @param {object} definition
 * @param {object} [context]
 * @param {(id: string) => boolean} [context.reserved]   Is this id taken by dnd5e, Foundry or the engine?
 * @param {(id: string) => boolean} [context.known]      Is this id a status that exists (to imply or to apply beside)?
 * @param {(id: string) => boolean} [context.collides]   Would this id's effect id be the one of another status?
 * @param {Iterable<string>|null} [context.effectKeys]   The keys of dnd5e's `conditionEffects` (null: not checked).
 * @param {string} [context.at]                          Prefix of each error.
 * @returns {string[]}
 */
export function validateStatus(definition, { reserved=() => false, known=() => true, collides=() => false, effectKeys=null, at="" }={}) {
  if ( !isObject(definition) ) return [`${at}a status is an object { id, name, … }`];
  const errors = [];
  const { id } = definition;
  if ( !isStatusId(id) ) errors.push(`${at}id: 2 to 32 letters or digits, starting with a lowercase letter, no dash`);
  else {
    if ( reserved(id) ) errors.push(`${at}id: "${id}" is already a status of dnd5e, of Foundry or of the engine`);
    if ( collides(id) ) errors.push(`${at}id: "${id}" shares its first 11 characters with another status (same effect id)`);
  }
  if ( (typeof definition.name !== "string") || !definition.name.trim() ) errors.push(`${at}name: a non-empty text`);
  if ( ("img" in definition) && (definition.img != null) && (typeof definition.img !== "string") ) errors.push(`${at}img: a file path`);
  if ( ("description" in definition) && (definition.description != null) && (typeof definition.description !== "string") ) errors.push(`${at}description: a text`);
  if ( ("kind" in definition) && !STATUS_KINDS.includes(definition.kind) ) errors.push(`${at}kind: ${STATUS_KINDS.join(" | ")}`);
  for ( const key of ["hud", "immunity"] ) {
    if ( (key in definition) && (typeof definition[key] !== "boolean") ) errors.push(`${at}${key}: true or false`);
  }
  if ( ("order" in definition) && (definition.order != null) && !Number.isFinite(definition.order) ) errors.push(`${at}order: a number`);
  for ( const key of ["statuses", "riders"] ) {
    if ( !(key in definition) || (definition[key] == null) ) continue;
    if ( !isIdList(definition[key]) ) { errors.push(`${at}${key}: a list of status ids`); continue; }
    for ( const other of definition[key] ) {
      if ( other === id ) errors.push(`${at}${key}: a status cannot cite itself`);
      else if ( !known(other) ) errors.push(`${at}${key}: unknown status "${other}"`);
    }
  }
  if ( ("changes" in definition) && (definition.changes != null) ) {
    if ( !Array.isArray(definition.changes) ) errors.push(`${at}changes: a list of { key, value, type? }`);
    else definition.changes.forEach((change, i) => { for ( const e of changeErrors(change) ) errors.push(`${at}changes[${i}].${e}`); });
  }
  if ( ("effects" in definition) && (definition.effects != null) ) {
    if ( !isIdList(definition.effects) ) errors.push(`${at}effects: a list of keys of dnd5e's conditionEffects`);
    else if ( effectKeys ) {
      const keys = new Set(effectKeys);
      for ( const key of definition.effects ) if ( !keys.has(key) ) errors.push(`${at}effects: unknown key "${key}"`);
    }
  }
  if ( ("exclusiveGroup" in definition) && (definition.exclusiveGroup != null) ) {
    if ( (typeof definition.exclusiveGroup !== "string") || !definition.exclusiveGroup ) errors.push(`${at}exclusiveGroup: a name`);
    else if ( RESERVED_GROUPS.includes(definition.exclusiveGroup) ) errors.push(`${at}exclusiveGroup: "${definition.exclusiveGroup}" is reserved`);
  }
  for ( const key of Object.keys(definition) ) if ( !STATUS_KEYS.includes(key) ) errors.push(`${at}${key}: unknown key`);
  return errors;
}

/** Where a (normalized) status is written: `conditionTypes` or `statusEffects` of `CONFIG.DND5E`. */
export const placementOf = status => ((status.kind === "condition") || status.immunity) ? "conditionTypes" : "statusEffects";

/**
 * What is written into dnd5e for a (normalized) status — the entry of `CONFIG.DND5E.conditionTypes` or `statusEffects`. Foundry
 * copies it whole into the effect it creates (`ActiveEffect.fromStatusEffect`), so `changes` and `description` ride along.
 */
export function configOf(status) {
  const data = { name: status.name, img: status.img };
  if ( status.description ) data.description = status.description;
  if ( status.hud === false ) data.hud = false;
  if ( Number.isFinite(status.order) ) data.order = status.order;
  if ( status.statuses.length ) data.statuses = [...status.statuses];
  if ( status.riders.length ) data.riders = [...status.riders];
  if ( status.changes.length ) data.changes = status.changes.map(c => ({ ...c }));
  if ( status.exclusiveGroup ) data.exclusiveGroup = status.exclusiveGroup;
  if ( (placementOf(status) === "conditionTypes") && (status.kind !== "condition") ) data.pseudo = true;
  return data;
}

/**
 * The statuses in force from every registered source, in registration order: a later source replaces an earlier one's id.
 * @param {Array<[string, object[]]>} sources   `[source, normalized definitions]`, in registration order.
 * @returns {{statuses: Map<string, object>, owners: Map<string, string>, shadowed: Array<{id: string, source: string, by: string}>}}
 */
export function mergeStatuses(sources) {
  const statuses = new Map();
  const owners = new Map();
  const shadowed = [];
  for ( const [source, definitions] of sources ) {
    for ( const status of definitions ) {
      if ( owners.has(status.id) ) shadowed.push({ id: status.id, source: owners.get(status.id), by: source });
      statuses.set(status.id, status);
      owners.set(status.id, source);
    }
  }
  return { statuses, owners, shadowed };
}

/** What changes between two sets of statuses in force: ids to remove from dnd5e, ids to write (new or changed). */
export function diffStatuses(before, after) {
  const remove = [];
  const write = [];
  for ( const [id, status] of before ) {
    if ( !after.has(id) || (JSON.stringify(after.get(id)) !== JSON.stringify(status)) ) remove.push(id);
  }
  for ( const [id, status] of after ) {
    if ( !before.has(id) || (JSON.stringify(before.get(id)) !== JSON.stringify(status)) ) write.push(id);
  }
  return { remove, write };
}

/**
 * The effects that carry a status nobody declares any more (a module switched off, a pack removed, a deleted condition): the
 * effect stays on the creature, but the token HUD no longer removes it and what the status did has stopped.
 * @param {Array<{id?: string, _id?: string, name?: string, statuses?: Iterable<string>}>} effects
 * @param {(id: string) => boolean} known
 * @returns {Array<{id: string, name: string, statuses: string[], keep: string[]|null}>}  §885: `keep`, the statuses left when the effect
 *   does something else too (a known status, a change): only the unknown ones leave it; null when it carries nothing else.
 */
export function unknownStatusEffects(effects, known) {
  const out = [];
  for ( const effect of effects ?? [] ) {
    const all = Array.from(effect?.statuses ?? []).filter(s => (typeof s === "string") && s);
    const unknown = all.filter(s => !known(s));
    if ( !unknown.length ) continue;
    const rest = all.filter(s => known(s));
    const more = rest.length || (effect.system?.changes ?? effect.changes ?? []).length;
    out.push({ id: effect.id ?? effect._id ?? null, name: effect.name ?? "", statuses: unknown, keep: more ? rest : null });
  }
  return out;
}
