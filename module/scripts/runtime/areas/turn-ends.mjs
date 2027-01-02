/**
 * §884: an area that lasts "until the end of its next turn" (`zoneLasts: { seconds, until: "nextTurnEnd" }`: the magical darkness of a
 * fey spirit). In combat, the area records its creature's combatant and the turn it was placed on, and drops at the end of that
 * combatant's following turn; `expiredRegions` (adapter/areas/areas.mjs) leaves it alone as long as this combat exists. Out of combat,
 * its seconds of world time. A creature with no combatant of its own (a summoned spirit that plays right after its summoner) counts
 * the turn during which it acted. Active GM.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { endsWithTurn } from "../../core/movement/teleport-with.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

async function onCreateRegion(region) {
  const activity = fromUuidSync(region.getFlag("dnd5e", "activity") ?? "", { strict: false });
  const item = activity?.item;
  if ( !item || (contentOf(item).entry?.zoneLasts?.until !== "nextTurnEnd") ) return;
  const combat = game.combat;
  if ( !combat?.started ) return;
  const token = activity.getUsageToken?.() ?? null;
  const own = combat.combatants.find(c => token ? (c.tokenId === token.id) : (c.actor === item.actor)) ?? combat.combatant;
  if ( !own ) return;
  await region.setFlag(MODULE_ID, "endsOnTurn", { combat: combat.id, combatant: own.id, round: combat.round, turn: combat.turn, at: "end" });
  log(`${item.name}: ends at the end of ${own.name}'s next turn`);
}

async function onTurnChange(combat, prior) {
  for ( const region of Array.from(combat.scene?.regions ?? canvas.scene?.regions ?? []) ) {
    if ( !endsWithTurn(region.getFlag(MODULE_ID, "endsOnTurn"), combat.id, prior) ) continue;
    const name = region.name;
    await region.delete();
    log(`area "${name}": end of ${combat.combatants.get(prior.combatantId)?.name ?? "?"}'s turn, removed`);
  }
}

export function registerTurnEnds() {
  route("createRegion", onCreateRegion, { executor: true, label: "area until the end of the next turn: turn not recorded" });
  route("combatTurnChange", onTurnChange, { executor: true, label: "area until the end of the next turn: not removed" });
}
