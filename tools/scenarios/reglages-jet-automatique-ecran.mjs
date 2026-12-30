/**
 * #455 step 1, on screen: the "Automatic roll" table of the DAS settings window (Automation tab) as the GM sees it in English,
 * French and Brazilian Portuguese, light and dark (DAS theme `uiThemeUser`), and what a player sees of it. Checks:
 *  1. GM, each language and theme: the window wears the theme; the table is there with its seven rows (« Advanced » off); no text of the
 *     table (title, help, column heads, row names, notes, « coming soon ») is cut, none shows markup; the column heads' text differs from
 *     their background (colours logged); a switch clicked flips at once and the level control reads « Custom (base: …) » in that language;
 *     at the Essentials level (not saved) the rows without effect show no switch, nothing cut either; the window is closed unsaved;
 *  2. GM, once: Players' attack switch off then Save writes the hidden world setting; on again then Save puts it back;
 *  3. player (« claude player », his « Advanced » switch on): no Automation tab, no table and none of the retired settings anywhere.
 * Screenshots (read-only) with `DAS_CAPTURE_DIR`: through the debugging port of the bench's GM Chrome, and of the player's Chrome (GM
 * port + 10). The texts are the module's own language files loaded in memory for the test (Foundry's and dnd5e's stay English).
 * Restored: the theme, « Advanced » (GM and player), « Damage and healing », the two hidden attack settings, the texts; windows closed.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MODULE_ID = "dnd5e-combat";
const ATTACK = ["autoRollAttackPlayers", "autoRollAttackNpc"];

/** A PNG of a rectangle of a bench page (Page.captureScreenshot with a clip: reads the page, changes nothing). */
async function capture(ctx, name, rect, { player=false }={}) {
  const dir = process.env.DAS_CAPTURE_DIR;
  if ( !dir || !rect ) return;
  try {
    const gmPort = process.env.DAS_CAPTURE_CDP ?? { 31426: 9333, 31436: 9334, 31446: 9335 }[new URL(process.env.MCP_URL ?? "http://x").port];
    const port = player ? Number(gmPort) + 10 : gmPort;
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
    const file = join(dir, `autoroll-${name}.png`);
    writeFileSync(file, Buffer.from(data, "base64"));
    ctx.log(`capture: ${file}`);
  } catch(err) { ctx.log(`capture ${name}: ${err.message}`); }
}

// The module's texts in this language, in memory only (args.lang "en" puts the saved English back).
const LANGUAGE = `
const i18n = game.i18n;
globalThis.__dasAutoRollTexts ??= foundry.utils.deepClone(i18n.translations.DND5ECOMBAT);
if ( args.lang === "en" ) { i18n.translations.DND5ECOMBAT = foundry.utils.deepClone(globalThis.__dasAutoRollTexts); return "en"; }
const flat = await (await fetch("modules/${MODULE_ID}/lang/" + args.lang + ".json")).json();
i18n.translations.DND5ECOMBAT = foundry.utils.mergeObject(foundry.utils.deepClone(globalThis.__dasAutoRollTexts), foundry.utils.expandObject(flat).DND5ECOMBAT);
return i18n.localize("DND5ECOMBAT.Reglages.JetAuto.Titre");`;

