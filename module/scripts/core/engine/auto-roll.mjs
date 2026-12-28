/**
 * #455 step 1: the "Automatic roll" table of the settings window (spec `SETTINGS.md` §3). Two built rows, "Attack roll" and
 * "Damage and healing", each with a "Players" and an "NPC" switch (on = rolled without a click or a window). The table adds no rule:
 * the damage row reads and writes the world setting `damageFlow`, the attack row is the default of two client settings. #363: the row
 * "Saving throws, concentration, death" has its NPC switch. Pure.
 */
import { LEVELS, DEFAULT_LEVEL } from "./levels.mjs";

/** The world settings holding the attack switches (hidden: only the table shows them). */
export const ATTACK_SWITCHES = Object.freeze({ players: "autoRollAttackPlayers", npc: "autoRollAttackNpc" });

/** #363: the world setting holding the NPC switch of the saves row (hidden as well). Its Players side is not built yet. */
export const SAVE_SWITCHES = Object.freeze({ npc: "autoRollSavesNpc" });

/** The client settings whose default is the attack switch of the client's side (`fastAttack`, `quickRolls`: ui/pointer.mjs). */
export const ATTACK_CLIENT_KEYS = Object.freeze(["fastAttack", "quickRolls"]);

/**
 * The table's rows, in order. A `built: false` row is display only (no setting, never « Custom »), but for the `sides` it names: those
 * have their switch already.
 */
export const AUTO_ROLL_ROWS = Object.freeze([
  Object.freeze({ id: "attack", built: true }),
  Object.freeze({ id: "damage", built: true }),
  Object.freeze({ id: "saves", built: false, sides: Object.freeze(["npc"]) }),
  Object.freeze({ id: "initiative", built: false }),
  Object.freeze({ id: "engineChecks", built: false })
]);

/** The sides of a row that have a switch: both when it is built, else those it names (#363). */
export function builtSides(row) {
  return row.built ? ["players", "npc"] : (row.sides ?? []);
}

/** The two switches of a built row (true = on). */
const ON = Object.freeze({ players: true, npc: true });

/** What each level's preset gives to the built rows: every switch on, at every level. */
export const PRESET_SWITCHES = Object.freeze(Object.fromEntries(LEVELS.map(level => [level,
  Object.freeze({ attack: ON, damage: ON })])));

/**
 * The pair of switches a `damageFlow` value stands for: a side is off when its rolls wait for a click. « Follows the level » (or an
 * unknown value) reads as automatic.
 * @param {string} mode
 * @returns {{players: boolean, npc: boolean}}
 */
export function damageSwitches(mode) {
  const base = String(mode).replace(/Validate$/, "");
  return { players: !((base === "click") || (base === "clickPlayers")), npc: !((base === "click") || (base === "clickNpc")) };
}

/**
 * The `damageFlow` value for a pair of switches, keeping the « validated by the GM » part of `mode`. Automatic with nothing else
 * stays « follows the level » when `mode` already was.
 * @param {string} mode  The current value.
 * @param {{players: boolean, npc: boolean}} pair
 */
export function withDamageSwitches(mode, pair) {
  const validate = /Validate$/.test(mode) || (mode === "validate");
  const clickPlayers = !pair.players;
  const clickNpc = !pair.npc;
  const base = (clickPlayers && clickNpc) ? "click" : clickPlayers ? "clickPlayers" : clickNpc ? "clickNpc" : "auto";
  if ( base === "auto" ) return validate ? "validate" : (mode === "level") ? "level" : "auto";
  return validate ? `${base}Validate` : base;
}

/** The default of an attack client setting on a client: the switch of its side (a GM's client is « NPC »). */
export function attackDefault(isGM, switches) {
  return (isGM ? switches?.npc : switches?.players) !== false;
}

/**
 * Does any switch of the table differ from the level's preset? A side with no switch never counts. The saves row (#363) is on at every
 * level.
 * @param {string} level
 * @param {{attack: {players: boolean, npc: boolean}, damage: {players: boolean, npc: boolean}, saves?: {npc: boolean}}} state
 */
export function isCustom(level, state) {
  const preset = PRESET_SWITCHES[LEVELS.includes(level) ? level : DEFAULT_LEVEL];
  return ["attack", "damage"].some(row => ["players", "npc"].some(side => (state?.[row]?.[side] !== false) !== preset[row][side]))
    || (state?.saves?.npc === false);
}

/**
 * #363: does a saving throw the GM's client rolls open its roll window first? When the NPC switch is off (`ask`), but never for a use
 * made by a scenario tool (`scripted`: it plays with nobody at the screen) nor on a foretold die (Portent: nothing is left to choose).
 * @param {{ask: boolean, scripted?: boolean, foretold?: number|null}} save
 */
export function gmSaveWindow({ ask, scripted=false, foretold=null }) {
  return (ask === true) && !scripted && (foretold === null);
}

/**
 * Does the damage / healing roll skip dnd5e's dialog on this client (when the world's « Damage and healing » does not ask for it)?
 * Yes when the person's « Rolls without dialog » is on, or when it is off only by the table's default (nothing stored): the table's
 * « Attack roll » switch never opens the damage dialog. A stored « off » is the person's own choice and keeps both dialogs.
 * @param {{quickRolls: boolean, stored: boolean}} client
 */
export function damageDialogSkipped({ quickRolls, stored }) {
  return (quickRolls === true) || (stored !== true);
}
