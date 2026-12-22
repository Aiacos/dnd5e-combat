/**
 * §408 (issue #44, lot 1) : une règle passée outre. Règle de l'utilisateur (2026-11-11) : tout refus du moteur ouvre une fenêtre qui dit
 * pourquoi, propose de faire quand même, et c'est **le joueur** qui décide ; s'il force, le MJ et la table sont **prévenus**, rien de plus
 * (aucun accord à demander).
 *  - issue #178 : réglage de monde `overrideVisibility` (core/engine/forced.mjs `overridePublic`) — quand la dérogation n'est pas publique, le
 *    texte flottant ne part que chez celui qui force et chez les MJ, et le bandeau de la carte n'est montré qu'à eux ;
 *  - le MJ : l'alerte §364 (carte chuchotée aux MJ + bandeau), texte `DND5ECOMBAT.Force.Alerte` — réglage de monde `forcedAlerts` ;
 *  - la table : un texte flottant « Forcé » au-dessus du token, discret, sans son (`notice`, sorte `forced`) ;
 *  - la carte : le drapeau `flags.dnd5e-combat.overridden` (les raisons), posé par l'appelant sur la carte d'utilisation ou de jet et
 *    montré par ui/chat.mjs ;
 *  - hook public `dnd5e-combat.forced` `({ actor, item, reasons, targets, user })`, appelé avant tout : un voisin qui rend `false` prend
 *    l'avertissement à sa charge (ni alerte, ni texte flottant).
 * Appelé sur le client de celui qui force, au moment où il choisit.
 */

import { MODULE_ID } from "../../constants.mjs";
import { alertGM, gmAlertsOn } from "../table/gm-alert.mjs";
import { REFUSAL_MODES, refusalOutcome, OVERRIDE_VISIBILITY_MODES, overridePublic, overrideShown } from "../../core/engine/forced.mjs";
import { log, loc, notice } from "../shared.mjs";

/**
 * §408 : sur le client de celui qui passe outre un refus du moteur, avant tout avertissement : `({ actor, item, reasons, targets, user })`.
 * Annulable : `false` et le moteur ne prévient personne (ni texte flottant, ni alerte au MJ).
 */
export const FORCED_HOOK = `${MODULE_ID}.forced`;
/** Réglage de monde : prévenir le MJ quand un joueur passe outre (la table voit toujours le texte flottant). */
export const FORCED_ALERTS_SETTING = "forcedAlerts";

/** Issue #178 : réglage de monde « Dérogations visibles par » — toute la table, pas celles du MJ, MJ seulement. */
export const OVERRIDE_VISIBILITY_SETTING = "overrideVisibility";

function visibility() {
  try { return game.settings.get(MODULE_ID, OVERRIDE_VISIBILITY_SETTING) ?? "all"; } catch { return "all"; }
}

/**
 * Issue #178 : ce client montre-t-il le bandeau « Règle passée outre » de cette carte ? Qui a forcé : l'auteur de la carte (elle est créée
 * sur le poste de celui qui agit).
 * @param {ChatMessage} message
 */
export function overriddenShownOn(message) {
  return overrideShown(visibility(), { byGM: message?.author?.isGM === true, viewerIsGM: game.user?.isGM === true,
    viewerIsAuthor: !!message?.author && (message.author.id === game.user?.id) });
}

/** §417 : réglage de monde « Action impossible » — fenêtre, simple avertissement, refus strict pour les joueurs, aucun contrôle. */
export const REFUSAL_SETTING = "refusalMode";

/** §417 : ce que devient un refus pour ce client (core/engine/forced.mjs, `refusalOutcome`). */
export function refusal() {
  let mode = "level";
  try { mode = game.settings.get(MODULE_ID, REFUSAL_SETTING); } catch { /* réglage pas encore déclaré */ }
  return refusalOutcome(mode, { isGM: game.user?.isGM === true });
}

function forcedAlertsOn() {
  try { return game.settings.get(MODULE_ID, FORCED_ALERTS_SETTING) !== false; } catch { return true; }
}

/** Le token qui agit pour cet acteur sur la scène affichée (celui de la carte si on l'a), ou null. */
function tokenOf(actor, token=null) {
  if ( token ) return token.document ?? token;
  return actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null;
}

