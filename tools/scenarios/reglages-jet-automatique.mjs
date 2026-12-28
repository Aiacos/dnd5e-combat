/**
 * #455 step 1: the "Automatic roll" table of the DAS settings window (GM client, Automation tab). Checks:
 *  1. "Advanced" off: no table; on: the table sits right under the automation level, five rows — "Attack roll" and "Damage and
 *     healing" with two switches each, "Saving throws, concentration, death" with its NPC switch and "coming soon" for the players
 *     (#363), two rows greyed with "coming soon" and no switch;
 *  2. "Damage and healing" at « validated » (both on): Players off then Save reads « clickPlayersValidate » (validation kept); then
 *     NPC off too reads « clickValidate »; Players back on reads « clickNpcValidate »; both on again reads « validate »;
 *  3. an attack switch off, not saved: the level control reads « Custom (base: <level>) » and the stored level is unchanged; saved, the
 *     hidden world setting holds it; every switch on again, the control reads the level;
 *  4. the NPC switch of the saves row (#363), the same way: « Custom », saved in its hidden setting, back on.
 * Restored: the "Advanced" switch, "Damage and healing", the two hidden attack settings; the window closed.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const ATTACK = ["autoRollAttackPlayers", "autoRollAttackNpc"];
const SAVES = "autoRollSavesNpc";

// Opens the window on the Automation tab; clicks the switches of `args.click` (« damage.players »…) toggling each; reads the table;
// with `args.save`, presses Save (a reload question is answered « no »), else closes the window.
const WINDOW = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  if ( !find() ) { (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings(); await wait(1200); }
  find().element.querySelector('.das-settings__tab[data-tab="automation"]')?.click();
  await wait(400);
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
    levelText: level?.selectedOptions[0]?.textContent.trim() ?? null, levelValue: level?.value ?? null };
  if ( args.save ) {
    el.querySelector("[data-action=save]").click();
    await wait(1500);
    for ( const a of [...foundry.applications.instances.values()] ) if ( a instanceof foundry.applications.api.DialogV2 ) await a.close();
  }
  else await find().close();
  return out;`;

export default {
  name: "DAS settings window — the Automatic roll table: five rows, damage switches keep validation, Custom level display (#455)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const win = (args={}) => gm(WINDOW, args);
    const read = key => gm(`return game.settings.get("${MODULE_ID}", args.key);`, { key });
    const set = (key, value) => gm(`await game.settings.set("${MODULE_ID}", args.key, args.value); return true;`, { key, value });
    const start = await gm(`return { advanced: game.settings.get("${MODULE_ID}", "viewAdvanced"), flow: game.settings.get("${MODULE_ID}", "damageFlow"),
      level: game.settings.get("${MODULE_ID}", "automationLevel"),
      attack: Object.fromEntries(args.keys.map(k => [k, game.settings.get("${MODULE_ID}", k)])) };`, { keys: [...ATTACK, SAVES] });
    if ( !ctx.expect(!!start?.attack && ([...ATTACK, SAVES].every(k => start.attack[k] === true)), `the attack and saves switches are registered, on by default (${JSON.stringify(start)})`) ) return;
    ctx.restore(async () => {
      await gm(`for ( const a of [...foundry.applications.instances.values()] ) if ( a.options?.classes?.includes("das-settings") ) await a.close(); return true;`);
      await set("viewAdvanced", start.advanced);
      await set("damageFlow", start.flow);
      for ( const k of [...ATTACK, SAVES] ) await set(k, start.attack[k]);
    });

    // 1. The table, hidden then shown.
    await set("viewAdvanced", false);
    let r = await win();
    ctx.expect(r?.table === false, "1. « Advanced » off: no table");
    await set("viewAdvanced", true);
    await set("damageFlow", "validate");
    r = await win();
    ctx.expect(r?.table && (r.under === `${MODULE_ID}.automationLevel`), `1. « Advanced » on: the table right under the automation level (${r?.under})`);
    ctx.expect(JSON.stringify(r?.rows?.map(x => x.id)) === JSON.stringify(["attack", "damage", "saves", "initiative", "engineChecks"]), `1. five rows in order (${r?.rows?.map(x => x.id)})`);
    ctx.expect(r?.rows?.slice(0, 2).every(x => x.boxes === 2) && r.rows.slice(3).every(x => (x.boxes === 0) && (x.soon.length === 2)), "1. two switchable rows, two greyed rows with a text in both cells and no switch");
    ctx.expect((r?.rows?.[2]?.boxes === 1) && (r.rows[2].soon.length === 1) && ("saves.npc" in r.checked), `1. the saves row: one switch, the NPCs', « coming soon » for the players (${JSON.stringify(r?.rows?.[2])})`);
    ctx.expect(r?.heads?.length === 3, `1. three column titles (${r?.heads})`);

    // 2. The damage switches, validation kept.
    await win({ click: ["damage.players"], save: true });
    ctx.expect((await read("damageFlow")) === "clickPlayersValidate", `2. Players off: « clickPlayersValidate » (${await read("damageFlow")})`);
    await win({ click: ["damage.npc"], save: true });
    ctx.expect((await read("damageFlow")) === "clickValidate", `2. NPC off too: « clickValidate » (${await read("damageFlow")})`);
    await win({ click: ["damage.players"], save: true });
    ctx.expect((await read("damageFlow")) === "clickNpcValidate", `2. Players back on: « clickNpcValidate » (${await read("damageFlow")})`);
    await win({ click: ["damage.npc"], save: true });
    ctx.expect((await read("damageFlow")) === "validate", `2. both on: « validate » (${await read("damageFlow")})`);

    // 3. Custom (base: level), display only.
    r = await win({ click: ["attack.npc"] });
    ctx.expect(/Custom|Personnalis/.test(r?.levelText ?? "") && (r.levelValue === ""), `3. a switch off, not saved: the level control reads « ${r?.levelText} »`);
    ctx.expect((await read("automationLevel")) === start.level, "3. the stored level did not change");
    ctx.expect((await read(ATTACK[1])) === true, "3. nothing was written before Save");
    await win({ click: ["attack.npc"], save: true });
    ctx.expect((await read(ATTACK[1])) === false, "3. saved: the hidden world setting holds the switch");
    await win({ click: ["attack.npc"], save: true });
    r = await win();
    ctx.expect((await read(ATTACK[1])) === true && !/Custom|Personnalis/.test(r?.levelText ?? ""), `3. every switch on again: the control reads the level (${r?.levelText})`);

    // 4. The NPC switch of the saves row.
    r = await win({ click: ["saves.npc"], save: true });
    ctx.expect(/Custom|Personnalis/.test(r?.levelText ?? "") && ((await read(SAVES)) === false), `4. saves × NPC off, saved: « ${r?.levelText} », the hidden setting holds it`);
    await win({ click: ["saves.npc"], save: true });
    r = await win();
    ctx.expect(((await read(SAVES)) === true) && !/Custom|Personnalis/.test(r?.levelText ?? ""), `4. on again: the control reads the level (${r?.levelText})`);
    await pause(200);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
