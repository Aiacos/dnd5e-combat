/**
 * Furtivité (Hide, SPEC §15.2, §185), sur le client de celui qui se cache. Un seul état « caché » (décision de l'utilisateur,
 * 2026-10-14 : l'action et le mode furtif ne font plus qu'un) — l'effet de Furtivité, invisible pour les ennemis seuls (adapter/vision/stealth.mjs) :
 *  - règles `2024` : test de Discrétion DD 15 ; réussi, l'effet porte le total (le DD pour vous localiser) ; raté, hors combat, on ne
 *    peut retenter qu'après 10 s (contre le spam ; en combat, l'Action est le coût) ;
 *  - règles `bg3` : pas de jet ; l'effet porte la Discrétion passive (pour Chercher) ; chaque ennemi doit ensuite repérer la créature
 *    (runtime/vision/stealth.mjs).
 * Dans les deux : il faut être hors du champ de vision de tout ennemi (cônes compris hors combat ; la légalité le vérifie pour l'item,
 * `hideToken` pour le raccourci) ; la Furtivité cesse après un jet d'attaque, ou un sort à composante verbale.
 * Être localisé ou faire du bruit reste au MJ : il retire l'effet (ou Perception passive, Chercher, détection BG3).
 */

import { MODULE_ID } from "../../constants.mjs";
import { takesBasicAction } from "../../adapter/turn/basics.mjs";
import { hiddenEffectsOf, hiddenEffectData, enemiesSeeing } from "../../adapter/vision/hide.mjs";
import { stealthRules } from "../../adapter/vision/stealth.mjs";
import { route } from "../router.mjs";
import { log, loc, notice, rolledAndShown } from "../shared.mjs";
import { isSpellCast } from "../../adapter/items/scrolls.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { waivedFor } from "../../adapter/spells/components.mjs";
import { areEnemies } from "../../adapter/table/factions.mjs";
import { coverFor } from "../../adapter/attack/cover.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { enqueue } from "../queue.mjs";
import { STEPS } from "../../core/engine/action.mjs";

/** DD du test de Discrétion (règle 2024). */
const HIDE_DC = 15;
/** Hors combat, après un échec (règles 2024) : attendre avant de retenter. */
const RETRY_MS = 10000;

const fighting = doc => !!game.combats?.some(c => c.started && c.combatants.some(cb => cb.tokenId === doc?.id));
const tokensOf = actor => actor?.getActiveTokens?.(false, true) ?? [];

/** Effacer qui avait repéré ces tokens (règles BG3). */
async function forgetSpotters(actor) {
  for ( const t of tokensOf(actor) ) if ( t.isOwner && t.getFlag(MODULE_ID, "stealth") ) await t.unsetFlag(MODULE_ID, "stealth");
}

/** §435 : la fin de cachette en cours par créature (uuid → promesse) — l'issue d'un tir du Tireur embusqué l'attend. */
const endings = new Map();

export function endHiding(actor, why) {
  const key = actor?.uuid;
  const run = (endings.get(key) ?? Promise.resolve()).catch(() => {}).then(() => endHidingNow(actor, why));   // silent: chaining only, the previous step reports its own failure
  if ( key ) {
    endings.set(key, run);
    run.catch(() => {}).finally(() => { if ( endings.get(key) === run ) endings.delete(key); });   // silent: chaining only, the previous step reports its own failure
  }
  return run;
}

async function endHidingNow(actor, why) {
  const effects = hiddenEffectsOf(actor);
  if ( !effects.length || !actor.isOwner ) return;
  // §236 : Faufilement suprême — l'état retiré par un jet d'attaque est gardé, pour que l'Attaque furtive le rende (runtime/characters/sneak.mjs).
  if ( (why === "attack roll") && (hasStealthAttack(actor) || hasSniper(actor)) ) {
    await actor.setFlag(MODULE_ID, "hiddenBeforeAttack", effects.map(e => { const { _id, ...data } = e.toObject(); return data; }));
  }
  await actor.deleteEmbeddedDocuments("ActiveEffect", effects.map(e => e.id));
  await forgetSpotters(actor);
  log(`hide: ${actor.name} is no longer hidden (${why})`);
  ui.notifications.info(loc("Furtivite.Fin", { name: actor.name }));
  // §183 : sur le client qui change l'état caché d'une créature : `(token, hidden)` — son premier token (TokenDocument, ou null) et
  // le nouvel état. Lecture seule.
  Hooks.callAll(`${MODULE_ID}.sneak`, tokensOf(actor)[0] ?? null, false);
}

