/**
 * §628 — The GM's effect applier, on screen (user's request, 2026-12-04).
 *
 *  - **Window** (GM): a search field over every status and every effect the world's compendiums and items hold, filters by kind,
 *    the picked effect with what the GM must know before applying it (a passive effect, a mere marker, an item's effect whose
 *    automations do not follow, immune creatures), the duration — the effect's own, presets, or a custom one — and « Apply ». The
 *    window stays open after applying; its last application can be taken back. Before anything is typed, the list opens on this
 *    GM's favourites (a star on each row: the favourite statuses are the quick-conditions drawer's, the favourite effects are kept
 *    per user) and on the last rows applied.
 *  - **Where it opens**: the entry « Apply an effect… » of the engine's menu on a creature (GM; removed by the world setting
 *    `effectApplierMenu`), and `api.ui.effectApplier(tokens)`.
 * The window decides nothing: it reads the rows (adapter/effects/effect-applier.mjs) and asks runtime/effects/effect-applier.mjs to apply.
 */
import { MODULE_ID } from "../constants.mjs";
import {
  CUSTOM_EXPIRIES, CUSTOM_UNITS, DURATION_PRESETS, ROW_KINDS, durationSummary, filterRows, isCreatureKey, openingRows, pushRecent, toggleEffectFavourite,
  validCustom, warningsOf
} from "../core/effects/effect-applier.mjs";
import { effectRows, loadRowEffect } from "../adapter/effects/effect-applier.mjs";
import { actorsOfTokens, applyEffectRow, immunitiesFor, removeApplied } from "../runtime/effects/effect-applier.mjs";
import { loc, esc, logQuiet } from "../runtime/shared.mjs";
import { favouriteConditions, setFavouriteCondition } from "./quick-conditions.mjs";

export const EFFECT_APPLIER_MENU_SETTING = "effectApplierMenu";
/** Per user (each GM their own, found on any machine): the favourite effects and the last rows applied, as `{ key, name, img, itemName }`. */
export const FAVOURITES_SETTING = "effectApplierFavourites";
export const RECENT_SETTING = "effectApplierRecent";

const read = (key, fallback) => { try { return game.settings.get(MODULE_ID, key); } catch { return fallback; } };

const windowId = "das-effect-applier";
const LIMIT = 150;

/** What the GM chose last on this client, offered again at the next opening (the tokens and the search are not kept). */
let remembered = { preset: "own", custom: { value: 1, units: "rounds", expiry: "turnStart" }, kind: null, passive: false, creatures: false };

/** A stored duration in words: « 1 min », « until the end of its next turn », « — ». */
function durationText(duration) {
  const d = durationSummary(duration);
  if ( d.kind === "none" ) return loc("Applicateur.Duree.Aucune");
  if ( d.kind === "event" ) {
    const label = CONFIG.ActiveEffect?.expiryEvents?.[d.expiry] ?? CONFIG.DND5E?.pseudoExpiryEvents?.[d.expiry];
    return label ? game.i18n.localize(label) : d.expiry;
  }
  let { value, units } = d;
  if ( units === "seconds" ) {
    if ( value && (value % 3600 === 0) ) { value /= 3600; units = "hours"; }
    else if ( value && (value % 60 === 0) ) { value /= 60; units = "minutes"; }
  }
  return loc(`Applicateur.Unite.${units}`, { n: value });
}

let EffectApplierClass = null;

