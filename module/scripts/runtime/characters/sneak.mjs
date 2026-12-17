/**
 * Attaque sournoise et Frappes rusées du Roublard (SPEC §20).
 *
 *  - Sur le client de l'auteur, au jet de dégâts d'une attaque (`dnd5e.preRollDamageV2`) : si l'Attaque sournoise s'applique
 *    (core/characters/sneak.mjs : arme de Finesse ou à distance, Avantage ou allié à 1,50 m de la cible sans Désavantage, une fois par tour),
 *    ses dés s'ajoutent au jet, du type de l'arme — moins ceux des Frappes rusées choisies juste avant (adapter/engine/messages.mjs,
 *    `rollDamageForAttack`) —, avec les parts de plus (Assassinat au premier round). Le critique les double comme les autres.
 *    Le jet porte `flags["dnd5e-combat"].sneak` : l'item, les dés lancés, les Frappes choisies, la cible.
 *  - Sur le MJ actif, une fois l'attaque résolue et ses dégâts appliqués (`dnd5e-combat.resolution`) : chaque Frappe rusée
 *    « a lieu aussitôt après que les dégâts de l'attaque ont été infligés » — sa sauvegarde joue sur la cible (Poison,
 *    Croc-en-jambe, Hébétement, Assommer, Aveugler : adapter/areas/areas.mjs, `strikeAgainst`), ou Repli ouvre à l'auteur un
 *    déplacement de la moitié de sa Vitesse sans attaque d'opportunité.
 *  - §223 (#16) : réglage de monde « Attaque sournoise : automatique / demander ». En mode « demander », l'auteur décide sur ce coup
 *    dans la fenêtre des Frappes rusées (adapter/characters/sneak.mjs, `askHitOptions`) ; refusée, elle reste disponible pour un autre coup du tour.
 *    L'activité de dégâts de l'item (« Soi-même » dans les données du Manuel des joueurs : elle frappait le roublard) ne se lance plus :
 *    elle dit que l'Attaque sournoise viendra au prochain coup éligible et, en mode « demander », la réserve pour ce coup (sans question).
 * Limite : un jet de dégâts lancé hors du moteur (bouton de la carte) a l'Attaque sournoise, sans question de Frappe rusée.
 */

import { MODULE_ID } from "../../constants.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { settleStrikes, affordableStrikes, diceFormula } from "../../core/characters/sneak.mjs";
import { oldDefaultStep } from "../../core/support/world-defaults.mjs";
import { sneakAttackFor, attackMessageFor, markSneakSpent, sneakBonusesOf, strikeOptionsOf, strikeMaxOf, sneakItemOf, sneakSpent, sneakMode,
  armSneak, sneakArmed, SNEAK_MODE_SETTING, SNEAK_MODES, SNEAK_SETTLED_SETTING, sneakDefaultFacts } from "../../adapter/characters/sneak.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { strikeAgainst } from "../../adapter/areas/areas.mjs";
import { combatantFor, readBudget, writeBudget, movementOf } from "../../adapter/turn/turn.mjs";
import { readUnitFactors } from "../../adapter/movement/units.mjs";
import { tokenOf } from "../../adapter/engine/facts.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log, loc, notice, logQuiet } from "../shared.mjs";
import { endUsage } from "../engine/lifecycle.mjs";
import { restoreHiding } from "../vision/hide.mjs";

/** Libellés des raisons pour lesquelles l'Attaque sournoise ne s'applique pas (journal seulement). */
const WHY = Object.freeze({
  spent: "already used this turn", notWeapon: "not a weapon attack", weaponKind: "weapon neither Finesse nor Ranged",
  disadvantage: "Disadvantage on the roll", noAdvantage: "neither Advantage nor an ally within 5 feet of the target"
});

