/**
 * The name the context menu writes for a token (spec MNU-105, MNU-109): in the portraits, the first line and the entries.
 */

import { nameReadable } from "../core/table/menu-stack.mjs";
import { loc } from "../runtime/shared.mjs";
import { identityVeiled } from "./perception.mjs";

/** A token's name (document or object) as this user may read it, else « Creature ». */
export function shownName(token) {
  const doc = token.document ?? token;
  const readable = nameReadable({ isGM: game.user.isGM, owner: doc.isOwner, displayName: doc.displayName, veiled: identityVeiled(doc.object) });
  return (readable && doc.name) || loc("Menu.Creature");
}
