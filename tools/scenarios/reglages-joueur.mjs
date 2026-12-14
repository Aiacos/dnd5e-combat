/**
 * #425: the DAS settings window on a player's client never shows the Core's GM-only client settings (`gmAlertBanner`,
 * `gmAlertSeconds`, `automationBadges`), on the GM's it still does. Played on both clients, each with its « Advanced » switch on
 * (the three are advanced):
 *  1. player: none of the three in any tab, and the searches « GM alerts » / « Automation badges » (fr: « Alertes MJ » /
 *     « Pastilles d'automatisation ») find none of them;
 *  2. player, switch off: the three changed on his own computer leave the « hidden settings changed » reminder as it was;
 *  3. GM: the three are in the tabs and the searches find them;
 *  4. #386 step 3, player: the one-time note shows, names « Advanced » (his only switch) and never « House rules »; only the
 *     « Advanced » switch is offered; « Got it » stores it and the window opened again shows no note;
 *  5. #386 step 3, player, switch off, one of his advanced settings changed (`floatSoundVolume`) beside the three: a click on the
 *     reminder lists `floatSoundVolume`, tagged and editable, and none of the three.
 * Restored: the player's values, switch and note memory, the GM's switch; both windows closed.
 */
const MODULE_ID = "dnd5e-combat";
const GM_ONLY = ["gmAlertBanner", "gmAlertSeconds", "automationBadges"];
const QUERIES = [{ en: "GM alerts", fr: "Alertes MJ" }, { en: "Automation badges", fr: "Pastilles d'automatisation" }];

