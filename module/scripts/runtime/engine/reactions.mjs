import { MODULE_ID } from "../../constants.mjs";
import { actsFor, needsCheck } from "../../core/engine/requests.mjs";
import { opportunityAttackers, opportunityMisses, entersAt, isCarried, reachStrikers } from "../../core/engine/reaction.mjs";
import { alertGM } from "../table/gm-alert.mjs";
import {
  REACTION_QUERY, handleReactionQuery, setReactionApproach, reactionOptions, reactionState, meleeAttacksOf, reactiveStrikesOf, approachReactionsOf, reactiveSpellsOf, askReaction, currentAc, opportunityBlocked
} from "../../adapter/engine/reactions.mjs";
import { combatantFor, readBudget, distanceBetween, positionOf as position, turnKeyAt } from "../../adapter/turn/turn.mjs";
import { readUnitFactors, lengthIn } from "../../adapter/movement/units.mjs";
import { followBlockerOf } from "../../adapter/movement/follow.mjs";
import { hasLineOfEffect } from "../../adapter/attack/cover.mjs";
import { coverAcBonus } from "../../core/attack/cover.mjs";
import { canSee } from "../../adapter/vision/vision.mjs";
import { victimsOf } from "../../adapter/attack/grapple.mjs";
import { pilotOf } from "../../adapter/summons/pilot.mjs";
import { avoidsOpportunity } from "../../adapter/attack/opportunity.mjs";
import { current } from "../../core/engine/action.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { originItemOf, tokenOf, comesFromItemEffect } from "../../adapter/engine/facts.mjs";
import { duplicatesAgainst } from "../../adapter/spells/duplicates.mjs";
import { announce, matching, playSilentReactions } from "./triggers.mjs";
import { route } from "../router.mjs";
import { log, loc, sleep, notice, say } from "../shared.mjs";
import { setSaveReactions } from "../../adapter/rolls/saves.mjs";
import { levelAtLeast } from "./levels.mjs";
import { reactionApproach, withdrawFrom, weaponAttacks, reachCells, gapCells } from "./actions.mjs";
import { missHolds, deflectTargets } from "../../core/attack/deflect.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { poolsOf } from "../../adapter/damage/absorb.mjs";
import { takeReactionDamage, noteReactionAttack } from "../../adapter/engine/marks.mjs";
import { areEnemies, areSworn, sideOf } from "../../adapter/table/factions.mjs";
import { readyPlanOf, readyTriggered } from "../../core/turn/ready.mjs";
import { readyOption } from "../../adapter/turn/ready.mjs";
import { samePlane } from "../../adapter/vision/plane.mjs";
import { offerCombatInspirationDefense, hasCombatInspiration } from "../../adapter/characters/inspiration.mjs";
import { targetDescriptorsOf } from "../../adapter/areas/pick-targets.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { resaveChosen } from "../rolls/resave-choice.mjs";
import { forceReroll } from "../attack/forced-reroll.mjs";
import { settledResolution } from "../../adapter/engine/messages.mjs";
import { areaShapeOf, sparedFromArea } from "../../core/areas/area-shield.mjs";
import { ownReactionSettlesFirst, targetWindowContext } from "../../core/engine/triggers.mjs";
import { inspireAlly } from "./inspire-ally.mjs";
import { turnResistanceChanges } from "../../core/damage/turn-resistance.mjs";
import { attackDamageTypes } from "../../adapter/characters/smite.mjs";
import { reduceParts, hurtsWith } from "../../core/summons/summon-source.mjs";
import { ownDamageOptions, grantTypedResistance } from "../damage/typed-resistance.mjs";
import { spendReactionOf } from "../turn/turn.mjs";
import { caughtAround } from "../areas/bursts.mjs";
import { burstCaught, explosionRadius, explosionScaling } from "../../core/areas/burst.mjs";
import { explodeAround } from "../../adapter/areas/areas.mjs";

/** §134 : Rapide — le nom de l'item qui donne le Désavantage aux attaques d'opportunité contre cet acteur, ou null. */
export function hamperedBy(actor) {
  return Array.from(actor?.items ?? []).find(i => {
    const rule = contentOf(i).entry?.opportunityDisadvantage;
    if ( rule === true ) return true;
    // O9g (§362) : Bottes de rapidité — tant que l'effet « talons claqués » posé par l'activité de l'item est sur le porteur.
    return !!rule?.whileEffect && (actor.effects ?? []).some(e => !e.disabled && (originItemOf(e) === i) && comesFromItemEffect(e, rule.whileEffect));
  })?.name ?? null;
}

/** Les réactions qu'un acteur peut proposer dans une fenêtre, d'après le registre. `publish` : le moment a vraiment lieu. */
function reactionsOf(actor, window, context={}, { publish=false }={}) {
  const full = { actor, ...context };
  if ( publish ) announce(window, full);
  return reactionOptions(actor, window, matching(window, full));
}

/** Cette créature a-t-elle de quoi réagir si elle est touchée ? Consulté avant d'ouvrir une fenêtre : sans candidat, aucune attente. */
export async function canReactToHit(tokenUuid, { activity=null, source=null, attackMode=null }={}) {
  const token = await fromUuid(tokenUuid);
  const actor = token?.actor;
  // §74 : avec l'attaque quand on la connaît — sans elle, une condition sur l'attaque (« au corps à corps ») ne tenait jamais, et la
  // fenêtre ne s'ouvrait pas (Parade du Monster Manual, vu le 2026-10-04).
  const context = activity ? { activity, source, target: actor, targetToken: token, attackMode } : {};
  // §133 : les gardiens avec l'attaquant — sans lui, une condition sur sa position (Sentinelle : « une créature à 1,50 m de vous ») ne
  // tenait jamais, et la fenêtre ne s'ouvrait pas quand la cible n'avait elle-même aucune réaction.
  // Relevé des trous : l'Inspiration de combat d'un barde de la vaillance (adapter/characters/inspiration.mjs) ouvre aussi la fenêtre.
  return !!actor && ((reactionsOf(actor, "isHit", context).length > 0) || (guardiansOf(token, tokenOf(source), activity).length > 0)
    || hasCombatInspiration(actor));
}

/**
 * §19.9 : qui peut réagir pour une AUTRE créature touchée (Sentinelle au seuil de la mort : soi-même, ou une créature En sang
 * visible à 18 m au plus). Parmi les créatures de la scène, vivantes, qui ne lui sont pas hostiles, autres que l'attaquant.
 * @returns {Array<{token: TokenDocument, options: object[]}>}
 */
function guardiansOf(hitToken, attackerToken, activity, { publish=false, resolution=null }={}) {
  const target = hitToken?.actor;
  if ( !target || !hitToken.parent ) return [];
  const out = [];
  for ( const other of hitToken.parent.tokens ) {
    const actor = other.actor;
    if ( !actor || (other === hitToken) || (other === attackerToken) || isObjectToken(other) ) continue;
    if ( areEnemies(other, hitToken) || ((actor.system.attributes?.hp?.value ?? 0) <= 0) ) continue;
    const options = reactionsOf(actor, "allyIsHit", { source: attackerToken?.actor ?? null, target, activity, resolution,
      self: actor, selfToken: other, sourceToken: attackerToken, targetToken: hitToken }, { publish });
    if ( options.length ) out.push({ token: other, options });
  }
  return out;
}

/** C12-f : la sauvegarde de la réaction ratée par l'attaquant, sous une règle `retort` de son item — la riposte est notée sur le porteur. */
async function noteRetort(actor, resolution, messageId, source) {
  const message = game.messages.get(messageId);
  const item = message?.getAssociatedActivity?.()?.item;
  const rule = item ? contentOf(item).entry?.retort : null;
  if ( !rule ) return;
  // La résolution de la réaction peut être rendue avant que la sauvegarde soit jetée : on attend son résultat (10 s au plus).
  const saves = () => (game.messages.get(messageId)?.getFlag(MODULE_ID, "resolution")?.targets ?? []).filter(t => typeof t.save?.success === "boolean");
  for ( let n = 0; (n < 40) && !saves().length; n++ ) await sleep(250);
  if ( !saves().length ) { log(`${item.name}: the attacker's saving throw was not read, no damage back`); return; }
  const failed = saves().some(t => t.save.success === false);
  if ( !failed ) { log(`${item.name}: the attacker made its saving throw, no damage back`); return; }
  await actor.setFlag(MODULE_ID, "retort", { resolution: resolution.id, source: tokenOf(source)?.uuid ?? null, type: rule.damageType, item: item.name });
  log(`${item.name}: the attacker failed its saving throw, it will take the damage ${actor.name} takes`);
}

/**
 * Étape `resist` : un effet sur le réacteur, qui lui donne la Résistance aux types de dégâts du coup qu'il vient de recevoir « et à
 * tout autre dégât du même type jusqu'à la fin du tour en cours » — retiré au changement de tour (drapeau `untilTurnChange`,
 * runtime/characters/feats.mjs). Posé pendant la fenêtre « touché », donc avant le jet de dégâts : dnd5e l'applique de lui-même.
 */
async function grantTurnResistance(actor, activity, answer) {
  const traits = actor.system?.traits ?? {};
  const changes = turnResistanceChanges(attackDamageTypes(activity),
    { resisted: traits.dr?.value ?? [], immune: traits.di?.value ?? [] });
  if ( !changes.length ) return;
  const item = answer.used ? (await fromUuid(answer.used))?.item : null;
  await actor.createEmbeddedDocuments("ActiveEffect", [{ name: answer.name, img: item?.img ?? "icons/svg/shield.svg",
    origin: item?.uuid ?? null, transfer: false, disabled: false, system: { changes },
    flags: { [MODULE_ID]: { untilTurnChange: true } } }]);
  log(`${actor.name}: ${answer.name}, Resistance to ${changes.map(c => c.value).join(", ")} until the end of this turn`);
}

/**
 * Commande `askReactions` de la machine d'action, fenêtre « touché » : chaque cible touchée qui a
 * de quoi réagir (Bouclier) est consultée, l'une après l'autre. La résolution est déjà écrite
 * (étape `awaitingReaction`) : on peut attendre. Si elle réagit, on laisse SA propre action se
 * résoudre (ses effets sur elle-même sont le plan de son message d'utilisation), puis on lit sa
 * nouvelle CA ; c'est le cœur qui rejuge.
 * @param {object} resolution
 * @param {string[]} tokens
 * @param {(carrierId: string) => Promise} drained  Attend la fin de la résolution d'un autre porteur.
 * @returns {Promise<object[]>}  Un évènement `reactionResolved` par cible consultée.
 */
