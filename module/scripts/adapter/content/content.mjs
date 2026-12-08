/**
 * Ce qu'un item déclare au moteur, toutes couches confondues (SPEC §13.4) :
 *
 *   flag de l'item  >  surcouche du monde (réglage, MJ)  >  contenu du module  >  texte d'une capacité de PNJ (K1)  >  rien = natif
 *
 * L'identifiant est celui de dnd5e (`system.identifier`, gardé par les copies faites depuis un
 * compendium — vérifié : Spellbook crée le sort avec `toObject()` du sort du compendium). À
 * défaut : l'identifiant de la source de compendium (`_stats.compendiumSource`, que le cœur
 * remplit à la création, client-document.mjs:990), puis le nom en kebab-case.
 */

import { MODULE_ID } from "../../constants.mjs";
import { mergeEntries, validateEntry, CONTENT_VERSION, ENTRY_KEYS, hasSelectors, resolveEntry, shapeSignature, applyRoles, locateSelector } from "../../core/content/content.mjs";
import { CONTENT, SOURCES, ALIASES, identityStamp, citesSelectors, declarationsOf, tablesStamp, SHIPPED_ROLES } from "../../content/index.mjs";
import { ENCHANTMENT_SOURCES } from "../../content/sources.mjs";
import { BASIC_ACTIONS } from "../../content/actions.mjs";
import { factsFor } from "../engine/facts.mjs";
import { scrollSpellOf } from "../items/scrolls.mjs";
import { isObjectToken } from "../movement/bodies.mjs";
import { monsterTextLayer } from "../../core/monsters/monster-layer.mjs";
import { sourceKeys } from "../../core/content/source-keys.mjs";
import { withoutDasSet } from "./vanilla-list.mjs";

export const OVERRIDES_SETTING = "contentOverrides";

/**
 * §117 : le contenu par objet ne s'applique qu'au niveau Intégral (runtime/engine/levels.mjs). Fermé, `contentOf` ne rend rien : chaque
 * objet garde le comportement de dnd5e et les règles générales du moteur.
 */
/** §416 : les identifiants des actions de base du moteur (content/actions.mjs) — leur entrée reste lue quand le contenu est fermé. */
const GENERAL_RULES = new Set(Object.values(BASIC_ACTIONS).map(a => a.identifier).filter(Boolean));
let contentEnabled = true;
export function setContentEnabled(enabled) {
  contentEnabled = !!enabled;
}

/** Les clés de faits que le cœur des conditions connaît (pour valider une entrée). */
export const KNOWN_FACTS = factsFor();

/** Un nom en identifiant, comme dnd5e le forme (utils.mjs:112, `formatIdentifier`). */
const kebab = name => String(name ?? "").replaceAll(/(\w+)([\\|/])(\w+)/g, "$1-$3").slugify({ strict: true });

/**
 * L'identifiant sous lequel un item est reconnu, et d'où il vient.
 *
 * §19.9 : un item premium sans identifiant (Ravenloft) en reçoit un à sa création sur une fiche — dnd5e 6 l'écrit d'après le nom
 * (documents/item.mjs:1146, `_preCreate`), donc d'après le nom TRADUIT par Babele : « morsure-vampirique ». On le reconnaît par
 * l'id de sa source (content/sources.mjs), sinon par son nom anglais, que Babele garde (`flags.babele.originalName`, 2.9.1).
 */
export function identifierOf(item) {
  if ( !item || (typeof item !== "object") ) return computeIdentifier(item);
  const sig = identifierSignature(item);
  const now = Date.now();
  const stamp = identityStamp();
  const hit = identifiers.get(item);
  if ( hit && (hit.sig === sig) && (hit.stamp === stamp) && ((now - hit.at) < IDENTIFIER_TTL_MS) ) return hit.value;
  const value = computeIdentifier(item);
  identifiers.set(item, { sig, at: now, stamp, value });
  return value;
}

/**
 * §527 (baileywiki's report, 2026-11-24): `identifierOf` runs for every item of every token on each vision refresh — several times
 * per frame while a token walks (`sightRefresh` → `grantAll` → `ownDarknessSight`, `devilsSightRange`). Computing it (name
 * `slugify`, source keys, scroll) took 1.8 s out of a 6 s walk on the bench. The result is kept per item as long as the fields it
 * reads are unchanged (signature); what it reads outside the item (sources registered by a module, a compendium index loaded later,
 * the spells scrolls know) is read again after one second at most — and at once when a module registers or withdraws sources or
 * aliases (`identityStamp`, content/index.mjs).
 */
const IDENTIFIER_TTL_MS = 1000;
const identifiers = new WeakMap();

