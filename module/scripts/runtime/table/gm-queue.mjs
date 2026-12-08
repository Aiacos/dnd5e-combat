/**
 * §421 : la « File du MJ » (core/table/gm-queue.mjs) côté Foundry — ce que le MJ doit décider, les joueurs qu'il attend, les actions bloquées
 * par un auteur parti ; et ses deux gestes : forcer la fenêtre d'un joueur, lancer à la place d'un absent.
 *
 * Complément du retour à la table, pas son remplaçant : le sablier au-dessus des tokens et le bandeau « Le MJ décide… »
 * (ui/awaiting.mjs) disent aux joueurs qu'on attend quelqu'un ; la file dit au MJ qui, pour quoi, et lui donne la main.
 *
 * Forcer : toute fenêtre du combat ouverte sur un client s'y inscrit (`expireLater`, adapter/table/dialogs.mjs), qu'elle vienne d'une question
 * du MJ ou qu'elle se soit ouverte d'elle-même chez l'auteur (dégâts au clic, châtiment, Attaque sournoise, coup critique) : le MJ
 * demande au client du joueur de les résoudre comme au bout du délai. Avant ce §, seules les questions posées par le MJ avaient une
 * ligne à forcer ; une fenêtre ouverte chez l'auteur, sans délai, n'avait pas d'issue.
 */
import { MODULE_ID } from "../../constants.mjs";
import { gmQueue, queueSignature } from "../../core/table/gm-queue.mjs";
import { AWAITING_HOOK, awaitingList, awaitingLabels } from "../../adapter/table/awaiting.mjs";
import { FORCE_WINDOWS_QUERY, PLAYER_WAITS_HOOK, forcePlayerWait, playerWaits } from "../../adapter/table/player-wait.mjs";
import { combatWindowSeconds, windowsUnlimited, PROMPTS_HOOK, localPrompts, answerPrompt } from "../../adapter/table/dialogs.mjs";
import { requestOf, viewOf, testTitle, isClosed } from "../../adapter/rolls/group-roll.mjs";
import { forceGroupRoll, closeGroupRoll } from "../rolls/group-roll.mjs";
import { blockedRolls, rollForAbsent } from "../engine/engine.mjs";
import { route } from "../router.mjs";
import { log, notice, tokenOfActor, isExecutor } from "../shared.mjs";

/**
 * §421 : chez un MJ, quand une ligne de sa file arrive, part ou reçoit son libellé : `(queue)`, `{ mine, players, blocked, count }` —
 * ce que le moteur lui demande, les joueurs attendus, les actions dont l'auteur est parti. Une ligne :
 * `{ id, userId, userName, actor, kind, label, since, seconds, waitIds }`. Lecture seule ; la même file : `api.queue.list()`.
 */
export const GM_QUEUE_HOOK = `${MODULE_ID}.gmQueue`;

/** Le délai laissé au client d'un joueur pour résoudre ses fenêtres quand le MJ force. */
const FORCE_GRACE_MS = 4000;

/**
 * MJ : la file — `{ mine, players, blocked, count }` (ce que le moteur lui demande, les joueurs attendus, les actions dont l'auteur est
 * parti) ; vide chez un joueur. Une ligne : `{ id, userId, userName, actor, kind, label, since, seconds, waitIds }`.
 */
export function queue() {
  if ( !game.user?.isGM ) return gmQueue();
  return gmQueue({ awaiting: awaitingList(), waits: playerWaits(), blocked: blockedRolls(), prompts: localPrompts(), groupRolls: pendingGroupRolls(),
    labels: awaitingLabels() });
}

/** §422 : les jets demandés par le MJ (§242) que quelqu'un n'a pas encore lancés — `{ messageId, actor, label }`, parmi les derniers messages. */
function pendingGroupRolls() {
  const pending = [];
  for ( const message of game.messages?.contents.slice(-GROUP_LOOKBACK) ?? [] ) {
    // §638: a request the GM closed waits for no one.
    if ( !requestOf(message) || isClosed(message) ) continue;
    const view = viewOf(message);
    for ( const entry of view?.entries ?? [] ) {
      if ( entry.status !== "rolled" ) pending.push({ messageId: view.id, actor: entry.uuid, label: testTitle(view.request), since: message.timestamp ?? 0 });
    }
  }
  return pending;
}
const GROUP_LOOKBACK = 50;

let last = "";
/**
 * Recomputes the queue; when it differs from the last one announced, `GM_QUEUE_HOOK` fires. Returns the queue (empty at a player).
 * 2026-11-28 (badge left at « 1 » on an empty queue): every reader that shows the queue goes through here, so what it shows and what
 * the next change is compared with are the same snapshot — the toolbar badge used to recompute on its own at each toolbar render
 * without moving `last`, and a line that came and went between two announcements left it lit for good.
 */
export function refreshQueue() {
  if ( !game.user?.isGM ) return gmQueue();
  const now = queue();
  const signature = queueSignature(now);
  if ( signature !== last ) {
    last = signature;
    Hooks.callAll(GM_QUEUE_HOOK, now);
  }
  return now;
}
const changed = () => { refreshQueue(); };

/**
 * Chat messages carry two parts of the queue (the requested rolls, §423, and the rolls due by an absent author, §421): a message created,
 * changed or deleted may add or remove a line. Grouped: one refresh after a burst of messages.
 */
