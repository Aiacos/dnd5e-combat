/**
 * An object a spell places stays its reader's to command when the scroll was the last one (prive/specs/SUMMONS.md): dnd5e deletes the scroll
 * as it is read, and the token's origin then leads nowhere. « Arène de test », the Magicien (20) and the Zombi (10) in combat. The same
 * steps with two scrolls in the stack (one is left: the witness) and with one:
 *  1. Flaming Sphere: placed, tied to the reader's concentration, « Dismiss » in its menu; its turn in the Initiative is skipped;
 *  2. on the reader's next turn it moves 20 ft for his Bonus Action, then stops at 30 ft in all;
 *  3. the concentration ended: the sphere goes;
 *  4. Mage Hand: gone once its reader is out of the spell's range.
 *  5. Mage Hand from the last scroll, then from the sheet: one hand is left.
 * Put back: the fight, the positions, the summoned tokens, the scrolls.
 */
const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Reads the scroll `args.item` for real, placed at (x, y); dnd5e's windows answered in the page, as the reader would. */
const READ = `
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
canvas.scene.tokens.get(args.id).actor.items.get(args.item).system.activities.find(a => a.type === "cast")
  .use({ "dnd5e-combat": { confirmed: true, autoReact: "none" } }, { configure: false }).catch(err => console.error(err));
return true;`;

/** Casts the summoning spell `args.item` of the sheet, placed at (x, y). */
const CAST = `
Hooks.once("dnd5e.preSummon", a => { a.getPlacement = async () => [{ x: args.x, y: args.y, elevation: 0, rotation: 0 }]; });
canvas.scene.tokens.get(args.id).actor.items.get(args.item).system.activities.find(a => a.type === "summon")
  .use({ "dnd5e-combat": { confirmed: true, autoReact: "none" } }, { configure: false }).catch(err => console.error(err));
return true;`;

const STATE = `const t = canvas.scene.tokens.get(args.id), origin = t?.actor?.getFlag("dnd5e", "summon.origin");
return { scroll: canvas.scene.tokens.get(args.mage).actor.items.get(args.item)?.system.quantity ?? 0, found: !!(origin && fromUuidSync(origin, { strict: false })),
  copy: Object.keys(t?.flags["dnd5e-combat"]?.summonItem?.system ?? {}).join(), size: JSON.stringify(t?.flags["dnd5e-combat"]?.summonItem ?? "").length,
  object: t?.getFlag("dnd5e-combat", "object") ?? false, tied: !!t?.getFlag("dnd5e-combat", "summonedBy") };`;

