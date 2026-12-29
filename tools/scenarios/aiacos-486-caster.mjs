/**
 * Review of #486 (Player's Handbook 2024, second lot): Tandem Footwork, Tides of Chaos (the Advantage, the use given back)
 * and Expert Divination (which slot comes back), on the GM's side. Arène de test: Guerrier, Magicien, Bandit, Zombi.
 */
import { setUp, part, pause, rollsSince, PHB, MODULE_ID } from "../lib/aiacos-review.mjs";

const C = id => PHB("classes", id), SP = id => PHB("spells", id);

export default {
  name: "review #486 — Player's Handbook, second lot: Tandem Footwork, Tides of Chaos, Expert Divination",

  async run(ctx) {
    const k = await setUp(ctx, ["Guerrier", "Magicien", "Bandit", "Zombi"], { settings: { reactionPrompts: "ask" } });
    if ( !k ) return;
    const [fighter, mage, bandit] = k.tokens;
    await ctx.setHp(bandit, 300);
    const value = (t, i) => k.gm(`return canvas.scene.tokens.get(args.t).actor.items.get(args.i)?.system.uses.value ?? null;`, { t: t.id, i });
    const drop = (t, ...ids) => k.gm(`const a = canvas.scene.tokens.get(args.t).actor; await a.deleteEmbeddedDocuments("Item", args.ids.filter(i => a.items.get(i))); return true;`, { t: t.id, ids });
    const slots = () => k.gm(`const s = canvas.scene.tokens.get(args.t).actor.system.spells; return [1,2,3].map(n => s["spell" + n].value);`, { t: mage.id });
    const reset = () => k.gm(`const a = canvas.scene.tokens.get(args.t).actor; if ( a.concentration?.effects?.size ) await a.endConcentration();
      const u = {}; for ( const n of [1, 2, 3] ) { u["system.spells.spell" + n + ".override"] = 3; u["system.spells.spell" + n + ".value"] = 1; } await a.update(u); return true;`, { t: mage.id });
    /** The spell as from the sheet, its slot named and paid; not waited for. */
    const cast = (item, target, { slot=null, autoReact="ask", activity=null, spend=true }={}) => k.gm(`const l = canvas.scene.tokens.get(args.t).actor.items.get(args.i).system.activities, a = args.a ? l.get(args.a) : l.contents[0];
      canvas.tokens.setTargets(args.on ? [args.on] : []);
      a.use({ ...(args.spend ? {} : { consume: { spellSlot: false } }), ...(args.slot ? { spell: { slot: args.slot } } : {}), "${MODULE_ID}": { confirmed: true, cost: "free", autoReact: args.auto } }, { configure: false }).catch(err => console.warn(err));
      return { method: a.item.system.method, slotted: a.requiresSpellSlot, spends: a.consumption?.spellSlot };`, { t: mage.id, i: item, on: target?.id ?? null, slot, auto: autoReact, a: activity, spend });
    /** Answers yes to the first window whose text matches, and gives it. */
    const answer = async (re, known, ms, each=async () => {}) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        await each();
        for ( const w of (await ctx.call("list-dialogs", { waitMs: 500, details: true, excludeIds: [...known] }).catch(() => null))?.windows ?? [] ) {
          known.add(w.id);
          if ( !re.test(`${w.title} ${w.content ?? w.text ?? ""} ${(w.buttons ?? []).map(b => b.label).join(" ")}`) ) continue;
          const pick = (w.buttons ?? []).find(b => /yes|Tides|Add d/i.test(b.label)) ?? w.buttons?.[0];
          await ctx.call("answer-dialog", { id: w.id, button: pick?.action }).catch(() => {});
          return { title: w.title, text: (w.content ?? w.text ?? "").slice(0, 200), buttons: (w.buttons ?? []).map(b => b.label), picked: pick?.label };
        }
      }
      return null;
    };
    const open = async () => new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));

    await part(ctx, "Tandem Footwork", async () => {
      const ids = [await k.lend(mage, C("phbbrdBard000000"), { system: { levels: 14 } }), await k.lend(mage, C("phbbrdBardicInsp")), await k.lend(mage, C("phbbrdTandemFoot"))];
      await k.gm(`const i = canvas.scene.tokens.get(args.t).actor.items.get(args.i); await i.update({ "system.uses.spent": 0, "system.uses.max": "3" }); return true;`, { t: mage.id, i: ids[1] });
      for ( let round = 1; round <= 3; round++ ) {
        const u0 = await value(mage, ids[1]), known = await open();
        await ctx.startCombat([mage, fighter, bandit]);
        const cid = (await k.state()).combatants.find(c => c.tokenId === mage.id).id;
        const going = ctx.call("roll-initiative", { combatId: ctx.ownCombat, combatantIds: [cid] });
        const seen = await answer(/Tandem/i, known, 14000);
        await going; await pause(3500);
        const u1 = await value(mage, ids[1]);
        ctx.log(JSON.stringify({ round, seen: seen?.text ?? null, uses: [u0, u1], init: (await k.state()).combatants.find(c => c.id === cid).initiative }));
        ctx.expect(!!seen && (u1 === u0 - 1), `combat ${round}: asked on the bard's Initiative, one Bardic Inspiration spent (${u0} → ${u1})`);
        await ctx.endCombat();
      }
      await drop(mage, ...ids);
    });

    await part(ctx, "Tides of Chaos", async () => {
      const tides = await k.lend(mage, C("phbscrTidesOfCha")), ray = await k.lend(mage, SP("phbsplRayofFrost")), missile = await k.lend(mage, SP("phbsplMagicMissi"));
      await reset();
      const shot = async ms => {
        const since = await ctx.lastMessageId(), known = await open();
        await cast(ray, bandit);
        const seen = await answer(/Tides/i, known, ms), t0 = Date.now();
        let rolls = [];
        while ( !rolls.length && (Date.now() - t0 < 25000) ) { await pause(400); rolls = await rollsSince(ctx, since, ["attack"]); }
        return { seen, seconds: Math.round((Date.now() - t0) / 100) / 10, f: rolls[0]?.f, mode: rolls[0]?.mode, uses: await value(mage, tides) };
      };
      const one = await shot(9000), two = await shot(4000);
      await pause(3000);
      await cast(missile, bandit, { slot: "spell1" });
      await pause(8000);
      const back = await value(mage, tides);
      ctx.log(JSON.stringify({ one, two, back, slots: await slots() }));
      // The Bandit may stand next to the Magicien: the Advantage is read against the same shot made without it.
      ctx.expect(!!one.seen && (one.mode === Math.min(1, two.mode + 1)) && (one.uses === 0), `asked before the roll, accepted: Advantage, the use spent (${one.f} against ${two.f}, ${one.uses}; ${one.seconds} s after the answer)`);
      ctx.expect(!two.seen && (two.uses === 0), `without a use: not asked, no Advantage; a cantrip gives nothing back (${two.f}, ${two.uses})`);
      ctx.expect(back === 1, `a spell cast with a slot gives it back (${back})`);
      await drop(mage, tides);
    });

    await part(ctx, "Expert Divination", async () => {
      const feature = await k.lend(mage, C("phbwzdExpertDivi")), thoughts = await k.lend(mage, SP("phbsplDetectThou"));
      const run = async (level, spend=true) => {
        await reset();
        const line = [await slots()], known = await open();
        const facts = await cast(thoughts, mage, { slot: `spell${level}`, activity: "cNjNJvq5tlzmAjzM", spend });
        const follow = async () => { const now = await slots(); if ( String(now) !== String(line.at(-1)) ) line.push(now); };
        const seen = await answer(/Expert Divination/i, known, 9000, follow);
        for ( let i = 0; i < 8; i++ ) { await pause(400); await follow(); }
        return { line, seen, facts };
      };
      const two = await run(2), three = await run(3), free = await run(2, false);
      ctx.log(JSON.stringify({ two, three, free }));
      ctx.expect(!!two.seen, "a Divination spell from a level 2 slot: the regain is offered");
      ctx.expect(String(two.line.at(-1)) === "2,0,1", `a level 2 slot spent, one level 1 slot back (${two.line.join(" → ")})`);
      ctx.expect((three.line.at(-1)[2] === 0) && ((three.line.at(-1)[0] + three.line.at(-1)[1]) === 3), `a level 3 slot spent, one lower slot back (${three.line.join(" → ")})`);
      ctx.expect(!free.seen, `no slot spent by the cast: nothing offered (${free.line.join(" → ")})`);
      await reset();
      await drop(mage, feature, thoughts);
    });

    await k.noErrors();
  }
};
