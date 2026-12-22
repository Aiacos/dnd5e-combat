/**
 * Le moteur : il traduit ce qui se passe dans Foundry en ÉVÈNEMENTS pour la machine d'action
 * (core/engine/action.mjs), et exécute les COMMANDES qu'elle rend. Aucune règle ici : le cœur décide,
 * les adaptateurs lisent et écrivent, le répartiteur (runtime/engine/dispatcher.mjs) tient l'ordre.
 *
 * Le PORTEUR d'une résolution est le message d'utilisation de l'activité. Un jet d'attaque lancé
 * hors carte (ou relancé depuis une carte déjà résolue) n'en a pas : le message d'attaque est
 * alors son propre porteur.
 */

import { MODULE_ID } from "../../constants.mjs";
import { current, undoPlan, wantsDamageRoll, isCriticalHit, mixedCriticalTokens, pendingChoice, pendingAllocation, STEPS, creatureAutoSuccess }
  from "../../core/engine/action.mjs";
import { isAutoCritical, autoFailSave, typeAutoSave } from "../../core/effects/conditions.mjs";
import { maximizeDice } from "../../core/health/max-dice.mjs";
import { spellCastLevel } from "../../core/engine/usage.mjs";
import { unaffectedBy } from "../../adapter/engine/eligibility.mjs";
import { restoreHp, rollDamageFor } from "../../adapter/engine/messages.mjs";
import { removeEffects, TARGETS_QUERY, handleTargetsQuery, SAVE_QUERY, handleSaveQuery, magicEvasionAgainst,
  autoSaveAgainst } from "../../adapter/rolls/saves.mjs";
import { statusesOf, areAdjacent, evades, avoids, coverAgainst, isRangedAttack } from "../../adapter/effects/conditions.mjs";
import { rangedAcBonus, wearsAdamantine } from "../../adapter/damage/defenses.mjs";
import { currentAc } from "../../adapter/engine/reactions.mjs";
import { CHOICE_QUERY, handleChoiceQuery, askChoice } from "../../adapter/engine/choices.mjs";
import { ALLOCATION_QUERY, handleAllocationQuery } from "../../adapter/spells/projectiles.mjs";
import { ZONE_CHOICE_QUERY, handleZoneChoiceQuery, registerZoneChoiceSetting } from "../../adapter/areas/zone-choice.mjs";
import { canJudgeCover, isCoverAvailable, conditionCoverOf } from "../../adapter/attack/cover.mjs";
import { coverAcBonus } from "../../core/attack/cover.mjs";
import { readUnitFactors } from "../../adapter/movement/units.mjs";
import { createDispatcher } from "./dispatcher.mjs";
import { canReactToHit } from "./reactions.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { borneItemOf } from "../../adapter/engine/facts.mjs";
import { contentOf, identifierOf, enchantmentSourcesOf } from "../../adapter/content/content.mjs";
import { duplicatesAgainst } from "../../adapter/spells/duplicates.mjs";
import { log, loc, isExecutor, whenCanvasReady } from "../shared.mjs";
import { damageFlow } from "./flow.mjs";
import { damageDialog } from "../../core/engine/flow.mjs";
import { isSpellCast } from "../../adapter/items/scrolls.mjs";
import { areAllies, areEnemies } from "../../adapter/table/factions.mjs";
import { COMMANDS } from "./engine-commands.mjs";
import { onAttackMessage, onDamageMessage, onSaveMessage, onUsageMessage } from "./engine-messages.mjs";
import { onRegionCreated } from "./engine-areas.mjs";

/** Combien de messages récents on remonte quand un jet ne dit pas à quelle action il se rapporte. */
export const LOOKBACK = 50;

/** La résolution d'un porteur, y compris celle pas encore écrite (écritures regroupées, runtime/engine/dispatcher.mjs). */
export const resolutionOn = message => message ? current(dispatcher.peek(message.id)) : null;

/** Réglage « journal de chat allégé » : écritures de la résolution regroupées (ici) et cartes hors écran non dessinées (ui/chat.mjs). */
export const CHAT_LIGHT_SETTING = "chatLight";

/** Le token qui parle dans un message, ou null. */
export function speakerTokenUuid(message) {
  const { scene, token } = message?.speaker ?? {};
  return scene && token ? `Scene.${scene}.Token.${token}` : null;
}

/** Les propriétés de dégâts sont un Set côté système, un tableau dans un flag. */
export const serializeDamages = damages => damages.map(d => ({ ...d, properties: Array.from(d.properties ?? []) }));
/** La créature porte-t-elle un effet d'un item `healMax` (Lueur d'espoir) — effet posé ou transféré ? */
/**
 * §160 : le palier de PV (`hpTiers` du contenu) qui vaut pour cette cible, lu sur ses PV actuels (avant les dégâts) : l'entrée du plan
 * réécrite (dégâts retirés si `damage: false`, effets réduits à `effects`) et les états à poser. Null sans paliers.
 */
