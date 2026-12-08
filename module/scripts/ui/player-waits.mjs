/**
 * §421 : le panneau « File du MJ » (l'ancienne fenêtre de suivi du §290) — en trois parts, ce que le moteur demande au MJ, les joueurs
 * qu'il attend (qui, pour quel personnage, quoi, depuis combien de temps, « Forcer »), et les actions bloquées par un auteur parti
 * (« Lancer à sa place »). La file elle-même : runtime/table/gm-queue.mjs.
 *
 * Il s'ouvre de lui-même chez un MJ quand la partie est retenue : une action bloquée, ou un joueur attendu au-delà du délai des fenêtres
 * du combat (possible seulement quand elles sont sans délai — avec un délai, elles se résolvent seules). `api.queue.open()` (ou
 * `api.waits.open()`) le rouvre. Les fenêtres du MJ continuent de s'ouvrir comme avant : le panneau en tient la liste, il ne les remplace pas.
 *
 * Since §568 it no longer closes itself when the queue empties: it stays where the GM put it and fades (class `das-queue-empty`, see the
 * CSS) until hovered; the next line brings it back to full opacity. Only the GM closes it.
 */
export const EMPTY_CLASS = "das-queue-empty";

import { GM_QUEUE_HOOK, queue, refreshQueue, forceLine, rollBlocked, answerLine, closeLine } from "../runtime/table/gm-queue.mjs";
import { combatWindowSeconds, windowsUnlimited } from "../adapter/table/dialogs.mjs";
import { openTracker } from "./group-roll-tracker.mjs";
import { route } from "../runtime/router.mjs";
import { loc, esc } from "../runtime/shared.mjs";

const WINDOW_ID = "das-player-waits";
/** Les lignes que le MJ a écartées en fermant le panneau (il ne se rouvre pas pour elles). */
const dismissed = new Set();
let tick = null;
let opener = null;

const elapsed = since => Math.max(0, Math.round((Date.now() - since) / 1000));
/** Le nom et l'image du personnage d'une ligne (lus sur ce client : la ligne ne porte que son uuid). */
const actorOf = line => (line.actor ? fromUuidSync(line.actor, { strict: false }) : null);
const what = line => line.label || loc(`File.Sorte.${line.kind}`);

function row(line, button) {
  const actor = actorOf(line);
  return `<li class="das-wait">
    <img src="${esc(actor?.img ?? "icons/svg/mystery-man.svg")}" alt="">
    <div class="das-wait__text"><strong>${esc(line.userName)}</strong>${actor?.name ? ` <span class="das-muted">(${esc(actor.name)})</span>` : ""}
      <small>${esc(what(line))}</small></div>
    <span class="das-wait__time" data-since="${line.since}">${esc(loc("Attente.Depuis", { n: elapsed(line.since) }))}</span>
    ${button}
  </li>`;
}

/**
 * §422 : une demande faite au MJ — la créature concernée en tête (le MJ sait que c'est lui : son nom de compte n'apprend rien), ce que la
 * fenêtre demande, et ses boutons : cliquer ici, c'est cliquer dans la fenêtre. Sans fenêtre connue de ce poste (une demande ouverte chez
 * un autre MJ), la ligne seule.
 */
function mineRow(line) {
  const actor = actorOf(line);
  const title = actor?.name ?? loc("File.MJ");
  const buttons = (line.prompt?.buttons ?? []).map(b => `<button type="button" data-action="answer" data-id="${esc(line.id)}" data-choice="${esc(b.action)}">
    ${b.icon ? `<i class="${esc(b.icon)}"></i>` : ""}${esc(b.label)}</button>`).join("");
  return `<li class="das-wait das-wait--mine">
    <img src="${esc(actor?.img ?? "icons/svg/mystery-man.svg")}" alt="">
    <div class="das-wait__text"><strong>${esc(title)}</strong>
      <small>${esc(line.prompt?.text || what(line))}</small></div>
    <span class="das-wait__time" data-since="${line.since}">${esc(loc("Attente.Depuis", { n: elapsed(line.since) }))}</span>
    ${buttons ? `<div class="das-wait__answers">${buttons}</div>`
      : `<span class="das-muted das-wait__note" data-tooltip="${esc(loc("File.MaFenetre"))}"><i class="fa-solid fa-window-restore"></i></span>`}
  </li>`;
}

/**
 * §423 : une demande de jets (§242) — une seule ligne : le test, combien de personnages sont attendus, et le renvoi vers « Jets en
 * cours », la fenêtre qui en montre le détail. « Lancer pour ceux qui tardent » fait ici ce que fait le bouton du suivi.
 */
