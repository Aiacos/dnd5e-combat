/**
 * §118 : une invocation lancée SUR des cibles, reprise par un module voisin. *Animation des morts* (PHB 2024) est une activité
 * « summon » (profils Squelette / Zombi) qui vise un cadavre ; *Doigt de mort* en a une seconde, « Relever un zombi ». dnd5e
 * poserait une créature neuve à côté ; un module qui sait transformer la cible elle-même (un cadavre relevé à sa place) le dit ici.
 *
 * Sur le client qui lance, à `dnd5e.preUseActivity` (après la visée : les cibles sont désignées), le moteur appelle
 * `Hooks.callAll("dnd5e-combat.summonOnTargets", takers, { activity, caster, targets })`. Un module qui s'en charge pousse dans
 * `takers` une fonction `async ({ profile }) => boolean` (le profil choisi dans la fenêtre de dnd5e, `activity.profiles[]`) —
 * vrai : il s'en est chargé (fait, ou refusé avec son propre message). S'il y en a une, la pose de dnd5e est sautée
 * (`dnd5e.preSummon`, documents/activity/summon.mjs:138, annulé) ; à `dnd5e.postUseActivity` (mixin.mjs:307 : emplacement dépensé, carte publiée) les preneurs sont appelés dans l'ordre,
 * le premier qui répond vrai l'emporte. Si aucun n'aboutit (erreur ou faux), la pose ordinaire de dnd5e est relancée
 * (`placeSummons`), si ce client a le droit d'invoquer. La reprise ne dépend pas de ce droit (`canSummon`, summon.mjs:54 : création
 * de tokens + « Allow Summoning ») : un voisin peut faire faire l'invocation par le MJ. Le moteur ne nomme aucun module (même forme
 * que `dropItems`, adapter/spells/orders.mjs).
 */
import { MODULE_ID } from "../../constants.mjs";
import { summonOwnership } from "../../core/summons/summon.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { relaunchUse } from "../engine/relaunch.mjs";

/**
 * Les invocations reprises en cours, par uuid d'activité (l'activité remise à l'échelle garde son id) : `{ takers, at }`. Une
 * utilisation annulée après la demande (légalité, fenêtre fermée) n'arrive jamais à `postUseActivity` : passé ce délai, la reprise
 * est oubliée et le bouton « Invoquer » de la carte pose de nouveau normalement.
 */
const claimed = new Map();
const CLAIM_TTL_MS = 120_000;

function liveClaim(activity) {
  const claim = claimed.get(activity?.uuid);
  if ( claim && ((Date.now() - claim.at) > CLAIM_TTL_MS) ) claimed.delete(activity.uuid);
  return claimed.get(activity?.uuid) ?? null;
}

function onPreUse(activity) {
  if ( activity?.type !== "summon" ) return;
  claimed.delete(activity.uuid);
  const caster = activity.getUsageToken?.() ?? null;
  const targets = Array.from(game.user.targets).map(t => t.document).filter(t => t && (t !== caster));
  if ( !targets.length ) return;
  const takers = [];
  // §118 : sur le client qui lance une invocation avec des cibles désignées : `(takers, { activity, caster, targets })`. Un module qui
  // transforme les cibles pousse dans `takers` une `async ({ profile }) => boolean` ; la pose de dnd5e est alors sautée (voir l'en-tête).
  Hooks.callAll(`${MODULE_ID}.summonOnTargets`, takers, { activity, caster, targets });
  const kept = takers.filter(t => typeof t === "function");
  if ( kept.length ) claimed.set(activity.uuid, { takers: kept, at: Date.now() });
}

/** dnd5e s'apprête à poser l'invocation : un voisin l'a reprise, on ne pose rien. */
function onPreSummon(activity) {
  return liveClaim(activity) ? false : undefined;
}

function onPostUse(activity, usageConfig) {
  const claim = liveClaim(activity);
  if ( !claim ) return;
  const takers = claim.takers;
  claimed.delete(activity.uuid);
  const options = usageConfig?.summons ?? {};
  const profile = activity.profiles?.find(p => p._id === options.profile) ?? activity.availableProfiles?.[0] ?? null;
  return handOver(activity, options, profile, takers);
}

async function handOver(activity, options, profile, takers) {
  for ( const take of takers ) {
    try { if ( (await take({ profile })) === true ) return; }
    catch(err) { console.warn(`${MODULE_ID} | summon on targets: a neighbouring module failed`, err); }
  }
  // Personne n'a abouti : la pose ordinaire de dnd5e (plus rien n'est réclamé pour cette activité).
  if ( activity.canSummon && canvas.scene && profile ) await activity.placeSummons({ ...options, profile: profile._id });
}

const DRAW_POLL_MS = 50;
const DRAW_WAIT_MS = 3000;

/**
 * Resolves once every token placed on the viewed scene has its mesh, or after `DRAW_WAIT_MS` (the caller then goes on anyway).
 * A token on a scene nobody views has no canvas object and never blocks.
 * @param {Array<Token|TokenDocument>} tokens
 */
