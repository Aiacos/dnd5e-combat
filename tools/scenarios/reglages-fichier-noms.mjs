/**
 * §881: the import window of the settings file names what it lists — the GM never reads a raw key. On the GM client, nothing written:
 *  1. every setting that travels, of the Core and of the other DAS modules, has a name that is not its key;
 *  2. a file changing the whole automatic roll table (« GM validates », attack switches, Lucky box, GM saves) and holding the two retired
 *     settings: each line of the window reads in the table's words, the damage mode as its two rows, in English and in French;
 *  3. nothing is cut in the window, no markup shows, and the world's settings are untouched once it is closed.
 * Screenshots (read-only) with `DAS_CAPTURE_DIR`. The French texts are loaded in memory for the test, then the English ones put back.
 */
import { capturePage } from "../lib/page-capture.mjs";

const MODULE_ID = "dnd5e-combat";
const TABLE = ["autoRollAttackPlayers", "autoRollAttackNpc", "luckyAttackWindow", "damageFlow", "autoRollSavesNpc"];
const RETIRED = ["quickRolls", "fastAttack"];

const NAMES = `const { settingName } = await import("/modules/${MODULE_ID}/scripts/ui/settings-transfer.mjs");
return Object.entries(args.keys).flatMap(([ns, keys]) => keys.map(key => [ns, key, settingName(ns, key)])).filter(([, key, name]) => !name || (name === key) || /DND5ECOMBAT/.test(name));`;

const TEXTS = `const i18n = game.i18n;
globalThis.__dasImportTexts ??= foundry.utils.deepClone(i18n.translations.DND5ECOMBAT);
const own = foundry.utils.deepClone(globalThis.__dasImportTexts);
if ( args.lang ) foundry.utils.mergeObject(own, foundry.utils.expandObject(await (await fetch("modules/${MODULE_ID}/lang/" + args.lang + ".json")).json()).DND5ECOMBAT);
i18n.translations.DND5ECOMBAT = own;
if ( !args.lang ) delete globalThis.__dasImportTexts;
return true;`;

const SHOW = `await (await import("/modules/${MODULE_ID}/scripts/ui/settings-transfer.mjs")).openImportWindow(args.text);
await new Promise(r => setTimeout(r, 900));
const el = foundry.applications.instances.get("das-settings-import")?.element;
if ( !el ) return null;
const cells = [...el.querySelectorAll("td, [data-reason] strong")];
const r = el.getBoundingClientRect();
return { rows: Object.fromEntries([...el.querySelectorAll("tbody tr")].map(tr => [tr.dataset.key, { name: tr.cells[1].firstChild.textContent.trim(), from: tr.querySelector(".from").textContent, to: tr.querySelector(".to").textContent }])),
  ignored: [...el.querySelectorAll("[data-reason] strong")].map(n => n.textContent.trim()),
  cut: cells.filter(n => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== "inline").map(n => n.textContent.trim().slice(0, 50)),
  markup: cells.map(n => n.textContent).filter(t => /<|&lt;|DND5ECOMBAT/.test(t)),
  rect: { x: r.x, y: r.y, width: r.width, height: r.height } };`;

const CLOSE = `await foundry.applications.instances.get("das-settings-import")?.close(); return true;`;

const EXPECTED = {
  "": { attack: "Automatic roll › Attack roll, GM", lucky: "Automatic roll › Lucky feat: always open the attack roll window", damage: "Automatic roll › Damage and healing",
    mode: "Damage and healing roll — Players off, GM on\nDamage and healing applied — Players on, GM off", retired: ["Rolls without dialog", "Mouse attacks skip the dialog"] },
  fr: { attack: "Jet automatique › Jet pour toucher, MJ", lucky: "Jet automatique › Don Chanceux : toujours ouvrir la fenêtre du jet pour toucher", damage: "Jet automatique › Dégâts et soins",
    mode: "Jet de dégâts et de soins — Joueurs désactivé, MJ activé\nApplication des dégâts et des soins — Joueurs activé, MJ désactivé", retired: ["Jets sans fenêtre", "Attaque à la souris sans dialogue"] }
};

