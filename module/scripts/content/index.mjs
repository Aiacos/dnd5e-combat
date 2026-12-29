/**
 * Le contenu livré avec le module, en une table par identifiant dnd5e (core/content/content.mjs pour le
 * schéma, SPEC §13.4 pour la surcouche). Mettre à jour ce dossier met à jour tous les acteurs
 * du monde, PJ et PNJ, sans rien écrire sur leurs fiches.
 *
 * Un autre module peut ajouter sa propre table (créatures d'une campagne, options d'un supplément) : `registerTable(source,
 * table)`, appelée par l'API publique `api.content.register` ou le hook `dnd5e-combat.registerContent` (runtime/content/content.mjs).
 * Chaque table enregistrée est fusionnée par-dessus le contenu livré, entrée par entrée (`mergeEntries`), dans l'ordre des
 * enregistrements. `SHIPPED` reste le contenu livré seul ; `CONTENT` est le contenu en vigueur, que tout le moteur lit.
 */

import { TRIGGERS } from "./triggers.mjs";
import { AURAS } from "./auras.mjs";
import { EMANATIONS, REGENERATIONS, FORTITUDES, MONSTER_BASIC_ACTIONS, NO_OPPORTUNITY, DRAINS, SWALLOWS, SPACE_SHARERS } from "./emanations.mjs";
import { CHOICES } from "./choices.mjs";
import { TARGETS, EFFECT_EXPIRIES, USAGE_LIMITS, ENCHANT_TARGETS, PACTS, WEAPON_ABILITIES } from "./targets.mjs";
import { TRACES, TRACE_RULES } from "./traces.mjs";
import { TELEPORTS } from "./teleports.mjs";
import { MAGICAL, ANTIMAGIC_ZONES, ANTIMAGIC_ZONE_LASTS } from "./antimagic.mjs";
import { ABSORBS } from "./absorbs.mjs";
import { SUMMONS, PLACES_SUMMONS, TARGETED_SUMMONS } from "./summons.mjs";
import { MOVABLES } from "./movables.mjs";
import { LIGHTS, REVEALS_INVISIBLE } from "./lights.mjs";
import { TETHERS } from "./tethers.mjs";
import { BANISHES, ENDS_WHEN, WARDS_CONDITIONS } from "./endings.mjs";
import { DAMAGE_SHIELDS, HIT_DICE_HEALS } from "./defenses.mjs";
import { BREAKS_ON, NO_REACTIONS, ACTION_OR_BONUS, SINGLE_ATTACK, SPELL_FAILURES, NO_ATTACKS_OR_SPELLS, NO_SPELLS, KNOWN_TO_ORIGIN, CONTROL, CURES, FIGHTING_ADVANTAGE, SAVED_EFFECTS, SIZE_CHANGES, ORDER_LISTS, FLEE_ON_FAILED_SAVE } from "./spells.mjs";
import { PHANDELVER } from "./phandelver.mjs";
import { ADVENTURES_IN_FAERUN } from "./adventures-in-faerun.mjs";
import { HEROES_OF_FAERUN } from "./heroes-of-faerun.mjs";
import { HEROES_OF_FAERUN_F3 } from "./heroes-of-faerun-f3.mjs";
import { HEROES_OF_FAERUN_F4 } from "./heroes-of-faerun-f4.mjs";
import { HEROES_OF_FAERUN_F6 } from "./heroes-of-faerun-f6.mjs";
import { HEROES_OF_FAERUN_F7 } from "./heroes-of-faerun-f7.mjs";
import { HEROES_OF_FAERUN_F8 } from "./heroes-of-faerun-f8.mjs";
import { HEROES_OF_FAERUN_F8_A } from "./heroes-of-faerun-f8-a.mjs";
import { HEROES_OF_FAERUN_F8_B1 } from "./heroes-of-faerun-f8-b1.mjs";
import { HEROES_OF_FAERUN_F8_B2 } from "./heroes-of-faerun-f8-b2.mjs";
import { HEROES_OF_FAERUN_F8_C } from "./heroes-of-faerun-f8-c.mjs";
import { HEROES_OF_FAERUN_F8_MYTHAL } from "./heroes-of-faerun-f8-mythal.mjs";
import { RAVENLOFT } from "./ravenloft.mjs";
import { MONSTER_MANUAL_FEATURES } from "./monster-manual-features.mjs";
import { RAVENLOFT_FEATURES } from "./ravenloft-features.mjs";
import { TASHAS } from "./tashas.mjs";
import { TOMB_OF_ANNIHILATION } from "./tomb-of-annihilation.mjs";
import { ARCANA_UNLEASHED } from "./arcana-unleashed.mjs";
import { DUNGEON_MASTERS_GUIDE_SECOND_LOT } from "./dungeon-masters-guide-second-lot.mjs";
import { PLAYERS_HANDBOOK_SECOND_LOT } from "./players-handbook-second-lot.mjs";
import { MONSTERS } from "./monsters.mjs";
import { ROGUE } from "./rogue.mjs";
import { FIGHTER } from "./fighter.mjs";
import { BARBARIAN } from "./barbarian.mjs";
import { CANTRIPS } from "./cantrips.mjs";
import { MONK } from "./monk.mjs";
import { PALADIN } from "./paladin.mjs";
import { RANGER } from "./ranger.mjs";
import { CLERIC } from "./cleric.mjs";
import { WIZARD } from "./wizard.mjs";
import { WARLOCK } from "./warlock.mjs";
import { DRUID } from "./druid.mjs";
import { SPECIES } from "./species.mjs";
import { FEATS } from "./feats.mjs";
import { SORCERER } from "./sorcerer.mjs";
import { BARD } from "./bard.mjs";
import { SPELL_RULES } from "./spell-rules.mjs";
import { GEAR } from "./gear.mjs";
import { ITEM_FIXES } from "./item-fixes.mjs";
import { GM_ALERTS } from "./gm-alerts.mjs";
import { mergeEntries, hasSelectors } from "../core/content/content.mjs";
import { SOURCE_IDENTIFIERS } from "./sources.mjs";
import { ROLES } from "./roles.mjs";
import { BURSTS, RECASTS, TURN_STARTS, BOLTS, OBSCURES, HEAL_MAX, DUPLICATES, SAVE_ADVANTAGES, ON_FELL, BONUS_ATTACKS, REACTIVE_SPELLS, FREE_SOMATIC, WEAPON_MATERIALS, WEAPON_FOCI, PROJECTILES, LEAPS } from "./bursts.mjs";

