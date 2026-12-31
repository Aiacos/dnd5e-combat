/**
 * §418: the "Flow" — how the engine goes about it, next to the automation level that says what it does (§417). The pure
 * rules of its settings. Pure: no dependency on Foundry.
 */

/** "Reactions" setting. `level`: according to the automation level — today "ask everyone", as soon as the level judges them. */
export const REACTION_MODES = Object.freeze(["level", "ask", "players", "off"]);

/**
 * Does the engine offer this Reaction? `ask`: to everyone (the player, or the GM for their creatures); `players`: only for a
 * player character — the GM triggers those of their creatures themselves; `off`: never, Reactions are played by hand.
 * @param {string} mode
 * @param {{playerOwned?: boolean}} [who]  Does the actor that would react belong to a player?
 */
export function offersReaction(mode, { playerOwned=false }={}) {
  const m = (!REACTION_MODES.includes(mode) || (mode === "level")) ? "ask" : mode;
  if ( m === "off" ) return false;
  if ( m === "players" ) return playerOwned === true;
  return true;
}

/**
 * The damage setting (§419, `damageFlow`), read and written by the automatic roll table alone (spec `SETTINGS.md` §3). A mode says two
 * things, each for the players' side and the GM's (« Npc » in the keys): the roll waits for a click (`click…`), the GM validates before
 * the result is applied (`…Validate…`). No side named: both. `level`: nothing chosen — rolled and applied automatically.
 */
const BASES = ["auto", "click", "clickPlayers", "clickNpc"];
const CHECKS = ["", "Validate", "ValidatePlayers", "ValidateNpc"];
const named = (base, check) => !check ? base : (base === "auto") ? `v${check.slice(1)}` : `${base}${check}`;
const MODES = new Map(BASES.flatMap(base => CHECKS.map(check => [named(base, check), {
  click: { players: ["click", "clickPlayers"].includes(base), npc: ["click", "clickNpc"].includes(base) },
  validate: { players: ["Validate", "ValidatePlayers"].includes(check), npc: ["Validate", "ValidateNpc"].includes(check) }
}])));
export const DAMAGE_MODES = Object.freeze(["level", ...MODES.keys()]);

const NOTHING = { click: { players: false, npc: false }, validate: { players: false, npc: false } };

/** What a mode asks for on each side (`level` or an unknown value: nothing). */
export function readDamageMode(mode) {
  const { click, validate } = MODES.get(mode) ?? NOTHING;
  return { click: { ...click }, validate: { ...validate } };
}

/** The mode asking for this on each side. */
export function damageModeOf({ click, validate }) {
  const same = (a, b) => (a.players === !!b.players) && (a.npc === !!b.npc);
  return [...MODES].find(([, m]) => same(m.click, click) && same(m.validate, validate))[0];
}

/**
 * The two gestures the setting can ask for around a damage or healing roll: `click` — the author rolls their own dice (a
 * window) instead of the chained roll; `validate` — the GM confirms before the result is applied. Each follows the side of the author.
 * @param {string} mode
 * @param {{playerAuthor?: boolean}} [who]  Is the author of the roll a player (not a GM)?
 * @returns {{click: boolean, validate: boolean}}
 */
export function damageSteps(mode, { playerAuthor=false }={}) {
  const side = (playerAuthor === true) ? "players" : "npc";
  const { click, validate } = readDamageMode(mode);
  return { click: click[side], validate: validate[side] };
}

/**
 * #173 (§556): dnd5e's damage dialog for a roll the engine makes on the author's client. "required" — the setting asks the author to
 * roll (`click`): the dialog shows; "offered" — the roll goes without it (ui/pointer-offers.mjs).
 * @param {{click: boolean}} steps  `damageSteps(…)`.
 * @returns {"required"|"offered"}
 */
export function damageDialog(steps) {
  return steps?.click ? "required" : "offered";
}

/**
 * #173 (§556): no "Critical Hit" button in that dialog when the engine settled the critical another way — extra critical dice for some
 * targets only (#269, `criticalExtra`), a critical table or a neighbour (§207, `criticalHit`), a hit target that cannot be critically
 * hit (`noCritical`). Pressing it would double the dice twice, or past the rule.
 * @param {{criticalExtra?: object, criticalHit?: string, noCritical?: boolean}} ours  The roll's `config["dnd5e-combat"]`.
 */
export function criticalButtonLocked(ours={}) {
  return !!(ours?.criticalExtra || ours?.criticalHit || ours?.noCritical);
}
