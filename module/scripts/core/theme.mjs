/**
 * The suite's interface theme (user's decision, 2026-11-28): one choice for every DAS window, dialog and menu, carried by the
 * Core. The GM picks the table's theme, each user may pick their own. Windows never test the theme: they wear the classes
 * given here and read `--das-*` tokens (styles/dnd5e-combat.css, « Interface theme »).
 *
 *   dnd5e-auto   follows Foundry's light / dark setting (the default)
 *   dnd5e-light  the dnd5e system's light look
 *   dnd5e-dark   the dnd5e system's dark look
 *   bg3          the dnd5e dark structure, repainted in dark leather and gold
 *
 * « On the map » rule (user's decision, 2026-11-28): what is laid over the map (context menu, banners) stays dark in the light
 * theme, a light menu gets lost on a light map.
 *
 * Pure: no Foundry dependency.
 */

export const THEME_IDS = Object.freeze(["dnd5e-auto", "dnd5e-light", "dnd5e-dark", "bg3"]);
export const DEFAULT_THEME = "dnd5e-auto";

/** The classes the Core owns on a themed element: removed before the current ones are put back. */
export const THEME_OWNED_CLASSES = Object.freeze(["theme-light", "theme-dark", ...THEME_IDS.map(id => `das-theme-${id}`)]);

const SCHEMES = new Set(["light", "dark"]);
const known = id => THEME_IDS.includes(id);

/**
 * The theme in force for a user.
 * @param {{ world?: string, user?: string, scheme?: string, interfaceScheme?: string }} state
 *   `world`: the table's choice; `user`: this user's ("" = the table's); `scheme`: Foundry's scheme for applications (body);
 *   `interfaceScheme`: Foundry's scheme for the interface layer (`#interface`), where HUDs live.
 * @returns {{ id: string, scheme: "light"|"dark", interfaceScheme: "light"|"dark" }}
 *   `id`: one of THEME_IDS; `scheme`: what windows wear; `interfaceScheme`: what a HUD on the interface layer wears.
 */
export function resolveTheme({ world=DEFAULT_THEME, user="", scheme="dark", interfaceScheme=scheme }={}) {
  const id = known(user) ? user : (known(world) ? world : DEFAULT_THEME);
  const browser = SCHEMES.has(scheme) ? scheme : "dark";
  const iface = SCHEMES.has(interfaceScheme) ? interfaceScheme : browser;
  const fixed = { "dnd5e-light": "light", "dnd5e-dark": "dark", bg3: "dark" }[id];
  return { id, scheme: fixed ?? browser, interfaceScheme: fixed ?? iface };
}

/**
 * The theme classes for an element: `["theme-dark", "das-theme-bg3"]`. `onMap`: laid over the map, dark whatever the scheme.
 * The structural classes (`dnd5e2`, `themed`, `titlebar`) are added by `themedClasses`.
 * @param {{ id: string, scheme: string }} theme
 * @param {{ onMap?: boolean }} [options]
 */
export function themeClasses(theme, { onMap=false }={}) {
  const scheme = onMap ? "dark" : (SCHEMES.has(theme?.scheme) ? theme.scheme : "dark");
  const id = known(theme?.id) ? theme.id : DEFAULT_THEME;
  return [`theme-${scheme}`, `das-theme-${id}`];
}

/**
 * Every class a themed element wears: `dnd5e2` (the system's look), `themed` (Foundry's theme scope), `titlebar` for a window
 * (dnd5e2 hides a window's title without it), then the theme classes.
 * @param {{ id: string, scheme: string }} theme
 * @param {{ onMap?: boolean, application?: boolean }} [options]
 */
export function themedClasses(theme, { onMap=false, application=false }={}) {
  return ["dnd5e2", "themed", ...(application ? ["titlebar"] : []), ...themeClasses(theme, { onMap })];
}

/**
 * A class list rewritten for the theme: the Core's old theme classes out, the current ones in, the rest kept in order.
 * @param {string[]} classes
 * @param {{ id: string, scheme: string }} theme
 * @param {{ onMap?: boolean, application?: boolean }} [options]
 */
export function retheme(classes, theme, options={}) {
  const owned = new Set(THEME_OWNED_CLASSES);
  const kept = (classes ?? []).filter(c => !owned.has(c));
  const added = themedClasses(theme, options).filter(c => !kept.includes(c));
  return [...kept, ...added];
}
