/**
 * What a summoned token says of its caster is a uuid: the concentration that holds it (`flags.dnd5e-combat.summonedBy`) and the item that
 * placed it (dnd5e, `flags.dnd5e.summon.origin`, on its actor). For an unlinked caster both go through its token, and the core makes
 * another token of it on another scene (region teleport, cut and paste): they are written again with the new address. The same goes for
 * its areas, left behind (the concentration that holds them, their activity and item, the usage card they play again), for the traces of
 * its spells, copied with its actor, and for what depends on its concentration on other creatures: the concentration, ended, would no
 * longer find them. An area keeps the token it was placed from as its origin: another scene's would give it a wrong height.
 */

import { MODULE_ID } from "../../constants.mjs";
import { logQuiet } from "../../quiet.mjs";

/** The uuid of the same document under another address, or null when it is not under `from`. */
const readdressed = (uuid, from, to) => (uuid?.startsWith?.(`${from}.`) ? `${to}${uuid.slice(from.length)}` : null);

/** The changes that give the new address to those of these fields (`[path, uuid]`) that are under the former one. */
const changesOf = (fields, from, to) => Object.fromEntries(fields.map(([path, uuid]) => [path, readdressed(uuid, from, to)]).filter(([, uuid]) => uuid));

/** The same for every flag of a document, dnd5e's and the engine's. */
const flagChanges = (doc, from, to) => changesOf(["dnd5e", MODULE_ID].flatMap(scope => Object.entries(doc.flags?.[scope] ?? {})
  .map(([key, value]) => [`flags.${scope}.${key}`, value])), from, to);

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

/** Writes an area's new addresses, if it is still there, and those of the usage card it plays again. */
export async function readdressArea({ region, changes }, from, to) {
  if ( !region.parent?.regions.has(region.id) ) return;
  await region.update(changes);
  const card = game.messages?.get(region.flags?.[MODULE_ID]?.area?.usage), token = fromUuidSync(to, { strict: false });
  const { activity, item } = card?._source.system ?? {};
  const named = changesOf([["system.activity.uuid", activity?.uuid], ["system.item.uuid", item?.uuid]], from, to);
  if ( token && Object.keys(named).length ) await card.update({ ...named, "speaker.scene": token.parent.id, "speaker.token": token.id });
}

/**
 * What depends on an effect of the former actor (dnd5e's registry: a spell's effects on other creatures, held by its concentration): the
 * effect, and the spell it comes from, which a repeated save reads.
 */
export async function readdressDependents(effects, from, to) {
  for ( const effect of effects ) {
    for ( const doc of globalThis.dnd5e?.registry?.dependents?.get(effect) ?? [] ) {
      const { origin, system } = doc._source ?? {};
      await doc.update({ "flags.dnd5e.dependentOn": readdressed(effect.uuid, from, to),
        ...changesOf([["origin", origin], ["system.origin.activity", system?.origin?.activity], ["system.origin.item", system?.origin?.item]], from, to) }).catch(logQuiet);
    }
  }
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
