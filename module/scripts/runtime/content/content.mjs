/**
 * The content at work: the setting of the world overlay, the refusal of a wrong flag at
 * write time (SPEC §7: "an unknown key raises an error at write time, not a silence in
 * play"), the inspection API, and the registration of other modules' content.
 *
 * Content of another module (2026-10-03) — public API, two equivalent paths:
 *
 *   Hooks.once("dnd5e-combat.registerContent", register => register("mon-module", TABLE));
 *   game.modules.get("dnd5e-combat")?.api?.content.register("mon-module", TABLE);
 *
 * `TABLE`: `{ identifiant dnd5e: entrée }`, in the schema of core/content/content.mjs (the same as the shipped content). The hook
 * is called once, at `setup` (after every `init`): register to it from one's own `init`. The direct call works as soon as the API
 * exists (the engine's `init` done); `api.content.registered()` says what is registered. Each entry is validated like the
 * shipped content: a wrong entry is left out and said in the console, the others are taken. The table is merged
 * over the shipped content, entry by entry (`mergeEntries`); registering the same source again replaces it.
 * The engine knows none of these modules: without them, it runs with its own content alone.
 *
 * §277: `register(source, table, { sources })` — `sources`: `{ id de document: identifiant }`, for items that have no
 * usable identifier (a premium item without an identifier, an imported item whose identifier dnd5e derived from the name),
 * recognised by the id of their compendium source or their own id, like content/sources.mjs. A wrong pair is left out and said; the
 * sources follow the table: registering the source again replaces them, `unregister` removes them.
 *
 * §579: `register(source, table, { aliases })` — `aliases`: `{ foreign identifier: engine identifier }`, for items that are the
 * same spell or feature under another identifier (an importer naming it differently, a homebrew copy): they are read under the
 * engine identifier, with its rules. Validated like `sources` (a wrong pair is left out and said), they follow the table. Two
 * tables giving one foreign identifier two targets: the table registered last wins, and the result says so (`aliasConflicts`). An
 * alias whose target nobody has content for yet is kept — the content may come later, or the engine may handle that identifier
 * in code — and said (`aliasesWithoutContent`).
 *
 * §580: an entry may cite an activity or an effect by role (`@save`, `@attack:2`, `@effect:1`) instead of by id — see
 * core/content/selectors.mjs.
 */

import { MODULE_ID } from "../../constants.mjs";
import { validateEntry, validateTable, validateSources, validateAliases, aliasConflicts, CONTENT_VERSION, ENTRY_KEYS } from "../../core/content/content.mjs";
import { RECIPES, RECIPES_VERSION, FACTS, FACT_ARG_OPTIONS, FIELD_KINDS, FIRST_FIELD_KINDS, PUBLIC_KEYS, buildEntry, buildCondition, recipesFor }
  from "../../core/content/recipes.mjs";
import { CONTENT, SHIPPED, registerTable, unregisterTable, registeredTables, registerSources, registeredSources,
  registerAliases, registeredAliases } from "../../content/index.mjs";
import { OVERRIDES_SETTING, KNOWN_FACTS, worldOverrides, forgetWorldOverrides, setWorldOverride, contentOf, inspect,
  identifierOf } from "../../adapter/content/content.mjs";
import { verdictOf } from "../../adapter/content/verdict.mjs";
import { readText } from "../../core/text/spell-text.mjs";
import { readStatBlock } from "../../core/text/statblock.mjs";
import { readsText } from "../../core/text/npc-feature.mjs";
import { readingOf, textFingerprintOf } from "../../adapter/content/reading.mjs";
import { buildSpellIndex, stampScroll } from "../../adapter/items/scrolls.mjs";
import { route } from "../router.mjs";
import { log, loc } from "../shared.mjs";

/** The hook through which the engine asks other modules for their content (at `setup`). */
export const REGISTER_HOOK = `${MODULE_ID}.registerContent`;

