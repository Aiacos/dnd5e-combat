/**
 * #468: « Advantage (Luck Point) », a fourth button in dnd5e's d20 roll window (attack, saving throw, ability check, skill, tool) for a
 * creature with the Lucky feat and a point left, when the table switched it on (setting `luckBeforeRoll`, or for an
 * attack the Lucky box of the automatic roll table). It is a submit button like
 * dnd5e's own, with the action of the one it stands for: dnd5e's path is untouched, and the rolls it builds are marked. The point is
 * spent once those rolls leave (runtime/rolls/roll-bonus.mjs).
 */

import { MODULE_ID } from "../constants.mjs";
import { luckChoice, luckKindOf } from "../core/rolls/luck-before.mjs";
import { luckBeforeFor, LUCK_SETTING } from "../adapter/rolls/luck-before.mjs";
import { isHiddenRoll } from "../adapter/rolls/hidden-roll.mjs";
import { chooseLuck } from "../runtime/rolls/roll-bonus.mjs";
import { luckyWindow } from "../runtime/engine/auto-roll.mjs";
import { route } from "../runtime/router.mjs";
import { loc, esc } from "../runtime/shared.mjs";

const BUTTON = "dnd5e-combat-luck";

/** The windows already listened to: their form stays from one render to the next. */
const listened = new WeakSet();

/** What this window can offer now, or null. */
function offerOf(app) {
  const kind = luckKindOf(app.config?.hookNames);
  // The automatic roll table's Lucky box opens the attack window for this button: it has it there, whatever the setting.
  if ( !game.settings.get(MODULE_ID, LUCK_SETTING) && !((kind === "attack") && luckyWindow()) ) return null;
  const subject = app.config?.subject;   // the actor of a save or a check, the activity of an attack
  const actor = (subject instanceof Actor) ? subject : subject?.actor;
  const rolls = app.config?.rolls;
  if ( !kind || !actor?.isOwner || !rolls?.length || rolls.some(isHiddenRoll) ) return null;
  const choice = luckChoice(app.config, app.options.defaultButton);
  const luck = choice ? luckBeforeFor(actor, kind) : null;
  return luck ? { ...choice, ...luck, kind } : null;
}

function onRender(app, element) {
  element.querySelector(`.${BUTTON}`)?.remove();
  const nav = element.querySelector('[data-application-part="buttons"]');
  const offer = nav ? offerOf(app) : null;
  if ( !offer ) return;
  const button = document.createElement("button");
  button.type = "submit";
  button.className = BUTTON;
  button.dataset.action = offer.action;
  button.dataset.tooltip = esc(loc(offer.cancels ? "Chance.AideAnnule" : "Chance.Aide",
    { item: offer.item.name, left: Number.isFinite(offer.left) ? offer.left : "∞" }));
  button.textContent = loc("Chance.Oui");
  // The buttons are held while an aid is on its way (ui/skill-aid.mjs, `lockRoll`): this one too.
  button.disabled = !!nav.querySelector("button:disabled");
  // The point may have gone elsewhere, or the aid come, since the window was drawn.
  button.addEventListener("click", event => {
    if ( offerOf(app)?.action === offer.action ) return;
    event.preventDefault();
    onRender(app, element);
  });
  nav.append(button);
  if ( listened.has(app) ) return;
  listened.add(app);
  // After dnd5e's own listener, which has just built the rolls for the button clicked: a roll of another button carries no mark.
  app.form.addEventListener("submit", event => {
    const now = event.submitter?.classList.contains(BUTTON) ? offerOf(app) : null;
    if ( !now ) return;
    chooseLuck(app.rolls, now);
    // The buttons slide down as the window closes, Normal under the pointer: the second click of a double click made a plain roll.
    for ( const button of app.form.querySelectorAll("button") ) button.disabled = true;
  });
}

export function registerLuckRollUi() {
  game.settings.register(MODULE_ID, LUCK_SETTING, {
    name: "DND5ECOMBAT.Reglage.luckBeforeRoll.Nom",
    hint: "DND5ECOMBAT.Reglage.luckBeforeRoll.Aide",
    scope: "world", config: true, type: Boolean, default: false
  });
  // ApplicationV2 calls one hook per class of the lineage: this one covers the attack, save, check, skill and tool windows.
  route("renderD20RollConfigurationDialog", onRender, { label: "Lucky not offered in the roll window", level: "warn" });
}
