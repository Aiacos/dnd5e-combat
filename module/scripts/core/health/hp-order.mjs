/**
 * Journal §892 — one Hit Point change at a time per creature.
 *
 * dnd5e's `Actor5e#applyDamage` reads the Hit Points, computes ABSOLUTE values from them and only then awaits the write
 * (dnd5e.mjs 6.1.2: 44191-44237); a client's copy of the sheet changes when the server answers. Two applications started at the
 * same instant on one creature therefore read the same Hit Points and write the same value: one of them is lost (two traps of 5
 * damage set off by one arrival: 5 Hit Points lost instead of 10).
 *
 * The order below is a queue per creature: an application starts once the previous one of the same creature has finished, so it
 * reads the sheet after that write has landed. It orders the applications of ONE client only (two clients writing at once stay
 * outside its reach).
 */

/**
 * @param {{find: (uuid: string) => object|null}} ports  `find`: the sheet as it is now, by uuid; null once deleted.
 * @returns {(uuid: string, task: (sheet: object) => Promise<any>) => Promise<any>}  Runs `task` in the creature's turn, with the
 *   sheet read at that moment. A creature that no longer exists: `task` is not run and the result is null. A task that fails gives
 *   its error to whoever awaits it and does not block the following ones. Alone in its queue, a task starts after one resolved
 *   promise, with no other delay.
 */
export function hpOrder({ find }) {
  const tails = new Map();
  return function inTurn(uuid, task) {
    const step = () => {
      const sheet = find(uuid);
      return sheet ? task(sheet) : null;
    };
    const run = (tails.get(uuid) ?? Promise.resolve()).then(step);
    // The caller's link is created BEFORE the queue's (as in runtime/queue.mjs): whoever awaits THIS promise directly resumes
    // before the next application of the same creature starts. A caller further up a chain of async functions may resume after
    // it has started: nothing relies on that order, each application reads the sheet anew. An error nobody awaits stays a
    // visible unhandled rejection.
    const out = run.then(value => value);
    const tail = run.then(() => {}, () => {});
    tails.set(uuid, tail);
    // Nothing is kept for a creature whose queue is empty.
    tail.then(() => { if ( tails.get(uuid) === tail ) tails.delete(uuid); });
    return out;
  };
}
