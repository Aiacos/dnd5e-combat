/**
 * §68 : l'utilisation sans fenêtre (réglage de monde « autoUsage », activé par défaut). La fenêtre d'utilisation de dnd5e
 * (applications/activity/activity-usage-dialog.mjs) ne sert qu'à décocher ce que dnd5e a déjà prévu (activity/mixin.mjs:445-510,
 * `_prepareUsageConfig`) : consommer (action, ressources, emplacement), commencer la concentration (et finir la précédente si la
 * limite est atteinte), poser la zone. Sans elle, les trois s'appliquent tels quels (`dialogConfig.configure = false`).
 *
 *  - Emplacement de sort : celui que dnd5e propose s'il en reste, sinon le plus bas disponible au moins du niveau du sort
 *    (core/engine/usage.mjs), et le niveau de lancement suit (`scaling`).
 *  - §106 : un sort qui peut se lancer plus haut (il reste un emplacement d'un niveau supérieur) garde la fenêtre de dnd5e, où se
 *    choisit le niveau — depuis la fiche notamment. Qui a déjà choisi l'emplacement la saute lui-même (`configure: false` : tiroir
 *    de la barre de darsh-dnd-ui), comme les utilisations du moteur.
 *  - Plus de ressources (aucun emplacement, utilisations de l'activité ou de l'item épuisées) : §77, le MJ peut toujours lancer — une
 *    fenêtre d'avertissement le laisse lancer sans rien consommer, ou renoncer (que la fenêtre de dnd5e soit passée ou non) ; un
 *    joueur non — dnd5e refuse l'utilisation avec son propre avertissement.
 *  - §77 : une activité qui dépense ses propres utilisations sans en avoir, quand l'item en porte (donnée du Monster Manual 2024,
 *    Nuage fétide du Dretch), dépense celles de l'item (corrigé sur la copie de l'item que dnd5e utilise, pas sur la fiche).
 *  - Un vrai choix reste à la fenêtre : profil d'invocation, de transformation ou d'enchantement quand il y en a plusieurs,
 *    taille ou type de créature d'une invocation (§383), commande de bastion. Un appel qui saute lui-même la fenêtre (barre
 *    d'actions) reçoit la fenêtre « Choisir la forme » du moteur (ui/summon-form.mjs).
 */

import { MODULE_ID } from "../../constants.mjs";
import { pickSpellSlot, misplacedSelfUses, canCastHigher, forcedSpellSlot, followUpScaling } from "../../core/engine/usage.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { heldEffectScaling } from "../../adapter/spells/held-effect-level.mjs";
import { formChangeOf } from "../../adapter/monsters/coven.mjs";
import { movableZoneOf } from "../areas/zones.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";
import { summonChoicesOf, applySummonCount, applyPreferredActors, concentrationOn } from "../../adapter/summons/summons.mjs";

export const AUTO_USAGE_SETTING = "autoUsage";

/** Un choix que seule la fenêtre de dnd5e propose. */
function needsChoice(activity) {
  if ( activity.type === "order" ) return true;
  // §122 : une dépense ajustable hors sort — combien de points prendre dans la réserve (Imposition des mains : « restaurer un
  // nombre de PV égal à… », jusqu'à ce qui reste), le curseur de la fenêtre de dnd5e (`consumption.scaling`). Sans elle, dnd5e
  // prenait 1 point. Le niveau d'un sort est jugé plus bas (§106).
  if ( activity.consumption?.scaling?.allowed && !activity.requiresSpellSlot ) return true;
  // §383 : une invocation garde la fenêtre dès qu'il y a une forme, une taille ou un type à choisir (Appel de familier : un seul
  // profil, trois types de créature — le premier était pris d'office).
  if ( activity.type === "summon" ) return summonChoicesOf(activity).any;
  if ( ["transform", "enchant"].includes(activity.type) ) {
    const profiles = (activity.type === "enchant") ? activity.availableEnchantments : activity.availableProfiles;
    return (profiles?.length ?? 0) > 1;
  }
  return false;
}

/** Une utilisation (de l'activité ou d'un item) que la consommation demande et qui manque. */
function lacksUses(activity, usageConfig) {
  const indexes = usageConfig.consume?.resources;
  if ( !Array.isArray(indexes) ) return false;
  const targets = Array.from(activity.consumption?.targets ?? []);
  return indexes.some(i => {
    const target = targets[i];
    const cost = Number(target?.value);
    if ( !(cost > 0) ) return false;   // une formule ou un coût nul : dnd5e jugera
    if ( target.type === "activityUses" ) {
      const owner = target.target ? activity.item.system.activities?.get(target.target) : activity;
      return !!owner?.uses?.max && ((Number(owner.uses.value) || 0) < cost);
    }
    if ( target.type === "itemUses" ) {
      const item = target.target ? activity.actor?.items.get(target.target) : activity.item;
      return !!item?.system.uses?.max && ((Number(item.system.uses.value) || 0) < cost);
    }
    return false;
  });
}