/**
 * Les tables « par brique » : une table (`identifiant → valeur`, ou une liste d'identifiants : la valeur `true`) et la clé d'entrée
 * qu'elle remplit, dans l'ordre où elles s'écrivent. Clé `null` : la valeur est un morceau d'entrée, recopié tel quel (liens).
 */
export const BRICKS = Object.freeze([
  [TRIGGERS, "triggers"], [AURAS, "aura"], [EMANATIONS, "emanation"], [REGENERATIONS, "regeneration"],
  [FORTITUDES, "fortitude"], [MONSTER_BASIC_ACTIONS, "basicActions"], [NO_OPPORTUNITY, "noOpportunity"], [DRAINS, "drain"],
  [SWALLOWS, "swallow"], [SPACE_SHARERS, "sharesSpace"], [PLACES_SUMMONS, "placesSummons"], [TARGETED_SUMMONS, "targetedSummon"], [CHOICES, "choice"],
  [TARGETS, "targets"], [EFFECT_EXPIRIES, "effectsExpire"], [USAGE_LIMITS, "usageLimits"],
  [ENCHANT_TARGETS, "enchantTarget"], [PACTS, "pact"], [WEAPON_ABILITIES, "weaponAbilityIfHigher"], [TRACES, "trace"], [TRACE_RULES, "trace"], [TELEPORTS, "teleport"],
  [ABSORBS, "absorb"], [SUMMONS, "summon"], [MOVABLES, "movable"], [BURSTS, "burst"], [RECASTS, "recast"], [BOLTS, "bolt"],
  [OBSCURES, "obscures"], [LIGHTS, "light"], [REVEALS_INVISIBLE, "revealsInvisible"], [HEAL_MAX, "healMax"],
  [DUPLICATES, "duplicates"], [SAVE_ADVANTAGES, "saveAdvantage"], [ON_FELL, "onFell"], [REACTIVE_SPELLS, "reactiveSpell"], [FREE_SOMATIC, "freeSomatic"],
  [WEAPON_MATERIALS, "weaponMaterial"], [WEAPON_FOCI, "weaponFocus"],
  [PROJECTILES, "projectiles"], [LEAPS, "leap"], [BONUS_ATTACKS, "bonusAttack"], [TURN_STARTS, "atTurnStart"],
  [TETHERS, null], [DAMAGE_SHIELDS, "damageShield"], [HIT_DICE_HEALS, "hitDiceHeal"], [BREAKS_ON, "breaksOn"],
  [NO_REACTIONS, "noReactions"], [ACTION_OR_BONUS, "actionOrBonus"], [SINGLE_ATTACK, "singleAttack"], [SPELL_FAILURES, "spellFailure"], [NO_ATTACKS_OR_SPELLS, "noAttacksOrSpells"], [NO_SPELLS, "noSpells"], [KNOWN_TO_ORIGIN, "knownToOrigin"], [CURES, "cures"],
  [FIGHTING_ADVANTAGE, "advantageIfFighting"], [SAVED_EFFECTS, "savedEffects"], [SIZE_CHANGES, "resize"],
  [ORDER_LISTS, "orders"], [ENDS_WHEN, "endsWhen"], [BANISHES, "banishes"], [WARDS_CONDITIONS, "wardsConditions"],
  [GM_ALERTS, "gmAlert"], [MAGICAL, "magical"], [ANTIMAGIC_ZONES, "antimagicZone"], [ANTIMAGIC_ZONE_LASTS, "zoneLasts"]
].map(Object.freeze));

