/**
 * Heroes of Faerun F7, brick 2, seen from a PLAYER's client (« claude player », opened by the bench: `players: true`), « Arène des sorts »:
 * Boon of Exquisite Radiance, a Guiding Bolt (4d6 radiant) cast by the Lanceur, whose owner is the connected player.
 *  1. the maximum question opens at the PLAYER's client (not at the GM's while that player is connected);
 *  2. answered « Roll normally » there: the dice are not maximised, the use is kept;
 *  3. answered « Take the maximum » there: 4d6 = exactly 24, the use is spent (the GM spends it from the player's answer).
 * Puts back: ownership, lent items, forced dice.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, phbSpell, unrig } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const PLAYER = "claude player";
const EXQ = "4npDTQpGxwCS7znc";
const ASK = /maximum|maximale/i;

export default {
  name: "faerun F7 — player's client: the maximum question opens for the owner, who answers",
  scene: ARENE_SORTS.name,
  players: true,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { sceneId } = await ctx.scene();
    const caster = await ctx.token("Lanceur");
    const foe = await ctx.token("Cible voisine");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    const hp0 = await ctx.hp(foe);
    ctx.restore(() => ctx.setHp(foe, hp0));

    const boon = (await lend(ctx, caster, HOF("hofBoonofExquisi"))).itemId;
    const bolt = (await lend(ctx, caster, await phbSpell(ctx, "guiding-bolt"))).itemId;
    const own = await script(`const a = game.actors.get(args.id); const u = game.users.getName(args.user);
      if ( !u ) return { error: "no user" };
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { userId: u.id, before };`, { id: caster.actorId, user: PLAYER });
    if ( !ctx.expect(!!own && !own.error, `the player account « ${PLAYER} » exists (${own?.error ?? "ok"})`) ) return;
    ctx.restore(() => script(`const a = game.actors.get(args.id);
      await a.update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } }); return true;`,
    { id: caster.actorId, u: own.userId, before: own.before }).catch(() => {}));
    await pause(1000);

    const readWho = () => ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = canvas.tokens.get(args.lead)?.actor;
      return { gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null, owner: !!actor?.isOwner, active: !!game.modules.get("dnd5e-combat")?.api?.active };`, { scene: sceneId, lead: caster.id });
    let who = await readWho();
    for ( let i = 0; (i < 10) && !who?.owner; i++ ) { await pause(1500); who = await readWho(); }
    if ( !ctx.expect(!who.gm && who.owner && who.activeGM && who.active, `a player client owning the caster, an active GM, the Core active (${JSON.stringify(who)})`) ) return;

    const left = () => script(`const it = canvas.tokens.get(args.t).actor.items.get(args.i); const a = it.system.activities.get(args.a);
      const own = a.uses; return (own && (own.max !== "") && (own.max != null)) ? Number(own.value) : Number(it.system.uses.value);`, { t: caster.id, i: boon, a: EXQ });
    const reset = () => script(`const it = canvas.tokens.get(args.t).actor.items.get(args.i); await it.system.activities.get(args.a).update({ "uses.spent": 0 });
      if ( it.system.uses?.max ) await it.update({ "system.uses.spent": 0 }); return true;`, { t: caster.id, i: boon, a: EXQ });

    /** The bolt is cast; the question is looked for at the player's client (answered there by `button`) and at the GM's. */
    const cast = async button => {
      for ( let attempt = 0; attempt < 4; attempt++ ) {
        await ctx.setHp(foe, hp0);
        await ctx.engine("rigD20", { sequence: [15, 15] });
        const since = Date.now();
        const used = ctx.use({ tokenId: caster.id, itemId: bolt, activityType: "attack", consume: false, targetTokenIds: [foe.id],
          usageConfig: { "dnd5e-combat": { confirmed: true, autoReact: "none" } } }).catch(err => ({ error: err.message }));
        let seen = null;
        let atGm = [];
        for ( const stop = Date.now() + 25000; Date.now() < stop && !seen; await pause(700) ) {
          atGm = atGm.concat((((await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null))?.windows ?? []).map(w => `${w.title ?? ""} ${w.content ?? w.text ?? ""}`).filter(t => ASK.test(t))));
          seen = await ctx.asPlayer(`
            const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.matches?.("dialog, .dialog") && (a.element.textContent.length < 1200) && /Boon of Exquisite|Faveur d.Exquis|of Guiding Bolt|maximum/i.test(a.element.textContent) && [...a.element.querySelectorAll("button")].some(b => /maximum/i.test(b.textContent)));
            if ( !w ) return null;
            const buttons = [...w.element.querySelectorAll("button")].map(b => ({ action: b.dataset.action ?? "", text: b.textContent.trim() }));
            const pick = buttons.find(b => new RegExp(args.button, "i").test(b.text));
            if ( pick ) w.element.querySelector('button[data-action="' + pick.action + '"]')?.click();
            return { title: w.title, buttons: buttons.map(b => b.text), clicked: pick?.text ?? null };`, { button });
        }
        const done = await used;
        const settled = done?.usageMessageId ? await ctx.settle(done.usageMessageId, { timeoutMs: 40000 }).catch(() => null) : null;
        await pause(2500);
        await unrig(ctx);
        if ( !seen && (settled?.targets?.[0]?.hit !== true) ) continue;   // a miss: try again
        const rolls = [];
        for ( let k = 0; (k < 20) && !rolls.length; k++ ) for ( const m of (await ctx.messagesSince(done.usageMessageId)).filter(x => x.type === "damage") ) {
          rolls.push(...((await script(`return (game.messages.get(args.id)?.rolls ?? []).map(r => ({ type: r.options?.type ?? null, total: r.total, dice: r.dice.map(d => ({ faces: d.faces, results: d.results.map(x => x.result) })) }));`, { id: m.id })) ?? []));
          if ( !rolls.length ) await pause(500);
        }
        return { seen, atGm, rolls, since };
      }
      return { seen: null, atGm: [], rolls: [] };
    };

    await reset();
    let r = await cast("^(Roll normally|Lancer normalement)$");
    ctx.log(`« Roll normally »: ${JSON.stringify({ seen: r.seen, atGm: r.atGm.length })}`);
    ctx.expect(!!r.seen, "the maximum question opens at the player's client");
    ctx.expect(!r.atGm.length, `not at the GM while the player is connected${r.atGm.length ? ` (« ${r.atGm[0]} »)` : ""}`);
    ctx.expect(!!r.seen?.clicked && r.rolls.some(x => x.type === "radiant"), "answered « Roll normally » at the player's client: the damage is rolled");
    ctx.expect((await left()) === 1, `« Roll normally »: the use is kept (${await left()} left)`);

    r = await cast("^(Take the maximum|Prendre le maximum)$");
    ctx.log(`« Take the maximum »: ${JSON.stringify({ seen: r.seen, atGm: r.atGm.length, rolls: r.rolls })}`);
    const radiant = r.rolls.find(x => x.type === "radiant");
    ctx.expect(!!r.seen?.clicked && !r.atGm.length, "answered « Take the maximum » at the player's client, never at the GM");
    ctx.expect(radiant?.total === 24 && radiant.dice.every(d => d.results.every(x => x === d.faces)), `4d6 radiant = exactly 24 (${radiant?.total})`);
    ctx.expect((await left()) === 0, `the use is spent from the player's answer (${await left()} left)`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