async function tokensDrawn(tokens) {
  const pending = () => (tokens ?? []).some(t => {
    const doc = t?.document ?? t;
    return doc?.parent && doc.parent === canvas.scene && canvas.ready && !doc.object?.mesh;
  });
  for ( let waited = 0; pending() && waited < DRAW_WAIT_MS; waited += DRAW_POLL_MS ) {
    await new Promise(resolve => setTimeout(resolve, DRAW_POLL_MS));
  }
}

/**
 * §197 : un MJ invoque depuis la fiche d'un joueur (Appel de destrier lancé « pour tester », issue #9) — dnd5e crée l'acteur à son nom
 * (`Actor5e.fetchExisting`, documents/actor/actor.mjs:461), et le joueur ne peut ni déplacer ni utiliser la créature. Après la pose
 * (`dnd5e.postSummon`, documents/activity/summon.mjs:217, sur le client qui invoque), les joueurs propriétaires du lanceur deviennent
 * propriétaires de l'acteur invoqué (l'acteur du monde : un token non lié en hérite). Un joueur qui invoque lui-même en est déjà
 * propriétaire : rien à faire.
 */
async function onPostSummon(activity, profile, tokens) {
  if ( !game.user.isGM ) return;
  // The ownership write rebuilds the tokens' synthetic actors; a status that redraws the token (Invisible) would hit a mesh not
  // drawn yet (Foundry's `Token#_configureFilterEffect` reads `mesh.filters` unchecked), so the write waits for the drawing.
  await tokensDrawn(tokens);
  const caster = activity?.actor;
  if ( !caster ) return;
  // O8f (§349) : une invocation hostile n'est à personne (adapter/summons/summons.mjs, `makeSummonHostile`).
  if ( contentOf(activity.item).entry?.summon?.hostile === true ) return;
  const isGM = id => game.users.get(id)?.isGM === true;
  const seen = new Set();
  for ( const token of tokens ?? [] ) {
    const doc = token?.document ?? token;
    const actor = (doc?.actorLink === false) ? (doc.baseActor ?? game.actors.get(doc.actorId)) : doc?.actor;
    if ( !actor || actor.pack || seen.has(actor) ) continue;
    seen.add(actor);
    const ownership = summonOwnership(caster.ownership, actor.ownership, isGM);
    if ( !ownership ) continue;
    await actor.update({ ownership });
    log(`${actor.name}: summoned by the GM for ${caster.name}, now owned by its players too`);
  }
}

export function registerSummonHandover() {
  route("dnd5e.preUseActivity", onPreUse, { label: "summon on targets: neighbours asked" });
  route("dnd5e.preSummon", onPreSummon, { cancellable: true, label: "summon on targets: handed to a neighbouring module" });
  route("dnd5e.postUseActivity", onPostUse, { label: "summon on targets: neighbour summons" });
  route("dnd5e.postSummon", (activity, profile, tokens) => { onPostSummon(activity, profile, tokens).catch(err => console.error(`${MODULE_ID} | summon owners`, err)); },
    { label: "summon: the caster's players not made owners" });
}

/**
 * §383 (issue #38) : intention « invoquer cette forme » (fenêtre « Choisir la forme », ui/summon-form.mjs) — l'utilisation suspendue
 * repart telle quelle (emplacement choisi dans la barre, consommations), sans la fenêtre de dnd5e, avec la forme choisie
 * (`usageConfig.summons`, lu par `placeSummons`, documents/activity/summon.mjs) et marquée choisie (`summonForm`) pour ne pas
 * redemander.
 * @param {Activity} activity
 * @param {[object, object, object]} usage
 * @param {{ profile: string, creatureSize?: string, creatureType?: string, slot?: string, count?: number }} choice
 */
export function castWithForm(activity, [config, dialog, message], choice) {
  // §385 : le niveau (emplacement) et le nombre choisis dans la même fenêtre, quand elle les a demandés.
  const { slot=undefined, count=null, ...summons } = choice ?? {};
  const use = { ...config, summons: { ...(config?.summons ?? {}), ...summons },
    ...(slot ? { spell: { ...(config?.spell ?? {}), slot } } : {}),
    [MODULE_ID]: { ...(config?.[MODULE_ID] ?? {}), summonForm: true, ...(count ? { summonCount: count } : {}) } };
  log(`${activity.item?.name}: form chosen (${activity.profiles?.find(p => p._id === choice.profile)?.name || choice.profile})`);
  return relaunchUse(activity, use, { ...(dialog ?? {}), configure: false }, message);
}

/**
 * §391 : intention « prendre ce profil » (enchantement, transformation) — l'utilisation repart telle quelle, sans la fenêtre de dnd5e,
 * avec le profil choisi (`enchantmentProfile` ou `transform.profile`, documents/activity/enchant.mjs et transform.mjs) et marquée choisie.
 */
export function castWithProfile(activity, [config, dialog, message], choice) {
  const use = { ...config, ...choice, [MODULE_ID]: { ...(config?.[MODULE_ID] ?? {}), summonForm: true } };
  log(`${activity.item?.name}: profile chosen (${choice?.enchantmentProfile ?? choice?.transform?.profile})`);
  return relaunchUse(activity, use, { ...(dialog ?? {}), configure: false }, message);
}