/** Before an item is created or modified: its module flags must be valid, otherwise the write is refused. */
function checkItemFlags(item, data) {
  const flags = data?.flags?.[MODULE_ID];
  if ( !flags ) return true;
  const layer = {};
  for ( const key of ENTRY_KEYS ) if ( (key in flags) && (flags[key] !== null) ) layer[key] = flags[key];
  const errors = validateEntry(layer, { facts: KNOWN_FACTS });
  if ( !errors.length ) return true;
  ui.notifications.error(loc("ContenuRefuse", { item: item.name ?? data.name ?? "", errors: errors.join(" ; ") }));
  console.error(`${MODULE_ID} | flags rejected on ${item.name ?? data.name}`, errors);
  return false;
}

/**
 * Registers another module's content table (see the header). Validated entry by entry like the shipped content.
 * @param {string} source                    The id of the module that provides it.
 * @param {Record<string, object>} table     `{ identifiant dnd5e: entrée }`.
 * @param {{sources?: Record<string, string>, aliases?: Record<string, string>}} [options]
 *        §277: `sources`, `{ id de document: identifiant }`; §579: `aliases`, `{ foreign identifier: engine identifier }`.
 * @returns {{source: string, accepted: string[], rejected: Record<string, string[]>, sources: string[], rejectedSources: string[],
 *   aliases: string[], rejectedAliases: string[], aliasConflicts: Array<{alias: string, target: string, source: string, other: string}>,
 *   aliasesWithoutContent: string[]}}
 */
export function registerExternal(source, table, { sources={}, aliases={} }={}) {
  if ( (typeof source !== "string") || !source ) throw new Error(`${MODULE_ID} | content.register: the source module id is required`);
  if ( !table || (typeof table !== "object") || Array.isArray(table) ) {
    throw new Error(`${MODULE_ID} | content.register(${source}): the table is an object { identifier: entry }`);
  }
  const accepted = {};
  const rejected = {};
  for ( const [id, entry] of Object.entries(table) ) {
    const errors = validateEntry(entry, { facts: KNOWN_FACTS, at: `${id}.` });
    if ( errors.length ) rejected[id] = errors;
    else accepted[id] = entry;
  }
  const goodSources = {};
  const rejectedSources = validateSources(sources ?? {});
  if ( sources && (typeof sources === "object") && !Array.isArray(sources) ) {
    for ( const [docId, identifier] of Object.entries(sources) ) if ( !validateSources({ [docId]: identifier }).length ) goodSources[docId] = identifier;
  }
  // §579: aliases, pair by pair like the sources. A foreign identifier the engine ships content for is never redirected.
  const goodAliases = {};
  const rejectedAliases = checkAliases(aliases ?? {});
  if ( aliases && (typeof aliases === "object") && !Array.isArray(aliases) ) {
    for ( const [alias, target] of Object.entries(aliases) ) {
      if ( !rejectedAliases.some(e => e.startsWith(`aliases.${alias}:`)) ) goodAliases[alias] = target;
    }
  }
  const others = registeredAliases();
  delete others[source];
  const conflicts = aliasConflicts(goodAliases, others);
  registerSources(source, goodSources);
  registerAliases(source, goodAliases);
  registerTable(source, accepted);
  const aliasesWithoutContent = Object.entries(goodAliases).filter(([, target]) => !(target in CONTENT)).map(([alias]) => alias);
  if ( rejectedAliases.length ) console.error(`${MODULE_ID} | content from ${source}: aliases rejected`, rejectedAliases);
  if ( conflicts.length ) console.warn(`${MODULE_ID} | content from ${source}: aliases also given by another table (the last registered wins)`, conflicts);
  if ( Object.keys(rejected).length ) console.error(`${MODULE_ID} | content from ${source}: entries rejected`, rejected);
  if ( rejectedSources.length ) console.error(`${MODULE_ID} | content from ${source}: sources rejected`, rejectedSources);
  log(`content: ${Object.keys(accepted).length} entry(ies)${Object.keys(goodSources).length ? `, ${Object.keys(goodSources).length} source(s)` : ""} registered by ${source}`);
  return { source, accepted: Object.keys(accepted), rejected, sources: Object.keys(goodSources), rejectedSources,
    aliases: Object.keys(goodAliases), rejectedAliases, aliasConflicts: conflicts, aliasesWithoutContent };
}