export async function askHitReactions(resolution, tokens, drained, { auto=null }={}) {
  const events = [];
  const source = await fromUuid(resolution.source ?? "");
  const attacker = source?.name ?? "";
  const activity = await fromUuid(resolution.activity ?? "");
  for ( const tokenUuid of tokens ) {
    const target = resolution.targets.find(t => t.token === tokenUuid);
    const actor = (await fromUuid(tokenUuid))?.actor;
    // `auto` (scénarios : `autoReact` de l'attaque) : "none" = personne ne réagit ; "first" = la première réaction, sans fenêtre.
    const options = (actor && (auto !== "none")) ? reactionsOf(actor, "isHit", { source, target: actor, activity, resolution }, { publish: true }) : [];
    let answer = null;
    let reactor = actor;   // §489 : celui qui a réagi (la cible, ou l'allié qui l'a fait pour elle)
    if ( options.length ) {
      log(`${target?.name} is hit: reaction window (${options.map(o => o.name).join(", ")})`);
      answer = await askReaction(actor, {
        actor: actor.uuid,
        prompt: { key: "ReactionTouche", data: { attacker, total: resolution.attack.roll.total } },
        options,
        // §29 : une réaction qui vise l'attaquant (Défenses envoûtantes : sa sauvegarde de Sagesse).
        target: options.some(o => o.targetSource) ? (tokenOf(source)?.uuid ?? null) : null,
        auto: auto === "first"
      });
    }
    if ( answer?.message ) await drained(answer.message);
    // C12-f : Défenses envoûtantes (`retort`) — l'attaquant qui a raté la sauvegarde de la réaction subira, à l'application, des dégâts égaux
    // à ceux que le porteur aura subis (après la moitié) : noté sur le porteur pour cette résolution (runtime/engine/engine-commands.mjs).
    if ( answer?.message && actor ) await noteRetort(actor, resolution, answer.message, source);
    // Arcana family 4: Instinctive Charm (`miss.ifSourceFails`) — the attack misses only if the attacker failed the reaction's save.
    if ( answer?.miss && answer.missIfSourceFails ) answer = await sourceFailedSave(answer, source, target);
    // §19.9 : si elle n'a pas elle-même réduit les dégâts, un allié peut le faire pour elle (Sentinelle au seuil de la mort) —
    // le premier qui accepte ; sa réaction, ses utilisations.
    if ( !answer?.halve && !answer?.reduce && (auto !== "none") ) {
      const hitToken = await fromUuid(tokenUuid);
      const attackerToken = tokenOf(source);
      for ( const guardian of guardiansOf(hitToken, attackerToken, activity, { publish: true, resolution }) ) {
        log(`${target?.name} is hit: ${guardian.token.name} can react for them (${guardian.options.map(o => o.name).join(", ")})`);
        const help = await askReaction(guardian.token.actor, {
          actor: guardian.token.actor.uuid,
          prompt: { key: "ReactionAllieTouche", data: { name: target?.name ?? "", attacker, total: resolution.attack.roll.total } },
          options: guardian.options,
          // §133 : une riposte contre l'attaquant (Sentinelle) vise la source ; sinon la créature touchée (Sentinelle au seuil de la mort).
          target: guardian.options.some(o => o.targetSource) ? (attackerToken?.uuid ?? tokenUuid) : tokenUuid,
          auto: auto === "first"
        });
        if ( help?.message ) await drained(help.message);
        // §301 : ou réduit (Interception, Champ protecteur).
        if ( !help?.halve && !help?.penalty && !help?.reduce && !help?.reroll ) continue;
        answer = help;
        reactor = guardian.token.actor;
        break;
      }
    }
    // Relevé des trous : Inspiration de combat, Défense — si rien d'autre n'a réagi, le dé du barde de la vaillance ajouté à la CA.
    const inspired = (!answer && (auto !== "none")) ? await offerCombatInspirationDefense(actor, { total: resolution.attack?.roll?.total,
      ac: await currentAc(tokenUuid, { sheet: target?.cover?.manual === true }) + (coverAcBonus(target?.cover) ?? 0), critical: target?.critical === true, auto: auto === "first" }) : 0;
    if ( inspired ) { answer = { name: game.i18n.localize("DND5ECOMBAT.Inspiration.Nom"), penalty: inspired }; log(`${target?.name}: Combat Inspiration, +${inspired} AC`); }
    // §33 : Mots cinglants — le dé retiré au jet vaut autant de CA pour ce rejugement.
    const ac = await currentAc(tokenUuid, { sheet: target?.cover?.manual === true }) + (coverAcBonus(target?.cover) ?? 0) + (Number(answer?.penalty) || 0);   // l'abri du verdict reste acquis
    if ( answer?.penalty ) log(`${target?.name}: ${answer.name}, -${answer.penalty} to the attack roll`);
    // §19.6 : Parade — +5 à la CA contre UNE seule attaque : la CA relue, les effets de l'item tombent (`forOneAttack`).
    if ( answer?.used ) await dropOneAttackEffects(actor, answer.used);
    if ( answer ) log(`${target?.name} reacts (${answer.name}): AC ${target?.ac} -> ${ac}`);
    if ( answer?.halve ) log(`${target?.name}: ${answer.name}, the attack's damage is halved`);
    // Défense supérieure du chasseur : la Résistance aux types de ce coup, posée avant les dégâts, jusqu'au changement de tour.
    if ( answer?.resist && actor ) await grantTurnResistance(actor, activity, answer);
    // §19 : les répliques que la réaction a pu créer (Ombres spectrales) comptent pour ce coup.
    const duplicates = answer ? duplicatesAgainst(actor, source) : null;
    if ( answer?.uncrit && target?.critical ) log(`${target?.name}: ${answer.name}, the Critical Hit becomes a normal hit`);
    if ( answer?.reduce ) log(`${target?.name}: ${answer.name}, the attack's damage is reduced by ${answer.reduce}`);
    if ( answer?.miss ) log(`${target?.name}: ${answer.name}, the attack automatically misses`);
    // §489 : Parade d'un monstre — l'attaquant relance son jet et garde le nouveau ; le cœur rejuge ce coup avec lui.
    const roll = (answer?.reroll && !answer?.miss) ? await forceReroll(resolution, target, reactor, answer.name, ac, { keep: answer.rerollKeep ?? null }) : null;
    // Arcana family 4: Instinctive Charm (`deflect`) — the attack made to miss lands on another creature; after this verdict, not waited.
    if ( answer?.miss && answer.deflect ) {
      const reactorToken = await fromUuid(tokenUuid);
      deflectAttack(activity, tokenOf(source), reactorToken, naturalOf(resolution), answer.name)
        .catch(err => console.error(`${MODULE_ID} | deflected attack not played`, err));
    }
    events.push({ type: "reactionResolved", token: tokenUuid, used: answer?.name ?? null, ac, halve: answer?.halve === true,
      miss: answer?.miss === true,
      reduce: Number(answer?.reduce) || 0,
      uncrit: answer?.uncrit === true, duplicates, ...(roll ? { roll } : {}) });
  }
  return events;
}

/**
 * §38 : fenêtre « un allié va subir des dégâts » (Égide projetée) — avant l'application, pour une créature qui va perdre des PV : les
 * créatures de la scène qui ne lui sont pas hostiles, autres qu'elle et que l'auteur, vivantes, dont la réserve (`absorb`) est créée et
 * non vide, et dont une réaction absorbe. Le premier qui accepte l'emporte : l'uuid de l'item de sa réserve, que l'application passe à
 * dnd5e (adapter/damage/absorb.mjs). MJ actif ; `auto` : l'outil de scénario `autoReact`.
 * @returns {Promise<{item: string, reactor: string}|null>}
 */
export async function askDamageGuardians(targetUuid, sourceUuid, activity, { auto=null }={}) {
  if ( auto === "none" ) return null;
  const hurtToken = await fromUuid(targetUuid ?? "");
  const target = hurtToken?.actor;
  if ( !target || !hurtToken.parent ) return null;
  const attacker = sourceUuid ? await fromUuid(sourceUuid) : null;
  for ( const other of hurtToken.parent.tokens ) {
    const actor = other.actor;
    if ( !actor || (other === hurtToken) || (other === attacker) || isObjectToken(other) ) continue;
    if ( areEnemies(other, hurtToken) || ((actor.system.attributes?.hp?.value ?? 0) <= 0) ) continue;
    const pool = poolsOf(actor).find(p => p.pool > 0);   // d'abord le moins cher : sans égide pleine, pas d'absorption
    // §78 : une Interposition ne demande pas de réserve.
    // F8 (B1): a silent declaration (Reassert Honor) plays first, with no window, on the creature that dealt the damage.
    const all = reactionsOf(actor, "allyIsDamaged", { source: attacker?.actor ?? null, target, activity, self: actor, selfToken: other,
      sourceToken: attacker, targetToken: hurtToken }, { publish: true });
    await playSilentReactions(actor, all, { promptKey: "ReactionAllieBlesse", sourceName: attacker?.name ?? "", what: "seeing an ally damaged", target: sourceUuid ?? null });
    const options = all.filter(o => !o.silent && ((o.absorb && pool) || o.interpose));
    if ( !options.length ) continue;
    log(`${hurtToken.name} is about to take damage: ${other.name} can react (${options.map(o => o.name).join(", ")}${pool ? `, pool ${pool.pool}` : ""})`);
    const answer = await askReaction(actor, {
      actor: actor.uuid,
      prompt: { key: "ReactionAllieBlesse", data: { name: hurtToken.name, attacker: attacker?.name ?? "" } },
      options,
      target: targetUuid,
      auto: auto === "first"
    });
    if ( answer?.absorb && pool ) return { item: pool.item.uuid, reactor: other.name };
    if ( answer?.interpose ) return { interpose: other.uuid, reactor: other.name };
  }
  return null;
}

/**
 * Arcana lot 9 (6b): the `takesDamage` window — before the engine applies damage to a creature, the creature itself may react to reduce
 * it (Heat Tolerant: 1d4 + level, from an effect it carries): the first accepted reduction comes off the parts of the declared types, before
 * resistances; one rolled without an activity spends the Reaction here. F8: or a typed Resistance placed before the damage lands. Active GM; `auto`: `autoReact`.
 * @param {Array<{type: string, value: number}>} rolled  The damage parts about to be applied.
 * @returns {Promise<{rolled: object[], reduced: number, by: string}|null>}  null: no reaction.
 */
