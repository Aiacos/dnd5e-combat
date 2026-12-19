/**
 * §397 : la fenêtre « Lancer un combat » (MJ) et son bouton dans la barre d'outils des tokens (masquable : réglage `combatLaunchButton`).
 * La macro « Lancer un combat » du compendium « Outils du MJ » et `api.combatLaunch.open()` l'ouvrent aussi. Ouvrir met le jeu en pause
 * (runtime/turn/combat-launch.mjs `beginLaunch`) ; fermer sans lancer la lève.
 */

import { MODULE_ID } from "../constants.mjs";
import { launchCandidates, existingCombat, beginLaunch, cancelLaunch, launchCombat, LAUNCH_BUTTON, LAUNCH_PLAYLIST } from "../runtime/turn/combat-launch.mjs";
import { route } from "../runtime/router.mjs";
import { loc, esc, logQuiet } from "../runtime/shared.mjs";
import { showLaunchFrames, clearLaunchFrames, hoverLaunchToken, locateLaunchToken, registerLaunchCanvas } from "./combat-launch-canvas.mjs";

const windowId = "das-combat-launch";
let LaunchClass = null;

const LaunchApp = () => LaunchClass ??= class CombatLaunchApp extends foundry.applications.api.ApplicationV2 {
  constructor(options={}) {
    super({ ...options, id: windowId });
    this.launched = false;
    this.chosen = new Map();
    this.locked = new Set();
    this.refreshLists();
    let playlist = "";
    try { playlist = game.settings.get(MODULE_ID, LAUNCH_PLAYLIST) ?? ""; } catch { /* silent: setting not registered yet */ }
    this.values = { npcAuto: true, grouped: false, playlist: game.playlists.has(playlist) ? playlist : "" };
  }

  static DEFAULT_OPTIONS = {
    classes: ["das-screen", "das-themed", "das-group-roll", "das-combat-launch"],
    window: { icon: "fa-solid fa-swords", resizable: true },
    position: { width: 620, height: "auto" },
    actions: {
      launch: CombatLaunchApp.#launch,
      pick: CombatLaunchApp.#pick,
      toggle: CombatLaunchApp.#toggle,
      surprise: CombatLaunchApp.#surprise,
      mask: CombatLaunchApp.#mask,
      locate: CombatLaunchApp.#locate
    }
  };

  get title() {
    return loc("Lancement.Titre");
  }

  /**
   * Reads the lists again, keeping the GM's choices. A creature already in the tracker (token HUD, tracker) is checked and locked, and
   * masked as the tracker says; one the HUD took out of the tracker is unchecked. A creature new to the lists gets its defaults
   * (`masked`: core/turn/combat-launch.mjs `defaultMasked`). `touched`: the GM chose the mask; otherwise the launch applies the default.
   */
  refreshLists() {
    this.lists = launchCandidates();
    const locked = new Set();
    const fresh = e => ({ on: e.checked, surprised: false, masked: e.masked, touched: false });
    for ( const list of Object.values(this.lists) ) for ( const e of list ) {
      const c = this.chosen.get(e.uuid);
      if ( e.locked ) {
        locked.add(e.uuid);
        this.chosen.set(e.uuid, { on: true, surprised: c?.surprised ?? false, masked: e.masked, touched: false });
      }
      else if ( !c || this.locked.has(e.uuid) ) this.chosen.set(e.uuid, { ...fresh(e), on: c ? false : e.checked });
      else if ( !c.touched ) c.masked = e.masked;
    }
    this.locked = locked;
    this.ids = new Map(Object.values(this.lists).flat().map(e => [e.uuid, e.id]));
  }

  /** Une liste : une grille de vignettes — clic sur le portrait = participe ou non, « ! » = surpris (choix de l'utilisateur, 2026-11-07). */
  #section(key, list) {
    const tiles = list.map(e => {
      const c = this.chosen.get(e.uuid) ?? { on: false, surprised: false, masked: false };
      const notes = [];
      if ( e.summon === "after" ) notes.push(["fa-link", loc("Lancement.ApresMaitre")]);
      else if ( e.summon === "own" ) notes.push(["fa-paw", loc("Lancement.Invocation")]);
      if ( e.locked ) notes.push(["fa-list-ol", loc("Lancement.DejaDansTracker")]);
      const tip = [e.name, ...(e.hiddenToken ? [loc("Lancement.Cache")] : []), ...(e.stealthHidden ? [loc("Lancement.Furtif")] : []),
        ...notes.map(n => n[1])].join(" — ");
      const masked = loc(c.masked ? "Lancement.Masque" : "Lancement.Visible");
      return `<div class="das-launch__tile${c.on ? " on" : ""}${c.surprised ? " surprised" : ""}${c.masked ? " masked" : ""}"
        data-uuid="${esc(e.uuid)}">
        <button type="button" class="das-launch__portrait" data-action="toggle" data-uuid="${esc(e.uuid)}" data-tooltip="${esc(tip)}"
          aria-pressed="${c.on}" ${e.locked ? `aria-disabled="true"` : ""}><img src="${esc(e.img)}" alt="${esc(e.name)}"></button>
        <button type="button" class="das-launch__surprise" data-action="surprise" data-uuid="${esc(e.uuid)}" ${c.on ? "" : "disabled"}
          data-tooltip="${esc(loc("Lancement.Surpris"))}" aria-pressed="${c.surprised}">!</button>
        <button type="button" class="das-launch__mask" data-action="mask" data-uuid="${esc(e.uuid)}" ${c.on ? "" : "disabled"}
          data-tooltip="${esc(masked)}" aria-label="${esc(masked)}" aria-pressed="${!!c.masked}">
          <i class="fa-solid ${c.masked ? "fa-eye-slash" : "fa-eye"}"></i></button>
        <button type="button" class="das-launch__locate" data-action="locate" data-uuid="${esc(e.uuid)}"
          data-tooltip="${esc(loc("Lancement.Localiser"))}" aria-label="${esc(loc("Lancement.Localiser"))}"><i class="fa-solid fa-crosshairs"></i></button>
        ${notes.length ? `<span class="das-launch__badges">${notes.map(n => `<i class="fa-solid ${n[0]}"></i>`).join("")}</span>` : ""}
        <span class="das-launch__name">${esc(e.name)}</span>
      </div>`;
    }).join("");
    return `<fieldset class="das-launch__list">
      <legend>${esc(loc(`Lancement.Liste.${key}`))}
        <button type="button" class="das-link" data-action="pick" data-list="${key}" data-pick="all">${esc(loc("JetGroupe.Tous"))}</button>
        <button type="button" class="das-link" data-action="pick" data-list="${key}" data-pick="none">${esc(loc("JetGroupe.Aucun"))}</button>
      </legend>
      ${tiles ? `<div class="das-launch__grid">${tiles}</div>` : `<p class="das-muted">${esc(loc("Lancement.Vide"))}</p>`}
    </fieldset>`;
  }

  async _renderHTML() {
    const v = this.values;
    const count = [...this.chosen.values()].filter(c => c.on).length;
    const playlists = [`<option value="">${esc(loc("Lancement.SansMusique"))}</option>`,
      ...game.playlists.contents.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))
        .map(p => `<option value="${p.id}" ${v.playlist === p.id ? "selected" : ""}>${esc(p.name)}</option>`)].join("");
    return `<form class="das-group-roll__body" autocomplete="off">
      <p class="das-muted">${esc(loc("Lancement.Aide"))}</p>
      <p class="das-launch__legend"><span><i class="fa-solid fa-hand-pointer"></i> ${esc(loc("Lancement.LegendeClic"))}</span>
        <span><b>!</b> ${esc(loc("Lancement.LegendeSurpris"))}</span>
        <span><i class="fa-solid fa-eye-slash"></i> ${esc(loc("Lancement.LegendeMasque"))}</span>
        <span><i class="fa-solid fa-crosshairs"></i> ${esc(loc("Lancement.Localiser"))}</span></p>
      ${this.#section("players", this.lists.players)}
      ${this.#section("seen", this.lists.seen)}
      ${this.#section("rest", this.lists.rest)}
      <label class="check"><input type="checkbox" name="npcAuto" ${v.npcAuto ? "checked" : ""}> ${esc(loc("Lancement.PnjAuto"))}</label>
      <label class="check"><input type="checkbox" name="grouped" ${v.grouped ? "checked" : ""}> ${esc(loc("Lancement.Groupes"))}</label>
      <div class="das-group-roll__row"><label class="wide">${esc(loc("Lancement.Musique"))}<select name="playlist">${playlists}</select></label></div>
      <footer class="das-group-roll__foot">
        <button type="button" class="das-button" data-action="launch" ${count ? "" : "disabled"}>
          <i class="fa-solid fa-swords"></i>${esc(loc("Lancement.Lancer", { count }))}</button>
      </footer>
    </form>`;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
    const form = content.querySelector("form");
    form.addEventListener("submit", event => event.preventDefault());
    form.addEventListener("change", () => this.#read(form));
    // Hovering a tile hovers its token on the canvas; the checked ones are framed there.
    for ( const tile of content.querySelectorAll(".das-launch__tile") ) {
      tile.addEventListener("pointerenter", event => hoverLaunchToken(this.ids.get(tile.dataset.uuid), event));
      tile.addEventListener("pointerleave", event => hoverLaunchToken(null, event));
    }
    showLaunchFrames([...this.chosen.entries()].filter(([, c]) => c.on)
      .map(([uuid, c]) => ({ id: this.ids.get(uuid), surprised: c.surprised, masked: c.masked })).filter(f => f.id));
  }

  #read(form) {
    const f = form.elements;
    Object.assign(this.values, { npcAuto: f.npcAuto.checked, grouped: f.grouped.checked, playlist: f.playlist.value });
  }

  static #pick(event, target) {
    const on = target.dataset.pick === "all";
    for ( const e of this.lists[target.dataset.list] ?? [] ) {
      if ( this.locked.has(e.uuid) ) continue;
      const c = this.chosen.get(e.uuid) ?? { on: false, surprised: false };
      this.chosen.set(e.uuid, { ...c, on, surprised: on && c.surprised });
    }
    this.#read(this.element.querySelector("form"));
    this.render();
  }

  static #toggle(event, target) {
    if ( this.locked.has(target.dataset.uuid) ) return;
    const c = this.chosen.get(target.dataset.uuid) ?? { on: false, surprised: false };
    this.chosen.set(target.dataset.uuid, { ...c, on: !c.on, surprised: !c.on && c.surprised });
    this.#read(this.element.querySelector("form"));
    this.render();
  }

  static #surprise(event, target) {
    const c = this.chosen.get(target.dataset.uuid);
    if ( !c?.on ) return;
    c.surprised = !c.surprised;
    this.#read(this.element.querySelector("form"));
    this.render();
  }

  /**
   * Masks a creature from the players, or shows it. Already in the tracker: its combatant changes at once (the tracker and the window
   * show the same thing). Otherwise the launch applies it.
   */
  static async #mask(event, target) {
    const uuid = target.dataset.uuid;
    const c = this.chosen.get(uuid);
    if ( !c?.on ) return;
    if ( this.locked.has(uuid) ) {
      const id = this.ids.get(uuid);
      const combatant = existingCombat()?.combatants.find(x => x.tokenId === id);
      await combatant?.update({ hidden: !combatant.hidden });
      return;
    }
    c.masked = !c.masked;
    c.touched = true;
    this.#read(this.element.querySelector("form"));
    this.render();
  }

  static #locate(event, target) {
    locateLaunchToken(this.ids.get(target.dataset.uuid));
  }

  static async #launch() {
    this.#read(this.element.querySelector("form"));
    const participants = [...this.chosen.entries()].filter(([, c]) => c.on)
      .map(([uuid, c]) => ({ uuid, surprised: c.surprised, ...(c.touched ? { masked: c.masked } : {}) }));
    if ( !participants.length ) return;
    try { await game.settings.set(MODULE_ID, LAUNCH_PLAYLIST, this.values.playlist ?? ""); } catch(err) { logQuiet(err); }
    this.launched = true;
    await this.close();
    await launchCombat({ participants, ...this.values });
  }

  async _onClose(options) {
    await super._onClose?.(options);
    clearLaunchFrames();
    if ( !this.launched ) await cancelLaunch();
  }
};