function identifierSignature(item) {
  const owner = item.actor ?? ((item.parent?.documentName === "Actor") ? item.parent : null);
  const flags = item.flags ?? {};
  return [item.id, item.type, item.name, item.system?.identifier, item._stats?.compendiumSource, flags.dnd5e?.sourceId,
    flags.babele?.originalName, flags.ddbimporter?.originalName, flags.dnd5e?.spellLevel?.value, item.system?.activities?.size,
    JSON.stringify(flags[MODULE_ID]?.scroll ?? null), owner?.id, owner?._stats?.compendiumSource, owner?.flags?.dnd5e?.sourceId].join("\u0001");
}

/**
 * §579: an identifier another module declared to be the same thing under another name (`api.content.register(…, { aliases })`)
 * is read under the engine's identifier. Followed once, after everything else: a registered source (an exact document) is never
 * an alias. `alias` keeps the identifier the item would have had.
 */
function aliased(found) {
  const target = found.id ? ALIASES[found.id] : null;
  return target ? { id: target, from: "alias", alias: found.id } : found;
}

function computeIdentifier(item) {
  // §48 : un parchemin est reconnu sous l'identifiant du sort qu'il contient.
  const scroll = scrollSpellOf(item);
  if ( scroll ) return { id: ALIASES[scroll.identifier] ?? scroll.identifier, from: "scroll" };
  const sourceUuid = item?._stats?.compendiumSource ?? item?.flags?.dnd5e?.sourceId ?? null;
  // §277 : les sources livrées (content/sources.mjs) et celles qu'un autre module enregistre avec sa table.
  // §334 : d'abord « acteur.item » — un id d'item du Monster Manual est partagé entre créatures (« mmBite0000000000 ») ; la clé
  // « mmHomunculus0000.mmBite0000000000 » vise la morsure de l'Homoncule seule. La source d'un item embarqué désigne le compendium
  // des capacités, pas la créature : l'acteur se lit alors dans celui qui porte l'item (core/content/source-keys.mjs).
  const owner = item?.actor ?? ((item?.parent?.documentName === "Actor") ? item.parent : null);
  const key = sourceKeys({ itemSource: sourceUuid, itemId: item?.id ?? null, actorId: owner?.id ?? null,
    actorSource: owner?._stats?.compendiumSource ?? owner?.flags?.dnd5e?.sourceId ?? null }).find(k => k in SOURCES);
  const known = key ? SOURCES[key] : null;
  if ( known ) return { id: known, from: "source" };
  const own = item?.system?.identifier;
  // §579: the name the item had before it was renamed or translated — kept by the translation layer, else by an importer.
  const original = item?.flags?.babele?.originalName ?? item?.flags?.ddbimporter?.originalName;
  const translated = !!own && !!original && (own === kebab(item.name)) && (kebab(original) !== own);
  if ( own && !translated ) return aliased({ id: own, from: "item" });
  const source = sourceUuid ? fromUuidSync(sourceUuid, { strict: false }) : null;
  if ( source?.system?.identifier ) return aliased({ id: source.system.identifier, from: "compendium" });
  if ( original ) return aliased({ id: kebab(original), from: "name" });
  if ( own ) return aliased({ id: own, from: "item" });
  if ( item?.name ) return aliased({ id: kebab(item.name), from: "name" });
  return { id: null, from: null };
}

/**
 * §431 : la classe d'une aptitude, quand plusieurs classes partagent son identifiant — le SRD de dnd5e 6.1 donne `potent-spellcasting`
 * à l'option du Clerc (`phbClcPotentSpel`) comme à celle du Druide (`phbFuryPotentSpe`). D'abord `system.classIdentifier` (dnd5e 6.1,
 * data/item/feat.mjs:177, la classe qui a donné l'aptitude par avancement), puis l'item racine de l'avancement (dnd5e 6.0,
 * data/abstract/item-data-model.mjs:62), enfin le texte `requirements` (« Cleric », « Druid ») s'il nomme une classe de l'acteur, ou si
 * l'acteur n'a aucune classe (§433).
 * Rien de sûr : null.
 */
export function featureClassOf(item) {
  const own = item?.system?.classIdentifier;
  if ( own ) return own;
  const root = item?.system?.advancementRootItem;
  if ( root?.type === "class" ) return root.identifier ?? root.system?.identifier ?? null;
  if ( root?.type === "subclass" ) return root.system?.classIdentifier || null;
  const written = String(item?.system?.requirements ?? "").trim().toLowerCase();
  if ( !written ) return null;
  const classes = item?.actor?.classes ?? {};
  if ( classes[written] ) return written;
  // §433 : un acteur sans aucune classe (PNJ qui porte l'aptitude) — le texte seul fait foi, s'il tient en un mot (« Druid »).
  return (!Object.keys(classes).length && /^[a-z]+$/.test(written)) ? written : null;
}