/**
 * §77 : les utilisations propres d'une activité qui n'en a pas, portées par l'item : réécrites en utilisations de l'item sur la COPIE
 * de l'item que dnd5e utilise (`Activity#use` clone l'item ; `updateSource` survit à la mise à l'échelle). Rend l'activité à jour.
 */
function repairSelfUses(activity) {
  const targets = Array.from(activity.consumption?.targets ?? []);
  const wrong = misplacedSelfUses(targets, !!activity.uses?.max, !!activity.item.system.uses?.max);
  if ( !wrong.length ) return activity;
  const source = activity.toObject().consumption.targets.map((t, i) => (wrong.includes(i) ? { ...t, type: "itemUses" } : t));
  // Comme dnd5e pour la mise à l'échelle (activity/mixin.mjs:541-544) : la copie se prépare avec sa fiche, puis ses attributs finaux.
  const item = activity.item;
  if ( item.actor ) item.actor._embeddedPreparation = true;
  item.updateSource({ [`system.activities.${activity.id}.consumption.targets`]: source });
  if ( item.actor ) delete item.actor._embeddedPreparation;
  item.prepareFinalAttributes?.();
  log(`${activity.item.name}: the activity's uses are the item's (${activity.item.system.uses.value}/${activity.item.system.uses.max})`);
  return activity.item.system.activities.get(activity.id) ?? activity;
}

/**
 * §109 : un sort qui invoque toujours, dont la case « placer » part décochée (`summon.prompt: false`) — cochée ici, comme on
 * l'aurait fait dans la fenêtre ; `create.summons` est déjà préparé à ce hook (documents/activity/summon.mjs:65-70).
 * §116 : un appelant qui place lui-même les invocations le dit (`{ "dnd5e-combat": { placeSummons: false } }`) — à ce hook, son
 * `create.summons: false` explicite ne se distingue pas de celui que dnd5e prépare (`??=`, summon.mjs:67).
 * §389 : aussi à la relance « Lancer quand même » (§77), qui sortait avant — Animation des morts, Invocation d'animaux, Destrier
 * fantôme… ne posaient rien (balayage des invocations).
 */
function placeAlways(activity, usageConfig) {
  if ( (activity.type === "summon") && (usageConfig[MODULE_ID]?.placeSummons !== false)
    && (usageConfig.create?.summons === false || !usageConfig.create?.summons)
    && contentOf(activity.item).entry?.placesSummons && activity.canSummon && canvas.scene && activity.availableProfiles?.length ) {
    usageConfig.create = { ...(usageConfig.create ?? {}), summons: true };
  }
}

