/**
 * Auras passives : ce qu'un item déclare (content/auras.mjs, surcouche du monde ou flag
 * `flags["dnd5e-combat"].aura` de l'item), et les copies d'effet posées sur ceux qui se
 * tiennent dans l'aura.
 *
 * Vérifié dans dnd5e 6.0.3 (packs/_source/classes24/paladin/class-features/aura-of-protection.yml) :
 * l'Aura de protection officielle porte un effet « Protected » transféré au paladin seul
 * (`system.bonuses.abilities.save` = `@abilities.cha.mod`), et une activité utilitaire dont le
 * gabarit donne le rayon (`@scale.paladin.aura`) et le camp visé (`ally`). Le moteur réutilise ces
 * données : il copie cet effet sur les alliés à portée. Le bonus est FIGÉ à la valeur du porteur
 * au moment de la copie — laissé en formule, `@abilities.cha.mod` lirait le Charisme de l'allié.
 */

import { MODULE_ID } from "../../constants.mjs";
import { AURA_AFFECTS } from "../../core/content/content.mjs";
import { bearerGetsCopy } from "../../core/areas/aura.mjs";
import { contentOf } from "../content/content.mjs";
import { originItemOf } from "../engine/facts.mjs";
import { summonInfoOf } from "../engine/triggers.mjs";
import { summonAnswers } from "../../core/summons/summon-source.mjs";

/** Un effet de cet item (pas une copie d'aura) sur l'acteur. `concentration` : la concentration du sort compte. */
function ownEffectsFrom(actor, item, { concentration=true }={}) {
  return (actor?.effects ?? []).filter(e => !e.disabled && !e.getFlag(MODULE_ID, "aura")
    && (concentration || !e.statuses?.has("concentrating")) && (originItemOf(e)?.uuid === item.uuid));
}

/**
 * §16.47 : cette créature porte-t-elle déjà l'effet d'origine du sort (cible du lancement) ? Une aura `whileActive` ne lui
 * en pose pas une copie de plus (les deux s'additionneraient).
 */
export function carriesOriginal(actor, aura) {
  return !!aura.whileActive && (ownEffectsFrom(actor, aura.item, { concentration: false }).length > 0);
}

/** La part d'aura que la surcouche du monde déclare pour cet item (elle prime sur le contenu livré). */
function worldAura(item) {
  return game.modules.get(MODULE_ID).api?.content?.world?.()[contentOf(item).identifier]?.aura ?? {};
}

/** Rayon et camp lus sur l'activité à gabarit de l'item, quand il en a une. */
function fromActivity(item) {
  for ( const activity of item.system.activities ?? [] ) {
    const template = activity.target?.template;
    if ( !template?.type ) continue;
    const size = Number(template.size);
    return {
      radius: Number.isFinite(size) && (size > 0) ? size : null,
      units: template.units ?? "ft",
      // « creature » (le Monster Manual, pour « de son choix ») ne dit pas le camp : le contenu décide.
      affects: AURA_AFFECTS.includes(activity.target?.affects?.type) ? activity.target.affects.type : null
    };
  }
  return {};
}

/** §438 : l'item a-t-il une activité dont un comportement de dnd5e 6.1 pose un effet par une région (`applyActiveEffect`) ? */
function systemAura(item) {
  for ( const activity of item?.system?.activities ?? [] ) {
    for ( const behavior of activity?.behaviors ?? [] ) if ( behavior?.type === "applyActiveEffect" ) return true;
  }
  return false;
}

/** Les auras portées par un acteur. Arcana lot 9 (6b): not those its summons carry (`carrier`: carriedAurasOf). */
export function aurasOf(actor) {
  const auras = [];
  for ( const item of actor?.items ?? [] ) {
    // Couches combinées (adapter/content/content.mjs) : contenu du module, surcouche du monde, flag de l'item.
    const declared = contentOf(item).entry?.aura;
    if ( !declared || declared.carrier ) continue;
    const aura = auraOfItem(item, actor, declared);
    if ( aura ) auras.push(aura);
  }
  return auras;
}

/**
 * Arcana lot 9 (6b): the auras a summoned creature carries for its summoner — an `aura` with `carrier` on an item of the summoner that
 * names it (`summonedBy`): Soothing Familiar, Vestige Power. Read with the summoner's data (radius formula, frozen values); `within` and
 * the summoner's tokens come along for the recalculation (runtime/areas/auras.mjs); `copiesResistances`: the carrier's damage resistances,
 * as changes of the copy.
 * @param {TokenDocument} token  The summon's token.
 */
