/**
 * §630: export and import of the DAS settings as one JSON file — the path shared by the settings window (ui/settings.mjs, its Export /
 * Import buttons and the confirmation window ui/settings-transfer.mjs) and the bench (runtime/testing/testing.mjs, `settingsTransfer`).
 *
 * Which modules and keys travel is the settings window's knowledge (its registry of DAS modules, found by their public title and their
 * own declarations): the window hands it here through `setTransferSource`, so this file names no module. Rules:
 * core/support/settings-transfer.mjs; Foundry access: adapter/support/settings-transfer.mjs.
 */
import { MODULE_ID } from "../../constants.mjs";
import { TABLE_SETTINGS } from "../../core/engine/auto-roll.mjs";
import { buildSettingsFile, readSettingsFile, planImport, settingsFileName } from "../../core/support/settings-transfer.mjs";
import { readModules, exportHeader, writeSettings } from "../../adapter/support/settings-transfer.mjs";

/**
 * The Core's own object settings edited in its windows that are plain configuration: the floating-text theme, the faction table,
 * the list of items that never go through DAS (dnd5e identifiers, nothing tied to a document of the world), the automatic roll table.
 */
export const CORE_PORTABLE = Object.freeze(["floatTheme", "factions", "withoutDas", "imposedSettings", ...TABLE_SETTINGS]);

let source = () => [{ namespace: MODULE_ID, shown: [], portable: CORE_PORTABLE }];

/** The settings window gives its registry: `() => [{ namespace, shown: string[], portable: string[] }]`. */
export function setTransferSource(fn) {
  if ( typeof fn === "function" ) source = fn;
}

/** The modules and their settings that travel, read now. */
export const transferModules = () => readModules(source());

/**
 * The export file (an object), for this world: the table's settings of every DAS module of the window, and with `includeClient` the
 * current user's own display settings too.
 */
export function exportSettings({ includeClient=false }={}) {
  if ( !game.user.isGM ) throw new Error("GM only");
  const modules = transferModules();
  const header = exportHeader();
  const file = buildSettingsFile({ ...header, includeClient,
    modules: Object.entries(modules).map(([id, m]) => ({ id, title: m.title, version: m.version,
      settings: Object.entries(m.settings).map(([key, s]) => ({ key, scope: s.scope, value: s.value, stored: s.stored })) })) });
  return { file, name: settingsFileName(header.world.id, header.now) };
}

/**
 * Reads an import file and says what it would do, nothing written: `{ error }` (`json`, `format`, `version`, `shape`), or `{ file, plan,
 * modules }` — `plan` from `planImport`, `modules` this world's side (titles, setting names and choices, for the window).
 */
export function previewImport(text, { includeClient=false }={}) {
  const { file, error } = readSettingsFile(text);
  if ( error ) return { error };
  const modules = transferModules();
  return { file, modules, plan: planImport(file, modules, { includeClient }) };
}

/**
 * Writes what a preview planned (the GM confirmed it): `{ applied, failed, reload }`. Only the planned changes, each one checked again
 * against the registered settings.
 */
export async function applyImport(plan) {
  if ( !game.user.isGM ) throw new Error("GM only");
  return writeSettings(plan?.changes ?? []);
}