export async function askOwnDamageReactions(targetUuid, sourceUuid, activity, rolled, { auto=null }={}) {
  if ( auto === "none" ) return null;
  const hurtToken = await fromUuid(targetUuid ?? "");
  const target = hurtToken?.actor;
  if ( !target || ((target.system.attributes?.hp?.value ?? 0) <= 0) || !hurtsWith(rolled, null) ) return null;
  const author = sourceUuid ? await fromUuid(sourceUuid) : null;
  const options = ownDamageOptions(reactionsOf(target, "takesDamage", { source: author?.actor ?? activity?.actor ?? null, target, activity, self: target,
    selfToken: hurtToken, sourceToken: author, targetToken: hurtToken }, { publish: true }), rolled, target);
  if ( !options.length ) return null;
  const types = [...new Set(rolled.filter(p => (Number(p.value) || 0) > 0).map(p => p.type))];
  const damage = rolled.reduce((sum, p) => sum + (["healing", "temphp"].includes(p.type) ? 0 : (Number(p.value) || 0)), 0);
  log(`${hurtToken.name} is about to take ${damage} damage (${types.join(", ")}): reaction window (${options.map(o => o.name).join(", ")})`);
  const answer = await askReaction(target, {
    actor: target.uuid,
    prompt: { key: "ReactionSubirDegats", data: { damage, types: types.map(t => CONFIG.DND5E?.damageTypes?.[t]?.label ?? t).join(", ") } },
    options,
    target: author?.uuid ?? null,
    auto: auto === "first"
  });
  if ( answer?.resistEffect ) return grantTypedResistance(hurtToken, answer, rolled, options);   // F8: a typed Resistance, before the damage lands
  if ( !answer?.reduce ) return null;
  if ( answer.formulaOnly && !answer.free ) await spendReactionOf(target, answer.name);
  const { parts, reduced } = reduceParts(rolled, answer.reduceTypes ?? null, answer.reduce);
  log(`${hurtToken.name} reacts (${answer.name}): damage reduced by ${reduced}`);
  notice(hurtToken, { key: "Retour.Reduit", data: { item: answer.name ?? "", n: reduced } }, "gain", { all: true, action: "reduce", outcome: "success" });
  return { rolled: parts, reduced, by: answer.name ?? "" };
}

/**
 * §493 (B13) : fenêtre « prise dans une zone » (`inArea`, Bouclier d'insectes) — avant l'application, pour une créature qui va perdre des
 * PV par l'activité à zone (`activity.areaShape`) d'une AUTRE créature. La créature elle-même réagit (une fois, vivante) ; une réaction
 * `cancelForSelf` l'épargne seule : d'office, ou (`ifSourceFails`) quand l'auteur rate la sauvegarde que la réaction lui impose — la
 * résolution de la réaction est attendue, comme celle du Contresort (runtime/engine/gates.mjs). La carte de chat dit l'issue à tous ; un
 * retour flottant et un son l'accompagnent. MJ actif ; `auto` : l'outil de scénario `autoReact`.
 * @returns {Promise<{spared: boolean, by: string}|null>}  null : pas de réaction.
 */
export async function askAreaReactions(targetUuid, sourceUuid, activity, { auto=null }={}) {
  if ( (auto === "none") || !areaShapeOf(activity) ) return null;
  const caught = await fromUuid(targetUuid ?? "");
  const target = caught?.actor;
  if ( !target || ((target.system.attributes?.hp?.value ?? 0) <= 0) ) return null;
  const author = sourceUuid ? await fromUuid(sourceUuid) : null;
  const authorActor = author?.actor ?? activity?.actor ?? null;
  if ( !authorActor || (authorActor === target) ) return null;
  const options = reactionsOf(target, "inArea", { source: authorActor, target, activity, self: target, selfToken: caught,
    sourceToken: author, targetToken: caught }, { publish: true }).filter(o => o.cancelForSelf);
  if ( !options.length ) return null;
  const spell = activity?.item?.name ?? "";
  log(`${caught.name} is caught in ${authorActor.name}'s ${spell}: reaction window (${options.map(o => o.name).join(", ")})`);
  const answer = await askReaction(target, {
    actor: target.uuid,
    prompt: { key: "ReactionZone", data: { caster: author?.name ?? authorActor.name, spell } },
    options,
    target: author?.uuid ?? null,
    auto: auto === "first"
  });
  if ( !answer?.cancelForSelf ) return null;
  const ifSourceFails = answer.cancelForSelf.ifSourceFails === true;
  let sourceSave = null;
  if ( ifSourceFails ) {
    const reaction = answer.message ? await settledResolution(answer.message) : null;
    const entry = reaction?.targets?.find(t => t.token === author?.uuid) ?? reaction?.targets?.[0] ?? null;
    sourceSave = entry?.save ?? null;
  }
  const spared = sparedFromArea({ taken: true, ifSourceFails, sourceSave });
  const data = { name: caught.name, item: answer.name ?? "", caster: author?.name ?? authorActor.name, spell,
    total: sourceSave?.total ?? "—", dc: (await fromUuid(answer.used ?? ""))?.save?.dc?.value ?? "—" };
  log(`${caught.name} reacts (${answer.name}): ${ifSourceFails ? `${data.caster}'s saving throw ${data.total} vs DC ${data.dc} -> ` : ""}`
    + `${spared ? "no damage from the area" : "the area deals its damage"}`);
  await say({ token: caught }, loc(spared ? (ifSourceFails ? "ZoneEpargneSauvegarde" : "ZoneEpargne") : "ZoneSubie", data), {
    areaShield: { item: answer.name ?? null, reactor: caught.uuid, source: author?.uuid ?? null, activity: activity?.uuid ?? null,
      reaction: answer.message ?? null, ifSourceFails, save: sourceSave ? { total: sourceSave.total ?? null, success: sourceSave.success ?? null } : null, spared }
  });
  notice(caught, spared ? { key: "Retour.ZoneEpargne", data: { item: answer.name ?? "" } } : { key: "Retour.ZoneSubie", data: { item: answer.name ?? "" } },
    spared ? "gain" : "refused", { all: true, action: "areaShield", outcome: spared ? "success" : "failure" });
  return { spared, by: answer.name ?? "" };
}

/**
 * §301 : fenêtres de chute, avant l'application des dégâts (carte de chute de dnd5e, runtime/movement/climb.mjs) — d'abord la créature qui tombe
 * (`falls` : Chute ralentie réduit les dégâts du jet de son activité), puis les créatures de la scène qui ne lui sont pas hostiles, autres
 * qu'elle, vivantes (`allyFalls` : Feuille morte, qui les annule). La première qui annule l'emporte ; les réductions s'ajoutent.
 * MJ actif.
 * @returns {Promise<{reduce: number, cancel: boolean, by: string[]}>}
 */
export async function askFallReactions(fallToken, damage) {
  const out = { reduce: 0, cancel: false, by: [] };
  const target = fallToken?.actor;
  if ( !target || !fallToken.parent || !(damage > 0) ) return out;
  const asked = async (actor, window, context, prompt) => {
    const options = reactionsOf(actor, window, context, { publish: true });
    if ( !options.length ) return null;
    log(`${fallToken.name} is about to take ${damage} falling damage: ${actor.name} can react (${options.map(o => o.name).join(", ")})`);
    return askReaction(actor, { actor: actor.uuid, prompt, options, target: fallToken.uuid });
  };
  const own = await asked(target, "falls", { target, self: target, selfToken: fallToken, targetToken: fallToken },
    { key: "ReactionChute", data: { damage } });
  if ( own?.cancel ) return { ...out, cancel: true, by: [own.name] };
  if ( own?.reduce ) { out.reduce += Number(own.reduce) || 0; out.by.push(own.name); }
  for ( const other of fallToken.parent.tokens ) {
    const actor = other.actor;
    if ( !actor || (other === fallToken) || isObjectToken(other) || areEnemies(other, fallToken) ) continue;
    if ( (actor.system.attributes?.hp?.value ?? 0) <= 0 ) continue;
    const help = await asked(actor, "allyFalls", { target, self: actor, selfToken: other, targetToken: fallToken },
      { key: "ReactionAllieChute", data: { name: fallToken.name, damage } });
    if ( help?.cancel ) return { ...out, cancel: true, by: [...out.by, help.name] };
    if ( help?.reduce ) { out.reduce += Number(help.reduce) || 0; out.by.push(help.name); }
  }
  return out;
}

/**
 * Fenêtre « blessé » : sans incidence sur la résolution en cours, donc sans attente. La réaction
 * choisie (Représailles infernales) vise l'auteur des dégâts et suit son propre cours.
 * @param {string[]} tokenUuids  Cibles qui viennent de perdre des PV.
 * @param {string|null} sourceToken
 * @param {string} sourceName
 * @param {{activity?: string|null, damageTypes?: string[], auto?: string|null}} [hurt]  Ce qui a blessé : uuid de l'activité,
 *   types de dégâts ; `auto` : l'outil de scénario `autoReact` de l'utilisation, comme pour la fenêtre « touché ».
 */
export function windowIsDamaged(tokenUuids, sourceToken, sourceName, { activity=null, damageTypes=[], auto=null }={}) {
  fireTargetWindow("isDamaged", tokenUuids, sourceToken, sourceName,
    { activity, auto, extra: { damageTypes }, promptKey: "ReactionBlesse", what: "damaged" });
}

/**
 * Une fenêtre ouverte à chaque cible d'un coup (« blessé », « raté ») : sans attente, chacune de son côté ; une créature à 0 PV ne
 * réagit pas. `extra` : ce que la fenêtre ajoute aux faits (les types de dégâts) ; `what` : le mot du journal.
 */
