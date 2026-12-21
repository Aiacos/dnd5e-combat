/**
 * Settings the GM imposes on players: a neighbour's key (SET-35, step 2), played on a player's client with DAS · Loot & Trade active.
 * Loot & Trade declares `imposable: ["clickToLoot"]` in its `registerWindow`:
 *  1. the Core accepted the key: it is in the closed list, and in the GM's « Players » tab under the module's name;
 *  2. the player has « reach » stored; the GM imposes « walk »: the player reads « walk », nothing stored, « reach » kept aside, a notice;
 *  3. the GM's own row of the setting carries the tag « Imposed on players »; a click on it opens the « Players » tab;
 *  4. the imposed values travel in the settings export (world part);
 *  5. the GM lifts it: the player reads « reach » again, stored, nothing aside;
 *  6. contrary: a key of the neighbour that it did not declare (`reach`) written into the world's map is not imposed.
 * Put back: the world's map, the player's stored value and memory.
 */
import { MODULE_ID, pause, WATCH, helpers } from "../lib/settings-imposed.mjs";

const NS = "darsh-loot";
const KEY = "clickToLoot";
const ID = `${NS}.${KEY}`;

const READ = `
  const s = game.settings.settings.get("${ID}");
  return { value: game.settings.get("${NS}", "${KEY}"), stored: s.id in game.settings.storage.get("client"),
    aside: game.settings.get("${MODULE_ID}", "imposedAside"), notes: window.__dasNotes ?? [], other: game.settings.get("${NS}", "searchMerge") };`;
const PUT = `
  if ( args.value === undefined ) game.settings.storage.get("client").removeItem("${ID}");
  else await game.settings.set("${NS}", "${KEY}", args.value);
  return true;`;
const CLEAR = `await game.settings.set("${MODULE_ID}", "imposedAside", {}); return true;`;

// GM: the closed list, the « Players » tab's rows, the tag on the setting's own row and what a click on it opens, the export.
const GM_SCREEN = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  const out = { listed: (await import("/modules/${MODULE_ID}/scripts/runtime/support/settings-imposed.mjs")).imposableIds().includes("${ID}") };
  const exported = (await import("/modules/${MODULE_ID}/scripts/runtime/support/settings-transfer.mjs")).exportSettings({});
  out.exported = JSON.stringify(exported.file).includes("imposedSettings");
  await find()?.close();
  await wait(300);
  const app = (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings;
  app();
  await wait(1500);
  find().element.querySelector('.das-settings__tab[data-tab="players"]')?.click();
  await wait(500);
  out.rows = [...find().element.querySelectorAll("[data-imposed-row]")].map(r => r.dataset.imposedRow);
  out.groups = [...find().element.querySelectorAll(".das-imposed h3")].map(h => h.textContent.trim());
  find().element.querySelector('[data-module="${NS}"]')?.click();
  await wait(500);
  for ( const tab of [...find().element.querySelectorAll(".das-settings__tab")] ) {
    tab.click();
    await wait(300);
    const row = find().element.querySelector('.das-settings__row[data-key="${ID}"]');
    if ( !row ) continue;
    const tag = row.querySelector("[data-imposed-open]");
    out.tag = tag?.textContent.trim() ?? null;
    tag?.click();
    await wait(500);
    out.opened = find().element.querySelector(".das-settings__tab.on")?.dataset.tab ?? null;
    break;
  }
  await find()?.close();
  return out;`;

export default {
  name: "settings imposed on players — a neighbour's key, Loot & Trade's clickToLoot (SET-35, step 2)",
  players: true,

  async run(ctx) {
    const { gm, player, impose } = helpers(ctx);
    const active = await gm(`return !!game.modules.get("${NS}")?.active && !!game.settings.settings.get("${ID}");`);
    if ( !active ) { ctx.log("Loot & Trade is not active here: not applicable"); return; }
    const start = await player(READ);
    if ( !ctx.expect(!!start, `the player's client reads the neighbour's setting (${JSON.stringify(start)})`) ) return;
    ctx.restore(() => gm(`await game.settings.set("${MODULE_ID}", "imposedSettings", {}); return true;`));
    ctx.restorePlayer(`${CLEAR} if ( args.stored ) await game.settings.set("${NS}", "${KEY}", args.value); else game.settings.storage.get("client").removeItem("${ID}"); return true;`,
      { stored: start.stored, value: start.value });
    await impose({});
    await player(CLEAR);
    await player(WATCH);

    // 1. Accepted by the Core.
    await player(PUT, { value: "reach" });
    await impose({ [ID]: "walk" });
    const screen = await gm(GM_SCREEN);
    ctx.log(`GM screen: ${JSON.stringify(screen)}`);
    ctx.expect(screen?.listed === true, "1. the Core accepted the neighbour's key into the closed list");
    ctx.expect(screen?.rows?.includes(ID), `1. the « Players » tab has the row (${JSON.stringify(screen?.rows)})`);
    ctx.expect((screen?.groups?.length ?? 0) >= 2, `1. the rows are grouped by module (${JSON.stringify(screen?.groups)})`);

    // 2. Imposed.
    const p = await player(READ);
    ctx.expect(p.value === "walk", `2. the player reads the GM's value (${p.value})`);
    ctx.expect(!p.stored && p.aside?.[ID] === "reach", `2. nothing stored, « reach » kept aside (${p.stored}, ${JSON.stringify(p.aside)})`);
    ctx.expect(p.notes.length > 0, `2. a notice reached the player (${JSON.stringify(p.notes)})`);

    // 3 and 4. The GM's tag, and the export.
    ctx.expect(!!screen?.tag, `3. the GM's own row carries the tag (${screen?.tag})`);
    ctx.expect(screen?.opened === "players", `3. a click on the tag opens the « Players » tab (${screen?.opened})`);
    ctx.expect(screen?.exported === true, "4. the imposed values travel in the settings export");

    // 5. Lifted.
    await player(WATCH);
    await impose({});
    const q = await player(READ);
    ctx.expect(q.value === "reach" && q.stored && !Object.hasOwn(q.aside ?? {}, ID), `5. lifted: « reach » back, stored, nothing aside (${JSON.stringify(q)})`);

    // 6. Contrary: a key the neighbour did not declare.
    await impose({ [`${NS}.reach`]: 1 });
    const r = await player(READ);
    ctx.expect(r.other === start.other, `6. a key the neighbour did not declare is not imposed (${r.other} = ${start.other})`);
    await pause(200);
  }
};
