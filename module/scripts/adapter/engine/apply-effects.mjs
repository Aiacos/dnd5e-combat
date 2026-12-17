/**
 * L'application d'une résolution sur un token : effets de l'activité (repris du compendium s'ils manquent), poussées, états,
 * marques, retrait d'effets. Extrait d'adapter/rolls/saves.mjs.
 */

import { MODULE_ID } from "../../constants.mjs";
import { currentTurnKey } from "../turn/turn.mjs";
import { effectKey, poolEffectsOf } from "./usage.mjs";
import { pushOf } from "../turn/basics.mjs";
import { blockedFor } from "./eligibility.mjs";
import { conditionImmunitiesAgainst } from "./facts.mjs";
import { activityFor } from "../rolls/saves.mjs";
import { logQuiet } from "../../quiet.mjs";

/**
 * §71 : l'effet qu'un profil de l'activité cite, absent de l'item du monde — la Dague des ombres d'un Familier de vampire importé le
 * 2026-10-04 l'avait perdu (l'activité gardait le profil `dsK5sPtkUMySmyvw`, l'item n'avait plus d'effet). On le prend sur la fiche
 * d'origine (compendium) : même acteur (`_stats.compendiumSource`, sinon un compendium d'acteurs qui a son id), même item, même effet.
 * L'effet du compendium s'applique tel quel (dnd5e note sa source, effect-application.mjs:237). Rien d'écrit sur la fiche.
 * §154 : d'abord la source de l'item lui-même — l'Image miroir de Kaalisti dans `dnd-6` (sort du Manuel, copié sur une fiche de
 * personnage) citait trois effets qu'elle n'avait plus ; le sort du compendium les a, sous les mêmes ids.
 */
async function lostEffectOf(activity, effectId) {
  const item = activity?.item;
  const actor = item?.actor;
  if ( !item || !actor ) return null;
  const own = [item._stats?.compendiumSource, item.flags?.core?.sourceId].filter(u => typeof u === "string" && u.startsWith("Compendium."));
  for ( const uuid of own ) {
    const effect = (await fromUuid(uuid).catch(logQuiet))?.effects?.get(effectId);
    if ( effect ) { console.log(`${MODULE_ID} | "${effect.name}" taken from the item's source (${uuid}): the world item lost it`); return effect; }
  }
  const base = actor.isToken ? (actor.baseActor ?? actor) : actor;
  const sources = [base._stats?.compendiumSource, base.flags?.core?.sourceId].filter(u => typeof u === "string" && u.startsWith("Compendium."));
  for ( const uuid of sources ) {
    const source = await fromUuid(uuid).catch(logQuiet);
    const effect = source?.items?.get(item.id)?.effects?.get(effectId);
    if ( effect ) { console.log(`${MODULE_ID} | "${effect.name}" taken from the source sheet (${uuid}): the world item lost it`); return effect; }
  }
  for ( const pack of game.packs.filter(p => p.documentName === "Actor") ) {
    if ( !pack.index.has(base.id) ) continue;
    const source = await pack.getDocument(base.id).catch(logQuiet);
    const effect = source?.items?.get(item.id)?.effects?.get(effectId);
    if ( effect ) { console.log(`${MODULE_ID} | "${effect.name}" taken from ${pack.collection}: the world item lost it`); return effect; }
  }
  // Relevé des trous (2026-10-22) : ni source ni fiche d'origine retrouvable — la Rage du Barbare pré-tiré du Manuel, copiée sous un autre
  // id, cite l'effet `G5XZTi4zYTFiHVll` sans le porter. Un item de compendium de même identifiant qui a cet effet sous cet id.
  const identifier = item.system?.identifier;
  for ( const pack of identifier ? game.packs.filter(p => p.documentName === "Item") : [] ) {
    const index = await pack.getIndex({ fields: ["system.identifier"] }).catch(logQuiet);
    for ( const entry of index?.filter?.(e => e.system?.identifier === identifier) ?? [] ) {
      const effect = (await pack.getDocument(entry._id).catch(logQuiet))?.effects?.get(effectId);
      if ( effect ) { console.log(`${MODULE_ID} | "${effect.name}" taken from ${pack.collection} (same identifier): the world item lost it`); return effect; }
    }
  }
  return null;
}

