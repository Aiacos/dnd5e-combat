/**
 * Written before its fix: after a yes to Tides of Chaos (the attacker's own window before its roll, moment `attacks`) the attack comes about ten
 * seconds later. The attack waits for the resolution of the reaction's usage card (runtime/engine/reactions.mjs, `askAttackReactions`,
 * `settledResolution` with a 10 s limit), and a utility activity that rolls nothing and places nothing never seems to get one.
 * Control: the same shot answered "no" comes at once. Arène de test: Magicien, Bandit.
 */
import { setUp, pause, rollsSince, PHB, MODULE_ID } from "../../lib/aiacos-review.mjs";

export default {
  name: "to fix — Tides of Chaos: the attack follows the answer without a wait",

  async run(ctx) {
    const k = await setUp(ctx, ["Magicien", "Bandit"], { settings: { reactionPrompts: "ask" } });
    if ( !k ) return;
    const [mage, bandit] = k.tokens;
    await ctx.setHp(bandit, 300);
    const tides = await k.lend(mage, PHB("classes", "phbscrTidesOfCha")), ray = await k.lend(mage, PHB("spells", "phbsplRayofFrost"));
    const windows = async (more={}) => (await ctx.call("list-dialogs", { details: true, ...more }).catch(() => null))?.windows ?? [];
    const shot = async want => {
      const since = await ctx.lastMessageId(), known = new Set((await windows()).map(w => w.id));
      await k.gm(`canvas.tokens.setTargets([args.on]);
        canvas.scene.tokens.get(args.t).actor.items.get(args.i).system.activities.contents[0]
          .use({ "${MODULE_ID}": { confirmed: true, cost: "free", autoReact: "ask" } }, { configure: false }).catch(err => console.warn(err));
        return true;`, { t: mage.id, i: ray, on: bandit.id });
      let answered = null;
      for ( const stop = Date.now() + 9000; !answered && (Date.now() < stop); ) {
        for ( const w of await windows({ waitMs: 500, excludeIds: [...known] }) ) {
          known.add(w.id);
          const pick = (w.buttons ?? []).find(b => want.test(b.label));
          if ( !(w.buttons ?? []).some(b => /Tides/i.test(b.label)) || !pick ) continue;
          await ctx.call("answer-dialog", { id: w.id, button: pick.action });
          answered = pick.label;
          break;
        }
      }
      const t0 = Date.now();
      let rolls = [];
      while ( !rolls.length && (Date.now() - t0 < 25000) ) { await pause(300); rolls = await rollsSince(ctx, since, ["attack"]); }
      return { answered, seconds: Math.round((Date.now() - t0) / 100) / 10, f: rolls[0]?.f ?? null };
    };
    const no = await shot(/Do not/i);
    await pause(2500);
    const yes = await shot(/Tides/i);
    const left = await k.gm(`return canvas.scene.tokens.get(args.t).actor.items.get(args.i).system.uses.value;`, { t: mage.id, i: tides });
    ctx.log(JSON.stringify({ no, yes, left }));
    ctx.expect(!!no.answered && !!no.f && (no.seconds < 5), `control, answered no: the attack comes at once (${no.seconds} s)`);
    ctx.expect(!!yes.answered && !!yes.f && (left === 0), `answered yes: the use is spent, the attack is rolled (${yes.f})`);
    ctx.expect(yes.seconds < 5, `and it follows the answer without a wait (${yes.seconds} s)`);
    await k.noErrors();
  }
};
