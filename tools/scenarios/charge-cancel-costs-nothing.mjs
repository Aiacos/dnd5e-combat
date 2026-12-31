/**
 * Issue #532 and the owner's words of 2026-12-30 (« tout ce qui consomme une charge ne doit jamais l'être avant validation de
 * l'action ») — what a use counts otherwise than by a spell slot is never taken before the use is applied: the arrows of a bow, a
 * potion, a spell scroll, the uses of a class feature. Each is given up where it can be (aim, placement, roll window — Escape, the
 * window's cross, right click), from the bar and from the sheet, then confirmed: one arrow, one potion, one scroll, one use, once.
 * On the GM's client and on a player's (the one who owns the Mage des refus), with real pointer and key events
 * (tools/lib/spell-cancel.mjs, group "charges"). The charges of a wand and the uses of a monster's feature: `spell-cancel-costs-nothing`.
 */
import { runTable } from "../lib/spell-cancel.mjs";

export default {
  name: "issue #532 — arrows, potion, scroll, feature uses: nothing is counted before the use is applied; confirmed, counted once (GM and player)",
  scene: "Arène des refus",
  players: true,

  run: ctx => runTable(ctx, { sides: ["gm", "player"], groups: ["charges"] })
};