export function carriedAurasOf(token) {
  const info = summonInfoOf(token?.actor);
  if ( !info ) return [];
  const auras = [];
  for ( const item of info.summoner.items ?? [] ) {
    const declared = contentOf(item).entry?.aura;
    if ( !declared?.carrier || !summonAnswers(declared.carrier, declared.summonedBy ?? null, info) ) continue;
    const resisted = declared.copiesResistances ? Array.from(token.actor.system?.traits?.dr?.value ?? []) : null;
    if ( resisted && !resisted.length ) continue;
    const effective = resisted ? { ...declared, changes: resisted.map(type => ({ key: "system.traits.dr.value", value: type, type: "add" })) }
      : (Number.isInteger(declared.healingDiceMin) && !declared.changes && !declared.effect && !item.effects?.size)
        ? { ...declared, changes: [] } : declared;
    const aura = auraOfItem(item, info.summoner, effective);
    if ( aura ) auras.push({ ...aura, summoner: info.summoner });
  }
  return auras;
}

/** Arcana lot 9 (6b): the smallest healing die a creature in a `healingDiceMin` aura treats its healing dice as (0: none). */
export function healingDiceMinOf(actor) {
  let min = 0;
  for ( const effect of actor?.effects ?? [] ) {
    if ( effect.disabled || !effect.getFlag(MODULE_ID, "aura") ) continue;
    const n = contentOf(originItemOf(effect)).entry?.aura?.healingDiceMin;
    if ( Number.isInteger(n) && (n > min) ) min = n;
  }
  return min;
}

/** One aura of an item, resolved against the data of the actor it is read with; null when it is ignored. */
function auraOfItem(item, actor, declared) {
  // §16.47 : une aura de sort n'existe que tant que le lanceur en porte un effet (concentration comprise).
  if ( declared.whileActive && !ownEffectsFrom(actor, item).length ) return null;
  const known = { ...declared };
  const merged = { includeSelf: false, affects: "ally", units: "ft", ...known };
  // F8-A: a Resistance the bearer chose among those the item offers (Aura of Elemental Shielding); none chosen yet: no aura.
  if ( known.chosenResistance ) {
    const type = item.getFlag(MODULE_ID, "chosenResistance");
    if ( !known.chosenResistance.types.includes(type) ) return null;
    merged.changes = [{ key: "system.traits.dr.value", value: type, type: "add" }];
    // The key follows the type: a new choice replaces the copies of the old one (a copy is updated only when its numeric value changes).
    merged.key = `${item.system.identifier ?? item.id}:${type}`;
  }
  // Ordre de confiance : ce que le monde ou l'item disent explicitement, puis le gabarit de
  // l'activité, puis l'échelle de classe, puis la valeur par défaut du contenu livré.
  const fromItem = fromActivity(item);
  const flagged = { ...(contentOf(item).layers.world ? worldAura(item) : {}), ...(item.getFlag(MODULE_ID, "aura") ?? {}) };
  if ( !("radius" in flagged) ) {
    const scaled = known.radiusFormula ? Number(dnd5e.utils.simplifyBonus(known.radiusFormula, actor.getRollData())) : NaN;
    if ( Number.isFinite(fromItem.radius) ) Object.assign(merged, { radius: fromItem.radius, units: fromItem.units });
    else if ( Number.isFinite(scaled) && (scaled > 0) ) merged.radius = scaled;
  }
  if ( !("affects" in flagged) && fromItem.affects ) merged.affects = fromItem.affects;
  // §18.12 : des changements déclarés remplacent l'effet de l'item (absent, vide ou faux dans le Monster Manual).
  const effect = merged.changes ? null
    : ((merged.effect ? item.effects.get(merged.effect) : null) ?? item.effects.find(e => e.transfer) ?? item.effects.contents[0]);
  // §438 (décision de l'utilisateur, 2026-11-14) : un sort du Manuel 3.0.0 qui n'a plus d'effet à lui mais une activité à comportement
  // `applyActiveEffect` (Manteau du croisé, Aura de vie, Aura de pureté, Cercle de pouvoir : effet du compendium du Manuel posé par la
  // région de dnd5e 6.1, dnd5e.mjs:14159-14205) — dnd5e tient l'aura lui-même : le moteur n'en fait pas une seconde.
  if ( !effect && !merged.changes && systemAura(item) ) return null;
  if ( (!effect && !merged.changes) || !Number.isFinite(merged.radius) ) {
    console.warn(`${MODULE_ID} | aura "${item.name}" of ${actor.name} ignored: ${(effect || merged.changes) ? "unknown radius" : "no effect to copy"}`);
    return null;
  }
  // An activity effect is never transferred to the bearer by dnd5e: the bearer of an ally aura gets the copy too (Aura of Warding) —
  // unless the declaration itself says `includeSelf` (#352, §659): read on `declared`, since `merged` fills in a default `false`.
  const includeSelf = bearerGetsCopy({ includeSelf: declared.includeSelf, affects: merged.affects },
    !!effect && (effect.system?.isOnActivity === true));
  // §159 : `effect` (l'id du contenu, dans `merged`) ne doit pas remplacer l'effet trouvé.
  return { item, key: item.system.identifier ?? item.id, ...merged, includeSelf, effect };
}

