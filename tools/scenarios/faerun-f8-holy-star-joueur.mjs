/**
 * Heroes of Faerun F8, Holy Star of Mystra, seen from a PLAYER's client (« claude player », opened by the bench: `players: true`),
 * « Arène des sorts »: the Lanceur belongs to the connected player and carries the mote; the Cible casts Vicious Mockery at him.
 *  1. the deflection window opens at the PLAYER's client (not at the GM's while that player is connected);
 *  2. answered « Turn it back » there: the Cible plays the spell again against himself (a replay card, he is hurt when he fails);
 *  3. answered « No » there: nothing is turned back;
 *  4. a FORGED answer (the client's query handler replaced: an option the offer never listed): the GM takes only what it offered, nothing is
 *     turned back, nobody is hurt; and NO answer at all from the client: the Core falls back to the GM's own window, left unanswered here
 *     (it is closed), nothing is turned back either. The Reaction budget is not played here (no combat): it is asserted in
 *     faerun-f8-holy-star-reflect.
 * Puts back: ownership, lent items, effects, hit points, slots, the « Reactions » setting, the client's query handler.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots, lend } from "../lib/arcana.mjs";
import { hasHeroes, pause } from "../lib/faerun-f3.mjs";
import { MODULE_ID, script } from "../lib/faerun-f8.mjs";
import { lendStar, clearStar, castStar } from "../lib/faerun-f8-star.mjs";

const PLAYER = "claude player";
const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const WINDOW = /deflect|renvoy|desvi|devolv/i;

export default {
  name: "faerun F8 — player's client: the Holy Star deflection window opens for the owner, who answers",
  scene: ARENE_SORTS.name,
  players: true,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { sceneId } = await ctx.scene();
    const bearer = await ctx.token("Lanceur");
    const foe = await ctx.token("Cible");
    const hp = new Map();
    for ( const t of [bearer, foe] ) hp.set(t, await ctx.hp(t));
    const mode0 = (await ctx.engine("setting", { key: "reactionPrompts" }))?.now ?? "level";
    ctx.restore(async () => {
      await ctx.engine("setting", { key: "reactionPrompts", value: mode0 }).catch(() => {});
      for ( const [t, v] of hp ) await ctx.setHp(t, v).catch(() => {});
    });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await setSlots(ctx, bearer, { spell8: 6 });
    const star = await lendStar(ctx, bearer);
    ctx.restore(() => clearStar(ctx, bearer, star).catch(() => {}));
    const mockery = (await lend(ctx, foe, PHB("phbsplViciousMoc"), { system: { method: "spell" } })).itemId;

    const own = await script(ctx, `const a = game.actors.get(args.id); const u = game.users.getName(args.user);
      if ( !u ) return { error: "no user" };
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { userId: u.id, before };`, { id: bearer.actorId, user: PLAYER });
    if ( !ctx.expect(!!own && !own.error, `the player account « ${PLAYER} » exists (${own?.error ?? "ok"})`) ) return;
    ctx.restore(() => script(ctx, `const a = game.actors.get(args.id);
      await a.update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } }); return true;`,
    { id: bearer.actorId, u: own.userId, before: own.before }).catch(() => {}));
    await pause(1000);

    const readWho = () => ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = canvas.tokens.get(args.lead)?.actor;
      return { gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null, owner: !!actor?.isOwner, active: !!game.modules.get("dnd5e-combat")?.api?.active };`, { scene: sceneId, lead: bearer.id });
    let who = await readWho();
    for ( let i = 0; (i < 10) && !who?.owner; i++ ) { await pause(1500); who = await readWho(); }
    if ( !ctx.expect(!who.gm && who.owner && who.activeGM && who.active, `a player client owning the bearer, an active GM, the Core active (${JSON.stringify(who)})`) ) return;

    await ctx.setHp(bearer, 500);
    await castStar(ctx, bearer, star, { target: null });

    /** One spell cast at the bearer; the window is looked for at the player's client (answered there by `button`) and at the GM's. */
    const castOnce = async (button, { ms=25000 }={}) => {
      if ( (await ctx.hp(bearer)) < 500 ) await ctx.setHp(bearer, 500);   // only healed: damage would end the concentration
      await ctx.setHp(foe, 500);
      await ctx.engine("rigD20", { face: 20, count: 4 });
      const since = await ctx.lastMessageId();
      const used = ctx.use({ tokenId: foe.id, itemId: mockery, consume: true, targetTokenIds: [bearer.id],
        usageConfig: { [MODULE_ID]: { autoReact: null } } }).catch(err => ({ error: err.message }));
      let seen = null;
      let atGm = 0;
      for ( const stop = Date.now() + ms; Date.now() < stop && !seen; await pause(700) ) {
        atGm += ((await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null))?.windows ?? [])
          .filter(w => WINDOW.test(`${w.title ?? ""} ${w.content ?? w.text ?? ""}`) || (w.buttons ?? []).some(b => /turn it back|retourner|devolver/i.test(b.label ?? ""))).length;
        seen = await ctx.asPlayer(`
          const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.matches?.("dialog, .dialog")
            && [...a.element.querySelectorAll("button")].some(b => /turn it back|retourner|devolver/i.test(b.textContent)));
          if ( !w ) return null;
          const buttons = [...w.element.querySelectorAll("button")].map(b => ({ action: b.dataset.action ?? "", text: b.textContent.trim() }));
          const pick = buttons.find(b => new RegExp(args.button, "i").test(b.text));
          if ( pick ) w.element.querySelector('button[data-action="' + pick.action + '"]')?.click();
          return { buttons: buttons.map(b => b.text), clicked: pick?.text ?? null };`, { button });
        if ( seen && /turn it back|retourner|devolver/i.test(button) ) await ctx.engine("rigD20", { face: 1, count: 4 });
      }
      const done = await used;
      if ( done?.usageMessageId ) await ctx.settle(done.usageMessageId, { timeoutMs: 45000 }).catch(err => ctx.log(`settle: ${err.message}`));
      await pause(3000);
      const replay = (await ctx.messagesSince(since)).filter(m => m.type === "usage" && m.flags?.[MODULE_ID]?.areaTick).length;
      return { seen, atGm, replay, foeLost: 500 - (await ctx.hp(foe)), bearerLost: 500 - (await ctx.hp(bearer)) };
    };

    let r = await castOnce("turn it back|retourner|devolver");
    ctx.log(`« Turn it back »: ${JSON.stringify(r)}`);
    ctx.expect(!!r.seen, "the deflection window opens at the player's client");
    ctx.expect(!r.atGm, `not at the GM while the player is connected (${r.atGm})`);
    ctx.expect(!!r.seen?.clicked && r.replay === 1 && r.bearerLost === 0, `answered « Turn it back » there: the spell is played again by its caster (${r.replay} replay, bearer lost ${r.bearerLost})`);
    ctx.expect(r.foeLost > 0, `... and the Cible, who fails his own save, is hurt (${r.foeLost})`);

    r = await castOnce("^(No|Non|Não)$");
    ctx.expect(!!r.seen && !r.atGm, "the window opens again at the player's client");
    ctx.expect(r.replay === 0 && r.foeLost === 0 && r.bearerLost === 0, `answered « No »: nothing turned back, nobody hurt (${r.replay}, ${r.foeLost}, ${r.bearerLost})`);

    // A forged answer: the client answers with an option the offer never listed, then with nothing.
    const QUERY = `${MODULE_ID}.choice`;
    ctx.restore(() => ctx.asPlayer(`if ( CONFIG.queries.__choiceOrig ) { CONFIG.queries[args.q] = CONFIG.queries.__choiceOrig; delete CONFIG.queries.__choiceOrig; } return true;`, { q: QUERY }).catch(() => {}));
    for ( const forged of ["bogus", null] ) {
      await ctx.asPlayer(`if ( !CONFIG.queries.__choiceOrig ) CONFIG.queries.__choiceOrig = CONFIG.queries[args.q];
        CONFIG.queries[args.q] = async () => (args.id === null ? null : { id: args.id }); return true;`, { q: QUERY, id: forged });
      r = await castOnce("^$", { ms: 8000 });
      ctx.expect(r.replay === 0 && r.foeLost === 0 && r.bearerLost === 0,
        `${forged === null ? "no answer from the client (the GM's fallback window is left unanswered)" : `forged answer (${forged})`}: nothing turned back, nobody hurt (${r.replay}, ${r.foeLost}, ${r.bearerLost})`);
    }
    await ctx.asPlayer(`if ( CONFIG.queries.__choiceOrig ) { CONFIG.queries[args.q] = CONFIG.queries.__choiceOrig; delete CONFIG.queries.__choiceOrig; } return true;`, { q: QUERY });
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
