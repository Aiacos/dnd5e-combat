/**
 * Passive auras (the Paladin's Aura of Protection): an effect that creatures receive as long
 * as they stand near another, and lose when moving away. dnd5e 6.0 can only do this
 * for an area placed by an activity; its official Aura of Protection only affects the
 * paladin. Pure functions, no dependency on Foundry.
 */

import { alliedSides } from "../table/factions.mjs";

/**
 * @typedef {object} AuraSource
 * @property {string} token          UUID of the bearer's token for the aura.
 * @property {string} key            Identifier of the aura (two auras of the same name do not stack).
 * @property {number} disposition
 * @property {boolean} inactive      Bearer Incapacitated or dead: the aura is off.
 * @property {number} radius         In the same unit as the distances provided.
 * @property {"ally"|"enemy"|"any"|"summoner"} affects
 * @property {string[]} [summoners]  §403: with `summoner`, the tokens of whoever summoned the bearer.
 * @property {{disposition: number|null, faction?: string|null}} [side]  #359: the side `ally` and `enemy` are judged from — the
 *   summoner's, for an aura a summon carries for it (`carrier`); without it, the carrier's own side.
 * @property {boolean} includeSelf   Does the bearer also receive the copy? (not if it already has the original effect)
 * @property {number} value          Strength of the aura, to tell two auras of the same name apart.
 * @property {string[]} [types]      Only these creature types ("the Undead of its choice").
 * @property {boolean} [pair]        Faerun F8: a pair benefit — only an ally that is not Incapacitated (`inactive` on the
 *   candidate) receives it, and the bearer keeps its own copy only while at least one ally does ("you and that ally have…",
 *   Order's Resilience).
 */

/**
 * Does the bearer get a copy of its own aura? An `includeSelf` written in the declaration decides: `true`, the bearer gets it; `false`,
 * never (#352, §659, user's decision 2026-12-08: "allies only, never the bearer"). Without it, the bearer is presumed to carry the
 * item's effect, transferred by dnd5e — except an effect that one of the item's activities names, an "activity effect": dnd5e never
 * transfers it (6.1.2, `dnd5e.mjs:7093`, `prepareBaseData` / `isOnActivity`), so an ally aura copies it on its bearer too (Aura of
 * Warding of the Player's Handbook 3.0.0, whose resistances sat in the effect of its "Grant Resistances" activity; Discord, Ceddy,
 * 2026-12-05).
 * @param {{includeSelf?: boolean, affects?: string}} aura  The DECLARED aura (content, world, item flag), not filled with defaults.
 * @param {boolean} activityEffect  The copied effect is an activity effect of the item.
 */
export function bearerGetsCopy(aura, activityEffect) {
  if ( typeof aura.includeSelf === "boolean" ) return aura.includeSelf;
  return !!activityEffect && ((aura.affects ?? "ally") === "ally");
}

/**
 * Who receives the aura of a source, among tokens whose distance to that source is known.
 * `lineOfEffect`: false excludes (Total Cover between the two), null or absent does not exclude; `type`: creature type.
 */
export function auraRecipients(source, candidates) {
  if ( source.inactive ) return [];
  const found = candidates.filter(c => {
    if ( c.token === source.token ) return source.includeSelf;
    if ( c.distance > source.radius + 1e-6 ) return false;
    // An Emanation is stopped by Total Cover (2024 rules): floor, ceiling, solid wall — P2 (§14.2).
    if ( c.lineOfEffect === false ) return false;
    if ( source.types?.length && !source.types.includes(c.type) ) return false;
    if ( source.pair && c.inactive ) return false;
    if ( source.affects === "summoner" ) return (source.summoners ?? []).includes(c.token);
    if ( source.affects === "ally" ) return alliedSides(c, source.side ?? source);     // §181: factions, otherwise dispositions
    if ( source.affects === "enemy" ) return !alliedSides(c, source.side ?? source);
    return true;
  });
  if ( source.pair && !found.some(c => c.token !== source.token) ) return [];
  return found.map(c => c.token);
}

/**
 * What each token must bear, all sources combined. Two auras with the same name do not
 * stack: the stronger one wins (2024 rules, "effects with the same name").
 * @param {Array<{source: AuraSource, recipients: string[]}>} auras
 * @returns {Array<{target: string, key: string, source: string, value: number}>}
 */
export function wantedAuraEffects(auras) {
  const best = new Map();
  for ( const { source, recipients } of auras ) for ( const target of recipients ) {
    const slot = `${target}|${source.key}`;
    const current = best.get(slot);
    if ( !current || (source.value > current.value) ) best.set(slot, { target, key: source.key, source: source.token, value: source.value });
  }
  return Array.from(best.values());
}

/**
 * Difference between the aura copies that exist and those we want.
 * @param {Array<{id: string, target: string, key: string, source: string, value: number}>} existing
 * @param {Array<{target: string, key: string, source: string, value: number}>} wanted
 * @returns {{create: object[], update: object[], remove: object[]}}
 */
export function planAuraChanges(existing, wanted) {
  const slot = e => `${e.target}|${e.key}`;
  const wantedBySlot = new Map(wanted.map(w => [slot(w), w]));
  const seen = new Set();
  const update = [];
  const remove = [];
  for ( const e of existing ) {
    const w = wantedBySlot.get(slot(e));
    if ( !w || seen.has(slot(e)) ) { remove.push(e); continue; }   // no longer wanted, or a duplicate
    seen.add(slot(e));
    if ( (w.source !== e.source) || (w.value !== e.value) ) update.push({ ...w, id: e.id });
  }
  const create = wanted.filter(w => !seen.has(slot(w)));
  return { create, update, remove };
}
