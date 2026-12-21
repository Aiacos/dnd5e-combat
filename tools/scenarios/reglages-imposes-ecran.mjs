/**
 * Settings the GM imposes on players: the screens (SET-36, SET-39), played on a player's client. `clickToMove` imposed « always »:
 *  1. the player's window: the row is there, its control greyed, tagged « Set by the GM », no padlock, showing « always »;
 *  2. the tab's « defaults » button then Save leaves the imposed value and the kept-aside value alone;
 *  3. a value written anyway (`game.settings.set`) goes aside and the imposed value stays;
 *  4. the « Players » tab: absent from the player's window, present in the GM's, with one row per imposable setting and the switch
 *     of `clickToMove` on, its value « always »;
 *  5. contrary: nothing imposed — the player's row is editable again, with no tag.
 * Put back: the world's map, the player's stored value and memory.
 */
import { MODULE_ID, pause, READ, PUT, PUT_BACK, helpers } from "../lib/settings-imposed.mjs";

const KEY = "clickToMove";
const ID = `${MODULE_ID}.${KEY}`;

// Opens the window fresh, goes through the tabs until the row is found, reads it; `args.defaults`: press « defaults » then Save.
const ROW = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  await find()?.close();
  await wait(300);
  (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings();
  await wait(1500);
  const tabs = [...find().element.querySelectorAll(".das-settings__tab")].map(t => t.dataset.tab);
  let row = null;
  for ( const id of tabs ) {
    find().element.querySelector('.das-settings__tab[data-tab="' + id + '"]').click();
    await wait(300);
    row = find().element.querySelector('.das-settings__row[data-key="${ID}"]');
    if ( row ) break;
  }
  const out = { tabs, found: !!row };
  if ( row ) {
    const field = row.querySelector("select, input");
    out.disabled = !!field?.disabled; out.value = field?.value ?? null; out.padlock = !!row.querySelector("[data-lock]");
    out.tag = row.querySelector(".das-settings__badge.imposed")?.textContent.trim() ?? null;
    out.tip = row.querySelector(".das-settings__badge.imposed")?.dataset.tooltip ?? null;
    if ( args.defaults ) {
      find().element.querySelector("[data-action=defaults]").click();
      await wait(500);
      find().element.querySelector("[data-action=save]").click();
      await wait(1500);
      for ( const a of [...foundry.applications.instances.values()] ) if ( a instanceof foundry.applications.api.DialogV2 ) await a.close();
    }
  }
  await find()?.close();
  return out;`;

// The GM's window: the tab ids, then the « Players » tab's rows.
const GM_TAB = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  await find()?.close();
  await wait(300);
  (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings();
  await wait(1500);
  const tabs = [...find().element.querySelectorAll(".das-settings__tab")].map(t => t.dataset.tab);
  const out = { tabs, rows: [] };
  find().element.querySelector('.das-settings__tab[data-tab="players"]')?.click();
  await wait(500);
  out.rows = [...find().element.querySelectorAll("[data-imposed-row]")].map(r => ({ id: r.dataset.imposedRow,
    on: !!r.querySelector("slide-toggle")?.checked, value: r.querySelector("select, input")?.value ?? null }));
  out.intro = find().element.querySelector(".das-settings__group-intro")?.textContent.trim() ?? null;
  await find()?.close();
  return out;`;

export default {
  name: "settings imposed on players — the player's greyed row, the GM's « Players » tab (SET-36, SET-39)",
  players: true,

  async run(ctx) {
    const { gm, player, impose } = helpers(ctx);
    const start = await player(READ, { key: KEY });
    if ( !ctx.expect(!!start && !start.isGM, `the player's client reads the setting (${JSON.stringify(start)})`) ) return;
    ctx.restore(() => gm(`await game.settings.set("${MODULE_ID}", "imposedSettings", {}); return true;`));
    ctx.restorePlayer(PUT_BACK, { state: { [KEY]: { stored: start.stored, value: start.value } } });
    await impose({});
    await player(PUT_BACK, { state: {} });
    await player(PUT, { key: KEY, value: "off" });
    await impose({ [ID]: "always" });

    // 1. The player's row.
    let r = await player(ROW, {});
    ctx.log(`row: ${JSON.stringify(r)}`);
    ctx.expect(r?.found && r.disabled && (r.value === "always"), `1. greyed and showing the imposed value (${JSON.stringify(r)})`);
    ctx.expect(!r?.padlock, "1. no padlock on the row");
    ctx.expect(!!r?.tag && !!r?.tip, `1. the tag and its tooltip are there (« ${r?.tag} »)`);

    // 2. « Defaults » then Save.
    await player(ROW, { defaults: true });
    let p = await player(READ, { key: KEY });
    ctx.expect(p.value === "always" && p.aside?.[ID] === "off" && !p.stored, `2. « defaults » + Save left the imposed row alone (${JSON.stringify(p)})`);

    // 3. A forced write.
    await player(`await game.settings.set("${MODULE_ID}", "${KEY}", "combat"); return true;`);
    await pause(1500);
    p = await player(READ, { key: KEY });
    ctx.expect(p.value === "always" && !p.stored && p.aside?.[ID] === "combat", `3. the written value went aside, the imposed one stays (${JSON.stringify(p)})`);

    // 4. The « Players » tab.
    const pt = await player(ROW, {});
    ctx.expect(!pt.tabs.includes("players"), `4. no « Players » tab for the player (${pt.tabs})`);
    const g = await gm(GM_TAB);
    ctx.log(`GM tab: ${JSON.stringify(g)}`);
    ctx.expect(g?.tabs?.includes("players"), "4. the GM has the tab");
    const coreRows = g?.rows?.filter(x => x.id.startsWith(`${MODULE_ID}.`));   // a neighbour that declares keys adds its own rows (reglages-imposes-voisin)
    ctx.expect(coreRows?.length === 6, `4. one Core row per imposable setting (${coreRows?.length} of ${g?.rows?.length})`);
    const row = g?.rows?.find(x => x.id === ID);
    ctx.expect(row?.on && row.value === "always", `4. the clickToMove row: switch on, value « always » (${JSON.stringify(row)})`);
    ctx.expect(!g?.rows?.filter(x => x.id !== ID).some(x => x.on), "4. every other switch is off");

    // 5. Contrary: nothing imposed.
    await impose({});
    r = await player(ROW, {});
    ctx.expect(r?.found && !r.disabled && !r.tag, `5. nothing imposed: the row is editable again, with no tag (${JSON.stringify(r)})`);
  }
};
