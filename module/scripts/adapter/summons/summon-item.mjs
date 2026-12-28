/**
 * The item a summoned token comes from: dnd5e notes its uuid on the summoned actor (`flags.dnd5e.summon.origin`). That item may be gone right
 * after the summoning: dnd5e deletes a scroll read to the last one, with the copy of the spell it cast. Such an item is then copied on
 * the token as it is summoned (`flags.dnd5e-combat.summonItem`, only the fields the rules read), and read again from there as an item of its summoner: the object stays
 * his to command, within the spell's range, tied to his concentration.
 */

import { MODULE_ID } from "../../constants.mjs";
import { castItemOf, identifierOf, summonRuleOf } from "../content/content.mjs";
import { hasVanillaFlag } from "../table/vanilla-state.mjs";

const KEPT = "summonItem";

/** The items rebuilt from their copy, one per token: `{ actor, item }`. */
const rebuilt = new WeakMap();

/** Does dnd5e delete this item with its last use (consumption.mjs, `uses.autoDestroy`)? */
const usedUp = item => (item?.type === "consumable") && (item.system.uses?.autoDestroy === true);

/** The copy of a spell whose casting item is already deleted: dnd5e deletes that copy a moment later, without waiting for it. */
const orphan = item => !!item.flags?.dnd5e?.cachedFor && !castItemOf(item);

/** Can this item disappear while what it summoned stays? Used up, the copy of a spell such an item casts, or already gone. */
const mayVanish = item => usedUp(item) || usedUp(castItemOf(item)) || orphan(item) || !item.actor.items.has(item.id);

/** The summoning spell's range, or the activity's when the item's type has none (a scroll dnd5e makes of a spell). */
const rangeOf = (item, activity) => (item.system.range?.units ? item.system.range : activity?.range) ?? {};

const amount = ({ value, units }={}) => ({ value: value ?? null, units: units ?? null });

/**
 * What the rules read of a summoning item, and nothing else — no description, no activity, no effect: a flag reaches every client and every
 * scene export. The identifier is the one the engine knows the item under; the duration, the one of the activity that summons. The range
 * and the duration belong to a spell's data model only: for another item (a gem, a feather token, a scroll) its model would drop them as
 * the item is rebuilt, so they are kept in the engine's own flag (`castValuesOf`). Only a spell has its level, for its own model.
 */
function readFields(item, activity) {
  const duration = activity.duration?.units ? activity.duration : item.system.duration;
  const concentration = !!(activity.duration?.concentration || item.system.properties?.has?.("concentration"));
  const own = Object.fromEntries(["summon", "light"].map(key => [key, item.flags?.[MODULE_ID]?.[key]]).filter(([, value]) => value));
  const values = { range: amount(rangeOf(item, activity)), duration: amount(duration) };
  const isSpell = item.type === "spell";
  if ( !isSpell ) own.kept = values;
  return { _id: item.id, name: item.name, type: item.type,
    system: { identifier: identifierOf(item).id, ...(isSpell ? { level: item.system.level ?? null, ...values } : {}), properties: concentration ? ["concentration"] : [] },
    ...(Object.keys(own).length ? { flags: { [MODULE_ID]: own } } : {}) };
}

/** `dnd5e.preSummonToken`: `config.tokenUpdates` takes the copy to the token about to be created. Only for an item with a summon rule. */
export function keepSummonItem(activity, config) {
  const item = activity?.item;
  if ( !item?.actor || !summonRuleOf(item) || !mayVanish(item) ) return;
  config.tokenUpdates[`flags.${MODULE_ID}.${KEPT}`] = readFields(item, activity);
}

/**
 * The range and the duration a summoning item gives what it placed, the item being there or rebuilt from its copy.
 * @param {TokenDocument} tokenDoc  The summoned token: dnd5e notes on its actor the activity that placed it.
 * @param {Item} item               Its item (`summonItemOf`).
 */
export function castValuesOf(tokenDoc, item) {
  const kept = item.flags?.[MODULE_ID]?.kept;
  if ( kept ) return { range: kept.range, duration: kept.duration };
  const activity = item.system.activities?.get?.(tokenDoc?.actor?.getFlag?.("dnd5e", "summon.activity") ?? "") ?? null;
  return { range: rangeOf(item, activity), duration: (activity?.duration?.units ? activity.duration : item.system.duration) ?? {} };
}

function keptItemOf(tokenDoc, uuid) {
  const data = tokenDoc.flags?.[MODULE_ID]?.[KEPT];
  const at = uuid.lastIndexOf(".Item.");
  const actor = (data && (at > 0)) ? fromUuidSync(uuid.slice(0, at), { strict: false }) : null;
  if ( !actor ) return null;
  const known = rebuilt.get(tokenDoc);
  if ( known?.actor === actor ) return known.item;
  const item = new Item.implementation(foundry.utils.deepClone(data), { parent: actor });
  rebuilt.set(tokenDoc, { actor, item });
  return item;
}

/** The mark as stored on a document or in its data. */
const storedMark = x => x?.flags?.dnd5e?.summon?.origin;

/**
 * The uuid of the item that summoned this token (dnd5e's mark on its actor), or undefined. Core builds the actor of an unlinked token the
 * first time `token.actor` is read (`isLazyDelta`, client/documents/token.mjs), some ten milliseconds each: over every token of a world, it
 * froze a player's page for 20 s. So a token not built yet is first read in what is stored: its own differences (dnd5e writes the mark there),
 * then the world actor it is made from. No mark in either: not a summon, nothing is built. A linked token has the world actor, already there.
 * @param {TokenDocument} tokenDoc
 */
export function summonOriginOf(tokenDoc) {
  if ( tokenDoc?.isLazyDelta && !storedMark(tokenDoc._source.delta) && !storedMark(game.actors.get(tokenDoc.actorId)) ) return undefined;
  return tokenDoc?.actor?.getFlag?.("dnd5e", "summon.origin");
}

/** The item that summoned this token, whoever plays its rules, or null. */
export function placingItemOf(tokenDoc) {
  const uuid = summonOriginOf(tokenDoc);
  return uuid ? (fromUuidSync(uuid, { strict: false }) ?? keptItemOf(tokenDoc, uuid)) : null;
}

/** The item whose rules DAS plays for this summoned token; null too for a token placed by a cast « without DAS » (SUI-83). */
export const summonItemOf = tokenDoc => (hasVanillaFlag(tokenDoc) ? null : placingItemOf(tokenDoc));

/** The same for a summoned creature known by its actor: read on its token, which carries the mark and the kept item. */
export function summonItemOfActor(actor) {
  const uuid = actor?.getFlag?.("dnd5e", "summon.origin");
  if ( !uuid ) return null;
  const token = actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
  return token ? summonItemOf(token) : fromUuidSync(uuid, { strict: false });
}
