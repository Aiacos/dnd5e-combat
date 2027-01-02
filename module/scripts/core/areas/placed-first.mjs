/**
 * Issue #532: the waits of the areas placed before their use is paid (runtime/areas/placed-first.mjs). One wait per use: the
 * placement is opened, then one of three things ends it —
 *  - the place chosen is handed over (`hand`): the wait resolves with it, nothing was created;
 *  - the placement comes back with nothing and nobody holds it: given up (`null`);
 *  - the placement never began (a listener took it over or refused it): `{ takenOver: true }`.
 * A listener that refuses the place to ask a question, or to switch the view first, holds the wait (`hold`), then hands the place
 * over (`hand`) or opens the placement again (`reopen`).
 *
 * Pure: no Foundry global. `open` is the placement itself (dnd5e's `TemplatePlacement.fromActivity`), given by the caller.
 */

/**
 * @returns {{
 *   wait: (key: string, open: () => Promise<any>) => Promise<{value: any}|{takenOver: true}|null>,
 *   began: (key: string) => boolean, hold: (key: string) => boolean, hand: (key: string, value: any) => boolean,
 *   reopen: (key: string) => boolean, drop: (key: string) => boolean, waits: (key: string) => boolean
 * }}
 */
export function createPlacementDesk() {
  const waiting = new Map();

  function finish(key, entry, result) {
    if ( waiting.get(key) !== entry ) return false;
    waiting.delete(key);
    entry.resolve(result);
    return true;
  }

  /** One round of the placement: over when `open()` settles. */
  function round(key, entry) {
    entry.rounds += 1;
    const over = () => {
      entry.rounds -= 1;
      // Handed over meanwhile, or held by a listener that will hand it over or open it again.
      if ( (waiting.get(key) !== entry) || (entry.holds > 0) || (entry.rounds > 0) ) return;
      finish(key, entry, entry.began ? null : { takenOver: true });
    };
    Promise.resolve().then(() => entry.open()).then(over, over);
  }

  return {
    /** Opens the wait of `key` and its placement. A former wait of the same key is given up. */
    wait(key, open) {
      const former = waiting.get(key);
      if ( former ) finish(key, former, null);
      return new Promise(resolve => {
        const entry = { open, resolve, holds: 0, rounds: 0, began: false };
        waiting.set(key, entry);
        round(key, entry);
      });
    },
    /** The placement of `key` really opens (no listener took it over). */
    began(key) {
      const entry = waiting.get(key);
      if ( entry ) entry.began = true;
      return !!entry;
    },
    /** A listener refuses the place chosen and will come back: the wait stays open. */
    hold(key) {
      const entry = waiting.get(key);
      if ( entry ) entry.holds += 1;
      return !!entry;
    },
    /** The place chosen: the wait ends with it. false when nothing waits (the caller then creates the area itself). */
    hand(key, value) {
      const entry = waiting.get(key);
      return entry ? finish(key, entry, { value }) : false;
    },
    /** The holder gives the place up and the placement opens again. false when nothing waits. */
    reopen(key) {
      const entry = waiting.get(key);
      if ( !entry ) return false;
      entry.holds = Math.max(0, entry.holds - 1);
      round(key, entry);
      return true;
    },
    /** The holder failed: the wait ends as given up, so that nothing stays suspended. false when nothing waits. */
    drop(key) {
      const entry = waiting.get(key);
      return entry ? finish(key, entry, null) : false;
    },
    waits: key => waiting.has(key)
  };
}

/**
 * Does this use place its area first? What the interface reads before it suspends a use (ui/area-first.mjs).
 * @param {object} use
 * @param {boolean} use.planned      dnd5e plans to place a template for this use (`create.measuredTemplate`).
 * @param {boolean} use.supplied     The content supplies the template, placed with the mouse (§91).
 * @param {boolean} use.declined     The caller gave the placement up (`create.measuredTemplate: false`).
 * @param {boolean} use.shape        The template has a shape dnd5e can place.
 * @param {boolean} use.placed       The place is already chosen (the relaunch after the placement).
 * @param {boolean} use.aimed        The area was aimed by the engine (Cone, Line, wall).
 * @param {boolean} use.confirmed    A caller that confirms outright (connector, scenarios, a forced recast).
 * @param {boolean} use.onSelf       The engine places this area on its user, with no click (§47), or after a teleport (§463).
 * @param {boolean} use.canPlace     Canvas ready, the user owns the caster and may create regions.
 * @returns {boolean}
 */
export function placesFirst({ planned=false, supplied=false, declined=false, shape=false, placed=false, aimed=false, confirmed=false,
  onSelf=false, canPlace=false }={}) {
  if ( placed || aimed || confirmed || onSelf || !canPlace || !shape || declined ) return false;
  return planned || supplied;
}

/**
 * Is the area this use places on its user shown before the use is paid (setting `selfAreaShown`)? There is nothing to aim: its user sees
 * whom it would take, then uses it or gives it up.
 * @param {object} use
 * @param {boolean} use.setting     The table asked for it.
 * @param {boolean} use.onSelf      The engine places the area of this use on its user, with no click (§47).
 * @param {boolean} use.elsewhere   Its area belongs to a teleportation (§462, §463) or starts from a summon: placed as before.
 * @param {boolean} use.shown       Already shown (the relaunch after the click).
 * @param {boolean} use.confirmed   A caller that confirms outright (connector, scenarios, the engine's own uses).
 * @param {boolean} use.canPlace    Canvas ready, the user owns the caster and may create regions.
 * @returns {boolean}
 */
export function showsFirst({ setting=false, onSelf=false, elsewhere=false, shown=false, confirmed=false, canPlace=false }={}) {
  return setting && onSelf && canPlace && !elsewhere && !shown && !confirmed;
}