/**
 * §431 : l'acteur a-t-il une aptitude de cet identifiant (ou de l'un d'eux) pour cette classe ? Une aptitude dont la classe est connue
 * et différente ne compte pas ; dont la classe est inconnue, compte si l'acteur a des niveaux dans la classe demandée.
 */
export function hasClassFeature(actor, ids, cls) {
  const wanted = [ids].flat();
  return Array.from(actor?.items ?? []).some(i => {
    if ( !wanted.includes(identifierOf(i).id) ) return false;
    const of = featureClassOf(i);
    return of ? (of === cls) : !!actor?.classes?.[cls];
  });
}

/**
 * O5b (§340) : les identifiants des objets dont un enchantement actif est posé sur cet item — par l'id de l'effet d'enchantement
 * (content/sources.mjs, `ENCHANTMENT_SOURCES` : il reste celui de l'effet d'origine), sinon par l'objet qui l'a posé
 * (`system.origin.activity`, activity/enchant.mjs), quand il existe encore.
 */
export function enchantmentSourcesOf(item) {
  const out = [];
  const effects = item?.effects;
  if ( !effects || (typeof effects[Symbol.iterator] !== "function") ) return out;
  for ( const effect of effects ) {
    // O9h (§363) : un profil de l'objet activé à la place d'un enchantement de soi (runtime/spells/enchant.mjs) porte sa propre marque de profil —
    // dnd5e ne le compte pas comme appliqué.
    const ownProfile = effect?.flags?.dnd5e?.enchantmentProfile === effect?.id;
    if ( (effect?.type !== "enchantment") || effect.disabled || ((effect.isAppliedEnchantment === false) && !ownProfile) ) continue;
    let id = ENCHANTMENT_SOURCES[effect.id] ?? null;
    if ( !id ) {
      const activity = effect.system?.origin?.activity ?? effect.origin ?? "";
      const itemUuid = String(activity).replace(/\.Activity\.[^.]+$/, "");
      const source = itemUuid ? fromUuidSync(itemUuid, { strict: false }) : null;
      if ( source && (source !== item) && (source.documentName === "Item") ) id = identifierOf(source).id;
    }
    if ( id && !out.includes(id) ) out.push(id);
  }
  return out;
}

/**
 * O5b (§340) : ce que les enchantements d'un item lui apportent — l'entrée `<identifiant>-enchanted` de l'objet qui l'enchante (Tueuse
 * de dragons, Vengeresse sacrée…). Un nom à part : l'objet qui pose l'enchantement, s'il reste sur la fiche, ne déclenche rien lui-même.
 */
function enchantmentLayer(item) {
  // An enchanting item on the world's "without DAS" list brings nothing to what it enchants either.
  const listed = withoutDasSet();
  const entries = enchantmentSourcesOf(item).filter(id => !listed.has(id)).map(id => CONTENT[`${id}-enchanted`]).filter(Boolean);
  return entries.length ? mergeEntries(entries) : null;
}

/**
 * La surcouche du monde déjà lue, et le `game.settings` où elle l'a été. `contentOf` la demande pour chaque item (des centaines de
 * sites, dont des balayages de tous les objets d'une fiche), et lire un réglage de monde n'est pas gratuit : le cœur le cherche
 * parmi tous les réglages du monde à chaque lecture. Elle n'est donc lue qu'une fois, jusqu'à ce que le réglage change
 * (`forgetWorldOverrides`, à son `onChange` : runtime/content/content.mjs).
 */
let read = null;

/** Le réglage a changé : la surcouche sera relue à la prochaine demande. */
export function forgetWorldOverrides() {
  read = null;
}

/** La surcouche du monde : `{ identifiant: entrée }`, tenue par le MJ. Ne pas modifier l'objet rendu : il est partagé. */
export function worldOverrides() {
  // `game.settings` est le même objet toute la session ; s'il a changé (un autre monde simulé), ce qui a été lu ne vaut plus.
  if ( read && (read.settings === game.settings) ) return read.entries;
  const stored = game.settings.get(MODULE_ID, OVERRIDES_SETTING);
  const valid = stored && (typeof stored === "object") && (stored.v === CONTENT_VERSION);
  const entries = (valid ? stored.entries : null) ?? {};
  read = { settings: game.settings, entries, selected: new Set(Object.keys(entries).filter(id => hasSelectors(entries[id]))) };
  return read.entries;
}

