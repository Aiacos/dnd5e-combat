/**
 * The DAS suite settings window (2026-10-18, mockup validated by the user: prive/maquettes/reglages-core.html;
 * §291, 2026-10-30: **a single window for all DAS modules**, one tab per module at the top). Each module has its tab there:
 * the engine, and each active module whose public title starts with "DAS · " — the engine names no neighbour. A module that
 * declares its plan (`api.settings.registerWindow`: Combat UI, Loot, Homebrew) keeps its sub-tabs on the left; the others have a
 * simple tab, with their settings and, under tools, the menu buttons they declared to Foundry. The settings keep their key,
 * their scope and their value; at `setup` (and again at `ready`, for what is declared late), they leave Foundry's list.
 *
 * Each sub-tab separates "For the whole table" (world scope, the GM only) and "For this workstation" (client scope, everyone); a
 * player sees only their own settings there, and only the modules where they have some. Help folded behind a "?", unfolded for what
 * the search finds (in all modules). Nothing is written before "Save"; a setting that requires a reload reloads
 * everyone after confirmation. A "DAS" button in the Settings tab of the sidebar opens it (workstation setting
 * `sidebarButton`), like the "Open settings" button of each module in Foundry's list.
 */
import { MODULE_ID } from "../constants.mjs";
import { SETTINGS_TABS, placeSettings, validateWindow, isSuiteTitle, shortTitle, orderModules, groupSettings, subState } from "../core/support/settings-layout.mjs";
import { route } from "../runtime/router.mjs";
import { addLevelDefaults, levelDependent, LEVEL_SETTING } from "../runtime/engine/levels.mjs";
import { lockState } from "../core/support/settings-lock.mjs";
import { lockButton, bindLocks } from "./settings-lock.mjs";
import { loc, esc } from "../runtime/shared.mjs";
import { openWelcome } from "./welcome.mjs";
import { openReleaseNotes } from "./release-notes.mjs";
import { openDiagnostic } from "./diagnostic.mjs";
import { openFactions } from "./factions.mjs";
import { openFloatTheme } from "./float-theme.mjs";
import { reportsApi } from "./automation.mjs";
import { openDebugReport } from "./debug-report.mjs";
import { replaceKeepingScroll } from "./scroll.mjs";
import { kindOf, rangeOf } from "../adapter/support/settings-transfer.mjs";
import { setTransferSource, CORE_PORTABLE } from "../runtime/support/settings-transfer.mjs";
import { exportToFile, importFromText, pickFile } from "./settings-transfer.mjs";
import { CORE_ADVANCED, CORE_HOUSE_RULES, CORE_GM_ONLY, visibleTo, classOf, shownWith, hiddenChanged, saveSteps } from "../core/support/settings-view.mjs";
import { isStored, removeStored, onSettingDeleted } from "../adapter/support/settings-store.mjs";
import { ATTACK_SWITCHES, SAVE_SWITCHES } from "../core/engine/auto-roll.mjs";
import { parseQuery, searchScore, rankGroups } from "../core/support/settings-search.mjs";
import { autoRollState, autoRollTable, autoRollTexts, autoRollEdit, bindAutoRoll, withCustomLevel } from "./settings-autoroll.mjs";
import { registerViewSettings, readView, setView, viewBar, classTag, hiddenLine, noteSeen, markNoteSeen, viewNote } from "./settings-view.mjs";
import { gestureRowWarning } from "./actor-menu.mjs";
import { PLAYERS_TAB, playersTab, playersPanel, bindPlayers, imposedTag, imposedOnPlayersTag } from "./settings-imposed.mjs";
import { worldImposed, writeWorldImposed, imposedHere, declareImposable, onImposedRedraw } from "../runtime/support/settings-imposed.mjs";
import { editDraft } from "../core/support/settings-imposed.mjs";

const WINDOW_ID = "das-settings";
const LOGO = `modules/${MODULE_ID}/assets/das-logo.png`;
export const SIDEBAR_SETTING = "sidebarButton";

/** The modules of the window, by id: { namespace, tabs, shown, auto }. `auto`: simple tab, deduced plan (module without a plan). */
const windows = new Map();
/** `setup` has passed: a module declared afterwards adopts its settings at once. */
let setupDone = false;

const canEditWorld = () => game.user.isGM || game.user.can("SETTINGS_MODIFY");
const tr = key => (key ? game.i18n.localize(key) : "");
const settingOf = (ns, key) => game.settings.settings.get(`${ns}.${key}`);
/** The window's two sections: « for the whole table » (world) and « for this machine / player » (client, and user: it follows the player). */
const sectionOf = s => ((s?.scope === "world") ? "world" : "client");

const moduleTitle = ns => shortTitle(game.modules.get(ns)?.title ?? ns);

/**
 * The visible settings of a module leave Foundry's list for the window. No effect while the module has declared nothing;
 * replayed at `ready` for a setting declared after `setup`.
 */
function adopt(win) {
  for ( const s of game.settings.settings.values() ) {
    if ( (s.namespace !== win.namespace) || !s.config ) continue;
    win.shown.add(s.key);
    s.config = false;
  }
}

/** The menu buttons that a module without a plan declared to Foundry: tools of its tab (GM only if they are restricted). */
function menuTools(ns) {
  return [...game.settings.menus.values()].filter(m => (m.namespace === ns) && (m.key !== `${ns}.settingsWindow`))
    .map(m => ({ id: m.key, icon: m.icon ?? "fa-solid fa-toolbox", name: m.name, hint: m.hint, button: m.label ?? m.name,
      everyone: !m.restricted, open: () => new m.type().render(true) }));
}