export function hpTierFor(item, actor, entry, plan=null, activity=null, saveFailed=false) {
  // K2 (§323) : un palier réservé à certaines activités de l'item (un rayon parmi les Rayons oculaires) ne vaut que pour elles.
  const tiers = (item ? contentOf(item).entry?.hpTiers : null)?.filter(t => !t.activities || (activity && t.activities.includes(activity.id)));
  if ( !tiers?.length || !actor ) return null;
  const hp = Number(actor.system?.attributes?.hp?.value ?? 0);
  const tier = tiers.find(t => !("atMost" in t) || (hp <= t.atMost));
  // §402 : hors des paliers, les étapes d'issue restent (Parole divine : un Fiélon à plus de 50 PV qui rate est quand même renvoyé).
  if ( !tier ) return { hp, statuses: [], entry: { ...entry, multiplier: 0, effects: [], steps: entry.steps ?? [] } };
  // Un sort à sauvegarde (Parole divine) ne pose ses états que sur une sauvegarde ratée : la cible qui a réussi n'a reçu aucun effet.
  // K2 (§323) : une sauvegarde sans effet (Regard mortel) — l'échec se lit sur la résolution de la cible (`saveFailed`).
  const failed = !plan?.save || saveFailed || ((entry.effects ?? []).length > 0);
  return { hp, statuses: failed ? (tier.statuses ?? []) : [], zero: failed && (tier.zero === true), entry: {
    ...entry,
    multiplier: (tier.damage === false) ? 0 : entry.multiplier,
    effects: tier.effects ? (entry.effects ?? []).filter(e => tier.effects.includes(e.id)) : entry.effects
  } };
}

/**
 * §161 : le niveau auquel le sort du message est lancé — celui de l'item, plus la montée d'emplacement que dnd5e note sur le message
 * d'utilisation (`system.scaling`, dnd5e.mjs:17956). §406 : elle était lue dans `flags.dnd5e.scaling` du message, que dnd5e 6 n'écrit
 * plus (la migration la retire, dnd5e.mjs:94993) — toujours le niveau de base.
 */
export function castLevelOfMessage(message) {
  const item = message?.getAssociatedActivity?.()?.item ?? message?.getAssociatedItem?.() ?? null;
  if ( item?.type !== "spell" ) return null;
  return Number(item.system?.level ?? 0) + (Number(message.system?.scaling) || 0);
}

/** §164 : les couleurs d'Embruns prismatiques — 1 à 5, un type de dégâts ; 6, indigo ; 7, violet. */
const PRISM_TYPES = Object.freeze({ 1: "fire", 2: "acid", 3: "lightning", 4: "poison", 5: "cold" });

/**
 * §164 : Embruns prismatiques (`prismatic`) — un d8 par cible ; sur un 8, deux rayons (les 8 relancés). Rend les couleurs tirées,
 * l'entrée du plan réduite à leurs effets (sans dégâts s'il n'y a que de l'indigo ou du violet) et les types de dégâts. Null sans la règle.
 */
export async function prismaticFor(item, entry, activity=null, plan=null) {
  const rule = item ? contentOf(item).entry?.prismatic : null;
  if ( !rule ) return null;
  // L'activité qui a fait le jet : un rejeu de zone par une sœur garde, dans ses drapeaux, l'activité de la pose — celle de la
  // sauvegarde du plan dit la sœur (Mur prismatique : la « Traversal Save »).
  const ids = [activity?.id, String(plan?.save?.activity ?? "").split(".").pop()].filter(Boolean);
  if ( rule.activities && !rule.activities.some(id => ids.includes(id)) ) return null;
  const d8 = async () => (await new Roll("1d8").evaluate()).total;
  // §173 : le Mur prismatique traversé — toutes les couches à la fois (une sauvegarde pour toutes : simplification).
  let colors = rule.all ? [1, 2, 3, 4, 5, 6, 7] : [await d8()];
  if ( colors[0] === 8 ) {
    colors = [];
    while ( colors.length < 2 ) { const c = await d8(); if ( c !== 8 ) colors.push(c); }
  }
  const types = colors.filter(c => PRISM_TYPES[c]).map(c => PRISM_TYPES[c]);
  const keep = [colors.includes(6) ? rule.indigo : null, colors.includes(7) ? rule.violet : null].filter(Boolean);
  return { colors, types, entry: { ...entry, multiplier: types.length ? entry.multiplier : 0, effects: (entry.effects ?? []).filter(e => keep.includes(e.id)) } };
}

export function healsMax(actor) {
  for ( const effect of actor?.appliedEffects ?? [] ) {
    const item = borneItemOf(effect);
    if ( item && (contentOf(item).entry?.healMax === true) ) return true;
  }
  return false;
}

/**
 * §19.9 : Retour à la vie (Domaine de la Tombe) — les dés de soin d'un sort ou d'une Conduit divin valent leur maximum quand la
 * créature soignée est à 0 PV. Le soigneur porte un item `healsDownedMax`, la cible est à 0 PV.
 */
