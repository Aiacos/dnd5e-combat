/**
 * Issue #532 and the owner’s decision of 2026-12-30, on a player’s client — a spell or a feature given up before it is applied costs
 * nothing (slot, use, Action, card) and keeps the concentration already held; a confirmed cast costs once. The same table as
 * `spell-cancel-costs-nothing` (tools/lib/spell-cancel.mjs), each cast launched and given up by the player who owns the Mage des refus,
 * with real pointer and key events.
 */
import { runTable } from "../lib/spell-cancel.mjs";

export default {
  name: "issue #532 — player: a cast given up before it is applied costs nothing and keeps the concentration held; a confirmed cast costs once",
  scene: "Arène des refus",
  players: true,

  run: ctx => runTable(ctx, { sides: ["player"] })
};
