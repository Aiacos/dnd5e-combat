/**
 * §729: the diagnostic window as a GM sees it, in English and French, light and dark (DAS theme `uiThemeUser`). On a levelled sheet
 * made for the test (diagnostic-no-loss's), the window is driven like a GM: the « Midi-QOL traces » check with its option
 * « Replace with the official version » and the preview lines; then « Items with lost effects » repaired while another module
 * refuses the rebuilt item twice (a temporary `preCreateItem` hook): the item cannot be created nor put back by the repair, the
 * before/after guard puts the sheet back (the third creation), and the result line is red. Checks: the option is shown unticked, no text is cut (each
 * line fits its box), the failed line wears the failure colour, the sheet is whole afterwards.
 * Screenshots (read-only) with `DAS_CAPTURE_DIR`: through the debugging port of the bench's GM Chrome. The French texts are the
 * module's own file loaded in memory for the test (dnd5e's own words stay English); everything is put back.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BUILD } from "./diagnostic-no-loss.mjs";

const MODULE_ID = "dnd5e-combat";

/** A PNG of a rectangle of the bench's GM page (Page.captureScreenshot with a clip: reads the page, changes nothing). */
async function capture(ctx, name, rect) {
  const dir = process.env.DAS_CAPTURE_DIR;
  if ( !dir || !rect ) return;
  try {
    const port = process.env.DAS_CAPTURE_CDP ?? { 31426: 9333, 31436: 9334, 31446: 9335 }[new URL(process.env.MCP_URL ?? "http://x").port];
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const page = targets.find(t => (t.type === "page") && /\/game/.test(t.url));
    if ( !page ) return ctx.log(`capture ${name}: no game page on ${port}`);
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const data = await new Promise((resolve, reject) => {
      ws.onmessage = event => { const m = JSON.parse(event.data); if ( m.id === 1 ) (m.result ? resolve(m.result.data) : reject(new Error(JSON.stringify(m.error)))); };
      ws.send(JSON.stringify({ id: 1, method: "Page.captureScreenshot", params: { format: "png", clip: { ...rect, scale: 1 } } }));
    });
    ws.close();
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `diagnostic-${name}.png`);
    writeFileSync(file, Buffer.from(data, "base64"));
    ctx.log(`capture: ${file}`);
  } catch(err) { ctx.log(`capture ${name}: ${err.message}`); }
}

// The module's texts in this language, in memory only (args.lang "en" puts the saved English back).
const LANGUAGE = `
const i18n = game.i18n;
globalThis.__dasWindowTexts ??= foundry.utils.deepClone(i18n.translations.DND5ECOMBAT);
if ( args.lang === "en" ) { i18n.translations.DND5ECOMBAT = foundry.utils.deepClone(globalThis.__dasWindowTexts); return "en"; }
const flat = await (await fetch("modules/${MODULE_ID}/lang/" + args.lang + ".json")).json();
i18n.translations.DND5ECOMBAT = foundry.utils.mergeObject(foundry.utils.deepClone(globalThis.__dasWindowTexts), foundry.utils.expandObject(flat).DND5ECOMBAT);
return i18n.localize("DND5ECOMBAT.Diagnostic.Titre");`;

// Opens the window on one check, runs its scan, shows the actor's lines, sets the theme; returns what is on screen.
const SHOW = `
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async test => { for ( let i = 0; i < 200; i++ ) { if ( test() ) return true; await wait(100); } return false; };
await game.settings.set("${MODULE_ID}", "uiThemeUser", args.theme);
let app = foundry.applications.instances.get("das-diagnostic");
if ( args.check ) {
  app = await game.modules.get("${MODULE_ID}").api.diagnostic.open({ check: args.check });
  app.setPosition({ left: 60, top: 40, width: 820, height: 680 });
  await until(() => app.element.querySelector("[data-action=scan]"));
  app.element.querySelector("[data-action=scan]").click();
  await until(() => app.element.querySelector(".das-check"));
}
await wait(600);
const el = app.element;
const mine = [...el.querySelectorAll(".das-task, .das-results li")].filter(n => n.textContent.includes(args.name));
mine[0]?.scrollIntoView({ block: "center" });
if ( args.check ) el.querySelector(".das-option")?.scrollIntoView({ block: "start" });
await wait(300);
const cut = [...el.querySelectorAll(".das-task__text, .das-task__where, .das-option span, .das-results li span, .das-muted")]
  .filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.textContent.slice(0, 60));
const r = el.getBoundingClientRect();
const option = el.querySelector("[data-option='clean-midi.replace']");
const ko = el.querySelector(".das-results li.ko span:last-child");
return { rect: { x: r.x, y: r.y, width: r.width, height: r.height }, cut, theme: [...el.classList].filter(c => /theme/.test(c)),
  option: option ? { checked: option.checked, text: option.nextElementSibling?.textContent } : null,
  lines: mine.map(n => n.textContent.replace(/\\s+/g, " ").trim()),
  koColor: ko ? getComputedStyle(ko).color : null, okColor: el.querySelector(".das-results li.ok span:last-child") ? getComputedStyle(el.querySelector(".das-results li.ok span:last-child")).color : null };`;