function onPreRollDamage(config, dialog, message) {
  const activity = config.subject;
  const actor = activity?.actor;
  if ( !actor || !config.rolls?.length ) return true;
  const origin = foundry.utils.getProperty(message ?? {}, "data.system.origin") ?? null;
  // Le jet de dégâts peut être celui d'une variante (M5) : l'attaque est celle du jet d'attaque rattaché au même message.
  const attackMessage = attackMessageFor(origin, activity);
  const attack = attackMessage ? (fromUuidSync(attackMessage.system?.activity?.uuid ?? "", { strict: false }) ?? activity) : null;
  const sneak = attack ? sneakAttackFor(attack, attackMessage) : null;
  if ( !sneak ) return true;
  if ( sneak.issue ) { log(`Sneak Attack: no (${WHY[sneak.issue] ?? sneak.issue})`); return true; }
  // §223 : l'auteur l'a gardée pour un autre coup (réglage « demander »).
  if ( config[MODULE_ID]?.sneak === false ) { log("Sneak Attack: kept for another hit"); return true; }

  const options = affordableStrikes(strikeOptionsOf(actor, sneak.target), sneak.dice.number);
  const { strikes, dice } = settleStrikes(config[MODULE_ID]?.strikes ?? [], options, { dice: sneak.dice.number, max: strikeMaxOf(actor) });
  // Du type de l'arme : celui que porte le premier jet (le type choisi, pour une arme qui en propose plusieurs).
  const type = config.rolls[0]?.options?.type ?? Array.from(attack.item?.system?.damage?.base?.types ?? [])[0] ?? null;
  const data = activity.getRollData();
  const push = (formula, rollData=data) => config.rolls.push({ data: rollData, parts: [formula], options: { type, types: type ? [type] : [], properties: [] } });
  // The scale value's modifiers (Murderous Intent: "min3") stay on this part only, for the dice left after Cunning Strikes.
  if ( dice > 0 ) push(diceFormula(sneak.dice, dice));
  const bonuses = sneakBonusesOf(actor);
  for ( const b of bonuses ) push(b.formula, b.data);
  markSneakSpent(actor).catch(err => console.warn(`${MODULE_ID} | Sneak Attack: turn not marked`, err));
  if ( sneakArmed(actor) ) armSneak(actor, false).catch(logQuiet);
  foundry.utils.setProperty(message, `data.flags.${MODULE_ID}.sneak`, {
    item: sneak.item.uuid, dice, faces: sneak.dice.faces, ...(sneak.dice.modifiers ? { modifiers: sneak.dice.modifiers } : {}), strikes, target: sneak.target.uuid, source: sneak.source.uuid,
    bonuses: bonuses.map(b => b.name)
  });
  log(`Sneak Attack: +${dice}d${sneak.dice.faces} ${type ?? ""}${strikes.length ? ` (Cunning Strikes: ${strikes.join(", ")})` : ""}${bonuses.length ? `; ${bonuses.map(b => `${b.name} +${b.formula}`).join(", ")}` : ""}`);
  return true;
}

/* -------------------------------------------- */
/*  Après les dégâts : les Frappes rusées       */
/* -------------------------------------------- */

const seen = new Set();

/** Repli : « aussitôt après l'attaque, vous vous déplacez jusqu'à la moitié de votre Vitesse sans provoquer d'attaque d'opportunité ». */
async function withdraw(sourceToken) {
  const combatant = sourceToken?.actor ? combatantFor(sourceToken.actor) : null;
  const own = combatant && (game.combat?.combatant?.id === combatant.id);
  if ( !own ) { log(`Withdraw: ${sourceToken?.name ?? "?"} is not on their turn, nothing to open (up to the GM)`); return; }
  const movement = movementOf(combatant, readUnitFactors());
  if ( !movement ) return;
  const budget = readBudget(combatant);
  const extra = movement.speed / 2;
  await writeBudget(combatant, { ...budget, bonusMove: (Number(budget.bonusMove) || 0) + extra, disengaged: true });
  notice(sourceToken, loc("Sournoise.Repli", { n: extra, units: movement.units }), "gain");
  log(`Withdraw: ${sourceToken.name} can move ${extra} more ${movement.units}, without provoking Opportunity Attacks`);
}

/**
 * §236 : Faufilement suprême, Attaque furtive — « si vous avez l'état Invisible de l'action Se cacher, cette attaque n'y met pas fin si vous
 * finissez le tour derrière un abri aux trois quarts ou total ». Le jet d'attaque a déjà retiré l'état caché (runtime/vision/hide.mjs, qui garde ce
 * qu'il a retiré) : il est rendu, et la fin du tour juge l'abri (runtime/vision/hide.mjs, `stealthAttackCheck`).
 */
async function stealthAttack(sourceToken) {
  const actor = sourceToken?.actor;
  if ( !actor ) return;
  const restored = await restoreHiding(actor);
  log(restored ? `Stealth Attack: ${actor.name} stays hidden until the end of the turn (cover is judged then)` : `Stealth Attack: ${actor.name} was not hidden`);
}

