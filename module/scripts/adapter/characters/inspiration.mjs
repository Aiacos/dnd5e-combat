/**
 * Inspiration bardique (SPEC §33) : « une fois dans l'heure, quand la créature rate un Test d20, elle peut lancer le dé d'Inspiration
 * bardique et en ajouter le résultat, ce qui peut changer l'échec en réussite ». La créature inspirée porte l'effet « Inspiré » de
 * l'item du barde (origine : l'item `bardic-inspiration`) ; le dé est l'échelle du barde (`@scale.bard.inspiration`, d6 → d12).
 *
 * Le moteur le propose aux jets qu'il lit : un jet d'attaque qui rate une cible, une sauvegarde ratée — au joueur de la créature
 * (sinon au MJ), avant que le verdict ne parte au cœur (runtime/engine/engine.mjs). Le dé est lancé en clair, l'effet retiré.
 */

import { MODULE_ID } from "../../constants.mjs";
import { formulaShown } from "../../core/rolls/formula-text.mjs";
import { originItemOf, comesFromItemEffect } from "../engine/facts.mjs";
import { aurasOf } from "../areas/auras.mjs";
import { helpReach } from "../../core/rolls/roll-bonus-help.mjs";
import { identifierOf, contentOf } from "../content/content.mjs";
import { askChoice } from "../engine/choices.mjs";
import { maximizeDialogConfig } from "../damage/maximize.mjs";
import { combatantFor, readBudget, writeBudget } from "../turn/turn.mjs";
import { inspirationOffer } from "../../core/characters/inspiration.mjs";
import { activityOffered, riderActivity, rerollFormula, rerollOffered, paidReroll, rerollQuestion, rollBonusAnswers, rollBonusFormula, turnedToSuccess } from "../../core/rolls/reroll.mjs";
import { distanceBetween } from "../turn/turn.mjs";
import { lengthIn } from "../movement/units.mjs";
import { seesBetween } from "../vision/vision.mjs";
import { areEnemies } from "../table/factions.mjs";
import { lowerSaveOffered } from "../../core/rolls/lowers-save.mjs";
import { d20Facts } from "../rolls/heroic.mjs";
import { logQuiet } from "../../quiet.mjs";

const t = (key, data) => game.i18n.format(`DND5ECOMBAT.Inspiration.${key}`, data ?? {});

/** Le dé d'Inspiration d'un barde (`@scale.bard.inspiration`, d6 → d12), « 1d6 » à défaut. */
export function inspirationDieOf(bard) {
  try {
    const die = Roll.replaceFormulaData("@scale.bard.inspiration", bard?.getRollData?.() ?? {}, { missing: "" }).trim();
    if ( /^\d*d\d+$/.test(die) ) return die.startsWith("d") ? `1${die}` : die;
  } catch(err) { logQuiet(err); /* le d6 */ }
  return "1d6";
}

/** L'inspiration que porte l'acteur : l'effet et la formule du dé ; null s'il n'en a pas. */
export function inspirationOf(actor) {
  for ( const effect of actor?.appliedEffects ?? actor?.effects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed ) continue;
    const item = originItemOf(effect);
    if ( !item || (identifierOf(item).id !== "bardic-inspiration") ) continue;
    return { effect, formula: inspirationDieOf(item.actor), bard: item.actor?.name ?? "", source: item.actor ?? null };
  }
  return null;
}

/**
 * §113 : ce qu'un barde peut donner — l'item Inspiration bardique, l'activité qui pose l'effet « Inspiré » et son dé, s'il lui reste
 * une utilisation ; null sinon.
 */
export function inspirationSourceOf(bard) {
  const item = bard?.items?.find(i => identifierOf(i).id === "bardic-inspiration");
  const activities = Array.from(item?.system?.activities ?? []);
  const activity = activities.find(a => a.effects?.length) ?? activities[0];
  if ( !activity || !(usesLeftFor(activity) > 0) ) return null;
  return { item, activity, formula: inspirationDieOf(bard) };
}

/**
 * La question (joueur de la créature, sinon MJ), puis le dé : rend le résultat à ajouter, ou 0 (refusé, pas d'inspiration).
 * @param {Actor} actor
 * @param {{what: string, total: number, needed: number|null, test?: boolean}} context  Le jet raté : « attaque » ou « sauvegarde », son
 *   total, le seuil ; `needed` null pour un test libre (§113), dont le moteur ne connaît pas le DD. §148 : `test` — un test dont le DD
 *   est connu (porté par le jet) : la question le dit.
 */