export function fireTargetWindow(window, tokenUuids, sourceToken, sourceName, { activity=null, auto=null, extra={}, promptKey, what, hostile=false }) {
  if ( auto === "none" ) return;
  for ( const uuid of tokenUuids ) (async () => {
    const tokenDocument = await fromUuid(uuid);
    const actor = tokenDocument?.actor;
    if ( !actor || ((actor.system.attributes?.hp?.value ?? 0) <= 0) ) return;
    const attackerToken = await fromUuid(sourceToken ?? "");
    // §487 : `hostile` — seulement contre une autre créature qui lui est hostile (la sauvegarde imposée par un allié n'ouvre rien).
    if ( hostile && (!attackerToken || (attackerToken === tokenDocument) || !areEnemies(tokenDocument, attackerToken)) ) return;
    const used = activity ? await fromUuid(activity) : null;
    const options = await playSilentReactions(actor, reactionsOf(actor, window, targetWindowContext({ actor, token: tokenDocument, source: attackerToken?.actor ?? null,
      sourceToken: attackerToken, activity: used, extra }), { publish: true }), { promptKey, sourceName, what });
    if ( !options.length ) return;
    log(`${actor.name} is ${what}: reaction window (${options.map(o => o.name).join(", ")})`);
    const answer = await askReaction(actor, {
      actor: actor.uuid,
      prompt: { key: promptKey, data: { attacker: sourceName } },
      options,
      target: options.some(o => o.targetSource) ? sourceToken : null,
      auto: auto === "first"
    });
    if ( answer?.redirect ) await redirectAttack(used, attackerToken, tokenDocument);
    if ( answer?.retarget ) await retargetAttack(used, tokenDocument, attackerToken, answer.retarget);
    // Arcana family 4: Masterful Shots — a move away from the attacker without Opportunity Attacks, then a weapon attack against it.
    if ( answer?.withdraw ) await withdrawAfterReaction(tokenDocument, attackerToken, answer.withdraw, answer.name);
    if ( answer?.strike ) await strikeSource(tokenDocument, attackerToken, answer.strike, answer.name);
    if ( answer?.inspire ) await inspireAlly(tokenDocument, answer.inspire, answer.name);
    // Arcana lot 9 (6c): Death's Master — the source explodes; an explosion with nothing used first spends the Reaction unless free.
    if ( answer?.explode ) {
      if ( answer.formulaOnly && !answer.free ) await spendReactionOf(tokenDocument, answer.name);
      await explodeSource(answer.explode, tokenDocument, attackerToken, answer.name);
    }
  })().catch(err => console.error(`${MODULE_ID} | "${what}" window interrupted`, err));
}

/**
 * Arcana lot 9 (6c, `explode`): the creature that dropped explodes — the reactor's activity on every creature within its template's
 * radius of it (not it), dice scaled by the Hit Point Dice it had left (core/areas/burst.mjs). Every client sees and hears it.
 */
async function explodeSource(activityUuid, reactor, origin, name) {
  const activity = await fromUuid(activityUuid);
  if ( !activity?.item || !origin?.parent || !reactor ) return;
  const reach = explosionRadius(activity.target?.template);
  if ( !reach ) { log(`${name}: ${activity.name || activity.item.name} has no template radius, no explosion`); return; }
  const caught = burstCaught(caughtAround(origin, reach), origin, { excludesOrigin: true });
  const hitDice = Number(origin.actor?.system?.attributes?.hd?.value) || 0;
  notice(origin, { key: "Retour.Explosion", data: { item: name ?? activity.item.name, name: origin.name } }, "gain", { all: true, action: "force", outcome: "success" });
  if ( !caught.length ) { log(`${name}: ${origin.name} explodes, no creature caught`); return; }
  log(`${name}: ${origin.name} explodes (${hitDice} Hit Dice left) on ${caught.map(t => t.name).join(", ")}`);
  await explodeAround(activity, reactor, origin, caught, { scaling: explosionScaling(hitDice) });
}

/**
 * Arcana lot 8 (F12): Curving Shot — « a new attack roll against a different creature within 60 feet of the original target ». The same
 * activity, used by the active GM for the attacker, free (the window's use paid the Bonus Action), against a creature it sees within
 * `within` of the creature missed, other than it; several: the attacker chooses (no answer: the first).
 */
async function retargetAttack(activity, attacker, missed, { within, units }) {
  if ( (activity?.type !== "attack") || !attacker?.actor || !missed?.parent ) return;
  const reach = lengthIn(within, units, missed.parent.grid.units, readUnitFactors());
  const others = missed.parent.tokens.filter(t => (t !== attacker) && (t !== missed) && t.actor && !t.hidden && !isObjectToken(t)
    && ((t.actor.system.attributes?.hp?.value ?? 0) > 0) && (distanceBetween(missed, t).value <= reach + 1e-6) && (canSee(attacker, t) !== false));
  if ( !others.length ) { notice(attacker, loc("Reciblage.Personne", { item: activity.item?.name ?? "" })); return; }
  let victim = others[0];
  if ( others.length > 1 ) {
    const answer = await askChoice(attacker.actor, { actor: attacker.actor.uuid, item: activity.item?.name ?? "",
      prompt: loc("Reciblage.Question", { name: missed.name }), options: others.map((t, i) => ({ id: `t${i}`, label: t.name })) });
    victim = others[Number(String(answer?.id ?? "t0").slice(1))] ?? others[0];
  }
  log(`${attacker.name}: the missed attack again, against ${victim.name}`);
  const results = await activity.use({ [MODULE_ID]: { confirmed: true }, consume: false, subsequentActions: false, create: { measuredTemplate: false } },
    { configure: false }, { data: { flags: { [MODULE_ID]: { cost: "free", retargeted: missed.uuid } } } });
  if ( results ) await activity.rollAttack({}, { configure: false }, { data: { system: { origin: results.message?.id, targets: targetDescriptorsOf([victim]) } } });
}

/**
 * Arcana family 4 (`miss.ifSourceFails`): reads the attacker's saving throw against the reaction's activity (its resolution, already
 * drained) — failed, the reaction's `miss` holds; succeeded or unread, the hit stands (the reaction was still taken). Every client is
 * told the outcome. Resolves to the answer, its `miss` and `deflect` dropped when the hit stands.
 */
async function sourceFailedSave(answer, source, target) {
  const reaction = answer.message ? await settledResolution(answer.message) : null;
  const attacker = tokenOf(source);
  const entry = reaction?.targets?.find(t => t.token === attacker?.uuid) ?? reaction?.targets?.[0] ?? null;
  const holds = missHolds({ ifSourceFails: true, sourceSave: entry?.save ?? null });
  log(`${target?.name}: ${answer.name}, ${attacker?.name ?? "the attacker"}'s saving throw ${entry?.save?.total ?? "?"} -> `
    + `${holds ? "the attack misses" : "the hit stands"}`);
  if ( attacker ) notice(attacker, { key: holds ? "Deviation.SauvegardeRatee" : "Deviation.SauvegardeReussie", data: { item: answer.name ?? "" } },
    holds ? "refused" : "gain", { all: true, action: "deflect", outcome: holds ? "success" : "failure" });
  return holds ? answer : { ...answer, miss: false, deflect: false };
}

/** The natural d20 of a resolution's attack roll (the message's die, else the roll facts), or null. */
function naturalOf(resolution) {
  const die = game.messages.get(resolution?.attack?.messageId ?? "")?.rolls?.[0]?.d20?.total;
  const natural = Number.isFinite(die) ? die : resolution?.attack?.roll?.natural;
  return Number.isInteger(natural) && (natural >= 1) && (natural <= 20) ? natural : null;
}

/**
 * Arcana family 4 (`deflect`, Instinctive Charm): « the attacker targets that creature with the triggering attack, using the same attack
 * roll ». The same activity, used by the active GM for the attacker, free, against a creature within the attack's range of the attacker
 * (not it, not the reactor); several: the reactor chooses (no answer: the first); none: the attack is lost. « The same roll » is the same
 * natural d20 (its range fixed: Advantage cannot change it) with the activity's bonuses — a die added to the first roll (Bless) is rolled
 * again.
 */
async function deflectAttack(activity, attacker, reactor, natural, name) {
  if ( (activity?.type !== "attack") || !attacker?.actor || !reactor?.parent ) return;
  const reach = reachCells(activity);
  const candidates = reactor.parent.tokens.filter(t => t.actor && !t.hidden && !isObjectToken(t) && samePlane(attacker, t))
    .map(t => ({ id: t.uuid, token: t, gap: gapCells(attacker, t), alive: (t.actor.system.attributes?.hp?.value ?? 0) > 0 }));
  const ids = deflectTargets(candidates, { attacker: attacker.uuid, reactor: reactor.uuid, reach: reach?.long ?? 0 });
  const others = ids.map(id => candidates.find(c => c.id === id).token);
  if ( !others.length ) {
    log(`${attacker.name}: ${name}, no other creature within the attack's range — the attack is lost`);
    notice(reactor, { key: "Deviation.Perdue", data: { item: name ?? "" } }, "gain", { all: true, action: "deflect", outcome: "success" });
    return;
  }
  let victim = others[0];
  if ( others.length > 1 ) {
    const answer = await askChoice(reactor.actor, { actor: reactor.actor.uuid, item: name ?? "",
      prompt: loc("Deviation.Question", { attacker: attacker.name }), options: others.map((t, i) => ({ id: `t${i}`, label: t.name })) });
    victim = others[Number(String(answer?.id ?? "t0").slice(1))] ?? others[0];
  }
  log(`${attacker.name}: ${name}, the attack turns onto ${victim.name}${natural ? ` (natural ${natural} kept)` : ""}`);
  notice(reactor, { key: "Deviation.Retour", data: { item: name ?? "", name: victim.name } }, "gain", { all: true, action: "deflect", outcome: "success" });
  const results = await activity.use({ [MODULE_ID]: { confirmed: true }, consume: false, subsequentActions: false, create: { measuredTemplate: false } },
    { configure: false }, { data: { flags: { [MODULE_ID]: { cost: "free", deflected: reactor.uuid } } } });
  const fixed = natural ? { rolls: [{ options: { minimum: natural, maximum: natural } }] } : {};
  if ( results ) await activity.rollAttack(fixed, { configure: false }, { data: { system: { origin: results.message?.id, targets: targetDescriptorsOf([victim]) } } });
}

/**
 * Arcana family 4 (`withdraw`, Masterful Shots): after the reaction, the reactor moves away from the attacker, up to its share of the
 * Speed, without provoking Opportunity Attacks (runtime/engine/actions.mjs, `withdrawFrom`: as far as the path reaches; where exactly stays the
 * player's to adjust). Seen by every client.
 */
async function withdrawAfterReaction(reactor, attacker, fraction, name) {
  if ( !reactor || !attacker ) return;
  const out = await withdrawFrom(reactor, attacker, fraction);
  log(`${reactor.name}: ${name}, ${out.moved ? `moves away from ${attacker.name} (${out.from} → ${out.to} squares)` : `does not move (${out.reason ?? "no farther square"})`}`);
  if ( out.moved ) notice(reactor, { key: "Repli.Retour", data: { item: name ?? "" } }, "gain", { all: true, action: "withdraw", outcome: "success" });
}

/**
 * Arcana family 4 (`strike`, Masterful Shots): « a ranged attack roll against the attacker as part of this Reaction if the attacker is
 * within the weapon's range » — the first held weapon of that kind (`weaponAttacks`), free (the Reaction is paid), its long range
 * included, used by the active GM for the reactor. No such weapon, or the attacker out of range: nothing, said to everyone.
 */