export function healsDownedToMax(healer, activity, target) {
  if ( !healer || !activity?.item ) return false;
  const kind = isSpellCast(activity.item) || identifierOf(activity.item).id?.startsWith("channel-divinity");
  if ( !kind ) return false;
  // §27 : Guérison suprême — le maximum de chaque dé, quelle que soit la créature soignée.
  if ( healer.items.some(i => contentOf(i).entry?.supremeHealing === true) ) return true;
  return ((target?.system?.attributes?.hp?.value ?? 1) <= 0) && healer.items.some(i => contentOf(i).entry?.healsDownedMax === true);
}

/**
 * §233 : au jet d'un soin (sur le client du soigneur), quand chaque cible désignée le reçoit au maximum (`healsMax`, `healsDownedToMax` :
 * Retour à la vie du Cercle de mortalité, Guérison suprême, Lueur d'espoir), les dés deviennent leur maximum AVANT le jet — « ne lancez pas
 * ces dés ». Avant, dnd5e lançait les dés (Conduit divin : Étincelle divine) et le moteur n'appliquait le maximum qu'aux PV rendus : la carte
 * montrait un jet ordinaire. L'application garde son maximum (`maximizedHealing`, sans effet sur une formule déjà sans dés).
 */
function onPreRollHealing(config) {
  const activity = config?.subject;
  if ( (activity?.type !== "heal") || !(config.rolls?.length) ) return true;
  const patients = Array.from(game.user.targets ?? []).map(t => t.actor).filter(Boolean);
  if ( !patients.length ) return true;
  const healer = activity.actor;
  if ( !patients.every(p => healsMax(p) || healsDownedToMax(healer, activity, p)) ) return true;
  for ( const roll of config.rolls ) roll.parts = (roll.parts ?? []).map(part => maximizeDice(part));
  log(`${activity.item?.name}: healing dice at their maximum (${patients.map(p => p.name).join(", ")})`);
  return true;
}

/**
 * §27 : Disciple de la Vie et Guérisseur béni — « un sort lancé par un emplacement qui restitue des points de vie » : 2 + le
 * niveau de l'emplacement (l'activité est celle du sort au niveau lancé). Rend { disciple, healer } (0 si le soigneur n'a pas
 * l'aptitude), ou null hors de ce cas.
 */
export function slotHealBonus(healer, activity) {
  const item = activity?.item;
  // §406 : le niveau de l'emplacement — `system.level` reste celui du sort sur une copie mise à l'échelle (`scaledClone` n'écrit que
  // `flags.dnd5e.scaling`, dnd5e.mjs:35309 ; `@item.level` l'ajoute, dnd5e.mjs:34568).
  const level = spellCastLevel(item);
  if ( !healer || (item?.type !== "spell") || (level < 1) || !["spell", "pact", undefined, ""].includes(item.system.method) ) return null;
  const has = key => healer.items.some(i => contentOf(i).entry?.[key] === true);
  // §433 : le SRD de dnd5e 6.1 fait de Disciple de la vie un enchantement du sort de soin (« 2 + @item.level » sur `healing.bonus`) — un
  // sort qui le porte a déjà son bonus dans la formule : le moteur n'ajoute pas le sien.
  const enchantedBy = enchantmentSourcesOf(item);
  const inFormula = healer.items.some(i => (contentOf(i).entry?.discipleOfLife === true) && enchantedBy.includes(identifierOf(i).id));
  const bonus = { disciple: (has("discipleOfLife") && !inFormula) ? 2 + level : 0, healer: has("blessedHealer") ? 2 + level : 0 };
  return (bonus.disciple || bonus.healer) ? bonus : null;
}

export const deserializeDamages = damages => damages.map(d => ({ ...d, properties: new Set(d.properties ?? []) }));

/** Le temps qu'une zone instantanée reste visible après sa résolution (animations d'autres modules comprises). */
export const TRANSIENT_LINGER_MS = 4000;

/**
 * #453: runs one command on its carrier. A chat-pruning module can delete the card while the resolution is still running; the
 * commands that only read it for the speaker (verdict echo, "is damaged" / "saves against" windows) then stop cleanly — logged, the
 * GM told when a window was lost — instead of throwing, and the resolution ends normally. `cleanup` only needs the id.
 */
function runCommand(command, id, resolution) {
  const carrier = game.messages.get(id);
  if ( !carrier && ["echo", "window"].includes(command.type) ) {
    const lost = (command.type === "window") ? `window "${command.window}"` : `echo on "${command.on}"`;
    log(`the card ${id} is gone, ${lost} skipped (the resolution goes on)`);
    if ( game.user.isGM && ((command.type === "window") || (command.on === "attack")) ) ui.notifications.warn(game.i18n.localize("DND5ECOMBAT.CarteDisparue"));
    return [];
  }
  return COMMANDS[command.type]?.(command, (command.type === "cleanup") ? (carrier ?? { id }) : carrier, resolution);
}