// Ticks only this actor's task, repairs through the window and its confirmation, while the rebuilt item is refused twice. The confirmation is
// the dialog that opens after the click: another module's may already be there (BBMM's « New modules detected », opened when the world loads).
const REPAIR = `
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async test => { for ( let i = 0; i < 300; i++ ) { if ( test() ) return true; await wait(100); } return false; };
const app = foundry.applications.instances.get("das-diagnostic");
let refused = 0;
const hook = Hooks.on("preCreateItem", doc => { if ( (doc.id === args.itemId) && (refused++ < 2) ) return false; });
try {
  app.element.querySelector("[data-action=uncheckAll]")?.click();
  await wait(500);
  const box = [...app.element.querySelectorAll("input[data-task]")].find(b => b.closest(".das-task").textContent.includes(args.name));
  if ( !box ) return { error: "task not found" };
  box.checked = true; box.dispatchEvent(new Event("change"));
  const before = new Set(foundry.applications.instances.values());
  const yes = () => [...foundry.applications.instances.values()].filter(a => !before.has(a) && (a instanceof foundry.applications.api.DialogV2))
    .map(a => a.element?.querySelector("button[data-action=yes]")).find(Boolean);
  app.element.querySelector("[data-action=repair]").click();
  if ( !await until(yes) ) return { error: "no confirmation window" };
  yes().click();
  await until(() => app.element.querySelector(".das-results"));
  return { refused };
} finally { Hooks.off("preCreateItem", hook); }`;

const CLOSE = `
await foundry.applications.instances.get("das-diagnostic")?.close();
if ( globalThis.__dasWindowTexts ) { game.i18n.translations.DND5ECOMBAT = globalThis.__dasWindowTexts; delete globalThis.__dasWindowTexts; }
await game.settings.set("${MODULE_ID}", "uiThemeUser", args.theme ?? "");
return true;`;

export default {
  name: "diagnostic-window — the diagnostic window in English and French, light and dark: option, preview lines, a red failure line",

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 300000 });
    const script = async (code, args) => { const r = await ctx.call("run-script", { code, args, waitMs: 30000 }); return r?.result ?? r; };
    const actors = [], backups = [];
    const hadPack = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => [])) ?? "").includes("world.das-backups");
    const theme = await script(`return game.settings.get("${MODULE_ID}", "uiThemeUser");`, {});
    ctx.restore(async () => {
      for ( const b of (await api("diagnosticBackups", {})) ?? [] ) if ( b.roots.some(r => actors.some(id => r.uuid === `Actor.${id}`)) ) backups.push(b.uuid);
      return api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors });
    });
    ctx.restore(() => script(CLOSE, { theme }));

    for ( const lang of ["en", "fr"] ) {
      await script(LANGUAGE, { lang });
      const name = `DAS window ${lang} (test)`;
      const hero = await script(BUILD, { name, scenario: "diagnostic-window" });
      if ( hero?.actorId ) actors.push(hero.actorId);
      if ( !ctx.expect(!!hero?.actorId, `${lang}: sheet built (${hero?.error ?? "ok"})`) ) return;

      for ( const [i, scheme] of ["light", "dark"].entries() ) {
        const shown = await script(SHOW, { check: i ? null : "clean-midi", name, theme: `dnd5e-${scheme}` });
        ctx.log(`${lang} ${scheme} clean-midi: ${shown.lines.join(" | ")}`);
        ctx.expect(shown.option && !shown.option.checked, `${lang} ${scheme}: the option is shown, unticked (${shown.option?.text?.slice(0, 60)})`);
        ctx.expect(shown.lines.some(l => /♻/.test(l)), `${lang} ${scheme}: the preview line names the replacement the option would make`);
        ctx.expect(!shown.cut.length, `${lang} ${scheme}: no text cut (${shown.cut.join(" | ")})`);
        ctx.expect(shown.theme.includes(`theme-${scheme}`), `${lang} ${scheme}: the window wears the ${scheme} theme (${shown.theme})`);
        await capture(ctx, `${lang}-${scheme}-preview`, shown.rect);
      }

      const opened = await script(SHOW, { check: "item-effects", name, theme: "dnd5e-light" });
      ctx.expect(opened.lines.length > 0, `${lang}: item-effects lists the ammunition`);
      const repaired = await script(REPAIR, { name, itemId: hero.ammoId });
      ctx.expect(repaired?.refused === 3, `${lang}: repaired through the window, the rebuilt item refused twice, then put back by the guard (${JSON.stringify(repaired)})`);
      for ( const scheme of ["light", "dark"] ) {
        const shown = await script(SHOW, { check: null, name, theme: `dnd5e-${scheme}` });
        ctx.log(`${lang} ${scheme} result: ${shown.lines.join(" | ")}`);
        ctx.expect(shown.lines.some(l => /Put back|Remis/.test(l) && !/backup|sauvegarde/.test(l)), `${lang} ${scheme}: the failed line says the sheet was put back, and sends to no backup`);
        ctx.expect(!!shown.koColor && (shown.koColor !== shown.okColor), `${lang} ${scheme}: the failed line wears the failure colour (${shown.koColor})`);
        ctx.expect(!shown.cut.length, `${lang} ${scheme}: no text cut (${shown.cut.join(" | ")})`);
        await capture(ctx, `${lang}-${scheme}-result`, shown.rect);
      }
      const sheet = await ctx.call("get-actor", { actorId: hero.actorId });
      ctx.expect((sheet.items ?? []).some(i => i._id === hero.ammoId), `${lang}: the ammunition is on the sheet again, same id`);
      await script(CLOSE, { theme });
      // The guard's put-back is reported on the console on purpose: read here.
      await ctx.clientErrors();
    }
  }
};
