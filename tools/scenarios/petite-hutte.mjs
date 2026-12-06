/**
 * Tiny Hut (SRD 5.2, `dnd5e.spells24`): no concentration — its 10-ft Emanation is held by a mark on the caster (content `tiny-hut`).
 * Discord report (Buck, 2026-12-06): removing the spell's effect left the area on the scene. Every way the spell ends takes both the
 * mark and the area:
 *  1. cast: a mark on the Wizard, one area;
 *  2. the mark removed by hand (effect deleted): the area goes with it;
 *  3. cast again while it lasts ("ends early if you cast it again"): still one mark, one area — the new one;
 *  4. the Wizard leaves the Emanation: mark and area gone;
 *  5. the area deleted by hand: the mark goes too (its globe would keep protecting without the hut);
 *  6. 8 hours pass: mark and area gone.
 * World `dnd-6`, arena. Restores positions, effects, areas and world time.
 */
const SRD = "Compendium.dnd5e.spells24.Item.phbsplLeomundsTi";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Tiny Hut — its area ends with the spell (mark removed, recast, caster leaves, area deleted, 8 hours)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien required: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const home = await ctx.position(mage);
    const effects0 = new Set((await ctx.effects(mage)).map(e => e._id ?? e.id));
    const sceneId = (await ctx.scene()).sceneId;
    const time0 = (await ctx.engine("advanceTime", { seconds: 0 })).worldTime;
    const script = (code, args=null) => ctx.call("run-script", { code, args }).then(r => r?.result);
    const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: mage.id });
    const target = data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${sceneId}.Token.${mage.id}.Actor.${data.actorId}` };
    const id = await ctx.ensureItem(mage, SRD, { system: { method: "atwill" } });
    /** The Tiny Hut areas of the scene (regions placed by the spell's activity). */
    const huts = () => script(`return canvas.scene.regions.filter(r => (r.getFlag("dnd5e", "item") ?? "").endsWith(".Item." + args.id)).map(r => r.id);`, { id });
    const marks = async () => (await ctx.effectsFrom(mage, "tiny-hut")).filter(e => !(e.statuses ?? []).includes("concentrating"));
    // The mark and its area go together (the engine removes the other one): the marks first, then what is left, read again — a
    // second removal of the same document would show as a console error.
    const clear = async () => {
      for ( const e of (await ctx.effects(mage)).filter(e => !effects0.has(e._id ?? e.id)) ) {
        if ( !(await ctx.effects(mage)).some(x => (x._id ?? x.id) === (e._id ?? e.id)) ) continue;
        await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id }).catch(() => {});
      }
      await pause(1500);
      for ( const r of (await huts()) ?? [] ) await ctx.call("delete-scene-object", { type: "Region", objectId: r }).catch(() => {});
      await ctx.call("move-token", { tokenId: mage.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {});
      await pause(1200);
    };
    ctx.restore(async () => {
      await clear();
      const now = (await ctx.engine("advanceTime", { seconds: 0 }).catch(() => null))?.worldTime;
      if ( Number.isFinite(time0) && Number.isFinite(now) && (now !== time0) ) await script(`await game.time.advance(args.t - game.time.worldTime);`, { t: time0 }).catch(() => {});
    });
    const cast = async () => {
      const used = await ctx.engine("use", { tokenId: mage.id, itemId: id });
      if ( used.messageId ) await ctx.settle(used.messageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2000);
      // The mark is applied after the area is placed, sometimes a few seconds later.
      for ( let i = 0; (i < 10) && !(await marks()).length; i++ ) await pause(500);
      await pause(500);
      return used;
    };
    const state = async () => ({ marks: (await marks()).length, huts: ((await huts()) ?? []).length });
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await clear();
    };

    await part("cast", async () => {
      await cast();
      const s = await state();
      ctx.expect((s.marks === 1) && (s.huts === 1), `cast: one mark on the Wizard, one area (${s.marks} mark(s), ${s.huts} area(s))`);
    });

    await part("mark removed", async () => {
      await cast();
      for ( const e of await marks() ) await ctx.call("remove-embedded-effect", { ...target, effectId: e.id }).catch(() => {});
      await pause(2000);
      const s = await state();
      ctx.expect((s.marks === 0) && (s.huts === 0), `mark removed by hand: the area goes with it (${s.marks} mark(s), ${s.huts} area(s))`);
    });

    await part("cast again", async () => {
      await cast();
      const first = (await huts()) ?? [];
      await cast();
      const after = (await huts()) ?? [];
      const s = await state();
      ctx.expect((s.marks === 1) && (s.huts === 1) && !first.some(r => after.includes(r)),
        `cast again: the first hut ends, the new one stays (${s.marks} mark(s), ${s.huts} area(s), first kept: ${first.some(r => after.includes(r))})`);
    });

    await part("caster leaves", async () => {
      await cast();
      const grid = await ctx.gridSize();
      await ctx.call("move-token", { tokenId: mage.id, x: home.x + 4 * grid, y: home.y, elevation: home.elevation });
      await pause(2500);
      const s = await state();
      ctx.expect((s.marks === 0) && (s.huts === 0), `the Wizard leaves the Emanation: the spell ends (${s.marks} mark(s), ${s.huts} area(s))`);
    });

    await part("area deleted", async () => {
      await cast();
      for ( const r of (await huts()) ?? [] ) await ctx.call("delete-scene-object", { type: "Region", objectId: r }).catch(() => {});
      await pause(2000);
      const s = await state();
      ctx.expect(s.marks === 0, `area deleted by hand: the mark goes too (${s.marks} mark(s))`);
    });

    await part("8 hours", async () => {
      await cast();
      await ctx.engine("advanceTime", { seconds: 8 * 3600 + 60 });
      await pause(3000);
      const s = await state();
      ctx.expect((s.marks === 0) && (s.huts === 0), `8 hours later: mark and area gone (${s.marks} mark(s), ${s.huts} area(s))`);
    });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
