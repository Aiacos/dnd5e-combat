/**
 * Heroes of Faerun F8, Elminster's Effulgent Spheres, seen from a PLAYER's client (Â« claude player Â», opened by the bench: `players: true`),
 * Â« ArÃ¨ne des sorts Â»: the Lanceur belongs to the connected player and takes a blow of fixed fire damage (20) from the Cible.
 *  1. the Absorb Energy window opens at the PLAYER's client (not at the GM's while that player is connected);
 *  2. answered Â« Fire Â» there: the blow is halved (10), one sphere spent (the GM places the Resistance from the player's answer);
 *  3. answered Â« Do not react Â» there: the whole 20, no sphere spent, no Resistance.
 * Puts back: ownership, lent items, effects, hit points, the Â« Reactions Â» setting.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots } from "../lib/arcana.mjs";
import { hasHeroes, pause } from "../lib/faerun-f3.mjs";
import { MODULE_ID, script, lendSpheres, spheresLeft, setSpheres, sphereEffects, clearEffects, cast, fixedBlast } from "../lib/faerun-f8.mjs";

const PLAYER = "claude player";

export default {
  name: "faerun F8 â€” player's client: the Absorb Energy window opens for the owner, who answers",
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
    if ( !ctx.expect(!!own && !own.error, `the player account Â« ${PLAYER} Â» exists (${own?.error ?? "ok"})`) ) return;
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
    const blowOnce = async button => {
      await ctx.setHp(caster, 500);
      await ctx.engine("rigD20", { face: 1, count: 3 });
      const used = ctx.use({ tokenId: foe.id, itemId: blow, consume: false, targetTokenIds: [caster.id],
        usageConfig: { [MODULE_ID]: { autoReact: null } } }).catch(err => ({ error: err.message }));
      let seen = null;
      let atGm = 0;
      for ( const stop = Date.now() + 25000; Date.now() < stop && !seen; await pause(700) ) {
        atGm += ((await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null))?.windows ?? [])
          .filter(w => /Effulgent|Absorb Energy|about to take/i.test(`${w.title ?? ""} ${w.content ?? w.text ?? ""}`)).length;
        seen = await ctx.asPlayer(`
          const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.matches?.("dialog, .dialog")
            && /Effulgent|Absorb Energy|about to take/i.test(a.element.textContent) && [...a.element.querySelectorAll("button")].some(b => /fire|feu/i.test(b.textContent)));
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
    ctx.log(`Â« Fire Â»: ${JSON.stringify(r)}`);
    ctx.expect(!!r.seen, "the Absorb Energy window opens at the player's client");
    ctx.expect(!r.atGm, `not at the GM while the player is connected (${r.atGm})`);
    ctx.expect(!!r.seen?.clicked && r.lost === 10, `answered Â« Fire Â» at the player's client: the blow is halved, 20 -> 10 (${r.lost})`);
    ctx.expect((await spheresLeft(ctx, caster, item)) === 5, `one sphere spent from the player's answer (${await spheresLeft(ctx, caster, item)} left)`);
    ctx.expect((await resistances()).length === 1, `the Fire effect is on the caster (${JSON.stringify(await resistances())})`);

    await fresh();
    r = await blowOnce("(not react|ne pas)");
    ctx.expect(!!r.seen && !r.atGm, "the window opens again at the player's client");
    ctx.expect(r.lost === 20 && (await spheresLeft(ctx, caster, item)) === 6 && !(await resistances()).length,
      `answered Â« do not react Â»: the whole 20, no sphere spent, no Resistance (${r.lost}, ${await spheresLeft(ctx, caster, item)} left, ${JSON.stringify(await resistances())})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` â€” ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