/** §579: the errors of an alias table, the engine's own identifiers included: one it ships content for cannot be an alias. */
const checkAliases = aliases => validateAliases(aliases, { reserved: id => id in SHIPPED });

/** At `setup`: other modules give their content through the hook, if they have not already done so through the API. */
function collectExternal() {
  Hooks.callAll(REGISTER_HOOK, (source, table, options) => registerExternal(source, table, options));
}

/** At `ready`: the content in force (shipped and registered) and the world overlay are re-read; what is wrong is reported once. */
function audit() {
  const shipped = validateTable(CONTENT, { facts: KNOWN_FACTS });
  if ( shipped.length ) console.error(`${MODULE_ID} | invalid shipped content`, shipped);
  const stored = game.settings.get(MODULE_ID, OVERRIDES_SETTING);
  if ( stored && (typeof stored === "object") && Object.keys(stored).length && (stored.v !== CONTENT_VERSION) ) {
    console.warn(`${MODULE_ID} | world overlay ignored: schema ${stored.v} ≠ ${CONTENT_VERSION}`);
  }
  const world = validateTable(worldOverrides(), { facts: KNOWN_FACTS });
  if ( world.length ) console.warn(`${MODULE_ID} | world overlay: invalid entries`, world);
  const external = Object.entries(registeredTables()).map(([source, ids]) => `${source} (${ids.length})`);
  log(`content: ${Object.keys(SHIPPED).length} shipped entry(ies)${external.length ? `, registered: ${external.join(", ")}` : ""}, `
    + `${Object.keys(worldOverrides()).length} from the world`);
}

