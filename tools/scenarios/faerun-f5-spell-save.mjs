/**
 * Heroes of Faerun F5, brick 5 — an option as a spell is cast (`castOption`) and a failed save against one's own spell (`onSpellSave`).
 * Arène de test: the Magicien casts, the Mage (enemy, 300 Hit Points) stands 10 feet east, the Guerrier (wounded) 10 feet west.
 *  Blessing of Moonlight (with Moonbeam):
 *  1. the data's enchantment is hidden, its healing is no longer a rider (dnd5e would refuse to use it);
 *  2. « No »: an ordinary Moonbeam — no use spent, no glow, the Mage's failed save offers nothing;
 *  3. « Yes »: the use spent, the glow (dim light) on the Magicien; the Mage saves: nothing. The use given back, « Yes » again, the Mage
 *     fails: the Magicien is asked who regains Hit Points — the Guerrier and the Magicien offered, the Mage not — the Guerrier regains 2d4;
 *  4. the concentration ends: the glow leaves; no use left: Moonbeam is cast with no question.
 *  Absorb Spells (with Counterspell and Font of Magic):
 *  5. the Mage saves against the Counterspell: no Sorcery Point back; the Mage fails: 1d4 Sorcery Points back.
 * Puts back: lent items, effects, positions, Hit Points.
 */
