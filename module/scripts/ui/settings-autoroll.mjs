/**
 * #455: the "Automatic roll" table of the settings window (Automation tab, right under the automation level, for a viewer who may change
 * world settings) and the « Custom (base: <level>) » display of the level control. The window owns the pending values: this file draws
 * and reports a click (`edit`). Rules and mapping: core/engine/auto-roll.mjs; the spec: SETTINGS.md §3.
 */
import { AUTO_ROLL_ROWS, ATTACK_SWITCHES, SAVE_SWITCHES, LUCKY_WINDOW, LUCKY_LEVEL, DAMAGE_KEY, rowActive, damageSwitches, applySwitches,
  withDamageSwitches, withApplySwitches, isCustom } from "../core/engine/auto-roll.mjs";
import { atLeast } from "../core/engine/levels.mjs";
import { loc, esc } from "../runtime/shared.mjs";

const SIDES = ["players", "npc"];
const text = key => esc(loc(`Reglages.JetAuto.${key}`));
const rowName = id => loc(`Reglages.JetAuto.Ligne.${id}`);

/** The rows' switches and the Lucky box, from the values the window shows (pending ones included). `value(key)` reads a Core setting. */
export function autoRollState(value) {
  const mode = value(DAMAGE_KEY);
  return {
    attack: { players: value(ATTACK_SWITCHES.players) !== false, npc: value(ATTACK_SWITCHES.npc) !== false },
    lucky: value(LUCKY_WINDOW) === true,
    damage: damageSwitches(mode),
    apply: applySwitches(mode),
    saves: { npc: value(SAVE_SWITCHES.npc) !== false }
  };
}

/** #525, SET-46: what the settings search reads of the table: its title and the rows that have a control, then its help. */
export function autoRollTexts() {
  const rows = AUTO_ROLL_ROWS.filter(row => row.sides.length).map(row => rowName(row.id));
  return { names: [loc("Reglages.JetAuto.Titre"), ...rows, loc("Reglages.JetAuto.Chanceux")], help: loc("Reglages.JetAuto.Aide") };
}

/**
 * The table's hidden settings as the import window names them (ui/settings-transfer.mjs), in the table's own words: « Automatic roll ›
 * Attack roll, GM ». null: not a setting of the table.
 */
export function autoRollLabel(key) {
  const title = words => `${loc("Reglages.JetAuto.Titre")} › ${words}`;
  if ( key === DAMAGE_KEY ) return title(loc("ReglagesTransfert.Nom.damageFlow"));
  if ( key === LUCKY_WINDOW ) return title(loc("Reglages.JetAuto.Chanceux"));
  for ( const [id, switches] of [["attack", ATTACK_SWITCHES], ["saves", SAVE_SWITCHES]] ) {
    const side = SIDES.find(s => switches[s] === key);
    if ( side ) return title(`${rowName(id)}, ${loc(`Reglages.JetAuto.${side}`)}`);
  }
  return null;
}

/** A `damageFlow` value as the table shows it: one line per damage row, each side on or off. */
export function damageModeText(mode) {
  const line = (id, on) => `${rowName(id)} — ${SIDES.map(side =>
    `${loc(`Reglages.JetAuto.${side}`)} ${loc(on[side] ? "ReglagesTransfert.Oui" : "ReglagesTransfert.Non")}`).join(", ")}`;
  return `${line("damage", damageSwitches(mode))}\n${line("apply", applySwitches(mode))}`;
}

/** A cell with no switch: what it says instead. */
const plain = words => `<td class="soon">${words}</td>`;
/** « from the Assisted level »: the row has no effect below it. */
const fromLevel = level => esc(loc("Reglages.JetAuto.DesNiveau", { level: game.i18n.localize(`DND5ECOMBAT.Accueil.Niveau.${level}.Nom`) }));
const note = key => `<p class="das-autoroll__note">${text(key)}</p>`;