const changesOf = data => data.system?.changes ?? data.changes ?? [];

/** Les changements d'un effet, avec leurs valeurs figées pour le porteur de l'aura. */
function frozenChanges(effectData, sourceActor) {
  const rollData = sourceActor.getRollData();
  return changesOf(effectData).map(change => {
    const text = String(change.value ?? "");
    if ( !text.includes("@") ) return change;
    return { ...change, value: String(dnd5e.utils.simplifyBonus(text, rollData)) };
  });
}

/**
 * Les données de l'effet à copier : celui de l'item, ou (§18.12) un effet au nom de l'item fait des changements déclarés,
 * sans état — l'Aura de bravoure du Monster Manual porte Charmé et Effrayé en plus de l'immunité à ces états.
 */
function baseEffectData(aura) {
  if ( !aura.changes ) return aura.effect.toObject();
  const base = aura.effect?.toObject() ?? { name: aura.item.name, img: aura.item.img };
  return { ...base, statuses: [], system: { ...(base.system ?? {}), changes: foundry.utils.deepClone(aura.changes) }, changes: undefined };
}

/** Force d'une aura : la somme de ses valeurs numériques une fois figées (départage deux auras de même nom). */
export function auraValue(aura, sourceActor) {
  // Arcana lot 9 (6b): an aura a summon carries for its summoner is frozen with the summoner's data.
  return frozenChanges(baseEffectData(aura), aura.summoner ?? sourceActor)
    .reduce((sum, c) => sum + (Number.isFinite(Number(c.value)) ? Number(c.value) : 0), 0);
}

/** Les copies d'aura présentes sur un acteur. */
export function auraCopiesOn(token) {
  const copies = [];
  for ( const effect of token.actor?.effects ?? [] ) {
    const flag = effect.getFlag(MODULE_ID, "aura");
    if ( !flag ) continue;
    copies.push({
      id: effect.id, target: token.uuid, key: flag.key, source: flag.source, value: flag.value,
      iconShown: effect.showIcon === CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS
    });
  }
  return copies;
}

/** Données de la copie d'effet à poser (ou à mettre à jour) sur une cible. */
function copyData(aura, sourceToken, value) {
  const data = baseEffectData(aura);
  delete data._id;
  if ( data.changes === undefined ) delete data.changes;
  const changes = frozenChanges(data, aura.summoner ?? sourceToken.actor);
  if ( data.system?.changes ) data.system.changes = changes;
  else data.changes = changes;
  return foundry.utils.mergeObject(data, {
    name: `${aura.item.name} (${sourceToken.name})`,
    img: aura.item.img,
    transfer: false,
    disabled: false,
    // Un effet sans durée est « passif » : par défaut le cœur n'affiche son icône sur le token que
    // s'il est temporaire (CONST.ACTIVE_EFFECT_SHOW_ICON.CONDITIONAL). Une aura doit se voir.
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
    origin: aura.item.uuid,
    flags: { [MODULE_ID]: { aura: { key: aura.key, source: sourceToken.uuid, value } } }
  });
}

export async function createAuraCopy(targetToken, aura, sourceToken, value) {
  await targetToken.actor.createEmbeddedDocuments("ActiveEffect", [copyData(aura, sourceToken, value)]);
}

/**
 * Une copie d'aura peut disparaître entre la lecture et l'écriture du recalcul : invocation retirée, sort terminé, remise en
 * état d'un scénario (le serveur répond « ActiveEffect … does not exist! », vu le 2026-10-16 dans `releve-sorts-4`). Une copie
 * déjà partie n'a plus besoin de rien : on continue le recalcul. Toute autre erreur remonte.
 */
async function unlessGone(targetToken, effectId, write) {
  if ( !targetToken?.actor?.effects.has(effectId) ) return;
  try { await write(); }
  catch(err) {
    if ( targetToken.actor?.effects.has(effectId) && !/does not exist/i.test(err?.message ?? "") ) throw err;
  }
}

export async function updateAuraCopy(targetToken, effectId, aura, sourceToken, value) {
  await unlessGone(targetToken, effectId,
    () => targetToken.actor.updateEmbeddedDocuments("ActiveEffect", [{ _id: effectId, ...copyData(aura, sourceToken, value) }]));
}

/** Remet l'icône sur une copie posée avant que le moteur ne l'affiche. */
export async function showAuraIcon(targetToken, effectId) {
  await unlessGone(targetToken, effectId,
    () => targetToken.actor.updateEmbeddedDocuments("ActiveEffect", [{ _id: effectId, showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS }]));
}

export async function removeAuraCopy(targetToken, effectId) {
  await unlessGone(targetToken, effectId, () => targetToken.actor.deleteEmbeddedDocuments("ActiveEffect", [effectId]));
}