/** §236 : la créature connaît-elle l'Attaque furtive (une Frappe rusée `keepsHidden`) ? */
const hasStealthAttack = actor => actor.items.some(i => Object.values(contentOf(i).entry?.cunningStrikes ?? {}).some(s => s.keepsHidden));

/** C12-i : Discret, Tireur embusqué — « si vous êtes caché et ratez un jet d'attaque, l'attaque ne vous révèle pas » (`sniper`). */
const hasSniper = actor => actor.items.some(i => contentOf(i).entry?.sniper === true);

/** Arcana family 4: Spell Subterfuge, Sneaky Casting — a rule of the actor's (`hiddenCasting`) that keeps it hidden when it casts. */
const hasHiddenCasting = actor => actor.items.some(i => contentOf(i).entry?.hiddenCasting === true);

/**
 * Arcana family 4 (`hiddenCasting`): « casting a spell with a Verbal component or making a spell attack doesn't end that condition on you
 * if you end the turn behind Three-Quarters Cover or Total Cover ». The hidden state stays, marked as the Stealth Attack's is: the end of
 * the turn judges the cover (`stealthAttackCheck`). Out of combat there is no turn to end: it stays. Resolves to true if kept.
 */
async function keepHidingWhileCasting(actor, why) {
  const effects = hiddenEffectsOf(actor);
  if ( !effects.length || !actor.isOwner ) return false;
  const fresh = effects.filter(e => !e.getFlag(MODULE_ID, "stealthAttack"));
  if ( fresh.length ) await actor.updateEmbeddedDocuments("ActiveEffect", fresh.map(e => ({ _id: e.id, [`flags.${MODULE_ID}.stealthAttack`]: true })));
  log(`hide: ${actor.name} stays hidden after a ${why} (Sneaky Casting: cover is judged at the end of the turn)`);
  return true;
}

/**
 * §236 : rend l'état caché qu'un jet d'attaque a retiré (Attaque furtive) ; la fin du tour jugera l'abri. Rend true si rendu.
 * C12-i : `plain` — rendu tel quel, sans jugement d'abri en fin de tour (Tireur embusqué : le tir a raté).
 */
export async function restoreHiding(actor, { plain=false }={}) {
  const kept = actor.getFlag(MODULE_ID, "hiddenBeforeAttack");
  if ( !Array.isArray(kept) || !kept.length ) return false;
  await actor.unsetFlag(MODULE_ID, "hiddenBeforeAttack");
  await actor.createEmbeddedDocuments("ActiveEffect", plain ? kept : kept.map(e => foundry.utils.mergeObject(e, { [`flags.${MODULE_ID}.stealthAttack`]: true })));
  Hooks.callAll(`${MODULE_ID}.sneak`, tokensOf(actor)[0] ?? null, true);
  return true;
}

/**
 * §236 : à la fin du tour d'une créature restée cachée par l'Attaque furtive, il lui faut un abri aux trois quarts ou total contre chaque
 * ennemi qui la voit d'ordinaire (vivant, sur la scène) ; sinon l'état prend fin. MJ actif.
 */
async function stealthAttackCheck(combat, prior) {
  const token = combat.combatants.get(prior?.combatantId)?.token;
  const actor = token?.actor;
  const effects = actor ? hiddenEffectsOf(actor).filter(e => e.getFlag(MODULE_ID, "stealthAttack")) : [];
  if ( !effects.length ) return;
  const exposed = token.parent.tokens.filter(t => (t !== token) && t.actor && !isObjectToken(t) && areEnemies(t, token) && ((t.actor.system.attributes?.hp?.value ?? 0) > 0))
    .filter(t => !["threeQuarters", "total"].includes(coverFor(t, token, { quiet: true })?.degree));
  if ( exposed.length ) await endHiding(actor, `Stealth Attack: not behind cover from ${exposed.map(t => t.name).join(", ")}`);
  else {
    await actor.updateEmbeddedDocuments("ActiveEffect", effects.map(e => ({ _id: e.id, [`flags.${MODULE_ID}.stealthAttack`]: new foundry.data.operators.ForcedDeletion() })));
    log(`hide: ${actor.name} stays hidden (Stealth Attack, behind cover)`);
  }
}

