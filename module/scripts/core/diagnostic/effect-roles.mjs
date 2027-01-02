/**
 * What an effect of an official item does on the item that carries it, and which of them a repair may copy onto a sheet's item. Pure.
 *
 * dnd5e stores in one list effects that work very differently:
 *  - "passive": applies to the wearer (or to the item, for an enchantment) all the time;
 *  - "rider": one of several powers, asleep until the matching enchantment is applied (Dragon Scale Mail: one resistance per dragon
 *    colour). What puts it to sleep is not on the effect: it is the item's enchant activity, that dnd5e sums up in
 *    `flags.dnd5e.riders.effect` (`Item5e#updateRiderFlags`, dnd5e.mjs:36803). Copied to an item without that activity, every rider is
 *    awake at once;
 *  - "inert": a template an activity applies to someone else, an enchantment profile, a disabled effect. It changes nothing by itself.
 *
 * Rule of the repairs: a power is given to an item only when that item's own original gives it, all the time. Otherwise the item is
 * left alone and the GM is told why.
 */

const activitiesOf = data => Object.values(data?.system?.activities ?? {});
const changesOf = effect => effect?.system?.changes ?? effect?.changes ?? [];

/** What a creature must never be given by mistake: damage and condition traits, languages, a light. */
const SENSITIVE = /^(system\.traits\.(dr|di|dv|dm|ci|languages)(\.|$)|(token|ATL)\.light(\.|$))/;
export const isSensitive = key => SENSITIVE.test(String(key ?? ""));

/**
 * The effects and activities that sleep on this item: its own enchant activities' riders and its enchantments' riders, plus dnd5e's flag.
 * @param {object} data  Item source data.
 * @returns {{ effect: Set<string>, activity: Set<string> }}
 */
export function ridersOf(data) {
  const flags = data?.flags?.dnd5e?.riders ?? {};
  const effect = new Set(flags.effect ?? []), activity = new Set(flags.activity ?? []);
  for ( const a of activitiesOf(data) ) for ( const profile of a?.effects ?? [] ) {
    for ( const id of profile?.riders?.effect ?? [] ) effect.add(id);
    for ( const id of profile?.riders?.activity ?? [] ) activity.add(id);
  }
  for ( const e of data?.effects ?? [] ) {
    if ( e?.type !== "enchantment" ) continue;
    for ( const uuid of e.system?.rider?.effects ?? [] ) if ( String(uuid).startsWith(".ActiveEffect.") ) effect.add(uuid.slice(14));
    for ( const id of e.system?.rider?.activities ?? [] ) activity.add(id);
  }
  return { effect, activity };
}

/** The effect ids this item uses itself: applied by its activities, or placed by its ModifyItem advancements. */
export function usedEffectIds(data) {
  const ids = new Set();
  for ( const a of activitiesOf(data) ) for ( const ref of a?.effects ?? [] ) if ( ref?._id && !ref.uuid ) ids.add(ref._id);
  for ( const adv of Object.values(data?.system?.advancement ?? {}) ) {
    for ( const c of adv?.configuration?.changes ?? [] ) if ( c?._id && !c.uuid ) ids.add(c._id);
  }
  return ids;
}

/** Would this effect be at work by itself on this item (worn, attuned… aside)? */
export const isAwake = effect => !!effect && (effect.transfer === true) && (effect.disabled !== true);

/**
 * The role of an effect on the item that carries it.
 * @param {object} data    Item source data.
 * @param {object} effect  One of its effects.
 * @returns {"passive"|"rider"|"inert"}
 */
export function effectRole(data, effect) {
  if ( ridersOf(data).effect.has(effect?._id) ) return "rider";
  return isAwake(effect) ? "passive" : "inert";
}

/** What an effect changes, one text per change ("key|value"), to compare two effects. */
export const changeKeys = effect => changesOf(effect).map(c => `${c.key}|${c.value}`);

/** Does this effect give what a creature must never be given by mistake? */
export const givesSensitive = effect => changesOf(effect).some(c => isSensitive(c.key));

const plain = html => String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/**
 * Is this item's text still its original's (its shown or its untranslated text)? An empty text proves nothing.
 * @param {string|null} own
 * @param {(string|null)[]} originals
 */
export function sameText(own, originals) {
  const text = plain(own);
  return !!text && (originals ?? []).some(o => plain(o) === text);
}

/**
 * Which effects of an official item may be copied onto this item, and which are left aside, with the reason.
 *  - `copy`: `passive` true when the item gets a power from it, false when the copy changes nothing by itself;
 *  - `left`: "choice" (one power among several, or one that comes with the item's use), "elsewhere" (the item does not come from this
 *    official item: another edition, a homebrew item with the same identifier, another variant), "text" (its text is no longer the
 *    official one, and the effect gives a resistance, a language, a light…).
 * An inert effect that only an activity uses (an enchantment profile, a template) is of no use on an item without that activity: left out
 * without a word.
 * @param {object} item       The sheet's item (source data).
 * @param {object} reference  The official item (source data).
 * @param {{ own: boolean, text: boolean, cited?: Iterable<string> }} facts  `own`: the item comes from this official item; `text`: its text is
 *   still the official one; `cited`: the effect ids the DAS rule of this item looks for.
 * @returns {{ copy: { effect: object, passive: boolean }[], left: { effect: object, reason: "choice"|"elsewhere"|"text" }[] }}
 */
export function copyPlan(item, reference, { own, text, cited=[] }) {
  const have = new Set((item?.effects ?? []).map(e => e._id));
  const asleep = ridersOf(item).effect;
  const used = new Set([...usedEffectIds(item), ...cited]);
  const byActivity = usedEffectIds(reference);
  const copy = [], left = [];
  for ( const effect of reference?.effects ?? [] ) {
    if ( have.has(effect._id) ) continue;
    const role = effectRole(reference, effect);
    if ( asleep.has(effect._id) ) copy.push({ effect, passive: false });
    else if ( (role === "rider") && isAwake(effect) ) left.push({ effect, reason: "choice" });
    else if ( role !== "passive" ) { if ( used.has(effect._id) || (own && !byActivity.has(effect._id)) ) copy.push({ effect, passive: false }); }
    else if ( !own ) left.push({ effect, reason: "elsewhere" });
    else if ( !text && givesSensitive(effect) ) left.push({ effect, reason: "text" });
    else copy.push({ effect, passive: true });
  }
  return { copy, left };
}

/**
 * Is this passive effect one the official item gives by itself, unchanged?
 * @param {object} effect     The sheet's effect.
 * @param {object} reference  The official item (source data).
 */
export function givenBy(effect, reference) {
  const original = (reference?.effects ?? []).find(e => e._id === effect?._id);
  if ( !original || (effectRole(reference, original) !== "passive") ) return false;
  const known = new Set(changeKeys(original));
  return changeKeys(effect).every(k => known.has(k));
}

/** The item's data with dnd5e's rider flag as its own activities and enchantments say it (an item created whole does not get it recomputed). */
export function withRiderFlags(data) {
  const { effect, activity } = ridersOf(data);
  if ( !effect.size && !activity.size ) return data;
  const riders = { ...(effect.size ? { effect: [...effect] } : {}), ...(activity.size ? { activity: [...activity] } : {}) };
  return { ...data, flags: { ...(data.flags ?? {}), dnd5e: { ...(data.flags?.dnd5e ?? {}), riders } } };
}