/** The row of the Lucky box, under the attack row: one box for everyone, greyed at a level where no Luck Point can be spent. */
function luckyRow(on, level) {
  const active = atLeast(level, LUCKY_LEVEL);
  const control = active ? `<input type="checkbox" data-autoroll="lucky.all" ${on ? "checked" : ""}> ` : "";
  return `<tr class="das-autoroll__row das-autoroll__sub${active ? "" : " soon"}" data-roll="lucky"${active ? "" : ' aria-disabled="true"'}>
    <th scope="row"${active ? ' colspan="3"' : ""}><label>${control}<span>${text("Chanceux")}</span></label>${note("ChanceuxNote")}</th>
    ${active ? "" : `<td class="soon" colspan="2">${fromLevel(LUCKY_LEVEL)}</td>`}</tr>`;
}

/**
 * The table's markup. A side not built yet reads "coming soon"; a row with no effect at the level shown says from which level it has one:
 * neither has a switch (a switch must do what it shows), and a row with none at all is greyed.
 */
export function autoRollTable(state, level) {
  const rows = AUTO_ROLL_ROWS.map(row => {
    const active = rowActive(row, level);
    // dnd5e's `<slide-toggle>` (a switch: role, keyboard, `checked`, `change`), used by name, nothing copied.
    const toggle = side => `<td><slide-toggle data-autoroll="${row.id}.${side}" ${state[row.id][side] ? "checked" : ""}
      aria-label="${esc(loc("Reglages.JetAuto.Case", { roll: rowName(row.id), side: loc(`Reglages.JetAuto.${side}`) }))}"></slide-toggle></td>`;
    const cells = SIDES.map(side => !row.sides.includes(side) ? plain(text("ABientot")) : active ? toggle(side) : plain(fromLevel(row.level))).join("");
    const greyed = !active || !row.sides.length;
    return `<tr class="das-autoroll__row${greyed ? " soon" : ""}" data-roll="${row.id}"${greyed ? ' aria-disabled="true"' : ""}><th scope="row">${esc(rowName(row.id))}${
      (row.id === "apply") ? note("ApplicationNote") : ""}</th>${cells}</tr>${(row.id === "attack") ? luckyRow(state.lucky, level) : ""}`;
  }).join("");
  const side = key => `<strong>${text(key)}</strong>`;
  return `<section class="das-autoroll"><h4 class="das-settings__frame-head"><i class="fa-solid fa-dice-d20"></i><span>${text("Titre")}</span></h4>
    <p class="das-autoroll__intro">${text("Aide")}<br>${loc("Reglages.JetAuto.Cotes", { players: side("players"), gm: side("npc") })}</p>
    <table class="das-autoroll__table"><thead><tr><th scope="col">${text("Type")}</th>
      <th scope="col" data-tooltip="${text("playersAide")}">${text("players")}</th>
      <th scope="col" data-tooltip="${text("npcAide")}">${text("npc")}</th></tr></thead>
    <tbody>${rows}</tbody></table></section>`;
}

/**
 * A control clicked: the setting and value to put in the window's pending values. The two damage rows each change their own part of
 * `damageFlow`; the others are one hidden world setting each. `value(key)` reads the value the window shows.
 * @returns {{key: string, value: string|boolean}}
 */
export function autoRollEdit(roll, side, on, value) {
  const mode = value(DAMAGE_KEY);
  if ( roll === "damage" ) return { key: DAMAGE_KEY, value: withDamageSwitches(mode, { ...damageSwitches(mode), [side]: on }) };
  if ( roll === "apply" ) return { key: DAMAGE_KEY, value: withApplySwitches(mode, { ...applySwitches(mode), [side]: on }) };
  if ( roll === "lucky" ) return { key: LUCKY_WINDOW, value: on };
  return { key: ((roll === "saves") ? SAVE_SWITCHES : ATTACK_SWITCHES)[side], value: on };
}

/** Binds the table's controls in the window's element to `edit(roll, side, checked)` (which redraws). */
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
  const plainOptions = html.replace(/(<option value="[^"]*") selected>/g, "$1>");
  return plainOptions.replace(/(<select\b[^>]*>)/, `$1<option value="" selected disabled>${label}</option>`);
}