async function strikeSource(reactor, attacker, kind, name) {
  if ( !reactor?.actor || !attacker?.actor || ((attacker.actor.system.attributes?.hp?.value ?? 0) <= 0) ) return;
  const weapon = weaponAttacks(reactor.actor).sort((a, b) => a.sort - b.sort).find(w => (kind === "ranged") ? !w.melee : w.melee);
  const reach = weapon ? reachCells(weapon.activity) : null;
  if ( !weapon || !reach || (gapCells(reactor, attacker) > reach.long) ) {
    log(`${reactor.name}: ${name}, ${weapon ? `${attacker.name} is out of range of ${weapon.activity.item?.name}` : `no ${kind} weapon held`} — no attack`);
    notice(reactor, { key: weapon ? "Repli.HorsPortee" : "Repli.SansArme", data: { item: name ?? "", name: attacker.name } }, "refused", { all: true });
    return;
  }
  log(`${reactor.name}: ${name}, ${weapon.activity.item?.name} attack against ${attacker.name}`);
  const activity = weapon.activity;
  const results = await activity.use({ [MODULE_ID]: { confirmed: true }, subsequentActions: false, create: { measuredTemplate: false } },
    { configure: false }, { data: { flags: { [MODULE_ID]: { cost: "free", reactionStrike: name ?? true } } } });
  if ( results ) await activity.rollAttack({}, { configure: false }, { data: { system: { origin: results.message?.id, targets: targetDescriptorsOf([attacker]) } } });
}

/**
 * Arcana lot 8 (F12): windows for the attacker after the verdict — `attackHits` (the first creature hit) and `attackMisses` (the first
 * creature missed); the creature hit or missed is the source. Without waiting.
 */
export function windowAttackOutcome(attackerUuid, { hit=null, missed=null }, { activity=null, auto=null, resolution=null }={}) {
  if ( !attackerUuid ) return;
  const nameOf = uuid => fromUuidSync(uuid ?? "", { strict: false })?.name ?? "";
  if ( hit ) fireTargetWindow("attackHits", [attackerUuid], hit, nameOf(hit), { activity, auto, extra: resolution ? { resolution } : {}, promptKey: "ReactionToucheSienne", what: "hitting" });
  if ( missed ) fireTargetWindow("attackMisses", [attackerUuid], missed, nameOf(missed), { activity, auto, promptKey: "ReactionRateSienne", what: "missing" });
}

/** Arcana lot 8 (F12): `dealsDamage` — a window for the author of damage the engine applied; the creature damaged is the source. */
export function windowDealsDamage(authorUuid, hurt, { activity=null, auto=null, damageTypes=[], usageCost=null }={}) {
  const victim = (hurt ?? []).find(u => u && (u !== authorUuid));
  if ( !authorUuid || !victim ) return;
  fireTargetWindow("dealsDamage", [authorUuid], victim, fromUuidSync(victim, { strict: false })?.name ?? "",
    { activity, auto, extra: { damageTypes, usageCost }, promptKey: "ReactionInflige", what: "dealing damage" });
}

/** Arcana lot 9 (F15): `helpsCheck` — a window for the creature that just helped an ally's check; the ally is the source. */
export function windowHelpsCheck(helperTokenUuid, allyTokenUuid) {
  if ( !helperTokenUuid || !allyTokenUuid || (helperTokenUuid === allyTokenUuid) ) return;
  fireTargetWindow("helpsCheck", [helperTokenUuid], allyTokenUuid, fromUuidSync(allyTokenUuid, { strict: false })?.name ?? "",
    { promptKey: "ReactionSoutien", what: "helping" });
}

/** Arcana lot 8 (F12): `becomesBloodied` — a reaction window for the creature itself. */
export function windowBecomesBloodied(tokenUuid) {
  if ( tokenUuid ) fireTargetWindow("becomesBloodied", [tokenUuid], null, "", { promptKey: "ReactionEnsanglante", what: "bloodied" });
}

/** Arcana lot 8 (F12): `seesDrop` — every other creature of the scene that sees the one that dropped to 0; it is the source. */
export function windowSeesDrop(droppedToken) {
  if ( !droppedToken?.parent ) return;
  const reactors = droppedToken.parent.tokens.filter(t => (t !== droppedToken) && t.actor && !isObjectToken(t) && samePlane(t, droppedToken)
    && (canSee(t, droppedToken) !== false)).map(t => t.uuid);
  if ( reactors.length ) fireTargetWindow("seesDrop", reactors, droppedToken.uuid, droppedToken.name, { promptKey: "ReactionTombe", what: "seeing a creature drop" });
}

/**
 * §375 : Bouclier de chair — « la créature refait la même attaque, avec un nouveau jet, contre une créature que vous agrippez ». La même
 * activité, utilisée par le MJ actif pour l'attaquant, sans rien consommer ni coûter d'action ; le jet porte sa cible (comme une
 * attaque de réaction, §67 bis). Plusieurs créatures agrippées : le réacteur choisit (sans réponse, la première).
 */
async function redirectAttack(activity, attacker, reactor) {
  if ( (activity?.type !== "attack") || !attacker?.actor || !reactor ) return;
  const victims = victimsOf(reactor).filter(t => (t !== attacker) && ((t.actor?.system.attributes?.hp?.value ?? 0) > 0));
  if ( !victims.length ) return;
  let victim = victims[0];
  if ( victims.length > 1 ) {
    const answer = await askChoice(reactor.actor, { actor: reactor.actor.uuid, item: activity.item?.name ?? "",
      prompt: loc("Detournement.Question", { attacker: attacker.name }), options: victims.map((t, i) => ({ id: `v${i}`, label: t.name })) });
    victim = victims[Number(String(answer?.id ?? "v0").slice(1))] ?? victims[0];
  }
  log(`${attacker.name}: same attack redirected against ${victim.name} (${reactor.name})`);
  const results = await activity.use({ [MODULE_ID]: { confirmed: true }, consume: false, subsequentActions: false, create: { measuredTemplate: false } },
    { configure: false }, { data: { flags: { [MODULE_ID]: { cost: "free", redirected: reactor.uuid } } } });
  if ( results ) await activity.rollAttack({}, { configure: false }, { data: { system: { origin: results.message?.id, targets: targetDescriptorsOf([victim]) } } });
}

/**
 * §19.8 : fenêtre « subit un état » (frappée par l'un de ces états, la créature se change en
 * bête et l'état cesse). Sans attente, comme « blessé ». La réaction prise, l'état cesse (étape
 * `endCondition`) : les effets qui le portent sont retirés. MJ actif.
 */
async function windowGainsCondition(effect) {
  const actor = effect.parent;
  if ( (actor?.documentName !== "Actor") || effect.disabled || ((actor.system.attributes?.hp?.value ?? 0) <= 0) ) return;
  const token = actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
  for ( const condition of Array.from(effect.statuses ?? []) ) {
    const options = reactionsOf(actor, "gainsCondition", { target: actor, targetToken: token, condition }, { publish: true });
    if ( !options.length ) continue;
    const label = game.i18n.localize(CONFIG.DND5E.conditionTypes[condition]?.name ?? condition);
    log(`${actor.name} suffers ${label}: reaction window (${options.map(o => o.name).join(", ")})`);
    const answer = await askReaction(actor, { actor: actor.uuid, prompt: { key: "ReactionEtat", data: { condition: label } }, options });
    if ( !answer?.endCondition ) continue;
    const ids = actor.effects.filter(e => e.statuses?.has(condition)).map(e => e.id);
    if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    log(`${actor.name}: ${answer.name}, ${label} ends (${ids.length} effect(s))`);
  }
}

/** Les effets qu'une réaction `forOneAttack` a posés sur son porteur : retirés, l'attaque jugée. */
async function dropOneAttackEffects(actor, activityUuid) {
  const item = (await fromUuid(activityUuid))?.item;
  if ( !actor || !item || (contentOf(item).entry?.forOneAttack !== true) ) return;
  const ids = actor.effects.filter(e => originItemOf(e) === item).map(e => e.id);
  if ( ids.length ) {
    await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    log(`${item.name}: effect removed, it only applied to this attack`);
  }
}

/**
 * §19.6 : fenêtre « raté » — l'attaque vient de rater ces créatures (riposte, désarmement, pas brumeux). Sans
 * attente, comme « blessé » : la réaction vise l'attaquant et suit son propre cours.
 */
/* -------------------------------------------- */
/*  §34 : avant le jet d'attaque                */
/* -------------------------------------------- */

/**
 * Ce que les réactions d'avant le jet (et le Présage, §36) ont décidé pour la prochaine attaque de cette activité (client de
 * l'attaquant). Chaque passage à la porte remplace ce qui restait (`mods` null : plus rien) ; un jet qui n'a pas suivi (fenêtre du jet
 * fermée) ne lègue rien à une attaque bien plus tard : au-delà de `ATTACK_MODS_TTL`, c'est oublié.
 */
const attackMods = new Map();
const ATTACK_MODS_TTL = 120000;
export function rememberAttackMods(activityUuid, mods) {
  if ( mods ) attackMods.set(activityUuid, { mods, at: Date.now() });
  else attackMods.delete(activityUuid);
}
export function takeAttackMods(activityUuid) {
  const kept = attackMods.get(activityUuid) ?? null;
  attackMods.delete(activityUuid);
  return (kept && ((Date.now() - kept.at) <= ATTACK_MODS_TTL)) ? kept.mods : null;
}

/**
 * Qui peut réagir avant ce jet d'attaque, et avec quoi : la cible elle-même (`isAttacked` : Esquive des ombres), et toute créature
 * de la scène alliée de la cible et hostile à l'attaquant, la cible comprise (`enemyAttacks` : Éclat protecteur). Vivantes.
 * @returns {Array<{token: TokenDocument, target: TokenDocument, options: object[]}>}
 */
