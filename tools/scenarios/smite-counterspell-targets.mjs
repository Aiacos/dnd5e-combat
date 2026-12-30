/**
 * §125 across a reaction played on the attacker's own client (the GM running both sides): the Paladin strikes the Bandit as on a click, picks
 * Divine Smite, the Bandit counters it. Counterspell takes the GM's targets (the Paladin), then the Bandit is put back
 * (adapter/characters/smite.mjs): still the attack's, not a target set by hand. Launched right then, from the sheet, the Paladin's javelin
 * must not take the Bandit. The attack itself goes on to its end.
 */
import { setSlots } from "../lib/arcana.mjs";
import { script, MODULE_ID, pause, keep, setActor, setCounterDc, lendCounterspell, freshFight, readState, answerWindows, knownWindows, cardsSince } from "../lib/smite-counter.mjs";

const DIVINE = /(Divine Smite|Châtiment divin).*(level|niveau) 1/i;

export default {
  name: "a smite countered on the same client: the attack's target put back is not taken by another action",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Paladin", "Bandit"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Paladin, Bandit required: not applicable"); return; }
    const pal = await ctx.token("Paladin");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const home = await keep(ctx, pal);
    await keep(ctx, bandit);
    const divine = await ctx.itemId(pal.id, "divine-smite");
    const spent = (await readState(ctx, pal, bandit, divine)).spent;
    const setSpent = n => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": args.n }); return true;`, { t: pal.id, i: divine, n });
    ctx.restore(() => setSpent(spent));
    await setCounterDc(ctx, bandit, await lendCounterspell(ctx, bandit), 60);
    await ctx.call("move-token", { tokenId: bandit.id, x: home.x + grid, y: home.y });
    const off = () => script(ctx, `if ( window.dasSmite ) Hooks.off("targetToken", window.dasSmite.hook); delete window.dasSmite;
      for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
      const { stopTargeting } = await import("/modules/${MODULE_ID}/scripts/ui/pointer.mjs"); stopTargeting(); return true;`);
    ctx.restore(off);

    let seen = null, cards = null, resolution = null;
    for ( let n = 0; (n < 6) && !seen?.other; n++ ) {
      await off();
      await setSpent(1);
      await setSlots(ctx, pal, { spell1: 3, spell2: 0 });
      await setActor(ctx, bandit, { "system.attributes.hp.max": 300, "system.attributes.hp.value": 300, "system.attributes.ac.calc": "flat", "system.attributes.ac.flat": 1 });
      await freshFight(ctx, [pal, bandit]);
      const since = await ctx.lastMessageId();
      const known = await knownWindows(ctx);
      // The javelin leaves as soon as the Bandit is put back: in the same `setTargets`, one tick later.
      await script(ctx, `const [P, B] = [args.p, args.b].map(id => canvas.scene.tokens.get(id));
        const javelin = P.actor.items.find(i => i.system.identifier === "javelin").system.activities.find(a => a.type === "attack");
        const state = window.dasSmite = { events: [], other: null };
        state.hook = Hooks.on("targetToken", (user, token, on) => {
          if ( !user.isSelf ) return;
          state.events.push((on ? "+" : "-") + token.name);
          if ( !on || (token.id !== B.id) || !state.events.includes("+" + P.name) || state.other ) return;
          state.other = { pending: true };
          setTimeout(async () => {
            const before = [...game.user.targets].map(t => t.name);
            const used = await javelin.use({ consume: false, subsequentActions: false }, { configure: false }, {});
            state.other = { before, used: !!used, targets: [...game.user.targets].map(t => t.name) };
          }, 0);
        });
        const { engage } = await import("/modules/${MODULE_ID}/scripts/runtime/engine/actions.mjs");
        engage(P, B, P.actor.items.find(i => i.system.identifier === "longsword").system.activities.find(a => a.type === "attack"), { fast: true });
        return true;`, { p: pal.id, b: bandit.id });
      const windows = await answerWindows(ctx, d => {
        const buttons = d.buttons ?? [];
        if ( d.counter ) return buttons.find(b => b.action === "use0");
        return buttons.find(b => DIVINE.test(b.label ?? "")) ?? buttons.find(b => b.action === "none") ?? null;
      }, { known });
      seen = await script(ctx, "const { events, other } = window.dasSmite; return { events, other };");
      const usage = (await ctx.messagesSince(since)).find(m => m.type === "usage");
      resolution = usage ? await ctx.settle(usage.id, { timeoutMs: 45000 }).catch(err => ({ error: err.message })) : { error: "no usage card" };
      cards = await cardsSince(ctx, since);
      ctx.log(`windows ${windows.map(w => `${w.title} [${w.pressed ?? "—"}]`).join(" | ")}; ${JSON.stringify(seen)}; ${resolution.step ?? resolution.error}`);
      await pause(1000);
    }
    if ( !ctx.expect(!!seen?.other, "the smite was chosen, countered, and the Bandit put back (6 attacks at most)") ) return;
    ctx.expect(cards.gate?.dissipated === true, `the smite dissipated (${JSON.stringify(cards.gate)})`);
    ctx.expect(seen.other.before?.join() === bandit.name, `the Bandit is the target again (${seen.other.before})`);
    ctx.expect(!seen.other.used && !seen.other.targets?.length, `§125: the javelin does not take it, its targeting opens (${JSON.stringify(seen.other)})`);
    ctx.expect(!resolution.error, `the attack itself is resolved (${resolution.error ?? resolution.step})`);
  }
};
