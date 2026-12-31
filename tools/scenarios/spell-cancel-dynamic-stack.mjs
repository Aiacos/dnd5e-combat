/**
 * Issue #532 with the dynamic stack on (the owner's words of 2026-12-30: « que cela fonctionne avec les piles dynamiques ») — a flier
 * stands over the creature aimed at, two creatures on one spot:
 *  - an area placed before its use is paid (Fireball): no pile unfolds under the pointer that rests there while the area is being
 *    placed; Escape costs nothing; the click places the area on the pile, pays once, and neither walks nor attacks;
 *  - a creature being placed (Summon Beast): no pile unfolds either, Escape costs nothing and keeps the concentration held;
 *  - an aim (Hold Person, Witch Bolt): the pile unfolds as in any aim; given up (Escape, right click), nothing is spent; a creature of
 *    the pile clicked, the spell is paid once and the old concentration ends with the new one.
 * On the GM's client and on a player's, with real pointer and key events (tools/lib/spell-cancel.mjs, group "stack").
 */
import { runTable } from "../lib/spell-cancel.mjs";

export default {
  name: "issue #532 — dynamic stack on: a cast given up over a pile costs nothing, confirmed it costs once (GM and player)",
  scene: "Arène des refus",
  players: true,

  run: ctx => runTable(ctx, { sides: ["gm", "player"], groups: ["stack"] })
};