export function attackReactors(activity, origin, targets) {
  const out = [];
  const alive = t => t?.actor && !isObjectToken(t) && ((t.actor.system.attributes?.hp?.value ?? 1) > 0);
  for ( const target of targets ) {
    if ( !alive(target) ) continue;
    const own = reactionsOf(target.actor, "isAttacked", { source: origin.actor, target: target.actor, activity, sourceToken: origin, targetToken: target }, { publish: true });
    if ( own.length ) out.push({ token: target, target, options: own });
    for ( const other of target.parent?.tokens ?? [] ) {
      if ( (other === origin) || !alive(other) || other.hidden ) continue;
      if ( areEnemies(other, target) || !areEnemies(other, origin) ) continue;
      const options = reactionsOf(other.actor, "enemyAttacks", { source: origin.actor, target: target.actor, activity, self: other.actor,
        selfToken: other, sourceToken: origin, targetToken: target }, { publish: true });
      if ( options.length && !out.some(o => o.token === other) ) out.push({ token: other, target, options });
    }
  }
  // Arcana lot 9: the attacker's own window before its roll (`attacks`: Trip), against its first living target.
  const first = targets.find(alive);
  if ( first && alive(origin) ) {
    const own = reactionsOf(origin.actor, "attacks", { source: origin.actor, target: first.actor, activity, self: origin.actor,
      selfToken: origin, sourceToken: origin, targetToken: first }, { publish: true });
    if ( own.length ) out.push({ token: origin, target: first, options: own });
  }
  // §36 : le pendant — toute créature de la scène du même camp que l'attaquant (autre que lui) et hostile à une cible (`allyAttacks` :
  // Présage cosmique, Fortune). Une fenêtre par réacteur, contre la première cible qui lui est hostile. Un neutre n'a pas d'alliés.
  for ( const other of origin.parent?.tokens ?? [] ) {
    if ( (other === origin) || !alive(other) || other.hidden || out.some(o => o.token === other) ) continue;
    if ( !areSworn(other, origin) ) continue;   // §181 : factions, sinon même disposition non neutre
    const target = targets.find(t => alive(t) && areEnemies(other, t));
    if ( !target ) continue;
    const options = reactionsOf(other.actor, "allyAttacks", { source: origin.actor, target: target.actor, activity, self: other.actor,
      selfToken: other, sourceToken: origin, targetToken: target }, { publish: true });
    if ( options.length ) out.push({ token: other, target, options });
  }
  return out;
}

/**
 * La fenêtre, réacteur après réacteur (chacun sa réaction, ses ressources) : rend ce qui vaut pour le jet — Désavantage, dés
 * retirés (`penalty`), dés ajoutés (`bonus`, §36) et les noms —, ou null si personne n'a réagi.
 */
export async function askAttackReactions(activity, origin, reactors, { auto=null }={}) {
  const mods = { disadvantage: false, advantage: false, penalty: 0, bonus: 0, names: [] };
  for ( const { token, target, options } of reactors ) {
    // Arcana lot 9: the attacker's own window (`attacks`) has its own question.
    const key = (token === origin) ? "ReactionAvantPropreAttaque" : (token === target) ? "ReactionAvantAttaque" : "ReactionAvantAttaqueAllie";
    const answer = await askReaction(token.actor, {
      actor: token.actor.uuid,
      prompt: { key, data: { attacker: origin.name, name: target.name } },
      options,
      // §133 : une réaction qui vise la créature attaquée (Protection : l'effet « Protégé » sur l'allié).
      target: options.some(o => o.targetSource) ? origin.uuid : (options.some(o => o.targetTarget) ? target.uuid : null),
      auto: auto === "first"
    });
    if ( !answer ) continue;
    // O8d (§347) : le réacteur devient la cible (Bouclier antiprojectiles) ; la porte change les cibles avant la relance.
    if ( answer.intercept && (token !== target) && !mods.intercepts?.some(i => i.from === target.id) ) {
      mods.intercepts = [...(mods.intercepts ?? []), { from: target.id, to: token.id }];
      log(`${token.name} reacts before ${origin.name}'s attack: ${answer.name}, becomes the target instead of ${target.name}`);
      mods.names.push(answer.name);
      continue;
    }
    // Arcana bench C3: the attacker's own reaction (Trip) is resolved before the roll — its mark is read by the hit window.
    if ( ownReactionSettlesFirst({ own: token === origin, message: answer.message }) ) await settledResolution(answer.message, { timeout: 10000 });
    if ( answer.disadvantage ) mods.disadvantage = true;
    if ( answer.grantsAdvantage ) mods.advantage = true;
    mods.penalty += Number(answer.penalty) || 0;
    mods.bonus += Number(answer.bonus) || 0;
    mods.names.push(answer.name);
    log(`${token.name} reacts before ${origin.name}'s attack: ${answer.name}${answer.disadvantage ? " (Disadvantage)" : ""}${answer.grantsAdvantage ? " (Advantage)" : ""}${answer.penalty ? ` (-${answer.penalty})` : ""}${answer.bonus ? ` (+${answer.bonus})` : ""}`);
  }
  return mods.names.length ? mods : null;
}

/**
 * Arcana lot 9: the reaction windows before a saving throw the engine requests (adapter/rolls/saves.mjs `requestSaves`, active GM). Each living,
 * visible creature of the scene other than the one saving: allied to it (`allySaves`) or hostile to it (`enemySaves`). Reactor after
 * reactor; a reactor that declines is added to `declined` and not asked again for the other saves of the same request.
 * @returns {Promise<{advantage: boolean, disadvantage: boolean, names: string[]}|null>}
 */
export async function askSaveReactions(token, activity, { auto=null, declined=new Set() }={}) {
  if ( !token?.actor || !token.parent ) return null;
  const mods = { advantage: false, disadvantage: false, names: [] };
  for ( const other of token.parent.tokens ) {
    if ( (other === token) || !other.actor || other.hidden || isObjectToken(other) || declined.has(other.uuid) ) continue;
    if ( (other.actor.system.attributes?.hp?.value ?? 1) <= 0 ) continue;
    const window = areEnemies(other, token) ? "enemySaves" : areSworn(other, token) ? "allySaves" : null;
    if ( !window ) continue;
    const options = reactionsOf(other.actor, window, { source: token.actor, target: token.actor, activity, self: other.actor,
      selfToken: other, sourceToken: token, targetToken: token }, { publish: true });
    if ( !options.length ) continue;
    const answer = await askReaction(other.actor, { actor: other.actor.uuid, options, target: token.uuid, auto: auto === "first",
      prompt: { key: "ReactionAvantSauvegarde", data: { name: token.name, item: activity?.item?.name ?? "" } } });
    if ( !answer ) {
      declined.add(other.uuid);
      continue;
    }
    if ( answer.grantsAdvantage ) mods.advantage = true;
    if ( answer.disadvantage ) mods.disadvantage = true;
    mods.names.push(answer.name);
    notice(token, answer.name, answer.disadvantage ? "refused" : "gain", { all: true, action: "deflect", outcome: answer.disadvantage ? "failure" : "success" });
    log(`${other.name} reacts before ${token.name}'s saving throw: ${answer.name}${answer.grantsAdvantage ? " (Advantage)" : ""}${answer.disadvantage ? " (Disadvantage)" : ""}`);
  }
  return mods.names.length ? mods : null;
}

/**
 * §133 : fenêtre « se désengage » — une créature vient de prendre l'action Se désengager : chaque créature de la scène qui lui est
 * hostile, vivante, peut réagir (Sentinelle : « juste après qu'une créature à 1,50 m de vous prend l'action Se désengager, vous pouvez
 * lui porter une attaque d'opportunité » — la distance est la condition de la déclaration). Sans attente, comme « blessé ». MJ actif.
 */
export function windowDisengaged(tokenDocument) {
  const mover = tokenDocument?.actor;
  if ( !mover || !tokenDocument.parent ) return;
  for ( const other of tokenDocument.parent.tokens ) (async () => {
    const actor = other.actor;
    if ( !actor || (other === tokenDocument) || other.hidden || isObjectToken(other) ) return;
    if ( !areEnemies(other, tokenDocument) || ((actor.system.attributes?.hp?.value ?? 0) <= 0) ) return;
    const options = reactionsOf(actor, "enemyDisengages", { source: mover, self: actor, selfToken: other, sourceToken: tokenDocument,
      target: mover, targetToken: tokenDocument }, { publish: true });
    if ( !options.length ) return;
    log(`${tokenDocument.name} disengages: ${other.name} can react (${options.map(o => o.name).join(", ")})`);
    await askReaction(actor, { actor: actor.uuid, prompt: { key: "ReactionDesengage", data: { mover: tokenDocument.name } }, options,
      target: tokenDocument.uuid });
  })().catch(err => console.error(`${MODULE_ID} | "disengages" window interrupted`, err));
}

/**
 * §236 : fenêtre « une créature hostile vient d'attaquer » — chaque créature de la scène hostile à l'attaquant, touchée ou non, visée ou
 * non (Âme de la vengeance : la créature sous le Vœu d'inimitié attaque). Sans attente.
 */
export function windowEnemyAttacked(sourceToken, sourceName, { activity=null, auto=null }={}) {
  const attacker = fromUuidSync(sourceToken ?? "", { strict: false });
  if ( !attacker?.parent ) return;
  const reactors = attacker.parent.tokens.filter(t => (t !== attacker) && t.actor && !isObjectToken(t) && areEnemies(t, attacker)).map(t => t.uuid);
  fireTargetWindow("enemyAttacked", reactors, sourceToken, sourceName, { activity, auto, promptKey: "ReactionEnnemiAttaque", what: "seeing an enemy attack" });
}

/**
 * §487 : fenêtre « réussit une sauvegarde contre » — chaque créature qui vient de réussir la sauvegarde imposée par l'activité d'une
 * créature hostile (Représailles du mage ; « contre un sort » : `activity.isSpell`). Sans attente, comme « raté ».
 */
export function windowSavesAgainst(tokenUuids, sourceToken, sourceName, { activity=null, auto=null }={}) {
  fireTargetWindow("savesAgainst", tokenUuids, sourceToken, sourceName, { activity, auto, promptKey: "ReactionSauvegarde", what: "saving against", hostile: true });
}

export function windowIsMissed(tokenUuids, sourceToken, sourceName, { activity=null, auto=null, resolution=null }={}) {
  // §489 : avec la résolution — les faits `attack.fumble` / `attack.rerolled` (riposte d'une Parade sur un échec critique) la lisent.
  fireTargetWindow("isMissed", tokenUuids, sourceToken, sourceName, { activity, auto, promptKey: "ReactionRate", what: "missed",
    extra: resolution ? { resolution } : {} });
}

/**
 * §19.6 : fenêtre « un ennemi finit son tour » — chaque créature hostile à celle dont le tour s'achève peut réagir contre elle
 * (un ennemi qui finit son tour à 1,50 m de la créature). MJ actif, sans attente.
 */
