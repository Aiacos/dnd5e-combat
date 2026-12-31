/**
 * Issue #532 and the owner’s decision of 2026-12-30 — a spell or a feature given up before it is applied costs nothing: no slot, no
 * use, no Action, no chat card, and the concentration already held stays (its area, its effects). A cast that is confirmed costs
 * once, and only then ends the former concentration.
 *
 * On the GM’s client (the player’s client: `spell-cancel-costs-nothing-player`). « Arène des refus », in combat on the Mage des
 * refus’s turn, who concentrates on Fog Cloud (an area placed away) or on Bless (effects on its two allies). Each cast is played as
 * the action bar does (slot chosen, no dnd5e window) and as the sheet does (dnd5e’s window), then given up where the table says: level
 * window, placement, aim, after a pick, roll window — Escape and right click, real pointer and key events (tools/lib/spell-cancel.mjs).
 */
import { runTable } from "../lib/spell-cancel.mjs";

export default {
  name: "issue #532 — GM: a cast given up before it is applied costs nothing and keeps the concentration held; a confirmed cast costs once",
  scene: "Arène des refus",

  run: ctx => runTable(ctx, { sides: ["gm"] })
};
