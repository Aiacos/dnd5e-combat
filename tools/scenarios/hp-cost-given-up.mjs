/**
 * #532 applied to a cost paid in Hit Points (`hpCost`), on the GM's client — TRN-169…171: a use given up before it is applied (roll
 * window closed, right click, Escape, creature not placed, arrival not chosen) takes no Hit Point, real or temporary, posts no cost
 * card, tests no Concentration and drops nobody to 0, also when the cost card is slow to come; applied, the cost is paid once. The
 * table: tools/lib/hp-cost-given-up.mjs.
 */
import { runHpCost } from "../lib/hp-cost-given-up.mjs";

export default {
  name: "issue #532 — a cost in Hit Points is paid once the use is applied, never when it is given up (hpCost)",
  scene: "Arène des refus",

  run: ctx => runHpCost(ctx, { sides: ["gm"] })
};