export async function offerInspiration(actor, { what, total, needed, test=false, save=false, seconds=null }) {
  const inspiration = inspirationOf(actor);
  if ( !inspiration ) return 0;
  // §148 : seuil connu — rien sur une réussite, ni quand même le plus haut résultat du dé ne suffirait (le dé ne se gâche pas).
  let max = null;
  try { max = new Roll(inspiration.formula).evaluateSync({ maximize: true }).total; } catch(err) { logQuiet(err); /* formule inconnue : on propose */ }
  const offer = inspirationOffer({ total, needed, max });
  if ( offer !== "offer" ) return 0;
  const answer = await askChoice(actor, {
    actor: actor.uuid, item: t("Nom"),
    // §242 : une sauvegarde demandée, DD caché — pas « Test (…) ».
    prompt: ((needed === null) && save) ? t("QuestionSave", { what, total, formula: inspiration.formula })
      : (needed === null) ? t("QuestionTest", { what, total, formula: inspiration.formula })
      : test ? t("QuestionDD", { what, total, needed, gap: needed - total, formula: inspiration.formula })
      : t("Question", { what, total, needed, formula: inspiration.formula }),
    // « Non » d'abord : sans réponse dans le délai, askChoice retient la première option — l'inspiration n'est pas dépensée sans accord
    // (choix de l'utilisateur le 2026-09-29, comme la Chance du ténébreux).
    options: [{ id: "no", label: t("Non") }, { id: "yes", label: t("Oui", { formula: inspiration.formula }) }],
    ...(Number(seconds) > 0 ? { seconds } : {})
  });
  if ( answer?.id !== "yes" ) return 0;
  const roll = await new Roll(inspiration.formula).evaluate();
  await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }), flavor: t("Carte", { name: actor.name, bard: inspiration.bard }) });
  await inspiration.effect.delete().catch(err => console.warn(`${MODULE_ID} | inspiration not removed`, err));
  return roll.total;
}

/**
 * §94 : la formule du jet de l'activité, lue avant qu'elle ne paie — « @consumed.hd » (Symbiose : « dépensez un dé de vie, lancez-le »)
 * devient le dé que la consommation va dépenser (le plus grand ou le plus petit restant). null si rien à lancer.
 */
export function rollFormulaOf(activity) {
  let formula = activity?.roll?.formula;
  if ( !formula ) return null;
  if ( formula.includes("@consumed.hd") ) {
    const hd = activity.actor?.system?.attributes?.hd;
    const which = activity.consumption?.targets?.find(t => t.type === "hitDice")?.target;
    const die = (which === "smallest") ? hd?.smallestAvailable : hd?.largestAvailable;
    if ( !die || (die === "d0") ) return null;
    formula = formula.replaceAll("@consumed.hd", `1${die}`);
  }
  return formula;
}

/**
 * Ce qui reste pour payer l'activité : le plus petit nombre d'utilisations restantes parmi celles qu'elle consomme — de son item, ou
 * d'un autre (§90 : les manœuvres paient sur la Supériorité martiale ; dnd5e a déjà ramené la cible à l'id de l'item de l'acteur,
 * `_remapConsumptionTarget`). Infinity si rien de compté.
 */
export function usesLeftFor(activity) {
  let left = Infinity;
  const count = item => (item && Number(item.system.uses?.max)) ? Math.max(0, Number(item.system.uses.value) || 0) : Infinity;
  for ( const t of activity?.consumption?.targets ?? [] ) {
    // §94 : les utilisations de l'activité elle-même (Se ressaisir : une fois par repos long), les dés de vie (Symbiose).
    if ( t.type === "activityUses" ) { if ( Number(activity.uses?.max) ) left = Math.min(left, Math.max(0, Number(activity.uses.value) || 0)); continue; }
    if ( t.type === "hitDice" ) { left = Math.min(left, Math.max(0, Number(activity.actor?.system?.attributes?.hd?.value) || 0)); continue; }
    if ( t.type !== "itemUses" ) continue;
    left = Math.min(left, count(t.target ? activity.actor?.items.get(t.target) : activity.item));
  }
  if ( left === Infinity ) left = count(activity?.item);
  return left;
}

/**
 * §38 : un dé que la créature ajoute à SON propre jet, après l'avoir vu (clé de contenu `rollBonus: { activity, on, skills }` — Chance du
 * ténébreux : « ajoutez 1d10 à votre test de caractéristique ou jet de sauvegarde ; après avoir vu le jet, avant ses effets ; une fois
 * par jet » ; §90 : Attaque précise, Embuscade, Autorité naturelle, Évaluation tactique). Proposé s'il reste de quoi payer ; oui :
 * l'activité est utilisée par dnd5e (ses consommations dépensées), son jet (`roll.formula`) lancé en clair et rendu. Rend le résultat à
 * ajouter, ou 0. `needed` absent (un test sans DD connu) : la question ne donne que le total.
 * @param {Actor} actor
 * @param {{kind: "save"|"check"|"attack"|"initiative", what: string, total: number, needed?: number, skill?: string,
 *   statuses?: string[]}} context  `statuses` : les états que la sauvegarde évite ou fait finir (Survivant).
 */
/**
 * Relevé des trous (2026-10-22) : Inspiration de combat (Collège de la vaillance 3) — « une créature qui a un dé d'Inspiration bardique de
 * vous peut l'utiliser ainsi. Défense : quand elle est touchée par un jet d'attaque, elle peut prendre une Réaction pour lancer le dé et
 * ajouter le résultat à sa CA contre cette attaque, ce qui peut la faire rater. Attaque : juste après avoir touché, elle peut lancer le dé
 * et ajouter le résultat aux dégâts de l'attaque. » L'inspiration de l'acteur, si son barde a l'aptitude (clé `combatInspiration`).
 */
function combatInspirationOf(actor) {
  const inspiration = inspirationOf(actor);
  if ( !inspiration?.source?.items?.some?.(i => contentOf(i).entry?.combatInspiration === true) ) return null;
  return inspiration;
}

