/**
 * #423 step 2: default values that depend on the automation level. A level changes defaults only, never a rule; a setting
 * whose value is stored keeps it (#424 A1), only settings never chosen follow the level. Essentials, Assisted and Full keep the
 * registered defaults: the table only lists Cinematic values (study `tri-demandes/MODE-BG3-ETUDE.md` §5, accepted by the owner
 * except Legendary Resistance, which stays on « ask »).
 *
 * Pure: no Foundry global.
 */
import { LEVELS, DEFAULT_LEVEL } from "./levels.mjs";

/** The Core's level defaults: setting key → { level: default at that level }. */
export const CORE_LEVEL_DEFAULTS = Object.freeze({
  npcSaveChoice: Object.freeze({ cinematic: "best" }),          // world: the best save for an NPC, no GM window
  savageAttackerMode: Object.freeze({ cinematic: "auto" }),     // world
  autoFall: Object.freeze({ cinematic: "always" }),             // world: falls out of combat too
  clickToMove: Object.freeze({ cinematic: "always" }),          // client
  clickToAttack: Object.freeze({ cinematic: "combat" }),        // client
  heroicInspiration: Object.freeze({ cinematic: "failure" }),   // client
  ammoPrompt: Object.freeze({ cinematic: false })               // client: the last ammunition chosen, no window
});

/**
 * The default of a setting at `level`: its value for that level when the table lists one, else the registered default. An
 * unknown level reads as the default level (Full), as `levelRank` does.
 * #455: `byLevel` may be a function `(level, registered) → value` for a default that also depends on something the world chose (the
 * automatic roll table's attack switches).
 * @param {Record<string, unknown>|((level: string, registered: unknown) => unknown)|undefined} byLevel
 * @param {string} level
 * @param {unknown} registered
 */
export function defaultAt(byLevel, level, registered) {
  const at = LEVELS.includes(level) ? level : DEFAULT_LEVEL;
  if ( typeof byLevel === "function" ) return byLevel(at, registered);
  return (byLevel && Object.hasOwn(byLevel, at)) ? byLevel[at] : registered;
}

/** What is wrong with a module's level-defaults table (`registerWindow`'s `levelDefaults`): one string per problem. */
export function levelDefaultProblems(table) {
  if ( table === undefined ) return [];
  if ( !table || (typeof table !== "object") || Array.isArray(table) ) return ["levelDefaults: an object of setting key → { level: value }"];
  const problems = [];
  for ( const [key, byLevel] of Object.entries(table) ) {
    if ( !key ) problems.push("levelDefaults: an empty setting key");
    if ( !byLevel || (typeof byLevel !== "object") || Array.isArray(byLevel) ) { problems.push(`levelDefaults.${key}: an object { level: value }`); continue; }
    for ( const level of Object.keys(byLevel) ) if ( !LEVELS.includes(level) ) problems.push(`levelDefaults.${key}: unknown level « ${level} »`);
  }
  return problems;
}
