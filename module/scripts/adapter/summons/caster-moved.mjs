/**
 * What a summoned token says of its caster is a uuid: the concentration that holds it (`flags.dnd5e-combat.summonedBy`) and the item that
 * placed it (dnd5e, `flags.dnd5e.summon.origin`, on its actor). For an unlinked caster both go through its token, and the core makes
 * another token of it on another scene (region teleport, cut and paste): they are written again with the new address. The same goes for
 * its areas, left behind (the concentration that holds them, their activity, item and token), and for the traces of its spells, copied
 * with its actor: their concentration, ended, would no longer find them.
 */

import { MODULE_ID } from "../../constants.mjs";

/** The uuid of the same document under another address, or null when it is neither `from` nor under it. */
const readdressed = (uuid, from, to) => (((uuid === from) || uuid?.startsWith?.(`${from}.`)) ? `${to}${uuid.slice(from.length)}` : null);

/** The changes that give the new address to every flag of a document, dnd5e's and the engine's, that is a uuid under the former one. */
const flagChanges = (doc, from, to) => Object.fromEntries(["dnd5e", MODULE_ID].flatMap(scope => Object.entries(doc.flags?.[scope] ?? {})
  .map(([key, value]) => [`flags.${scope}.${key}`, readdressed(value, from, to)])).filter(([, uuid]) => uuid));

/** The flags of a summoned token's actor, from the source: `token.actor` would build the actor of every unlinked token of the world. */
const actorFlags = token => (token.actorLink ? game.actors.get(token.actorId)?.flags : token._source.delta?.flags);

/**
 * The summoned tokens, on every scene, that name a document of the token `from`.
 * @param {string} from  The caster's former token uuid.
 * @param {string} to    Its new one.
 * @returns {{token: TokenDocument, held: string|null, origin: string|null}[]}  The addresses to write, null for one that does not change.
 */
export function summonsNaming(from, to) {
  return Array.from(game.scenes).flatMap(scene => Array.from(scene.tokens)).map(token => ({ token,
    held: readdressed(token.getFlag(MODULE_ID, "summonedBy"), from, to),
    origin: readdressed(actorFlags(token)?.dnd5e?.summon?.origin, from, to) })).filter(s => s.held || s.origin);
}

/** The areas, on every scene, that name a document of the token `from`: `{ region, changes }`. */
export function areasNaming(from, to) {
  return Array.from(game.scenes).flatMap(scene => Array.from(scene.regions)).map(region => ({ region, changes: flagChanges(region, from, to) }))
    .filter(a => Object.keys(a.changes).length);
}

/** Writes an area's new addresses, if it is still there. */
export async function readdressArea({ region, changes }) {
  if ( region.parent?.regions.has(region.id) ) await region.update(changes);
}

/** The effects of the caster's new actor that still name the former one (the traces of its spells). */
export async function readdressEffects(from, to) {
  const actor = fromUuidSync(to, { strict: false })?.actor;
  const updates = Array.from(actor?.effects ?? []).map(e => ({ _id: e.id, ...flagChanges(e, from, to) })).filter(u => Object.keys(u).length > 1);
  if ( updates.length ) await actor.updateEmbeddedDocuments("ActiveEffect", updates);
}

/** Writes them, if the token is still there. */
export async function readdress({ token, held, origin }) {
  if ( held && token.parent?.tokens.has(token.id) ) await token.update({ [`flags.${MODULE_ID}.summonedBy`]: held });
  if ( origin && token.parent?.tokens.has(token.id) ) await token.actor?.update({ "flags.dnd5e.summon.origin": origin });
}