/**
 * Les tables d'entrées complètes, fusionnées par-dessus les briques dans cet ordre (`mergeEntries`) : la fuite par la Réaction
 * (§147), les options de Ravenloft (§19.9), les classes et espèces du Manuel des joueurs (§20), les dons (§129), les sorts à
 * règles multiples (§37), les objets (§49), les corrections de leur donnée (§335).
 */
export const ENTRY_TABLES = Object.freeze([
  FLEE_ON_FAILED_SAVE, CONTROL, RAVENLOFT, TASHAS, MONSTERS, ROGUE, FIGHTER, BARBARIAN, CANTRIPS, MONK, PALADIN, RANGER, CLERIC, WIZARD, WARLOCK,
  DRUID, SPECIES, FEATS, SORCERER, BARD, SPELL_RULES, GEAR, ITEM_FIXES, PHANDELVER, TOMB_OF_ANNIHILATION, ADVENTURES_IN_FAERUN,
  HEROES_OF_FAERUN, HEROES_OF_FAERUN_F3, HEROES_OF_FAERUN_F4, HEROES_OF_FAERUN_F6, HEROES_OF_FAERUN_F7, HEROES_OF_FAERUN_F8, HEROES_OF_FAERUN_F8_A, HEROES_OF_FAERUN_F8_B1, HEROES_OF_FAERUN_F8_B2, HEROES_OF_FAERUN_F8_C, HEROES_OF_FAERUN_F8_MYTHAL, ARCANA_UNLEASHED,
  DUNGEON_MASTERS_GUIDE_SECOND_LOT,
  PLAYERS_HANDBOOK_SECOND_LOT,
  RAVENLOFT_FEATURES,
  MONSTER_MANUAL_FEATURES
]);

/**
 * Relevé des trous (2026-10-22) : les sorts que le SRD 2024 de dnd5e renomme (sans le nom du mage) gardent l'id de document et les ids
 * d'activité et d'effet du Manuel des joueurs (vérifié dans `packs/spells24`), mais pas son identifiant. Sans le Manuel premium, ces
 * sorts n'avaient aucune règle. Identifiant du SRD → identifiant du Manuel ; l'entrée écrite sous l'un vaut pour l'autre, et une
 * entrée propre à chacun, s'il y en a une, l'emporte.
 * (La Main de Bigby, `arcane-hand`, a la sienne : content/summons.mjs.)
 */
export const SRD_ALIASES = Object.freeze({
  "black-tentacles": "evards-black-tentacles", "acid-arrow": "melfs-acid-arrow", "resilient-sphere": "otilukes-resilient-sphere",
  "arcane-sword": "mordenkainens-sword", "faithful-hound": "mordenkainens-faithful-hound",
  "magnificent-mansion": "mordenkainens-magnificent-mansion",
  // §438 : le Manuel des joueurs 3.0.0 prend aussi ces identifiants du SRD.
  "storm-of-radiance": "jallarzis-storm-of-radiance",
  // Même trou, hors des sorts de mage déjà relevés : un sort et trois objets que le SRD 2024 renomme en gardant l'id de document et les
  // ids d'activité et d'effet du livre (vérifié dans `dnd5e.spells24` et `dnd5e.equipment24`, dnd5e 6.1.0).
  "freezing-sphere": "otilukes-freezing-sphere", "iron-bands": "iron-bands-of-bilarro", "crawler-mucus": "carrion-crawler-mucus",
  "spiders-sting": "lolths-sting",
  // Coffre secret : l'entrée est écrite sous l'identifiant du SRD ; le Manuel des joueurs garde le nom du mage (même id de document,
  // mêmes ids d'activité, vérifié dans `dnd5e.spells24` et le module du Manuel).
  "secret-chest": "leomunds-secret-chest",
  // Tiny Hut: same case (same document id and activity id, checked in `dnd5e.spells24` and the Player's Handbook module).
  "tiny-hut": "leomunds-tiny-hut"
});