/** La créature pourrait-elle se défendre par l'Inspiration de combat ? (pré-contrôle de la fenêtre « touché », sans l'attaque) */
export function hasCombatInspiration(actor) {
  return !!combatInspirationOf(actor);
}

/** Le dé lancé en clair et l'inspiration dépensée. */
async function spendCombatInspiration(actor, inspiration, key) {
  const roll = await new Roll(inspiration.formula).evaluate();
  await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }), flavor: t(key, { name: actor.name, bard: inspiration.bard, total: roll.total }),
    flags: { [MODULE_ID]: { combatInspiration: { kind: key, total: roll.total } } } });
  await inspiration.effect.delete().catch(err => console.warn(`${MODULE_ID} | inspiration not removed`, err));
  return roll.total;
}

/**
 * Inspiration de combat, Attaque : sur le client de l'auteur, avant le jet de dégâts d'un coup. Rend le résultat du dé (ajouté aux
 * dégâts par runtime/characters/feats.mjs), ou 0.
 */
export async function offerCombatInspirationDamage(actor) {
  const inspiration = combatInspirationOf(actor);
  if ( !inspiration ) return 0;
  const answer = await askChoice(actor, { actor: actor.uuid, item: t("Nom"), prompt: t("VaillanceDegats", { formula: inspiration.formula }),
    options: [{ id: "no", label: t("Non") }, { id: "yes", label: t("Oui", { formula: inspiration.formula }) }] });
  return (answer?.id === "yes") ? spendCombatInspiration(actor, inspiration, "VaillanceCarteDegats") : 0;
}

/**
 * Inspiration de combat, Défense : la créature touchée (fenêtre « touché », runtime/engine/reactions.mjs), si sa Réaction est libre, que le coup
 * n'est pas critique et que le dé peut le faire rater. `auto` : la réponse sans question (`autoReact: "first"`). Rend le dé, ajouté à
 * la CA pour rejuger ; 0 sinon. La Réaction est dépensée.
 */
export async function offerCombatInspirationDefense(actor, { total, ac, critical=false, auto=false }) {
  const inspiration = critical ? null : combatInspirationOf(actor);
  if ( !inspiration || !Number.isFinite(total) || !Number.isFinite(ac) ) return 0;
  let max = Infinity;
  try { max = new Roll(inspiration.formula).evaluateSync({ maximize: true }).total; } catch(err) { logQuiet(err); /* formule inconnue : on propose */ }
  if ( total >= ac + max ) return 0;
  const combatant = combatantFor(actor);
  if ( combatant && !((readBudget(combatant).reaction ?? 1) >= 1) ) return 0;
  if ( !auto ) {
    const answer = await askChoice(actor, { actor: actor.uuid, item: t("Nom"), prompt: t("VaillanceDefense", { total, ac, formula: inspiration.formula }),
      options: [{ id: "no", label: t("Non") }, { id: "yes", label: t("Oui", { formula: inspiration.formula }) }] });
    if ( answer?.id !== "yes" ) return 0;
  }
  if ( combatant ) { const budget = readBudget(combatant); await writeBudget(combatant, { ...budget, reaction: Math.max(0, (budget.reaction ?? 1) - 1) }); }
  return spendCombatInspiration(actor, inspiration, "VaillanceCarteDefense");
}

/** §129 : le d20 gardé d'un jet (celui qui compte, après Avantage / Désavantage), ou null. */
export function keptD20(roll) {
  const die = roll?.dice?.find?.(d => d.faces === 20);
  const kept = die?.results?.filter(r => r.active && !r.discarded) ?? [];
  return (kept.length === 1) ? kept[0].result : null;
}

/** §280 : les utilisations d'items que l'activité a coûtées reviennent ; l'item de la règle en perd une (s'il en compte). */
async function refundFailed(activity, item) {
  for ( const t of activity.consumption?.targets ?? [] ) {
    if ( t.type !== "itemUses" ) continue;
    // Une cible par identifiant (données de DDB Importer : « moxie ») plutôt que par id.
    const paid = t.target ? (activity.actor?.items.get(t.target) ?? activity.actor?.items.find(i => identifierOf(i).id === t.target)) : activity.item;
    const spent = Number(paid?.system?.uses?.spent) || 0;
    if ( paid && spent ) await paid.update({ "system.uses.spent": Math.max(0, spent - (Number(t.value) || 1)) });
  }
  const uses = item.system?.uses;
  if ( Number(uses?.max) ) await item.update({ "system.uses.spent": Math.min(Number(uses.max), (Number(uses.spent) || 0) + 1) });
  console.log(`${MODULE_ID} | ${item.name}: still failed, cost refunded and the feature is spent`);
}

/**
 * What a paid reroll does to the roll. One d20 is rolled again (`1d20`, bonus on top): with Advantage or Disadvantage only the lowest of
 * the two d20s is replaced and the kept die is read again (core/rolls/reroll.mjs, `paidReroll`) — the kept die used to be replaced
 * whatever the other one said. `sets` (the d20 becomes a fixed value) and `advantage` (two new d20s) are decided by their own text:
 * the kept die is replaced, as before.
 * @param {object} reroll  The rule's `reroll`.
 * @param {Roll} roll      The new roll, bonus included.
 * @param {{d20: number, dice: {values: number[], mode: string|null}|null}} old  The kept d20, and every d20 of the roll.
 * @returns {{added: number, replaced: number, flag: object}}
 */