/** Ouvre la fenêtre (MJ) : la pause d'abord. */
export async function openCombatLaunch() {
  if ( !game.user.isGM ) return null;
  const open = foundry.applications.instances.get(windowId);
  if ( open ) return open.bringToFront?.() ?? open;
  if ( !(await beginLaunch()) ) return null;
  return new (LaunchApp())().render({ force: true });
}

export function registerCombatLaunchUI() {
  route("getSceneControlButtons", controls => {
    const tokens = controls.tokens;
    let shown = true;
    try { shown = game.settings.get(MODULE_ID, LAUNCH_BUTTON) !== false; } catch { /* silent: setting not registered yet */ }
    if ( !tokens?.tools || !game.user.isGM || !shown ) return;
    const last = Math.max(0, ...Object.values(tokens.tools).map(t => t.order ?? 0));
    tokens.tools["das-combat-launch"] = {
      name: "das-combat-launch", order: last + 1, icon: "fa-solid fa-swords", title: "DND5ECOMBAT.Lancement.Bouton",
      button: true, visible: true,
      onChange: () => { openCombatLaunch().catch(err => console.error(`${MODULE_ID} | combat launch`, err)); }
    };
  }, { always: true, label: "combat launch: tool" });
  // The token HUD or the tracker adds or removes a combatant while the window is open: the window follows (user's report, 2026-12-18).
  registerLaunchCanvas();
  for ( const hook of ["createCombat", "deleteCombat", "createCombatant", "deleteCombatant", "updateCombatant"] ) {
    route(hook, (doc, changes) => {
      if ( (hook === "updateCombatant") && !("hidden" in (changes ?? {})) ) return;
      const open = foundry.applications.instances.get(windowId);
      if ( !open?.rendered ) return;
      open.refreshLists();
      open.render();
    }, { always: true, label: "combat launch: window not following the tracker" });
  }
}
