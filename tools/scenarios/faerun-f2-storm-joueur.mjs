/**
 * Heroes of Faerun F2, Spellfire Storm seen from a PLAYER's client: the casting window « creatures of your choice » (zone choice on)
 * opens for the PLAYER who owns the caster, not at the GM while that player is connected. « Arène des refus », a real player client
 * (« claude player », opened by the bench: `players: true`). The Mage des refus (made the player's, friendly) casts the Storm on the
 * Mannequin, with the Clerc (an ally) and a hostile creature (the Cible lointaine, brought near) inside the Cylinder:
 *  1. the window opens at the player's client, lists the creatures inside, the enemies checked and the ally not; at the GM: nothing;
 *  2. the player unchecks the Cible lointaine (spared) and validates: the Mannequin saves and carries the spell-loss effect, the spared
 *     creature saves nothing and carries nothing, the ally neither.
 * Puts back: ownership, dispositions, positions, Hit Points, effects, settings, lent item.
 */
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const PLAYER = "claude player";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "faerun F2 — Spellfire Storm: the choice window opens for the owner player, the spared creature is left out",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const mage = await ctx.token("Mage des refus");
    const cleric = await ctx.token("Clerc des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const spared = await ctx.token("Cible lointaine des refus");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const where = async t => (await ctx.call("get-scene-object", { type: "Token", objectId: t.id })).data;
    const homes = new Map();
    for ( const t of [mage, cleric, dummy, spared] ) homes.set(t.id, { data: await where(t), hp: await ctx.hp(t) });
    const place = (t, x, y) => script(`await canvas.scene.tokens.get(args.id).move([{ x: args.x, y: args.y, action: "blink" }], { "dnd5e-combat": { cleared: true } }); return true;`, { id: t.id, x, y });
    for ( const t of [mage, cleric, dummy, spared] ) {
      const h = homes.get(t.id);
      ctx.restore(() => place(t, h.data.x, h.data.y).catch(() => {}));
      ctx.restore(() => script(`await canvas.scene.tokens.get(args.id).update({ disposition: args.d });`, { id: t.id, d: h.data.disposition }).catch(() => {}));
      ctx.restore(() => ctx.setHp(t, h.hp).catch(() => {}));
      ctx.restore(() => ctx.removeEffectsFrom(t, "spellfire-storm"));
    }
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("zoneChoice", "mixed");
    const storm = (await lend(ctx, mage, HOF("hofSpellfireStor"))).itemId;
    ctx.restore(() => ctx.removeEffectsNamed(mage, /concentr/i));
    // The Mage is the player's for the run (friendly), the Clerc friendly, the Mannequin and the Cible lointaine hostile.
    const own = await script(`const a = game.actors.get(args.id); const u = game.users.getName(args.user);
      if ( !u ) return { error: "no user" };
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { userId: u.id, before };`, { id: mage.actorId, user: PLAYER });
    if ( !ctx.expect(!!own && !own.error, `the player account « ${PLAYER} » exists (${own?.error ?? "ok"})`) ) return;
    ctx.restore(() => script(`const a = game.actors.get(args.id);
      await a.update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } }); return true;`,
    { id: mage.actorId, u: own.userId, before: own.before }).catch(() => {}));
    for ( const [t, d] of [[mage, 1], [cleric, 1], [dummy, -1], [spared, -1]] ) await script(`await canvas.scene.tokens.get(args.id).update({ disposition: args.d }); return true;`, { id: t.id, d });
    const dpos = homes.get(dummy.id).data;
    await place(spared, dpos.x + 2 * grid, dpos.y);
    await pause(1500);

    const who = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = canvas.tokens.get(args.mage)?.actor;
      return { gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null, owner: !!actor?.isOwner, active: !!game.modules.get("dnd5e-combat")?.api?.active };`, { scene: sceneId, mage: mage.id });
    if ( !ctx.expect(!who.gm && who.owner && who.activeGM && who.active, `a player client owning the Mage, an active GM, the Core active (${JSON.stringify(who)})`) ) return;

    // The cast, the window at the player's client: read, one creature unchecked, validated.
    const centre = { x: dpos.x + grid / 2, y: dpos.y + grid / 2 };
    const cast = ctx.use({ tokenId: mage.id, itemId: storm, activityType: "save", consume: false, area: { shape: "circle", ...centre, radius: 4 * grid } });
    let seen = null;
    let gm = [];
    for ( const stop = Date.now() + 25000; Date.now() < stop && !seen; await pause(700) ) {
      gm = gm.concat((((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.title ?? "").filter(t => /Spellfire Storm|Tempête/i.test(t))));
      seen = await ctx.asPlayer(`
        const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.classList?.contains("dnd5e-combat-pick"));
        if ( !w ) return null;
        const rows = [...w.element.querySelectorAll("input[data-pick]")].map(b => ({ text: (b.closest("label, li, div")?.textContent ?? "").replace(/\\s+/g, " ").trim(), checked: b.checked }));
        for ( const b of w.element.querySelectorAll("input[data-pick]") ) {
          if ( /lointaine|distant/i.test(b.closest("label, li, div")?.textContent ?? "") ) b.checked = false;
        }
        const title = w.title;
        w.element.querySelector('button[data-action="ok"]')?.click();
        return { title, rows };`);
    }
    ctx.log(`window at the player: ${JSON.stringify(seen)}`);
    ctx.expect(!!seen, "the choice window opens at the player's client");
    ctx.expect(!gm.length, `not at the GM while the player is connected${gm.length ? ` (« ${gm[0]} »)` : ""}`);
    if ( seen ) {
      const row = re => seen.rows.find(r => re.test(r.text));
      ctx.expect(!!row(/Mannequin/i)?.checked && !!row(/lointaine|distant/i)?.checked, "the enemies inside are checked");
      ctx.expect(!!row(/Clerc|Cleric/i) && row(/Clerc|Cleric/i).checked === false, "the ally is listed and not checked");
    }
    const used = await cast;
    const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    const names = (r?.targets ?? []).map(t => t.name);
    ctx.expect(names.includes("Mannequin des refus") && !names.includes("Cible lointaine des refus") && !names.includes("Clerc des refus"),
      `the Mannequin saves; the spared creature and the ally do not (${names.join(", ")})`);
    if ( used.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
    await pause(5000);
    const carries = async t => (await ctx.effectsFrom(t, "spellfire-storm")).filter(e => !/concentr/i.test(e.effect ?? "")).length;
    ctx.expect((await carries(dummy)) > 0, "the Mannequin carries the spell-loss effect");
    ctx.expect((await carries(spared)) === 0, "the spared creature carries none");
    ctx.expect((await carries(cleric)) === 0, "the ally carries none");
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
