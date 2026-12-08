/**
 * Le contenu en marche : le réglage de la surcouche du monde, le refus d'un flag faux à
 * l'écriture (SPEC §7 : « une clé inconnue lève une erreur à l'écriture, pas un silence en
 * jeu »), l'API d'inspection, et l'enregistrement du contenu d'autres modules.
 *
 * Contenu d'un autre module (2026-10-03) — API publique, deux chemins équivalents :
 *
 *   Hooks.once("dnd5e-combat.registerContent", register => register("mon-module", TABLE));
 *   game.modules.get("dnd5e-combat")?.api?.content.register("mon-module", TABLE);
 *
 * `TABLE` : `{ identifiant dnd5e: entrée }`, dans le schéma de core/content/content.mjs (le même que le contenu livré). Le hook est
 * appelé une fois, à `setup` (après tous les `init`) : s'y inscrire depuis son propre `init`. L'appel direct marche dès que l'API
 * existe (`init` du moteur passé) ; `api.content.registered()` dit ce qui est enregistré. Chaque entrée est validée comme le
 * contenu livré : une entrée fausse est écartée et dite dans la console, les autres sont prises. La table est fusionnée
 * par-dessus le contenu livré, entrée par entrée (`mergeEntries`) ; enregistrer de nouveau la même source la remplace.
 * Le moteur ne connaît aucun de ces modules : sans eux, il tourne avec son seul contenu.
 *
 * §277 : `register(source, table, { sources })` — `sources` : `{ id de document: identifiant }`, pour des items qui n'ont pas
 * d'identifiant utilisable (un item premium sans identifiant, un item importé dont dnd5e a tiré l'identifiant du nom), reconnus par
 * l'id de leur source de compendium ou leur propre id, comme content/sources.mjs. Une paire fausse est écartée et dite ; les sources
 * suivent la table : réenregistrer la source les remplace, `unregister` les retire.
 *
 * §579: `register(source, table, { aliases })` — `aliases`: `{ foreign identifier: engine identifier }`, for items that are the same
 * spell or feature under another identifier (an importer naming it differently, a homebrew copy): they are read under the engine
 * identifier, with its rules. Validated like `sources` (a wrong pair is left out and said), they follow the table. Two tables
 * giving one foreign identifier two targets: the table registered last wins, and the result says so (`aliasConflicts`). An alias
 * whose target nobody has content for yet is kept — the content may come later, or the engine may handle that identifier in
 * code — and said (`aliasesWithoutContent`).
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

/** Le hook par lequel le moteur demande leur contenu aux autres modules (à `setup`). */
export const REGISTER_HOOK = `${MODULE_ID}.registerContent`;

/** Avant qu'un item soit créé ou modifié : ses flags du module doivent être valides, sinon l'écriture est refusée. */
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
 * Enregistre la table de contenu d'un autre module (voir l'en-tête). Validée entrée par entrée comme le contenu livré.
 * @param {string} source                    L'id du module qui l'apporte.
 * @param {Record<string, object>} table     `{ identifiant dnd5e: entrée }`.
 * @param {{sources?: Record<string, string>, aliases?: Record<string, string>}} [options]
 *        §277 : `sources`, `{ id de document: identifiant }` ; §579: `aliases`, `{ foreign identifier: engine identifier }`.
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

/** À `setup` : les autres modules donnent leur contenu par le hook, s'ils ne l'ont pas déjà fait par l'API. */
function collectExternal() {
  Hooks.callAll(REGISTER_HOOK, (source, table, options) => registerExternal(source, table, options));
}

/** À `ready` : le contenu en vigueur (livré et enregistré) et la surcouche du monde sont relus ; ce qui est faux est dit une fois. */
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

/** Exposé sur `game.modules.get("dnd5e-combat").api.content`. */
export const contentApi = Object.freeze({
  version: CONTENT_VERSION,
  /** Le contenu en vigueur : livré + enregistré par d'autres modules. */
  shipped: CONTENT,
  /** §277 : le contenu livré avec le moteur, seul (sans les tables enregistrées) — pour dire qu'une table en recouvre une règle. */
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
  /** Les erreurs d'une entrée de contenu (`string[]`, vide = valide), contre le schéma `core/content/entry.mjs`. Ne change rien. */
  validate: entry => validateEntry(entry, { facts: KNOWN_FACTS }),
  /** §277 : les erreurs d'une table de sources `{ id de document: identifiant }` (vide = valide). */
  validateSources,
  /**
   * §579: the errors of an alias table `{ foreign identifier: engine identifier }` (empty = valid) — shape, chains, and a foreign
   * identifier the engine ships content for.
   */
  validateAliases: checkAliases,
  /** `register(source, table, { sources?, aliases? })` : le contenu d'un autre module (voir l'en-tête de runtime/content/content.mjs). */
  register: registerExternal,
  /** `unregister(source)` : retire la table d'un module, et ses sources. */
  unregister: unregisterTable,
  /** `{ source: [identifiants] }` : ce que d'autres modules ont enregistré. */
  registered: registeredTables,
  /** §277 : `{ source: { id de document: identifiant } }` : les sources que d'autres modules ont enregistrées. */
  sources: registeredSources,
  /** §579: `{ source: { foreign identifier: engine identifier } }`: the aliases other modules registered. */
  aliases: registeredAliases,
  /**
   * §114 : les recettes — les briques du schéma dites pour un outil sans code (core/content/recipes.mjs). `build(recettes, { identifier,
   * base })` rend `{ entry, errors }` ; l'entrée se valide ensuite par `validate`, comme tout contenu.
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
  // `onChange` : sur chaque client, quand le MJ écrit la surcouche — ce qui en a été lu est oublié (adapter/content/content.mjs).
  game.settings.register(MODULE_ID, OVERRIDES_SETTING, { scope: "world", config: false, type: Object, default: {},
    onChange: () => forgetWorldOverrides() });
  route("preCreateItem", (item, data) => checkItemFlags(item, data), { cancellable: true, label: "content: flags on creation" });
  route("preUpdateItem", (item, changes) => checkItemFlags(item, changes), { cancellable: true, label: "content: flags on update" });
  route("setup", collectExternal, { label: "content: other modules' tables" });
  route("ready", audit, { label: "content: audit" });
  // §48 : un parchemin se reconnaît au sort qu'il contient — noté à sa création (dnd5e ne le garde pas), retrouvé par son nom
  // pour les parchemins déjà faits (index des sorts des compendiums et du monde).
  route("dnd5e.createScrollFromSpell", stampScroll, { label: "scroll: contained spell" });
  route("ready", () => buildSpellIndex().then(n => log(`spell index (scrolls): ${n} keys`)), { label: "scroll: spell index" });
}
