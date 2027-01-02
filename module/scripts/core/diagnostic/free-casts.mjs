/**
 * §885: the free castings of a spell (once per long rest, given by a species or a feat) survive its replacement by the official version. Pure.
 *
 * dnd5e writes them on the sheet's copy when the spell is granted (`SpellConfigurationData#applySpellChanges`): a number of uses, how they
 * come back, and either a "forward" activity that spends a use instead of a slot, or a use spent by the casting activity itself. The
 * compendium spell has none of it. An importer writes the same without any advancement to ask: what is on the sheet is the only trace.
 */
const spendsUse = activity => (activity?.consumption?.targets ?? []).some(t => t?.type === "itemUses");
const activitiesOf = data => data?.system?.activities ?? {};

/** Does this spell have uses of its own, and an activity that spends them? */
export const hasFreeCasts = data => (data?.type === "spell") && !!data.system?.uses?.max && Object.values(activitiesOf(data)).some(spendsUse);

/**
 * Puts on `data` (the replacement, changed in place) the uses of the replaced spell and what spends them, under the same activity ids.
 * Nothing when the official spell counts uses itself (Cordon of Arrows): they are the spell's, not a gift.
 * @param {object} data      The replacement's source data, the settings of its grant already on it if it has one.
 * @param {object} old       The replaced spell's source data.
 * @param {object} official  The compendium spell's source data.
 */
export function keepFreeCasts(data, old, official) {
  if ( !hasFreeCasts(old) || official.system?.uses?.max ) return data;
  const { max, spent, recovery } = old.system.uses;
  data.system.uses = { ...(data.system.uses ?? {}), max, spent: spent ?? 0, recovery: structuredClone(recovery ?? []) };
  const activities = data.system.activities = { ...activitiesOf(data) };
  const known = activitiesOf(official);
  const slotted = Object.keys(known).filter(id => known[id].consumption?.spellSlot);
  // The activity cast for free: the one it named, else the only one that casts the spell (another edition, a split copy).
  const targetOf = id => (id in known) ? id : (slotted.length === 1) ? slotted[0] : null;
  for ( const [id, activity] of Object.entries(activitiesOf(old)).filter(([, a]) => spendsUse(a)) ) {
    const forward = (activity.type === "forward") && !(id in known);
    const target = targetOf(forward ? activity.activity?.id : id);
    if ( !target ) continue;
    if ( !forward ) { activities[target] = { ...activities[target], consumption: structuredClone(activity.consumption) }; continue; }
    // The one the grant has just made for the same casting gives way to the sheet's own: same id, a favourite still finds it.
    for ( const [k, a] of Object.entries(activities) ) if ( !(k in known) && (a.type === "forward") && (a.activity?.id === target) && !(k in activitiesOf(old)) ) delete activities[k];
    activities[id] = { ...structuredClone(activity), activity: { ...activity.activity, id: target } };
  }
  return data;
}