/** The effect an activity cites by id: its own profile's, else (profile kept, effect lost) the one on the item's source. */
async function effectOfRef(activity, id) {
  // §37 : un effet de la réserve (`choice.pool`) n'est pas un profil de l'activité.
  const profile = [...(activity?.effects ?? []), ...poolEffectsOf(activity)].find(e => effectKey(e) === id);
  const own = await profile?.getEffect();
  return { own, effect: own ?? (profile ? await lostEffectOf(activity, id) : null) };
}

/**
 * Could this effect be placed on this token? Null when it can, `"missing"` when the activity does not cite it or no sheet has it,
 * `"immune"` when the creature is immune to one of its conditions (§16.8). Writes nothing.
 */
export async function whyNotPlaced(usageMessage, tokenUuid, ref) {
  const actor = (await fromUuid(tokenUuid))?.actor;
  const activity = activityFor(usageMessage, ref.activity);
  const { effect } = await effectOfRef(activity, ref.id);
  if ( !actor || !effect ) return "missing";
  return blockedFor(effect, actor, activity?.actor ?? usageMessage.getAssociatedActor?.() ?? null).length ? "immune" : null;
}

export async function applyEffectsToToken(usageMessage, tokenUuid, refs) {
  if ( !refs.length ) return [];
  const actor = (await fromUuid(tokenUuid))?.actor;
  if ( !actor ) return [];
  const tray = document.createElement("effect-application");
  tray.chatMessage = usageMessage;
  const applied = [];
  for ( const ref of refs ) {
    const activity = activityFor(usageMessage, ref.activity);
    const { own, effect } = await effectOfRef(activity, ref.id);
    if ( !effect ) {
      console.log(`${MODULE_ID} | effect ${ref.id} not found on ${activity?.item?.name ?? ref.activity}, nor on its source sheet`);
      continue;
    }
    // §16.8 : immunisée contre l'un de ses états, la créature ne reçoit pas l'effet (Motif hypnotique sans Charmé).
    if ( blockedFor(effect, actor, activity?.actor ?? usageMessage.getAssociatedActor?.() ?? null).length ) continue;
    const result = await tray._applyEffectToActor(effect, actor);
    // Relevé des trous : un effet repris d'un compendium a pour origine l'item du compendium — le moteur ne le rattacherait plus à l'item
    // de la fiche (`originItemOf` : Concentration fanatique « en Rage », auras, fins d'effet). L'origine redevient l'item du monde.
    if ( result?.uuid && !own && activity?.item && (result.origin !== activity.item.uuid) ) await result.update({ origin: activity.item.uuid }).catch(logQuiet);
    if ( result?.uuid ) applied.push(result.uuid);
  }
  return applied;
}

/**
 * Sépare des effets du plan ceux qui sont des poussées (« repoussé » de la Bousculade,
 * content/actions.mjs) : ils ne se posent pas, le moteur déplace la cible.
 * @returns {Promise<{effects: Array<{id: string, activity: string}>, pushes: object[]}>}
 */
export async function splitPushes(usageMessage, refs) {
  const effects = [];
  const pushes = [];
  for ( const ref of refs ) {
    const activity = activityFor(usageMessage, ref.activity);
    // §37 : un effet de la réserve (`choice.pool`) n'est pas un profil de l'activité.
    const profile = [...(activity?.effects ?? []), ...poolEffectsOf(activity)].find(e => effectKey(e) === ref.id);
    const push = pushOf(await profile?.getEffect());
    if ( push ) pushes.push(push);
    else effects.push(ref);
  }
  return { effects, pushes };
}