function rerolled(reroll, roll, { d20, dice }) {
  if ( Number.isInteger(reroll?.sets) || (reroll?.advantage === true) || !(dice?.values?.length > 1) ) {
    return { added: roll.total - d20, replaced: d20, flag: {} };
  }
  const die = roll.dice.find(d => d.faces === 20)?.total ?? roll.total;
  const out = paidReroll({ ...dice, d20 }, die, roll.total - die);
  return { added: out.added, replaced: out.replaced, flag: { kept: out.kept } };
}

/**
 * The d20 facts `offerRollBonus` reads from a d20 roll: the kept die (`d20`) and every d20 rolled with the roll's mode (`dice`, for a
 * paid reroll with Advantage or Disadvantage). `heroic`: the result of a Heroic Inspiration reroll of that roll, whose dice are the
 * ones in play (`values`, `kept`).
 * @param {Roll} roll
 * @param {{kept?: number, values?: number[]}|null} [heroic]
 * @returns {{d20: number|null, dice: {values: number[], mode: string|null}|null}}
 */
export function d20Context(roll, heroic=null) {
  const facts = d20Facts(roll);
  const values = heroic?.values ?? facts?.values ?? null;
  return { d20: heroic?.kept ?? keptD20(roll), dice: values ? { values, mode: facts?.mode ?? null } : null };
}