function build() {
  const table = {};
  for ( const [source, key] of BRICKS ) {
    if ( Array.isArray(source) ) { for ( const id of source ) (table[id] ??= {})[key] = true; }
    else for ( const [id, value] of Object.entries(source) ) {
      if ( key ) (table[id] ??= {})[key] = value;
      else Object.assign((table[id] ??= {}), value);
    }
  }
  for ( const source of ENTRY_TABLES ) {
    for ( const [id, entry] of Object.entries(source) ) table[id] = mergeEntries([table[id] ?? null, entry]);
  }
  // Dans les deux sens : l'entrée écrite sous l'un des deux identifiants vaut pour l'autre, qui n'en a pas (une entrée propre l'emporte).
  for ( const [srd, phb] of Object.entries(SRD_ALIASES) ) {
    if ( table[phb] && !table[srd] ) table[srd] = table[phb];
    else if ( table[srd] && !table[phb] ) table[phb] = table[srd];
  }
  return Object.freeze(table);
}

/** Le contenu livré avec le moteur, seul. */
export const SHIPPED = build();

/**
 * §597: the role fallbacks of the shipped rules (content/roles.mjs), by identifier — kept BESIDE `SHIPPED`, not merged into its entries,
 * so the entries every item reads stay what they were (and cost what they cost): `contentOf` reads them only to check the item carries
 * the ids. An SRD alias reads the fallbacks of the identifier whose entry it shares (same object, see `build`).
 */
export const SHIPPED_ROLES = (() => {
  const out = { ...ROLES };
  for ( const [srd, phb] of Object.entries(SRD_ALIASES) ) {
    if ( (SHIPPED[srd] === SHIPPED[phb]) && ROLES[phb] && !ROLES[srd] ) out[srd] = ROLES[phb];
    else if ( (SHIPPED[srd] === SHIPPED[phb]) && ROLES[srd] && !ROLES[phb] ) out[phb] = ROLES[srd];
  }
  return Object.freeze(out);
})();


/** Le contenu en vigueur : le contenu livré, plus les tables enregistrées. Même objet pour toute la session (lu par référence). */
export const CONTENT = { ...SHIPPED };

/** Les tables enregistrées par d'autres modules : `source` (id du module) → table `{ identifiant: entrée }`, dans l'ordre. */
const REGISTERED = new Map();

/** Recompose `CONTENT` sur place : le contenu livré, puis chaque table enregistrée fusionnée par-dessus. */
/** Combien de fois le contenu composé a été refait : une table enregistrée ou retirée. Pour qui garde une lecture du contenu. */
let stamp = 0;
export const tablesStamp = () => stamp;

/**
 * The identifiers under which a registered table cites a role selector (core/content/selectors.mjs). `contentOf` asks for every
 * item of every actor: an identifier that is not here is read straight from `CONTENT`, as before; one that is has its tables
 * resolved against the item first (adapter/content/content.mjs). Shipped content cites none (tests/selectors.test.mjs).
 */
const SELECTED = new Set();
export const citesSelectors = id => SELECTED.has(id);

function rebuild() {
  stamp++;
  SELECTED.clear();
  for ( const id of Object.keys(CONTENT) ) delete CONTENT[id];
  Object.assign(CONTENT, SHIPPED);
  for ( const table of REGISTERED.values() ) {
    for ( const [id, entry] of Object.entries(table) ) {
      CONTENT[id] = mergeEntries([CONTENT[id] ?? null, entry]);
      if ( hasSelectors(entry) ) SELECTED.add(id);
    }
  }
}

/**
 * Enregistre (ou remplace) la table d'un module. Ne valide rien : runtime/content/content.mjs ne passe ici que des entrées valides.
 * @param {string} source  L'id du module qui l'apporte.
 * @param {Record<string, object>} table  `{ identifiant dnd5e: entrée }`.
 * @returns {string[]}  Les identifiants enregistrés.
 */
export function registerTable(source, table) {
  REGISTERED.set(source, Object.freeze({ ...table }));
  rebuild();
  return Object.keys(table);
}