export default {
  name: "DAS settings file — the import window names every setting, the Automatic roll table's and the retired ones too (§881)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    ctx.restore(() => gm(CLOSE).catch(() => {}));

    // 1. Every setting that travels, in every DAS module.
    const travel = await ctx.engine("settingsTransfer", { action: "keys" });
    const keys = Object.fromEntries(Object.entries(travel ?? {}).map(([ns, m]) => [ns, [...m.world, ...m.client]]));
    keys[MODULE_ID] = [...(keys[MODULE_ID] ?? []), ...RETIRED];
    const total = Object.values(keys).reduce((n, list) => n + list.length, 0);
    const raw = await gm(NAMES, { keys });
    ctx.expect(TABLE.every(k => keys[MODULE_ID].includes(k)) && (total > 100), `${total} settings travel, the table's five among them`);
    ctx.expect(Array.isArray(raw) && !raw.length, `each has a name (${raw?.map(([ns, key]) => `${ns}.${key}`).join(", ") || "none reads as its key"})`);

    // 2. A file that changes the whole table; nothing is written.
    const start = {};
    for ( const key of TABLE ) start[key] = (await ctx.engine("setting", { key })).now;
    const { file } = await ctx.engine("settingsTransfer", { action: "export" });
    const world = file.settings.world[MODULE_ID];
    for ( const key of TABLE ) world[key] = (key === "damageFlow") ? "clickPlayersValidateNpc" : !start[key];
    for ( const key of RETIRED ) world[key] = false;
    file.unset = {};
    const text = JSON.stringify({ ...file, settings: { world: { [MODULE_ID]: Object.fromEntries([...TABLE, ...RETIRED].map(k => [k, world[k]])) }, client: {} } });
    ctx.expect(start.damageFlow !== "clickPlayersValidateNpc", `the world starts from another damage mode (${start.damageFlow})`);

    for ( const lang of ["", "fr"] ) {
      const want = EXPECTED[lang];
      const label = lang || "en";
      if ( lang ) {
        await gm(TEXTS, { lang });
        ctx.restore(() => gm(TEXTS, { lang: "" }).catch(() => {}));
      }
      const shown = await gm(SHOW, { text });
      const row = key => shown?.rows?.[`${MODULE_ID}.${key}`];
      ctx.expect(TABLE.every(row), `${label}: the window lists the table's five settings (${Object.keys(shown?.rows ?? {}).join(", ")})`);
      ctx.expect(row("autoRollAttackNpc")?.name === want.attack, `${label}: the GM's attack switch reads « ${row("autoRollAttackNpc")?.name} »`);
      ctx.expect(row("luckyAttackWindow")?.name === want.lucky, `${label}: the Lucky box reads « ${row("luckyAttackWindow")?.name} »`);
      ctx.expect(row("damageFlow")?.name === want.damage, `${label}: the damage setting reads « ${row("damageFlow")?.name} »`);
      ctx.expect(row("damageFlow")?.to === want.mode, `${label}: its new value reads « ${row("damageFlow")?.to?.replace("\n", " / ")} »`);
      ctx.expect(!!row("damageFlow")?.from && !/^(level|auto|click|validate)/.test(row("damageFlow").from), `${label}: its present value reads « ${row("damageFlow")?.from?.replace("\n", " / ")} »`);
      ctx.expect(want.retired.every(name => shown?.ignored?.some(t => t.includes(name))), `${label}: the two retired settings are named (${shown?.ignored?.join(" · ")})`);
      ctx.expect(shown && !shown.cut.length && !shown.markup.length, `${label}: nothing cut, no markup (${[...(shown?.cut ?? []), ...(shown?.markup ?? [])].join(" | ") || "none"})`);
      await capturePage(ctx, `import-${label}`, shown?.rect);
      await gm(CLOSE);
    }

    // 3. Untouched.
    const end = {};
    for ( const key of TABLE ) end[key] = (await ctx.engine("setting", { key })).now;
    ctx.expect(JSON.stringify(end) === JSON.stringify(start), `closed without confirming: the table is as before (${JSON.stringify(end)})`);
  }
};