export async function offerRollBonus(actor, { kind, what, total, needed=null, skill=null, statuses=[], d20=null, dice=null, ability=null,
  seconds=null, spell=false, magical=false, weapon=null, helping=null }) {
  // Arcana lot 5 (F3): after the die, a roll that now succeeds plays what follows it (`then`, `afterRollBonus`).
  const done = async (item, rule, added) => {
    await destroyWhenSpent(actor, item, rule);
    return followUp(actor, item, rule, { total, added, needed, helping });
  };
  for ( const item of actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.rollBonus;
    if ( !rule || !(rule.on ?? []).includes(kind) ) continue;
    // Arcana lot 5 (F3): `magic`, `withItem`, `others` (core/rolls/reroll.mjs) — opt-in filters, a rule without them answers as before.
    if ( !rollBonusAnswers(rule, { magical, withItem: !!weapon && (weapon === item), helping: !!helping }) ) continue;
    if ( helping && !helpReaches(actor, helping, rule.others) ) continue;
    // Heroes of Faerun F5 brick 4: only while one of the item's effects is on the bearer (Noble Scion's transformation); a help paid
    // with the Reaction needs a bearer able to react.
    if ( rule.whileEffect && !wearsEffect(actor, rule.whileEffect) ) continue;
    if ( rule.reaction && (cannotHelp(actor) || !reactionLeft(actor)) ) continue;
    // O6 (§342) : un anneau ou un objet merveilleux ne joue que porté, et harmonisé s'il l'exige.
    if ( (item.type === "equipment") && ((item.system?.equipped === false) || ((item.system?.attunement === "required") && !item.system?.attuned)) ) continue;
    // Sort chercheur : « si vous faites un jet d'attaque pour un sort et ratez » — pas une attaque d'arme.
    if ( rule.spellAttack && !((kind === "attack") && spell) ) continue;
    if ( (kind === "check") && rule.skills && !rule.skills.includes(skill) ) continue;
    if ( rule.statuses && !rule.statuses.some(s => statuses.includes(s)) ) continue;
    // §133 : seulement une sauvegarde de ces caractéristiques (Tueur de mages, Esprit gardé : Intelligence, Sagesse, Charisme).
    if ( rule.abilities && !rule.abilities.includes(ability) ) continue;
    // Arcana bench C3: a rider activity is offered through the copy its enchantment added; still hidden (not unlocked), not at all.
    const activity = riderActivity(item.system.activities?.get(rule.activity), item.system.activities);
    // Arcana bench C3: an activity dnd5e hides (a rider not unlocked yet) is not offered — its use would be refused.
    if ( !activityOffered(activity) ) continue;
    // §133 : `succeed` — la sauvegarde ratée devient une réussite (Tueur de mages, Esprit gardé) : ce qui s'ajoute est l'écart au DD.
    if ( rule.succeed ) {
      const left = usesLeftFor(activity);
      if ( !activity || !Number.isFinite(needed) || (total >= needed) || !(left > 0) ) continue;
      const answer = await askChoice(actor, {
        actor: actor.uuid, item: item.name, ...(Number(seconds) > 0 ? { seconds } : {}),
        prompt: game.i18n.format("DND5ECOMBAT.EspritGarde.Question", { what, total, needed, item: item.name, left: Number.isFinite(left) ? left : "∞" }),
        options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.BonusJet.Non") }, { id: "yes", label: game.i18n.localize("DND5ECOMBAT.EspritGarde.Oui") }]
      });
      if ( answer?.id !== "yes" ) continue;
      const used = await activity.use({ [MODULE_ID]: { confirmed: true } }, { configure: false }, { create: false }).catch(logQuiet);
      if ( !used ) return 0;
      if ( rule.reaction ) await spendReaction(actor);
      await ChatMessage.create({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
        content: `<p>${game.i18n.format("DND5ECOMBAT.EspritGarde.Carte", { item: item.name, name: actor.name, what })}</p>`,
        flags: { [MODULE_ID]: { rollBonus: { item: identifierOf(item).id, kind, added: needed - total, succeed: true } } } });
      return done(item, rule, needed - total);
    }
    // Relevé des trous (2026-10-22) : Concentration fanatique — « une fois par Rage active, si vous ratez un jet de sauvegarde, vous pouvez
    // le relancer avec un bonus égal à vos dégâts de Rage ; vous devez utiliser le nouveau jet ». Ce qui s'ajoute peut être négatif.
    // §280 : sans `during`, l'activité de la règle paie la relance (Inébranlable : un point de Moxie, une sauvegarde ratée).
    if ( rule.reroll && !rule.reroll.during ) {
      const left = usesLeftFor(activity);
      if ( !activity || !(left > 0) || !rerollOffered(rule.reroll, { d20, total, needed }) ) continue;
      // Arcana lot 5 (F3): a reroll that may answer another creature's roll (`others`: Reweave Fate) is a Reaction when its activity is one.
      const reacting = (rule.others && (activity.activation?.type === "reaction")) ? combatantFor(actor) : null;
      if ( reacting && !((readBudget(reacting).reaction ?? 1) >= 1) ) continue;
      const bonus = rule.reroll.bonus ?? "0";
      // Arcana bench C3: the question shows the bonus resolved ("+1", not "+@classes.fighter.levels").
      const bonusShown = formulaShown(bonus, actor.getRollData());
      const fixed = Number.isInteger(rule.reroll.sets);
      const answer = await askChoice(actor, {
        actor: actor.uuid, item: item.name, ...(Number(seconds) > 0 ? { seconds } : {}),
        // La relance qu'une activité paie n'est pas « une fois par Rage » : sa propre question, qui dit l'Avantage s'il y en a un.
        prompt: game.i18n.format(`DND5ECOMBAT.Relance.${rerollQuestion(rule.reroll, needed)}`,
          { what, total, needed, d20, bonus: bonusShown, item: item.name, sets: rule.reroll.sets }),
        options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.BonusJet.Non") },
          { id: "yes", label: fixed ? game.i18n.format("DND5ECOMBAT.Relance.OuiFixe", { sets: rule.reroll.sets })
            : game.i18n.localize("DND5ECOMBAT.Relance.Oui") }]
      });
      if ( answer?.id !== "yes" ) continue;
      const used = await activity.use({ [MODULE_ID]: { confirmed: true } }, { configure: false }, { create: false }).catch(logQuiet);
      if ( !used ) return 0;
      // §298 : une activité qui ne consomme rien dans la donnée (Inflexible) — l'utilisation de son item est dépensée ici.
      if ( !(activity.consumption?.targets ?? []).some(t => ["itemUses", "activityUses"].includes(t.type)) && Number(item.system.uses?.max) ) {
        await item.update({ "system.uses.spent": (Number(item.system.uses.spent) || 0) + 1 });
      }
      const roll = await new Roll(rerollFormula(rule.reroll), actor.getRollData()).evaluate();
      const outcome = rerolled(rule.reroll, roll, { d20, dice });
      const added = outcome.added;
      await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
        flavor: game.i18n.format(`DND5ECOMBAT.Relance.${fixed ? "CarteFixe" : "Carte"}`,
          { item: item.name, name: actor.name, what, sum: total + added, sets: rule.reroll.sets }),
        flags: { [MODULE_ID]: { rollBonus: { item: identifierOf(item).id, kind, added, reroll: { old: outcome.replaced, new: roll.total, ...outcome.flag } } } } });
      if ( reacting ) { const budget = readBudget(reacting); await writeBudget(reacting, { ...budget, reaction: Math.max(0, (budget.reaction ?? 1) - 1) }); }
      return done(item, rule, added);
    }
    if ( rule.reroll ) {
      const during = (actor.appliedEffects ?? actor.effects ?? []).find(e => !e.disabled && (identifierOf(originItemOf(e) ?? {}).id === rule.reroll.during));
      if ( !during || during.getFlag(MODULE_ID, "rerolled") || !Number.isInteger(d20) || !Number.isFinite(needed) || (total >= needed) ) continue;
      const answer = await askChoice(actor, {
        actor: actor.uuid, item: item.name, ...(Number(seconds) > 0 ? { seconds } : {}),
        prompt: game.i18n.format("DND5ECOMBAT.Relance.Question", { what, total, needed, d20, bonus: rule.reroll.bonus, item: item.name }),
        options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.BonusJet.Non") }, { id: "yes", label: game.i18n.localize("DND5ECOMBAT.Relance.Oui") }]
      });
      if ( answer?.id !== "yes" ) continue;
      await during.setFlag(MODULE_ID, "rerolled", true);
      const roll = await new Roll(`1d20 + ${rule.reroll.bonus}`, actor.getRollData()).evaluate();
      const outcome = rerolled(rule.reroll, roll, { d20, dice });
      const added = outcome.added;
      await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
        flavor: game.i18n.format("DND5ECOMBAT.Relance.Carte", { item: item.name, name: actor.name, what, sum: total + added }),
        flags: { [MODULE_ID]: { rollBonus: { item: identifierOf(item).id, kind, added, reroll: { old: outcome.replaced, new: roll.total, ...outcome.flag } } } } });
      return added;
    }
    // §129 : Chanceux — le d20 relancé, le meilleur gardé : il faut connaître le d20 du jet.
    if ( rule.luck && !Number.isInteger(d20) ) continue;
    // §280 : un dé « quand vous ratez » (Fanfaronnade) n'est pas proposé sur un test déjà réussi, quand le DD est connu.
    if ( rule.failRefund && Number.isFinite(needed) && (total >= needed) ) continue;
    // La formule de l'activité, ses références résolues : la question montre « 1d10 », pas « @scale.bard.inspiration ».
    // #354: `formula` on the rule — the activity pays, the rule says what is rolled.
    const raw = rule.luck ? "1d20" : rollBonusFormula(rule, rollFormulaOf(activity));
    const formula = raw ? formulaShown(raw, activity?.getRollData?.() ?? actor.getRollData()) : raw;
    const left = usesLeftFor(activity);
    if ( !activity || !formula || !(left > 0) ) continue;
    // §94 : une activité de Réaction (Symbiose, Se ressaisir) n'est proposée que si la Réaction est libre ; elle est dépensée.
    const reaction = activity.activation?.type === "reaction";
    const combatant = reaction ? combatantFor(actor) : null;
    if ( combatant && !((readBudget(combatant).reaction ?? 1) >= 1) ) continue;
    const shown = Number.isFinite(left) ? left : "∞";
    const answer = await askChoice(actor, {
      actor: actor.uuid, item: item.name,
      prompt: rule.luck ? game.i18n.format((needed === null) ? "DND5ECOMBAT.Chance.QuestionTest" : "DND5ECOMBAT.Chance.Question", { what, total, needed, d20, item: item.name, left: shown })
        : (needed === null) ? game.i18n.format("DND5ECOMBAT.BonusJet.QuestionTest", { what, total, formula, item: item.name, left: shown })
        : game.i18n.format("DND5ECOMBAT.BonusJet.Question", { what, total, needed, formula, item: item.name, left: shown }),
      // « Garder le jet » d'abord : sans réponse dans le délai, askChoice retient la première option — une utilisation ne part pas sans accord.
      options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.BonusJet.Non") },
        { id: "yes", label: rule.luck ? game.i18n.localize("DND5ECOMBAT.Chance.Oui") : game.i18n.format("DND5ECOMBAT.BonusJet.Oui", { formula }) }]
    });
    if ( answer?.id !== "yes" ) continue;
    // Des utilisations d'activité sans maximum dans la donnée (Se ressaisir : « une fois par repos long », non chiffré) : dnd5e refuserait
    // l'utilisation faute de quoi payer — rien à décompter, elle se fait sans consommer.
    const untracked = (activity.consumption?.targets ?? []).some(t => t.type === "activityUses") && !Number(activity.uses?.max);
    const used = await activity.use({ [MODULE_ID]: { confirmed: true }, ...(untracked ? { consume: false } : {}) }, { configure: false }, { create: false }).catch(logQuiet);
    if ( !used ) return 0;
    if ( combatant ) { const budget = readBudget(combatant); await writeBudget(combatant, { ...budget, reaction: Math.max(0, (budget.reaction ?? 1) - 1) }); }
    const roll = await new Roll(formula, activity.getRollData?.() ?? actor.getRollData()).evaluate();
    // §129 : Chanceux — ce qui s'ajoute est l'écart entre le nouveau d20 et l'ancien, s'il est meilleur.
    const added = rule.luck ? Math.max(0, roll.total - d20) : roll.total;
    await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
      flavor: rule.luck ? game.i18n.format("DND5ECOMBAT.Chance.Carte", { item: item.name, name: actor.name, what, old: d20, d20: roll.total, sum: total + added })
        : game.i18n.format("DND5ECOMBAT.BonusJet.CarteTotal", { item: item.name, name: actor.name, what, total, sum: total + roll.total }),
      flags: { [MODULE_ID]: { rollBonus: { item: identifierOf(item).id, kind, added, ...(rule.luck ? { luck: { old: d20, new: roll.total } } : {}) } } } });
    // §280 : encore raté (DD connu) — ce que l'activité a coûté revient, et l'item perd une utilisation : « vous regagnez le point dépensé
    // et ne pouvez plus utiliser cette aptitude avant un repos ».
    if ( rule.failRefund && Number.isFinite(needed) && ((total + added) < needed) ) await refundFailed(activity, item);
    return done(item, rule, added);
  }
  return 0;
}

