/**
 * SUI-83 — a spell cast « without DAS » that places something: DAS leaves alone what it placed, to the end. « Arène de test », the Magicien
 * (20) and the Zombi (10) in combat, Flaming Sphere lent to the Magicien, cast twice from the GM's page through `api.vanilla.use` or as usual:
 *  1. as usual (the witness): the sphere is DAS's object — the mark of an object, « Dismiss » in its menu, a move paid with the Bonus Action;
 *  2. without DAS: its token carries the mark of the cast, no mark of an object, no « Dismiss », moving it costs its caster nothing and has no limit,
 *     and a creature that ends its turn on its square does not fall Prone.
 *  3. Mage Hand without DAS, then twice as usual: the last one replaces the second only.
 * Put back: the fight, the positions, the summoned tokens, the lent spells, the spell slots, the settings.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Casts the spell `args.item`, its sphere placed at (x, y); dnd5e's windows answered in the page, as the caster would. */
const CAST = `
Hooks.once("dnd5e.preSummon", a => { a.getPlacement = async () => [{ x: args.x, y: args.y, elevation: 0, rotation: 0 }]; });
const known = new Set(foundry.applications.instances.keys());
const timer = setInterval(() => {
  for ( const [id, app] of foundry.applications.instances ) {
    if ( known.has(id) || !app.rendered ) continue;
    const use = app.element.querySelector("button[data-action='use']")
      ?? [...app.element.querySelectorAll("button[data-activity-id]")].find(b => app.item?.system.activities.get(b.dataset.activityId)?.type === "summon");
    if ( use ) { known.add(id); use.click(); }
  }
}, 300);
setTimeout(() => clearInterval(timer), 12000);
const item = canvas.scene.tokens.get(args.id).actor.items.get(args.item), summon = item.system.activities.find(a => a.type === "summon");
const cast = args.plain ? game.modules.get("dnd5e-combat").api.vanilla.use(summon)
  : summon.use({ "dnd5e-combat": { confirmed: true, autoReact: "none" } }, { configure: false });
cast.catch(err => console.error(err));
return true;`;

