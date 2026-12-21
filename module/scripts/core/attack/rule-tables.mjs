/**
 * §207 / Core#26: the house-rule roll tables of an attack — the critical hit table (`criticalMode`) and the critical failure (fumble)
 * table (`fumbleMode`). Pure part: which mode applies to an attacker, how a table reference reads. Foundry side: adapter/attack/criticals.mjs.
 */

/**
 * Critical hit: "standard" (dnd5e's doubled dice), "choice" (the attacker picks), "table" (always the table), "maxDice" (#278: the
 * normal roll plus the maximum of each critical die, dnd5e's `powerfulCritical` for this attack only).
 */
export const CRITICAL_MODES = Object.freeze(["standard", "choice", "table", "maxDice"]);

/** Critical failure on a natural 1: "off" (a plain miss, 2024 rule), "choice" (the attacker picks), "table" (always the table). */
export const FUMBLE_MODES = Object.freeze(["off", "choice", "table"]);

/**
 * The two tables, by kind: their settings, their modes and the mode that means "no table".
 * `flag` marks the drawn chat message (`flags.dnd5e-combat.<flag>`), `text` is the lang prefix (`DND5ECOMBAT.<text>.*`).
 */
export const RULE_TABLES = Object.freeze({
  hit: Object.freeze({ mode: "criticalMode", table: "criticalTable", npc: "criticalNpc", modes: CRITICAL_MODES, off: "standard",
    flag: "criticalTable", text: "CritOption" }),
  miss: Object.freeze({ mode: "fumbleMode", table: "fumbleTable", npc: "fumbleNpc", modes: FUMBLE_MODES, off: "off",
    flag: "fumbleTable", text: "FumbleOption" })
});

/**
 * The mode that applies to one attacker: the setting's mode, its "off" value when the setting holds an unknown mode, or when the
 * attacker is not a player character and the NPC box is unticked.
 * @param {"hit"|"miss"} kind
 * @param {{mode: string, isCharacter: boolean, npc: boolean}} read
 * @returns {string}
 */
export function tableModeFor(kind, { mode, isCharacter, npc }) {
  const rule = RULE_TABLES[kind];
  if ( !rule ) throw new Error(`unknown rule table "${kind}"`);
  if ( !rule.modes.includes(mode) ) return rule.off;
  if ( !isCharacter && !npc ) return rule.off;
  return mode;
}

/**
 * A table reference as typed in the setting: trimmed; `uuid` when it may be a document UUID (it holds a dot: `RollTable.abc…`,
 * `Compendium.pack.RollTable.abc…`) — tried first, the name being the fallback. null when empty.
 * @param {*} ref
 * @returns {{uuid: string|null, name: string}|null}
 */
export function parseTableRef(ref) {
  const text = String(ref ?? "").trim();
  if ( !text ) return null;
  return { uuid: text.includes(".") ? text : null, name: text };
}

/**
 * Core#26: does this attack roll draw the fumble table? Only a natural 1 that stayed one (Heroic Inspiration, Peerless Aim may change
 * it before the verdict), with a mode other than "off" (a neighbour may have set "plain": its own effect, no table).
 * @param {{isFumble?: boolean}|null} roll
 * @param {string} mode
 */
export const fumbleDraws = (roll, mode) => (roll?.isFumble === true) && ((mode === "choice") || (mode === "table"));