/**
 * Arcana bench C3 (`rollBonus.destroys`, Lucky Foot: "the foot disintegrates"): once the rule's activity has spent the item's last use,
 * the item is removed, with a card for the whole table. dnd5e's own `autoDestroy` exists on consumables only.
 */
export async function destroyWhenSpent(actor, item, rule) {
  if ( (rule?.destroys !== true) || !item?.parent ) return;
  const max = Number(item.system.uses?.max) || 0;
  if ( max && ((Number(item.system.uses?.spent) || 0) < max) ) return;
  await ChatMessage.create({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
    content: `<p>${game.i18n.format("DND5ECOMBAT.RollBonus.Destroyed", { item: item.name, name: actor.name })}</p>` });
  await item.delete();
  console.log(`${MODULE_ID} | ${item.name}: last use spent, the item is gone`);
}

/** The token of an actor on the current scene (its own for a synthetic actor), or null. */
function sceneTokenOf(actor) {
  if ( actor?.isToken ) return actor.token ?? null;
  const tokens = actor?.getActiveTokens?.(false, true) ?? [];
  return tokens.find(t => t.parent === canvas?.scene) ?? tokens[0] ?? null;
}

/**
 * Arcana lot 5 (F3): can the helper reach the creature it helps — within `others` (range, units), and seen (unknown sight: yes)? Arcana
 * lot 9: with `others.allies`, an ally only.
 */
