/**
 * Heroes of Faerun F3 seen from a PLAYER's client (« claude player », opened by the bench: `players: true`), « Arène des sorts »:
 *  1. Boon of the Soul Drinker: an enemy within 120 feet drops to 0: the Reaction offer opens at the PLAYER who owns the Lanceur, not at the GM
 *     while that player is connected; accepted at the player's client, the 50 Hit Points come back;
 *  2. Boon of Fluid Forms (Shapechanger): what dnd5e says the player may do (`canTransform`) is read at the player's client and reported — the
 *     Core changes nothing there (a rule of the system: the right to create actors and the world's polymorph setting).
 * Puts back: ownership, Hit Points, statuses, lent items, settings.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const PLAYER = "claude player";

export default {
  name: "faerun F3 — player's client: the Soul Drinker offer opens for the owner and heals; the Shapechanger's permission read",
  scene: ARENE_SORTS.name,
  players: true,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { sceneId } = await ctx.scene();
    const lead = await ctx.token("Lanceur");
    const near = await ctx.token("Cible voisine");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const hp0 = await script(`const h = canvas.tokens.get(args.t).actor.system.attributes.hp; return { value: h.value, max: h.max };`, { t: lead.id });
    const nearHp = await ctx.hp(near);
    ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": args.max, "system.attributes.hp.value": args.value }); return true;`, { t: lead.id, ...hp0 }));
    ctx.restore(() => ctx.setHp(near, nearHp));
    for ( const s of ["dead", "unconscious"] ) ctx.restore(() => ctx.removeStatusEffects(near, s));
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("reactionPrompts", "ask");

    await lend(ctx, lead, HOF("hofBoonoftheSoul"));
    const fluid = (await lend(ctx, lead, HOF("hofBoonofFluidFo"))).itemId;
    const own = await script(`const a = game.actors.get(args.id); const u = game.users.getName(args.user);
      if ( !u ) return { error: "no user" };
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { userId: u.id, before };`, { id: lead.actorId, user: PLAYER });
    if ( !ctx.expect(!!own && !own.error, `the player account « ${PLAYER} » exists (${own?.error ?? "ok"})`) ) return;
    ctx.restore(() => script(`const a = game.actors.get(args.id);
      await a.update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } }); return true;`,
    { id: lead.actorId, u: own.userId, before: own.before }).catch(() => {}));
    await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": 100, "system.attributes.hp.value": 10 }); return true;`, { t: lead.id });
    await pause(1000);

    // The ownership reaches the player's client a little after the GM's update: read it again until it shows (10 tries at most).
    const readWho = () => ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = canvas.tokens.get(args.lead)?.actor;
      return { gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null, owner: !!actor?.isOwner, active: !!game.modules.get("dnd5e-combat")?.api?.active };`, { scene: sceneId, lead: lead.id });
    let who = await readWho();
    for ( let i = 0; (i < 10) && !who?.owner; i++ ) { await pause(1500); who = await readWho(); }
    if ( !ctx.expect(!who.gm && who.owner && who.activeGM && who.active, `a player client owning the Lanceur, an active GM, the Core active (${JSON.stringify(who)})`) ) return;

    // 1. The enemy drops: the offer at the player's client.
    const dropping = script(`const a = canvas.tokens.get(args.t).actor; await a.update({ "system.attributes.hp.value": 1 }); await a.applyDamage([{ value: 99999, type: "bludgeoning" }]); return true;`, { t: near.id });
    let seen = null;
    let atGm = [];
    for ( const stop = Date.now() + 25000; Date.now() < stop && !seen; await pause(700) ) {
      atGm = atGm.concat((((await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null))?.windows ?? []).map(w => w.title ?? "").filter(t => /Soul Drinker|Reaction|Réaction/i.test(t))));
      seen = await ctx.asPlayer(`
        const w = [...foundry.applications.instances.values()].find(a => a.rendered && (a.options?.classes ?? []).includes("dnd5e-combat-reaction") && /Soul Drinker|Drinker/i.test(a.element?.textContent ?? ""));
        if ( !w ) return null;
        const buttons = [...w.element.querySelectorAll("button")].map(b => ({ action: b.dataset.action ?? "", text: b.textContent.trim() }));
        const use = buttons.find(b => /^use/i.test(b.action));
        const title = w.title;
        if ( use ) w.element.querySelector('button[data-action="' + use.action + '"]')?.click();
        return { title, buttons, clicked: use?.action ?? null };`);
    }
    await dropping.catch(() => null);
    ctx.log(`window at the player: ${JSON.stringify(seen)} / at the GM: ${JSON.stringify(atGm)}`);
    ctx.expect(!!seen, "the Soul Drinker offer opens at the player's client");
    ctx.expect(!atGm.length, `not at the GM while the player is connected${atGm.length ? ` (« ${atGm[0]} »)` : ""}`);
    await pause(4000);
    const hp = await script(`return canvas.tokens.get(args.t).actor.system.attributes.hp.value;`, { t: lead.id });
    ctx.expect(hp === 60, `accepted at the player's client: 50 Hit Points regained (10 -> ${hp})`);

    // 2. The Shapechanger's permission, as dnd5e reads it for this player.
    const can = await ctx.asPlayer(`
      const item = canvas.tokens.get(args.lead)?.actor?.items.get(args.item);
      const activity = item?.system.activities.get("tnz42h5Qh1tTK9dt");
      return { found: !!activity, canTransform: activity?.canTransform ?? null, createActors: game.user.can("ACTOR_CREATE"), polymorph: game.settings.get("dnd5e", "allowPolymorphing") };`, { lead: lead.id, item: fluid });
    ctx.log(`Shapechanger at the player: ${JSON.stringify(can)}`);
    ctx.expect(can.found, "the Shapechanger activity is on the player's sheet");
    ctx.expect(can.canTransform === (can.createActors && can.polymorph), `dnd5e's permission reads as the system says (${JSON.stringify(can)}): reported, not changed by the Core`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