async function onResolution(resolution) {
  if ( (resolution?.step !== STEPS.DONE) || !resolution.plan?.attack || seen.has(resolution.id) ) return;
  const damage = game.messages.get(resolution.damageRoll?.messageId ?? "");
  const sneak = damage?.getFlag(MODULE_ID, "sneak");
  if ( !sneak?.strikes?.length ) return;
  seen.add(resolution.id);
  const hit = (resolution.targets ?? []).find(t => (t.token === sneak.target) && (t.hit === true));
  const target = hit ? fromUuidSync(sneak.target, { strict: false }) : null;
  const source = fromUuidSync(sneak.source ?? "", { strict: false }) ?? tokenOf(fromUuidSync(resolution.source ?? "", { strict: false }));
  if ( !target?.actor || !source?.actor ) return;
  const options = strikeOptionsOf(source.actor, target);
  for ( const key of sneak.strikes ) {
    const option = options.find(o => o.key === key);
    if ( !option ) continue;
    if ( option.withdraw ) { await withdraw(source); continue; }
    if ( option.keepsHidden ) { await stealthAttack(source); continue; }
    // Une cible tombée à 0 PV sous les dégâts n'a plus de sauvegarde à faire.
    if ( (target.actor.system.attributes?.hp?.value ?? 0) <= 0 ) { log(`${option.label}: ${target.name} is at 0 Hit Points, not applicable`); continue; }
    log(`${option.label}: ${target.name} makes their saving throw (${source.name}'s Cunning Strike)`);
    await strikeAgainst(option.activity, source, target);
  }
}

/* -------------------------------------------- */
/*  §223 : l'activité de l'item                 */
/* -------------------------------------------- */

/**
 * L'activité de dégâts de l'Attaque sournoise (`dnd5e.preUseActivity`, sur le client de celui qui l'utilise) : jamais lancée — ses
 * données la font viser le roublard. Elle dit à la place quand l'Attaque sournoise viendra, et en mode « demander » la réserve pour le
 * prochain coup éligible de ce tour.
 */
function onPreUseActivity(activity) {
  const actor = activity?.actor;
  if ( (activity?.type !== "damage") || !actor || !contentOf(activity.item).entry?.sneakAttack ) return true;
  // L'activité du hook est celle d'un clone de l'item (dnd5e, documents/activity/mixin.mjs:229) : comparée par id.
  if ( sneakItemOf(actor)?.id !== activity.item?.id ) return true;
  let text;
  if ( sneakSpent(actor) ) text = loc("Sournoise.ActiviteDejaUtilisee");
  else if ( sneakMode() !== "ask" ) text = loc("Sournoise.ActiviteAuto");
  else {
    const armed = !sneakArmed(actor);
    armSneak(actor, armed).catch(err => console.warn(`${MODULE_ID} | Sneak Attack: not reserved`, err));
    text = loc(armed ? "Sournoise.ActiviteReservee" : "Sournoise.ActiviteLiberee");
    log(`Sneak Attack: ${armed ? "reserved for the next eligible hit" : "reservation released"} (${actor.name})`);
  }
  ui.notifications.info(text);
  endUsage(activity);   // #418: this activity is never launched, its creature is free again
  return false;
}

/**
 * §713 (#358): the default became « ask » for new worlds. At the first `ready` after that, a world that was already in use and whose GM
 * never chose a value gets « auto » written (what it did until now); the decision is recorded so it is taken once. Not a repair of
 * the world's documents, so not a Diagnostic task (§177): a setting the engine writes for the GM, as ui/welcome.mjs does for its notices.
 */
export async function settleSneakDefault() {
  const step = oldDefaultStep(sneakDefaultFacts());
  if ( step.write ) {
    await game.settings.set(MODULE_ID, SNEAK_MODE_SETTING, "auto");
    log("Sneak Attack: world already in use, « auto » kept (new default is « ask »)");
  }
  if ( step.settle ) await game.settings.set(MODULE_ID, SNEAK_SETTLED_SETTING, true);
}

export function registerSneak() {
  game.settings.register(MODULE_ID, SNEAK_MODE_SETTING, {
    name: `DND5ECOMBAT.Reglage.${SNEAK_MODE_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${SNEAK_MODE_SETTING}.Aide`, scope: "world", config: true,
    type: String, choices: Object.fromEntries(SNEAK_MODES.map(m => [m, `DND5ECOMBAT.Reglage.${SNEAK_MODE_SETTING}.${m}`])), default: "ask"
  });
  game.settings.register(MODULE_ID, SNEAK_SETTLED_SETTING, { scope: "world", config: false, type: Boolean, default: false });
  route("ready", settleSneakDefault, { executor: true, label: "Sneak Attack default for existing worlds" });
  route("dnd5e.preUseActivity", onPreUseActivity, { cancellable: true, label: "Sneak Attack: item activity not redirected" });
  route("dnd5e.preRollDamageV2", onPreRollDamage, { cancellable: true, label: "Sneak Attack" });
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`sneak:${resolution?.id}`, () => onResolution(resolution)),
    { executor: true, label: "Cunning Strikes not played" });
}
