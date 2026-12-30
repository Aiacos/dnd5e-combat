/**
 * #455 step 1: the "Automatic roll" table of the settings window (Automation tab, right under the automation level, "Advanced" on, for a
 * viewer who may change world settings) and the « Custom (base: <level>) » display of the level control. The window owns the pending
 * values: this file draws and reports a click (`edit`). Rules and mapping: core/engine/auto-roll.mjs; the spec: SETTINGS.md §3.
 */
import { AUTO_ROLL_ROWS, ATTACK_SWITCHES, SAVE_SWITCHES, builtSides, damageSwitches, withDamageSwitches, isCustom } from "../core/engine/auto-roll.mjs";
import { loc, esc } from "../runtime/shared.mjs";

const DAMAGE_KEY = "damageFlow";
const SIDES = ["players", "npc"];

/** The built rows' switches, from the values the window shows (pending ones included). `value(key)` reads a Core setting. */
export function autoRollState(value) {
  return {
    attack: { players: value(ATTACK_SWITCHES.players) !== false, npc: value(ATTACK_SWITCHES.npc) !== false },
    damage: damageSwitches(value(DAMAGE_KEY)),
    saves: { npc: value(SAVE_SWITCHES.npc) !== false }
  };
}

/** #525, SET-46: what the settings search reads of the table: its title and the rows that have a switch, then its help. */
export function autoRollTexts() {
  const rows = AUTO_ROLL_ROWS.filter(row => builtSides(row).length).map(row => loc(`Reglages.JetAuto.Ligne.${row.id}`));
  return { names: [loc("Reglages.JetAuto.Titre"), ...rows], help: loc("Reglages.JetAuto.Aide") };
}

/** The table's markup, `tag` beside its title (the search's « Advanced »); a side not built yet reads "coming soon", a row with no switch at all is greyed (display only). */
export function autoRollTable(state, tag="") {
  const rows = AUTO_ROLL_ROWS.map(row => {
    const name = esc(loc(`Reglages.JetAuto.Ligne.${row.id}`));
    const soon = `<td class="soon">${esc(loc("Reglages.JetAuto.ABientot"))}</td>`;
    const built = builtSides(row);
    if ( !built.length ) {
      return `<tr class="das-autoroll__row soon" data-roll="${row.id}" aria-disabled="true"><th scope="row">${name}</th>${soon}${soon}</tr>`;
    }
    // dnd5e's `<slide-toggle>` (a switch: role, keyboard, `checked`, `change`), used by name, nothing copied.
    const cells = SIDES.map(side => !built.includes(side) ? soon : `<td><slide-toggle data-autoroll="${row.id}.${side}" ${state[row.id][side] ? "checked" : ""}
      aria-label="${esc(loc("Reglages.JetAuto.Case", { roll: loc(`Reglages.JetAuto.Ligne.${row.id}`), side: loc(`Reglages.JetAuto.${side}`) }))}"></slide-toggle></td>`).join("");
    return `<tr class="das-autoroll__row" data-roll="${row.id}"><th scope="row">${name}</th>${cells}</tr>`;
  }).join("");
  return `<section class="das-autoroll"><h4 class="das-settings__frame-head"><i class="fa-solid fa-dice-d20"></i><span>${esc(loc("Reglages.JetAuto.Titre"))}</span>${tag}</h4>
    <p class="das-autoroll__intro">${esc(loc("Reglages.JetAuto.Aide"))}</p>
    <table class="das-autoroll__table"><thead><tr><th scope="col">${esc(loc("Reglages.JetAuto.Type"))}</th>
      <th scope="col" data-tooltip="${esc(loc("Reglages.JetAuto.playersAide"))}">${esc(loc("Reglages.JetAuto.players"))}</th>
      <th scope="col" data-tooltip="${esc(loc("Reglages.JetAuto.npcAide"))}">${esc(loc("Reglages.JetAuto.npc"))}</th></tr></thead>
    <tbody>${rows}</tbody></table></section>`;
}

/**
 * A switch clicked: the setting and value to put in the window's pending values. The damage row changes only the click part of
 * `damageFlow` (its « validated by the GM » part is kept); the attack and saves rows are one hidden world setting per side.
 * @returns {{key: string, value: string|boolean}}
 */
export function autoRollEdit(roll, side, on, current) {
  if ( roll === "damage" ) {
    const pair = { ...damageSwitches(current), [side]: on };
    return { key: DAMAGE_KEY, value: withDamageSwitches(current, pair) };
  }
  return { key: ((roll === "saves") ? SAVE_SWITCHES : ATTACK_SWITCHES)[side], value: on };
}

/** Binds the table's switches of the window's element to `edit(roll, side, checked)` (which redraws). */
export function bindAutoRoll(element, edit) {
  for ( const box of element.querySelectorAll("[data-autoroll]") ) {
    box.addEventListener("change", () => { const [roll, side] = box.dataset.autoroll.split("."); edit(roll, side, box.checked); });
  }
}

/** The level control's markup, reading « Custom (base: <level>) » when a switch differs from the levels' preset (display only). */
export function withCustomLevel(html, level, state) {
  if ( !isCustom(level, state) ) return html;
  const base = game.i18n.localize(`DND5ECOMBAT.Accueil.Niveau.${level}.Nom`);
  const label = esc(loc("Reglages.JetAuto.Personnalise", { level: base }));
  const plain = html.replace(/(<option value="[^"]*") selected>/g, "$1>");
  return plain.replace(/(<select\b[^>]*>)/, `$1<option value="" selected disabled>${label}</option>`);
}