export const dispatcher = createDispatcher({
  read: id => game.messages.get(id)?.getFlag(MODULE_ID, "resolution") ?? null,
  write: (id, resolution) => game.messages.get(id)?.setFlag(MODULE_ID, "resolution", resolution),
  execute: (command, id, resolution) => runCommand(command, id, resolution),
  enqueue,
  coalesce: () => game.settings.get(MODULE_ID, CHAT_LIGHT_SETTING),
  publish: (resolution, event) => {
    if ( resolution.step === STEPS.DONE ) log("action resolved →", resolution.targets.map(t =>
      `${t.name}:${t.save ? ` save ${t.save.success ? "succeeded" : "failed"}${t.save.total === null ? " automatically" : ` (${t.save.total})`}` : ""}`
      + `${t.damage ? ` ${t.damage.applied} HP` : ""}${t.effects.length ? ` ${t.effects.length} effect(s)` : ""}`).join(" ; "));
    // SPEC §5.6 : à chaque étape d'une résolution (verdict, sauvegardes, dégâts, effets…), sur le client qui l'exécute (le MJ actif) :
    // `(resolution, event)` — l'état de la résolution et ce qui l'a fait avancer. Sortie en lecture seule pour les animations, un journal de
    // combat, le connecteur MCP.
    Hooks.callAll(`${MODULE_ID}.resolution`, resolution, event);
  }
});

/* -------------------------------------------- */
/*  Ce que le cœur ne peut pas lire lui-même    */
/* -------------------------------------------- */

/**
 * §518 : cette carte (ou la carte d'utilisation dont elle vient) est-elle passée outre un refus du moteur ? `forcedThrough` (fenêtre de
 * légalité, runtime/turn/turn.mjs) ou `overridden` (raisons portées sur la carte, §408).
 * @param {ChatMessage} message
 */
export function forcedThrough(message) {
  const origin = game.messages.get(message?._source?.system?.origin ?? "") ?? null;
  return [message, origin].some(m => !!m && ((m.getFlag(MODULE_ID, "forcedThrough") === true) || !!m.getFlag(MODULE_ID, "overridden")?.length));
}

/**
 * Complète des cibles avec ce qui dépend des états et de la situation (core/effects/conditions.mjs) :
 * échec d'office à la sauvegarde du plan, coup critique d'office, réaction possible si touchée.
 */