// Opens the window (fresh) on the Automation tab with the theme; reads the table; with args.click, clicks that switch and reads again.
const GM_SHOW = `
const wait = ms => new Promise(r => setTimeout(r, ms));
const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
await game.settings.set("${MODULE_ID}", "uiThemeUser", args.theme);
await find()?.close();
await wait(300);
(await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings();
await wait(1500);
find().setPosition({ left: 40, top: 30 });
find().element.querySelector('.das-settings__tab[data-tab="automation"]')?.click();
await wait(600);
const read = () => {
  const el = find().element;
  const table = el.querySelector(".das-autoroll");
  const level = el.querySelector('.das-settings__row[data-key="${MODULE_ID}.automationLevel"] select');
  const texts = table ? [...table.querySelectorAll("h4 span, .das-autoroll__intro, th, .das-autoroll__note, td.soon")] : [];
  const cut = texts.filter(n => (n.scrollWidth > n.clientWidth + 1) || (n.scrollHeight > n.clientHeight + 2 && getComputedStyle(n).overflow !== "visible"))
    .map(n => n.textContent.trim().slice(0, 50));
  const head = table?.querySelector("thead th");
  const bgOf = n => { for ( let x = n; x; x = x.parentElement ) { const s = getComputedStyle(x);
    if ( s.backgroundImage !== "none" || !/rgba\\(0, 0, 0, 0\\)|transparent/.test(s.backgroundColor) ) return (s.backgroundImage !== "none" ? s.backgroundImage : s.backgroundColor); } return null; };
  const tabLabel = el.querySelector('.das-settings__tab[data-tab="automation"]')?.textContent.trim() ?? null;
  const tr = table?.getBoundingClientRect();
  const markup = texts.map(n => n.textContent).filter(t => /<|&lt;|DND5ECOMBAT/.test(t));
  return { markup, classes: [...el.classList].filter(c => /theme/.test(c)), table: !!table, tabLabel,
    rows: [...el.querySelectorAll(".das-autoroll__row")].map(r => r.querySelector("th").firstChild.textContent.trim() || r.querySelector("th label").textContent.trim()),
    heads: [...el.querySelectorAll(".das-autoroll__table thead th")].map(h => h.textContent.trim()),
    headColor: head ? getComputedStyle(head).color : null, headBg: head ? bgOf(head) : null,
    rowColor: table ? getComputedStyle(table.querySelector("tbody th")).color : null,
    checked: Object.fromEntries([...el.querySelectorAll("[data-autoroll]")].map(b => [b.dataset.autoroll, b.checked])),
    levelText: level?.selectedOptions[0]?.textContent.trim() ?? null,
    levelCut: level ? level.scrollWidth > level.clientWidth + 1 : null,
    tableRect: tr ? { x: tr.x, y: tr.y, width: tr.width, height: tr.height } : null };
};
const before = read();
let after = null, low = null;
if ( args.level ) {
  const select = find().element.querySelector('.das-settings__row[data-key="${MODULE_ID}.automationLevel"] select');
  select.value = args.level;
  select.dispatchEvent(new Event("change", { bubbles: true }));
  await wait(700);
  low = read();
}
if ( args.click ) {
  find().element.querySelector('[data-autoroll="' + args.click + '"]')?.click();
  await wait(700);
  after = read();
}
const r = find().element.getBoundingClientRect();
return { before, after, low, rect: { x: r.x, y: r.y, width: r.width, height: r.height } };`;

const GM_SAVE = `
const wait = ms => new Promise(r => setTimeout(r, ms));
const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
await find()?.close();
await wait(300);
(await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings();
await wait(1500);
find().element.querySelector('.das-settings__tab[data-tab="automation"]')?.click();
await wait(400);
find().element.querySelector('[data-autoroll="' + args.click + '"]')?.click();
await wait(500);
find().element.querySelector("[data-action=save]").click();
await wait(1500);
for ( const a of [...foundry.applications.instances.values()] ) if ( a instanceof foundry.applications.api.DialogV2 ) await a.close();
await find()?.close();
return game.settings.get("${MODULE_ID}", args.key);`;

const CLOSE = `
for ( const a of [...foundry.applications.instances.values()] ) if ( a.options?.classes?.includes("das-settings") ) await a.close();
if ( globalThis.__dasAutoRollTexts ) { game.i18n.translations.DND5ECOMBAT = globalThis.__dasAutoRollTexts; delete globalThis.__dasAutoRollTexts; }
return true;`;

