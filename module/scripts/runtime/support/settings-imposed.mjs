/**
 * Settings the GM imposes on players (mechanism and rules: core/support/settings-imposed.mjs, spec `SETTINGS.md` §4).
 * Two hidden settings: the world's `imposedSettings` (« module.key » → value, written by the GM only) and this browser's
 * `imposedAside` (the values a player had chosen, kept while the setting is imposed). A player's client applies the world's map at
 * `ready` and at each change; a GM's client never does. Nothing of Foundry is wrapped: only the setting's default
 * (runtime/engine/levels.mjs) and this browser's stored value change.
 */
import { MODULE_ID } from "../../constants.mjs";
import { IMPOSABLE_KEYS, cleanImposed, effectiveImposed, planSync, nextAside, describeChange, checkImposable, splitId, mergeWorldMap, retireImposed } from "../../core/support/settings-imposed.mjs";
import { ATTACK_SWITCHES } from "../../core/engine/auto-roll.mjs";
import { isStored, removeStored } from "../../adapter/support/settings-store.mjs";
import { setImposedDefaults, isImposed } from "../engine/levels.mjs";
import { route } from "../router.mjs";
import { loc, log, isExecutor } from "../shared.mjs";

export const IMPOSED_SETTING = "imposedSettings";
export const ASIDE_SETTING = "imposedAside";

const neighbours = new Set();   // « module.key » ids a neighbour declared through `registerWindow({ imposable })` (step 2)
let redraw = () => {};

/** The ids that may be imposed: the Core's own, and the keys the modules declared and the Core accepted. */
export const imposableIds = () => [...IMPOSABLE_KEYS.map(key => `${MODULE_ID}.${key}`), ...neighbours];

/** The window gives the function that redraws a player's open window when an imposition changes (runtime never imports ui). */
export function onImposedRedraw(fn) {
  redraw = fn;
}

/**
 * `registerWindow({ imposable })` of a module (SET-35): the accepted keys join the closed list, the refused ones are logged by key and
 * reason. A module registered after the `ready` is applied at once.
 * @param {string} namespace
 * @param {unknown} keys
 * @param {{shown: Iterable<string>, gmOnly?: Iterable<string>}} where   The module's window keys and GM-only keys.
 */
export function declareImposable(namespace, keys, where) {
  const { ok, refused } = checkImposable(keys, key => game.settings.settings.get(`${namespace}.${key}`) ?? null, where);
  for ( const { key, reason } of refused ) log(`imposable setting refused in ${namespace}: ${JSON.stringify(key)} (${reason})`);
  for ( const key of ok ) neighbours.add(`${namespace}.${key}`);
  if ( ok.length && game.ready ) syncImposed();
}

const readObject = key => { try { return game.settings.get(MODULE_ID, key) ?? {}; } catch { return {}; /* not declared yet */ } };

/** The world's imposed map, cleaned (what a GM's window edits). */
export const worldImposed = () => cleanImposed(readObject(IMPOSED_SETTING), imposableIds());

/** Writes the world's imposed map (a GM). */
export function writeWorldImposed(map) {
  return game.settings.set(MODULE_ID, IMPOSED_SETTING, mergeWorldMap(readObject(IMPOSED_SETTING), map, imposableIds()));
}

/** Is this setting fixed by the GM on this client (a player's)? */
export const imposedHere = id => isImposed(id);

let last = null;      // the imposed map of the previous run: the notice names what changed since
let chain = Promise.resolve();

const nameOf = id => game.i18n.localize(game.settings.settings.get(id)?.name ?? id);

function notify(ids, key) {
  if ( ids.length ) ui.notifications.info(loc(key, { names: ids.map(nameOf).join(", ") }));
}

/** One synchronisation of this client with the world's map (runs are queued, never concurrent). */
export function syncImposed() {
  chain = chain.then(run).catch(err => log(`imposed settings: ${err.message}`));
  return chain;
}

async function run() {
  const imposed = effectiveImposed(worldImposed(), { isGM: game.user.isGM });
  // The defaults first: a stored value cleared below then reads the imposed value, and its change callback sees it.
  setImposedDefaults(imposed);
  // A value kept aside for a setting that is not registered (a module off for this session, a retired setting) is left where it is.
  const kept = readObject(ASIDE_SETTING);
  const aside = Object.fromEntries(Object.entries(kept).filter(([id]) => game.settings.settings.has(id)));
  const stored = {};
  for ( const id of imposableIds() ) {
    if ( isStored(id) && (Object.hasOwn(imposed, id) || Object.hasOwn(aside, id)) ) {
      stored[id] = game.settings.get(...splitId(id));
    }
  }
  const plan = planSync({ imposed, aside, stored });
  if ( plan.toAside.length || plan.toRestore.length ) {
    // The copy first, the clearing after: a crash in between loses nothing (the next run finds both and clears the stored one).
    const after = nextAside(kept, plan);
    if ( plan.toAside.length ) await game.settings.set(MODULE_ID, ASIDE_SETTING, after);
    for ( const { id } of plan.toAside ) await removeStored(id);
    for ( const { id, value, write } of plan.toRestore ) if ( write ) await game.settings.set(...splitId(id), value);
    if ( plan.toRestore.length ) await game.settings.set(MODULE_ID, ASIDE_SETTING, after);
  }
  const last0 = last;
  const change = describeChange(last, imposed);
  last = imposed;
  // A player's open DAS window shows the imposed rows greyed: it redraws when an imposition changed.
  if ( !game.user.isGM && (change.set.length || change.lifted.length || plan.toAside.length || plan.toRestore.length) ) redraw();
  notify(change.set, "Reglages.Imposes.Fixe");
  notify(change.lifted, "Reglages.Imposes.Libre");
  if ( !last0 && !game.user.isGM ) {
    // First run of the session (a login after a change made while offline): what was just set aside or restored is named once.
    notify(plan.toAside.filter(a => !Object.hasOwn(aside, a.id)).map(a => a.id), "Reglages.Imposes.Fixe");
    notify(plan.toRestore.filter(r => r.write).map(r => r.id), "Reglages.Imposes.Libre");
  }
}

/** A value written to an imposed setting anyway (Foundry's own window, a macro): it goes aside, the imposed value stays. */
function onClientWrite(key) {
  if ( !isImposed(key) || !isStored(key) ) return;
  syncImposed();
}

/** #455: once, the active GM moves what the world imposed through a retired setting to the automatic roll table. */
async function retireOnce() {
  const retired = isExecutor() ? retireImposed(readObject(IMPOSED_SETTING), MODULE_ID) : null;
  if ( !retired ) return;
  if ( retired.attackPlayers !== null ) await game.settings.set(MODULE_ID, ATTACK_SWITCHES.players, retired.attackPlayers);
  await game.settings.set(MODULE_ID, IMPOSED_SETTING, retired.map);
  log(`imposed settings: a retired setting moved to the automatic roll table (attack, players: ${retired.attackPlayers ?? "unchanged"})`);
}

/** At `init`, after the level (its defaults are what this overrides). */
export function registerImposed() {
  game.settings.register(MODULE_ID, IMPOSED_SETTING, { scope: "world", config: false, type: Object, default: {},
    onChange: () => syncImposed() });
  game.settings.register(MODULE_ID, ASIDE_SETTING, { scope: "client", config: false, type: Object, default: {} });
  route("ready", retireOnce, { always: true, label: "imposed settings: retired settings moved to the automatic roll table" });
  route("ready", () => syncImposed(), { always: true, label: "imposed settings: applied on this client" });
  route("clientSettingChanged", onClientWrite, { always: true, label: "imposed settings: a value written anyway goes aside" });
}