function onPreUse(activity, usageConfig, dialogConfig, messageConfig) {
  if ( !activity?.item ) return;
  // §111 : une zone déplaçable déjà posée — l'utilisation la déplace (ui/pointer.mjs, §16.14), rien n'est lancé : ni emplacement
  // à choisir ou à corriger, ni « plus de charge » chez le MJ. Un appelant qui confirme d'office lance vraiment (même règle).
  if ( !usageConfig[MODULE_ID]?.confirmed && movableZoneOf(activity) ) return;
  activity = repairSelfUses(activity);
  // §498 : un changement de forme déclaré (`changesForm`) — le moteur fait l'échange après l'utilisation. Sans cela, une activité
  // « transform » de dnd5e en mode `cr` (le défaut, data/activity/transform-data.mjs:41) ouvre à la fin de l'utilisation le compendium
  // pour choisir la créature (`_finalizeUsage` → `queryActor`, documents/activity/transform.mjs:114-117) et l'attend : un profil
  // qu'il ne connaît pas l'en empêche (comme la Forme sauvage, runtime/characters/wildshape.mjs `takeForm`).
  if ( (activity.type === "transform") && formChangeOf(activity) ) usageConfig.transform = { ...(usageConfig.transform ?? {}), profile: MODULE_ID };
  // §386 : une créature du SRD 2014 invoquée par celle du Monster Manual 2024 quand il est là.
  if ( activity.type === "summon" ) activity = applyPreferredActors(activity);
  // §385 : « jusqu'à N » créatures — le nombre choisi dans la fenêtre « Choisir la forme », sur la copie de l'item.
  const count = Number(usageConfig[MODULE_ID]?.summonCount) || 0;
  if ( (activity.type === "summon") && (count >= 1) && usageConfig.summons?.profile ) {
    activity = applySummonCount(activity, usageConfig.summons.profile, count);
    log(`${activity.item.name}: ${count} creature(s) summoned`);
  }
  // §405 : une activité d'un sort qui ne dépense pas d'emplacement (attaque de la Lame de feu, dégâts du Trait ensorcelé) se joue au
  // niveau de lancement, que dnd5e a noté sur l'effet de concentration du sort.
  const followUp = activity.isSpell ? followUpScaling({ spellLevel: activity.item.system.level,
    consumesSlot: activity.consumption?.spellSlot !== false, scaling: usageConfig.scaling,
    concentrationScaling: concentrationOn(activity.item)?.getFlag?.("dnd5e", "scaling"),
    effectScaling: concentrationOn(activity.item) ? undefined : heldEffectScaling(activity.item) }) : null;
  if ( followUp ) {
    usageConfig.scaling = followUp.scaling;
    usageConfig.spell = { ...(usageConfig.spell ?? {}), slot: followUp.slot };
    log(`${activity.item.name}: played at its cast level (+${followUp.scaling}, from its concentration or the effect it placed)`);
  }
  // §77 : relancée par le MJ sans charge — rien n'est consommé, pas de fenêtre.
  if ( usageConfig[MODULE_ID]?.forced ) {
    usageConfig.consume = { ...(usageConfig.consume ?? {}), resources: false, spellSlot: false };
    dialogConfig.configure = false;
    // §384 : au niveau du sort, pas à celui de l'emplacement proposé (pacte de niveau 3 pour un sort de niveau 6).
    if ( activity.requiresSpellSlot ) {
      const level = Number(activity.item.system.level) || 0;
      const slot = forcedSpellSlot(activity.actor?.system.spells, usageConfig.spell?.slot, level);
      if ( slot && (slot !== usageConfig.spell?.slot) ) {
        log(`${activity.item.name}: cast anyway at its own level ${level} (not the ${usageConfig.spell?.slot} slot)`);
        usageConfig.spell = { ...(usageConfig.spell ?? {}), slot };
        if ( (usageConfig.scaling !== false) && !(usageConfig.scaling > 0) ) usageConfig.scaling = 0;
      }
    }
    placeAlways(activity, usageConfig);
    return;
  }
  let auto = !!dialogConfig?.configure && game.settings.get(MODULE_ID, AUTO_USAGE_SETTING) && !needsChoice(activity);
  let lacking = false;
  const slots = activity.actor?.system.spells;
  const proposed = usageConfig.spell?.slot;
  if ( activity.requiresSpellSlot && usageConfig.consume?.spellSlot && proposed && slots ) {
    const level = Number(activity.item.system.level) || 0;
    const slot = pickSpellSlot(slots, proposed, level);
    if ( !slot ) lacking = true;
    else if ( auto && (slot !== proposed) ) {
      usageConfig.spell.slot = slot;
      if ( usageConfig.scaling !== false ) usageConfig.scaling = Math.max(0, (Number(slots[slot]?.level) || level) - level);
      log(`${activity.item.name}: no ${proposed} slot left, cast with ${slot}`);
    }
  }
  // §106 : le niveau est un vrai choix — la fenêtre de dnd5e reste (avec l'emplacement corrigé ci-dessus, s'il l'a été).
  if ( auto && !lacking && activity.requiresSpellSlot && usageConfig.consume?.spellSlot && (usageConfig.scaling !== false)
    && canCastHigher(slots, Number(activity.item.system.level) || 0) ) auto = false;
  const slotLacking = lacking;
  if ( !lacking ) lacking = lacksUses(activity, usageConfig);
  // §77, §410 (issue #44, lot 3) : plus de ressources — plus de refus sec ni de fenêtre propre au MJ : ce qui manque est noté pour la
  // fenêtre de légalité (runtime/turn/turn.mjs, inscrite après), qui le dit à tous, MJ et joueurs ; forcé, l'utilisation repart avec
  // `forced` (ci-dessus : rien n'est consommé, le sort à son niveau).
  if ( lacking ) usageConfig[MODULE_ID] = { ...(usageConfig[MODULE_ID] ?? {}), lacking: slotLacking ? "noSlot" : "noUses" };
  if ( auto ) dialogConfig.configure = false;
  placeAlways(activity, usageConfig);
}

export function registerUsage() {
  game.settings.register(MODULE_ID, AUTO_USAGE_SETTING, {
    name: `DND5ECOMBAT.Reglage.${AUTO_USAGE_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${AUTO_USAGE_SETTING}.Aide`,
    scope: "world", config: true, type: Boolean, default: true
  });
  route("dnd5e.preUseActivity", onPreUse, { cancellable: true, label: "use without dialog" });
}
