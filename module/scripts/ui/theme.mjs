/**
 * The suite's interface theme (user's decision, 2026-11-28; rules in core/support/theme.mjs): the settings, the public reading
 * (`api.ui.theme`, `api.ui.themeClasses`, `api.ui.applyTheme`) and the hook `dnd5e-combat.themeChanged`.
 *
 * A window opts in with the class `das-themed` in its `classes` (an `ApplicationV2` or a `DialogV2`): before its first render the
 * Core adds `dnd5e2 themed titlebar theme-<scheme> das-theme-<id>`, and repaints it when the theme changes. HTML built by hand
 * (a menu, a banner) carries `das-themed` too and calls `api.ui.applyTheme(element)` once; `das-on-map` marks what is laid over the
 * map (dark whatever the scheme).
 *
 * Settings: `uiTheme` (world, the table's theme, default « dnd5e auto ») and `uiThemeUser` (user, "" = the table's): stored on
 * the server, a user finds their choice on any machine.
 */
import { MODULE_ID } from "../constants.mjs";
import { DEFAULT_THEME, THEME_IDS, resolveTheme, retheme, themedClasses } from "../core/support/theme.mjs";
import { route } from "../runtime/router.mjs";

export const THEME_SETTING = "uiTheme";
export const THEME_USER_SETTING = "uiThemeUser";

/**
 * On every client, when the theme this user sees changes (their choice, the table's, or Foundry's light / dark setting under
 * « dnd5e auto »): `({ id, scheme, interfaceScheme })`, as `api.ui.theme()` gives it. Themed windows are already repainted.
 */
export const THEME_HOOK = `${MODULE_ID}.themeChanged`;

const THEMED = "das-themed";
const ON_MAP = "das-on-map";

const read = key => { try { return game.settings.get(MODULE_ID, key); } catch { return undefined; } };

/** Foundry's scheme on an element: `theme-light` / `theme-dark` on it, else null. */
function schemeOf(element) {
  if ( element?.classList.contains("theme-light") ) return "light";
  if ( element?.classList.contains("theme-dark") ) return "dark";
  return null;
}

/** The browser's preference, Foundry's own fallback when its setting is empty (client/game.mjs:1869-1870). */
const browserScheme = () => (globalThis.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark");

/**
 * The theme this user sees: `{ id, scheme, interfaceScheme }`. `id`: `dnd5e-auto` | `dnd5e-light` | `dnd5e-dark` | `bg3` (the
 * user's choice, else the table's); `scheme`: what windows wear (`light` | `dark`; « dnd5e auto » follows Foundry's setting for
 * applications); `interfaceScheme`: the same for a HUD on Foundry's interface layer (its own light / dark setting).
 * @returns {{ id: string, scheme: "light"|"dark", interfaceScheme: "light"|"dark" }}
 */
export function currentTheme() {
  const scheme = schemeOf(document.body) ?? browserScheme();
  const interfaceScheme = schemeOf(document.getElementById("interface")) ?? scheme;
  return resolveTheme({ world: read(THEME_SETTING), user: read(THEME_USER_SETTING), scheme, interfaceScheme });
}

/**
 * The classes a themed element wears for the theme in force: `["dnd5e2", "themed", "theme-dark", "das-theme-bg3"]`, plus
 * `titlebar` with `{ application: true }`. `{ onMap: true }`: laid over the map, dark whatever the scheme.
 * @param {{ onMap?: boolean, application?: boolean }} [options]
 * @returns {string[]}
 */
export const currentThemeClasses = ({ onMap=false, application=false }={}) => themedClasses(currentTheme(), { onMap, application });

/** Rewrites an element's theme classes in place. */
function paint(element, theme) {
  const classes = retheme([...element.classList], theme, { onMap: element.classList.contains(ON_MAP),
    application: element.classList.contains("application") });
  element.className = classes.join(" ");
}

/**
 * Puts the theme in force on an element built by hand (a menu, a banner): it gets `das-themed` and the theme classes, and is
 * repainted with every themed window when the theme changes. `das-on-map` on it (or `{ onMap: true }`): dark whatever the scheme.
 * @param {HTMLElement} element
 * @param {{ onMap?: boolean }} [options]
 * @returns {HTMLElement}
 */
export function applyTheme(element, { onMap=false }={}) {
  if ( !(element instanceof HTMLElement) ) return element;
  element.classList.add(THEMED);
  if ( onMap ) element.classList.add(ON_MAP);
  paint(element, currentTheme());
  return element;
}

/** Before the first render of a window that asked for the theme: its classes are completed before the frame is built. */
function themeBeforeRender(app, context, options) {
  if ( !options?.isFirstRender ) return;
  const classes = app.options?.classes;
  if ( !Array.isArray(classes) || !classes.includes(THEMED) ) return;
  const next = retheme(classes, currentTheme(), { onMap: classes.includes(ON_MAP), application: true });
  classes.splice(0, classes.length, ...next);
}

let last = null;

/** Repaints every themed element of the page, then tells the neighbours if what this user sees changed. */
function repaint() {
  const theme = currentTheme();
  for ( const element of document.querySelectorAll(`.${THEMED}`) ) paint(element, theme);
  for ( const app of foundry.applications.instances.values() ) {
    const classes = app.options?.classes;
    if ( Array.isArray(classes) && classes.includes(THEMED) ) {
      classes.splice(0, classes.length, ...retheme(classes, theme, { onMap: classes.includes(ON_MAP), application: true }));
    }
  }
  const key = `${theme.id}|${theme.scheme}|${theme.interfaceScheme}`;
  if ( key === last ) return;
  last = key;
  Hooks.callAll(THEME_HOOK, theme);
}

export function registerTheme() {
  const choices = Object.fromEntries(THEME_IDS.map(id => [id, `DND5ECOMBAT.Theme.${id}`]));
  game.settings.register(MODULE_ID, THEME_SETTING, {
    name: `DND5ECOMBAT.Reglage.${THEME_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${THEME_SETTING}.Aide`,
    scope: "world", config: true, type: String, default: DEFAULT_THEME, choices, onChange: () => repaint()
  });
  game.settings.register(MODULE_ID, THEME_USER_SETTING, {
    name: `DND5ECOMBAT.Reglage.${THEME_USER_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${THEME_USER_SETTING}.Aide`,
    scope: "user", config: true, type: String, default: "",
    choices: { "": "DND5ECOMBAT.Theme.table", ...choices }, onChange: () => repaint()
  });
  // `always`: the theme is how a window looks, not automation; Theater of the Mind (which pauses routed hooks) must not leave a
  // themed window half-painted (Foundry's text colour on the light fallback card: the release notes reported by Laurent, 2026-11-30).
  route("preRenderApplicationV2", themeBeforeRender, { label: "interface theme: classes of a themed window", always: true });
  // « dnd5e auto » follows Foundry's light / dark setting: repaint once Foundry has moved its classes (client/game.mjs:1873-1893).
  route("clientSettingChanged", key => { if ( key === "core.uiConfig" ) requestAnimationFrame(repaint); },
    { label: "interface theme: follow Foundry's light / dark setting", always: true });
  route("ready", () => { last = null; repaint(); }, { label: "interface theme: first paint" });
}