/** Écrit (ou retire, avec `null`) l'entrée d'un identifiant dans la surcouche du monde. MJ uniquement. */
export async function setWorldOverride(identifier, entry) {
  const entries = { ...worldOverrides() };
  if ( entry === null ) delete entries[identifier];
  else {
    const errors = validateEntry(entry, { facts: KNOWN_FACTS });
    if ( errors.length ) throw new Error(`${identifier}: ${errors.join("; ")}`);
    entries[identifier] = entry;
  }
  await game.settings.set(MODULE_ID, OVERRIDES_SETTING, { v: CONTENT_VERSION, entries });
  forgetWorldOverrides();   // l'`onChange` du réglage le fait aussi ; ici pour qui lit juste après l'écriture
  return entries[identifier] ?? null;
}

/** Le rang de chaque clé d'entrée dans le schéma : l'ordre des clés de la couche d'un item. */
const KEY_RANK = new Map(ENTRY_KEYS.map((key, rank) => [key, rank]));

/**
 * Les clés d'entrée que portent les flags d'un item, dans l'ordre du schéma. On parcourt les flags (une poignée, souvent aucun),
 * pas les centaines de clés du schéma : `contentOf` passe ici pour chaque item, et la Barre le demande pour chaque objet de la
 * fiche, plusieurs fois par case (mesuré en jeu sur une fiche de 129 objets : 1 160 ms pour dix sélections, tout dans cette
 * boucle).
 * @param {object} flags
 * @returns {string[]}
 */
export function entryKeysOf(flags) {
  const keys = [];
  for ( const key in flags ) if ( KEY_RANK.has(key) ) keys.push(key);
  return (keys.length > 1) ? keys.sort((a, b) => KEY_RANK.get(a) - KEY_RANK.get(b)) : keys;
}

/** Ce qu'un item porte lui-même, validé ; une entrée fausse est ignorée (et signalée). */
function itemLayer(item) {
  const flags = item?.flags?.[MODULE_ID];
  if ( !flags || (typeof flags !== "object") ) return null;
  const keys = entryKeysOf(flags);
  if ( !keys.length ) return null;
  const layer = {};
  for ( const key of keys ) layer[key] = flags[key];
  const errors = validateEntry(layer, { facts: KNOWN_FACTS });
  if ( errors.length ) {
    console.warn(`${MODULE_ID} | ${item.name}: flags ignored — ${errors.join("; ")}`);
    return null;
  }
  return layer;
}

/** What a selector's words can match on an activity besides its name: save/check abilities, damage/healing types, attack kind. */
function activityTags(a) {
  const tags = new Set();
  for ( const ability of (a.save?.ability ?? []) ) tags.add(ability);
  if ( typeof a.check?.ability === "string" && a.check.ability ) tags.add(a.check.ability);
  for ( const part of [...(a.damage?.parts ?? []), ...(a.healing ? [a.healing] : [])] ) for ( const type of (part?.types ?? []) ) tags.add(type);
  for ( const kind of [a.attack?.type?.value, a.attack?.type?.classification] ) if ( kind ) tags.add(kind);
  return [...tags].filter(t => typeof t === "string");
}

/**
 * §580: what role selectors resolve against — the activities and the effects of the item, in the order its sheet shows them
 * (`sort`, then the order of the data). The name is the one written in the data (`_source`), not dnd5e's default label. `tags`:
 * what a selector's data words match (abilities, damage types, attack kind; an effect's statuses); `effects` of an activity: the
 * item's effects it applies.
 * @returns {import("../../core/content/selectors.mjs").ItemShape}
 */
export function shapeOf(item) {
  const bySort = (a, b) => (a.sort ?? 0) - (b.sort ?? 0);
  const activities = Array.from(item?.system?.activities ?? []).sort(bySort);
  const effects = Array.from(item?.effects ?? []).sort(bySort);
  return {
    activities: activities.map(a => ({ id: a.id ?? a._id, type: a.type, name: a._source?.name ?? a.name ?? "", tags: activityTags(a),
      effects: Array.from(a.effects ?? []).map(e => e?._id ?? e?.id ?? null).filter(Boolean) })),
    effects: effects.map(e => ({ id: e.id ?? e._id, name: e._source?.name ?? e.name ?? "", tags: Array.from(e.statuses ?? []) }))
  };
}

/**
 * §580: the tables' layer of an item whose identifier cites role selectors — each table (shipped, then registered, in order)
 * resolved against the item, then merged: a selector of a later table and an id of an earlier one meet as ids, as the merge
 * expects. Kept per item until its activities or effects change (ids, types, names, order) or a table is registered.
 */
const resolvedTables = new WeakMap();

function tablesLayer(item, id) {
  const shape = shapeOf(item);
  const sig = `${id}\u0001${tablesStamp()}\u0001${shapeSignature(shape)}`;
  const hit = resolvedTables.get(item);
  if ( hit?.sig === sig ) return hit.value;
  const tables = declarationsOf(id).map(({ source, entry }) => ({ source, ...resolveEntry(entry, shape) }));
  const value = { entry: mergeEntries(tables.map(t => t.entry)), tables };
  resolvedTables.set(item, { sig, value });
  return value;
}