function groupRow(line) {
  return `<li class="das-wait das-wait--mine">
    <img src="icons/svg/d20-highlight.svg" alt="">
    <div class="das-wait__text"><strong>${esc(line.label)}</strong>
      <small>${esc(loc(line.count === 1 ? "File.AttenduUn" : "File.Attendus", { count: line.count }))}${line.userName ? ` — ${esc(line.userName)}` : ""}</small></div>
    <span class="das-wait__time" data-since="${line.since}">${esc(loc("Attente.Depuis", { n: elapsed(line.since) }))}</span>
    <div class="das-wait__answers">
      <button type="button" data-action="tracker"><i class="fa-solid fa-dice-d20"></i>${esc(loc("File.VoirSuivi"))}</button>
      <button type="button" data-action="force" data-id="${esc(line.id)}"><i class="fa-solid fa-forward"></i>${esc(loc("JetGroupe.Suivi.LancerTous", { count: line.count }))}</button>
      <button type="button" data-action="closeRequest" data-id="${esc(line.id)}" data-tooltip="${esc(loc("JetGroupe.Clore.Aide"))}"><i class="fa-solid fa-ban"></i>${esc(loc("JetGroupe.Clore.Bouton"))}</button>
    </div>
  </li>`;
}

let WaitsClass = null;
const WaitsApp = () => WaitsClass ??= class PlayerWaits extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: WINDOW_ID,
    classes: ["das-player-waits", "das-themed"],
    window: { icon: "fa-solid fa-list-check", resizable: true },
    position: { width: 440, height: "auto" },
    actions: { force: PlayerWaits.#force, forceAll: PlayerWaits.#forceAll, roll: PlayerWaits.#roll, answer: PlayerWaits.#answer, tracker: PlayerWaits.#tracker,
      closeRequest: PlayerWaits.#closeRequest }
  };

  get title() {
    return loc("Attente.Titre");
  }

  async _renderHTML() {
    const q = queue();
    if ( !q.count ) return `<p class="das-muted">${esc(loc("Attente.Aucune"))}</p>`;
    const section = (title, rows) => (rows.length ? `<h4 class="das-queue__title">${esc(loc(title))}</h4><ul class="das-waits">${rows.join("")}</ul>` : "");
    const mine = q.mine.map(mineRow);
    // §422 : un jet demandé (§242) — le bouton est celui de la fenêtre de suivi des jets, « Lancer pour lui ».
    const players = q.players.map(l => (l.source === "group") ? groupRow(l) : row(l, l.groupRoll
      ? `<button type="button" data-action="force" data-id="${esc(l.id)}"><i class="fa-solid fa-dice-d20"></i>${esc(loc("JetGroupe.Suivi.LancerPour", { name: actorOf(l)?.name ?? l.userName }))}</button>`
      : `<button type="button" data-action="force" data-id="${esc(l.id)}" data-tooltip="${esc(loc("Attente.ForcerAide"))}">
      <i class="fa-solid fa-forward"></i>${esc(loc("Attente.Forcer"))}</button>`));
    const blocked = q.blocked.map(b => `<li class="das-wait das-wait--blocked">
      <img src="${esc(actorOf(b)?.img ?? "icons/svg/mystery-man.svg")}" alt="">
      <div class="das-wait__text"><strong>${esc(loc("File.Parti", { name: b.userName }))}</strong>
        <small>${esc(loc(b.heal ? "File.Soin" : "File.Jet", { item: b.item }))}${b.actorName ? ` — ${esc(b.actorName)}` : ""}</small></div>
      <button type="button" data-action="roll" data-id="${esc(b.id)}" data-tooltip="${esc(loc("File.LancerAide"))}">
        <i class="fa-solid fa-dice-d20"></i>${esc(loc("File.Lancer"))}</button>
    </li>`);
    const all = q.players.length > 1 ? `<footer><button type="button" data-action="forceAll"><i class="fa-solid fa-forward-fast"></i>
      ${esc(loc("Attente.ForcerTout", { count: q.players.length }))}</button></footer>` : "";
    return `${section("File.Bloque", blocked)}${section("File.Moi", mine)}${section("File.Joueurs", players)}${all}`;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
  }

  _onRender(context, options) {
    // The toolbar badge always says what the panel lists.
    const q = queue();
    showCount(q);
    // §568: empty, the panel stays open but fades until hovered. A panel just opened is first shown at full opacity: a class set on
    // the first frame would skip the CSS transition (and its delay), so it is set a moment later.
    if ( options?.isFirstRender && !q.count ) setTimeout(() => this.element?.classList.toggle(EMPTY_CLASS, !queue().count), 50);
    else this.element?.classList.toggle(EMPTY_CLASS, !q.count);
    // Le temps d'attente avance chaque seconde, sans tout redessiner.
    clearInterval(tick);
    tick = setInterval(() => {
      for ( const el of this.element?.querySelectorAll(".das-wait__time") ?? [] ) {
        el.textContent = loc("Attente.Depuis", { n: elapsed(Number(el.dataset.since)) });
      }
    }, 1000);
  }

  _onClose() {
    clearInterval(tick);
    tick = null;
    const q = queue();
    for ( const l of [...q.players, ...q.blocked] ) dismissed.add(l.id);
  }

  static async #force(event, target) {
    target.disabled = true;
    await forceLine(target.dataset.id);
  }

  static async #forceAll(event, target) {
    target.disabled = true;
    for ( const l of queue().players ) await forceLine(l.id);
  }

  static async #roll(event, target) {
    target.disabled = true;
    await rollBlocked(target.dataset.id);
  }

  /** §638: a requested roll nobody will make — the GM closes it. */
  static async #closeRequest(event, target) {
    target.disabled = true;
    await closeLine(target.dataset.id);
  }

  static #tracker() {
    openTracker();
  }

  static #answer(event, target) {
    target.disabled = true;
    answerLine(target.dataset.id, target.dataset.choice);
  }
};