/**
 * Prévient le MJ et la table qu'une règle a été passée outre.
 * @param {object} forced
 * @param {Actor5e|null} forced.actor         Qui agit.
 * @param {Item5e|string|null} [forced.item]  Ce qui est utilisé (ou son nom).
 * @param {string[]} forced.reasons            Les raisons de la fenêtre, déjà traduites.
 * @param {string[]} [forced.targets]          Les noms des cibles désignées.
 * @param {TokenDocument|Token|null} [forced.token]
 * @returns {Promise<boolean>}  vrai si l'avertissement est parti.
 */
export async function reportForced({ actor, item=null, reasons, targets=[], token=null }) {
  if ( !reasons?.length || !refusal().report ) return false;   // §417 : « aucun contrôle » — personne n'est prévenu
  const itemName = (typeof item === "string") ? item : (item?.name ?? "");
  if ( Hooks.call(FORCED_HOOK, { actor, item, reasons, targets, user: game.user }) === false ) return false;
  log(`rule overridden by ${game.user.name}: ${itemName || "?"} (${actor?.name ?? "?"}) — ${reasons.join(" | ")}`);
  const where = tokenOf(actor, token);
  // Issue #178 : publique, toute la table la voit ; sinon celui qui force et les MJ seulement. Un texte discret, sans son ni éclat
  // (demande de l'utilisateur, 2026-11-21 : le retour sur le token était trop présent).
  const open = overridePublic(visibility(), { byGM: game.user?.isGM === true });
  if ( where ) notice(where, { key: "Retour.Force" }, "forced", { all: true, gmOnly: !open, action: "overridden", outcome: "success", sound: null });
  if ( forcedAlertsOn() && gmAlertsOn() ) {
    // §412 : un geste sans objet (un déplacement, une escalade) — « … pour {actor} : {reasons} », sans « — » vide.
    // MNU-109: the reasons were written for the player, who may read « Creature »; the GM reads the names they lack.
    const about = itemName ? targets : targets.filter(name => !reasons.some(r => r.includes(name)));
    const key = itemName ? (about.length ? "Force.AlerteCibles" : "Force.Alerte") : "Force.AlerteSansObjet";
    // No text of its own for « about whom » without an item: the sentence every language already has, the names after who acts.
    const who = (!itemName && about.length) ? `${actor?.name ?? ""} (${about.join(", ")})` : (actor?.name ?? "");
    const text = loc(key, {
      user: game.user.name, item: itemName, actor: who, targets: about.join(", "), reasons: reasons.join(" · ") });
    await alertGM({ text, item: itemName || null, actor });
  }
  return true;
}

/** Les raisons à porter sur la carte (drapeau `overridden`) : une liste courte, telle quelle. */
export function overriddenFlag(reasons) {
  return (reasons ?? []).map(r => String(r)).slice(0, 12);
}

export function registerForced() {
  game.settings.register(MODULE_ID, REFUSAL_SETTING, { scope: "world", config: true, type: String, default: "level",
    name: `DND5ECOMBAT.Reglage.${REFUSAL_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${REFUSAL_SETTING}.Aide`,
    choices: Object.fromEntries(REFUSAL_MODES.map(m => [m, `DND5ECOMBAT.Reglage.${REFUSAL_SETTING}.${m}`])) });
  game.settings.register(MODULE_ID, OVERRIDE_VISIBILITY_SETTING, { scope: "world", config: true, type: String, default: "all",
    name: `DND5ECOMBAT.Reglage.${OVERRIDE_VISIBILITY_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${OVERRIDE_VISIBILITY_SETTING}.Aide`,
    choices: Object.fromEntries(OVERRIDE_VISIBILITY_MODES.map(m => [m, `DND5ECOMBAT.Reglage.${OVERRIDE_VISIBILITY_SETTING}.${m}`])),
    onChange: () => ui.chat?.render?.() });
  game.settings.register(MODULE_ID, FORCED_ALERTS_SETTING, { scope: "world", config: true, type: Boolean, default: true,
    name: `DND5ECOMBAT.Reglage.${FORCED_ALERTS_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${FORCED_ALERTS_SETTING}.Aide` });
}
