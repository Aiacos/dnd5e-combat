/**
 * The lifecycle of a use (journal §636): from the first time an activity enters `dnd5e.preUseActivity` on a client to the moment it
 * is used (its card exists) or given up. Between the two the engine may suspend it several times (aiming, the legality window, a
 * Counterspell…) and relaunch it: each relaunch enters again, and is the same use. Nothing says « given up » in dnd5e or in the
 * engine's own windows (a closed window just drops its promise), so a use is judged given up when nothing holds it any more:
 * no relaunch running, no aiming, no window open, for `graceMs`. A known exit ends it at once with its reason.
 *
 * Pure: the clock, the « is something still open for it » reading and the emission are given by the caller (runtime/engine/lifecycle.mjs).
 */

/** Why a use ended. `used`: its card exists. `cancelled`: given up (aiming closed, window closed or declined). `wasted`: it did not
 * leave but its action is lost (countered, failed, absorbed). `stale`: open for too long, closed by the safety net. */
export const END_REASONS = Object.freeze(["used", "cancelled", "wasted", "stale"]);

/** The nature of a use, for whoever listens: a spell, an attack that is not a spell, anything else. */
export function usageKind({ itemType=null, activityType=null }={}) {
  if ( itemType === "spell" ) return "spell";
  if ( activityType === "attack" ) return "attack";
  return "other";
}

/**
 * @param {object} deps
 * @param {() => number} deps.now
 * @param {(event: object) => void} deps.emit      Receives `{ id, phase: "begin"|"end", reason, key, ...info }`.
 * @param {() => string} deps.makeId
 * @param {number} [deps.graceMs]  How long a use nothing holds any more is kept before it is judged given up.
 * @param {number} [deps.maxMs]    The safety net: a use open longer than this is closed (`stale`).
 */
export function createUsageTracker({ now, emit, makeId, graceMs=1200, maxMs=5 * 60 * 1000 }) {
  /** key (the activity's uuid) → the open use. One use per activity on a client. */
  const open = new Map();

  function close(key, reason) {
    const use = open.get(key);
    if ( !use ) return null;
    open.delete(key);
    emit({ id: use.id, phase: "end", reason, key, ...use.info });
    return use.id;
  }

  return {
    /** The activity enters the use chain: a new use begins, or the open one goes on. Returns its id. */
    enter(key, info={}) {
      const known = open.get(key);
      if ( known ) { known.touched = now(); return known.id; }
      const use = { id: makeId(), info, since: now(), touched: now(), holds: 0 };
      open.set(key, use);
      emit({ id: use.id, phase: "begin", reason: null, key, ...info });
      return use.id;
    },

    /** Something works for this use (a relaunch running, a suspended gate): it cannot be judged given up until released. */
    hold(key) {
      const use = open.get(key);
      if ( !use ) return () => {};
      use.holds += 1;
      let released = false;
      return () => {
        if ( released ) return;
        released = true;
        use.holds -= 1;
        use.touched = now();
      };
    },

    /** A known exit. Returns the id of the use that ended, or null when none was open. */
    end(key, reason) {
      return close(key, END_REASONS.includes(reason) ? reason : "cancelled");
    },

    /**
     * The periodic judgement. `isBusy(key)`: is something still open for this use on this client (aiming, a window)?
     * Returns the keys that ended.
     */
    sweep(isBusy=() => false) {
      const ended = [];
      const t = now();
      for ( const [key, use] of [...open] ) {
        if ( (t - use.since) > maxMs ) { close(key, "stale"); ended.push(key); continue; }
        if ( (use.holds > 0) || isBusy(key) ) { use.touched = t; continue; }
        if ( (t - use.touched) >= graceMs ) { close(key, "cancelled"); ended.push(key); }
      }
      return ended;
    },

    /** The open uses: `[{ id, key, since, ...info }]`. */
    list() {
      return [...open].map(([key, use]) => ({ id: use.id, key, since: use.since, ...use.info }));
    },

    get size() { return open.size; }
  };
}