/**
 * §597: whether an item carries an activity or an effect of this id — a Foundry collection (`has`), or plain data (tests, sources).
 */
function carriesId(item, id) {
  return inList(item?.system?.activities, id) || inList(item?.effects, id);
}
function inList(list, id) {
  if ( !list ) return false;
  if ( typeof list.has === "function" ) return list.has(id);
  if ( Array.isArray(list) ) return list.some(x => (x?.id ?? x?._id) === id);
  return (typeof list === "object") && (id in list);
}

/** §597: how many times a role fallback was resolved on an item (tests: the id path never gets here). */
let roleResolutions = 0;
export const roleResolutionCount = () => roleResolutions;

/**
 * §597: the entry of the tables with its `roles` applied (core/content/roles.mjs). THE ID PATH: when every id of `roles` is on the item
 * — the official item, and every copy that kept its ids — the entry is returned as it is, the same object, and no selector is read.
 * Only when one is missing are the fallbacks resolved, all or nothing, kept per item until its shape or the tables change.
 */
const rolesApplied = new WeakMap();

/** The fallbacks that apply to an identifier's tables entry: the shipped ones (kept beside the table), then a registered table's own. */
const rolesFor = (id, entry) => (entry?.roles ? { ...SHIPPED_ROLES[id], ...entry.roles } : (SHIPPED_ROLES[id] ?? null));

/** The ids of each identifier's shipped fallbacks, listed once: the id path walks a plain array (measured, §597). */
const SHIPPED_ROLE_IDS = new Map(Object.entries(SHIPPED_ROLES).map(([id, roles]) => [id, Object.keys(roles)]));

function withRoles(item, id, entry) {
  if ( !entry ) return entry;
  const ids = entry.roles ? Object.keys(rolesFor(id, entry)) : SHIPPED_ROLE_IDS.get(id);
  if ( !ids ) return entry;
  const activities = item?.system?.activities;
  const effects = item?.effects;
  for ( let i = 0; i < ids.length; i++ ) {
    if ( activities?.has?.(ids[i]) || effects?.has?.(ids[i]) || carriesId(item, ids[i]) ) continue;
    return rolesOn(item, entry, rolesFor(id, entry)).entry;
  }
  return entry;
}

/** The fallbacks of an entry resolved on an item: `{entry, roles}` (the report of applyRoles). */
function rolesOn(item, entry, roles) {
  const shape = shapeOf(item);
  const sig = `${tablesStamp()}|${shapeSignature(shape)}`;
  const hit = rolesApplied.get(item);
  if ( (hit?.sig === sig) && (hit.source === entry) ) return hit.value;
  const value = applyRoles(entry, id => carriesId(item, id), selector => { roleResolutions++; return locateSelector(selector, shape); }, roles);
  rolesApplied.set(item, { sig, source: entry, value });
  return value;
}

/** §580: a layer read outside the tables (world override, item flags, enchantment), resolved against the item when it cites selectors. */
const resolvedLayer = (item, layer, cites=hasSelectors(layer)) => ((layer && cites) ? resolveEntry(layer, shapeOf(item)) : { entry: layer, unresolved: [], resolved: [] });

/** The world override of an identifier, its selectors resolved against the item. */
function worldLayer(item, id) {
  const layer = id ? worldOverrides()[id] ?? null : null;
  return resolvedLayer(item, layer, !!layer && read.selected.has(id));
}

/**
 * Whether an item (or an identifier) is on the world's "without DAS" list (adapter/content/vanilla-list.mjs): always used by dnd5e alone,
 * no rule read. By identifier, the one `identifierOf` reads the item under (alias followed, a scroll under its spell): every copy
 * of the item in the world, on every sheet.
 * @param {Item|string} subject
 */
export function withoutDasOf(subject) {
  const listed = withoutDasSet();
  if ( !listed.size || !subject ) return false;
  const id = (typeof subject === "string") ? subject : identifierOf(subject).id;
  return !!id && listed.has(id);
}

const NO_LAYERS = Object.freeze({ text: false, enchant: false, module: false, world: false, item: false });

/**
 * L'entrée effective d'un item, couches combinées. `null` si rien n'est déclaré nulle part.
 * `withoutDas`: the item is on the world's "without DAS" list — THE point where its passive rules are cut: no layer is read (NPC
 * text, enchantment, tables, world override, item flags), so nothing that reads an item's content (auras, bonuses, reactions and
 * triggers, data fixes, zones…) finds anything. `layersOf` still shows what would be read (the verdict says both).
 * @returns {{entry: object|null, identifier: string|null, layers: {module: boolean, world: boolean, item: boolean}, withoutDas?: boolean}}
 */
