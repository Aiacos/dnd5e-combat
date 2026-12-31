/**
 * §630: the Export and Import buttons of the DAS settings window (GM), and the import confirmation window. An import never writes
 * before the GM confirms: the window lists what changes (setting, current → new), what is ignored and why, and warns when a module's
 * version differs from the file's. The work itself is runtime/support/settings-transfer.mjs, the same path as the bench's.
 */
import { MODULE_ID } from "../constants.mjs";
import { shortTitle } from "../core/support/settings-layout.mjs";
import { sameValue } from "../core/support/settings-transfer.mjs";
import { exportSettings, previewImport, applyImport } from "../runtime/support/settings-transfer.mjs";
import { loc, esc } from "../runtime/shared.mjs";
import { DAMAGE_KEY } from "../core/engine/auto-roll.mjs";
import { autoRollLabel, damageModeText } from "./settings-autoroll.mjs";

const WINDOW_ID = "das-settings-import";
const tr = key => (key ? game.i18n.localize(key) : "");
const configOf = (ns, key) => game.settings.settings.get(`${ns}.${key}`) ?? null;
const moduleTitle = ns => shortTitle(game.modules.get(ns)?.title ?? ns);
/** The Core's hidden settings that a window of their own already titles. */
const TITLED = { withoutDas: "SansDAS.Liste.Titre", imposedSettings: "Reglages.Imposes.Titre" };

/**
 * A setting's label: its own; for one the window does not show, the automatic roll table's words, the title of its own window, or
 * `ReglagesTransfert.Nom` (`floatTheme`, and the retired settings an older file still holds). Its key only when nothing names it.
 */
export function settingName(ns, key) {
  const own = tr(configOf(ns, key)?.name);
  if ( own ) return own;
  const hidden = (ns === MODULE_ID) ? (autoRollLabel(key) ?? (Object.hasOwn(TITLED, key) ? loc(TITLED[key]) : null)) : null;
  if ( hidden ) return hidden;
  const named = `DND5ECOMBAT.ReglagesTransfert.Nom.${key}`;
  return ((ns === MODULE_ID) && game.i18n.has(named)) ? game.i18n.localize(named) : key;
}

/** A value as the GM reads it: on / off, a choice's label, a short text, « n entries » for an object or a list. */
function shown(ns, key, value) {
  if ( (ns === MODULE_ID) && (key === DAMAGE_KEY) ) return damageModeText(value);
  if ( typeof value === "boolean" ) return loc(value ? "ReglagesTransfert.Oui" : "ReglagesTransfert.Non");
  const choices = configOf(ns, key)?.choices;
  if ( choices && (typeof choices === "object") && !Array.isArray(choices) && (String(value) in choices) ) return tr(choices[String(value)]) || String(value);
  if ( Array.isArray(value) ) return loc("ReglagesTransfert.Objet", { n: value.length });
  if ( (typeof value === "object") && (value !== null) ) return loc("ReglagesTransfert.Objet", { n: Object.keys(value).length });
  if ( (value === "") || (value === null) || (value === undefined) ) return loc("ReglagesTransfert.Vide");
  const text = String(value);
  return (text.length > 60) ? `${text.slice(0, 59)}…` : text;
}

/** #424 A3: the row's stored-or-not after the import — « follows the level » for a removed value, « kept value » for a value stored as is. */
function stateTag(c) {
  const tag = (c.action === "remove") ? "Reglages.Cadenas.Suit" : sameValue(c.from, c.to) ? "Reglages.Cadenas.Garde" : null;
  return tag ? ` <span class="das-settings__badge">${esc(loc(tag))}</span>` : "";
}

/** Export: the file is saved by the browser. `pending`: unsaved changes in the settings window, which an export does not carry. */
export function exportToFile({ includeClient=false, pending=0 }={}) {
  const { file, name } = exportSettings({ includeClient });
  foundry.utils.saveDataToFile(JSON.stringify(file, null, 2), "application/json", name);
  const n = Object.values(file.settings).reduce((sum, mods) => sum + Object.values(mods).reduce((s, v) => s + Object.keys(v).length, 0), 0);
  ui.notifications.info(loc("ReglagesTransfert.Exporte", { n, file: name }));
  if ( pending ) ui.notifications.warn(loc("ReglagesTransfert.NonEnregistre"));
  return file;
}

