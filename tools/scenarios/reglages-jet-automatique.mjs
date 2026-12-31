/**
 * #455: the "Automatic roll" table of the DAS settings window (GM client, Automation tab), the only place for dice rolls and damage:
 *  1. "Advanced" off: the table is there all the same, right under the automation level — attack, its Lucky box, damage rolls and damage
 *     applied with two switches each, saves with the GM's, two rows to come with none; no window setting of its own is left elsewhere;
 *  2. the damage rows each change their own part of « damageFlow », side by side, and keep the other's;
 *  3. a switch off, not saved: the level control reads « Custom (base: <level>) », nothing is written; saved, its hidden setting holds it;
 *     the Lucky box is saved the same way and does not make the level « Custom »;
 *  4. the level control moved to Essentials then Assisted, not saved: the rows with no effect there lose their switch and say from which level;
 *  5. the tab's defaults button brings back the whole table;
 *  6. a world where the retired « Rolls without dialog » was imposed on the players: after a reload, the Players attack switch holds the
 *     value and the imposition is gone; « Validate » stored before the update is still there, shown as « applied » off for both sides.
 * Restored: every setting of the table, "Advanced", the imposed map; the window closed.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const TABLE = ["autoRollAttackPlayers", "autoRollAttackNpc", "luckyAttackWindow", "damageFlow", "autoRollSavesNpc"];

// Opens the window on the Automation tab; clicks the switches of `args.click` (« damage.players »…) toggling each; reads the table;
// with `args.save`, presses Save (a reload question is answered « no »), else closes the window.
const WINDOW = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  if ( !find() ) { (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings(); await wait(1200); }
  find().element.querySelector('.das-settings__tab[data-tab="automation"]')?.click();
  await wait(400);
  if ( args.level ) {
    const select = find().element.querySelector('.das-settings__row[data-key="${MODULE_ID}.automationLevel"] select');
    select.value = args.level;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(600);
  }
  if ( args.defaults ) { find().element.querySelector("[data-action=defaults]").click(); await wait(600); }
  for ( const id of args.click ?? [] ) {
    find().element.querySelector('[data-autoroll="' + id + '"]')?.click();
    await wait(500);
  }
  const el = find().element;
  const table = el.querySelector(".das-autoroll");
  const level = el.querySelector('.das-settings__row[data-key="${MODULE_ID}.automationLevel"] select');
  const out = { table: !!table, under: table?.previousElementSibling?.dataset?.key ?? null,
    rows: [...el.querySelectorAll(".das-autoroll__row")].map(r => ({ id: r.dataset.roll, boxes: r.querySelectorAll("slide-toggle").length,
      soon: [...r.querySelectorAll("td.soon")].map(c => c.textContent.trim()), name: r.querySelector("th").textContent.trim() })),
    heads: [...el.querySelectorAll(".das-autoroll__table thead th")].map(h => h.textContent.trim()),
    checked: Object.fromEntries([...el.querySelectorAll("[data-autoroll]")].map(b => [b.dataset.autoroll, b.checked])),
    levelText: level?.selectedOptions[0]?.textContent.trim() ?? null, levelValue: level?.value ?? null,
    elsewhere: ["quickRolls", "fastAttack", "damageFlow"].filter(k => game.settings.settings.get("${MODULE_ID}." + k)?.config || el.querySelector('[data-key="${MODULE_ID}.' + k + '"]')) };
  if ( args.save ) {
    el.querySelector("[data-action=save]").click();
    await wait(1500);
    for ( const a of [...foundry.applications.instances.values()] ) if ( a instanceof foundry.applications.api.DialogV2 ) await a.close();
  }
  else await find().close();
  return out;`;

export default {
  name: "DAS settings window — the Automatic roll table: rows, damage switches, Lucky box, levels, defaults, older worlds (#455)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const api = fn => ctx.call("call-module-api", { moduleId: MODULE_ID, fn, args: {}, waitMs: 5000 }).then(r => r?.result, () => null);
    const reload = async () => {
      const before = await api("status");
      await api("reload");
      for ( let i = 0; i < 45; i++ ) {
        await pause(2000);
        const now = await api("status");
        if ( now?.ready && (now.bootedAt !== before?.bootedAt) ) { await pause(3000); return true; }
      }
      return false;
    };
    const win = (args={}) => gm(WINDOW, args);
    const read = key => gm(`return game.settings.get("${MODULE_ID}", args.key);`, { key });
    const set = (key, value) => gm(`await game.settings.set("${MODULE_ID}", args.key, args.value); return true;`, { key, value });
    const start = await gm(`return Object.fromEntries(args.keys.map(k => [k, game.settings.get("${MODULE_ID}", k)]));`, { keys: [...TABLE, "viewAdvanced", "imposedSettings", "automationLevel"] });
    if ( !ctx.expect(!!start, `the table's settings are registered (${JSON.stringify(start)})`) ) return;
    ctx.restore(async () => {
      await gm(`for ( const a of [...foundry.applications.instances.values()] ) if ( a.options?.classes?.includes("das-settings") ) await a.close(); return true;`);
      for ( const k of [...TABLE, "viewAdvanced", "imposedSettings"] ) await set(k, start[k]);
    });
    const fresh = async () => { for ( const k of TABLE ) await set(k, (k === "damageFlow") ? "validate" : (k !== "luckyAttackWindow")); };
    const custom = r => /Custom|Personnalis/.test(r?.levelText ?? "");

    // 1. The table, without « Advanced ».
    await fresh();
    await set("viewAdvanced", false);
    let r = await win();
    ctx.log(JSON.stringify(r));
    const row = id => r.rows.find(x => x.id === id);
    if ( !ctx.expect(r?.table && (r.under === `${MODULE_ID}.automationLevel`), `1. « Advanced » off: the table right under the automation level (${r?.under})`) ) return;
    ctx.expect(r.rows.map(x => x.id).join() === "attack,lucky,damage,apply,saves,initiative,engineChecks", `1. the rows in order (${r.rows.map(x => x.id)})`);
    ctx.expect(["attack", "damage", "apply"].every(id => (row(id).boxes === 2) && !row(id).soon.length), "1. two switches: attack, damage rolls, damage applied");
    ctx.expect((row("saves").boxes === 1) && (row("saves").soon.length === 1) && ("saves.npc" in r.checked), `1. saves: the GM's switch, « coming soon » for the players (${JSON.stringify(row("saves"))})`);
    ctx.expect(["initiative", "engineChecks"].every(id => (row(id).boxes === 0) && (row(id).soon.length === 2)), "1. two rows to come, with no switch");
    ctx.expect(r.checked["lucky.all"] === false, "1. the Lucky box, unticked");
    ctx.expect(!r.elsewhere.length, `1. none of the former settings is shown anywhere (${r.elsewhere})`);
    ctx.expect(!r.checked["apply.players"] && !r.checked["apply.npc"] && r.checked["damage.players"] && r.checked["damage.npc"], "1. « validate »: applied off for both, rolls on for both");

    // 2. The two damage rows.
    for ( const [click, wanted] of [["damage.players", "clickPlayersValidate"], ["apply.npc", "clickPlayersValidatePlayers"], ["damage.npc", "clickValidatePlayers"],
      ["apply.players", "click"], ["damage.players", "clickNpc"], ["damage.npc", "auto"], ["apply.npc", "validateNpc"], ["apply.players", "validate"]] ) {
      await win({ click: [click], save: true });
      const now = await read("damageFlow");
      ctx.expect(now === wanted, `2. ${click} clicked: « ${wanted} » (${now})`);
    }
    await set("damageFlow", "auto");

    // 3. « Custom », and nothing written before Save.
    r = await win({ click: ["attack.npc"] });
    ctx.expect(custom(r) && (r.levelValue === ""), `3. a switch off, not saved: the level control reads « ${r?.levelText} »`);
    ctx.expect(((await read("automationLevel")) === start.automationLevel) && ((await read("autoRollAttackNpc")) === true), "3. nothing was written before Save");
    for ( const [click, key] of [["attack.players", "autoRollAttackPlayers"], ["attack.npc", "autoRollAttackNpc"], ["saves.npc", "autoRollSavesNpc"]] ) {
      await win({ click: [click], save: true });
      ctx.expect((await read(key)) === false, `3. ${click} saved off`);
      r = await win({ click: [click], save: true });
      ctx.expect(((await read(key)) === true) && !custom(r), `3. ${click} back on: the level reads « ${r?.levelText} »`);
    }
    r = await win({ click: ["lucky.all"], save: true });
    ctx.expect(((await read("luckyAttackWindow")) === true) && !custom(r), `3. the Lucky box saved, the level still reads « ${r?.levelText} »`);

    // 4. A lower level, not saved.
    r = await win({ level: "essentials" });
    ctx.expect((row("attack").boxes === 2) && (row("damage").boxes === 2), "4. Essentials: attack and damage rolls keep their switches");
    ctx.expect(["apply", "saves"].every(id => row(id).boxes === 0) && !("lucky.all" in r.checked), "4. Essentials: applied, saves and the Lucky box have none");
    ctx.expect(/Assist/.test(row("apply").soon[0] ?? "") && /Full|Intégral/.test(row("lucky").soon[0] ?? ""), `4. they say from which level (${row("apply").soon[0]} · ${row("lucky").soon[0]})`);
    r = await win({ level: "assisted" });
    ctx.expect((row("apply").boxes === 2) && (row("saves").boxes === 1) && !("lucky.all" in r.checked), "4. Assisted: applied and saves are back, the Lucky box not yet");
    ctx.expect((await read("automationLevel")) === start.automationLevel, "4. the stored level did not change");

    // 5. The defaults button.
    for ( const [k, v] of [["autoRollAttackPlayers", false], ["autoRollAttackNpc", false], ["damageFlow", "clickValidate"], ["autoRollSavesNpc", false]] ) await set(k, v);
    r = await win({ defaults: true, save: true });
    const after = await gm(`return args.keys.map(k => game.settings.get("${MODULE_ID}", k));`, { keys: TABLE });
    ctx.expect(JSON.stringify(after) === JSON.stringify([true, true, false, "level", true]), `5. the defaults cover the whole table (${JSON.stringify(after)})`);

    // 6. A world from before the update.
    for ( const value of [false, true] ) {
      await set("autoRollAttackPlayers", !value);
      await set("damageFlow", "validate");
      await set("imposedSettings", { [`${MODULE_ID}.quickRolls`]: value, [`${MODULE_ID}.fastAttack`]: true, [`${MODULE_ID}.targetingMode`]: "ask" });
      if ( !ctx.expect(await reload(), "6. the GM client is back after the reload") ) return;
      const now = await gm(`return { attack: game.settings.get("${MODULE_ID}", "autoRollAttackPlayers"), map: Object.keys(game.settings.get("${MODULE_ID}", "imposedSettings")), flow: game.settings.get("${MODULE_ID}", "damageFlow") };`);
      ctx.expect((now?.attack === value) && (now.map.join() === `${MODULE_ID}.targetingMode`), `6. « Rolls without dialog » imposed ${value ? "on" : "off"}: moved to the switch, the rest kept (${JSON.stringify(now)})`);
      r = await win();
      ctx.expect((now?.flow === "validate") && !r.checked["apply.players"] && !r.checked["apply.npc"], "6. « validate » kept, shown as applied off for both sides");
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