/** Le drapeau d'un jet d'attaque sans Attaque furtive ne sert plus : retiré au tour suivant. */
async function forgetKeptHiding(combat, prior) {
  const actor = combat.combatants.get(prior?.combatantId)?.actor;
  if ( actor?.getFlag(MODULE_ID, "hiddenBeforeAttack") ) await actor.unsetFlag(MODULE_ID, "hiddenBeforeAttack");
}

/**
 * Se cacher, selon les règles du monde (l'action est déjà payée, ou hors combat). Rend `{ hidden, total?, reason? }`.
 * @param {Actor} actor
 * @param {TokenDocument|null} token
 */
export async function attemptHide(actor, token=null) {
  const rules = stealthRules();
  const t = token ?? tokensOf(actor)[0] ?? null;
  // Issue #65 : Furtivité non gérée — l'action est prise, le MJ juge ; un avis chez tous, aucun jet, aucun effet.
  if ( rules === "off" ) {
    log(`hide: ${actor.name} hides (stealth rules off: the GM decides)`);
    if ( t ) notice(t, { key: "Retour.Action.CacheMJ" }, "gain", { all: true, action: "hide" });
    ui.notifications.info(loc("Furtivite.MJ", { name: actor.name }));
    return { hidden: false, reason: "off" };
  }
  if ( (rules === "2024") && t && !fighting(t) ) {
    const retry = Number(t.getFlag(MODULE_ID, "hideRetryAt")) || 0;
    if ( Date.now() < retry ) {
      ui.notifications.info(loc("Furtivite.Attendre", { name: actor.name, s: Math.ceil((retry - Date.now()) / 1000) }));
      return { hidden: false, reason: "cooldown" };
    }
  }
  let dc;
  if ( rules === "bg3" ) dc = Number(actor.system?.skills?.ste?.passive) || (10 + (Number(actor.system?.skills?.ste?.total) || 0));
  else {
    // §252 : le verdict attend la fin des dés 3D, puis se voit et s'entend chez tous.
    const rolls = await rolledAndShown(() => actor.rollSkill({ skill: "ste", target: HIDE_DC }, { configure: false }));
    const total = rolls?.[0]?.total;
    if ( !Number.isFinite(total) ) return { hidden: false, reason: "noRoll" };
    if ( total < HIDE_DC ) {
      log(`hide: ${actor.name} fails (${total} vs DC ${HIDE_DC})`);
      if ( t ) notice(t, { key: "Retour.Action.PasCache" }, "refused", { all: true, action: "hide", outcome: "failure" });
      if ( t?.isOwner && !fighting(t) ) await t.setFlag(MODULE_ID, "hideRetryAt", Date.now() + RETRY_MS);
      ui.notifications.info(loc("Furtivite.Rate", { name: actor.name, total }));
      return { hidden: false, total, reason: "failed" };
    }
    dc = total;
  }
  await actor.deleteEmbeddedDocuments("ActiveEffect", hiddenEffectsOf(actor).map(e => e.id));
  await forgetSpotters(actor);
  await actor.createEmbeddedDocuments("ActiveEffect", [hiddenEffectData(dc, loc("Furtivite.Effet", { dc }))]);
  log(`hide: ${actor.name} is hidden (${rules}, DC ${dc} to find them)`);
  ui.notifications.info(loc(rules === "bg3" ? "Furtivite.ReussieBG3" : "Furtivite.Reussie", { name: actor.name, total: dc }));
  if ( t ) notice(t, { key: "Retour.Action.Cache" }, "gain", { all: true, action: "hide", outcome: "success" });
  Hooks.callAll(`${MODULE_ID}.sneak`, t, true);
  return { hidden: true, total: dc };
}

/**
 * Le raccourci et le bouton (§183) : caché → ne plus l'être ; sinon se cacher. Hors combat, sans coût, s'il n'est vu d'aucun ennemi.
 * En combat, l'action Furtivité se prend par son item (légalité et budget) : rend `reason: "inCombat"`.
 */
export async function toggleHidden(token) {
  const doc = token?.document ?? token;
  const actor = doc?.actor;
  if ( !actor || !doc.isOwner ) return { hidden: false, reason: "notOwner" };
  if ( hiddenEffectsOf(actor).length ) { await endHiding(actor, "by hand"); return { hidden: false }; }
  if ( fighting(doc) ) return { hidden: false, reason: "inCombat" };
  if ( stealthRules() === "off" ) return attemptHide(actor, doc);
  const seen = enemiesSeeing(doc) ?? [];
  if ( seen.length ) {
    ui.notifications.info(loc("Furtivite.Vu", { name: actor.name, by: seen.map(s => s.name).join(", ") }));
    return { hidden: false, reason: "seen" };
  }
  return attemptHide(actor, doc);
}