export async function enrich(targets, plan, originUuid, activityUuid=null, attackMode=null, castLevel=null, { forced=false }={}) {
  const activity = activityUuid ? await fromUuid(activityUuid) : null;
  const origin = plan.attack && originUuid ? await fromUuid(originUuid) : null;
  const factors = origin ? readUnitFactors() : null;
  // L'abri se lit sur le canevas : on attend la fin d'un redessin (changement de niveau) plutôt que de
  // juger « sans abri » faute de canevas. S'il ne vient pas, ou s'il montre une autre scène, on le dit.
  if ( origin && isCoverAvailable() && targets.length ) {
    await whenCanvasReady();
    if ( !canJudgeCover(origin.parent) ) {
      log(`cover not evaluated: the GM's canvas ${canvas?.ready ? "shows another scene" : "is not ready"}`);
      ui.notifications.warn(loc("AbriNonEvalue", { scene: origin.parent?.name ?? "" }));
    }
  }
  const out = [];
  // §28 : Façonneur de sorts — les alliés du lanceur (même disposition, lui excepté), dans l'ordre, jusqu'à `plan.sculpt`.
  const caster = activity?.actor ?? null;
  const casterToken = caster?.getActiveTokens?.(false, true)?.[0] ?? null;
  let sculpts = plan.sculpt ?? 0;
  // Arcana lot 9 (F14): the caster itself (`sculptSelf`), and the other wearer of a bonded item (`sculptBonds`), each band spending a use.
  const bonds = [];
  for ( const target of targets ) {
    const token = await fromUuid(target.token);
    const statuses = statusesOf(token);
    // P1 (b) : l'abri corrige la CA avant le verdict — rien n'est posé sur la cible (SPEC §14.1, tranché).
    // §131 : un don de tir (Tireur d'élite, Sniper de sorts) ignore l'abri partiel ou aux trois quarts.
    // §624: a cover condition on the target is the cover (no calculation). dnd5e describes a target carrying Total Cover with no AC
    // (targets-field.mjs:38): its sheet's AC is read back when the condition does not leave it untouchable ("No cover" on top of it,
    // or a forced attack — three-quarters, §518).
    const stated = (origin && token && isCoverAvailable()) ? conditionCoverOf(token) : null;
    const known = (target.ac !== null) && (target.ac !== undefined);
    const cover = (origin && token && (known || stated)) ? coverAgainst(origin, token, activity, attackMode, { forced }) : null;
    const sheetAc = known ? target.ac : (stated ? (token.actor.system?.attributes?.ac?.value ?? null) : null);
    // O8d (§347) : un bonus de CA contre les seules attaques à distance (Bouclier antiprojectiles).
    const shield = (origin && activity && token && isRangedAttack(activity, attackMode)) ? rangedAcBonus(token.actor) : 0;
    const added = coverAcBonus(cover);   // null: total cover
    let ac = target.ac;
    if ( cover ) ac = ((added === null) || !Number.isFinite(sheetAc)) ? null : sheetAc + added;
    if ( shield && (ac !== null) && (ac !== undefined) ) ac += shield;
    // §16.8 : type de créature, règle du contenu, immunité à tous les effets — la cible reste lisible, hors d'atteinte.
    const unaffected = await unaffectedBy(activity, plan, token, { castLevel });
    if ( unaffected ) log(`${target.name}: unaffected by ${activity?.item?.name ?? "the action"} (${unaffected.reason}${unaffected.detail ? `: ${unaffected.detail}` : ""})`);
    out.push({
      ...target,
      ac,
      cover,
      autoFail: plan.save ? autoFailSave(statuses, plan.save.ability) : null,
      defenceless: !!origin && !!token && isAutoCritical(statuses, areAdjacent(origin, token, factors)),
      // §74 : l'attaque et son auteur sont connus ici — une réaction qui en dépend (Parade : « au corps à corps ») est comptée.
      canReact: plan.attack ? await canReactToHit(target.token, { activity, source: origin?.actor ?? null, attackMode }) : false,
      duplicates: plan.attack ? duplicatesAgainst(token?.actor, origin?.actor) : 0,
      // §20 : Esquive totale (Roublard, Moine, monstres) — jugée à l'application (core/engine/action.mjs, `applicationPlan`).
      evasion: !!plan.save && (evades(token?.actor) || (avoids(token?.actor) ? "any" : false)),
      // F2: a success against the magic takes no damage; a failure keeps the ordinary damage (this rule never halves it).
      magicEvasion: !!plan.save && magicEvasionAgainst(token?.actor, activity),
      sculpted: (!!plan.sculptSelf && !!token && !!caster && (token.actor === caster))
        || bondedSpared(plan.sculptBonds, caster, token, bonds)
        || ((sculpts > 0) && !!token && !!casterToken && (token.actor !== caster) && areAllies(token, casterToken)
        && (sculpts-- > 0)),
      // O9a (§354) : « tout coup critique contre vous devient un coup normal » (armure en adamantium portée : propriété `ada` de dnd5e).
      noCrit: !!plan.attack && wearsAdamantine(token?.actor),
      unaffected
    });
  }
  if ( bonds.length ) await spendBonds(caster, bonds);
  return out;
}

/** Arcana lot 9 (F14): the other wearer of a bonded item of the caster — an equipped item of that identifier with a use left. */
function bondedSpared(identifiers, caster, token, bonds) {
  if ( !identifiers?.length || !token?.actor || !caster || (token.actor === caster) ) return false;
  const item = token.actor.items.find(i => identifiers.includes(identifierOf(i).id) && (i.system?.equipped !== false)
    && ((Number(i.system?.uses?.value) || 0) > 0));
  if ( !item ) return false;
  bonds.push(item);
  return true;
}

/** One use spent on each bonded item that spared its wearer, and on the caster's own item of the same identifier. */
async function spendBonds(caster, partners) {
  const spend = item => item.update({ "system.uses.spent": (Number(item.system?.uses?.spent) || 0) + 1 });
  for ( const partner of partners ) {
    const own = caster.items.find(i => identifierOf(i).id === identifierOf(partner).id);
    try { await Promise.all([spend(partner), ...(own ? [spend(own)] : [])]); }
    catch ( err ) { console.warn(`${MODULE_ID} | ${partner.name}: use not spent`, err); }
    log(`${partner.name}: ${partner.actor?.name} spared by ${caster.name}'s area, a use spent on each band`);
  }
}

/**
 * §232, #463: a save that a willing creature may fail without rolling (content `willingFails`: Polymorph, Levitate, Enlarge/Reduce,
 * Otiluke's Resilient Sphere). Failing on purpose is the target's own choice, so each target that is not an enemy of the caster is asked
 * through its own player; through the GM for a creature without a connected player. Willing: the save fails (`autoFail: "willing"`, no
 * roll). No answer: unwilling.
 */
