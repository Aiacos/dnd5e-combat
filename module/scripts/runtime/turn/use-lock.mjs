/**
 * #418: one use at a time per creature in combat (core/turn/use-lock.mjs). Registered just before the use legality
 * (runtime/turn/turn.mjs): a second click on a weapon while its first attack resolves used to pass the legality on a budget the
 * first use had not paid yet — two cards, one action. Now the second use waits until the budget has paid for the first one (the
 * spending noted on its card by the GM, `spent`), then starts again and is judged on that budget. A second use of the SAME activity
 * with nothing left to pay with (no action, Bonus Action or attack) is ignored in silence — an accidental double click (owner's answer,
 * 2026-12-13); any other is judged as usual: refused, the legality window says so, forceable as always. A first use given up (its
 * window closed) takes the waiting uses of the same activity with it.
 * A waiting use does not hold the first one (runtime/engine/lifecycle.mjs): the first one must still be seen given up.
 *
 * Only a use the engine has not confirmed itself: the engine's own uses (reactions, riders, areas, relaunches after a window) carry
 * `confirmed`, and a relaunch of the locked use carries the lock's id (`useLock`).
 */

import { MODULE_ID } from "../../constants.mjs";
import { createUseLock, silentDouble, STALE_USE_LOCK_MS } from "../../core/turn/use-lock.mjs";
import { combatantFor } from "../../adapter/turn/turn.mjs";
import { useIssues } from "./turn.mjs";
import { relaunchUse } from "../engine/relaunch.mjs";
import { route } from "../router.mjs";
import { log, loc, sleep, logQuiet } from "../shared.mjs";

/** How long the lock waits for the GM to note the spending on the card (as runtime/turn/turn.mjs waits for it at the roll). */
const SPENT_WAIT_MS = 3000;
const SPENT_POLL_MS = 50;

const lock = createUseLock({ now: () => Date.now(), makeId: () => foundry.utils.randomID() });

const keyOf = activity => activity?.actor?.uuid ?? null;

/** Starts the waiting uses again (`go`), or gives them up. */
function resume(list, go=true) {
  for ( const w of list ) queueMicrotask(() => w.resume(go));
}

function onPreUse(activity, usageConfig, dialogConfig, messageConfig) {
  const mine = usageConfig?.[MODULE_ID] ?? {};
  if ( mine.confirmed && !mine.useLock ) return true;
  const actor = keyOf(activity);
  if ( !actor || !activity.uuid || !combatantFor(activity.actor) ) return true;
  const entered = lock.enter(actor, activity.uuid, mine.useLock ?? null);
  if ( !entered.wait ) {
    usageConfig[MODULE_ID] = { ...mine, useLock: entered.id };
    return true;
  }
  const sameActivity = lock.holder(actor)?.activity === activity.uuid;
  log(`${activity.actor.name}: ${activity.item?.name} waits until the use in progress is paid for (#418)`);
  // A double of the same activity says nothing yet: most often it is ignored (nothing left to pay with), Extra Attack's second attack
  // simply follows the first card.
  if ( !sameActivity ) ui.notifications?.info(loc("UseLock.Waiting", { name: activity.actor.name, item: activity.item?.name ?? "" }));
  const waited = new Promise(done => {
    lock.wait(actor, activity.uuid, done);
    setTimeout(() => done(true), STALE_USE_LOCK_MS);
  });
  waited.then(go => {
    if ( go && spentByTheFirst(activity, usageConfig, sameActivity) ) {
      log(`${activity.actor.name}: ${activity.item?.name} ignored — a double click with nothing left to pay with (#418)`);
      return;
    }
    if ( go ) return relaunchUse(activity, usageConfig, dialogConfig, messageConfig);
    log(`${activity.actor.name}: ${activity.item?.name} given up with the use it waited for (#418)`);
  }).catch(logQuiet);
  return false;
}

/** The waiting double of the same activity: does the turn's budget, as the first use left it, lack what it needs? */
function spentByTheFirst(activity, usageConfig, sameActivity) {
  if ( !sameActivity ) return false;
  const mine = usageConfig?.[MODULE_ID] ?? {};
  const { budgetKeys } = useIssues(activity, { cost: mine.cost ?? null, attackMode: mine.attackMode ?? null, recast: !!mine.recast, usageConfig });
  return silentDouble({ sameActivity, budgetKeys });
}

/** The use left (its card exists): the lock is given back once the GM has noted the spending on the card, or after a short wait. */
async function onPostUse(activity, usageConfig, results) {
  const id = usageConfig?.[MODULE_ID]?.useLock;
  const actor = keyOf(activity);
  if ( !id || !actor ) return;
  const card = results?.message ?? null;
  const paid = () => !card || !!(card.getFlag?.(MODULE_ID, "spent") || card.getFlag?.(MODULE_ID, "flurry")
    || (card.getFlag?.(MODULE_ID, "cost") === "free"));
  for ( let waited = 0; !paid() && (waited < SPENT_WAIT_MS); waited += SPENT_POLL_MS ) await sleep(SPENT_POLL_MS);
  resume(lock.release(actor, id));
}

/** A use given up (cancelled, wasted, stale — runtime/engine/lifecycle.mjs): its lock is given back at once. */
function onUsageEnd(event) {
  if ( (event?.phase !== "end") || (event.reason === "used") ) return;
  const { dropped, resumed } = lock.releaseActivity(event.activity?.uuid ?? null);
  resume(dropped, false);
  resume(resumed);
}

export function registerUseLock() {
  route("dnd5e.preUseActivity", onPreUse, { cancellable: true, label: "use lock: second use not held (#418)" });
  route("dnd5e.postUseActivity", onPostUse, { label: "use lock: not given back after the card (#418)" });
  route(`${MODULE_ID}.usage`, onUsageEnd, { label: "use lock: not given back after a use given up (#418)" });
}
