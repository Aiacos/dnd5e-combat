/**
 * #525: the search of the DAS settings window from everyday words (spec SETTINGS.md, SET-43 to SET-46), on both clients, "Advanced" off:
 *  1. GM: « turn off stacks » finds the Dynamic stack first, tagged « Advanced »; « cover » lists settings named after it before the
 *     ones that only mention it, and no automatic roll table;
 *  2. GM: « automatic roll » finds the automation level with the table under it, tagged « Advanced »; a switch clicked there flips and
 *     the search stays; the window closed unsaved leaves the world setting as it was; « Advanced » on, the tag is gone;
 *  3. player: « turn off stacks » finds the same setting; « automatic roll » shows him neither the table nor the automation level.
 * Restored: the « Advanced » switch of both users; windows closed. Nothing is ever saved from the window.
 */
const MODULE_ID = "dnd5e-combat";
const STACKS = { en: "turn off stacks", fr: "désactiver la pile" };
const AUTO = { en: "automatic roll", fr: "jet automatique" };
const COVER = { en: "cover", fr: "abri" };
const ATTACK = "autoRollAttackNpc";

const READ = `return { advanced: game.settings.get("${MODULE_ID}", "viewAdvanced") };`;
const RESTORE = `
  for ( const a of [...foundry.applications.instances.values()] ) if ( a.options?.classes?.includes("das-settings") ) await a.close();
  await game.settings.set("${MODULE_ID}", "viewAdvanced", !!args.advanced);
  return true;`;

// Opens the window (fresh) with « Advanced » as asked, then plays each search; `args.click` clicks that switch of the table in the last one.
const SEARCH = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  await find()?.close();
  await game.settings.set("${MODULE_ID}", "viewAdvanced", !!args.advanced);
  await wait(300);
  (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings();
  await wait(1500);
  const el = () => find().element;
  const read = () => {
    const table = el().querySelector(".das-autoroll");
    return { query: el().querySelector("input[name=query]").value,
      rows: [...el().querySelectorAll(".das-settings__content .das-settings__row")].map(r => ({ key: r.dataset.key,
        name: r.querySelector(".name").firstChild.textContent.trim(), tag: !!r.querySelector(".das-settings__badge.class-advanced") })),
      table: !!table, under: table?.previousElementSibling?.dataset.key ?? null, tableTag: !!table?.querySelector(".das-settings__badge.class-advanced"),
      npc: table?.querySelector('[data-autoroll="attack.npc"]')?.checked ?? null };
  };
  const out = { user: game.user.name, isGM: game.user.isGM, lang: game.i18n.lang, searches: [], clicked: null };
  for ( const q of args.queries ) {
    const input = el().querySelector("input[name=query]");
    input.value = q[game.i18n.lang] ?? q.en;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(800);
    out.searches.push(read());
  }
  if ( args.click ) { el().querySelector('[data-autoroll="' + args.click + '"]')?.click(); await wait(600); out.clicked = read(); }
  await find()?.close();
  return out;`;

export default {
  name: "DAS settings window — the search finds a setting from everyday words, the automatic roll table too (#525)",
  players: true,

  async run(ctx) {
    const gm = async (code, args={}) => { const r = await ctx.call("run-script", { code, args, waitMs: 30000 }); return r?.result ?? r; };
    const stored = () => gm(`return game.settings.get("${MODULE_ID}", "${ATTACK}");`);
    const id = key => `${MODULE_ID}.${key}`;
    const gm0 = await gm(READ);
    const player0 = await ctx.asPlayer(READ, {});
    if ( !ctx.expect(gm0 && player0, `both clients answer (${JSON.stringify({ gm0, player0 })})`) ) return;
    ctx.restore(() => gm(RESTORE, gm0));
    ctx.restorePlayer(RESTORE, player0);
    const before = await stored();

    // 1 and 2. The GM, « Advanced » off.
    const g = await gm(SEARCH, { advanced: false, queries: [STACKS, COVER, AUTO], click: "attack.npc" });
    const [stacks, cover, auto] = g?.searches ?? [];
    if ( !ctx.expect(g?.isGM && !!auto, `the GM's window searched (${JSON.stringify(g)?.slice(0, 200)})`) ) return;
    for ( const s of g.searches ) ctx.log(`GM « ${s.query} »: ${s.rows.length} found, table ${s.table}: ${s.rows.slice(0, 5).map(r => r.name).join(" | ")}`);
    ctx.expect(stacks.rows[0]?.key === id("stackUnfold"), `1. « ${stacks.query} » finds the Dynamic stack first (${stacks.rows[0]?.key})`);
    ctx.expect(stacks.rows[0]?.tag, "1. it is tagged « Advanced »");
    const plain = s => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
    ctx.expect(plain(cover.rows[0]?.name ?? "").includes(plain(cover.query)), `1. « ${cover.query} »: the first result has it in its name (${cover.rows[0]?.name})`);
    ctx.expect(cover.rows.some(r => r.key === id("cover")) && !cover.table, "1. the Cover setting is found, no automatic roll table among them");
    ctx.expect(auto.table && (auto.under === id("automationLevel")), `2. « ${auto.query} » shows the table under the automation level (${auto.under})`);
    ctx.expect(auto.rows[0]?.key === id("automationLevel") && !auto.tableTag, `2. it comes first, the table without the « Advanced » tag (always in its tab) (${auto.rows[0]?.key}, ${auto.tableTag})`);
    ctx.expect(g.clicked?.npc === !auto.npc && (g.clicked?.query === auto.query), `2. a switch clicked flips and the search stays (${auto.npc} → ${g.clicked?.npc})`);
    ctx.expect((await stored()) === before, `2. closed unsaved: the world setting is unchanged (${before})`);
    const on = await gm(SEARCH, { advanced: true, queries: [AUTO] });
    ctx.expect(on?.searches?.[0]?.table && !on.searches[0].tableTag, "2. « Advanced » on: the table is there, still without a tag");

    // 3. The player.
    const p = await ctx.asPlayer(SEARCH, { advanced: false, queries: [STACKS, AUTO] });
    for ( const s of p?.searches ?? [] ) ctx.log(`player « ${s.query} »: ${s.rows.length} found, table ${s.table}: ${s.rows.map(r => r.name).join(" | ")}`);
    ctx.expect(p && !p.isGM && (p.searches[0].rows[0]?.key === id("stackUnfold")), `3. the player finds the Dynamic stack first (${p?.searches?.[0]?.rows[0]?.key})`);
    ctx.expect(p && !p.searches[1].table && !p.searches[1].rows.some(r => r.key === id("automationLevel")), "3. neither the table nor the automation level for the player");
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
