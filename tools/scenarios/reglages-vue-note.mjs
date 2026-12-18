/**
 * #386 step 3: the one-time note on the simple view and the clickable reminder of the hidden settings changed. On the GM client:
 *  1. the GM has not closed the note yet (`viewNoteSeen` off): the window shows it, with how many settings the simple view hides;
 *     « Got it » closes it and stores `viewNoteSeen`; the window opened again shows no note;
 *  2. both switches off, a hidden setting changed (Floating texts › `floatDuration`, advanced) and a visible one (`floatHpPc`): the
 *     reminder is a button; a click lists the hidden changed settings only — `floatDuration`, tagged advanced, with its control —
 *     and not `floatHpPc`; a second click goes back to the tab;
 *  3. the switches and the note's memory stay out of the settings file (export) and out of every tab's rows, so the defaults button
 *     never reaches them: the Floating texts tab's defaults, then Save, leave `viewNoteSeen` and the two switches as they were.
 * Restored: the GM's note memory and switches, `floatDuration`, `floatHpPc` and every Core setting the defaults button changed.
 */
const MODULE_ID = "dnd5e-combat";
const OWN = ["viewAdvanced", "viewHouseRules", "viewNoteSeen"];

const SNAPSHOT = `
  const out = {};
  for ( const s of game.settings.settings.values() ) {
    if ( s.namespace !== "${MODULE_ID}" ) continue;
    try { out[s.key] = JSON.stringify(game.settings.get("${MODULE_ID}", s.key)); } catch { out[s.key] = "?"; }
  }
  return out;`;

// Opens the window (closing it first with `fresh`), runs one gesture (`act`), then reads the note, the reminder and the rows shown.
const PROBE = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  if ( args.fresh ) { await find()?.close(); await wait(300); }
  if ( !find() ) { (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings(); await wait(1200); }
  const el = () => find().element;
  if ( args.tab ) { el().querySelector(\`.das-settings__tab[data-tab="\${args.tab}"]\`)?.click(); await wait(400); }
  if ( args.act ) { el().querySelector(\`[data-action=\${args.act}]\`)?.click(); await wait(1200); }
  if ( args.save ) { el().querySelector("[data-action=save]")?.click(); await wait(1500);
    for ( const a of [...foundry.applications.instances.values()] ) if ( a instanceof foundry.applications.api.DialogV2 ) await a.close(); }
  const w = find()?.element;
  return { note: w?.querySelector(".das-settings__view-note")?.textContent.trim() ?? null,
    reminder: w?.querySelector(".das-settings__hidden-changed") ? { tag: w.querySelector(".das-settings__hidden-changed").tagName,
      text: w.querySelector(".das-settings__hidden-changed").textContent.trim() } : null,
    intro: !!w?.querySelector(".das-settings__group-intro"),
    rows: [...(w?.querySelectorAll(".das-settings__content .das-settings__row") ?? [])].map(r => ({ key: r.dataset.key,
      tag: r.querySelector(".das-settings__badge.class-advanced, .das-settings__badge.class-house")?.textContent.trim() ?? "",
      control: !!r.querySelector("input, select, textarea") })),
    own: Object.fromEntries(${JSON.stringify(OWN)}.map(k => [k, game.settings.get("${MODULE_ID}", k)])) };`;

export default {
  name: "DAS settings window — one-time note on the simple view, clickable hidden-changed reminder, view memory out of file and defaults (#386 step 3)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const close = () => gm(`for ( const a of [...foundry.applications.instances.values()] ) if ( a.options?.classes?.includes("das-settings") ) await a.close(); return true;`);
    const setOwn = values => gm(`for ( const [k, v] of Object.entries(args.v) ) await game.settings.set("${MODULE_ID}", k, v); return true;`, { v: values });
    const own = await gm(`try { return Object.fromEntries(${JSON.stringify(OWN)}.map(k => [k, game.settings.get("${MODULE_ID}", k)])); } catch { return null; }`);
    if ( !ctx.expect(own && ("viewNoteSeen" in own), `the note's memory is registered (${JSON.stringify(own)})`) ) return;
    const start = await gm(SNAPSHOT);
    ctx.restore(async () => {
      await close().catch(() => {});
      const now = await gm(SNAPSHOT);
      const back = Object.keys(start).filter(k => (start[k] !== now[k]) && !OWN.includes(k) && (start[k] !== "?"));
      for ( const key of back ) await ctx.engine("setting", { key, value: JSON.parse(start[key]) }).catch(() => {});
      await setOwn(own).catch(() => {});
    });

    // 1. The one-time note.
    await setOwn({ viewAdvanced: false, viewHouseRules: false, viewNoteSeen: false });
    const first = await gm(PROBE, { fresh: true });
    ctx.log(`first opening: note « ${first?.note} »`);
    ctx.expect(!!first?.note && /\d+/.test(first.note) && (Number(first.note.match(/\d+/)[0]) > 0), "the note shows, with how many settings are hidden");
    const ok = await gm(PROBE, { act: "view-note-ok" });
    ctx.expect(!ok?.note && (ok?.own?.viewNoteSeen === true), `« Got it » closes it and remembers it (${JSON.stringify(ok?.own)})`);
    const again = await gm(PROBE, { fresh: true });
    ctx.expect(!again?.note, "the window opened again shows no note");

    // 2. The reminder lists the hidden changed settings.
    const duration = await ctx.engine("setting", { key: "floatDuration" });
    const hp = await ctx.engine("setting", { key: "floatHpPc" });
    await ctx.engine("setting", { key: "floatDuration", value: (Number(duration.before) || 0) + 1.5 });
    await ctx.engine("setting", { key: "floatHpPc", value: (hp.before === "gm") ? "none" : "gm" });
    const before = await gm(PROBE, { fresh: true });
    ctx.expect(before?.reminder?.tag === "BUTTON", `the reminder is a button (${JSON.stringify(before?.reminder)})`);
    const list = await gm(PROBE, { act: "hidden-list" });
    const keys = (list?.rows ?? []).map(r => r.key.replace(`${MODULE_ID}.`, ""));
    ctx.log(`listed: ${JSON.stringify(list?.rows)}`);
    const fd = list?.rows?.find(r => r.key === `${MODULE_ID}.floatDuration`);
    ctx.expect(list?.intro && !!fd && !!fd.tag && fd.control, `floatDuration is listed, tagged and editable (${JSON.stringify(fd)})`);
    ctx.expect(!keys.includes("floatHpPc"), "the visible floatHpPc is not listed");
    const back = await gm(PROBE, { act: "hidden-list" });
    ctx.expect(!back?.intro && !(back?.rows ?? []).some(r => r.key === `${MODULE_ID}.floatDuration`), "a second click goes back to the tab");

    // 3. Out of the file and of the defaults.
    const { file } = await ctx.engine("settingsTransfer", { action: "export", includeClient: true });
    const inFile = OWN.filter(k => [file?.settings?.world, file?.settings?.client].some(g => g?.[MODULE_ID] && (k in g[MODULE_ID])));
    ctx.expect(!inFile.length, `the switches and the note's memory are not in the settings file (${JSON.stringify(inFile)})`);
    await setOwn({ viewAdvanced: true, viewHouseRules: false });
    const done = await gm(PROBE, { fresh: true, tab: "float", act: "defaults", save: true });
    ctx.log(`after the defaults of Floating texts and Save: ${JSON.stringify(done?.own)}`);
    ctx.expect(done?.own?.viewNoteSeen === true && done.own.viewAdvanced === true && done.own.viewHouseRules === false,
      "the defaults button and Save leave the note's memory and the switches as they were");
  }
};