async function onPostUse(activity, usageConfig) {
  const actor = activity.actor;
  if ( !actor ) return;
  // L'item Furtivité, ou une activité qui prend l'action Se cacher (Ruse du Roublard, par une action Bonus : §20).
  if ( takesBasicAction(activity, "hide", usageConfig?.[MODULE_ID]?.basicChoice) ) return attemptHide(actor);
  // Un sort à composante verbale trahit la cachette.
  // Arcana lot 6: not when a rule of the caster waives it (`spellComponents`).
  if ( isSpellCast(activity.item) && activity.item.system.properties?.has("vocal") && !waivedFor(activity, usageConfig).has("vocal") ) {
    // Arcana family 4: Sneaky Casting (`hiddenCasting`) — kept until the end of the turn, where the cover is judged.
    if ( hasHiddenCasting(actor) ) await keepHidingWhileCasting(actor, "spell with a Verbal component");
    else await endHiding(actor, "spell with a Verbal component");
  }
}

/** C12-i : MJ actif — l'attaque d'un Tireur embusqué tranchée : ratée (toutes cibles), il reste caché ; touchée, la cachette gardée est oubliée. */
async function sniperOutcome(resolution) {
  if ( !resolution?.plan?.attack || ![STEPS.DONE, STEPS.MISSED].includes(resolution.step) ) return;
  const from = fromUuidSync(resolution.source ?? "", { strict: false });
  const actor = (from?.documentName === "Actor") ? from : (from?.actor ?? null);
  if ( !actor || !hasSniper(actor) ) return;
  // §435 : un tir raté se tranche avant même que dnd5e appelle `dnd5e.rollAttackV2` (vu au banc : l'issue « missed » publiée, l'état
  // caché encore là, pas de drapeau) — la fin de cachette du jet n'a pas commencé. L'attendre (3 s au plus), sinon le Tireur embusqué
  // perdait sa cachette sur un raté.
  for ( const stop = Date.now() + 3000; !endings.has(actor.uuid) && !actor.getFlag(MODULE_ID, "hiddenBeforeAttack")
    && hiddenEffectsOf(actor).length && (Date.now() < stop); ) await new Promise(r => setTimeout(r, 100));
  await endings.get(actor.uuid)?.catch(() => {});   // silent: chaining only, the previous step reports its own failure
  if ( !actor.getFlag(MODULE_ID, "hiddenBeforeAttack") ) return;
  const missed = (resolution.targets ?? []).every(t => !t.hit);
  if ( missed && await restoreHiding(actor, { plain: true }) ) { log(`hide: ${actor.name} missed from hiding — still hidden (Skulker)`); return; }
  // Touchée : l'Attaque furtive (Roublard) peut encore la rendre ; sinon, la cachette gardée ne sert plus.
  if ( !hasStealthAttack(actor) ) await actor.unsetFlag(MODULE_ID, "hiddenBeforeAttack");
}

export function registerHide() {
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`sniper:${resolution?.id}`, () => sniperOutcome(resolution)), { executor: true, label: "Skulker: hiding not kept" });
  route("dnd5e.postUseActivity", (activity, usageConfig) => { onPostUse(activity, usageConfig).catch(err => console.error(`${MODULE_ID} | hide`, err)); },
    { label: "hide" });
  // « Vous cessez d'être caché aussitôt après… un jet d'attaque » : après le jet, qui a profité de l'invisibilité.
  route("dnd5e.rollAttackV2", (rolls, { subject }={}) => {
    const actor = subject?.actor;
    // Arcana family 4: Sneaky Casting (`hiddenCasting`) — a spell attack keeps the hidden state until the end of the turn.
    const spellAttack = subject?.attack?.type?.classification === "spell";
    if ( actor && spellAttack && hasHiddenCasting(actor) ) keepHidingWhileCasting(actor, "spell attack").catch(err => console.error(`${MODULE_ID} | hide`, err));
    else if ( actor ) endHiding(actor, "attack roll").catch(err => console.error(`${MODULE_ID} | hide`, err));
  }, { label: "hide: ends on attack roll" });
  route("combatTurnChange", (combat, prior) => enqueue(`stealthAttack:${prior?.combatantId}`, async () => { await stealthAttackCheck(combat, prior); await forgetKeptHiding(combat, prior); }),
    { executor: true, label: "Stealth Attack: cover not judged" });
}