export function contentOf(item) {
  const { id } = identifierOf(item);
  if ( id && withoutDasSet().has(id) ) return { identifier: id, entry: null, layers: NO_LAYERS, withoutDas: true };
  if ( !contentEnabled ) {
    // §416 : une action de base du moteur est une règle générale (niveau Assisté), pas le contenu d'un objet — sans le choix exclusif de
    // l'Attaque à mains nues, une Lutte ratée posait À terre ET Agrippé à ce niveau.
    const general = (id && GENERAL_RULES.has(id)) ? (CONTENT[id] ?? null) : null;
    return { identifier: id, entry: general ? mergeEntries([general]) : null, layers: { text: false, module: !!general, world: false, item: false } };
  }
  // §580: an identifier no table cites a selector under (nearly all of them) is read straight from `CONTENT`.
  // §597: then the role fallbacks of the shipped rules, read only when an id they cite is missing from the item.
  const module = withRoles(item, id, !id ? null : (citesSelectors(id) ? tablesLayer(item, id).entry : (CONTENT[id] ?? null)));
  const layers = { text: textLayer(item), enchant: resolvedLayer(item, enchantmentLayer(item)).entry, module, world: worldLayer(item, id).entry,
    item: resolvedLayer(item, itemLayer(item)).entry };
  return {
    identifier: id,
    entry: mergeEntries([layers.text, layers.enchant, layers.module, layers.world, layers.item]),
    layers: { text: !!layers.text, enchant: !!layers.enchant, module: !!layers.module, world: !!layers.world, item: !!layers.item }
  };
}

/** Whether per-item content applies at the current automation level (§117). */
export const contentApplies = () => contentEnabled;

/**
 * The layers `contentOf` merges, apart and unmerged, whatever the automation level — for the item verdict (adapter/content/verdict.mjs).
 * Each layer comes with its role selectors resolved against the item (§580): the ones that found nothing (`unresolved`, with why)
 * and the ones that did (`resolved`, with the id).
 * `tables`: what each table says under the identifier, shipped first (`source` null), then registered ones in order.
 * @returns {{identifier: {id: string|null, from: string|null, alias?: string}, text: object|null,
 *   enchant: {entry: object|null, unresolved: object[]}, tables: Array<{source: string|null, entry: object|null, unresolved: object[]}>,
 *   world: {entry: object|null, unresolved: object[]}, item: {entry: object|null, unresolved: object[]}}}
 */
export function layersOf(item) {
  const identifier = identifierOf(item);
  const shape = shapeOf(item);
  return { identifier, text: textLayer(item), enchant: resolvedLayer(item, enchantmentLayer(item)),
    // §597: each table with its role fallbacks applied, and which of the id or the selector designated each one (`roles`).
    tables: declarationsOf(identifier.id).map(({ source, entry }) => {
      const resolved = resolveEntry(entry, shape);
      const fallbacks = source ? (resolved.entry?.roles ?? null) : (SHIPPED_ROLES[identifier.id] ?? null);
      const { entry: final, roles } = fallbacks ? applyRoles(resolved.entry, id => carriesId(item, id), selector => locateSelector(selector, shape), fallbacks)
        : { entry: resolved.entry, roles: [] };
      return { source, ...resolved, entry: final, roles };
    }),
    world: worldLayer(item, identifier.id), item: resolvedLayer(item, itemLayer(item)) };
}

/** Une couche (objet) porte-t-elle cette clé ? Le test de `mergeEntries` (core/content/merge.mjs). */
const carries = (layer, key) => !!layer && (typeof layer === "object") && (key in layer);

/**
 * Une des couches de l'item porte-t-elle la clé `key` ? Les mêmes couches que `contentOf`, sans les fusionner : l'entrée composée
 * n'a que des clés qu'une couche porte, donc « non » ici veut dire `contentOf(item).entry?.[key] === undefined`. Pour qui cherche
 * une clé rare sur tous les objets d'une fiche (la vue, à chaque rafraîchissement) : la fusion n'est faite que pour l'objet qui la
 * déclare. Rien n'est gardé : l'item, ses effets, la surcouche et les tables sont relus à chaque appel.
 * @param {Item} item
 * @param {string} key                 Une clé d'entrée (`ENTRY_KEYS`).
 * @param {object} [overrides]         `worldOverrides()` déjà lu par l'appelant, pour une suite d'items.
 * @returns {boolean}
 */