function helpReaches(helper, helped, others) {
  const from = sceneTokenOf(helper);
  const to = sceneTokenOf(helped);
  if ( !from || !to || (from.parent !== to.parent) || !others ) return false;
  // Arcana lot 9: `allies` — only a creature that is not hostile to the helper (Defensive Divination: "an ally").
  if ( (others.allies === true) && ((from === to) || areEnemies(from, to)) ) return false;
  // Heroes of Faerun F5 brick 4: `others.aura` — as far as that aura of the helper reaches, sight not required ("in your aura").
  const reach = helpReach(others, others.aura ? (aurasOf(helper).find(a => a.key === others.aura) ?? null) : null);
  if ( !reach ) return false;
  const units = from.parent.grid?.units;
  const within = distanceBetween(from, to).value <= lengthIn(reach.range, reach.units ?? units, units) + 1e-6;
  return within && (!!others.aura || ((seesBetween(helper, helped) ?? true) === true));
}

/** Heroes of Faerun F5 brick 4: is one of these effects of an item (by id, or a copy of it) active on the actor? */
export const wearsEffect = (actor, ids) => (actor?.appliedEffects ?? actor?.effects ?? [])
  .some(e => !e.disabled && !e.isSuppressed && ids.some(id => comesFromItemEffect(e, id)));

/** Heroes of Faerun F5 brick 4: out of combat the Reaction is always there; in combat, the budget says. */
export const reactionLeft = actor => { const combatant = combatantFor(actor); return !combatant || ((readBudget(combatant).reaction ?? 1) >= 1); };

export async function spendReaction(actor) {
  const combatant = combatantFor(actor);
  if ( !combatant ) return;
  const budget = readBudget(combatant);
  await writeBudget(combatant, { ...budget, reaction: Math.max(0, (budget.reaction ?? 1) - 1) });
}

/** Incapacitated, or out of Hit Points: cannot help (a Reaction). */
const cannotHelp = actor => !!(actor?.statuses?.has("incapacitated") || actor?.statuses?.has("unconscious") || actor?.statuses?.has("dead")
  || ((actor?.system?.attributes?.hp?.value ?? 1) <= 0));

/** Does one of the creature's items declare `rollBonus.others` for this kind of roll? */
const helpsWith = (actor, kind) => actor.items.some(i => {
  const r = contentOf(i).entry?.rollBonus;
  return !!r?.others && (r.on ?? []).includes(kind);
});

/**
 * Arcana lot 5 (F3): are there, on the roller's scene, creatures that may help with this kind of roll? Read before anything is
 * asked, so that a table without such content behaves exactly as before.
 */
export function othersMayHelp(roller, kind) {
  const own = sceneTokenOf(roller);
  return !!own?.parent?.tokens?.some(t => t.actor && (t !== own) && helpsWith(t.actor, kind));
}

/**
 * Arcana lot 5 (F3): another creature's die or reroll on a roll that just failed (`rollBonus.others`: Arcane Omens on a failed save
 * of a creature it sees within 30 feet; Reweave Fate on a failed d20 test within 60 feet). Each creature of the scene whose item
 * declares it, in turn, until one adds something; asked to its own owner. Returns what is added, or 0.
 * @param {Actor} roller  The creature whose roll failed.
 * @param {object} context  As `offerRollBonus`.
 */
export async function offerOthersRollBonus(roller, context) {
  const own = sceneTokenOf(roller);
  if ( !own?.parent ) return 0;
  for ( const token of own.parent.tokens ) {
    const helper = token.actor;
    if ( !helper || (token === own) || (helper === roller) || token.hidden || cannotHelp(helper) || !helpsWith(helper, context.kind) ) continue;
    const added = await offerRollBonus(helper, { ...context, what: `${context.what} (${roller.name})`, helping: roller });
    if ( added ) return added;
  }
  return 0;
}

/**
 * Arcana lot 5 (F3): the activity used, without dnd5e's window, on a creature (its token targeted; a healing rolled here, as
 * runtime/characters/felled.mjs). Returns true when the activity was used.
 */