/**
 * Pose un état natif sur la cible (SPEC §16, étape `status` : À terre de Tempête de neige, Agrippé d'une
 * morsure…), avec l'activité pour origine — `hasEffectFrom` le retrouve, et l'annulation le retire comme
 * un effet de l'activité. `Actor#toggleStatusEffect` du cœur (client/documents/actor.mjs:547) ; un état
 * déjà porté n'est pas doublé. Rend l'UUID de l'effet créé, ou null.
 */
export async function applyStatusToToken(usageMessage, tokenUuid, status, { escapeDc=null }={}) {
  const tokenDoc = await fromUuid(tokenUuid);
  const actor = tokenDoc?.actor;
  const tokenScene = tokenDoc?.parent?.documentName === "Scene" ? tokenDoc.parent.id : null;
  if ( !actor || !CONFIG.statusEffects.some(s => s.id === status) ) return null;
  if ( actor.statuses.has(status) ) return null;
  const activity = usageMessage.getAssociatedActivity?.();
  // §16.8 : immunisée, rien n'est posé ; §268 : y compris face à cette source (Protection contre le Mal et le Bien).
  if ( conditionImmunitiesAgainst(actor, activity?.actor ?? null).includes(status) ) return null;
  const effect = await actor.toggleStatusEffect(status, { active: true });
  if ( !effect?.uuid ) return null;
  // Un état est un effet `condition`, dont le modèle de dnd5e retire `system.origin` (data/active-effect/
  // condition.mjs:12) : l'origine va dans le champ `origin` du cœur, que `originItemOf` lit en repli.
  // §157 : le tour de la pose noté, comme pour un effet d'item (runtime/spells/cantrips.mjs) — « jusqu'à la fin de votre prochain tour ».
  if ( activity ) await effect.update({ origin: activity.uuid, ...(game.combat?.started ? { [`flags.${MODULE_ID}.placedOn`]: currentTurnKey() } : {}),
    // §504 (B24) : le DD d'évasion que la règle déclare (« DD 11 pour s'échapper »), lu par `escapeDcOf`.
    ...(escapeDc ? { [`flags.${MODULE_ID}.escapeDc`]: escapeDc } : {}),
    // La scène du token visé : un acteur lié a des tokens sur plusieurs scènes (adapter/attack/grapple.mjs `grappleSceneOf`).
    ...(tokenScene ? { [`flags.${MODULE_ID}.scene`]: tokenScene } : {}) });
  return effect.uuid;
}

/**
 * §54 : une marque (étape d'issue `mark`) — un effet nommé, à l'image de l'item, rattaché à l'activité et au message
 * d'utilisation (l'item peut être détruit : une fiole d'huile lancée), d'une durée en secondes. Une marque déjà là est remplacée.
 */
export async function applyMarkToToken(usageMessage, tokenUuid, step, label) {
  const actor = (await fromUuid(tokenUuid))?.actor;
  if ( !actor ) return null;
  const old = actor.effects.filter(e => e.getFlag(MODULE_ID, "mark") === step.mark).map(e => e.id);
  if ( old.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", old);
  // §594: `ofItem` — the mark belongs to the item that declared the step (`from`), not to the activity of the card: a spell that
  // enchanted the weapon whose attack hit. Its first activity stands for it (`originItemOf` reads the activity, then the item).
  const declaring = (step.ofItem && step.from) ? fromUuidSync(step.from, { strict: false }) : null;
  const activity = declaring ? (declaring.system?.activities?.contents?.[0] ?? null) : usageMessage.getAssociatedActivity?.();
  const item = declaring ?? activity?.item ?? null;
  const origin = activity?.uuid ?? item?.uuid ?? null;
  const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: label, img: item?.img ?? "icons/svg/aura.svg", type: "base", origin,
    system: { origin: { activity: origin, message: usageMessage.uuid } },
    duration: step.seconds ? { seconds: step.seconds } : {},
    flags: { [MODULE_ID]: { mark: step.mark } }
  }]);
  return effect?.uuid ?? null;
}

/** Retire des effets posés par une résolution (annulation). */
export async function removeEffects(uuids) {
  for ( const uuid of uuids ) await (await fromUuid(uuid))?.delete();
}
