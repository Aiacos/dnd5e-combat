/**
 * Review of #478 (Ravenloft creatures), the Multiattack plans: for each creature, the plan opened, one attack, the swap accepted in the
 * plan, one attack too many refused. Then the summon of the Priest of Osybus. Temporary scene, each creature fights the same Hill Giant.
 */
import { openStage, pause, RHW, MM } from "../lib/creature-stage.mjs";

const MODULE_ID = "dnd5e-combat";
const NO_ACTION = /already used your action|noAction/i;
/** creature -> its Multiattack, the attack repeated, how many, the names the swap may take (read on the sheet). */
const PLANS = {
  Strahd: { id: "rhwStrahdvonZaro", multi: "0cJitouE00FEAWbI", attack: /^death strike/i, n: 2, swap: /^bite/i },
  Loup: { id: "rhwLoupGarou0000", multi: "XpPJ4obwe52rHsYZ", attack: /^(rend|longsword)/i, n: 2, swap: /^bite/i },
  Harkon: { id: "rhwHarkonLukas00", multi: "LcP8nktwp4EpulIE", attack: /^swipe/i, n: 2, swap: /^bite/i },
  Saidra: { id: "rhwSaidradHonair", multi: "Ok0SNjp30aj3jYkx", attack: /^necrotic burst/i, n: 3, swap: null },
  Cthulhu: { id: "rhwCthulhu000000", multi: "em0NMq8buG87RC0X", attack: /^eldritch claw/i, n: 3, swap: /^tentacle/i },
  Wereraven: { id: "rhwWereraven0000", multi: "JV3DiFVJj4ql67F9", attack: /^scratch/i, n: 2, swap: /^beak/i },
  Mind: { id: "rhwFireInquisito", multi: "bGAsFeY64xKifqZq", attack: /^silvered longsword/i, n: 3, swap: /^hold monster/i }
};

export default {
  name: "review 478 — Ravenloft creatures: Multiattack plans and their swaps, the summoned shadow",

  async run(ctx) {
    const cast = { Giant: { uuid: MM("mmHillGiant00000"), at: [20, 20], disposition: 1 }, Priest: { uuid: RHW("rhwPriestofOsybu"), at: [4, 4] } };
    Object.entries(PLANS).forEach(([n, p], i) => { cast[n] = { uuid: RHW(p.id), at: [4 + (6 * i), 30] }; });
    const s = await openStage(ctx, cast);
    if ( !s ) return;
    await s.force("Giant", 60);

    const spentOn = async id => {
      for ( const until = Date.now() + 6000; id && (Date.now() < until); await pause(400) ) {
        const m = (await ctx.call("list-chat-messages", { limit: 30, flagScope: MODULE_ID })).messages?.find(x => x.id === id);
        const spent = m?.flags?.[MODULE_ID]?.spent ?? m?.flags?.spent;
        if ( spent ) return spent;
      }
      return null;
    };
    for ( const [name, plan] of Object.entries(PLANS) ) {
      const t = s.token(name);
      const [, y] = [0, 20];
      await s.place(name, [17, y]);
      const items = await s.gm(`return canvas.scene.tokens.get(args.t).actor.items.map(i => ({ id: i.id, name: i.flags?.babele?.originalName ?? i.name, type: i.system.activities?.contents?.[0]?.type }));`, { t: t.id });
      const find = re => items.find(i => re.test(i.name));
      const attack = find(plan.attack), swap = plan.swap ? find(plan.swap) : null;
      if ( !ctx.expect(!!attack && (!plan.swap || !!swap), `${name}: its items (${attack?.name}; ${swap?.name ?? "no swap played"})`) ) continue;
      const combat = await s.fight([name, "Giant"]);
      if ( combat ) {
        const play = async (item, type) => {
          await s.clean("Giant", 900);
          const used = await ctx.use({ tokenId: t.id, itemId: item, activityType: type, targetTokenIds: [s.token("Giant").id] }).catch(err => { ctx.log(err.message); return null; });
          if ( !used?.usageMessageId ) return null;
          await ctx.settle(used.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
          return spentOn(used.usageMessageId);
        };
        const issues = async (item, type) => JSON.stringify(await ctx.engine("issues", { tokenId: t.id, itemId: item, activityType: type }).catch(err => ({ error: err.message })));
        const opened = await play(plan.multi, "utility");
        ctx.expect(!!opened?.after?.multi, `${name}: the plan opens (${JSON.stringify(opened?.after?.attacks ?? null)})`);
        const first = await play(attack.id, "attack");
        ctx.expect(first?.after?.multi?.used?.length === 1, `${name}: ${attack.name}, 1 use of the plan (${first?.after?.multi?.used?.length})`);
        let done = 1;
        if ( swap ) {
          const said = await issues(swap.id, swap.type);
          ctx.expect(!NO_ACTION.test(said), `${name}: ${swap.name} in place of an attack is allowed (${said.slice(0, 160)})`);
          if ( swap.type === "attack" ) {
            const swapped = await play(swap.id, "attack");
            ctx.expect(swapped?.after?.multi?.used?.length === 2, `${name}: ${swap.name}, 2 uses of the plan (${swapped?.after?.multi?.used?.length})`);
            const again = await issues(swap.id, swap.type);
            ctx.expect(NO_ACTION.test(again), `${name}: a second ${swap.name} is refused (${again.slice(0, 160)})`);
            done = 2;
          }
        }
        for ( ; done < plan.n; done++ ) await play(attack.id, "attack");
        const beyond = await issues(attack.id, "attack");
        ctx.expect(NO_ACTION.test(beyond), `${name}: an attack beyond the ${plan.n} is refused (${beyond.slice(0, 160)})`);
      }
      await ctx.endCombat();
      await s.place(name, [4 + (6 * Object.keys(PLANS).indexOf(name)), 30]);
    }

    // Soul Tattoo: one shadow, right after the priest, gone with the next one.
    await s.place("Priest", [20, 14]);
    if ( await s.fight(["Priest", "Giant"]) ) {
      const count = () => s.gm(`const c = game.combats.get(args.c); return { tokens: canvas.scene.tokens.filter(t => !args.known.includes(t.id)).map(t => t.id),
        order: c.turns.map(x => x.tokenId) };`, { c: ctx.ownCombat, known: Object.values(s.built.tokens) });
      // The placement click is not played: the tokens are created by dnd5e with a position given, and its own hook tells the engine.
      const call = async () => { ctx.log(JSON.stringify(await s.gm(`
        const a = canvas.scene.tokens.get(args.t).actor.items.get("KKQ4hk8IPs4riPb0").system.activities.getByType("summon")[0];
        a.getPlacement = async () => [{ x: 2100, y: 1500, elevation: 0, rotation: 0 }];
        try { return ((await a.placeSummons({ profile: a.profiles[0]._id })) ?? []).map(t => t.name); } catch(err) { return err.message; } finally { delete a.getPlacement; }`, { t: s.token("Priest").id }))); await pause(4000); };
      await call();
      const one = await count();
      ctx.expect((one?.tokens.length === 1) && (one.order.indexOf(one.tokens[0]) === (one.order.indexOf(s.token("Priest").id) + 1)), `Soul Tattoo: one shadow, right after the priest (${JSON.stringify(one)})`);
      if ( one?.tokens.length ) {
        await call();
        const two = await count();
        ctx.expect((two?.tokens.length === 1) && (two.tokens[0] !== one.tokens[0]), `Soul Tattoo: a new shadow replaces the first (${JSON.stringify(two?.tokens)})`);
      }
    }
    await ctx.endCombat();
    await s.done();
  }
};