let chatTimer = null;
function chatChanged() {
  if ( !game.user?.isGM ) return;
  clearTimeout(chatTimer);
  chatTimer = setTimeout(() => { chatTimer = null; refreshQueue(); }, CHAT_REFRESH_MS);
}
const CHAT_REFRESH_MS = 100;

/**
 * Le MJ force la ligne `id` de « J'attends un joueur » : sa fenêtre se ferme chez lui avec la réponse que le délai aurait donnée. La table
 * le voit (texte au-dessus du token). Rend false si la ligne n'existe plus, ou chez un joueur.
 * @param {string} id
 */
export async function forceLine(id) {
  if ( !game.user.isGM ) return false;
  const line = queue().players.find(l => l.id === id);
  if ( !line ) return false;
  // §423 : une demande de jets — « Lancer pour ceux qui tardent », comme la fenêtre de suivi des jets : chaque jet est fait ici.
  if ( line.source === "group" ) {
    log(`group roll forced from the GM queue (${line.label}, ${line.actors.length} waiting)`);
    let rolled = false;
    for ( const actor of line.actors ) rolled = (await forceGroupRoll(line.groupRoll, actor)) || rolled;
    changed();
    return rolled;
  }
  const actor = line.actor ? await fromUuid(line.actor) : null;
  const token = tokenOfActor(actor);
  if ( token ) notice(token, { key: "Attente.Avis", data: { name: line.userName } }, "refused", { all: true, action: "forced", outcome: "success" });
  log(`${line.userName}'s window forced by the GM (${line.label || line.kind})`);
  // §422 : un jet demandé — « Lancer pour lui », comme la fenêtre de suivi des jets : le jet est fait ici, sa fenêtre se ferme chez lui.
  if ( line.groupRoll ) return forceGroupRoll(line.groupRoll, line.actor);
  // Une question posée par ce client : elle sait se lâcher si la réponse ne revient pas (adapter/table/player-wait.mjs).
  if ( line.waitIds.length ) {
    for ( const waitId of line.waitIds ) await forcePlayerWait(waitId);
    return true;
  }
  const user = game.users.get(line.userId);
  try { if ( user?.active ) await user.query(FORCE_WINDOWS_QUERY, {}, { timeout: FORCE_GRACE_MS }); }
  catch(err) { console.warn(`${MODULE_ID} | forcing ${line.userName}'s windows`, err); }
  return true;
}

/**
 * §638 (Fanarie): the GM closes the requested-roll line `id` of « Waiting for a player » (`group:<card id>`): nobody is waited for
 * any more (`api.rolls.close`). Returns false when the line is not a request any more, or at a player.
 * @param {string} id
 */
export async function closeLine(id) {
  if ( !game.user.isGM ) return false;
  const line = queue().players.find(l => l.id === id);
  if ( !line?.groupRoll || (line.source !== "group") ) return false;
  const closed = await closeGroupRoll(line.groupRoll);
  changed();
  return closed;
}

/**
 * §422 : le MJ répond depuis sa file à ce que le moteur lui demande — le bouton `action` de la fenêtre de la ligne `id` de `mine`, comme
 * s'il l'avait cliqué dans la fenêtre. Rend false si la ligne n'a pas (ou plus) de fenêtre sur ce poste.
 * @param {string} id
 * @param {string} action
 */
export function answerLine(id, action) {
  if ( !game.user.isGM ) return false;
  const line = queue().mine.find(l => l.id === id);
  return line?.prompt ? answerPrompt(line.prompt.id, action) : false;
}

/**
 * Le MJ lance à la place d'un auteur parti le jet que doit la ligne `id` de « Bloqué » (ou l'identifiant de son message). MJ actif.
 * @param {string} id
 */
export async function rollBlocked(id) {
  const done = await rollForAbsent(String(id ?? "").replace(/^blocked:/, ""));
  changed();
  return done;
}

export function registerGmQueue() {
  const always = { always: true };
  route(AWAITING_HOOK, changed, { ...always, label: "GM queue: not refreshed (awaiting)" });
  route(PLAYER_WAITS_HOOK, changed, { ...always, label: "GM queue: not refreshed (waits)" });
  route(PROMPTS_HOOK, changed, { ...always, label: "GM queue: not refreshed (windows of this client)" });
  // Une résolution qui avance peut lever un blocage (le jet est arrivé).
  // A resolution that moves on may lift a block; a requested roll's card gets its results; a message deleted takes its lines away.
  route("createChatMessage", chatChanged, { ...always, label: "GM queue: not refreshed (new message)" });
  route("updateChatMessage", chatChanged, { ...always, label: "GM queue: not refreshed (message changed)" });
  route("deleteChatMessage", chatChanged, { ...always, label: "GM queue: not refreshed (message deleted)" });
  route("userConnected", (user, connected) => {
    changed();
    if ( connected || !isExecutor() ) return;
    // « Les fenêtres du combat ne retiennent pas la partie » : avec un délai, le jet qu'un joueur parti devait est lancé pour lui au bout
    // de ce délai. Sans délai, c'est le MJ qui décide, depuis sa file (« Bloqué »).
    if ( windowsUnlimited() ) return;
    setTimeout(async () => {
      if ( game.users.get(user.id)?.active ) return;   // revenu entre-temps : c'est à lui
      for ( const stuck of blockedRolls().filter(b => b.userId === user.id) ) {
        log(`${user.name} left with a roll due (${stuck.item}): rolled for them`);
        await rollForAbsent(stuck.messageId);
      }
      changed();
    }, combatWindowSeconds() * 1000);
  }, { ...always, label: "GM queue: a roll due by a player who left" });
}