/** Lets the GM choose a file; resolves with its text, or null. */
export function pickFile() {
  return new Promise(resolve => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", async () => resolve(input.files?.[0] ? await input.files[0].text() : null), { once: true });
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.click();
  });
}

let ImportClass = null;
const ImportApp = () => ImportClass ??= class SettingsImportApp extends foundry.applications.api.ApplicationV2 {
  constructor({ text, includeClient=false, resolve }={}) {
    super({ id: WINDOW_ID });
    this.text = text;
    this.includeClient = !!includeClient;
    this.resolve = resolve;
    this.preview = previewImport(text, { includeClient: this.includeClient });
  }

  static DEFAULT_OPTIONS = {
    classes: ["das-screen", "das-themed", "das-settings-import"],
    window: { icon: "fa-solid fa-file-import", resizable: true },
    position: { width: 720, height: "auto" },
    actions: {
      confirm: SettingsImportApp.#confirm,
      cancel: SettingsImportApp.#cancel
    }
  };

  get title() {
    return loc("ReglagesTransfert.Titre");
  }

  async _renderHTML() {
    const { file, plan } = this.preview;
    const date = file.exported ? new Date(file.exported).toLocaleString(game.i18n.lang) : "?";
    const versions = plan.versions.length ? `<div class="das-warning"><p><i class="fa-solid fa-triangle-exclamation"></i> ${esc(loc("ReglagesTransfert.Versions"))}</p>
      <ul>${plan.versions.map(v => `<li>${esc(loc("ReglagesTransfert.VersionLigne", { module: moduleTitle(v.ns), file: v.file ?? "?", here: v.here ?? "?" }))}</li>`).join("")}</ul></div>` : "";
    const rows = plan.changes.map(c => `<tr data-key="${esc(`${c.ns}.${c.key}`)}"><td>${esc(moduleTitle(c.ns))}</td>
      <td>${esc(settingName(c.ns, c.key))}${c.requiresReload ? ` <span class="das-settings__badge reload">${esc(loc("Reglages.Recharge"))}</span>` : ""}
        ${(c.scope !== "world") ? ` <span class="das-settings__badge client">${esc(loc("ReglagesTransfert.Perso"))}</span>` : ""}</td>
      <td class="from">${esc(shown(c.ns, c.key, c.from))}</td><td class="arrow">→</td><td class="to">${esc(shown(c.ns, c.key, c.to))}${stateTag(c)}</td></tr>`).join("");
    const changes = plan.changes.length
      ? `<table class="das-settings-import__table"><thead><tr><th>${esc(loc("ReglagesTransfert.Colonne.Module"))}</th><th>${esc(loc("ReglagesTransfert.Colonne.Reglage"))}</th>
          <th>${esc(loc("ReglagesTransfert.Colonne.Actuel"))}</th><th></th><th>${esc(loc("ReglagesTransfert.Colonne.Nouveau"))}</th></tr></thead><tbody>${rows}</tbody></table>`
      : `<p class="das-muted">${esc(loc("ReglagesTransfert.Aucun"))}</p>`;
    const ignored = plan.ignored.length ? `<details class="das-settings-import__ignored" open><summary>${esc(loc("ReglagesTransfert.Ignores", { n: plan.ignored.length }))}</summary>
      <ul>${plan.ignored.map(i => `<li data-reason="${esc(i.reason)}"><strong>${esc(i.key ? `${moduleTitle(i.ns)} › ${settingName(i.ns, i.key)}` : (game.modules.get(i.ns)?.title ?? i.ns))}</strong>
        — ${esc(loc(`ReglagesTransfert.Raison.${i.reason}`))}</li>`).join("")}</ul></details>` : "";
    const root = document.createElement("div");
    root.className = "das-settings-import__body";
    root.innerHTML = `
      <p class="das-muted">${esc(loc("ReglagesTransfert.Source", { world: file.world?.title ?? file.world?.id ?? "?", date }))}
        ${file.includesClient ? esc(loc("ReglagesTransfert.SourceClient")) : ""}</p>
      ${(file.version < 2) ? `<p class="das-muted old-file">${esc(loc("ReglagesTransfert.AncienFichier"))}</p>` : ""}
      ${versions}
      <h3>${esc(loc("ReglagesTransfert.Changements", { n: plan.changes.length }))}</h3>
      ${changes}
      ${plan.same ? `<p class="das-muted">${esc(loc("ReglagesTransfert.Identiques", { n: plan.same }))}</p>` : ""}
      ${ignored}
      <footer class="das-settings__footer">
        <label class="das-settings-import__client"><input type="checkbox" name="includeClient" ${this.includeClient ? "checked" : ""}> ${esc(loc("ReglagesTransfert.Client"))}</label>
        <span class="spacer"></span>
        <button type="button" class="das-button ghost" data-action="cancel">${esc(loc("Reglages.Annuler"))}</button>
        <button type="button" class="das-button" data-action="confirm" ${plan.changes.length ? "" : "disabled"}><i class="fa-solid fa-file-import"></i>
          ${esc(loc("ReglagesTransfert.Valider", { n: plan.changes.length }))}</button>
      </footer>`;
    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onRender() {
    this.element.querySelector('input[name="includeClient"]')?.addEventListener("change", event => {
      this.includeClient = event.target.checked;
      this.preview = previewImport(this.text, { includeClient: this.includeClient });
      this.render();
    });
  }

  /** Closing the window without confirming is a « no ». */
  async close(options) {
    this.resolve?.(null);
    this.resolve = null;
    return super.close(options);
  }

  static async #confirm() {
    const plan = this.preview.plan;
    const resolve = this.resolve;
    this.resolve = null;
    await this.close();
    resolve?.(plan);
  }

  static async #cancel() {
    await this.close();
  }
};

