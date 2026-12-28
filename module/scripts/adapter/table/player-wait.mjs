/**
 * §290 : les questions posées à un joueur quand les fenêtres du combat sont sans délai (réglage de monde `combatWindowUnlimited`).
 * Le client qui pose la question (en général le MJ actif) attend aussi longtemps qu'il le faut ; chez un MJ, chaque attente est notée ici
 * — qui, pour quel personnage, quoi, depuis quand — pour sa fenêtre de suivi (ui/player-waits.mjs). « Forcer » demande au client du
 * joueur de résoudre ses fenêtres comme au bout du délai (`forceOpenWindows`, adapter/table/dialogs.mjs) : la question revient avec la
 * réponse par défaut. Un joueur qui se déconnecte : la question échoue aussitôt, comme une absence de réponse.
 *
 * Fenêtres avec délai (réglage par défaut) : la requête du cœur avec ce délai (`user.query`, client/documents/user.mjs) ; §381 : notée elle aussi,
 * pour que le MJ puisse forcer depuis le menu du token.
 */

import { MODULE_ID } from "../../constants.mjs";
import { fromTrusted } from "../../core/engine/requests.mjs";
import { tooLate } from "../../core/table/question-wait.mjs";
import { forceOpenWindows, windowsUnlimited } from "./dialogs.mjs";

export const FORCE_WINDOWS_QUERY = `${MODULE_ID}.forceWindows`;
/**
 * §290 : sur le client qui pose une question à un joueur (en général le MJ actif), quand une attente commence ou finit : `(waits)`, `[{ id,
 * userId, userName, actor, actorName, img, label, since }]`. Lecture seule ; la même liste : `api.waits.list()`.
 */
export const PLAYER_WAITS_HOOK = `${MODULE_ID}.playerWaits`;

/** Sans délai, une question attend au plus ça (la partie a été quittée entre-temps, pas un joueur qui réfléchit). */
const UNLIMITED_TIMEOUT = 3 * 60 * 60 * 1000;
/** Après « Forcer », la question est lâchée si elle n'est pas revenue (fenêtre déjà fermée, client figé). */
const FORCE_GRACE_MS = 4000;

/** Les attentes en cours sur ce client : id → `{ id, userId, actor, label, since, abandon }`. */
const waits = new Map();

const changed = () => Hooks.callAll(PLAYER_WAITS_HOOK, playerWaits());

/** Les attentes en cours, la plus ancienne d'abord. */
export function playerWaits() {
  return [...waits.values()].map(({ abandon, ...w }) => w).sort((a, b) => a.since - b.since);
}

/**
 * Pose la question `name` au joueur `user`, notée pour le suivi du MJ. Avec délai : la requête du cœur, ce délai. Sans délai : attend sans limite.
 * Lève comme `user.query` quand il n'y a pas de réponse (joueur parti, question lâchée).
 * @param {User} user
 * @param {string} name     La requête (`CONFIG.queries`).
 * @param {object} payload
 * @param {object} options
 * @param {number} options.timeout       Le délai de la requête quand les fenêtres en ont un.
 * @param {Actor|null} [options.actor]   Le personnage concerné.
 * @param {string} [options.label]       Ce que le joueur a sous les yeux (« Réaction », « Bouclier »…), déjà traduit.
 */
export async function queryPlayer(user, name, payload, { timeout, actor=null, label="" }={}) {
  // §381 : notée aussi quand les fenêtres ont un délai — le MJ peut forcer depuis le menu du token sans attendre la fin du compte à rebours.
  const unlimited = windowsUnlimited();
  const id = foundry.utils.randomID();
  const { promise: abandoned, reject: abandon } = Promise.withResolvers();
  waits.set(id, { id, userId: user.id, userName: user.name, actor: actor?.uuid ?? null, actorName: actor?.name ?? "",
    img: actor?.img ?? null, label: String(label ?? ""), since: Date.now(), abandon });
  changed();
  // Un joueur qui part ne répondra plus : comme une absence de réponse.
  const watch = setInterval(() => { if ( !user.active ) abandon(new Error(`${user.name} disconnected`)); }, 1000);
  try { return await Promise.race([user.query(name, payload, { timeout: unlimited ? UNLIMITED_TIMEOUT : timeout }), abandoned]); }
  finally {
    clearInterval(watch);
    waits.delete(id);
    changed();
  }
}

/**
 * Le MJ force l'attente `id` : le client du joueur résout ses fenêtres du combat comme au bout du délai. Rend false si elle n'existe plus.
 * @param {string} id
 */
export async function forcePlayerWait(id) {
  const wait = waits.get(id);
  if ( !wait ) return false;
  const user = game.users.get(wait.userId);
  try { if ( user?.active ) await user.query(FORCE_WINDOWS_QUERY, {}, { timeout: FORCE_GRACE_MS }); }
  catch(err) { console.warn(`${MODULE_ID} | forcing ${wait.userName}'s windows`, err); }
  // La réponse par défaut revient d'elle-même ; sinon (aucune fenêtre ouverte chez lui), la question est lâchée.
  setTimeout(() => waits.get(id)?.abandon(new Error(`forced by the GM`)), FORCE_GRACE_MS);
  return true;
}

/** Chez le joueur : le MJ force (requête `FORCE_WINDOWS_QUERY`). Rend le nombre de fenêtres résolues. */
export function handleForceWindows(data, { user=null }={}) {
  // §472 : seul le MJ envoie cette requête dans le jeu ; d'un joueur, elle tombe (refus de sécurité, non forçable).
  if ( !fromTrusted(user) ) { console.warn(`${MODULE_ID} | forceWindows query from ${user.name} refused: only a GM sends it`); return 0; }
  return forceOpenWindows();
}

/**
 * On the side that answers, as the question comes: `late(name)` says whether the asking side no longer waits — and then tells this client that
 * its answer (`name`) came too late.
 * @param {number|null} timeout  The asking side's wait, as the core hands it to the query's handler; null for a question of this very client.
 * @returns {(name: string) => boolean}
 */
export function lateAnswer(timeout) {
  const asked = Date.now();
  return name => {
    if ( !tooLate({ elapsed: Date.now() - asked, timeout }) ) return false;
    ui.notifications.warn(game.i18n.format("DND5ECOMBAT.ReactionTropTard", { name }));
    return true;
  };
}

/** Ce que le joueur a sous les yeux, pour la fenêtre de suivi (`DND5ECOMBAT.Attente.Quoi.<key>`). */
export function waitLabel(key, data={}) {
  return game.i18n.format(`DND5ECOMBAT.Attente.Quoi.${key}`, data);
}