/** Ouvre (ou ramène devant) le panneau « File du MJ », MJ seulement. */
export function openPlayerWaits() {
  if ( !game.user.isGM ) return null;
  const open = foundry.applications.instances.get(WINDOW_ID);
  if ( open ) {
    open.render({ force: true });
    open.bringToFront?.();
    return open;
  }
  const app = new (WaitsApp())();
  app.render({ force: true });
  return app;
}

/**
 * La file a changé : le panneau ouvert se redessine (vide, il reste ouvert et s'estompe — §568) ; sinon il s'ouvre quand la partie est retenue —
 * une action bloquée tout de suite, un joueur attendu au-delà du délai des fenêtres (fenêtres sans délai seulement). Les demandes faites
 * au MJ lui-même n'ouvrent pas le panneau : leur fenêtre est déjà devant lui.
 */
function onQueueChanged(q) {
  if ( !game.user.isGM ) return;
  const app = foundry.applications.instances.get(WINDOW_ID);
  clearTimeout(opener);
  const held = [...q.players, ...q.blocked];
  for ( const id of [...dismissed] ) if ( !held.some(l => l.id === id) ) dismissed.delete(id);
  if ( app ) return void app.render();
  if ( !windowsUnlimited() ) return;   // avec un délai, rien ne retient la partie : la fenêtre se résout, le jet d'un absent est lancé
  if ( q.blocked.some(l => !dismissed.has(l.id)) ) return void openPlayerWaits();
  // §422 : un jet demandé a déjà sa fenêtre de suivi à l'écran — il n'ouvre pas le panneau.
  const pending = q.players.filter(l => !dismissed.has(l.id) && !l.groupRoll);
  if ( !pending.length ) return;
  const due = pending[0].since + (combatWindowSeconds() * 1000) - Date.now();
  opener = setTimeout(() => {
    if ( queue().players.some(l => !dismissed.has(l.id) && !l.groupRoll) ) openPlayerWaits();
  }, Math.max(0, due));
}

const TOOL = "das-gm-queue";

/**
 * §427 : la pastille du bouton « File du MJ » (barre d'outils des tokens) — combien de lignes attendent. Posée sur le bouton lui-même :
 * rien n'est redessiné.
 */
function showCount(q=null) {
  if ( !game.user?.isGM ) return;
  const button = document.querySelector(`#scene-controls [data-tool="${TOOL}"]`);
  if ( !button ) return;
  // Never a count of its own: the queue announced (or refreshed now, which announces it if it changed).
  const count = (q ?? refreshQueue()).count;
  button.classList.toggle("das-queue-waiting", count > 0);
  if ( count > 0 ) button.dataset.count = String(count);
  else delete button.dataset.count;
}

export function registerPlayerWaitsUI() {
  route(GM_QUEUE_HOOK, q => { onQueueChanged(q); showCount(q); }, { always: true, label: "GM queue: panel not refreshed" });
  // §427 : un bouton pour ouvrir la File à la main (elle ne s'ouvre seule que quand la partie est retenue), à côté de « Lancer un combat ».
  route("getSceneControlButtons", controls => {
    const tokens = controls.tokens;
    if ( !tokens?.tools || !game.user.isGM ) return;
    const last = Math.max(0, ...Object.values(tokens.tools).map(t => t.order ?? 0));
    tokens.tools[TOOL] = {
      name: TOOL, order: last + 1, icon: "fa-solid fa-list-check", title: "DND5ECOMBAT.Attente.Titre",
      button: true, visible: true,
      onChange: () => { openPlayerWaits(); }
    };
  }, { always: true, label: "GM queue: tool" });
  route("renderSceneControls", () => showCount(), { always: true, label: "GM queue: count on the tool" });
}