/** The active "DAS · " modules that have not declared a plan: one simple tab each (§291). */
function discover() {
  for ( const mod of game.modules ) {
    if ( !mod.active || (mod.id === MODULE_ID) || windows.has(mod.id) || !isSuiteTitle(mod.title) ) continue;
    declare({ namespace: mod.id, auto: true, shown: new Set(),
      tabs: [{ id: "general", icon: "fa-solid fa-sliders", label: "DND5ECOMBAT.Reglages.Onglet.module", keys: [] }] });
  }
  for ( const win of windows.values() ) if ( win.auto ) win.tabs[0].tools = menuTools(win.namespace);
}

let AppClass = null;
/** The window: created on first use (the module also loads outside Foundry: tests/load.test.mjs). A single instance. */
const appClass = () => AppClass ??= class DasSettingsApp extends foundry.applications.api.ApplicationV2 {
  constructor(options={}) {
    const existing = foundry.applications.instances.get(WINDOW_ID);
    if ( existing instanceof DasSettingsApp ) return existing;
    super(options);
  }

  static DEFAULT_OPTIONS = {
    id: WINDOW_ID,
    classes: ["das-screen", "das-themed", "das-settings"],
    window: { title: "DND5ECOMBAT.Reglages.Titre", icon: "fa-solid fa-sliders", resizable: true },
    position: { width: 980, height: 740 }
  };

  #module = MODULE_ID;
  #scroll = {};            // scroll kept from one render to the next (ui/scroll.mjs)
  #tab = new Map();        // module → open sub-tab
  #query = "";
  #hiddenList = false;     // #386 step 3: the reminder's list is open
  #opened = new Set();     // help unfolded by hand ("module.key")
  #pending = new Map();    // "module.key" → value not yet saved
  #remove = new Set();     // #424 A1: rows the « defaults » button marked: Save removes their stored value
  #keep = new Set();       // #424 A2: level-dependent rows closed (padlock or a changed value): Save stores them, even at the default
  #imposed = null;         // SET-36: the GM's draft of the world's imposed values (null: not edited), written at Save
  #includeClient = false;  // §630: export / import also carry this user's own display settings

  /** Opens the window on a module's tab (that module's "Open settings" button). */
  showModule(ns) {
    if ( windows.has(ns) ) this.#module = ns;
    this.#query = "";
    return this;
  }

  /**
   * The sub-tabs of a module this viewer sees: at least one setting for them, or a tool. #386: without `all`, only the
   * settings his two switches show (`all`: every setting he may change, for the search and the hidden counts).
   */
  #tabs(ns, { all=false }={}) {
    const win = windows.get(ns);
    if ( !win ) return [];
    const view = readView(MODULE_ID);
    const visible = key => visibleTo(key, { scope: settingOf(ns, key)?.scope, gmOnly: win.gmOnly, isGM: game.user.isGM, canEditWorld: canEditWorld() })
      && (all || shownWith(classOf(key, win), view));
    // A tool is reserved to the GM, unless it declares itself open to everyone (`everyone`: Combat UI's color editor).
    const tabs = placeSettings([...win.shown], win.tabs).map(t => ({ ...t, keys: t.keys.filter(visible),
      tools: t.tools.filter(tool => game.user.isGM || tool.everyone) }))
      .filter(t => t.keys.length || t.tools.length);
    // SET-36: the « Players » tab, the Core's, for a GM who may change world settings.
    return ((ns === MODULE_ID) && game.user.isGM && canEditWorld()) ? [...tabs, playersTab()] : tabs;
  }

  /** The modules this viewer sees (at least one sub-tab), the engine first. */
  #modules() {
    return orderModules([...windows.values()].map(w => ({ id: w.namespace, title: moduleTitle(w.namespace), end: !!w.tab?.end,
      kind: w.tab?.kind ?? "settings", icon: w.tab?.icon ?? null })), MODULE_ID)
      .filter(m => this.#tabs(m.id, { all: true }).length);
  }

  /** #424 A2: a row's padlock, "open" | "closed", or null when its default does not depend on the level. */
  #lock(id) {
    return lockState({ dependent: levelDependent(id), stored: isStored(id), pending: this.#pending.has(id), marked: this.#remove.has(id),
      kept: this.#keep.has(id) });
  }

  /** #424 A2: clicking a padlock. Closed → open: the level's default, its stored value removed at Save (A1's path). Open → closed: the
   * value shown, stored at Save. */
  #toggleLock(id) {
    const [ns, key] = this.#split(id);
    if ( this.#lock(id) === "closed" ) {
      this.#pending.set(id, settingOf(ns, key).default);
      this.#remove.add(id);
      this.#keep.delete(id);
    }
    else {
      this.#pending.set(id, this.#value(ns, key));
      this.#remove.delete(id);
      this.#keep.add(id);
    }
    return this.render();
  }

  #value(ns, key) {
    const k = `${ns}.${key}`;
    return this.#pending.has(k) ? this.#pending.get(k) : game.settings.get(ns, key);
  }

  async _renderHTML() {
    const modules = this.#modules();
    if ( !modules.some(m => m.id === this.#module) ) this.#module = modules[0]?.id ?? MODULE_ID;
    const ns = this.#module;
    const tabs = this.#tabs(ns);
    if ( !tabs.some(t => t.id === this.#tab.get(ns)) ) this.#tab.set(ns, tabs[0]?.id ?? null);
    const searching = !!this.#query.trim();
    const view = readView(MODULE_ID);
    const changed = new Set(this.#hiddenRows(modules).filter(r => !shownWith(r.cls, view) && !foundry.utils.equals(r.value, r.default)).map(r => r.id));
    if ( !changed.size ) this.#hiddenList = false;
    const listing = searching || this.#hiddenList;
    const root = document.createElement("div");
    root.className = "das-settings__body";
    // A workshop (`kind: "workshop"`) stands out: on the right, its icon, an outline in the accent color.
    const top = modules.map((m, i) => `<button type="button" class="das-settings__module${(m.id === ns) && !listing ? " on" : ""}${m.kind === "workshop" ? " workshop" : ""}${(m.end && !modules[i - 1]?.end) ? " end" : ""}" data-module="${esc(m.id)}">
      ${(m.id === MODULE_ID) ? `<img src="${LOGO}" alt="">` : m.icon ? `<i class="${esc(m.icon)}"></i>` : ""}<span>${esc(m.title)}</span></button>`).join("");
    const nav = tabs.map(t => `<button type="button" class="das-settings__tab${(t.id === this.#tab.get(ns)) && !listing ? " on" : ""}" data-tab="${t.id}">
      <i class="${t.icon}"></i><span>${esc(tr(t.label))}</span><span class="count">${t.count ?? t.keys.length}</span></button>`).join("");
    let content;
    if ( listing ) {
      // The search goes through every module: one group per module › sub-tab. #386 step 3: the reminder's list, the same way.
      const parsed = parseQuery(this.#query, loc("Reglages.RechercheIgnores"));
      const find = searching ? (m, k) => this.#found(parsed, m.id, k) : (m, k) => ({ key: k, score: Number(changed.has(`${m.id}.${k}`)) });
      const groups = rankGroups(modules.flatMap(m => this.#tabs(m.id, { all: true }).map(t => ({ m, t, found: t.keys.map(k => find(m, k)).filter(f => f.score) }))));
      content = groups.length
        ? groups.map(g => `<h3 class="das-settings__group"><i class="${g.t.icon}"></i> ${esc(g.m.title)} › ${esc(tr(g.t.label))}</h3>
            ${g.found.map(f => this.#row(g.m.id, f.key, true) + (f.table ? this.#foundAutoRoll() : "")).join("")}`).join("")
        : `<p class="das-settings__empty">${esc(loc("Reglages.Aucun", { query: this.#query.trim() }))}</p>`;
      if ( !searching ) content = `<p class="das-settings__group-intro">${esc(loc("Reglages.Vue.ListeMasques"))}</p>${content}`;
    }
    else {
      const tab = tabs.find(t => t.id === this.#tab.get(ns));
      const workshop = windows.get(ns)?.tab?.kind === "workshop";
      content = !tab ? "" : (tab.custom === PLAYERS_TAB) ? this.#players()
        : this.#section(ns, tab, "world") + this.#section(ns, tab, "client")
        + (workshop ? this.#workshop(ns, tab.tools) : this.#tools(tab.tools));
      // #386: a module whose settings are all hidden keeps its tab, with a line saying how many and which switch shows them.
      if ( !tab ) content = hiddenLine(this.#tabs(ns, { all: true }).flatMap(t => t.keys).map(k => classOf(k, windows.get(ns))));
    }
    const single = (tabs.length < 2) || listing;
    // #386 step 3: the one-time note, until this user closes it.
    if ( !noteSeen(MODULE_ID) ) {
      const rows = this.#hiddenRows(modules).filter(r => r.cls !== "simple");
      content = viewNote(rows.length, { advanced: rows.some(r => r.cls === "advanced"), house: rows.some(r => r.cls === "house") }) + content;
    }
    root.innerHTML = `
      <nav class="das-settings__modules">${top}</nav>
      <div class="das-settings__bar">
        <label class="das-settings__search"><i class="fa-solid fa-magnifying-glass"></i>
          <input type="search" name="query" value="${esc(this.#query)}" placeholder="${esc(loc("Reglages.Recherche"))}"></label>
        ${this.#viewBar(modules)}
        <span class="das-settings__legend"><span class="world">${esc(loc("Reglages.Legende.world"))}</span><span class="client">${esc(loc("Reglages.Legende.client"))}</span></span>
      </div>
      <div class="das-settings__main${single ? " single" : ""}">${single ? "" : `<nav>${nav}</nav>`}<div class="das-settings__content">${content}</div></div>
      <footer class="das-settings__footer">
        <button type="button" class="das-button ghost" data-action="defaults" ${(searching || (this.#tab.get(this.#module) === PLAYERS_TAB)) ? "disabled" : ""}><i class="fa-solid fa-rotate-left"></i> ${esc(loc("Reglages.Defauts"))}</button>
        ${game.user.isGM ? this.#transferControls() : ""}
        <span class="spacer"></span>
        <button type="button" class="das-button ghost" data-action="cancel">${esc(loc("Reglages.Annuler"))}</button>
        <button type="button" class="das-button" data-action="save"><i class="fa-solid fa-floppy-disk"></i> ${esc(loc("Reglages.Enregistrer"))}</button>
      </footer>`;
    return root;
  }

  /**
   * #386: the two switches, each offered only when this viewer has a setting of its class, and the reminder of the hidden settings
   * that differ from their default (pending values included).
   */
  #viewBar(modules) {
    const rows = this.#hiddenRows(modules);
    const view = readView(MODULE_ID);
    return viewBar({ view, offer: { advanced: rows.some(r => r.cls === "advanced"), house: rows.some(r => r.cls === "house") },
      hidden: hiddenChanged(rows, view, foundry.utils.equals).length });
  }

  /** #386: every setting this viewer may see, with its class, the value shown and its default. */
  #hiddenRows(modules) {
    return modules.flatMap(m => this.#tabs(m.id, { all: true }).flatMap(t => t.keys).map(key => ({ id: `${m.id}.${key}`,
      cls: classOf(key, windows.get(m.id)), value: this.#value(m.id, key), default: settingOf(m.id, key).default })));
  }

  /** §630: Export / Import of the DAS settings as a JSON file (GM), and the box that adds this user's own display settings. */
  #transferControls() {
    return `<span class="das-settings__transfer">
      <button type="button" class="das-button ghost" data-action="export" data-tooltip="${esc(loc("ReglagesTransfert.ExporterAide"))}"><i class="fa-solid fa-file-export"></i> ${esc(loc("ReglagesTransfert.Exporter"))}</button>
      <button type="button" class="das-button ghost" data-action="import" data-tooltip="${esc(loc("ReglagesTransfert.ImporterAide"))}"><i class="fa-solid fa-file-import"></i> ${esc(loc("ReglagesTransfert.Importer"))}</button>
      <label data-tooltip="${esc(loc("ReglagesTransfert.ClientAide"))}"><input type="checkbox" name="includeClient" ${this.#includeClient ? "checked" : ""}> ${esc(loc("ReglagesTransfert.Client"))}</label>
    </span>`;
  }

  async #import() {
    const text = await pickFile();
    if ( !text ) return;
    const result = await importFromText(text, { includeClient: this.#includeClient });
    if ( !result ) return;
    // What was imported replaces what was waiting to be saved.
    this.#pending.clear();
    this.#remove.clear();
    this.#keep.clear();
    this.#imposed = null;
    if ( this.rendered ) this.render();
  }

  /** The scroll is kept as long as we stay in the same module and the same tab (a changed setting redraws everything). */
  _replaceHTML(result, content) {
    replaceKeepingScroll(content, result, [".das-settings__main nav", ".das-settings__content"], this.#scroll,
      `${this.#module}/${this.#tab.get(this.#module)}`);
  }

  /** #525: how well the search finds a setting; the automation level is also found by the automatic roll table under it (SET-46). */
  #found(parsed, ns, key) {
    const s = settingOf(ns, key);
    const own = searchScore(parsed, { names: [tr(s.name)], help: tr(s.hint) });
    const table = this.#hasAutoRoll(ns, key) ? searchScore(parsed, autoRollTexts()) : 0;
    return { key, score: Math.max(own, table), table: table > 0 };
  }

  /**
   * One scope of a tab: its settings arranged in frames, one per rule (`groups` of the plan: user request, 2026-11-06); the
   * options of a rule offset beneath it, greyed out while it is off (pending value included). Without `groups`, a list.
   */
  #section(ns, tab, scope) {
    const rows = tab.keys.filter(k => sectionOf(settingOf(ns, k)) === scope);
    if ( !rows.length ) return "";
    const valueOf = key => (settingOf(ns, key) ? this.#value(ns, key) : undefined);
    const frames = groupSettings(rows, tab.groups).map(group => {
      const body = group.keys.map(k => this.#row(ns, k, false, subState(k, group, valueOf)) + this.#autoRoll(ns, k)).join("");
      if ( group.id === null ) return body;
      const tag = group.tag ? `<span class="das-settings__frame-tag">${esc(loc(`Reglages.Etiquette.${group.tag}`))}</span>` : "";
      return `<section class="das-settings__frame"><h4 class="das-settings__frame-head"><i class="${esc(group.icon ?? "fa-solid fa-sliders")}"></i>`
        + `<span>${esc(this.#groupLabel(ns, group.id))}</span>${tag}</h4>${body}</section>`;
    });
    return `<h3 class="das-settings__section ${scope}">${esc(loc(`Reglages.Section.${scope}`))}<span>${esc(loc(`Reglages.Qui.${scope}`))}</span></h3>
      ${frames.join("")}`;
  }

  /** SET-36: the GM's « Players » tab, drawn from the draft (the world's map until a row is edited). */
  #players() {
    const draft = this.#imposed ?? worldImposed();
    return playersPanel({ draft, own: id => game.settings.get(...this.#split(id)), title: moduleTitle });
  }

  /** The GM's tag « Imposed on players »: the Core's « Players » tab. */
  #openPlayers() {
    this.#module = MODULE_ID;
    this.#tab.set(MODULE_ID, PLAYERS_TAB);
    this.#query = "";
    return this.render();
  }

  /** SET-36: a switch or a value of the tab changed: only the draft moves, Save writes the world setting. */
  #editImposed(id, change) {
    const draft = this.#imposed ?? worldImposed();
    const first = (change.on === true) ? { value: game.settings.get(...this.#split(id)) } : {};
    this.#imposed = editDraft(draft, id, { ...first, ...change });
    return this.render();
  }

  /** #455: the table's switches as the window shows them (pending values included). */
  #autoRollState() {
    return autoRollState(key => this.#value(MODULE_ID, key));
  }

  /** #455: the automatic roll table belongs under the automation level, for a viewer who may change world settings. */
  #hasAutoRoll(ns, key) {
    return (ns === MODULE_ID) && (key === LEVEL_SETTING) && canEditWorld();
  }

  /** #455: the table in its tab: "Advanced" on only. */
  #autoRoll(ns, key) {
    if ( !this.#hasAutoRoll(ns, key) || !readView(MODULE_ID).advanced ) return "";
    return autoRollTable(this.#autoRollState());
  }

  /** #525: the table among the search's results: "Advanced" off too, then with the tag naming its class (SET-06). */
  #foundAutoRoll() {
    return autoRollTable(this.#autoRollState(), readView(MODULE_ID).advanced ? "" : classTag("advanced"));
  }

  /** #455: a switch of the table clicked: the matching setting gets its pending value (nothing is written before Save). */
  #editAutoRoll(roll, side, on) {
    const { key, value } = autoRollEdit(roll, side, on, this.#value(MODULE_ID, "damageFlow"));
    this.#pending.set(`${MODULE_ID}.${key}`, value);
    this.#remove.delete(`${MODULE_ID}.${key}`);
    return this.render();
  }

  /** A frame's title: the engine's (`DND5ECOMBAT.Reglages.Groupe.<id>`), or for a neighbour `<module>.Reglages.Groupe.<id>`. */
  #groupLabel(ns, id) {
    const own = `DND5ECOMBAT.Reglages.Groupe.${id}`;
    const theirs = `${ns}.Reglages.Groupe.${id}`;
    if ( (ns !== MODULE_ID) && game.i18n.has(theirs) ) return game.i18n.localize(theirs);
    return game.i18n.has(own) ? game.i18n.localize(own) : id;
  }

  #row(ns, key, searching, state={ sub: false, off: false }) {
    const s = settingOf(ns, key);
    const id = `${ns}.${key}`;
    const value = this.#value(ns, key);
    const changed = !foundry.utils.equals(value, s.default);
    const cls = classOf(key, windows.get(ns));
    const open = searching || this.#opened.has(id);
    const hint = tr(s.hint);
    const warned = gestureRowWarning(id, value);   // #460, MNU-16
    const fixed = !game.user.isGM && imposedHere(id);   // SET-39: fixed by the GM on this client: greyed, no padlock, no defaults
    const forPlayers = game.user.isGM && canEditWorld() && Object.hasOwn(this.#imposed ?? worldImposed(), id);   // the GM's own row of an imposed setting
    return `<div class="das-settings__row ${sectionOf(s)}${state.sub ? " sub" : ""}${state.off ? " off" : ""}" data-key="${esc(id)}">
      <div><div class="name">${esc(tr(s.name) || key)}
        ${hint ? `<button type="button" class="das-settings__help${open ? " on" : ""}" data-help="${esc(id)}" aria-label="${esc(loc("Reglages.Aide"))}">?</button>` : ""}
        ${s.requiresReload ? `<span class="das-settings__badge reload">${esc(loc("Reglages.Recharge"))}</span>` : ""}
        ${changed ? `<span class="das-settings__badge changed">${esc(loc("Reglages.Modifie"))}</span>` : ""}${warned.badge}${fixed ? imposedTag() : forPlayers ? imposedOnPlayersTag() : ""}
        ${shownWith(cls, readView(MODULE_ID)) ? "" : classTag(cls)}</div>
        ${(open && hint) ? `<p class="hint">${esc(hint)}</p>` : ""}${warned.warning}</div>
      <div class="ctl">${fixed ? "" : lockButton(id, this.#lock(id))}${this.#control(id, s, value, state.off || fixed)}</div></div>`;
  }

  #control(id, s, value, off=false) {
    // An option of a rule that is off: greyed out, not editable (it keeps its value).
    let html = this.#field(id, s, value);
    // #455: a switch of the automatic roll table differs from the levels' presets — the level control says so (display only).
    if ( id === `${MODULE_ID}.${LEVEL_SETTING}` ) html = withCustomLevel(html, value, this.#autoRollState());
    return off ? html.replace(/<(input|select|color-picker)\b/g, "<$1 disabled") : html;
  }

  #field(id, s, value) {
    const type = kindOf(s);
    const key = esc(id);
    if ( type === "Boolean" ) return `<input type="checkbox" data-key="${key}" ${value ? "checked" : ""}>`;
    if ( s.choices ) {
      const options = Object.entries(s.choices).map(([v, label]) =>
        `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(tr(label))}</option>`).join("");
      return `<select data-key="${key}">${options}</select>`;
    }
    if ( type === "Color" ) return `<color-picker data-key="${key}" value="${esc(String(value ?? ""))}"></color-picker>`;
    if ( (type === "Number") && rangeOf(s) ) {
      const { min, max, step } = rangeOf(s);
      return `<span class="range"><input type="range" data-key="${key}" min="${min}" max="${max}" step="${step}" value="${value}">
        <input type="number" data-key="${key}" min="${min}" max="${max}" step="${step}" value="${value}"></span>`;
    }
    if ( type === "Number" ) return `<input type="number" data-key="${key}" value="${value}">`;
    return `<input type="text" data-key="${key}" value="${esc(value)}">`;
  }

  /** A workshop: its tools as large cards, under a line saying what the module is (its description). */
  #workshop(ns, tools) {
    if ( !tools.length ) return "";
    const about = game.modules.get(ns)?.description ?? "";
    return `${about ? `<p class="das-settings__about">${esc(about.replace(/<[^>]*>/g, ""))}</p>` : ""}
      <div class="das-settings__cards">${tools.map(t => `<button type="button" class="das-settings__card" data-tool="${esc(t.id)}">
        <i class="${t.icon ?? "fa-solid fa-toolbox"}"></i><strong>${esc(tr(t.name))}</strong>
        ${t.hint ? `<span>${esc(tr(t.hint))}</span>` : ""}<em>${esc(tr(t.button))}</em></button>`).join("")}</div>`;
  }

  #tools(tools) {
    if ( !tools.length ) return "";
    const gmOnly = tools.every(t => !t.everyone);
    return `<h3 class="das-settings__section ${gmOnly ? "world" : "client"}">${esc(loc("Reglages.Outils"))}${gmOnly ? `<span>${esc(loc("Reglages.Qui.world"))}</span>` : ""}</h3>
      ${tools.map(t => `<div class="das-settings__tool"><div><div class="name"><i class="${t.icon ?? "fa-solid fa-toolbox"}"></i> ${esc(tr(t.name))}</div>
        ${t.hint ? `<p class="hint">${esc(tr(t.hint))}</p>` : ""}</div>
        <button type="button" class="das-button ghost" data-tool="${esc(t.id)}">${esc(tr(t.button))}</button></div>`).join("")}`;
  }

  _onRender() {
    const el = this.element;
    el.querySelectorAll("[data-module]").forEach(b => b.addEventListener("click", () => { this.#module = b.dataset.module; this.#query = ""; this.#hiddenList = false; this.render(); }));
    el.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => {
      this.#tab.set(this.#module, b.dataset.tab);
      this.#query = "";
      this.#hiddenList = false;
      this.render();
    }));
    el.querySelectorAll("[data-help]").forEach(b => b.addEventListener("click", () => {
      const k = b.dataset.help;
      if ( this.#opened.has(k) ) this.#opened.delete(k);
      else this.#opened.add(k);
      this.render();
    }));
    const tools = new Map([...windows.values()].flatMap(w => w.tabs.flatMap(t => t.tools ?? [])).map(t => [t.id, t]));
    el.querySelectorAll("[data-tool]").forEach(b => b.addEventListener("click", () => tools.get(b.dataset.tool)?.open?.()));
    const search = el.querySelector("input[name=query]");
    search?.addEventListener("input", () => {
      this.#query = search.value;
      this.render().then(() => {
        const again = this.element.querySelector("input[name=query]");
        again?.focus();
        again?.setSelectionRange(again.value.length, again.value.length);
      });
    });
    // The fields only: the row also carries `data-key`, and a field's `change` bubbles up to it (a row has neither
    // `checked` nor `value`: a checkbox came back unchecked, a slider at its default value — seen by the user on 2026-10-18).
    for ( const input of el.querySelectorAll(".ctl [data-key]") ) {
      // A number's slider follows its field live; the redraw ("modified" badge) waits for the end of the gesture.
      if ( input.type === "range" ) input.addEventListener("input", () => {
        el.querySelector(`input[type=number][data-key="${CSS.escape(input.dataset.key)}"]`).value = input.value;
      });
      input.addEventListener("change", () => { this.#take(input); this.render(); });
    }
    for ( const [which, name] of [["advanced", "viewAdvanced"], ["house", "viewHouseRules"]] ) {
      el.querySelector(`.das-settings__view input[name=${name}]`)?.addEventListener("change", async event => {
        await setView(MODULE_ID, which, event.target.checked);
        this.render();
      });
    }
    bindLocks(el, id => this.#toggleLock(id));
    bindPlayers(el, (id, change) => this.#editImposed(id, change), () => this.#openPlayers());
    bindAutoRoll(el, (roll, side, on) => this.#editAutoRoll(roll, side, on));
    el.querySelector("[data-action=defaults]")?.addEventListener("click", () => this.#defaults());
    el.querySelector("[data-action=hidden-list]")?.addEventListener("click", () => { this.#hiddenList = !this.#hiddenList; this.#query = ""; this.render(); });
    el.querySelector("[data-action=view-note-ok]")?.addEventListener("click", async () => { await markNoteSeen(MODULE_ID); this.render(); });
    el.querySelector("[data-action=cancel]")?.addEventListener("click", () => this.close());
    el.querySelector("[data-action=save]")?.addEventListener("click", () => this.#save());
    el.querySelector("[data-action=export]")?.addEventListener("click", () => exportToFile({ includeClient: this.#includeClient, pending: this.#pending.size }));
    el.querySelector("[data-action=import]")?.addEventListener("click", () => this.#import());
    el.querySelector(".das-settings__transfer input[name=includeClient]")?.addEventListener("change", event => { this.#includeClient = event.target.checked; });
  }

  /** "module.key" → [module, key] (a module id has no dot; a key may have one). */
  #split(id) {
    const i = id.indexOf(".");
    return [id.slice(0, i), id.slice(i + 1)];
  }

  #take(input) {
    const id = input.dataset.key;
    const s = settingOf(...this.#split(id));
    const type = kindOf(s);
    const range = rangeOf(s);
    let value = (type === "Boolean") ? input.checked : (type === "Number") ? Number(input.value) : input.value;
    if ( (type === "Number") && !Number.isFinite(value) ) value = s.default;
    if ( (type === "Number") && range ) value = Math.min(range.max, Math.max(range.min, value));
    this.#pending.set(id, value);
    this.#remove.delete(id);
    if ( levelDependent(id) ) this.#keep.add(id);   // #424 A2: changing the value closes the padlock
  }

  #defaults() {
    const ns = this.#module;
    const tab = this.#tabs(ns).find(t => t.id === this.#tab.get(ns));
    // #424 A1: the visible rows show their default and lose their stored value at Save (nothing written for them).
    for ( const key of tab?.keys ?? [] ) {
      if ( !game.user.isGM && imposedHere(`${ns}.${key}`) ) continue;   // SET-39: the defaults button skips a fixed row
      this.#pending.set(`${ns}.${key}`, settingOf(ns, key).default);
      this.#remove.add(`${ns}.${key}`);
      this.#keep.delete(`${ns}.${key}`);
    }
    // #455, #363: the table's attack and saves switches belong to the General tab's "defaults" when the table shows.
    if ( (ns === MODULE_ID) && tab?.keys.includes(LEVEL_SETTING) && readView(MODULE_ID).advanced ) {
      for ( const key of [...Object.values(ATTACK_SWITCHES), ...Object.values(SAVE_SWITCHES)] ) { this.#pending.set(`${ns}.${key}`, true); this.#remove.add(`${ns}.${key}`); }
    }
    this.render();
    ui.notifications.info(loc("Reglages.DefautsRemis"));
  }

  async #save() {
    let reload = false;
    const allowed = [...this.#pending].filter(([id]) => {
      const s = settingOf(...this.#split(id));
      return s && ((s.scope !== "world") || canEditWorld()) && (game.user.isGM || !imposedHere(id));
    });
    if ( this.#imposed && game.user.isGM && !foundry.utils.equals(this.#imposed, worldImposed()) ) await writeWorldImposed(this.#imposed);
    this.#imposed = null;
    const steps = saveSteps(allowed, this.#remove, { stored: isStored, read: id => game.settings.get(...this.#split(id)),
      equals: foundry.utils.equals }, this.#keep);
    for ( const step of steps ) {
      const [ns, key] = this.#split(step.id);
      if ( step.action === "remove" ) {
        if ( (await removeStored(step.id)).reload ) reload = true;
        continue;
      }
      await game.settings.set(ns, key, step.value);
      if ( settingOf(ns, key).requiresReload ) reload = true;
    }
    this.#pending.clear();
    this.#remove.clear();
    this.#keep.clear();
    await this.close();
    ui.notifications.info(loc("Reglages.Enregistre"));
    if ( !reload ) return;
    // Like the welcome window (automation level): we ask for confirmation, then everyone reloads (the GM) or this station alone.
    const yes = await foundry.applications.api.DialogV2.confirm({
      classes: ["das-themed"],
      window: { title: tr("DND5ECOMBAT.Reglages.Titre") }, content: `<p>${esc(loc("Reglages.RechargerQuestion"))}</p>`, rejectClose: false
    });
    if ( !yes ) return;
    if ( game.user.isGM ) game.socket.emit("reload");
    foundry.utils.debouncedReload();
  }
};

/** The window, opened on a module's tab (the engine by default). */
export function openSettings(ns=MODULE_ID) {
  return new (appClass())().showModule(ns).render({ force: true });
}

/** A module's "Open settings" button in Foundry's list: the same window, on its tab. */
const launcherFor = ns => class extends appClass() {
  constructor(options={}) {
    super(options);
    this.showModule(ns);
  }
};

/** Registers a module in the window, and its button in Foundry's settings. */
function declare(win, menu={}) {
  windows.set(win.namespace, win);
  if ( game.settings.registerMenu ) game.settings.registerMenu(win.namespace, "settingsWindow", {
    name: menu.name ?? "DND5ECOMBAT.Reglages.Menu.NomVoisin", label: menu.label ?? "DND5ECOMBAT.Reglages.Menu.Bouton",
    hint: menu.hint ?? "DND5ECOMBAT.Reglages.Menu.AideVoisin", icon: menu.icon ?? "fa-solid fa-sliders", type: launcherFor(win.namespace), restricted: false
  });
  // Declared after `setup` (a neighbouring module registering late): its settings leave the list right away.
  if ( setupDone ) adopt(win);
  return { open: () => openSettings(win.namespace) };
}

/**
 * `api.settings.registerWindow(def)`: a neighbouring module files its settings as sub-tabs in its tab of the DAS window. To be
 * called at its `init` (or its `setup`), after declaring its settings. `def`:
 * `{ namespace, title, tabs: [{ id, icon, label, keys, tools: [{ id, icon, name, hint, button, open, everyone? }] }], menu?: {
 * name, label, hint, icon } }` — a tool is reserved for the GM unless `everyone:
 * true`; `label`, `name`, `hint`, `button` are the module's translation keys (`title` is no longer read: the tab carries the
 * module's title). `tab?: { end, kind, icon }`: the module's tab at the top — `end` puts it on the right after the others,
 * `kind: "workshop"` makes it a workshop (tools as large cards, accent outline), `icon` (Font Awesome) precedes its name.
 * `portable?: string[]` (§630): the module's object settings (not shown in the window, edited in its own windows) that are plain
 * configuration and travel with the settings export / import, beside the shown ones. `advanced?: string[]`, `houseRules?: string[]`
 * (#386): the module's settings shown only with the "Advanced" or the "House rules" switch (any other is simple); each must be one
 * of its settings. `gmOnly?: string[]` (#425): the module's client settings that only matter to a GM, never shown to a player.
 * `levelDefaults?: { [key]: { [level]: value } }` (#423): defaults of the module's own settings that depend on the automation level
 * ("essentials", "assisted", "full", "cinematic"); a setting nobody has set follows the level, a stored value is kept. `imposable?: string[]`
 * (SET-35): the module's own client settings, shown in its window, that the GM may impose on players (the « Players » tab); a key that is
 * not one is refused with a log, the others still count. Returns `{ open }`. An invalid declaration is refused (error): the module then keeps Foundry's list. A "DAS ·" module that declares
 * nothing still gets its tab (§291).
 */
export function registerWindow(def) {
  const problems = validateWindow(def);
  if ( problems.length ) throw new Error(`${MODULE_ID} | settings window of ${def?.namespace ?? "?"}: ${problems.join("; ")}`);
  const known = windows.get(def.namespace);
  if ( known && !known.auto ) return { open: () => openSettings(def.namespace) };
  // Discovered first (registered after the `setup`): its plan replaces the simple tab, its settings already adopted stay.
  // #386: every key of the two lists is one of the module's settings.
  const unknown = [...(def.advanced ?? []), ...(def.houseRules ?? []), ...(def.gmOnly ?? []), ...Object.keys(def.levelDefaults ?? {})].filter(k => !settingOf(def.namespace, k));
  if ( unknown.length ) throw new Error(`${MODULE_ID} | settings window of ${def.namespace}: unknown settings in advanced / houseRules / gmOnly / levelDefaults: ${unknown.join(", ")}`);
  addLevelDefaults(def.namespace, def.levelDefaults);   // #423 step 2: applied at `setup` / `ready` (runtime/engine/levels.mjs)
  declareImposable(def.namespace, def.imposable, { shown: def.tabs.flatMap(t => t.keys ?? []), gmOnly: def.gmOnly });   // SET-35, step 2
  return declare({ namespace: def.namespace, tabs: def.tabs, tab: def.tab ?? null, shown: known?.shown ?? new Set(), portable: def.portable ?? [],
    advanced: def.advanced ?? [], houseRules: def.houseRules ?? [], gmOnly: def.gmOnly ?? [] }, def.menu ?? {});
}

/** The engine: its tools. */
const ENGINE_TOOLS = Object.freeze({
  welcome: () => openWelcome(),
  releaseNotes: () => openReleaseNotes(),
  diagnostic: () => openDiagnostic(),
  reports: () => reportsApi.open(),
  debugReport: () => openDebugReport(),
  factions: () => openFactions(),
  floatTheme: () => openFloatTheme()
});

/** §291: the "DAS" button of the sidebar's Settings tab, under "Game Settings". */
function sidebarButton(app, html) {
  const root = (html instanceof HTMLElement) ? html : html?.[0];
  if ( !root || root.querySelector(".das-sidebar-settings") ) return;
  let on = true;
  try { on = game.settings.get(MODULE_ID, SIDEBAR_SETTING); } catch { /* setting not yet declared */ }
  if ( !on ) return;
  const anchor = root.querySelector('button[data-app="configure"]');
  if ( !anchor ) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "das-sidebar-settings";
  button.innerHTML = `<img src="${LOGO}" alt="" inert> ${esc(loc("Reglages.Barre"))}`;
  button.addEventListener("click", event => { event.preventDefault(); openSettings(); });
  anchor.after(button);
}

/**
 * The window is open to everyone (each person sets their own workstation); at `setup`, once all features are declared, the
 * "DAS · " modules are discovered, and their visible settings leave Foundry's list for their tab.
 */
export function registerSettingsWindow() {
  game.settings.register(MODULE_ID, SIDEBAR_SETTING, {
    name: `DND5ECOMBAT.Reglage.${SIDEBAR_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${SIDEBAR_SETTING}.Aide`,
    scope: "client", config: true, type: Boolean, default: true,
    onChange: () => ui.settings?.render?.()
  });
  const tabs = SETTINGS_TABS.map(t => ({ ...t, label: `DND5ECOMBAT.Reglages.Onglet.${t.id}`,
    tools: (t.tools ?? []).map(tool => ({ ...tool, name: `DND5ECOMBAT.Reglages.Outil.${tool.id}.Nom`, hint: `DND5ECOMBAT.Reglages.Outil.${tool.id}.Aide`,
      button: `DND5ECOMBAT.Reglages.Outil.${tool.id}.Bouton`, open: ENGINE_TOOLS[tool.id] })) }));
  registerViewSettings(MODULE_ID);
  onImposedRedraw(() => { const app = foundry.applications.instances.get(WINDOW_ID); if ( app?.rendered ) app.render(); });
  declare({ namespace: MODULE_ID, tabs, shown: new Set(), portable: CORE_PORTABLE, advanced: CORE_ADVANCED, houseRules: CORE_HOUSE_RULES, gmOnly: CORE_GM_ONLY }, { name: "DND5ECOMBAT.Reglages.Menu.Nom", hint: "DND5ECOMBAT.Reglages.Menu.Aide" });
  // §630: the export / import carries the settings of the modules of this window (runtime/support/settings-transfer.mjs names none).
  setTransferSource(() => [...windows.values()].map(w => ({ namespace: w.namespace, shown: [...w.shown], portable: [...(w.portable ?? [])] })));
  const adoptAll = () => {
    setupDone = true;
    discover();
    for ( const win of windows.values() ) adopt(win);
  };
  route("setup", adoptAll, { label: "settings window: settings taken from Foundry's list" });
  route("ready", adoptAll, { label: "settings window: late settings taken from Foundry's list" });
  route("deleteSetting", onSettingDeleted, { always: true, label: "settings window: onChange of a removed setting value" });
  route("renderSettings", sidebarButton, { always: true, label: "settings window: DAS button not added to the sidebar" });
}