export default {
  name: "sans-das-invocation — what a spell cast without DAS places is left to dnd5e: no command, no cost, no « Dismiss »",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Zombi required: not applicable"); return; }
    const [mage, zombi] = [await ctx.token("Magicien"), await ctx.token("Zombi")];
    const gm = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 20000 }).then(r => r?.result);
    const grid = await ctx.gridSize();
    const home = await ctx.position(mage), zombiHome = await ctx.position(zombi);
    const row = home.y + (3 * grid);   // away from its caster: the sphere burns whoever ends a turn next to it
    const there = new Set(tokens.map(t => t.id));
    const put = (id, x, y) => gm("await canvas.scene.tokens.get(args.id)?.move({ x: args.x, y: args.y, action: 'displace' }, { animate: false }); return true;", { id, x, y });
    const clear = async () => {
      await gm("const a = canvas.scene.tokens.get(args.id).actor; if ( a.concentration?.effects?.size ) await a.endConcentration(); return true;", { id: mage.id });
      await pause(1200);
      for ( const t of await ctx.liveTokens() ) if ( !there.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    };
    const prone = active => gm("const a = canvas.scene.tokens.get(args.id).actor, was = a.statuses.has('prone'); if ( was && !args.keep ) await a.toggleStatusEffect('prone', { active: false }); return was;",
      { id: zombi.id, keep: active });
    ctx.restore(async () => { await put(mage.id, home.x, home.y); await put(zombi.id, zombiHome.x, zombiHome.y); await prone(false); });
    ctx.restore(clear);
    for ( const [key, value] of [["automationLevel", "full"], ["sharedSpaceProne", true]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was.before }));
    }
    await put(zombi.id, home.x - (3 * grid), home.y);
    const spell = await ctx.ensureItem(mage, "Compendium.dnd-players-handbook.spells.Item.phbsplFlamingSph");

    const slots = (args) => gm(`const a = canvas.scene.tokens.get(args.id).actor, was = { value: a._source.system.spells.spell2.value, override: a._source.system.spells.spell2.override };
      await a.update({ "system.spells.spell2": args.to }); return was;`, { id: mage.id, ...args });
    const slots0 = await slots({ to: { value: 4, override: 4 } });
    ctx.restore(() => slots({ to: slots0 }));

    await ctx.startCombat([mage, zombi]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    for ( const [t, value] of [[mage, 20], [zombi, 10]] ) {
      await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: (await state()).combatants.find(x => x.tokenId === t.id).id, value });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId; };
    const turnOf = async token => { for ( let i = 0; i < 6; i++ ) { await ctx.nextTurn(); await pause(1500); if ( (await current()) === token.id ) return true; } return false; };
    const bonus = async () => (await ctx.engine("budget", { tokenId: mage.id }))?.bonus ?? null;

    for ( const plain of [false, true] ) {
      const n = plain ? 2 : 1, tag = plain ? "without DAS" : "as usual";
      if ( (await current()) !== mage.id ) await turnOf(mage);
      const before = new Set((await ctx.liveTokens()).map(t => t.id));
      await gm(CAST, { id: mage.id, item: spell, x: home.x + grid, y: row, plain });
      let sphere = null;
      for ( let i = 0; (i < 20) && !sphere; i++ ) { await pause(600); sphere = (await ctx.liveTokens()).find(t => !before.has(t.id)) ?? null; }
      await pause(2000);
      if ( !ctx.expect(!!sphere, `${n}. ${tag}: the sphere is placed (${sphere?.name ?? "nothing"})`) ) { await clear(); continue; }
      const flags = await gm("return { ...canvas.scene.tokens.get(args.id).flags['dnd5e-combat'] };", { id: sphere.id });
      ctx.expect((flags.vanilla === true) === plain, `${n}. ${tag}: the mark of the cast on the token (${JSON.stringify(flags)})`);
      const labels = (await ctx.engine("menu", { tokenId: sphere.id, targetId: sphere.id }))?.labels ?? [];
      ctx.expect((flags.object === true) === !plain && labels.some(l => /^Dismiss /.test(l)) === !plain, `${n}. ${tag}: ${plain ? "neither" : "both"} the mark of an object ${plain ? "nor" : "and"} « Dismiss » (${labels.join(" | ")})`);
      await turnOf(mage);
      const had = await bonus();
      const cap = (await ctx.engine("movement", { tokenId: sphere.id }))?.cap;
      await ctx.engine("move", { tokenId: sphere.id, point: { x: home.x + (5.5 * grid), y: row + (grid / 2) } });
      await pause(1500);
      const now = await bonus();
      ctx.expect((had === 1) && (now === (plain ? 1 : 0)), `${n}. ${tag}: moving it costs its caster ${plain ? "nothing" : "the Bonus Action"} (${had} → ${now}, limit ${cap})`);
      if ( plain ) {
        const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: sphere.id });
        await turnOf(zombi);
        await put(zombi.id, data.x, data.y);
        await prone(false);
        await pause(500);
        await ctx.nextTurn();
        await pause(2000);
        ctx.expect(!(await prone(false)), `${n}. ${tag}: the Zombi ends its turn on its square: not Prone`);
        await put(zombi.id, home.x - (3 * grid), home.y);
      }
      await clear();
    }

    // 3. Mage Hand, which a new cast replaces: the hand cast without DAS is not DAS's to remove.
    const hand = await ctx.ensureItem(mage, "Compendium.dnd-players-handbook.spells.Item.phbsplMageHand00");
    const cast = async (plain, column) => {
      const before = new Set((await ctx.liveTokens()).map(t => t.id));
      await gm(CAST, { id: mage.id, item: hand, x: home.x + (column * grid), y: row, plain });
      for ( let i = 0; i < 20; i++ ) {
        await pause(600);
        const made = (await ctx.liveTokens()).find(t => !before.has(t.id));
        if ( made ) { await pause(2000); return made.id; }
      }
      return null;
    };
    const hands = [await cast(true, 0), await cast(false, 1), await cast(false, 2)];
    const left = (await ctx.liveTokens()).map(t => t.id);
    ctx.expect(hands.every(Boolean) && (JSON.stringify(hands.map(id => left.includes(id))) === "[true,false,true]"),
      `3. Mage Hand without DAS, then twice as usual: the last one replaces the second only (${hands.map(id => left.includes(id)).join(", ")})`);
    await clear();
  }
};
