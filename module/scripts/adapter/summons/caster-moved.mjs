/**
 * What a summoned token says of its caster is a uuid: the concentration that holds it (`flags.dnd5e-combat.summonedBy`) and the item that
 * placed it (dnd5e, `flags.dnd5e.summon.origin`, on its actor). For an unlinked caster both go through its token, and the core makes
 * another token of it on another scene (region teleport, cut and paste): they are written again with the new address.
 */

import { MODULE_ID } from "../../constants.mjs";

/** The uuid of the same document under another address, or null when it is not under `from`. */
const readdressed = (uuid, from, to) => (uuid?.startsWith?.(`${from}.`) ? `${to}${uuid.slice(from.length)}` : null);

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

/** Writes them, if the token is still there. */
export async function readdress({ token, held, origin }) {
  if ( held && token.parent?.tokens.has(token.id) ) await token.update({ [`flags.${MODULE_ID}.summonedBy`]: held });
  if ( origin && token.parent?.tokens.has(token.id) ) await token.actor?.update({ "flags.dnd5e.summon.origin": origin });
}
