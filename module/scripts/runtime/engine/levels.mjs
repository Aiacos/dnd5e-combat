/**
 * Le niveau d'automatisation du monde (SPEC §117, core/engine/levels.mjs) : Essentiel, Assisté, Intégral.
 *
 * Un réglage de monde, enregistré le PREMIER — la fenêtre des réglages du cœur liste ceux d'un module dans leur ordre
 * d'inscription (client/applications/settings/config.mjs:71), il s'y lit donc en tête. Il est lu une fois, au chargement : en
 * changer recharge le monde (`requiresReload`), car il décide de ce qui s'inscrit sur les hooks.
 */
import { MODULE_ID } from "../../constants.mjs";
import { LEVELS, DEFAULT_LEVEL, atLeast, featureLevel } from "../../core/engine/levels.mjs";
import { setContentEnabled } from "../../adapter/content/content.mjs";
import { CORE_LEVEL_DEFAULTS, defaultAt } from "../../core/engine/level-defaults.mjs";
import { resolveDefault } from "../../core/support/settings-imposed.mjs";
import { isStored, runOnChange } from "../../adapter/support/settings-store.mjs";
import { withoutRoutes, route } from "../router.mjs";
import { log } from "../shared.mjs";

export const LEVEL_SETTING = "automationLevel";

let current = DEFAULT_LEVEL;

/** Le niveau en vigueur sur ce client. */
export function automationLevel() {
  return current;
}

/** Le niveau en vigueur comprend-il ce qui demande `min` ? */
export function levelAtLeast(min) {
  return atLeast(current, min);
}

/** À appeler en tout premier, pendant `init` : déclare le réglage, lit le niveau, ouvre ou ferme le contenu. */
export function registerLevel() {
  game.settings.register(MODULE_ID, LEVEL_SETTING, {
    name: "DND5ECOMBAT.Niveau.Nom", hint: "DND5ECOMBAT.Niveau.Aide",
    scope: "world", config: true, type: String, default: DEFAULT_LEVEL, requiresReload: true,
    choices: Object.fromEntries(LEVELS.map(l => [l, `DND5ECOMBAT.Niveau.${l}`]))
  });
  const stored = game.settings.get(MODULE_ID, LEVEL_SETTING);
  current = LEVELS.includes(stored) ? stored : DEFAULT_LEVEL;
  setContentEnabled(atLeast(current, "full"));
  log(`automation level: ${current}`);
  addLevelDefaults(MODULE_ID, CORE_LEVEL_DEFAULTS);
  route("setup", applyLevelDefaults, { always: true, label: "automation level: defaults by level" });
  route("ready", applyLevelDefaults, { always: true, label: "automation level: defaults by level (late settings)" });
}

/*
 * #423 step 2: defaults by level. Foundry reads `setting.default` at each read when nothing is stored
 * (client/helpers/client-settings.mjs:212-231), so replacing the registered default is enough; a stored value is untouched. The
 * level is read once per load and a level change reloads (requiresReload), so the defaults are set once, at `setup` (and again
 * at `ready` for settings registered late). A setting whose read value changes runs its `onChange` (Foundry runs none for a
 * changed default).
 */
const levelDefaults = new Map();   // « module.key » → { level: value }
const registeredDefaults = new Map();   // « module.key » → the default the module registered (Full's)

/** The values a GM imposes on this client (empty on a GM's client): « module.key » → value. Set by runtime/support/settings-imposed.mjs. */
let imposed = {};

/** Is this setting imposed by the GM on this client? */
export function isImposed(id) {
  return Object.hasOwn(imposed, id);
}

/** Makes the imposed values the defaults of their settings; a setting no longer imposed gets its level default back. */
export function setImposedDefaults(values) {
  imposed = { ...values };
  applyLevelDefaults();
}

/** #424 A2: does this setting's default depend on the automation level (« module.key »)? */
export function levelDependent(id) {
  return levelDefaults.has(id);
}

/** Declares level defaults for a module's own settings (setting key → { level: value }); `api.settings.registerWindow`. */
export function addLevelDefaults(namespace, table) {
  for ( const [key, byLevel] of Object.entries(table ?? {}) ) levelDefaults.set(`${namespace}.${key}`, byLevel);
}

/** #455: a setting whose default is computed (`(level, registered) → value`), read again by `refreshLevelDefaults`; shows the padlock. */
export function addDefaultProvider(id, provider) {
  levelDefaults.set(id, provider);
}

/** The default of a listed setting at the current level (its registered default when the table has no value for it). */
export function refreshLevelDefaults() {
  applyLevelDefaults();
}

function applyLevelDefaults() {
  // Default order (SET-40): the imposed value, then the level's or the roll table's, then the declared one (settings-imposed.mjs).
  const ids = new Set([...levelDefaults.keys(), ...Object.keys(imposed), ...registeredDefaults.keys()]);
  for ( const id of ids ) {
    const byLevel = levelDefaults.get(id);
    const s = game.settings.settings.get(id);
    if ( !s ) continue;   // not registered yet: `ready` tries again
    if ( !registeredDefaults.has(id) ) registeredDefaults.set(id, s.default);
    const value = resolveDefault(id, { imposed, levelValue: defaultAt(byLevel, current, registeredDefaults.get(id)) });
    const choices = (typeof s.choices === "object") && s.choices ? Object.keys(s.choices) : null;
    if ( choices && !choices.includes(String(value)) ) { log(`level defaults: « ${value} » is not a choice of ${id}, kept ${s.default}`); continue; }
    if ( foundry.utils.equals(s.default, value) ) continue;
    const before = game.settings.get(s.namespace, s.key);
    s.default = value;
    if ( !isStored(id) && !foundry.utils.equals(before, value) ) runOnChange(id);
  }
}

/**
 * Inscrit une fonction du point d'entrée selon le niveau : à son niveau ou au-dessus, normalement ; au-dessous, sans ses
 * écoutes (ses réglages et ses requêtes restent déclarés, pour qui les lit).
 */
export function gated(register) {
  return levelAtLeast(featureLevel(register.name)) ? register() : withoutRoutes(register.name, register);
}
