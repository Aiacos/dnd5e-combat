/**
 * The categories of the context menu (spec MNU-80 to MNU-83): an entry may carry a `group`, a short stable key. Entries of one
 * group stay together and a separator is drawn between two groups. Pure: no Foundry.
 */

/**
 * The groups of the engine's own entries. A neighbour module may use one of them to put its entry in that category, or any key of
 * its own.
 */
export const MENU_GROUPS = Object.freeze({
  URGENT: "urgent",   // waits for an answer now: success at a cost
  AID: "aid",         // first aid, give a potion
  ATTACK: "attack",   // attacks, unarmed strike, Grapple, Shove, Release beside them, Help, a piloted object's commands
  ACTION: "action",   // everything else a creature does: follow, mount, end an effect, one's own token
  MOVE: "move",       // a cell: stairs, move, jump
  DOOR: "door",       // a door: open, close, key, pick, force
  VIEW: "view",       // Observe
  GM: "gm",           // the GM's tools
  REPORT: "report"    // Token HUD, bug report: always the last category (LAST_GROUP)
});

/** MNU-84: the category that comes after every other entry, grouped or not, whenever it was pushed. */
export const LAST_GROUP = MENU_GROUPS.REPORT;

/** The group of an entry, or null: a non-empty string; the hint line never has one. */
export const groupOf = entry => (!entry?.hint && (typeof entry?.group === "string") && entry.group) || null;

/**
 * MNU-91: the one reserved group — what creates something on an empty square. In the menu of a square, its entries show only while the
 * GM's « Create on canvas » is on; in the menu of a door or of a token it is a group like any other (MNU-92).
 */
export const CREATE_GROUP = "create";

/** MNU-90, MNU-94: is « Create on canvas » on? A GM's own switch, off by default, and off while the button is hidden. */
export const createOffered = ({ isGM=false, shown=true, on=false }={}) => isGM && (shown !== false) && (on === true);

/** MNU-91: the entries of a square's menu, without those that create while « Create on canvas » is off. */
export const squareEntries = (entries, creating) => (creating ? entries : entries.filter(e => groupOf(e) !== CREATE_GROUP));

/** Gives `group` to the entries that have none yet; returns the same array. */
export function tagEntries(entries, group) {
  for ( const entry of entries ) entry.group ??= group;
  return entries;
}

/**
 * MNU-80, MNU-82: the entries in the order the menu shows them. A group sits where its first entry was pushed, its entries in the
 * order pushed. An entry without a group stays after everything pushed before it; with no group at all the order is unchanged. The
 * entries of `LAST_GROUP` come after all of these (MNU-84), then the hint line.
 * @template {{ group?: string, hint?: boolean }} E
 * @param {E[]} entries
 * @returns {E[]}
 */
export function arrangeEntries(entries) {
  // One block per group: its entries, then those without a group pushed since it started. The first block has no group.
  const blocks = [{ own: [], loose: [] }];
  const byGroup = new Map();
  const closing = [];
  const hints = [];
  for ( const entry of entries ) {
    if ( entry.hint ) { hints.push(entry); continue; }
    const group = groupOf(entry);
    if ( group === LAST_GROUP ) { closing.push(entry); continue; }
    if ( group && !byGroup.has(group) ) {
      byGroup.set(group, { own: [], loose: [] });
      blocks.push(byGroup.get(group));
    }
    if ( group ) byGroup.get(group).own.push(entry);
    else blocks.at(-1).loose.push(entry);
  }
  return [...blocks.flatMap(b => [...b.own, ...b.loose]), ...closing, ...hints];
}

/**
 * MNU-81, MNU-82: for each arranged entry, does a separator come before it? Only where a group follows another one: never first,
 * last or twice in a row, and never because of an entry without a group.
 * @param {{ group?: string, hint?: boolean }[]} arranged  what `arrangeEntries` returned
 * @returns {boolean[]}
 */
export function separatorsBefore(arranged) {
  let last = null;
  return arranged.map(entry => {
    const group = groupOf(entry);
    if ( !group ) return false;
    const starts = (last !== null) && (group !== last);
    last = group;
    return starts;
  });
}
