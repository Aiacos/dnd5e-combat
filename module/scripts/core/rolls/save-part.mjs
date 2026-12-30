/**
 * What the engine adds to a saving throw it requests: the entry it hands to dnd5e in `config.rolls`, merged by dnd5e into the
 * creature's own roll (`D20Roll.mergeConfigs`: parts added, data on top, options combined). Pure.
 */

import { foretoldRange } from "../characters/portent.mjs";

/**
 * The Advantage and the Disadvantage go into the options of the roll, where dnd5e keeps those of the sheet, and not on the process
 * configuration: with one from each side, dnd5e's window looks at the options alone to choose its default button, and it opened on
 * the sheet's Advantage while the two cancel. Only what is true is written: dnd5e keeps what the sheet gives.
 * @param {{parts: string[], data: object}} bonus  The bonus of the activity and of cover, with its data.
 * @param {{advantage?: boolean, disadvantage?: boolean, foretold?: number|null}} [rule]  `foretold`: the d20 noted by Portent.
 * @returns {object|null}  The entry, or null when there is nothing to add.
 */
export function saveRollPart(bonus, { advantage=false, disadvantage=false, foretold=null }={}) {
  const options = {
    ...(Number.isInteger(foretold) ? foretoldRange(foretold) : {}),
    ...(advantage ? { advantage: true } : {}),
    ...(disadvantage ? { disadvantage: true } : {})
  };
  // dnd5e copies this data over the saver's own: the bonus must arrive already read, never with the author's `mod` or `prof` (#528).
  const added = bonus.parts.length ? bonus : null;
  if ( !Object.keys(options).length ) return added;
  return { ...added, options };
}