export default {
  name: "parchemin-objet-pilote — a spell's object from the last scroll is commanded, held to its range and dismissed like any other",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Zombi required: not applicable"); return; }
    const [mage, zombi] = [await ctx.token("Magicien"), await ctx.token("Zombi")];
    const gm = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 20000 }).then(r => r?.result);
    const grid = await ctx.gridSize();
    const home = await ctx.position(mage), zombiHome = await ctx.position(zombi);
    const row = home.y + (3 * grid);   // away from its reader: the sphere burns whoever ends a turn next to it
    const there = new Set(tokens.map(t => t.id));
    const put = (id, x, y) => gm("await canvas.scene.tokens.get(args.id)?.move({ x: args.x, y: args.y, action: 'displace' }, { animate: false }); return true;", { id, x, y });
    const clear = async () => {
      await gm("const a = canvas.scene.tokens.get(args.id).actor; if ( a.concentration?.effects?.size ) await a.endConcentration(); return true;", { id: mage.id });
      await pause(1200);
      for ( const t of await ctx.liveTokens() ) if ( !there.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    };
    ctx.restore(async () => { await put(mage.id, home.x, home.y); await put(zombi.id, zombiHome.x, zombiHome.y); });
    ctx.restore(clear);
    const level = await ctx.engine("setting", { key: "automationLevel", value: "full" });
    ctx.restore(() => ctx.engine("setting", { key: "automationLevel", value: level.before }));
    await put(zombi.id, home.x - (3 * grid), home.y);

    await ctx.startCombat([mage, zombi]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    for ( const [t, value] of [[mage, 20], [zombi, 10]] ) {
      await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: (await state()).combatants.find(x => x.tokenId === t.id).id, value });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId; };
    const turnOf = async token => {
      const passed = [];
      for ( let i = 0; i < 6; i++ ) { await ctx.nextTurn(); await pause(1500); const now = await current(); passed.push(now); if ( now === token.id ) break; }
      return passed;
    };
    const bonus = async () => (await ctx.engine("budget", { tokenId: mage.id }))?.bonus ?? null;
    const at = async id => { const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: id }).catch(() => ({})); return data ? { x: data.x, y: data.y } : null; };
    const go = async (id, x) => {
      const refused = [];
      const going = ctx.engine("move", { tokenId: id, point: { x: x + (grid / 2), y: row + (grid / 2) } });
      let done = false;
      going.then(() => { done = true; }, () => { done = true; });
      for ( let i = 0; (i < 12) && !done; i++ ) {
        await pause(700);
        const r = done ? null : await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null);
        for ( const w of r?.windows ?? [] ) if ( (w.buttons ?? []).some(b => b.action === "cancel") ) {
          refused.push(w.title);
          await ctx.call("answer-dialog", { id: w.id, button: "cancel" }).catch(() => {});
        }
      }
      await going;
      await pause(1000);
      return { to: await at(id), refused };
    };
    const read = async (spell, quantity) => {
      const scroll = await ctx.engine("makeScroll", { tokenId: mage.id, spellUuid: SPELLS + spell, quantity });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: mage.actorId, itemId: scroll.itemId }).catch(() => {}));
      const before = new Set((await ctx.liveTokens()).map(t => t.id));
      await gm(READ, { id: mage.id, item: scroll.itemId, x: home.x + grid, y: row });
      let made = null;
      for ( let i = 0; (i < 20) && !made; i++ ) { await pause(600); made = (await ctx.liveTokens()).find(t => !before.has(t.id)) ?? null; }
      await pause(2000);
      return { token: made, state: made ? await gm(STATE, { id: made.id, mage: mage.id, item: scroll.itemId }) : null };
    };

    for ( const quantity of [2, 1] ) {
      const tag = (quantity === 2) ? "a scroll left" : "the last scroll";
      for ( let i = 0; (i < 4) && ((await current()) !== mage.id); i++ ) await turnOf(mage);
      const { token: sphere, state: s } = await read("phbsplFlamingSph", quantity);
      if ( !ctx.expect(!!sphere && (s.scroll === quantity - 1) && (s.found === (quantity === 2)), `${tag}: Flaming Sphere is placed (${JSON.stringify(s)})`) ) { await clear(); continue; }
      ctx.expect((s.copy === "identifier,level,range,duration,properties") && (s.size < 500), `${tag}: the copy on the token is what the rules read (${s.size} characters)`);
      const labels = (await ctx.engine("menu", { tokenId: sphere.id, targetId: sphere.id }))?.labels ?? [];
      ctx.expect(s.object && s.tied && labels.some(l => /^Dismiss /.test(l)), `1. ${tag}: an object, tied to the concentration, « Dismiss » in its menu (${labels.join(" | ")})`);
      const passed = await turnOf(mage);
      ctx.expect(!passed.includes(sphere.id), `1. ${tag}: no turn of its own`);

      const before = await bonus();
      const first = await go(sphere.id, home.x + (5 * grid));
      const paid = await bonus();
      ctx.expect((first.to?.x === home.x + (5 * grid)) && (before === 1) && (paid === 0), `2. ${tag}: 20 ft for the reader's Bonus Action (${before} → ${paid}, ${JSON.stringify(first)})`);
      const second = await go(sphere.id, home.x + (9 * grid));
      ctx.expect(second.to?.x === home.x + (7 * grid), `2. ${tag}: asked for 40 ft, it stops at 30 ft in all (${((second.to?.x ?? 0) - home.x - grid) / grid * 5} ft, ${second.refused.join(" | ") || "no window"})`);

      await gm("await canvas.scene.tokens.get(args.id).actor.endConcentration(); return true;", { id: mage.id });
      await pause(1800);
      ctx.expect(!(await ctx.liveTokens()).some(t => t.id === sphere.id), `3. ${tag}: the concentration ended, the sphere is gone`);
      await clear();

      await turnOf(mage);
      const { token: hand, state: h } = await read("phbsplMageHand00", quantity);
      if ( !ctx.expect(!!hand && (h.found === (quantity === 2)), `4. ${tag}: Mage Hand is placed (${JSON.stringify(h)})`) ) { await clear(); continue; }
      await put(mage.id, home.x - (8 * grid), home.y);
      await pause(1800);
      ctx.expect(!(await ctx.liveTokens()).some(t => t.id === hand.id), `4. ${tag}: its reader 45 ft away, the hand is gone`);
      await put(mage.id, home.x, home.y);
      await clear();
    }

    const own = await ctx.ensureItem(mage, `${SPELLS}phbsplMageHand00`);
    const { token: old, state: o } = await read("phbsplMageHand00", 1);
    const before = new Set((await ctx.liveTokens()).map(t => t.id));
    await gm(CAST, { id: mage.id, item: own, x: home.x + (2 * grid), y: row });
    let made = null;
    for ( let i = 0; (i < 20) && !made; i++ ) { await pause(600); made = (await ctx.liveTokens()).find(t => !before.has(t.id)) ?? null; }
    await pause(2000);
    const left = (await ctx.liveTokens()).map(t => t.id);
    ctx.expect(!!old && !o.found && !!made && !left.includes(old.id) && left.includes(made.id), `5. the last scroll's Mage Hand, then the spell of the sheet: one hand is left, the new one (${old?.id} → ${made?.id})`);
    await clear();
  }
};