// Opens the window (fresh), reads every tab's rows, then each search's rows, and the reminder; the window is closed again.
const PROBE = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  await find()?.close();
  await wait(300);
  (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings();
  await wait(1500);
  const el = () => find().element;
  const keys = () => [...el().querySelectorAll(".das-settings__content .das-settings__row")].map(r => r.dataset.key);
  const out = { user: game.user.name, isGM: game.user.isGM, tabs: [], searches: [],
    reminder: el().querySelector(".das-settings__hidden-changed")?.textContent.trim() ?? "" };
  for ( const id of [...el().querySelectorAll(".das-settings__tab")].map(t => t.dataset.tab) ) {
    el().querySelector(\`.das-settings__tab[data-tab="\${id}"]\`).click();
    await wait(300);
    out.tabs.push(...keys());
  }
  for ( const q of args.queries ?? [] ) {
    const input = el().querySelector("input[name=query]");
    input.value = q[game.i18n.lang] ?? q.en;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(800);
    out.searches.push(...keys());
  }
  await find()?.close();
  return out;`;

// Sets this client's own values (`args.values`: key → value; the switch included).
const SET = `for ( const [k, v] of Object.entries(args.values) ) await game.settings.set("${MODULE_ID}", k, v);
  return Object.fromEntries(Object.keys(args.values).map(k => [k, game.settings.get("${MODULE_ID}", k)]));`;
// #386 step 3: opens the window (fresh), runs one gesture (`act`), reads the note, the switches offered and the rows shown.
const NOTE_PROBE = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  if ( args.fresh ) { await find()?.close(); await wait(300); }
  if ( !find() ) { (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings(); await wait(1500); }
  if ( args.act ) { find().element.querySelector(\`[data-action=\${args.act}]\`)?.click(); await wait(1200); }
  const w = find().element;
  const out = { note: w.querySelector(".das-settings__view-note")?.textContent.trim() ?? null,
    house: game.i18n.localize("DND5ECOMBAT.Reglages.Vue.Maison"), advanced: game.i18n.localize("DND5ECOMBAT.Reglages.Vue.Avance"),
    switches: [...w.querySelectorAll(".das-settings__view input")].map(i => i.name),
    rows: [...w.querySelectorAll(".das-settings__content .das-settings__row")].map(r => ({ key: r.dataset.key,
      tag: !!r.querySelector(".das-settings__badge.class-advanced"), control: !!r.querySelector("input, select, textarea") })),
    seen: game.settings.get("${MODULE_ID}", "viewNoteSeen") };
  if ( args.close ) await find()?.close();
  return out;`;

const READ = `return Object.fromEntries(args.keys.map(k => [k, game.settings.get("${MODULE_ID}", k)]));`;

export default {
  name: "DAS settings window — the GM-only client settings are hidden on a player's client, shown on the GM's (#425)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const ids = GM_ONLY.map(k => `${MODULE_ID}.${k}`);
    const mine = list => (list ?? []).filter(k => ids.includes(k));
    const keys = [...GM_ONLY, "viewAdvanced", "viewNoteSeen", "floatSoundVolume"];
    const player0 = await ctx.asPlayer(READ, { keys });
    const gm0 = await gm(READ, { keys: ["viewAdvanced"] });
    if ( !ctx.expect(player0 && gm0, `both clients read their settings (${JSON.stringify(player0)})`) ) return;
    ctx.restorePlayer(SET, { values: player0 });
    ctx.restore(() => gm(SET, { values: gm0 }));

    // 1. Player, « Advanced » on.
    await ctx.asPlayer(SET, { values: { viewAdvanced: true } });
    const p = await ctx.asPlayer(PROBE, { queries: QUERIES });
    ctx.log(`player ${p?.user} (GM: ${p?.isGM}): ${p?.tabs?.length} rows in the tabs, ${p?.searches?.length} found`);
    ctx.expect(p && !p.isGM && (p.tabs.length > 0), "the window opens on the player's client, with rows");
    ctx.expect(!mine(p?.tabs).length, `none of the three in the player's tabs (${JSON.stringify(mine(p?.tabs))})`);
    ctx.expect(!mine(p?.searches).length, `the searches find none of them for the player (${JSON.stringify(mine(p?.searches))})`);

    // 2. Player, switch off: changing the three leaves the reminder as it was.
    await ctx.asPlayer(SET, { values: { viewAdvanced: false } });
    const r0 = (await ctx.asPlayer(PROBE, {}))?.reminder;
    await ctx.asPlayer(SET, { values: { gmAlertBanner: !player0.gmAlertBanner, gmAlertSeconds: Number(player0.gmAlertSeconds) + 7,
      automationBadges: !player0.automationBadges } });
    const r1 = (await ctx.asPlayer(PROBE, {}))?.reminder;
    ctx.expect(r0 === r1, `the reminder does not count them (« ${r0} » → « ${r1} »)`);

    // 3. GM, « Advanced » on.
    await gm(SET, { values: { viewAdvanced: true } });
    const g = await gm(PROBE, { queries: QUERIES });
    ctx.expect(mine(g?.tabs).length === 3, `the GM's tabs show the three (${JSON.stringify(mine(g?.tabs))})`);
    ctx.expect(new Set(mine(g?.searches)).size === 3, `the searches find the three for the GM (${JSON.stringify(mine(g?.searches))})`);

    // 4. #386 step 3, player: the one-time note.
    await ctx.asPlayer(SET, { values: { viewAdvanced: false, viewNoteSeen: false } });
    const n = await ctx.asPlayer(NOTE_PROBE, { fresh: true });
    ctx.log(`player's note: « ${n?.note} » · switches ${JSON.stringify(n?.switches)}`);
    ctx.expect(!!n?.note && n.note.includes(n.advanced) && !n.note.includes(n.house), "the player's note names « Advanced » and not « House rules »");
    ctx.expect(JSON.stringify(n?.switches) === JSON.stringify(["viewAdvanced"]), `only « Advanced » is offered to the player (${JSON.stringify(n?.switches)})`);
    const ok = await ctx.asPlayer(NOTE_PROBE, { act: "view-note-ok" });
    ctx.expect(!ok?.note && ok?.seen === true, "« Got it » closes the player's note and remembers it");
    const again = await ctx.asPlayer(NOTE_PROBE, { fresh: true, close: true });
    ctx.expect(!again?.note, "the player's window opened again shows no note");

    // 5. #386 step 3, player: the reminder's list.
    // Never the default (40): a value put back to its default is no longer a changed setting, the list leaves it out.
    await ctx.asPlayer(SET, { values: { floatSoundVolume: 55 } });
    await ctx.asPlayer(NOTE_PROBE, { fresh: true });
    const list = await ctx.asPlayer(NOTE_PROBE, { act: "hidden-list", close: true });
    ctx.log(`player's list: ${JSON.stringify(list?.rows)}`);
    const vol = list?.rows?.find(r => r.key === `${MODULE_ID}.floatSoundVolume`);
    ctx.expect(!!vol && vol.tag && vol.control, `floatSoundVolume is listed, tagged and editable (${JSON.stringify(vol)})`);
    ctx.expect(!mine((list?.rows ?? []).map(r => r.key)).length, "none of the GM-only settings in the player's list");
  }
};