/** Retire la table d'un module (et ses sources, §277). @returns {boolean} Si elle était enregistrée. */
export function unregisterTable(source) {
  const had = REGISTERED.delete(source);
  if ( REGISTERED_SOURCES.delete(source) ) rebuildSources();
  if ( REGISTERED_ALIASES.delete(source) ) rebuildAliases();
  if ( had ) rebuild();
  return had;
}

/**
 * §277 : les sources (id de document → identifiant) livrées (content/sources.mjs) puis enregistrées par d'autres modules, dans l'ordre
 * des enregistrements — la dernière l'emporte. Même objet pour toute la session (lu par référence, adapter/content/content.mjs `identifierOf`).
 */
export const SOURCES = { ...SOURCE_IDENTIFIERS };

/**
 * How many times what `identifierOf` reads outside the item changed (registered sources, registered aliases): a kept
 * identifier older than this is computed again (adapter/content/content.mjs).
 */
let identity = 0;
export const identityStamp = () => identity;

/** Les sources enregistrées : `source` (id du module) → `{ id de document: identifiant }`, dans l'ordre. */
const REGISTERED_SOURCES = new Map();

function rebuildSources() {
  identity++;
  for ( const id of Object.keys(SOURCES) ) delete SOURCES[id];
  Object.assign(SOURCES, SOURCE_IDENTIFIERS);
  for ( const map of REGISTERED_SOURCES.values() ) Object.assign(SOURCES, map);
}

/**
 * §277 : enregistre (ou remplace, ou retire avec une table vide) les sources d'un module. Ne valide rien : runtime/content/content.mjs ne passe
 * ici que des paires valides. @returns {string[]} Les ids de documents enregistrés.
 */
export function registerSources(source, sources) {
  if ( sources && Object.keys(sources).length ) REGISTERED_SOURCES.set(source, Object.freeze({ ...sources }));
  else REGISTERED_SOURCES.delete(source);
  rebuildSources();
  return Object.keys(sources ?? {});
}

/** Les sources enregistrées : `{ source: { id de document: identifiant } }`. */
export function registeredSources() {
  return Object.fromEntries(Array.from(REGISTERED_SOURCES, ([source, map]) => [source, { ...map }]));
}

/**
 * Aliases (foreign identifier → engine identifier) registered by other modules with their table, in registration order — the
 * last one wins. Same object for the whole session (read by reference, adapter/content/content.mjs `identifierOf`). The engine ships
 * none: its own renames are written at build time (`SRD_ALIASES`).
 */
export const ALIASES = {};

/** Registered aliases: `source` (module id) → `{ foreign identifier: engine identifier }`, in order. */
const REGISTERED_ALIASES = new Map();

function rebuildAliases() {
  identity++;
  for ( const id of Object.keys(ALIASES) ) delete ALIASES[id];
  for ( const map of REGISTERED_ALIASES.values() ) Object.assign(ALIASES, map);
}

/**
 * Registers (or replaces, or removes with an empty table) the aliases of a module. Validates nothing: runtime/content/content.mjs only
 * passes valid pairs. @returns {string[]} The foreign identifiers registered.
 */
export function registerAliases(source, aliases) {
  if ( aliases && Object.keys(aliases).length ) REGISTERED_ALIASES.set(source, Object.freeze({ ...aliases }));
  else REGISTERED_ALIASES.delete(source);
  rebuildAliases();
  return Object.keys(aliases ?? {});
}

/** Registered aliases: `{ source: { foreign identifier: engine identifier } }`. */
export function registeredAliases() {
  return Object.fromEntries(Array.from(REGISTERED_ALIASES, ([source, map]) => [source, { ...map }]));
}

/**
 * What each table says under one identifier, in merge order: the shipped entry (`source` null), then each registered table that
 * has one. For the item verdict (adapter/content/verdict.mjs): who brings which key.
 * @param {string} id
 * @returns {Array<{source: string|null, entry: object}>}
 */
export function declarationsOf(id) {
  const out = [];
  if ( !id ) return out;
  if ( SHIPPED[id] ) out.push({ source: null, entry: SHIPPED[id] });
  for ( const [source, table] of REGISTERED ) if ( table[id] ) out.push({ source, entry: table[id] });
  return out;
}

/** Ce qui est enregistré : `{ source: [identifiants] }`. */
export function registeredTables() {
  return Object.fromEntries(Array.from(REGISTERED, ([source, table]) => [source, Object.keys(table)]));
}
