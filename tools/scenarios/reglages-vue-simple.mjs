/**
 * #386: the simple view of the DAS settings window — the "Advanced" and "House rules" switches (each the GM's own), the search that
 * finds everything, the tab's defaults button limited to what it shows, the reminder of the hidden settings changed. On the GM client:
 *  1. both switches off: the two switches are at the top; the Core's tabs show only their simple settings (General 8, Automation 1, Combat rules 3,
 *     Movement 2, Vision and stealth 2, Mouse and targeting 4, Chat and feedback 2, Floating texts 4) and the Advanced tab is gone;
 *  2. "Advanced" ticked in the window: the Advanced tab is back and Combat rules shows 17 (18 before `nonLethalMenu` moved to the Context menu tab, #460); "House rules" alone: Combat rules shows 17;
 *     both: 31, and the Context menu tab is there;
 *  3. toggling the switches changes no setting's value (every Core setting read before and after);
 *  4. both off, the search for « tenaille » (en: "flanking") finds the three flanking settings, each tagged house rule; « Purge du
 *     journal » (en: "Chat purge") finds the two purge settings, tagged advanced;
 *  5. a hidden setting changed (Floating texts › `floatDuration`) adds one to the « hidden settings changed » reminder (the visible
 *     `floatHpPc` changed with it adds none); fewer once "Advanced" shows the advanced ones;
 *  6. the tab's defaults button, then Save: the visible `floatHpPc` goes back to its default, the hidden `floatDuration` keeps its value.
 * Restored: the GM's two switches, `floatDuration`, `floatHpPc` and every Core setting the defaults button changed; the window closed.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const SIMPLE = { general: 8, automation: 1, combat: 3, movement: 2, vision: 2, mouse: 4, chat: 2, float: 4 };

const SNAPSHOT = `
  const out = {};
  for ( const s of game.settings.settings.values() ) {
    if ( s.namespace !== "${MODULE_ID}" ) continue;
    try { out[s.key] = JSON.stringify(game.settings.get("${MODULE_ID}", s.key)); } catch { out[s.key] = "?"; }
  }
  return out;`;

// Opens the window on the Core, then per tab the number of rows; with `query`, the rows the search finds and their tags.
const PROBE = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  if ( !find() ) { (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings(); await wait(1200); }
  const app = find();
  if ( args.click ) {
    const box = app.element.querySelector(\`.das-settings__view input[name=\${args.click}]\`);
    if ( box ) { box.checked = !box.checked; box.dispatchEvent(new Event("change", { bubbles: true })); await wait(1200); }
  }
  const el = () => find().element;
  const out = { switches: [...el().querySelectorAll(".das-settings__view input")].map(i => i.name), tabs: {}, found: null,
    reminder: el().querySelector(".das-settings__hidden-changed")?.textContent.trim() ?? "" };
  for ( const id of [...el().querySelectorAll(".das-settings__tab")].map(t => t.dataset.tab) ) {
    el().querySelector(\`.das-settings__tab[data-tab="\${id}"]\`).click();
    await wait(300);
    out.tabs[id] = el().querySelectorAll(".das-settings__content .das-settings__row").length;
  }
  if ( args.query ) {
    const input = el().querySelector("input[name=query]");
    input.value = args.query[game.i18n.lang] ?? args.query.en;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(800);
    out.found = [...el().querySelectorAll(".das-settings__content .das-settings__row")].map(r => ({ key: r.dataset.key,
      tag: r.querySelector(".das-settings__badge.class-advanced, .das-settings__badge.class-house")?.textContent.trim() ?? "" }));
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(500);
  }
  return out;`;

// The Floating texts tab, its defaults button, then Save; a reload question, if any, is closed with « no ».
const DEFAULTS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  if ( !find() ) { (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings(); await wait(1200); }
  find().element.querySelector('.das-settings__tab[data-tab="float"]').click();
  await wait(400);
  find().element.querySelector("[data-action=defaults]").click();
  await wait(400);
  find().element.querySelector("[data-action=save]").click();
  await wait(1500);
  for ( const a of [...foundry.applications.instances.values()] ) if ( a instanceof foundry.applications.api.DialogV2 ) await a.close();
  return { floatDuration: game.settings.get("${MODULE_ID}", "floatDuration"), floatHpPc: game.settings.get("${MODULE_ID}", "floatHpPc") };`;

export default {
  name: "DAS settings window — Advanced and House rules switches, search finds everything, defaults only what is shown (#386)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const close = () => gm(`for ( const a of [...foundry.applications.instances.values()] ) if ( a.options?.classes?.includes("das-settings") ) await a.close(); return true;`);
    const view = (advanced, house) => gm(`await game.settings.set("${MODULE_ID}", "viewAdvanced", args.a);
      await game.settings.set("${MODULE_ID}", "viewHouseRules", args.h); return true;`, { a: advanced, h: house });
    const own = await gm(`try { return [game.settings.get("${MODULE_ID}", "viewAdvanced"), game.settings.get("${MODULE_ID}", "viewHouseRules")]; }
      catch { return null; }`);
    if ( !ctx.expect(Array.isArray(own), "the two switches are registered (viewAdvanced, viewHouseRules)") ) return;
    const start = await gm(SNAPSHOT);
    ctx.restore(async () => {
      await close().catch(() => {});
      const now = await gm(SNAPSHOT);
      const back = Object.keys(start).filter(k => (start[k] !== now[k]) && !["viewAdvanced", "viewHouseRules"].includes(k) && (start[k] !== "?"));
      for ( const key of back ) await ctx.engine("setting", { key, value: JSON.parse(start[key]) }).catch(() => {});
      await view(own[0], own[1]).catch(() => {});
    });

    // 1. Both switches off.
    await view(false, false);
    await close();
    const off = await gm(PROBE, {});
    ctx.log(`both off: ${JSON.stringify(off)}`);
    ctx.expect(off?.switches?.includes("viewAdvanced") && off.switches.includes("viewHouseRules"), `both switches at the top (${off?.switches})`);
    const simpleTabs = Object.fromEntries(Object.keys(SIMPLE).map(id => [id, off?.tabs?.[id] ?? 0]));
    ctx.expect(JSON.stringify(simpleTabs) === JSON.stringify(SIMPLE), `only the simple settings show (${JSON.stringify(simpleTabs)})`);
    ctx.expect(!("advanced" in (off?.tabs ?? {})), "the Advanced tab is gone");

    // 2. The switches, the first one ticked in the window itself.
    const adv = await gm(PROBE, { click: "viewAdvanced" });
    ctx.expect(("advanced" in (adv?.tabs ?? {})) && (adv.tabs.combat === 17), `Advanced ticked: the Advanced tab is back, Combat rules ${adv?.tabs?.combat} (17)`);
    await view(false, true);
    await close();
    const house = await gm(PROBE, {});
    ctx.expect((house?.tabs?.combat === 17) && !("advanced" in (house?.tabs ?? {})), `House rules alone: Combat rules ${house?.tabs?.combat} (17), no Advanced tab`);
    await view(true, true);
    await close();
    const both = await gm(PROBE, {});
    ctx.log(`both on: ${JSON.stringify(both?.tabs)}`);
    ctx.expect(both?.tabs?.combat === 31, `both on: Combat rules ${both?.tabs?.combat} (31; nonLethalMenu is on the Context menu tab)`);
    ctx.expect(both?.tabs?.menu === 17, `both on: the Context menu tab is there with ${both?.tabs?.menu} rows (17)`);

    // 3. No value changed by the switches.
    const after = await gm(SNAPSHOT);
    const moved = Object.keys(start).filter(k => (start[k] !== after[k]) && !["viewAdvanced", "viewHouseRules"].includes(k));
    ctx.expect(!moved.length, `toggling the switches changed no setting (${moved.join(", ") || "none"})`);

    // 4. The search finds hidden settings and says which switch shows them.
    await view(false, false);
    await close();
    const flank = await gm(PROBE, { query: { fr: "tenaille", en: "flanking" } });
    const flankRows = (flank?.found ?? []).filter(r => /flanking/.test(r.key));
    ctx.expect(flankRows.length === 3 && flankRows.every(r => r.tag === "Règle maison" || r.tag === "House rule"),
      `« tenaille » finds the three flanking settings, tagged house rule (${JSON.stringify(flankRows)})`);
    const purge = await gm(PROBE, { query: { fr: "Purge du journal", en: "Chat purge" } });
    const purgeRows = (purge?.found ?? []).filter(r => /chatPurge/.test(r.key));
    ctx.expect(purgeRows.length === 2 && purgeRows.every(r => r.tag === "Avancé" || r.tag === "Advanced"),
      `« Purge du journal » finds the two purge settings, tagged advanced (${JSON.stringify(purgeRows)})`);

    // 5. The reminder of the hidden settings changed.
    const duration = await ctx.engine("setting", { key: "floatDuration" });
    const hp = await ctx.engine("setting", { key: "floatHpPc" });
    const newDuration = (duration.before === 7) ? 8 : 7;
    await ctx.engine("setting", { key: "floatDuration", value: newDuration });
    await ctx.engine("setting", { key: "floatHpPc", value: (hp.before === "gm") ? "none" : "gm" });
    await close();
    const count = text => Number((text.match(/\d+/) ?? [0])[0]) || (text ? 1 : 0);
    const hiddenOff = await gm(PROBE, {});
    await view(true, false);
    await close();
    const hiddenAdv = await gm(PROBE, {});
    ctx.log(`reminder: off « ${hiddenOff?.reminder} », Advanced « ${hiddenAdv?.reminder} »`);
    const before = count(off?.reminder ?? "");
    ctx.expect(count(hiddenOff?.reminder ?? "") === before + 1,
      `the reminder counts the hidden setting changed (« ${off?.reminder} » → « ${hiddenOff?.reminder} »)`);
    ctx.expect(count(hiddenAdv?.reminder ?? "") < count(hiddenOff?.reminder ?? ""), "fewer once Advanced shows the advanced ones");

    // 6. Defaults only for what is shown.
    await view(false, false);
    await close();
    const done = await gm(DEFAULTS);
    const hpDefault = await gm(`return game.settings.settings.get("${MODULE_ID}.floatHpPc").default;`);
    ctx.expect(done?.floatHpPc === hpDefault, `the visible floatHpPc is back to its default (${done?.floatHpPc})`);
    ctx.expect(done?.floatDuration === newDuration, `the hidden floatDuration keeps its value (${done?.floatDuration}, expected ${newDuration})`);
    await pause(200);
  }
};