async function askWilling(activity, targets, casterToken) {
  const item = activity?.item;
  const caster = activity?.actor;
  if ( !caster || (contentOf(item).entry?.willingFails !== true) ) return targets;
  const out = [];
  for ( const target of targets ) {
    const token = await fromUuid(target.token);
    const ask = token?.actor && !target.autoFail && !target.unaffected && !(casterToken && areEnemies(casterToken, token));
    if ( !ask ) { out.push(target); continue; }
    const answer = await askChoice(token.actor, { actor: token.actor.uuid, item: item.name, prompt: loc("Consentant.Question", { name: target.name }),
      options: [{ id: "unwilling", label: loc("Consentant.Non") }, { id: "willing", label: loc("Consentant.Oui") }] });
    const willing = answer?.id === "willing";
    if ( willing ) log(`${target.name}: willing — fails the ${item.name} saving throw without a roll`);
    out.push(willing ? { ...target, autoFail: "willing" } : target);
  }
  return out;
}

/** Données d'`open()` du cœur pour un message, ou null s'il n'y a rien à résoudre. */
export async function openingFor(message, usage, extra={}) {
  if ( !usage.plan.attack && !usage.targets.length ) {
    log(usage.area ? "area placed on nobody: nothing to resolve" : "no target designated: left to the card buttons");
    return null;
  }
  const { area, ...data } = usage;
  // Un effet exclusif choisi d'avance par le clic (menu : « Lutte », « Bousculade : à terre »…) : pas de question.
  const choice = game.messages.get(usage.origin ?? message.id)?.getFlag(MODULE_ID, "choice") ?? message.getFlag(MODULE_ID, "choice") ?? null;
  let targets = await enrich(usage.targets, usage.plan, speakerTokenUuid(message), usage.activity, null, castLevelOfMessage(message),
    { forced: forcedThrough(message) });
  // §169 : un rejeu sans sauvegarde (Mur de feu traversé, fin de tour du côté brûlant) — les dégâts pleins, d'office.
  if ( usage.plan.save && message.getFlag(MODULE_ID, "areaTick")?.noSave ) targets = targets.map(t => ({ ...t, autoFail: "noSave" }));
  if ( usage.plan.save ) {
    const activity = fromUuidSync(usage.activity, { strict: false });
    // §402 : le token qui parle d'abord — un PNJ non lié n'a pas de token « actif » par son acteur synthétique.
    targets = await askWilling(activity, targets, fromUuidSync(speakerTokenUuid(message) ?? "", { strict: false })
      ?? activity?.actor?.getActiveTokens?.(false, true)?.[0] ?? null);
    // Résistance supérieure à la magie (`saveAutoSuccessAgainst`) : le porteur réussit d'office contre un sort ou un effet magique.
    targets = targets.map(t => {
      if ( t.autoFail || t.autoSucceed ) return t;
      const bearer = fromUuidSync(t.token, { strict: false })?.actor ?? fromUuidSync(t.actor, { strict: false });
      const trait = autoSaveAgainst(bearer, activity);
      return trait ? { ...t, autoSucceed: `trait:${trait}` } : t;
    });
    // §402 : `saveAutoSuccess` — `types` : ces types de créature réussissent d'office (Pétrification : Créatures artificielles) ;
    // `fighting` : une créature que le lanceur combat aussi (en combat, ennemie : Discours captivant, Faux amis).
    // `sizeAtLeast` : une créature au moins de cette taille (Filet tombant).
    const rule = contentOf(activity?.item).entry?.saveAutoSuccess ?? null;
    // Le token qui parle (un PNJ non lié n'a pas de token « actif » par son acteur synthétique).
    const caster = rule?.fighting ? (fromUuidSync(speakerTokenUuid(message) ?? "", { strict: false })
      ?? activity?.actor?.getActiveTokens?.(false, true)?.[0] ?? null) : null;
    // Un combat commencé (pas forcément celui qu'affiche ce client) où les deux se trouvent, ennemis l'un de l'autre.
    const fighting = token => !!(caster && token && areEnemies(caster, token) && game.combats.some(c => c.started
      && c.combatants.some(k => k.tokenId === token.id) && c.combatants.some(k => k.tokenId === caster.id)));
    // `saveAutoFail` — ces types ratent d'office (Flétrissement : une Plante).
    const failRule = contentOf(activity?.item).entry?.saveAutoFail ?? null;
    if ( rule || failRule ) targets = targets.map(t => {
      if ( t.autoFail ) return t;
      const token = fromUuidSync(t.token, { strict: false });
      const actor = token?.actor ?? fromUuidSync(t.actor, { strict: false });
      const type = actor?.system?.details?.type?.value;
      const failed = typeAutoSave({ fail: failRule?.types }, type);
      if ( failed ) return { ...t, ...failed };
      const own = creatureAutoSuccess(rule, { type, size: actor?.system?.traits?.size });
      if ( own ) return { ...t, autoSucceed: own };
      return (rule && fighting(token)) ? { ...t, autoSucceed: "fighting" } : t;
    });
  }
  return { id: foundry.utils.randomID(), ...data, choice, targets, ...extra };
}

/* -------------------------------------------- */
/*  Annulation, dégâts de l'auteur, reprise     */
/* -------------------------------------------- */

/**
 * Annule ce qu'une résolution a appliqué. `message` est le message qui affiche le bouton : le
 * porteur, ou le message de dégâts qui en redit le résultat. MJ actif uniquement.
 */