const EffectApplierApp = () => EffectApplierClass ??= class EffectApplierApp extends foundry.applications.api.ApplicationV2 {
  /** @param {{ tokens?: TokenDocument[] }} [preset] */
  constructor(preset={}, options={}) {
    super({ ...options, id: windowId });
    this.tokens = preset.tokens ?? [];
    this.rows = null;          // null: the index is being read
    this.info = null;
    this.query = "";
    this.kind = remembered.kind;
    this.passive = remembered.passive;
    this.creatures = remembered.creatures;   // the bestiaries' effects too
    this.selected = null;      // the picked row
    this.loaded = null;        // { key, changes } of the picked row once read
    this.preset = remembered.preset;
    this.custom = { ...remembered.custom };
    this.force = false;
    this.last = null;          // the last application, to take it back
    this.busy = false;
  }

  static DEFAULT_OPTIONS = {
    classes: ["das-screen", "das-themed", "das-effect-applier"],
    window: { icon: "fa-solid fa-wand-magic-sparkles", resizable: true },
    position: { width: 560, height: 640 }
  };

  get title() {
    return loc("Applicateur.Titre");
  }

  /** The actors that will receive the effect, each once. */
  get targets() {
    return actorsOfTokens(this.tokens);
  }

  async _renderHTML() {
    const names = this.targets.map(t => t.token.name).join(", ");
    const kinds = [null, ...ROW_KINDS].map(k => `<button type="button" class="das-effect-applier__chip" data-kind="${k ?? ""}"></button>`).join("");
    return `<div class="das-effect-applier__body">
      <p class="das-effect-applier__targets ${names ? "" : "none"}">${esc(names ? loc("Applicateur.Cibles", { names }) : loc("Applicateur.AucuneCible"))}</p>
      <div class="das-effect-applier__search">
        <input type="search" name="query" value="${esc(this.query)}" placeholder="${esc(loc("Applicateur.Recherche"))}" aria-label="${esc(loc("Applicateur.Recherche"))}" autocomplete="off">
        <button type="button" class="das-button ghost" data-do="refresh" data-tooltip="${esc(loc("Applicateur.Actualiser"))}" aria-label="${esc(loc("Applicateur.Actualiser"))}"><i class="fa-solid fa-rotate"></i></button>
      </div>
      <div class="das-effect-applier__filters">
        <div class="das-effect-applier__chips" role="group">${kinds}</div>
        <label class="check"><input type="checkbox" name="passive"> ${esc(loc("Applicateur.Passifs"))}</label>
        <label class="check" data-tooltip="${esc(loc("Applicateur.BestiairesAide"))}"><input type="checkbox" name="creatures"> ${esc(loc("Applicateur.Bestiaires"))}</label>
      </div>
      <div class="das-effect-applier__list" role="listbox" aria-label="${esc(loc("Applicateur.Titre"))}"></div>
      <section class="das-effect-applier__detail"></section>
    </div>`;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
    const root = content.querySelector(".das-effect-applier__body");
    root.addEventListener("input", event => {
      const input = event.target;
      if ( input.name === "query" ) { this.query = input.value; this.#paintList(); }
      else if ( input.name === "customValue" ) { this.custom.value = input.value; this.#paintApply(); }
    });
    root.addEventListener("change", event => {
      const input = event.target;
      if ( input.name === "passive" ) { this.passive = input.checked; this.#paintList(); }
      else if ( input.name === "creatures" ) {
        this.creatures = input.checked;
        remembered.creatures = this.creatures;
        if ( !this.creatures && (this.kind === "creature") ) this.kind = null;
        this.#paintFilters();
        if ( this.creatures && !this.info?.creatures ) this.#load();
        else this.#paintList();
      }
      else if ( input.name === "force" ) { this.force = input.checked; this.#paintApply(); }
      else if ( input.name === "customUnits" ) this.custom.units = input.value;
      else if ( input.name === "customExpiry" ) this.custom.expiry = input.value;
    });
    root.addEventListener("click", event => {
      const target = event.target.closest("[data-star], [data-kind], [data-key], [data-preset], [data-do]");
      if ( !target || !root.contains(target) ) return;
      if ( target.dataset.star ) this.#star(target.dataset.star);
      else if ( "kind" in target.dataset ) { this.kind = target.dataset.kind || null; this.#paintFilters(); this.#paintList(); }
      else if ( target.dataset.key ) this.#pick(target.dataset.key);
      else if ( target.dataset.preset ) { this.preset = target.dataset.preset; this.#paintDetail(); }
      else if ( target.dataset.do === "refresh" ) this.#load({ refresh: true });
      else if ( target.dataset.do === "apply" ) this.#apply();
      else if ( target.dataset.do === "undo" ) this.#undo();
    });
    root.addEventListener("dblclick", event => {
      const row = event.target.closest("[data-star]") ? null : event.target.closest("[data-key]");
      if ( row ) this.#pick(row.dataset.key).then(() => this.#apply({ preset: "own" }));
    });
    root.querySelector("input[name=query]").addEventListener("keydown", event => {
      if ( event.key !== "Enter" ) return;
      event.preventDefault();
      if ( this.selected ) return this.#apply();
      const first = root.querySelector(".das-effect-applier__list [data-key]");
      if ( first ) this.#pick(first.dataset.key);
    });
    // A row is not a button (it holds the star's): Enter or Space picks it.
    root.querySelector(".das-effect-applier__list").addEventListener("keydown", event => {
      if ( !["Enter", " "].includes(event.key) || !event.target.matches?.(".das-effect-applier__row[data-key]") ) return;
      event.preventDefault();
      this.#pick(event.target.dataset.key);
    });
    this.#paintFilters();
    this.#paintList();
    this.#paintDetail();
    if ( !this.rows ) this.#load();
  }

  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    this.element.querySelector("input[name=query]")?.focus();
  }

  get #root() {
    return this.element?.querySelector(".das-effect-applier__body") ?? null;
  }

  async #load({ refresh=false }={}) {
    this.rows = null;
    this.#paintList();
    try {
      // The bestiaries are read when the GM asks for them, or when a favourite or a recent row comes from one.
      const memory = this.#memory();
      const creatures = this.creatures || [...memory.effects, ...memory.recents].some(memo => isCreatureKey(memo?.key));
      const { rows, ...info } = await effectRows({ refresh, creatures });
      this.rows = rows;
      this.info = { ...info, rows: rows.length };
    } catch(err) {
      console.error(`${MODULE_ID} | effect applier: index`, err);
      this.rows = [];
    }
    if ( this.selected ) this.selected = this.rows.find(r => r.key === this.selected.key) ?? null;
    this.#paintList();
    this.#paintDetail();
  }

  #paintFilters() {
    const root = this.#root;
    if ( !root ) return;
    for ( const chip of root.querySelectorAll("[data-kind]") ) {
      const kind = chip.dataset.kind || null;
      chip.textContent = loc(`Applicateur.Sorte.${kind ?? "all"}`);
      chip.classList.toggle("on", kind === this.kind);
      chip.setAttribute("aria-pressed", String(kind === this.kind));
      if ( kind === "creature" ) chip.hidden = !this.creatures;
    }
    root.querySelector("input[name=passive]").checked = this.passive;
    root.querySelector("input[name=creatures]").checked = this.creatures;
  }

  /** One row of the list: a star (favourite or not), then what a click picks. A favourite whose source is gone can only be unstarred. */
  #rowHtml(row, starred) {
    const from = row.status ? loc("Applicateur.Sorte.status") : [row.itemName, row.actorName, row.missing ? loc("Applicateur.Favori.Absent") : row.source].filter(Boolean).join(" · ");
    const on = !row.missing && (this.selected?.key === row.key);
    const star = starred.has(row.key);
    const label = loc(star ? "Applicateur.Favori.Retirer" : "Applicateur.Favori.Ajouter", { name: row.name });
    return `<div class="das-effect-applier__row${on ? " on" : ""}${row.missing ? " missing" : ""}" role="option" aria-selected="${on}" ${row.missing ? "" : `tabindex="0" data-key="${esc(row.key)}"`}>
        <button type="button" class="star${star ? " on" : ""}" data-star="${esc(row.key)}" aria-pressed="${star}" aria-label="${esc(label)}" data-tooltip="${esc(label)}"><i class="${star ? "fa-solid" : "fa-regular"} fa-star"></i></button>
        ${row.img ? `<img src="${esc(row.img)}" alt="" loading="lazy">` : `<i class="fa-solid fa-circle-question"></i>`}
        <span class="name">${esc(row.name)}<small>${esc(from)}</small></span>
        <span class="duration">${(row.status || row.missing) ? "" : esc(durationText(row.duration))}</span>
      </div>`;
  }

  /** What this GM remembers: the favourite statuses (the quick-conditions drawer's), the favourite effects, the recents. */
  #memory() {
    return { statuses: favouriteConditions(), effects: read(FAVOURITES_SETTING, []), recents: read(RECENT_SETTING, []) };
  }

  #paintList() {
    const list = this.#root?.querySelector(".das-effect-applier__list");
    if ( !list ) return;
    if ( !this.rows ) { list.innerHTML = `<p class="das-muted das-effect-applier__note"><i class="fa-solid fa-spinner fa-spin"></i> ${esc(loc("Applicateur.Chargement"))}</p>`; return; }
    const opening = openingRows(this.rows, this.#memory());
    this.memos = new Map(opening.favourites.map(row => [row.key, row]));
    const starred = new Set(opening.keys);
    const { rows, total } = filterRows(this.rows, { query: this.query, kind: this.kind, passive: this.passive, limit: LIMIT, lang: game.i18n.lang, favourites: opening.keys,
      creatures: this.creatures });
    list.dataset.total = String(total);
    const section = (id, title, items) => items.length ? `<h4 class="das-effect-applier__section" data-section="${id}">${esc(loc(title))}</h4>${items.map(row => this.#rowHtml(row, starred)).join("")}` : "";
    // Nothing typed, no kind chosen: the favourites, the recents, then everything.
    const plain = !this.query.trim() && !this.kind;
    const head = plain ? section("favourites", "Applicateur.Favori.Titre", opening.favourites) + section("recents", "Applicateur.Recents", opening.recents) : "";
    if ( !rows.length && !head ) { list.innerHTML = `<p class="das-muted das-effect-applier__note">${esc(loc("Applicateur.Rien"))}</p>`; return; }
    const all = head ? section("all", "Applicateur.Tous", rows) : rows.map(row => this.#rowHtml(row, starred)).join("");
    const more = (total > rows.length) ? `<p class="das-muted das-effect-applier__note">${esc(loc("Applicateur.Compte", { shown: rows.length, total }))}</p>` : "";
    list.innerHTML = head + all + more;
  }

  /** The star of a row: a status goes to the drawer's favourites (the same favourite), an effect to the effect favourites. */
  async #star(key) {
    const row = this.rows?.find(r => r.key === key) ?? this.memos?.get(key) ?? null;
    if ( !row ) return;
    if ( row.status ) await setFavouriteCondition(row.status);
    else await game.settings.set(MODULE_ID, FAVOURITES_SETTING, toggleEffectFavourite(read(FAVOURITES_SETTING, []), row));
    if ( this.element?.isConnected ) this.#paintList();
  }

  async #pick(key) {
    const row = this.rows?.find(r => r.key === key) ?? null;
    if ( !row ) return;
    this.selected = row;
    this.loaded = null;
    this.force = false;
    for ( const el of this.#root.querySelectorAll(".das-effect-applier__row") ) {
      const on = el.dataset.key === key;   // a favourite or recent row shown twice is lit twice
      el.classList.toggle("on", on);
      el.setAttribute("aria-selected", String(on));
    }
    this.#paintDetail();
    if ( row.status ) return;
    // What only the document says (how many changes; the duration when the index did not give it).
    const loaded = await loadRowEffect(row);
    if ( this.selected !== row ) return;
    this.loaded = loaded ? { key, changes: loaded.changes, missing: false } : { key, changes: 0, missing: true };
    if ( loaded && (durationSummary(row.duration).kind === "none") ) row.duration = { ...row.duration, ...(loaded.data.duration ?? {}) };
    this.#paintDetail();
  }

  /** The creatures immune to a status of the picked effect. */
  #immune() {
    return this.selected ? immunitiesFor(this.tokens, this.selected).filter(t => t.immune.length) : [];
  }

  #paintDetail() {
    const detail = this.#root?.querySelector(".das-effect-applier__detail");
    if ( !detail ) return;
    const row = this.selected;
    const last = this.last ? `<p class="das-effect-applier__last">${esc(loc("Applicateur.Derniere", { name: this.last.row.name, names: this.last.applied.map(a => a.name).join(", ") }))}
      <button type="button" class="das-link" data-do="undo">${esc(loc("Applicateur.Retirer"))}</button></p>` : "";
    if ( !row ) { detail.innerHTML = `<p class="das-muted">${esc(loc("Applicateur.Choisir"))}</p>${last}`; return; }
    const warnings = this.loaded?.missing ? [loc("Applicateur.Introuvable")]
      : warningsOf(row, this.loaded).map(code => loc(`Applicateur.Avert.${code}`, { item: row.itemName ?? row.actorName ?? "" }));
    const immune = this.#immune();
    const names = id => game.i18n.localize(CONFIG.statusEffects.find(s => s.id === id)?.name ?? id);
    const immunity = immune.length ? `<p class="das-effect-applier__warning"><i class="fa-solid fa-shield-halved"></i> ${esc(loc("Applicateur.Avert.immune", {
      names: immune.map(t => t.token.name).join(", "), statuses: [...new Set(immune.flatMap(t => t.immune))].map(names).join(", ") }))}</p>
      <label class="check"><input type="checkbox" name="force" ${this.force ? "checked" : ""}> ${esc(loc("Applicateur.Forcer"))}</label>` : "";
    const presets = DURATION_PRESETS.map(p => {
      const label = (p === "own") ? loc("Applicateur.Duree.own", { duration: row.status ? loc("Applicateur.Duree.Aucune") : durationText(row.duration) }) : loc(`Applicateur.Duree.${p}`);
      return `<button type="button" class="das-effect-applier__chip${this.preset === p ? " on" : ""}" data-preset="${p}" aria-pressed="${this.preset === p}">${esc(label)}</button>`;
    }).join("");
    const custom = (this.preset === "custom") ? `<div class="das-effect-applier__custom">
        <input type="number" name="customValue" min="1" step="1" value="${esc(this.custom.value)}" aria-label="${esc(loc("Applicateur.Duree.Valeur"))}">
        <select name="customUnits" aria-label="${esc(loc("Applicateur.Duree.Unite"))}">${CUSTOM_UNITS.map(u => `<option value="${u}" ${this.custom.units === u ? "selected" : ""}>${esc(loc(`Applicateur.Duree.Unites.${u}`))}</option>`).join("")}</select>
        <select name="customExpiry" aria-label="${esc(loc("Applicateur.Duree.Fin"))}">${CUSTOM_EXPIRIES.map(e => `<option value="${e}" ${this.custom.expiry === e ? "selected" : ""}>${esc(loc(`Applicateur.Duree.Fins.${e}`))}</option>`).join("")}</select>
      </div>` : "";
    detail.innerHTML = `<h3 class="das-effect-applier__picked">${row.img ? `<img src="${esc(row.img)}" alt="">` : ""}<span>${esc(row.name)}${row.itemName ? `<small>${esc(row.itemName)}</small>` : ""}</span></h3>
      ${warnings.map(w => `<p class="das-effect-applier__warning"><i class="fa-solid fa-triangle-exclamation"></i> ${esc(w)}</p>`).join("")}
      ${immunity}
      <p class="das-effect-applier__label">${esc(loc("Applicateur.Duree.Titre"))}</p>
      <div class="das-effect-applier__chips presets" role="group">${presets}</div>
      ${custom}
      <footer class="das-effect-applier__foot">${last}<button type="button" class="das-button" data-do="apply"></button></footer>`;
    this.#paintApply();
  }

  /** The « Apply » button: how many creatures, and whether it can be pressed. */
  #paintApply() {
    const button = this.#root?.querySelector("[data-do=apply]");
    if ( !button ) return;
    const immune = this.#immune().length;
    const count = this.targets.length - (this.force ? 0 : immune);
    const ok = !!this.selected && !this.loaded?.missing && (count > 0) && !this.busy && ((this.preset !== "custom") || validCustom(this.custom));
    button.disabled = !ok;
    button.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles"></i>${esc(loc("Applicateur.Appliquer", { count: Math.max(0, count) }))}`;
  }

  async #apply({ preset=this.preset }={}) {
    if ( this.busy || !this.selected ) return;
    this.busy = true;
    this.#paintApply();
    try {
      const result = await applyEffectRow({ tokens: this.tokens, row: this.selected, preset, custom: this.custom, force: this.force });
      if ( !result ) ui.notifications.warn(loc("Applicateur.Introuvable"));
      else if ( result.applied.length ) {
        this.last = result;
        await game.settings.set(MODULE_ID, RECENT_SETTING, pushRecent(read(RECENT_SETTING, []), this.selected)).catch(logQuiet);
        remembered = { preset: this.preset, custom: { ...this.custom }, kind: this.kind, passive: this.passive, creatures: this.creatures };
      }
    } catch(err) {
      console.error(`${MODULE_ID} | effect applier`, err);
      ui.notifications.error(loc("Applicateur.Erreur"));
    } finally {
      this.busy = false;
      if ( this.element?.isConnected ) { this.#paintList(); this.#paintDetail(); }
    }
  }

  async #undo() {
    if ( this.busy || !this.last ) return;
    this.busy = true;
    try {
      const count = await removeApplied(this.last);
      ui.notifications.info(loc("Applicateur.Retire", { name: this.last.row.name, count }));
      this.last = null;
    } catch(err) {
      console.error(`${MODULE_ID} | effect applier: undo`, err);
    } finally {
      this.busy = false;
      if ( this.element?.isConnected ) this.#paintDetail();
    }
  }

  /** For tests and for `api.ui.effectApplier`: what the window holds now. */
  get state() {
    return { rows: this.rows?.length ?? null, info: this.info, query: this.query, kind: this.kind, passive: this.passive, creatures: this.creatures,
      selected: this.selected?.key ?? null, read: !!this.selected && (!!this.selected.status || (this.loaded?.key === this.selected.key)),
      busy: this.busy, force: this.force, custom: { ...this.custom }, preset: this.preset, last: this.last, targets: this.targets.map(t => t.actor.uuid) };
  }
};

