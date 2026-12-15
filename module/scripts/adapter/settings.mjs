import { MODULE_ID } from "../constants.mjs";

/**
 * Un réglage du moteur, ou `fallback` s'il n'est pas (encore) enregistré : une règle lue avant `init`, ou dans un test hors de
 * Foundry, ne casse pas.
 */
export function settingOr(key, fallback) {
  try { return game.settings.get(MODULE_ID, key); }
  catch { return fallback; }
}

/** Values read once by `settingCached`, by setting key; emptied by `forgetSettings` when a setting changes (runtime/vision/illumination.mjs). */
const memory = new Map();

/**
 * Same as `settingOr`, for a setting read many times per move (one read walks the world settings, ~35 µs): the value is kept in
 * memory until `forgetSettings`. A read that fails (setting not registered yet) is not kept: the next one tries again.
 */
export function settingCached(key, fallback) {
  if ( memory.has(key) ) return memory.get(key);
  try {
    const value = game.settings.get(MODULE_ID, key);
    memory.set(key, value);
    return value;
  }
  catch { return fallback; }
}

/** A setting changed (any client, any scope) or was deleted: the values kept by `settingCached` are read again. */
export function forgetSettings() {
  memory.clear();
}
