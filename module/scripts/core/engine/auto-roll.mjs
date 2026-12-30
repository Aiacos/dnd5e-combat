/**
 * #455: the "Automatic roll" table of the settings window (spec `SETTINGS.md` §3), the only place that says whether attack, damage and
 * healing rolls go by themselves and whether damage and healing are applied by themselves. Each row has a "Players" and a "GM" switch
 * (`npc` in the keys): the side is the computer that rolls. Nobody has a choice of their own beside it. The two damage rows read and
 * write one world setting, `damageFlow` (core/engine/flow.mjs); the attack and saves rows have a hidden world setting per switch. Pure.
 */
import { LEVELS, DEFAULT_LEVEL, atLeast } from "./levels.mjs";
import { readDamageMode, damageModeOf } from "./flow.mjs";

/** The world settings holding the attack switches (hidden: only the table shows them). */
export const ATTACK_SWITCHES = Object.freeze({ players: "autoRollAttackPlayers", npc: "autoRollAttackNpc" });

/** #363: the world setting holding the GM switch of the saves row (hidden as well). Its Players side is not built yet. */
export const SAVE_SWITCHES = Object.freeze({ npc: "autoRollSavesNpc" });

/** The world setting of the table's one box: a character with the Lucky feat and a point left always gets the attack window. */
export const LUCKY_WINDOW = "luckyAttackWindow";

/** The world setting behind the two damage rows. */
export const DAMAGE_KEY = "damageFlow";

/** Every setting the table reads and writes: its defaults button and the settings file cover them all. */
export const TABLE_SETTINGS = Object.freeze([...Object.values(ATTACK_SWITCHES), LUCKY_WINDOW, DAMAGE_KEY, ...Object.values(SAVE_SWITCHES)]);

const BOTH = Object.freeze(["players", "npc"]);
const row = (id, sides, level=LEVELS[0]) => Object.freeze({ id, sides: Object.freeze(sides), level });

/** The table's rows, in order: the sides that have a switch (the others are still to come), and the first level at which it has an effect. */
export const AUTO_ROLL_ROWS = Object.freeze([
  row("attack", BOTH), row("damage", BOTH), row("apply", BOTH, "assisted"), row("saves", ["npc"], "assisted"),
  row("initiative", []), row("engineChecks", [])
]);

/** The first level at which the Lucky box has an effect: Luck Points and the button that spends one are registered from there. */
export const LUCKY_LEVEL = "full";

/** Does a row have an effect at this level? A row that has none shows no switch. */
export const rowActive = (row, level) => atLeast(level, row.level);

const auto = click => ({ players: !click.players, npc: !click.npc });

/** The switches of the row "damage and healing roll": a side is off when its rolls wait for a click. */
export const damageSwitches = mode => auto(readDamageMode(mode).click);

/** The switches of the row "damage and healing applied": a side is off when the GM validates what it rolled. */
export const applySwitches = mode => auto(readDamageMode(mode).validate);

/** A `damageFlow` value with one of its two parts replaced; « follows the level » stays as it is while nothing is asked for. */
function withPart(mode, part) {
  const next = damageModeOf({ ...readDamageMode(mode), ...part });
  return ((next === "auto") && (mode === "level")) ? "level" : next;
}

/** The `damageFlow` value for the roll switches, each side's validation kept. */
export const withDamageSwitches = (mode, pair) => withPart(mode, { click: auto(pair) });

/** The `damageFlow` value for the application switches, each side's click kept. */
export const withApplySwitches = (mode, pair) => withPart(mode, { validate: auto(pair) });

/**
 * Does an attack roll go without dnd5e's window? The switch of the side that rolls decides; the Lucky box keeps the window open for a
 * character with the feat and a point left, at the levels where the point can be spent.
 * @param {{isGM: boolean, switches: {players: boolean, npc: boolean}, luckyBox?: boolean, luckyPoint?: boolean, level?: string}} roll
 */
export function attackAlone({ isGM, switches, luckyBox=false, luckyPoint=false, level=DEFAULT_LEVEL }) {
  if ( (isGM ? switches?.npc : switches?.players) === false ) return false;
  return !(luckyBox && luckyPoint && atLeast(level, LUCKY_LEVEL));
}

/**
 * Does any switch of the table differ from what the levels give (every switch on)? Neither a side with no switch nor a row with no
 * effect at this level counts, nor the Lucky box: an exception for some characters.
 * @param {string} level
 * @param {Record<string, {players?: boolean, npc?: boolean}>} state
 */
export function isCustom(level, state) {
  return AUTO_ROLL_ROWS.some(row => rowActive(row, level) && row.sides.some(side => state?.[row.id]?.[side] === false));
}

/**
 * #363: does a saving throw the GM's client rolls open its roll window first? When the GM switch is off (`ask`), but never for a use
 * made by a scenario tool (`scripted`: it plays with nobody at the screen) nor on a foretold die (Portent: nothing is left to choose).
 * @param {{ask: boolean, scripted?: boolean, foretold?: number|null}} save
 */
export function gmSaveWindow({ ask, scripted=false, foretold=null }) {
  return (ask === true) && !scripted && (foretold === null);
}