export function declaresKey(item, key, overrides=worldOverrides()) {
  const { id } = identifierOf(item);
  if ( id && withoutDasSet().has(id) ) return false;
  if ( id && (carries(CONTENT[id], key) || carries(overrides[id], key)) ) return true;
  if ( carries(item?.flags?.[MODULE_ID], key) ) return true;
  if ( enchantmentSourcesOf(item).some(source => carries(CONTENT[`${source}-enchanted`], key)) ) return true;
  return carries(textLayer(item), key);
}

/**
 * K1 (SPEC §322) : la couche la plus basse, lue dans le texte anglais d'origine d'une capacité de PNJ (`core/monsters/monster-text.mjs`) —
 * sauvegarde répétée à la fin de ses tours, second échec, fin sur dégâts ; K2 (§323) : mort à 0 PV, paliers de PV ; K3 (§324) : un seul effet. Le contenu livré, la surcouche du monde ou le flag de
 * l'item la remplacent dès qu'ils déclarent leurs propres `triggers`. Pas pour un sort (sa copie suit les règles du sort) ni pour un
 * personnage. Mise en cache par item et texte.
 */
const textCache = new Map();

/** §461 : portée, gabarit et cible d'une activité, tels que la donnée les écrit (la source : pas de portée préparée ni de formule). */
const activityShape = a => ({ range: { value: a.range?.value ?? null, units: a.range?.units ?? "", special: a.range?.special ?? "" },
  template: a.target?.template?.type ? { type: a.target.template.type, size: a.target.template.size ?? "", units: a.target.template.units ?? "",
    count: a.target.template.count ?? "" } : false,
  target: { type: a.target?.affects?.type ?? "", count: a.target?.affects?.count ?? "", special: a.target?.affects?.special ?? "" } });

function textLayer(item) {
  if ( (item?.actor?.type !== "npc") || (item.type === "spell") ) return null;
  const html = item.flags?.babele?.originalPayload?.description ?? item.system?.description?.value ?? "";
  if ( !html ) return null;
  const key = `${item.uuid}|${html.length}|${item.effects?.size ?? 0}`;
  if ( textCache.has(key) ) return textCache.get(key);
  // §460 : le calcul est pur (core/monsters/monster-layer.mjs), partagé avec l'ATLAS.
  const layer = monsterTextLayer({ html, identifier: identifierOf(item).id, swallow: !!CONTENT[identifierOf(item).id]?.swallow,
    effects: (item.effects?.contents ?? []).map(e => ({ id: e.id, statuses: [...(e.statuses ?? [])], changes: e.changes ?? [] })),
    activities: Array.from(item.system?.activities ?? []).map(a => ({ id: a.id, name: a.name ?? "", type: a.type,
      activation: { type: a.activation?.type, condition: a.activation?.condition ?? "" }, effects: (a.effects ?? []).map(e => e._id ?? e.id),
      onSave: a.damage?.onSave ?? null, ...activityShape(a._source ?? a) })) });
  if ( textCache.size > 2000 ) textCache.clear();
  textCache.set(key, layer);
  return layer;
}

/** §53 : l'entrée d'un identifiant sans item (une potion détruite en étant bue) : contenu du module < surcouche du monde. */
export function entryOfIdentifier(id) {
  if ( !contentEnabled ) return null;
  if ( !id || withoutDasSet().has(id) ) return null;
  const world = worldOverrides()[id] ?? null;
  // §580: no item, so no activity a role selector could designate — what cites one is left out.
  const NOTHING = { activities: [], effects: [] };
  const tables = citesSelectors(id) ? mergeEntries(declarationsOf(id).map(d => resolveEntry(d.entry, NOTHING).entry)) : (CONTENT[id] ?? null);
  return mergeEntries([tables, (world && read.selected.has(id)) ? resolveEntry(world, NOTHING).entry : world]);
}

/**
 * L'item qui a lancé une copie de sort (`flags.dnd5e.cachedFor` = uuid relatif de son activité d'incantation,
 * activity/cast.mjs:118-145), ou null. Une créature qui « lance Immobilisation de personne » par une capacité
 * (une créature d'un module tiers) y déclare ce que SA version ajoute au sort : les étapes d'issue du sort
 * lisent aussi celles de cet item (adapter/engine/usage.mjs, `outcomeStepsOf`).
 */
export function castItemOf(item) {
  const cached = item?.flags?.dnd5e?.cachedFor;
  const m = (typeof cached === "string") ? cached.match(/Item.([A-Za-z0-9]{16}).Activity.[A-Za-z0-9]{16}$/) : null;
  return m ? (item.actor?.items?.get(m[1]) ?? null) : null;
}