/** Exposed on `game.modules.get("dnd5e-combat").api.content`. */
export const contentApi = Object.freeze({
  version: CONTENT_VERSION,
  /** The content in force: shipped + registered by other modules. */
  shipped: CONTENT,
  /** §277: the content shipped with the engine, alone (without the registered tables) — to say that a table overlaps a rule. */
  builtin: SHIPPED,
  facts: Object.keys(KNOWN_FACTS),
  world: worldOverrides,
  set: setWorldOverride,
  of: contentOf,
  identifierOf,
  inspect,
  /**
   * `verdict(item)`: what the engine reads for an item, layer by layer, and who brings each rule (adapter/content/verdict.mjs). It says
   * what is declared, never that it was played.
   */
  verdict: verdictOf,
  /**
   * `readText({ html | text, language?, header?, activities?, effects?, entry?, recipes? })`: the on-demand text reader
   * (core/text/spell-text.mjs) — the mechanics a description asks for, each with the fragment it was read from, how sure the reading
   * is and what the engine has for it (a recipe, a key no recipe writes yet, dnd5e's data, nothing). Pure: it reads, it proposes,
   * it changes nothing. Rules are read in English only; the result says which language and markup it read.
   * Each mechanic has a `status` ("recipe": a recipe writes it, "native": dnd5e's data holds it, "manual": understood, not
   * automatable, with `reason` "noRecipe" | "engineCannot"); `sentences` gives every rule-bearing sentence ONE status (those, or
   * "unread"); `body.end` and `trailer` set apart the metadata a page prints after the description ("Classes: …").
   */
  readText,
  /**
   * `reading(item, { language? })`: `readText` on a living item (its untranslated text when a translation module kept it), beside
   * its verdict: `{ reading, verdict, view, source }` — `view.status` is "automated", "partial", "notAutomated" or "nothingRead".
   * Computed when called, never in play, never cached.
   */
  reading: readingOf,
  /**
   * `textFingerprint(item)`: the fingerprint of the text a reading of this item would be made from (the same as
   * `reading(item).reading.fingerprint`), without reading it — to tell that the text a stored draft came from has changed.
   */
  textFingerprint: textFingerprintOf,
  /**
   * `readStatBlock(text, { language? })`: a creature stat block pasted as text (2024 or 2014 layout, English or French), read into
   * header values, sections and "Name. Text" entries, each with its confidence and the fragment it came from, and what does not
   * add up reported in `warnings` (core/text/statblock.mjs). Pure: it reads, it changes nothing.
   */
  readStatBlock,
  /**
   * `readsText({ html, identifier?, name?, activities?, effects? })`: what the engine reads in play from an NPC feature's text — the
   * NPC text layer it would merge for that feature, and what its code handles by itself (Multiattack, Legendary Resistance) —, asked
   * before the feature exists (core/text/npc-feature.mjs). Pure.
   */
  readsText,
  /** The errors of a content entry (`string[]`, empty = valid), against the schema `core/content/entry.mjs`. Changes nothing. */
  validate: entry => validateEntry(entry, { facts: KNOWN_FACTS }),
  /** §277: the errors of a sources table `{ id de document: identifiant }` (empty = valid). */
  validateSources,
  /**
   * §579: the errors of an alias table `{ foreign identifier: engine identifier }` (empty = valid) — shape, chains, and a foreign
   * identifier the engine ships content for.
   */
  validateAliases: checkAliases,
  /** `register(source, table, { sources?, aliases? })`: the content of another module (see the header of runtime/content/content.mjs). */
  register: registerExternal,
  /** `unregister(source)`: removes a module's table, and its sources. */
  unregister: unregisterTable,
  /** `{ source: [identifiants] }`: what other modules have registered. */
  registered: registeredTables,
  /** §277: `{ source: { id de document: identifiant } }`: the sources other modules have registered. */
  sources: registeredSources,
  /** §579: `{ source: { foreign identifier: engine identifier } }`: the aliases other modules registered. */
  aliases: registeredAliases,
  /**
   * §114: the recipes — the bricks of the schema stated for a tool without code (core/content/recipes.mjs).
   * `build(recettes, { identifier, base })` returns `{ entry, errors }`; the entry is then validated by `validate`, like any
   * content.
   * `all`: every recipe — read it only if the tool draws every kind of `fieldKinds` (or ask `listFor(the kinds it draws)`).
   * `list`: the recipes whose fields are all of the first catalogue's kinds (`firstFieldKinds`), what a tool written before the new
   * kinds can draw; it stays that list, so such a tool never offers a field it would draw as a plain text box.
   */
  recipes: Object.freeze({
    version: RECIPES_VERSION,
    all: RECIPES,
    list: recipesFor(FIRST_FIELD_KINDS),
    listFor: recipesFor,
    firstFieldKinds: FIRST_FIELD_KINDS,
    facts: FACTS,
    factOptions: FACT_ARG_OPTIONS,
    fieldKinds: FIELD_KINDS,
    publicKeys: PUBLIC_KEYS,
    build: buildEntry,
    condition: buildCondition
  })
});

export function registerContent() {
  // `onChange`: on each client, when the GM writes the overlay — what was read from it is forgotten (adapter/content/content.mjs).
  game.settings.register(MODULE_ID, OVERRIDES_SETTING, { scope: "world", config: false, type: Object, default: {},
    onChange: () => forgetWorldOverrides() });
  route("preCreateItem", (item, data) => checkItemFlags(item, data), { cancellable: true, label: "content: flags on creation" });
  route("preUpdateItem", (item, changes) => checkItemFlags(item, changes), { cancellable: true, label: "content: flags on update" });
  route("setup", collectExternal, { label: "content: other modules' tables" });
  route("ready", audit, { label: "content: audit" });
  // §48: a scroll is recognised by the spell it contains — noted at its creation (dnd5e does not keep it), found by its name
  // for the scrolls already made (index of the compendium and world spells).
  route("dnd5e.createScrollFromSpell", stampScroll, { label: "scroll: contained spell" });
  route("ready", () => buildSpellIndex().then(n => log(`spell index (scrolls): ${n} keys`)), { label: "scroll: spell index" });
}
