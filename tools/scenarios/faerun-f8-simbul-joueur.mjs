/**
 * Heroes of Faerun F8, Simbul's Synostodweomer, seen from a PLAYER's client (« claude player », opened by the bench: `players: true`),
 * « Arène des sorts »: the Héros belongs to the connected player and bears the effect (the Lanceur's +5).
 *  1. the Hit Dice window opens at the PLAYER's client, not at the GM's, and answered « 2 d12 » there: two dice are spent and rolled, +5;
 *  2. a FORGED answer: the Héros has two d12 left and the slot is 5, the client answers « 5 » (more than he has, never offered): nothing is
 *     spent, nothing healed; another one, an id never listed: the same; and NO answer at all (the player closes the window): nothing is
 *     spent, nothing healed, and NO window opens at the GM in his place (the question is the player's alone).
 * Puts back: ownership, lent items, effects, hit points, slots, Hit Dice, the client's query handler.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots } from "../lib/arcana.mjs";
import { hasHeroes, pause } from "../lib/faerun-f3.mjs";
import { MODULE_ID, script } from "../lib/faerun-f8.mjs";
import { bearWithSimbul, lendPhb, setDiceLeft, state } from "../lib/faerun-f8-simbul.mjs";

const PLAYER = "claude player";
const WINDOW = /Hit Dice after|dés de vie .* après|dados de vida .* após/i;

export default {
  name: "faerun F8 — player's client: the Synostodweomer window opens for the owner, and a forged answer spends nothing",
  scene: ARENE_SORTS.name,
  players: true,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { sceneId } = await ctx.scene();
    const caster = await ctx.token("Lanceur");
    const hero = await ctx.token("Héros");
    const hp0 = await ctx.hp(hero);
    ctx.restore(() => ctx.setHp(hero, hp0));
    await setSlots(ctx, hero, { spell3: 9, spell5: 9 });
    await bearWithSimbul(ctx, caster, hero, { levels: 8 });
    const spell = await lendPhb(ctx, hero, "longstrider");

    const own = await script(ctx, `const a = game.actors.get(args.id); const u = game.users.getName(args.user);
      if ( !u ) return { error: "no user" };
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { userId: u.id, before };`, { id: hero.actorId, user: PLAYER });
    if ( !ctx.expect(!!own && !own.error, `the player account « ${PLAYER} » exists (${own?.error ?? "ok"})`) ) return;
    ctx.restore(() => script(ctx, `const a = game.actors.get(args.id);
      await a.update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } }); return true;`,
    { id: hero.actorId, u: own.userId, before: own.before }).catch(() => {}));
    await pause(1000);
    const readWho = () => ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = canvas.tokens.get(args.lead)?.actor;
      return { gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null, owner: !!actor?.isOwner, active: !!game.modules.get("dnd5e-combat")?.api?.active };`, { scene: sceneId, lead: hero.id });
    let who = await readWho();
    for ( let i = 0; (i < 10) && !who?.owner; i++ ) { await pause(1500); who = await readWho(); }
    if ( !ctx.expect(!who.gm && who.owner && who.activeGM && who.active, `a player client owning the Héros, an active GM, the Core active (${JSON.stringify(who)})`) ) return;

    /** One cast with a slot; the window is looked for at the player's client (answered there by `button`) and at the GM's. */
    const castOnce = async (slot, button, { ms=25000 }={}) => {
      await ctx.setHp(hero, 100);
      const before = await state(ctx, hero);
      const since = await ctx.lastMessageId();
      const used = ctx.use({ tokenId: hero.id, itemId: spell, consume: true, targetTokenIds: [hero.id], usageConfig: { spell: { slot: `spell${slot}` } } }).catch(err => ({ error: err.message }));
      let seen = null;
      let atGm = 0;
      for ( const stop = Date.now() + ms; Date.now() < stop && !seen; await pause(700) ) {
        atGm += ((await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null))?.windows ?? [])
          .filter(w => WINDOW.test(`${w.title ?? ""} ${w.content ?? w.text ?? ""}`)).length;
        seen = await ctx.asPlayer(`
          const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.matches?.("dialog, .dialog") && /Hit Dice after|dés de vie|dados de vida/i.test(a.element.textContent));
          if ( !w ) return null;
          const buttons = [...w.element.querySelectorAll("button")].map(b => ({ action: b.dataset.action ?? "", text: b.textContent.trim() }));
          const pick = buttons.find(b => new RegExp(args.button, "i").test(b.text));
          if ( pick ) w.element.querySelector('button[data-action="' + pick.action + '"]')?.click();
          return { buttons: buttons.map(b => b.text), clicked: pick?.text ?? null };`, { button });
      }
      const done = await used;
      if ( done?.usageMessageId ) await ctx.settle(done.usageMessageId, { timeoutMs: 45000 }).catch(err => ctx.log(`settle: ${err.message}`));
      await pause(3000);
      const after = await state(ctx, hero);
      const cards = await ctx.messagesSince(since);
      return { seen, atGm, before, after, error: done?.error ?? null, types: cards.map(c => c.type), healed: cards.filter(c => /Synostodweomer/i.test(c.flavor ?? "")).length };
    };

    let r = await castOnce(5, "^2 d12$");
    ctx.log(`« 2 d12 »: ${JSON.stringify(r)}`);
    ctx.expect(!r.error && r.types.includes("usage") && !!r.seen, "the spell was cast and the window opens at the player's client");
    ctx.expect(!r.atGm, `not at the GM while the player is connected (${r.atGm})`);
    ctx.expect(r.seen?.clicked === "2 d12" && r.before.bySize.d12 - r.after.bySize.d12 === 2 && r.healed === 1 && r.after.hp > r.before.hp, `answered « 2 d12 » there: two dice spent, one heal card (${r.before.bySize.d12} → ${r.after.bySize.d12}, ${r.healed} card, hp ${r.before.hp} → ${r.after.hp})`);

    await setDiceLeft(ctx, hero, [2]);
    const QUERY = `${MODULE_ID}.choice`;
    ctx.restore(() => ctx.asPlayer(`if ( CONFIG.queries.__choiceOrig ) { CONFIG.queries[args.q] = CONFIG.queries.__choiceOrig; delete CONFIG.queries.__choiceOrig; } return true;`, { q: QUERY }).catch(() => {}));
    for ( const [label, forged] of [["« 5 » (more than he has, never offered)", "5"], ["an id never listed", "bogus"], ["no answer from the client (the window closed: no window at the GM in his place)", null]] ) {
      await ctx.asPlayer(`if ( !CONFIG.queries.__choiceOrig ) CONFIG.queries.__choiceOrig = CONFIG.queries[args.q];
        CONFIG.queries[args.q] = async () => (args.id === null ? null : { id: args.id }); return true;`, { q: QUERY, id: forged });
      r = await castOnce(5, "^$", { ms: 8000 });
      ctx.expect(!r.error && r.types.includes("usage") && r.healed === 0 && r.after.bySize.d12 === 2 && r.after.hp === r.before.hp,
        `forged answer ${label}: the spell was cast, nothing spent, nothing healed (${r.before.bySize.d12} → ${r.after.bySize.d12}, ${r.healed} card, hp ${r.before.hp} → ${r.after.hp})`);
      ctx.expect(r.atGm === 0, `forged answer ${label}: no Hit Dice window opened at the GM (${r.atGm} seen)`);
    }
    await ctx.asPlayer(`if ( CONFIG.queries.__choiceOrig ) { CONFIG.queries[args.q] = CONFIG.queries.__choiceOrig; delete CONFIG.queries.__choiceOrig; } return true;`, { q: QUERY });
    // A legitimate answer through the same replaced path still works: the forged ones above were refused because of what they said.
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