async function useActivityOn(activity, actor) {
  const token = sceneTokenOf(actor);
  if ( token?.object && canvas?.ready ) canvas.tokens.setTargets([token.id]);
  const used = await activity.use({ subsequentActions: false, [MODULE_ID]: { confirmed: true } }, { configure: false },
    { data: { speaker: ChatMessage.implementation.getSpeaker({ actor: activity.actor }) } }).catch(logQuiet);
  if ( used?.message && (activity.type === "heal") ) {
    await activity.rollDamage({}, maximizeDialogConfig(null, activity.actor) ?? { configure: false }, { data: { system: { origin: used.message.id } } });
  }
  return !!used;
}

/**
 * Arcana lot 5 (F3): what follows a die or a reroll that turned a failure into a success (DC known) — the rule's own `then` activity,
 * used on the creature whose roll it was, without asking (Reweave Fate: Temporary Hit Points "if the creature succeeds"); then, on the
 * bearer, each item whose `afterRollBonus.item` names this one offers its activity (Indomitable Teleport after Indomitable). Returns
 * `added`, unchanged.
 */
async function followUp(actor, item, rule, { total, added, needed, helping }) {
  if ( !turnedToSuccess({ total, added, needed }) ) return added;
  const then = rule.then ? item.system.activities?.get(rule.then) : null;
  if ( then ) {
    const ok = await useActivityOn(then, helping ?? actor).catch(err => { console.error(`${MODULE_ID} | ${item.name}`, err); return false; });
    if ( ok ) console.log(`${MODULE_ID} | ${item.name}: ${then.name || then.id} after a successful roll`);
  }
  const id = identifierOf(item).id;
  for ( const other of actor.items ) {
    const after = contentOf(other).entry?.afterRollBonus;
    if ( !id || (after?.item !== id) ) continue;
    const activity = riderActivity(other.system.activities?.get(after.activity), other.system.activities);
    if ( !activity || !activityOffered(activity) || !(usesLeftFor(activity) > 0) ) continue;
    const answer = await askChoice(actor, {
      actor: actor.uuid, item: other.name,
      prompt: game.i18n.format("DND5ECOMBAT.RollBonus.After", { item: other.name, activity: activity.name || other.name, source: item.name }),
      options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.BonusJet.Non") }, { id: "yes", label: game.i18n.localize("DND5ECOMBAT.AfterCast.Yes") }]
    });
    if ( answer?.id !== "yes" ) continue;
    await activity.use({ [MODULE_ID]: { confirmed: true } }, { configure: false }, {}).catch(err => console.error(`${MODULE_ID} | ${other.name}`, err));
    console.log(`${MODULE_ID} | ${other.name}: ${activity.name || activity.id} after ${item.name}`);
  }
  return added;
}

/**
 * Arcana family 3 (`lowersSave`, Tenacious Spell): a creature succeeded on the first save of a spell cast by `caster` — each item of
 * the caster that declares `lowersSave` offers its activity (paid by dnd5e: Channel Divinity), its roll subtracted from the save.
 * Asked to the caster's owner; "Keep" first, so no answer spends nothing. Returns what is subtracted, or 0.
 * @param {Actor} caster
 * @param {{saver: Actor, spell: Item, total: number, needed: number, repeated?: boolean, done?: boolean}} context
 */
export async function offerSaveLowering(caster, { saver, spell, total, needed, repeated=false, done=false }) {
  if ( !caster || !saver || (caster === saver) || !Number.isFinite(needed) ) return 0;
  for ( const item of caster.items ?? [] ) {
    const rule = contentOf(item).entry?.lowersSave;
    if ( !rule ) continue;
    const offered = lowerSaveOffered({ succeeded: total >= needed, isSpell: spell?.type === "spell", repeated,
      sees: seesBetween(caster, saver), done });
    if ( !offered ) return 0;
    const activity = item.system.activities?.get(rule.activity);
    const raw = rollFormulaOf(activity);
    const left = usesLeftFor(activity);
    if ( !activity || !raw || !(left > 0) ) continue;
    const formula = formulaShown(raw, activity.getRollData?.() ?? caster.getRollData());
    const name = activity.name || item.name;
    const answer = await askChoice(caster, {
      actor: caster.uuid, item: item.name,
      prompt: game.i18n.format("DND5ECOMBAT.AbaisserSauvegarde.Question", { name: saver.name, spell: spell.name, total, needed, formula,
        activity: name, left: Number.isFinite(left) ? left : "∞" }),
      options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.AbaisserSauvegarde.Non") },
        { id: "yes", label: game.i18n.format("DND5ECOMBAT.AbaisserSauvegarde.Oui", { formula }) }]
    });
    if ( answer?.id !== "yes" ) continue;
    const used = await activity.use({ [MODULE_ID]: { confirmed: true } }, { configure: false }, { create: false }).catch(logQuiet);
    if ( !used ) return 0;
    const roll = await new Roll(formula, activity.getRollData?.() ?? caster.getRollData()).evaluate();
    await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor: caster }),
      flavor: game.i18n.format("DND5ECOMBAT.AbaisserSauvegarde.Carte", { activity: name, name: saver.name, spell: spell.name, total,
        sum: total - roll.total, needed }),
      flags: { [MODULE_ID]: { lowersSave: { item: identifierOf(item).id, saver: saver.uuid, spell: spell.uuid, subtracted: roll.total } } } });
    return roll.total;
  }
  return 0;
}