/**
 * Reads the file, shows the confirmation window, writes what the GM confirmed, reports the count and offers a reload when a changed
 * setting needs one. Resolves with `{ applied, failed, reload }`, or null when nothing was written (unreadable file, cancelled).
 */
export async function importFromText(text, { includeClient=false }={}) {
  if ( !game.user.isGM ) return null;
  const first = previewImport(text, { includeClient });
  if ( first.error ) {
    ui.notifications.error(loc(`ReglagesTransfert.Erreur.${first.error}`));
    return null;
  }
  foundry.applications.instances.get(WINDOW_ID)?.close();
  const plan = await new Promise(resolve => new (ImportApp())({ text, includeClient, resolve }).render({ force: true }));
  if ( !plan?.changes?.length ) return null;
  const result = await applyImport(plan);
  ui.notifications.info(loc("ReglagesTransfert.Importe", { n: result.applied }));
  if ( result.failed.length ) {
    ui.notifications.warn(loc("ReglagesTransfert.Echecs", { n: result.failed.length,
      list: result.failed.map(f => `${moduleTitle(f.ns)} › ${settingName(f.ns, f.key)}`).join(", ") }));
  }
  if ( result.reload ) {
    const yes = await foundry.applications.api.DialogV2.confirm({ classes: ["das-themed"], window: { title: loc("ReglagesTransfert.Titre") },
      content: `<p>${esc(loc("Reglages.RechargerQuestion"))}</p>`, rejectClose: false });
    if ( yes ) {
      game.socket.emit("reload");
      foundry.utils.debouncedReload();
    }
  }
  return result;
}

/** The import window opened on a text, for a check or a screenshot (bench): nothing is written unless its button is clicked. */
export function openImportWindow(text, { includeClient=false }={}) {
  if ( previewImport(text).error ) return null;
  foundry.applications.instances.get(WINDOW_ID)?.close();
  return new (ImportApp())({ text, includeClient, resolve: () => {} }).render({ force: true });
}
