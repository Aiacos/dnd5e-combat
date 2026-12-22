/**
 * The name of a creature as this user may read it (spec MNU-105, MNU-109): in the context menu and in every text its actions, the aim and
 * their refusals show. Foundry's own rule for a nameplate; a creature heard or located but not seen keeps no name either.
 */

import { nameReadable } from "../../core/table/menu-stack.mjs";
import { loc } from "../shared.mjs";

/** Ids of the tokens this client shows without who they are; written by ui/perception.mjs (setting `anonymousLocated`). */
export const veiledTokens = new Set();

/** Is this token shown on this client without who it is (perceived, not seen, under `anonymousLocated`)? */
export const identityVeiled = token => veiledTokens.has(token?.id);

/** A token's document from a token, its document or an actor (its token on the viewed scene, else its prototype). */
const documentOf = who => ((who?.documentName === "Actor") ? (who.token ?? who.getActiveTokens?.(false, true)?.[0] ?? who.prototypeToken) : (who?.document ?? who));

/** The name of `who` (a token, its document, an actor) as this user may read it, else « Creature »; "" for nobody. */
export function shownName(who) {
  if ( !who ) return "";
  const doc = documentOf(who);
  const owner = (who.isOwner ?? doc?.isOwner) === true;
  const readable = nameReadable({ isGM: game.user.isGM, owner, displayName: doc?.displayName, veiled: identityVeiled(doc) });
  return (readable && (doc?.name || who.name)) || loc("Menu.Creature");
}

/** The name to send to the whole table: the token's when Foundry shows it to everybody, else « Creature ». */
export const publicName = token => (token ? ((nameReadable({ displayName: token.displayName }) && token.name) || loc("Menu.Creature")) : "");