/**
 * §438 : la règle d'invocation (`summon`) d'un item, et celle de l'item qui l'a lancé quand c'est une copie de sort (`castItemOf`), la
 * seconde l'emportant. Le Compagnon sauvage du Manuel des joueurs 3.0.0 n'invoque plus lui-même : son activité « cast » lance Appel de
 * familier, et le familier a pour origine (`flags.dnd5e.summon.origin`) la copie du sort — ce que déclare `wild-companion` (part au
 * Repos long) doit encore s'appliquer. Null si aucun des deux ne déclare rien.
 */
export function summonRuleOf(item) {
  if ( !item ) return null;
  const own = contentOf(item).entry?.summon ?? null;
  const caster = castItemOf(item);
  const from = caster ? (contentOf(caster).entry?.summon ?? null) : null;
  return (own || from) ? { ...(own ?? {}), ...(from ?? {}) } : null;
}

/** Pour l'inspection en jeu : ce que chaque item d'un acteur déclare, et d'où. */
export function inspect(actor) {
  return (actor?.items ?? []).map(item => {
    const { id, from } = identifierOf(item);
    const { entry, layers } = contentOf(item);
    return { item: item.name, identifier: id, identifierFrom: from, layers, entry };
  }).filter(r => r.entry);
}

/**
 * §123 : l'unité de portée d'une activité, corrigée par le contenu quand les données se trompent (`ranges`, §16.43) — Imposition des
 * mains et la trousse de soins sont « personnelles » dans le Manuel des joueurs alors qu'elles touchent une créature. Ce qui décide
 * « sur soi » (visée au clic, plan de la carte) lit ceci, pas `activity.range.units`.
 */
export function rangeUnitsOf(activity) {
  const fixed = activity?.item ? contentOf(activity.item).entry?.ranges?.[activity.id] : null;
  if ( fixed?.units ) return fixed.units;
  const units = activity?.range?.units ?? null;
  // Règle générale : un SOIN « personnel » qui vise une créature — une seule, sans zone — vise en fait une autre créature (ou soi).
  // Relevé du Manuel des joueurs (2026-10-10) : Imposition des mains, Main guérisseuse, Ultime miséricorde, Toucher du médecin,
  // Ralliement, Champ protecteur, Éclat protecteur amélioré, Interception — toutes soignaient le lanceur, quelle que soit la cible.
  // Sans portée connue (null) : la visée s'ouvre (soi compris), sans contrôle de distance — `ranges` la précise quand le texte la donne.
  const affects = activity?.target?.affects;
  const one = !activity?.target?.template?.type && ["", "1"].includes(String(affects?.count ?? "").trim());
  if ( (units !== "self") || !one ) return units;
  if ( (activity?.type === "heal") && HEAL_TARGETS.includes(affects?.type) ) return null;
  // §124 : de même une capacité qu'un joueur lance lui-même (action, action Bonus), hors soin et hors attaque (une attaque se vise
  // déjà), dont le moteur n'a pas de règle — Paume vibratoire (fin des vibrations), Toucher restaurateur, Bastion de la loi, Nimbe
  // sacré, Champion ancestral, ordre au compagnon du Rôdeur, Murmures psychiques : sans cible désignée, rien ne se passait. Celles que
  // le moteur prend en charge (Déluge de coups, Transposition du filou, Prêtre de guerre…) gardent leur propre circuit.
  if ( (activity?.type !== "attack") && PLAYER_ACTIVATIONS.includes(activity?.activation?.type)
    && TARGETS.includes(affects?.type) && !contentOf(activity.item).entry ) return null;
  // §253 : un piège (PNJ au type de créature « Trap » des pièges du DMG 2024, ou token objet du moteur) a une portée « personnelle »
  // dans les données mais frappe une créature : lancé à la main sans cible désignée, la visée s'ouvre (rien ne se passait).
  if ( TARGETS.includes(affects?.type) && trapLike(activity?.actor) ) return null;
  return units;
}

const TRAP_TYPE = /^(traps?|pièges?)$/i;

/** §253 : un acteur piège — type de créature personnalisé « Trap » (DMG 2024), ou le token d'un objet du moteur. */
export function trapLike(actor) {
  const type = actor?.system?.details?.type;
  if ( (type?.value === "custom") && TRAP_TYPE.test(String(type.custom ?? "").trim()) ) return true;
  return isObjectToken(actor?.token);
}

/** §124 : les activations qu'un joueur déclenche lui-même (pas une réaction, pas un supplément au coup). */
const PLAYER_ACTIVATIONS = ["action", "bonus"];
/** §124 : les cibles qui désignent une créature (ou un objet) autre que le lanceur. */
const TARGETS = ["creature", "creatureOrObject", "ally", "willing", "any", "enemy", "object"];

/** Les cibles d'un soin qui désignent une autre créature que le lanceur. */
const HEAL_TARGETS = ["creature", "creatureOrObject", "ally", "willing", "any"];
