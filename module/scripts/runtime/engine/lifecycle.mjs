/**
 * §636: the lifecycle of a use, published for whoever shows that an action is being prepared (a casting animation, an armed cell).
 * On the client that uses the activity: `dnd5e-combat.usage` with `phase: "begin"` the first time the activity enters
 * `dnd5e.preUseActivity`, and `phase: "end"` with a `reason` when its card exists (`used`), when it is given up (`cancelled`), when
 * it does not leave but its action is lost (`wasted`: countered, failed, absorbed), or when the safety net closes it (`stale`).
 *
 * The engine suspends a use by answering `false` to dnd5e and relaunching it later (aiming, legality, gates…); a window that is
 * closed just drops its promise. So « given up » is read from what still holds the use on this client (core/engine/lifecycle.mjs): a
 * relaunch that runs (`holdUsage`, runtime/engine/relaunch.mjs), a suspended gate, an aiming, a region being placed, an engine window, a
 * dialog or dnd5e's own usage window. The known exits end it at once (`endUsage`): aiming cancelled, `wasteUse`.
 *
 * Registered first among the `dnd5e.preUseActivity` listeners: it must see the entry before a listener suspends it.
 */

import { MODULE_ID } from "../../constants.mjs";
import { createUsageTracker, usageKind } from "../../core/engine/lifecycle.mjs";
import { localPrompts } from "../../adapter/table/dialogs.mjs";
import { route } from "../router.mjs";

const POLL_MS = 200;

let timer = null;
/** The aiming this client waits for, read from the interface (given at registration: runtime/ never imports ui/). */
let targetingState = () => null;

const tracker = createUsageTracker({
  now: () => Date.now(),
  makeId: () => foundry.utils.randomID(),
  emit: ({ key, ...event }) => {
    // §636: on the client that uses an activity, when the use begins and when it ends: `({ id, phase: "begin"|"end", reason, kind,
    // activity, item, actor, token, user })` — `reason` (end only) `used` / `cancelled` / `wasted` / `stale`; `kind` `spell` /
    // `attack` / `other`; documents, `token` the user's token on the viewed scene or null. Open uses: `api.ui.usages()`.
    Hooks.callAll(`${MODULE_ID}.usage`, event);
  }
});

/** The token that acts, on the viewed scene. */
function tokenOf(actor) {
  if ( !actor ) return null;
  if ( actor.token && (actor.token.parent === canvas?.scene) ) return actor.token;
  return actor.getActiveTokens?.(false, true)?.find(t => t.parent === canvas?.scene) ?? null;
}

/** Is something still open on this client that may relaunch this use? */
function busy(key) {
  if ( targetingState() ) return true;
  if ( canvas?.regions?._placementContext ) return true;
  if ( localPrompts().length ) return true;
  const { DialogV2 } = foundry.applications.api;
  for ( const app of foundry.applications.instances.values() ) {
    if ( !app.rendered ) continue;
    if ( app instanceof DialogV2 ) return true;
    // dnd5e's usage window (ActivityUsageDialog) of this activity.
    if ( app.activity?.uuid === key ) return true;
  }
  return false;
}

function watch() {
  if ( timer || !tracker.size ) return;
  timer = setInterval(() => {
    tracker.sweep(busy);
    if ( !tracker.size ) { clearInterval(timer); timer = null; }
  }, POLL_MS);
}

function onPreUse(activity) {
  if ( !activity?.uuid ) return;
  const item = activity.item ?? null;
  const actor = activity.actor ?? null;
  tracker.enter(activity.uuid, {
    kind: usageKind({ itemType: item?.type ?? null, activityType: activity.type ?? null }),
    activity, item, actor, token: tokenOf(actor), user: game.user
  });
  watch();
}

/**
 * Something works for this use until `work` settles (a relaunch, a gate that asks its questions): it is not judged given up
 * meanwhile. Returns `work` as given.
 */
export function holdUsage(activity, work) {
  const release = tracker.hold(activity?.uuid ?? activity);
  Promise.resolve(work).then(release, release);
  return work;
}

/** A known exit of a use: `cancelled`, `wasted`. Nothing when no use of this activity is open. */
export function endUsage(activity, reason="cancelled") {
  return tracker.end(activity?.uuid ?? activity, reason);
}

/** The uses open on this client: `[{ id, kind, activity, item, actor, token, since }]` (uuids). */
export function openUsages() {
  return tracker.list().map(u => ({ id: u.id, kind: u.kind, activity: u.key, item: u.item?.uuid ?? null, actor: u.actor?.uuid ?? null,
    token: u.token?.uuid ?? null, since: u.since }));
}

/** The interface gives its aiming reader (ui/pointer.mjs `pendingTargeting`), before the registration. */
export function usageTargetingSource(read) {
  targetingState = read;
}

export function registerLifecycle() {
  route("dnd5e.preUseActivity", onPreUse, { label: "use lifecycle: begin not published" });
  route("dnd5e.postUseActivity", activity => { endUsage(activity, "used"); }, { label: "use lifecycle: end not published" });
  route("canvasTearDown", () => { for ( const use of tracker.list() ) tracker.end(use.key, "stale"); },
    { label: "use lifecycle: open uses not closed" });
}