function onEnemyTurnEnd(combat, prior) {
  const ended = combat.combatants.get(prior?.combatantId)?.token;
  if ( !ended?.actor || !ended.parent ) return;
  // §492 : les faits « ce tour » (`source.attackedSelfThisTurn`) parlent du tour qui vient de finir, pas de celui qui commence.
  const endedKey = turnKeyAt(combat, prior);
  for ( const other of ended.parent.tokens ) {
    const actor = other.actor;
    if ( !actor || (other === ended) || isObjectToken(other) || !areEnemies(other, ended) ) continue;
    if ( (actor.system.attributes?.hp?.value ?? 0) <= 0 ) continue;
    // §485 : `self` — le réacteur, pour ce qu'il porte (`self.hasSavableEffect` : Indomptable).
    const options = reactionsOf(actor, "enemyTurnEnd",
      { source: ended.actor, target: actor, sourceToken: ended, targetToken: other, self: actor, selfToken: other, turnKey: endedKey },
      { publish: true });
    if ( !options.length ) continue;
    log(`${ended.name} ends their turn: ${actor.name} can react (${options.map(o => o.name).join(", ")})`);
    askReaction(actor, {
      actor: actor.uuid,
      prompt: { key: "ReactionFinDeTour", data: { attacker: ended.name } },
      options,
      target: options.some(o => o.targetSource) ? ended.uuid : null
    }).then(result => {
      // §485 : la réaction prise rejoue la sauvegarde d'un effet porté — la règle relue dans les options envoyées, pas dans la réponse.
      const taken = result ? options.find(o => o.resave && (o.activity === result.used)) : null;
      return taken ? resaveChosen(actor, other, taken.resave, taken.name) : null;
    }).catch(err => console.error(`${MODULE_ID} | "enemy's end of turn" window interrupted`, err));
  }
}

/* -------------------------------------------- */
/*  Attaque d'opportunité                       */
/* -------------------------------------------- */

/**
 * Qui menace d'une attaque d'opportunité un déplacement PRÉVU. Synchrone : appelé depuis
 * `preMoveToken`, sur le client de celui qui bouge. On suit le chemin case par case : quitter une
 * allonge en cours de route compte, pas seulement entre le départ et l'arrivée.
 * @param {TokenDocument} token
 * @param {object[]} waypoints  Le chemin prévu, départ exclu.
 * §136 : aussi les Attaques réactives (Maître d'hast) contre une créature qui ENTRE dans l'allonge, rendues comme
 * `{ token, enters: true }` ; l'ensemble est rangé dans l'ordre du chemin (entrer puis sortir : l'Attaque réactive d'abord).
 * §479 : `explain` (un vrai déplacement, pas un aperçu ni un scénario qui interroge) — chaque créature dont le chemin quitte l'allonge
 * sans attaque d'opportunité est dite au journal du débogueur, et une raison qui surprend l'est au MJ (`explainMisses`).
 * @returns {Array<string|{token: string, enters: true}>}  UUID des tokens qui peuvent réagir.
 */
export function opportunityThreats(token, waypoints, { explain=false }={}) {
  // §117, §416 : règle générale — niveau Assisté et au-dessus. Au niveau Essentiel, aucun chemin ne la juge (ni `preMoveToken`,
  // ni la marche au clic de runtime/engine/actions.mjs, qui passait encore par ici).
  if ( !levelAtLeast("assisted") ) return [];
  if ( !game.combat?.started || !token.actor || !waypoints.length ) return [];
  const mover = combatantFor(token.actor);
  if ( !mover ) return [];
  // §16.15 : un objet piloté (Arme spirituelle) n'est pas une créature qui quitte une allonge.
  if ( pilotOf(token) ) return [];
  const teleported = waypoints.some(w => CONFIG.Token.movement.actions[w.action]?.teleport || (w.action === "displace"));
  const factors = readUnitFactors();
  const gridUnits = token.parent.grid.units;
  const origin = position(token._source);
  const path = token.getCompleteMovementPath([origin, ...waypoints]).map(position);

  const others = [];
  const strikers = [];
  const approached = [];
  const readied = [];
  const dragged = victimsOf(token);
  for ( const combatant of game.combat.combatants ) {
    const other = combatant.token;
    if ( !other?.actor || (other === token) || combatant.isDefeated || (other.parent !== token.parent) ) continue;
    // Une victime traînée par cet agrippeur le suit : elle ne voit pas « partir » celui qui l'emporte.
    if ( dragged.includes(other) ) continue;
    if ( pilotOf(other) ) continue;   // ni ne menace d'attaque d'opportunité
    if ( !samePlane(other, token) ) continue;   // §225 : ni attaque d'opportunité ni action préparée d'un plan à l'autre
    if ( opportunityBlocked(other.actor) ) continue;   // §23 : Poigne électrique
    // §136 : Attaque réactive — l'allonge de l'arme d'hast tenue, pas celle de l'attaque d'opportunité.
    const strike = reactiveStrikesOf(other.actor);
    if ( strike.options.length ) {
      let strikeReach = lengthIn(strike.reach, strike.units, gridUnits, factors);
      const enters = entersAt(path.map(pos => distanceBetween(other, token, { posB: pos }).value), strikeReach);
      strikers.push({ ...sideOf(other), token: other.uuid, enters,
        hasLineOfEffect: (enters >= 0) ? hasLineOfEffect(other, token, { posB: path[enters] }) : null, ...reactionState(other.actor) });
    }
    // Arcana family 2: a reaction of an item when a hostile creature comes within its distance (Dissuader, Repel) — the move stops
    // where it arrives (as a readied action), the reaction is offered there.
    if ( !teleported ) {
      for ( const approach of approachReactionsOf(other.actor) ) {
        const enters = entersAt(path.map(pos => distanceBetween(other, token, { posB: pos }).value), lengthIn(approach.distance, approach.units, gridUnits, factors));
        if ( enters >= 0 ) { approached.push({ ...sideOf(other), token: other.uuid, enters, ...reactionState(other.actor) }); break; }
      }
    }
    // §211 : une action préparée « quand un ennemi arrive à portée » — l'allonge ou la portée de l'action préparée.
    const plan = readyPlanOf(readBudget(combatant));
    if ( plan?.reach && (plan.trigger === "enters") && !teleported ) {
      const enters = entersAt(path.map(pos => distanceBetween(other, token, { posB: pos }).value), lengthIn(plan.reach.value, plan.reach.units, gridUnits, factors));
      const state = { enemies: areEnemies(other, token), sees: canSee(other, token) ?? true, ...reactionState(other.actor) };
      if ( (enters >= 0) && readyTriggered(plan, { kind: "enters", source: token.uuid }, state)
        && (hasLineOfEffect(other, token, { posB: path[enters] }) !== false) ) readied.push({ token: other.uuid, ready: true, at: enters });
    }
    const melee = meleeAttacksOf(other.actor);
    let reach = lengthIn(melee.reach, melee.units, gridUnits, factors);
    const distances = path.map(pos => distanceBetween(other, token, { posB: pos }).value);
    let leaves = -1;
    for ( let n = 0; n < distances.length - 1; n++ ) {
      if ( (distances[n] <= reach + 1e-6) && (distances[n + 1] > reach + 1e-6) ) { leaves = n; break; }
    }
    others.push({
      ...sideOf(other), token: other.uuid, reach,
      before: leaves >= 0 ? distances[leaves] : distances[0],
      after: leaves >= 0 ? distances[leaves + 1] : distances.at(-1),
      leaves, hasMeleeAttack: melee.options.length > 0,
      // P2 : peut-elle frapper celui qui bouge, là où il quitte son allonge (plancher, trappe, mur plein) ?
      hasLineOfEffect: ((leaves >= 0) || (distances[0] <= reach + 1e-6)) ? hasLineOfEffect(other, token, { posB: path[Math.max(leaves, 0)] }) : null,
      seesMover: canSee(other, token) ?? true,   // P1 : « une créature que vous pouvez voir » (position d'avant le déplacement)
      ...reactionState(other.actor)
    });
  }
  const moverSide = {
    // §18.15 : Agile, Vol rasant — comme un Désengagement, pour ce déplacement.
    ...sideOf(token), teleported, carried: isCarried(followBlockerOf(token), hpOf(token)),
    disengaged: (readBudget(mover).disengaged === true) || avoidsOpportunity(token.actor, token, waypoints)
  };
  const attacks = opportunityAttackers(moverSide, others).map(uuid => ({ uuid, at: others.find(o => o.token === uuid)?.leaves ?? 0 }));
  lastMisses = opportunityMisses(moverSide, others);
  if ( explain ) explainMisses(token, lastMisses);
  const strikes = reachStrikers({ ...sideOf(token), teleported }, strikers)
    .map(uuid => ({ uuid, enters: true, at: strikers.find(o => o.token === uuid).enters - 1 }));
  // Arcana family 2: as Reactive Strike, a hostile creature that enters (`reachStrikers`: Reaction left, not Incapacitated, not a
  // teleport); the window opens at the first square within the distance, like a readied action.
  for ( const uuid of reachStrikers({ ...sideOf(token), teleported }, approached) ) {
    readied.push({ token: uuid, approach: true, at: approached.find(o => o.token === uuid).enters });
  }
  if ( !strikes.length && !readied.length ) return attacks.map(a => a.uuid);
  // §211 : une action préparée se joue quand la créature est arrivée (`at` : la première case à portée) — le déplacement est coupé là
  // (`splitForReady`) ; elle passe après ce qui vient avant sur le chemin.
  return [...strikes, ...attacks, ...readied.map(r => ({ ...r, uuid: r.token, at: r.at - 0.5 }))].sort((a, b) => a.at - b.at)
    .map(a => (a.approach ? { token: a.uuid, approach: true, at: a.at + 0.5 } : a.ready ? { token: a.uuid, ready: true, at: a.at + 0.5 }
      : a.enters ? { token: a.uuid, enters: true } : a.uuid));
}

/**
 * Arcana family 2: after a reaction on approach (Repel), was the creature moved away from the square where its move was cut (a push,
 * a teleport)? Then the rest of its move is not played: it is no longer where that path starts (the player moves again if they want).
 * @param {TokenDocument} token
 * @param {{ready: object, first: object[]}} split   `splitForReady`'s cut.
 * @param {{x: number, y: number}} start             Where the token stood before the cut move.
 */
export function movedByReaction(token, split, start) {
  if ( !split?.ready?.approach ) return false;
  const arrival = split.first.at(-1) ?? start;
  return (Math.round(token._source.x) !== Math.round(arrival.x)) || (Math.round(token._source.y) !== Math.round(arrival.y));
}

/** §479 : les raisons du dernier chemin jugé (scénarios : `api.mcp.missedOpportunities`). */
let lastMisses = [];
export function lastOpportunityMisses() { return lastMisses; }

/** §479 : ce qui a déjà été dit au MJ — une fois par combat, par créature et par raison (pas à chaque pas). */
const missesTold = new Set();

