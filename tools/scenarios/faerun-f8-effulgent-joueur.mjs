/**
 * Heroes of Faerun F8, Elminster's Effulgent Spheres, seen from a PLAYER's client (« claude player », opened by the bench: `players: true`),
 * « Arène des sorts »: the Lanceur belongs to the connected player and takes a blow of fixed fire damage (20) from the Cible.
 *  1. the Absorb Energy window opens at the PLAYER's client (not at the GM's while that player is connected);
 *  2. answered « Fire » there: the blow is halved (10), one sphere spent (the GM places the Resistance from the player's answer);
 *  3. answered « Do not react » there: the whole 20, no sphere spent, no Resistance.
 *  4. a FORGED answer from the client (the query handler replaced: an effect that was not offered for that type, or a type the blow does
 *     not carry): the GM checks it against its own options, nobody resists, no sphere is spent.
 * Puts back: ownership, lent items, effects, hit points, the « Reactions » setting, the client's query handler.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots } from "../lib/arcana.mjs";
import { hasHeroes, pause } from "../lib/faerun-f3.mjs";
import { ACT, MODULE_ID, WINDOW, script, lendSpheres, spheresLeft, setSpheres, sphereEffects, clearEffects, cast, fixedBlast } from "../lib/faerun-f8.mjs";

const PLAYER = "claude player";

export default {
  name: "faerun F8 — player's client: the Absorb Energy window opens for the owner, who answers",
  scene: ARENE_SORTS.name,
  players: true,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { sceneId } = await ctx.scene();
    const caster = await ctx.token("Lanceur");
    const foe = await ctx.token("Cible");
    const hp0 = await ctx.hp(caster);
    const mode0 = (await ctx.engine("setting", { key: "reactionPrompts" }))?.now ?? "level";
    ctx.restore(async () => {
      await ctx.engine("setting", { key: "reactionPrompts", value: mode0 }).catch(() => {});
      await ctx.setHp(caster, hp0).catch(() => {});
    });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await setSlots(ctx, caster, { spell6: 4 });
    const item = await lendSpheres(ctx, caster);
    ctx.restore(() => clearEffects(ctx, caster, item).catch(() => {}));
    const blow = await fixedBlast(ctx, foe, "F8 Fire", [["20", ["fire"]]]);

    const own = await script(ctx, `const a = game.actors.get(args.id); const u = game.users.getName(args.user);
      if ( !u ) return { error: "no user" };
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { userId: u.id, before };`, { id: caster.actorId, user: PLAYER });
    if ( !ctx.expect(!!own && !own.error, `the player account « ${PLAYER} » exists (${own?.error ?? "ok"})`) ) return;
    ctx.restore(() => script(ctx, `const a = game.actors.get(args.id);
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

    /** One blow; the window is looked for at the player's client (answered there by `button`) and at the GM's. */
    const blowOnce = async (button, { ms=25000 }={}) => {
      await ctx.setHp(caster, 500);
      await ctx.engine("rigD20", { face: 1, count: 3 });
      const used = ctx.use({ tokenId: foe.id, itemId: blow, consume: false, targetTokenIds: [caster.id],
        usageConfig: { [MODULE_ID]: { autoReact: null } } }).catch(err => ({ error: err.message }));
      let seen = null;
      let atGm = 0;
      for ( const stop = Date.now() + ms; Date.now() < stop && !seen; await pause(700) ) {
        atGm += ((await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null))?.windows ?? [])
          .filter(w => WINDOW.test(`${w.title ?? ""} ${w.content ?? w.text ?? ""}`) || /dnd5e-combat-reaction/.test(JSON.stringify(w.classes ?? w.class ?? ""))).length;
        seen = await ctx.asPlayer(`
          const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.matches?.("dialog, .dialog")
            && a.element.classList.contains("dnd5e-combat-reaction") && [...a.element.querySelectorAll("button")].some(b => /fire|feu/i.test(b.textContent)));
          if ( !w ) return null;
          const buttons = [...w.element.querySelectorAll("button")].map(b => ({ action: b.dataset.action ?? "", text: b.textContent.trim() }));
          const pick = buttons.find(b => new RegExp(args.button, "i").test(b.text));
          if ( pick ) w.element.querySelector('button[data-action="' + pick.action + '"]')?.click();
          return { buttons: buttons.map(b => b.text), clicked: pick?.text ?? null };`, { button });
      }
      const done = await used;
      if ( done?.usageMessageId ) await ctx.settle(done.usageMessageId, { timeoutMs: 45000 }).catch(err => ctx.log(`settle: ${err.message}`));
      await pause(2500);
      return { seen, atGm, lost: 500 - (await ctx.hp(caster)) };
    };
    const resistances = async () => (await sphereEffects(ctx, caster, item)).filter(n => n !== "Orbiting Spheres");
    const fresh = async () => { await clearEffects(ctx, caster, item); await setSpheres(ctx, caster, item, 0); await cast(ctx, caster, item, 6); };

    await fresh();
    let r = await blowOnce("\\((Fire|Feu)\\)");
    ctx.log(`« Fire »: ${JSON.stringify(r)}`);
    ctx.expect(!!r.seen, "the Absorb Energy window opens at the player's client");
    ctx.expect(!r.atGm, `not at the GM while the player is connected (${r.atGm})`);
    ctx.expect(!!r.seen?.clicked && r.lost === 10, `answered « Fire » at the player's client: the blow is halved, 20 -> 10 (${r.lost})`);
    ctx.expect((await spheresLeft(ctx, caster, item)) === 5, `one sphere spent from the player's answer (${await spheresLeft(ctx, caster, item)} left)`);
    ctx.expect((await resistances()).length === 1, `the Fire effect is on the caster (${JSON.stringify(await resistances())})`);

    await fresh();
    r = await blowOnce("(not react|ne pas)");
    ctx.expect(!!r.seen && !r.atGm, "the window opens again at the player's client");
    ctx.expect(r.lost === 20 && (await spheresLeft(ctx, caster, item)) === 6 && !(await resistances()).length,
      `answered « do not react »: the whole 20, no sphere spent, no Resistance (${r.lost}, ${await spheresLeft(ctx, caster, item)} left, ${JSON.stringify(await resistances())})`);
    // A forged answer: a modified client answers with an effect the GM did not offer for that type (the Cold one, for a fire blow), or
    // for a type the blow does not carry. The GM checks the answer against its own options: nothing is placed, nothing is spent.
    await fresh();
    const activityUuid = await script(ctx, `return canvas.tokens.get(args.t).actor.items.get(args.i).uuid + ".Activity." + args.a;`, { t: caster.id, i: item, a: ACT.absorb });
    const QUERY = `${MODULE_ID}.reaction`;
    ctx.restore(() => ctx.asPlayer(`if ( CONFIG.queries.__reactOrig ) { CONFIG.queries[args.q] = CONFIG.queries.__reactOrig; delete CONFIG.queries.__reactOrig; } return true;`, { q: QUERY }).catch(() => {}));
    for ( const forged of [{ resistType: "fire", resistEffect: "jool4VGnsBOI3AyP" }, { resistType: "cold", resistEffect: "jool4VGnsBOI3AyP" }] ) {
      await ctx.asPlayer(`if ( !CONFIG.queries.__reactOrig ) CONFIG.queries.__reactOrig = CONFIG.queries[args.q];
        CONFIG.queries[args.q] = async () => ({ ...args.forged, used: args.used, name: "forged", message: null }); return true;`, { q: QUERY, forged, used: activityUuid });
      r = await blowOnce("^$", { ms: 6000 });
      ctx.expect(r.lost === 20 && !(await resistances()).length && (await spheresLeft(ctx, caster, item)) === 6,
        `forged answer (${forged.resistType} with the effect ${forged.resistEffect}): nobody resists, no sphere spent (${r.lost}, ${JSON.stringify(await resistances())}, ${await spheresLeft(ctx, caster, item)} left)`);
    }
    await ctx.asPlayer(`if ( CONFIG.queries.__reactOrig ) { CONFIG.queries[args.q] = CONFIG.queries.__reactOrig; delete CONFIG.queries.__reactOrig; } return true;`, { q: QUERY });
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
