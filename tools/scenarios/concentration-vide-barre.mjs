/**
 * §627, from Combat UI's Bar (the user's report): the right-click on a spell's icon in the Bar's effect strip removes that effect
 * (`apps/bar.mjs`, `#onRightClick`), and when it was the last one the concentration sustained, the question "end the concentration?"
 * opens. Played only when Combat UI is active, on the « Arène de test »; the `contextmenu` event is dispatched on the icon in the GM
 * page (the bench has no real mouse), which runs the Bar's own listener.
 *  1. Blur on the Wizard, his Bar shown: right-click on the Blur icon — the effect goes, the question opens, "end it" ends it.
 *  2. Bless on the Fighter, the Fighter's Bar shown: right-click on the Bless icon — the question is about the Cleric's
 *     concentration, "end it" ends it.
 * Restored: the tokens' control, the effects.
 */
const UI_ID = "darsh-dnd-ui";
const pause = ms => new Promise(r => setTimeout(r, ms));
const PHB = "Compendium.dnd-players-handbook.spells.Item.";

export default {
  name: "Combat UI Bar: right-click on a concentration spell's effect icon, the question to end concentration opens (§627)",

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    const names = ["Magicien", "Clerc", "Guerrier"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}` }))?.result;
    if ( !(await script(`return !!game.modules.get("${UI_ID}")?.active;`)) ) { ctx.log("Combat UI not active: not applicable"); return; }
    const [mage, cleric, fighter] = await Promise.all(names.map(n => ctx.token(n)));
    const all = [mage, cleric, fighter];
    const targetOf = async t => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      return data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${sceneId}.Token.${t.id}.Actor.${data.actorId}` };
    };
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { pos: await ctx.position(t), effects: new Set((await ctx.effects(t)).map(e => e._id ?? e.id)) });
    const conc = async t => (await ctx.effects(t)).filter(e => (e.statuses ?? []).includes("concentrating"));
    const bearing = async (t, id) => (await ctx.effectsFrom(t, id)).filter(e => !(e.statuses ?? []).includes("concentrating"));
    const question = async (ms=6000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => /nothing to sustain|sans objet/i.test(w.title ?? ""));
        if ( d ) return d;
      }
      return null;
    };
    const clean = async () => {
      for ( const t of all ) {
        const target = await targetOf(t);
        for ( const e of await conc(t) ) if ( !homes.get(t.id).effects.has(e._id ?? e.id) ) await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id }).catch(() => {});
      }
      await pause(1200);
      for ( const t of all ) {
        const target = await targetOf(t);
        for ( const e of (await ctx.effects(t)).filter(e => !homes.get(t.id).effects.has(e._id ?? e.id)) ) await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id }).catch(() => {});
      }
      const d = await question(1200);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "keep" }).catch(() => {});
    };
    ctx.restore(async () => {
      await script(`canvas.tokens.releaseAll(); return true;`).catch(() => {});
      await clean();
      for ( const t of all ) { const p = homes.get(t.id).pos; await ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: p.elevation }).catch(() => {}); }
    });

    /** Shows the token's Bar, finds the icon of the effect in its strip and right-clicks it. */
    const rightClick = (token, effectId) => script(`
      canvas.tokens.releaseAll();
      canvas.tokens.get(A.id)?.control({ releaseOthers: true });
      let bar, icon;
      for ( const end = Date.now() + 10000; Date.now() < end; await new Promise(r => setTimeout(r, 200)) ) {
        bar = game.modules.get("${UI_ID}").api.bar;
        if ( bar?.actor?.id !== canvas.tokens.get(A.id)?.actor?.id ) continue;
        icon = bar.element?.querySelector('.ddu-bar__effect[data-effect-id="' + A.effectId + '"]');
        if ( icon ) break;
      }
      if ( !icon ) return { shown: false, icons: [...(bar?.element?.querySelectorAll(".ddu-bar__effect") ?? [])].map(i => i.dataset.effectId) };
      const tooltip = icon.dataset.tooltip ?? "";
      icon.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }));
      return { shown: true, tooltip };`, { id: token.id, effectId });
    const cast = async (caster, itemId, target) => {
      const u = await ctx.use({ tokenId: caster.id, itemId, targetTokenIds: [target.id], consume: false });
      if ( u.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2500);
    };
    const play = async (n, caster, bearer, itemId, identifier, label) => {
      await cast(caster, itemId, bearer);
      const mine = await bearing(bearer, identifier);
      if ( !ctx.expect(mine.length > 0 && (await conc(caster)).length > 0, `${n}. setup: ${label}`) ) return;
      const r = await rightClick(bearer, mine[0].id);
      if ( !ctx.expect(!!r?.shown, `${n}. the effect's icon is in the Bar's strip (${JSON.stringify(r).slice(0, 200)})`) ) return;
      await pause(1500);
      ctx.expect(!(await bearing(bearer, identifier)).length, `${n}. right-click: the effect is removed from its bearer`);
      const d = await question();
      if ( ctx.expect(!!d, `${n}. the question opens`) ) await ctx.call("answer-dialog", { id: d.id, button: "end" });
      await pause(1800);
      ctx.expect(!(await conc(caster)).length, `${n}. "end it": the caster no longer concentrates`);
    };

    const blurId = await ctx.ensureItem(mage, `${PHB}phbsplBlur000000`, { system: { method: "atwill" } });
    await play(1, mage, mage, blurId, "blur", "Wizard blurred and concentrating");
    await clean();

    const grid = await ctx.gridSize();
    const m = await ctx.position(mage);
    await ctx.call("move-token", { tokenId: cleric.id, x: m.x - 7 * grid, y: m.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: fighter.id, x: m.x - 6 * grid, y: m.y, elevation: 0 });
    await pause(1500);
    const blessId = await ctx.ensureItem(cleric, `${PHB}phbsplBless00000`, { system: { method: "atwill" } });
    await play(2, cleric, fighter, blessId, "bless", "Fighter blessed, Cleric concentrates");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
