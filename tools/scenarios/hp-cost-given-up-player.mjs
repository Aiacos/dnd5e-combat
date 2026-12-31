/**
 * The same table as `hp-cost-given-up` (#532, `hpCost`, TRN-169…171), each use launched, given up or confirmed on a player's client
 * by the player who owns the Mage des refus; the active GM pays the cost.
 */
import { runHpCost } from "../lib/hp-cost-given-up.mjs";

export default {
  name: "issue #532 — player: a cost in Hit Points is paid once the use is applied, never when it is given up (hpCost)",
  scene: "Arène des refus",
  players: true,

  run: ctx => runHpCost(ctx, { sides: ["player"] })
};