export async function undo(message) {
  if ( !isExecutor() ) return;
  const carrier = game.messages.get(message.getFlag(MODULE_ID, "applied")?.carrier) ?? message;
  const resolution = resolutionOn(carrier);
  if ( resolution?.step !== STEPS.DONE ) return;
  const plan = undoPlan(resolution);
  for ( const { actor, restore, failures } of plan.hp ) await restoreHp(actor, restore, { failures });
  await removeEffects(plan.effects);
  await dispatcher.send(carrier.id, { type: "undone" });
  log("resolution cancelled");
}

/**
 * Sur le client de l'AUTEUR de l'action : dès que la résolution passe à une étape qui attend ses
 * dégâts, il les lance. On réagit à un signal, pas à un délai, et chacun lance ses propres dés
 * (SPEC, principe 2). `step` n'est dans le diff que lorsqu'il change : une étape ne relance rien.
 */
function onResolutionFlag(message, changes) {
  const diff = changes.flags?.[MODULE_ID]?.resolution;
  if ( !diff || !("step" in diff) || !message.isAuthor ) return;
  const resolution = resolutionOn(message);
  if ( !resolution || !wantsDamageRoll(resolution) ) return;
  // §90 : une résolution que traverse une fenêtre de réaction repasse par « jets attendus » avant que le premier jet ne soit
  // enregistré — et la question des faveurs au jet (adapter/characters/smite.mjs) le retarde : sans ce garde, un second jet partait (Parade : laissé
  // au plateau ; Riposte : appliqué, sans le dé de la manœuvre). Un jet par résolution ; un échec le libère.
  if ( damageRolling.has(resolution.id) ) return;
  damageRolling.add(resolution.id);
  // §419 : réglage « Dégâts », au clic — l'auteur lance lui-même. §524 : « au clic pour les joueurs » — ce client est celui de l'auteur
  // (`message.isAuthor`) : un joueur clique, le MJ enchaîne.
  // #173 (§556): the author's window is dnd5e's own damage dialog (situational bonus, Critical / Normal, roll mode) — "required" in
  // the click modes; otherwise "offered", shown only on a client that turned "Rolls without dialog" off. Closed or timed out, the roll
  // still goes with the default button (adapter/damage/damage-dialog.mjs): a hit has damage.
  const dialog = damageDialog(damageFlow({ playerAuthor: !game.user.isGM }));
  log(dialog === "required" ? "damage roll: dnd5e's dialog for the author" : "chained damage roll");
  rollDamageFor(message, resolution, isCriticalHit(resolution), mixedCriticalTokens(resolution), { dialog }).catch(err => {
    damageRolling.delete(resolution.id);
    console.error(`${MODULE_ID} | automatic damage roll failed`, err);
    ui.notifications.warn("DND5ECOMBAT.DegatsManuels", { localize: true });
  });
}

/** Les résolutions dont le jet de dégâts enchaîné est parti, sur ce client. */
const damageRolling = new Set();

/**
 * §421 : les jets de dégâts ou de soins qu'une résolution attend d'un auteur qui n'est plus connecté — personne ne les lancera. Lus dans
 * les derniers messages : `{ messageId, userId, userName, actor, actorName, item, heal }`.
 */
export function blockedRolls() {
  const stuck = [];
  for ( const message of game.messages?.contents.slice(-LOOKBACK) ?? [] ) {
    const resolution = resolutionOn(message);
    if ( !resolution || !wantsDamageRoll(resolution) || (message.author?.active !== false) ) continue;
    const activity = message.getAssociatedActivity?.() ?? null;
    stuck.push({ messageId: message.id, userId: message.author?.id ?? null, userName: message.author?.name ?? "",
      actor: activity?.actor?.uuid ?? null, actorName: activity?.actor?.name ?? message.speaker?.alias ?? "",
      item: activity?.item?.name ?? "", heal: !!resolution.plan?.heal });
  }
  return stuck;
}

/**
 * §421 : le MJ actif lance, à la place d'un auteur parti, le jet que sa résolution attend. Ce sont les dés du MJ ; la résolution reprend
 * comme si l'auteur les avait lancés. Rend false si rien n'est dû, si l'auteur est là, ou si le jet est déjà parti.
 * @param {string} messageId  Le message qui porte la résolution.
 */
export async function rollForAbsent(messageId) {
  if ( !isExecutor() ) return false;
  const message = game.messages.get(messageId);
  const resolution = message ? resolutionOn(message) : null;
  if ( !resolution || !wantsDamageRoll(resolution) || (message.author?.active !== false) || damageRolling.has(resolution.id) ) return false;
  damageRolling.add(resolution.id);
  log(`damage roll for ${message.author?.name ?? "an absent author"}, by the GM`);
  try { await rollDamageFor(message, resolution, isCriticalHit(resolution), mixedCriticalTokens(resolution)); return true; }
  catch(err) {
    damageRolling.delete(resolution.id);
    console.error(`${MODULE_ID} | damage roll for an absent author failed`, err);
    return false;
  }
}