import { answerChoice, buttonLike, lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const CLASSES = id => `Compendium.dnd-players-handbook.classes.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const ASK_CAST = /Modify|Modifier/i;
const ASK_HEAL = /regains Hit Points|regagne des points/i;

export default {
  name: "faerun F5 — Blessing of Moonlight (asked as Moonbeam is cast, 2d4 to another creature on a failed save), Absorb Spells",

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options") && !!game.packs.get("dnd-players-handbook.spells");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun or dnd-players-handbook absent: not applicable"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Mage", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Mage, Guerrier required: not applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const mage = await ctx.token("Mage");
    const fighter = await ctx.token("Guerrier");
    const grid = await ctx.gridSize();
    const script = async (code, args) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of [wizard, mage, fighter] ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const home = homes.get(wizard.id);
    const regions = [];
    ctx.restore(async () => {
      if ( regions.length ) await script(`await canvas.scene.deleteEmbeddedDocuments("Region", args.ids.filter(id => canvas.scene.regions.get(id))); return true;`,
        { ids: regions }).catch(() => {});
      for ( const t of [wizard, mage, fighter] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
      await ctx.removeEffectsNamed(wizard, /Moonlight|Clair de lune|Concentrating|Concentration/i).catch(() => {});
      await ctx.removeEffectsNamed(mage, /Moonbeam|Rayon de lune/i).catch(() => {});
    });
    await ctx.call("move-token", { tokenId: mage.id, x: home.x + (2 * grid), y: home.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: fighter.id, x: home.x - (2 * grid), y: home.y, elevation: 0 });
    await ctx.setHp(mage, 300);
    await pause(800);

    const moonbeam = (await lend(ctx, wizard, PHB("phbsplMoonbeam00"), { system: { method: "atwill" } })).itemId;
    const blessing = (await lend(ctx, wizard, HOF("hofComBlessingof"))).itemId;
    if ( !ctx.expect(!!moonbeam && !!blessing, "Moonbeam and Blessing of Moonlight lent to the Magicien") ) return;
    const state = () => script(`const a = canvas.tokens.get(args.t).actor; const b = a.items.get(args.b);
      return { spent: b.system.uses.spent, glow: a.effects.filter(e => /Moonlight|Clair de lune/i.test(e.name) && !e.disabled).length,
        enchantHidden: b.system.activities.get("iQQJrCOfCTK75irU")?.isHidden ?? null, healUsable: b.system.activities.get("FnYEKLJErvGjffxh")?.canUse ?? null,
        concentration: a.effects.find(e => e.statuses.has("concentrating"))?.getFlag("dnd5e-combat", "castOption") ?? null };`, { t: wizard.id, b: blessing });

    // ---- 1. the data fixed on the lent copy ----
    await pause(1500);
    const s0 = await state();
    ctx.log(`Blessing of Moonlight: ${JSON.stringify(s0)}`);
    ctx.expect((s0.enchantHidden === true) && (s0.healUsable === true), "the enchantment is hidden, the healing can be used (no longer a rider)");

    /** Casts Moonbeam (answering the cast question with `answer`), places its area on the Mage; the usage message id and the question. */
    const cast = async answer => {
      const before = await script(`return game.messages.size;`);
      const asking = answerChoice(ctx, ASK_CAST, buttons => buttons.find(b => (answer === "yes" ? /Yes|Oui/i : /No|Non/i).test(b.label ?? ""))?.action ?? null,
        { ms: answer ? 12000 : 5000 });
      await script(`const item = canvas.tokens.get(args.t).actor.items.get(args.i);
        const activity = item.system.activities.find(a => a.target?.template?.type) ?? item.system.activities.contents[0];
        await activity.use({ consume: false, create: { measuredTemplate: false }, subsequentActions: false,
          "dnd5e-combat": { confirmed: true, autoReact: "none", areaPlaced: true } }, { configure: false }, {}); return true;`, { t: wizard.id, i: moonbeam });
      const asked = await asking;
      let message = null;
      for ( let i = 0; (i < 20) && !message; i++ ) {
        message = await script(`return game.messages.contents.slice(args.n).find(m => (m.type === "usage") && (m.getAssociatedItem?.()?.id === args.i))?.id ?? null;`,
          { n: before, i: moonbeam });
        if ( !message ) await pause(500);
      }
      return { asked, message };
    };
    /** Places a Moonbeam area on the Mage, its save forced (`face`); the resolution of its usage message. */
    const pulse = async (message, face) => {
      await ctx.engine("rigD20", { face, count: 1 });
      const box = await ctx.box(mage);
      const id = await script(`const token = canvas.tokens.get(args.t); const item = token.actor.items.get(args.i);
        const activity = item.system.activities.find(a => a.target?.template?.type) ?? item.system.activities.contents[0];
        const [r] = await canvas.scene.createEmbeddedDocuments("Region", [{ name: item.name + " (scenario)", color: game.user.color,
          shapes: [{ type: "ellipse", x: args.x, y: args.y, radiusX: args.r, radiusY: args.r }],
          flags: { dnd5e: { activity: activity.uuid, item: item.uuid, origin: token.document.uuid } } }]); return r.id;`,
      { t: wizard.id, i: moonbeam, x: box.x + (box.width / 2), y: box.y + (box.height / 2), r: 0.6 * grid });
      if ( id ) regions.push(id);
      return message ? ctx.settle(message, { timeoutMs: 45000 }).catch(() => null) : null;
    };
    // The areas first: ending the concentration also removes them (a race when deleted after).
    const endConcentration = async () => {
      await script(`await canvas.scene.deleteEmbeddedDocuments("Region", args.ids.filter(id => canvas.scene.regions.get(id))); return true;`, { ids: regions.splice(0) });
      await pause(500);
      await script(`const a = canvas.tokens.get(args.t).actor; for ( const e of a.effects.filter(x => x.statuses.has("concentrating")) ) await a.endConcentration(e); return true;`,
        { t: wizard.id });
      await pause(1500);
    };
    const saveOf = r => (r?.targets ?? []).find(t => t.name === "Mage")?.save ?? null;

    // ---- 2. « No »: an ordinary Moonbeam ----
    await ctx.setHp(fighter, 5);
    const no = await cast("no");
    ctx.expect(!!no.asked && no.asked.buttons.length === 2, `the Magicien is asked whether to modify Moonbeam (${JSON.stringify(no.asked?.buttons ?? null)})`);
    const healNo = answerChoice(ctx, ASK_HEAL, () => null, { ms: 8000 });
    const rNo = await pulse(no.message, 1);
    ctx.expect(saveOf(rNo)?.success === false, `the Mage fails his save (${JSON.stringify(saveOf(rNo))})`);
    ctx.expect(!(await healNo), "« No »: the failed save offers no healing");
    const sNo = await state();
    ctx.expect((sNo.spent === 0) && (sNo.glow === 0), `« No »: no use spent, no glow (${JSON.stringify(sNo)})`);
    await endConcentration();

    // ---- 3. « Yes » ----
    const yes = await cast("yes");
    ctx.expect(!!yes.asked, "the question is asked again for a new casting");
    await pause(2500);
    const sYes = await state();
    ctx.log(`after « Yes »: ${JSON.stringify(sYes)}`);
    ctx.expect(sYes.spent === 1, `« Yes »: the use is spent (${sYes.spent})`);
    ctx.expect(sYes.glow === 1, `« Yes »: the Magicien glows (${sYes.glow})`);
    ctx.expect(sYes.concentration === blessing, "the concentration remembers the modified casting");
    const healSaved = answerChoice(ctx, ASK_HEAL, () => null, { ms: 8000 });
    const rSaved = await pulse(yes.message, 20);
    ctx.expect(saveOf(rSaved)?.success === true, `the Mage saves (${JSON.stringify(saveOf(rSaved))})`);
    ctx.expect(!(await healSaved), "a successful save offers no healing");
    await endConcentration();
    await script(`await canvas.tokens.get(args.t).actor.items.get(args.b).update({ "system.uses.spent": 0 }); return true;`, { t: wizard.id, b: blessing });
    const again = await cast("yes");
    ctx.expect(!!again.asked, "the use given back: asked again");
    await pause(2500);
    const hp0 = (await ctx.hp(fighter))?.value ?? await ctx.hp(fighter);
    const healFailed = answerChoice(ctx, ASK_HEAL, buttonLike(/^Guerrier$/), { ms: 25000 });
    const rFailed = await pulse(again.message, 1);
    const offered = await healFailed;
    const names = [...(offered?.buttons ?? []), ...(offered?.options ?? [])];
    ctx.log(`healing question: ${JSON.stringify(names)} (Mage ${JSON.stringify(saveOf(rFailed))})`);
    ctx.expect(saveOf(rFailed)?.success === false, "the Mage fails his save against the modified Moonbeam");
    ctx.expect(!!offered, "a failed save of the Mage: the Magicien is asked who regains Hit Points");
    ctx.expect(names.includes("Guerrier") && names.includes("Magicien"),
      "the Guerrier and the Magicien himself are offered");
    ctx.expect(!!offered && !names.includes("Mage"), "the Mage, who failed, is not offered");
    await pause(4000);
    const hp1 = (await ctx.hp(fighter))?.value ?? await ctx.hp(fighter);
    ctx.expect((hp1 - hp0 >= 2) && (hp1 - hp0 <= 8), `the Guerrier regains 2d4 Hit Points (${hp0} → ${hp1})`);

    // ---- 4. the concentration ends, no use left ----
    await endConcentration();
    ctx.expect((await state()).glow === 0, "the concentration ended: the glow leaves the Magicien");
    const none = await cast(null);
    ctx.expect(!none.asked && !!none.message, `no use left: Moonbeam is cast with no question (${none.asked ? "asked" : "not asked"})`);
    await endConcentration();

    // ---- 5. Absorb Spells ----
    const counterspell = (await lend(ctx, wizard, PHB("phbsplCounterspe"), { system: { method: "atwill" } })).itemId;
    const font = (await lend(ctx, wizard, CLASSES("phbscrFontOfMagi"), { system: { uses: { max: "10", spent: 6 } } })).itemId;
    await lend(ctx, wizard, HOF("hofSpfAbsorbSpel"));
    const spent = () => script(`return canvas.tokens.get(args.t).actor.items.get(args.f)?.system.uses.spent ?? null;`, { t: wizard.id, f: font });
    const counter = async face => {
      await ctx.engine("rigD20", { face, count: 1 });
      const u = await ctx.use({ tokenId: wizard.id, itemId: counterspell, targetTokenIds: [mage.id] }).catch(err => ({ error: err.message }));
      const r = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      await pause(3000);
      return { used: u, save: saveOf(r) };
    };
    const p0 = await spent();
    const saved = await counter(20);
    ctx.log(`Counterspell (saved): ${JSON.stringify(saved.save)} ${saved.used?.error ?? ""}`);
    ctx.expect(saved.save?.success === true, "the Mage saves against the Counterspell");
    const p1 = await spent();
    ctx.expect(p1 === p0, `a successful save: no Sorcery Point back (${p0} → ${p1})`);
    const failed = await counter(1);
    ctx.expect(failed.save?.success === false, "the Mage fails his save against the Counterspell");
    const p2 = await spent();
    ctx.expect((p1 - p2 >= 1) && (p1 - p2 <= 4), `a failed save: 1d4 Sorcery Points back (spent ${p1} → ${p2})`);
  }
};