// Player: opens the window (fresh) with his theme, reads every tab, then shows the Mouse tab and its two attack rows.
const PLAYER_SHOW = `
const wait = ms => new Promise(r => setTimeout(r, ms));
const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
await game.settings.set("${MODULE_ID}", "uiThemeUser", args.theme);
await game.settings.set("${MODULE_ID}", "viewAdvanced", true);
await find()?.close();
await wait(300);
(await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings();
await wait(1500);
find().setPosition({ left: 40, top: 30 });
const el = () => find().element;
const tabs = [...el().querySelectorAll(".das-settings__tab")].map(t => ({ id: t.dataset.tab, label: t.textContent.trim() }));
let table = false;
for ( const t of tabs ) { el().querySelector('.das-settings__tab[data-tab="' + t.id + '"]').click(); await wait(250); table ||= !!el().querySelector(".das-autoroll"); }
el().querySelector('.das-settings__tab[data-tab="mouse"]')?.click();
await wait(500);
const rows = ["fastAttack", "quickRolls", "damageFlow"].filter(k => el().querySelector('.das-settings__row[data-key="${MODULE_ID}.' + k + '"]'));
const r = el().getBoundingClientRect();
return { user: game.user.name, isGM: game.user.isGM, lang: game.i18n.lang, classes: [...el().classList].filter(c => /theme/.test(c)), tabs, table, rows,
  rect: { x: r.x, y: r.y, width: r.width, height: r.height } };`;

const PLAYER_READ = `return { theme: game.settings.get("${MODULE_ID}", "uiThemeUser"), advanced: game.settings.get("${MODULE_ID}", "viewAdvanced") };`;
const PLAYER_RESTORE = `
for ( const a of [...foundry.applications.instances.values()] ) if ( a.options?.classes?.includes("das-settings") ) await a.close();
await game.settings.set("${MODULE_ID}", "uiThemeUser", args.theme ?? "");
await game.settings.set("${MODULE_ID}", "viewAdvanced", !!args.advanced);
return true;`;