/**
 * §479 : dire pourquoi une créature ne porte pas d'attaque d'opportunité quand ce déplacement quitte son allonge — au journal du
 * débogueur toujours, au MJ (alerte MJ, réglage `gmAlerts`) quand la raison surprend : un monstre resté Neutre, une créature sans
 * attaque de corps à corps utilisable, ou qui ne voit pas celle qui part (Discord, 2026-11-19 : « les attaques d'opportunité ne partent pas »).
 */
function explainMisses(token, misses) {
  for ( const { token: uuid, reason, notice } of misses ) {
    const other = fromUuidSync(uuid, { strict: false });
    if ( !other ) continue;
    log(`${token.name} leaves ${other.name}'s reach: no Opportunity Attack (${reason})`);
    if ( !notice ) continue;
    const key = `${game.combat?.id ?? ""}|${uuid}|${reason}`;
    if ( missesTold.has(key) ) continue;
    missesTold.add(key);
    alertGM({ text: loc(`OpportuniteRatee.${reason}`, { mover: token.name, attacker: other.name }), actor: other.actor })
      .catch(err => console.error(`${MODULE_ID} | opportunity attack: GM notice`, err));
  }
}

/**
 * §211 : la première action préparée que ce trajet déclenche, et où le couper — `first` : jusqu'à la case où la créature arrive à
 * portée, `rest` : la suite, à rejouer à part (ses propres menaces y seront revues), `before` : les menaces d'avant sur le chemin.
 * Les points sont ceux du chemin complet du cœur, case par case (`getCompleteMovementPath`). Null sans action préparée.
 */
export function splitForReady(token, waypoints, threats) {
  // Arcana family 2: a reaction on approach (`onApproach`) cuts the move the same way.
  const at = threats.findIndex(t => t?.ready || t?.approach);
  if ( at < 0 ) return null;
  const ready = threats[at];
  const complete = token.getCompleteMovementPath([position(token._source), ...waypoints]);
  const clean = ({ x, y, elevation, width, height, depth, shape, level, action, snapped }) =>
    ({ x, y, elevation, width, height, depth, shape, level, action, snapped, explicit: true, checkpoint: true });
  return { before: threats.slice(0, at), ready, first: complete.slice(1, ready.at + 1).map(clean), rest: complete.slice(ready.at + 1).map(clean) };
}

export const OPPORTUNITY_QUERY = `${MODULE_ID}.opportunity`;
const RESOLUTION_WAIT = 20000;

/** Attend que l'attaque née d'un message d'utilisation soit jugée, dégâts appliqués compris. */
async function attackSettled(usageId) {
  const over = () => game.messages.contents.some(m => {
    const r = current(m.getFlag(MODULE_ID, "resolution"));
    return ((r?.carrier === usageId) || (r?.origin === usageId)) && ["done", "missed", "undone"].includes(r.step);
  });
  const until = Date.now() + RESOLUTION_WAIT;
  while ( !over() && (Date.now() < until) ) await sleep(250);
}

/** Côté MJ actif : propose chaque attaque d'opportunité, l'une après l'autre, et attend son issue. */
async function handleOpportunityQuery({ token: tokenUuid, attackers }, { user=null }={}) {
  const token = await fromUuid(tokenUuid);
  // §472 : d'un joueur, seulement pour son propre token qui bouge, et des attaquants de la même scène.
  if ( needsCheck(user) ) {
    if ( !actsFor(user, token?.actor) || !Array.isArray(attackers) ) { console.warn(`${MODULE_ID} | opportunity query from ${user.name} refused: ${token?.name ?? tokenUuid} is not theirs`); return false; }
    attackers = attackers.filter(e => fromUuidSync((typeof e === "string") ? e : (e?.token ?? ""), { strict: false })?.parent === token.parent);
  }
  let asked = false;
  for ( const entry of attackers ) {
    const { token: uuid, enters=false } = (typeof entry === "string") ? { token: entry } : entry;
    const attacker = await fromUuid(uuid);
    if ( !attacker?.actor || !token ) continue;
    // Une seule Réaction : celle prise par une fenêtre précédente de ce déplacement n'est plus là.
    if ( asked && !reactionState(attacker.actor).reactionAvailable ) continue;
    asked = true;
    if ( (typeof entry === "object") && entry.ready ) {
      await releaseReady(attacker, token, "enters");
      continue;
    }
    if ( (typeof entry === "object") && entry.approach ) {
      // Arcana family 2: the creature has just arrived within the distance — the item's reaction (its area posed on the reactor).
      const options = approachReactionsOf(attacker.actor).map(a => a.option);
      if ( !options.length ) continue;
      log(`${token.name} comes within reach of ${attacker.name}'s ${options.map(o => o.name).join(", ")}: reaction offered`);
      const answer = await askReaction(attacker.actor, {
        actor: attacker.actor.uuid,
        prompt: { key: "ReactionApproche", data: { mover: token.name } },
        options,
        target: null
      });
      if ( answer?.message ) await attackSettled(answer.message);
      continue;
    }
    if ( enters ) {
      // §136 : Maître d'hast — réglée avant le déplacement, comme l'attaque d'opportunité (le coup tombe quand la créature arrive).
      log(`${token.name} is about to enter ${attacker.name}'s reach: Reactive Strike offered before the move`);
      const answer = await askReaction(attacker.actor, {
        actor: attacker.actor.uuid,
        prompt: { key: "ReactionAllonge", data: { mover: token.name } },
        options: reactiveStrikesOf(attacker.actor).options,
        target: token.uuid
      });
      if ( answer?.message ) await attackSettled(answer.message);
      continue;
    }
    log(`${token.name} is about to leave ${attacker.name}'s reach: Opportunity Attack offered before the move`);
    announce("leavesReach", { actor: attacker.actor, source: token.actor, target: attacker.actor, mover: token.uuid });
    const answer = await askReaction(attacker.actor, {
      actor: attacker.actor.uuid,
      prompt: { key: "ReactionOpportunite", data: { mover: token.name } },
      // §16.26 : Mage de guerre — un sort visant la seule créature qui s'en va, au lieu de l'attaque.
      // §134 : Rapide — « les attaques d'opportunité contre vous ont le Désavantage » : marqué sur l'attaque choisie.
      options: [...meleeAttacksOf(attacker.actor).options, ...reactiveSpellsOf(attacker.actor)].map(o => (hamperedBy(token.actor) ? { ...o, hampered: hamperedBy(token.actor) } : o)),
      target: token.uuid
    });
    if ( answer?.message ) await attackSettled(answer.message);
  }
  return true;
}

/**
 * §211 : propose à celui qui s'est tenu prêt de libérer son action, contre la créature qui l'a déclenchée (MJ actif ou celui qui la
 * demande). Le plan est relu dans son budget : servi, ou expiré entre-temps, il n'y a rien à proposer.
 */
export async function releaseReady(readier, trigger, kind) {
  const combatant = combatantFor(readier?.actor);
  const plan = combatant ? readyPlanOf(readBudget(combatant)) : null;
  if ( !plan || !trigger?.actor ) return null;
  log(`${trigger.name} triggers ${readier.name}'s readied action (${plan.name}, ${kind})`);
  const answer = await askReaction(readier.actor, {
    actor: readier.actor.uuid,
    prompt: { key: `PretDeclenche.${kind}`, data: { mover: trigger.name, action: plan.name } },
    options: [readyOption(plan)],
    target: trigger.uuid
  });
  if ( answer?.message ) await attackSettled(answer.message);
  return answer;
}

const hpOf = token => token.actor?.system.attributes?.hp?.value ?? null;
/** Settles the Opportunity Attacks BEFORE the move. False if the mover dropped to 0 Hit Points meanwhile (#433: not if already there). */
export async function resolveOpportunity(token, attackers) {
  if ( !attackers.length ) return true;
  const before = hpOf(token) ?? 1;
  const gm = game.users.activeGM;
  try {
    if ( gm?.isSelf ) await handleOpportunityQuery({ token: token.uuid, attackers });
    else if ( gm ) await gm.query(OPPORTUNITY_QUERY, { token: token.uuid, attackers }, { timeout: 120000 });
  } catch(err) {
    console.warn(`${MODULE_ID} | Opportunity Attacks: no answer from the GM`, err);
  }
  return (before <= 0) || ((hpOf(token) ?? 1) > 0);
}

/* -------------------------------------------- */

/**
 * §88 : Riposte — le dé de supériorité promis au jet de dégâts de l'arme qui riposte (adapter/engine/reactions.mjs, `handleReactionQuery`),
 * sur le client qui réagit ; du type du premier jet (celui de l'arme).
 */
function onReactionDamage(config) {
  const activity = config?.subject;
  const mark = activity?.uuid ? takeReactionDamage(activity.uuid) : null;
  if ( !mark || !config.rolls?.length ) return true;
  const type = config.rolls[0]?.options?.type ?? null;
  config.rolls.push({ data: activity.getRollData(), parts: [mark.formula], options: { type, types: type ? [type] : [], properties: [] } });
  log(`${mark.name}: +${mark.formula} ${type ?? ""}`);
  return true;
}

export function registerReactions() {
  route("dnd5e.preRollDamageV2", onReactionDamage, { cancellable: true, label: "riposte: superiority die" });
  // §438 suite : une Riposte ratée ne laisse pas son dé au coup suivant de la même arme (pas au jet raté : une relance peut le changer).
  route("dnd5e.rollAttackV2", (rolls, { subject }={}) => {
    if ( subject?.uuid && noteReactionAttack(subject.uuid) ) log(`riposte: ${subject.item?.name ?? subject.name} — the promised die drops (a new attack)`);
  }, { label: "riposte: die not dropped after a miss" });
  route("combatTurnChange", (combat, prior) => onEnemyTurnEnd(combat, prior), { executor: true, label: "\"enemy's end of turn\" window not opened" });
  // Sur tous les clients : c'est celui qui réagit qui répond à la requête.
  CONFIG.queries[REACTION_QUERY] = handleReactionQuery;
  setReactionApproach(reactionApproach);
  setSaveReactions(askSaveReactions);   // Arcana lot 9: reaction windows before a saving throw   // §67 : la réaction qui rejoint d'abord sa source

  // Les attaques d'opportunité se règlent avant le déplacement (runtime/engine/actions.mjs, preMoveToken).
  CONFIG.queries[OPPORTUNITY_QUERY] = handleOpportunityQuery;
  // §19.8 : « subit un état » — un effet porteur d'état vient d'être posé sur une créature.
  route("createActiveEffect", effect => (effect.statuses?.size ? windowGainsCondition(effect) : null),
    { executor: true, label: "\"suffers a condition\" window not opened" });
}
