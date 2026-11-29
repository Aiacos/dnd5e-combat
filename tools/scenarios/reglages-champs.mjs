/**
 * DAS settings window, controls (user's report, 2026-11-29): fields were too wide and pushed the values to the middle of the row, and the
 * range sliders' track was invisible on the dark theme. On the GM client, in dnd5e dark then BG3, with Shadows & Ambience's settings when
 * the module is active (it has numbers, a colour and sliders), else the Core's:
 *  1. number fields are compact (≤ 100 px) and end at the row's right edge, like the checkboxes; numbers are right-aligned;
 *  2. a colour setting is Foundry's `<color-picker>`, its swatch shown inside the row, and changing it records the new value (the
 *     « changed » badge appears);
 *  3. a slider's track reads the theme's tokens, not the field background.
 * Restored: the window is closed without saving; the GM's own theme.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const PROBE = `
  for ( const end = Date.now() + 5000; (game.modules.get("${MODULE_ID}").api.ui.theme().id !== args.expected) && (Date.now() < end); ) {
    await new Promise(r => setTimeout(r, 100));
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const ns = game.modules.get("dnd5e-lumiere")?.active ? "dnd5e-lumiere" : "${MODULE_ID}";
  for ( const a of [...foundry.applications.instances.values()] ) if ( a.options?.classes?.includes("das-settings") ) await a.close();
  (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings(ns);
  await wait(1200);
  const app = [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  const el = app.element;
  const out = { ns, numbers: [], picker: null, track: null };
  for ( const tab of [...el.querySelectorAll(".das-settings__tab")] ) {
    tab.click();
    await wait(400);
    const root = app.element;
    for ( const input of root.querySelectorAll(".das-settings__row .ctl input[type=number]") ) {
      const row = input.closest(".das-settings__row").getBoundingClientRect(), box = input.getBoundingClientRect();
      out.numbers.push({ width: Math.round(box.width), gap: Math.round(row.right - box.right), align: getComputedStyle(input).textAlign });
    }
    const range = root.querySelector(".das-settings__row .ctl input[type=range]");
    if ( range && !out.track ) out.track = getComputedStyle(range).getPropertyValue("--range-track-color").trim();
    const cp = root.querySelector(".das-settings__row .ctl color-picker");
    if ( cp && !out.picker ) {
      const key = cp.dataset.key;
      const sw = cp.querySelector("input[type=color]")?.getBoundingClientRect(), rowBox = cp.closest(".das-settings__row").getBoundingClientRect();
      const swatch = sw ? { width: Math.round(sw.width), inside: (sw.right <= rowBox.right) && (sw.left >= rowBox.left) } : null;
      const before = cp.value;
      const next = (before === "#123456") ? "#654321" : "#123456";
      cp.value = next;
      cp.dispatchEvent(new Event("change", { bubbles: true }));
      await wait(500);
      const now = app.element.querySelector(\`.das-settings__row .ctl color-picker[data-key="\${CSS.escape(key)}"]\`);
      const badge = now?.closest(".das-settings__row")?.querySelector(".das-settings__badge.changed");
      out.picker = { key, before, after: now?.value, changed: !!badge, swatch };
    }
  }
  await app.close();
  return out;`;

export default {
  name: "DAS settings window — compact right-aligned fields, colour picker, visible slider track (dnd5e dark, BG3)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const own0 = await gm(`return game.settings.get("${MODULE_ID}", "uiThemeUser");`);
    ctx.restore(() => gm(`await game.settings.set("${MODULE_ID}", "uiThemeUser", args.v); return true;`, { v: own0 ?? "" }));

    for ( const theme of ["dnd5e-dark", "bg3"] ) {
      await gm(`await game.settings.set("${MODULE_ID}", "uiThemeUser", args.t); return true;`, { t: theme });
      await pause(500);
      const r = await gm(PROBE, { expected: theme });
      ctx.log(`${theme}: ${JSON.stringify(r)}`);
      if ( !ctx.expect(r?.numbers?.length > 0, `${theme}: number fields found (${r?.ns})`) ) continue;
      ctx.expect(r.numbers.every(n => n.width <= 100), `${theme}: number fields are compact (${r.numbers.map(n => n.width).join(", ")} px)`);
      ctx.expect(r.numbers.every(n => n.gap <= 24), `${theme}: they end at the row's right edge (gaps ${r.numbers.map(n => n.gap).join(", ")} px)`);
      ctx.expect(r.numbers.every(n => n.align === "right"), `${theme}: numbers are right-aligned`);
      if ( r.picker ) ctx.expect(r.picker.after !== r.picker.before && r.picker.changed,
        `${theme}: the colour picker records a change (${r.picker.before} → ${r.picker.after}, badge ${r.picker.changed})`);
      if ( r.picker ) ctx.expect(r.picker.swatch?.width >= 20 && r.picker.swatch.inside, `${theme}: the colour swatch shows inside the row (${JSON.stringify(r.picker.swatch)})`);
      if ( r.track ) ctx.expect(!/input-background/.test(r.track) && /color-mix/.test(r.track), `${theme}: the slider track reads the theme (${r.track})`);
    }
  }
};