/**
 * Après un F5 du MJ : une fenêtre de réaction ouverte n'a plus personne pour l'écouter. La
 * résolution, elle, est écrite : on la referme en rejugeant chaque cible contre sa CA du moment
 * (si le Bouclier a été lancé entre-temps, il compte).
 */
async function resume() {
  for ( const message of game.messages.contents.slice(-LOOKBACK) ) {
    const resolution = resolutionOn(message);
    if ( resolution && pendingAllocation(resolution) ) {
      log("resume: projectile split pending, question asked again");
      const targets = resolution.targets.filter(t => !t.unaffected).map(({ token, name }) => ({ token, name }));
      const [event] = await COMMANDS.askAllocation({ type: "askAllocation", count: resolution.plan.darts, targets }, message, resolution);
      if ( event ) await dispatcher.send(message.id, event);
      continue;
    }
    if ( resolution && pendingChoice(resolution) ) {
      // Un choix d'effet resté sans réponse (F5, joueur parti) : la question est reposée.
      log("resume: effect choice pending, question asked again");
      const command = { type: "askChoice", prompt: resolution.plan.choice.prompt ?? null, options: resolution.plan.choice.options, ...(resolution.plan.choice.roll ? { roll: true } : {}) };
      const [event] = await COMMANDS.askChoice(command, message, resolution);
      if ( event ) await dispatcher.send(message.id, event);
      continue;
    }
    if ( resolution?.step !== STEPS.AWAITING_REACTION ) continue;
    // Issue #32 : une pause de succès à un prix restée ouverte (F5 du MJ) : l'échec reste.
    if ( resolution.pending.some(p => p.kind === "atCost") ) {
      log("resume: success at a cost not offered before the reload, the failure stands");
      await dispatcher.send(message.id, { type: "atCostDecided", accepted: false });
      continue;
    }
    log(`resume: reaction window closed (${resolution.pending.length} pending)`);
    // Des répliques dont les dés n'ont pas été lancés : on les lance.
    const duplicates = resolution.pending.filter(p => p.kind === "duplicates").map(p => p.token);
    if ( duplicates.length ) {
      for ( const event of await COMMANDS.rollDuplicates({ tokens: duplicates }, message, resolution) ) await dispatcher.send(message.id, event);
      continue;
    }
    for ( const { token } of resolution.pending ) {
      const target = resolution.targets.find(t => t.token === token);
      const ac = await currentAc(token, { sheet: target?.cover?.manual === true }) + (coverAcBonus(target?.cover) ?? 0);   // l'abri du verdict reste acquis
      const before = target?.ac;
      await dispatcher.send(message.id, { type: "reactionResolved", token, ac, used: (ac !== before) ? game.i18n.localize("DND5ECOMBAT.ReactionReprise") : null });
    }
  }
}

/* -------------------------------------------- */

/** Les messages de jet du système qui font avancer une résolution. */
const MESSAGE_HANDLERS = Object.freeze({
  usage: onUsageMessage, attack: onAttackMessage, damage: onDamageMessage, healing: onDamageMessage, save: onSaveMessage
});

export function registerEngine() {
  game.settings.register(MODULE_ID, CHAT_LIGHT_SETTING, {
    name: `DND5ECOMBAT.Reglage.${CHAT_LIGHT_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${CHAT_LIGHT_SETTING}.Aide`,
    scope: "world", config: true, type: Boolean, default: true
  });
  CONFIG.queries[TARGETS_QUERY] = handleTargetsQuery;
  CONFIG.queries[SAVE_QUERY] = handleSaveQuery;
  CONFIG.queries[CHOICE_QUERY] = handleChoiceQuery;   // sur tous les clients : c'est l'auteur qui répond
  CONFIG.queries[ALLOCATION_QUERY] = handleAllocationQuery;
  // §401 : « créatures de votre choix » dans une zone — c'est le lanceur qui répond.
  registerZoneChoiceSetting();
  CONFIG.queries[ZONE_CHOICE_QUERY] = handleZoneChoiceQuery;
  route("updateChatMessage", onResolutionFlag, { label: "chained damage roll" });
  route("dnd5e.preRollDamageV2", onPreRollHealing, { cancellable: true, label: "healing dice at their maximum" });
  // Une résolution qui échoue ne doit jamais bloquer le jeu : les boutons et plateaux du système restent utilisables.
  const failure = { executor: true, notify: "DND5ECOMBAT.ResolutionInterrompue" };
  route("createRegion", onRegionCreated, { ...failure, label: "area resolution interrupted" });
  route("createChatMessage", message => MESSAGE_HANDLERS[message.type]?.(message), { ...failure, label: "resolution interrupted" });
  route("ready", resume, { executor: true, label: "resuming pending resolutions" });
}
