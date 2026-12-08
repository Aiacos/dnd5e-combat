/**
 * The GM's quick-conditions drawer, at the bottom of a token's context menu: what is decided without Foundry.
 *
 * The drawer shows the cover conditions (exclusive of each other), then the GM's favourite conditions. Any status of
 * `CONFIG.statusEffects` is eligible, whoever registered it: nothing here names a status but the cover ones.
 */
import { COVER_STATUS } from "../attack/cover.mjs";

/**
 * The cover conditions, in the order of the drawer: no cover, half, three-quarters, total (§620, `COVER_STATUS`). Data: a status
 * that the world does not register is left out of the drawer (`drawerModel`).
 */
export const COVER_CONDITIONS = Object.freeze([COVER_STATUS.none, COVER_STATUS.half, COVER_STATUS.threeQuarters, COVER_STATUS.total]);

/**
 * The statuses a drawer may offer, from `CONFIG.statusEffects`: those with an id, shown on the token HUD (`hud: false` hides one;
 * `hud.actorTypes` restricts it to some actor types, as the core does).
 * @param {object[]} statusEffects                  `CONFIG.statusEffects`
 * @param {{ actorType?: string|null }} [options]   the actor's type, to honour `hud.actorTypes`
 * @returns {{ id: string, name: string, img: string }[]}
 */
export function eligibleStatuses(statusEffects, { actorType=null }={}) {
  const seen = new Set();
  const out = [];
  for ( const status of Array.isArray(statusEffects) ? statusEffects : [] ) {
    const id = status?.id;
    if ( (typeof id !== "string") || !id || seen.has(id) ) continue;
    if ( status.hud === false ) continue;
    const types = status.hud?.actorTypes;
    if ( actorType && Array.isArray(types) && !types.includes(actorType) ) continue;
    seen.add(id);
    out.push({ id, name: String(status.name ?? status.label ?? id), img: String(status.img ?? status.icon ?? "") });
  }
  return out;
}

/** A stored favourites list made safe: strings only, no duplicate, order kept. */
export function cleanFavourites(list) {
  const out = [];
  for ( const id of Array.isArray(list) ? list : [] ) {
    if ( (typeof id === "string") && id && !out.includes(id) ) out.push(id);
  }
  return out;
}

/**
 * The favourites after adding or removing a status (`on` absent: the opposite of what it is). A new favourite goes last.
 * @returns {string[]}  a new list
 */
export function toggleFavourite(list, id, on=undefined) {
  const current = cleanFavourites(list);
  if ( (typeof id !== "string") || !id ) return current;
  const has = current.includes(id);
  const wanted = (on === undefined) ? !has : !!on;
  if ( wanted === has ) return current;
  return wanted ? [...current, id] : current.filter(f => f !== id);
}

/**
 * What a click on a drawer button changes: `[{ id, active }]`, in the order to apply. A status of `group` (the cover
 * conditions) replaces the others of its group; a click on the active one removes it.
 * @param {string} id
 * @param {Iterable<string>} active   the statuses the actor has
 * @param {string[]} [group]          the statuses exclusive of each other `id` belongs to
 */
export function togglePlan(id, active, group=[]) {
  const has = new Set(active ?? []);
  if ( has.has(id) ) return [{ id, active: false }];
  const others = group.includes(id) ? group.filter(g => (g !== id) && has.has(g)) : [];
  return [...others.map(g => ({ id: g, active: false })), { id, active: true }];
}

/**
 * What the drawer shows for one token: the cover row, the favourites row and the rest (the picker lists `favourites` then
 * `others`). A cover condition is never a favourite (it is always there); an unknown favourite (a module switched off) is kept in
 * the stored list but not shown.
 * @param {object} data
 * @param {{ id: string, name: string, img: string }[]} data.statuses   `eligibleStatuses()`
 * @param {string[]} data.favourites
 * @param {Iterable<string>} data.active                                the statuses the actor has
 * @param {string[]} [data.cover]
 */
export function drawerModel({ statuses, favourites, active, cover=COVER_CONDITIONS }) {
  const has = new Set(active ?? []);
  const byId = new Map((statuses ?? []).map(s => [s.id, s]));
  const row = (id, extra={}) => ({ ...byId.get(id), active: has.has(id), ...extra });
  const coverIds = cover.filter(id => byId.has(id));
  const favouriteIds = cleanFavourites(favourites).filter(id => byId.has(id) && !coverIds.includes(id));
  const others = [...byId.keys()].filter(id => !coverIds.includes(id) && !favouriteIds.includes(id));
  return {
    cover: coverIds.map(id => row(id)),
    favourites: favouriteIds.map(id => row(id, { favourite: true })),
    others: others.map(id => row(id, { favourite: false }))
  };
}
