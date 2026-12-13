/**
 * #418: one use at a time per creature, on the client that uses it. A use takes its creature's lock when it enters the engine's
 * checks, and keeps it through its relaunches (they carry the lock's id); the lock is given back once the turn's budget has paid
 * for the use, or when the use is given up. A second use that comes meanwhile (a second click on the weapon while the first attack
 * resolves) waits for the lock, then starts again and is judged on the budget as the first one left it. When the first use is given
 * up instead (its window closed), the waiting uses of the same activity are given up with it — the cancel answers the double click —
 * and the others start again.
 *
 * Pure: no Foundry global. The runtime gives the clock and the ids.
 */

/** A lock held longer than this is forgotten: a use that never reported its end must not freeze its creature. */
export const STALE_USE_LOCK_MS = 120000;

/** The turn's legality keys (core/turn/turn.mjs, `checkUse`) that say the first use spent what the second one needed. */
const SPENT_BY_THE_FIRST = new Set(["noAction", "noBonus", "lightExtraUsed"]);

/**
 * #418 (owner's answer, 2026-12-13): a double click whose second use has nothing left to pay with is ignored in silence. True when the
 * use waited for a use of the SAME activity and the turn's legality now refuses it for lack of the action, the Bonus Action or the
 * attack. Any other waiting use is judged as usual (its window, if refused).
 * @param {{sameActivity: boolean, budgetKeys: string[]}} facts
 */
export const silentDouble = ({ sameActivity, budgetKeys }) => !!sameActivity && (budgetKeys ?? []).some(k => SPENT_BY_THE_FIRST.has(k));

/**
 * @param {object} deps
 * @param {() => number} deps.now
 * @param {() => string} deps.makeId
 */
export function createUseLock({ now, makeId }) {
  /** creature key → { id, activity, since } */
  const held = new Map();
  /** creature key → waiting uses: `{ activity, resume }` */
  const waiting = new Map();

  function current(actor) {
    const lock = held.get(actor);
    if ( lock && ((now() - lock.since) > STALE_USE_LOCK_MS) ) {
      held.delete(actor);
      return null;
    }
    return lock ?? null;
  }

  function giveBack(actor, id=null) {
    const lock = held.get(actor);
    if ( !lock || (id && (lock.id !== id)) ) return [];
    held.delete(actor);
    const resumed = waiting.get(actor) ?? [];
    waiting.delete(actor);
    return resumed;
  }

  return {
    /**
     * A use enters. It passes when its creature holds no lock, or when the lock is its own (`lockId`, carried by a relaunch);
     * it then holds the lock. Otherwise it must wait.
     * @param {string} actor     The creature's key.
     * @param {string} activity  The activity's key.
     * @param {string|null} [lockId]
     * @returns {{wait: true}|{wait: false, id: string}}
     */
    enter(actor, activity, lockId=null) {
      const lock = current(actor);
      if ( lock && (lock.id !== lockId) ) return { wait: true };
      const id = lock?.id ?? lockId ?? makeId();
      held.set(actor, { id, activity, since: lock?.since ?? now() });
      return { wait: false, id };
    },

    /** A use of `activity` waits for its creature's lock: it is returned by the `release` that frees it. */
    wait(actor, activity, resume) {
      if ( !waiting.has(actor) ) waiting.set(actor, []);
      waiting.get(actor).push({ activity, resume });
    },

    /**
     * Gives the lock back (only the lock `id`, when given). Returns the waiting uses, in their order.
     * @returns {{activity: string, resume: Function}[]}
     */
    release: giveBack,

    /**
     * Gives back the lock a use of this activity holds (the use was given up). `dropped`: the waiting uses of the same activity, given
     * up with it; `resumed`: the others, to start again.
     * @returns {{dropped: object[], resumed: object[]}}
     */
    releaseActivity(activity) {
      for ( const [actor, lock] of held ) {
        if ( lock.activity !== activity ) continue;
        const waiters = giveBack(actor, lock.id);
        return { dropped: waiters.filter(w => w.activity === activity), resumed: waiters.filter(w => w.activity !== activity) };
      }
      return { dropped: [], resumed: [] };
    },

    /** The lock a creature holds, or null. */
    holder(actor) {
      return current(actor);
    }
  };
}