/** The tokens the gesture is about: the one it comes from, plus the selection when it is part of it. */
function withSelection(token=null) {
  const doc = token?.document ?? token ?? null;
  const selected = (canvas?.tokens?.controlled ?? []).map(t => t.document).filter(t => t?.actor);
  if ( !doc?.actor ) return selected;
  return selected.includes(doc) ? selected : [doc];
}

/**
 * Opens the effect applier (GM) on these tokens (tokens, token documents or uuids; none: the selected tokens). Returns the window,
 * or null for a player.
 */
export function openEffectApplier(tokens=null) {
  if ( !game.user.isGM ) return null;
  const list = (Array.isArray(tokens) ? tokens : (tokens ? [tokens] : []))
    .map(t => (typeof t === "string") ? fromUuidSync(t, { strict: false }) : (t?.document ?? t)).filter(t => t?.actor);
  foundry.applications.instances.get(windowId)?.close();
  const app = new (EffectApplierApp())({ tokens: list.length ? list : withSelection() });
  app.render({ force: true });
  return app;
}

/** The entry of the engine's menu on a creature (ui/menu-entries-gm.mjs): GM only, absent when the GM removed it (`effectApplierMenu`). */
export function effectApplierEntry(target) {
  const doc = target?.document ?? target;
  if ( !game.user.isGM || !doc?.actor ) return null;
  let shown = true;
  try { shown = game.settings.get(MODULE_ID, EFFECT_APPLIER_MENU_SETTING); } catch { /* setting not registered yet */ }
  if ( !shown ) return null;
  return { icon: "fa-solid fa-wand-magic-sparkles", label: loc("Applicateur.Menu"), run: () => openEffectApplier(withSelection(doc)) };
}

export function registerEffectApplierUI() {
  game.settings.register(MODULE_ID, EFFECT_APPLIER_MENU_SETTING, {
    name: `DND5ECOMBAT.Reglage.${EFFECT_APPLIER_MENU_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${EFFECT_APPLIER_MENU_SETTING}.Aide`,
    scope: "world", config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, FAVOURITES_SETTING, { scope: "user", config: false, type: Array, default: [] });
  game.settings.register(MODULE_ID, RECENT_SETTING, { scope: "user", config: false, type: Array, default: [] });
}