export default {
  name: "DAS settings window on screen — the Automatic roll table in en, fr, pt-BR, light and dark, and what a player sees (#455)",
  players: true,

  async run(ctx) {
    const gm = async (code, args={}) => { const r = await ctx.call("run-script", { code, args, waitMs: 30000 }); return r?.result ?? r; };
    const set = (key, value) => gm(`await game.settings.set("${MODULE_ID}", args.key, args.value); return true;`, { key, value });
    const start = await gm(`return { advanced: game.settings.get("${MODULE_ID}", "viewAdvanced"), flow: game.settings.get("${MODULE_ID}", "damageFlow"),
      theme: game.settings.get("${MODULE_ID}", "uiThemeUser"), attack: Object.fromEntries(args.keys.map(k => [k, game.settings.get("${MODULE_ID}", k)])) };`, { keys: ATTACK });
    if ( !ctx.expect(!!start?.attack, `GM settings read (${JSON.stringify(start)})`) ) return;
    ctx.restore(async () => {
      await gm(CLOSE);
      await set("uiThemeUser", start.theme ?? "");
      await set("viewAdvanced", start.advanced);
      await set("damageFlow", start.flow);
      for ( const k of ATTACK ) await set(k, start.attack[k]);
    });
    await set("viewAdvanced", false);
    await set("damageFlow", "auto");
    for ( const k of ATTACK ) await set(k, true);

    // 1. GM, three languages, two themes.
    for ( const lang of ["en", "fr", "pt-BR"] ) {
      const title = await gm(LANGUAGE, { lang });
      ctx.log(`${lang}: table title « ${title} »`);
      for ( const scheme of ["light", "dark"] ) {
        const r = await gm(GM_SHOW, { theme: `dnd5e-${scheme}`, click: "attack.npc" });
        const b = r?.before, a = r?.after;
        if ( !ctx.expect(!!b?.table, `${lang} ${scheme}: the table is shown (${JSON.stringify(r)?.slice(0, 200)})`) ) continue;
        ctx.log(`${lang} ${scheme}: tab « ${b.tabLabel} », heads ${b.heads.join(" | ")}, rows ${b.rows.join(" | ")}, level « ${b.levelText} »`);
        ctx.log(`${lang} ${scheme}: head colour ${b.headColor} on ${b.headBg}; row colour ${b.rowColor}`);
        ctx.expect(b.classes.includes(`theme-${scheme}`), `${lang} ${scheme}: the window wears the ${scheme} theme (${b.classes})`);
        ctx.expect(b.rows.length === 7 && b.heads.length === 3, `${lang} ${scheme}: seven rows, three column heads`);
        ctx.expect(!b.cut?.length, `${lang} ${scheme}: no text of the table cut (${b.cut?.join(" | ")})`);
        ctx.expect(!b.markup?.length, `${lang} ${scheme}: no markup nor missing text (${b.markup?.join(" | ")})`);
        ctx.expect(!!b.headColor && (b.headColor !== b.rowColor || scheme === "dark"), `${lang} ${scheme}: the head text has its own colour (${b.headColor})`);
        ctx.expect(a && (a.checked["attack.npc"] === false) && (b.checked["attack.npc"] === true), `${lang} ${scheme}: the NPC attack switch flips when clicked`);
        ctx.expect(a && /\(/.test(a.levelText ?? "") && (a.levelText !== b.levelText), `${lang} ${scheme}: the level reads « ${a?.levelText} » (cut: ${a?.levelCut})`);
        await capture(ctx, `gm-${lang}-${scheme}`, r.rect);
        const l = await gm(GM_SHOW, { theme: `dnd5e-${scheme}`, level: "essentials" });
        ctx.expect(l?.low && !l.low.cut?.length && !("apply.npc" in l.low.checked) && !("lucky.all" in l.low.checked) && ("attack.npc" in l.low.checked),
          `${lang} ${scheme}: Essentials — no switch on a row without effect, nothing cut (${Object.keys(l?.low?.checked ?? {})}; ${l?.low?.cut?.join(" | ")})`);
        await capture(ctx, `gm-${lang}-${scheme}-essentials`, l?.rect);
      }
    }
    await gm(LANGUAGE, { lang: "en" });

    // 2. A switch saved, then put back.
    const off = await gm(GM_SAVE, { click: "attack.players", key: ATTACK[0] });
    ctx.expect(off === false, `2. Players' attack switch off and saved: the world setting holds false (${off})`);
    const on = await gm(GM_SAVE, { click: "attack.players", key: ATTACK[0] });
    ctx.expect(on === true, `2. on again and saved: true (${on})`);
    await gm(CLOSE);

    // 3. Player's client.
    const p0 = await ctx.asPlayer(PLAYER_READ, {});
    if ( !ctx.expect(!!p0, "3. the player's client answers") ) return;
    ctx.restorePlayer(PLAYER_RESTORE, p0);
    for ( const scheme of ["light", "dark"] ) {
      const p = await ctx.asPlayer(PLAYER_SHOW, { theme: `dnd5e-${scheme}` });
      ctx.log(`3. player ${scheme}: ${p?.user} (GM: ${p?.isGM}, ${p?.lang}), tabs ${p?.tabs?.map(t => t.id).join(", ")}`);
      ctx.log(`3. player ${scheme}: rows ${JSON.stringify(p?.rows)}`);
      ctx.expect(p && !p.isGM, `3. ${scheme}: a player's client`);
      ctx.expect(p && !p.tabs.some(t => t.id === "automation"), `3. ${scheme}: no Automation tab for a player`);
      ctx.expect(p && !p.table, `3. ${scheme}: no Automatic roll table in any tab`);
      ctx.expect(p?.rows?.length === 0, `3. ${scheme}: no choice of his own left (${p?.rows})`);
      await capture(ctx, `player-${scheme}`, p?.rect, { player: true });
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
