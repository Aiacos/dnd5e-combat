/**
 * Review of #485 (eleven magic items of the Dungeon Master's Guide 2024), on the GM's side, each with its contrary. Arène de test: Guerrier,
 * Magicien, Bandit, Zombi (an Undead); a Wolf cast for Wave.
 */
import { answering, setUp, part, pause, rollsSince, DMG, PHB, MODULE_ID } from "../lib/aiacos-review.mjs";
import { setSlots } from "../lib/arcana.mjs";

export default {
  name: "review #485 — eleven magic items of the Dungeon Master's Guide, on the GM's side",

  async run(ctx) {
    const beasts = await ctx.cast({ Loup: "mmWolf0000000000" }, { near: "Zombi" });
    const k = await setUp(ctx, ["Guerrier", "Magicien", "Bandit", "Zombi"]);
    if ( !k ) return;
    const [fighter, mage, bandit, zombi] = k.tokens;
    const wolf = beasts.Loup;
    const rect = await k.gm(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const at = (t, c, r) => k.put(t, rect.x + (c * k.grid), rect.y + (r * k.grid));
    const setType = (t, v) => k.gm(`await canvas.scene.tokens.get(args.id).actor.update({ "system.details.type.value": args.v }); return true;`, { id: t.id, v });
    const issues = (t, itemId, activityId, activityType) => ctx.engine("issues", { tokenId: t.id, itemId, activityId, activityType });
    const uses = (t, i) => k.gm(`const it = canvas.scene.tokens.get(args.t).actor.items.get(args.i); return it ? { spent: it.system.uses.spent, value: it.system.uses.value } : null;`, { t: t.id, i });
    await at(fighter, 14, 24); await at(bandit, 15, 24); await at(zombi, 14, 25); await at(mage, 10, 24); if ( wolf ) await at(wolf, 10, 26);
    await ctx.setHp(bandit, 200).catch(() => {}); await ctx.setHp(zombi, 200).catch(() => {});

    await part(ctx, "Axe of the Dwarvish Lords", async () => {
      const axe = await k.lend(fighter, DMG("dmgAxeOfTheDwarv"), { ready: true });
      const hit = async activity => {
        for ( let i = 0; i < 3; i++ ) {
          const since = await ctx.lastMessageId();
          await k.rig(15, 15);
          const u = await k.use(fighter, axe, activity, [bandit]);
          await k.unrig();
          if ( u.r?.targets?.[0]?.hit !== false ) return { rolls: await rollsSince(ctx, since), e: u.error, r: u.r?.step ?? u.r?.unsettled };
        }
        return { rolls: [] };
      };
      const force = r => r.rolls.filter(x => (x.d === "force") || /force/i.test(x.f)).map(x => x.f);
      const dice = r => force(r).join(" + ").match(/(\d*)d8/g)?.reduce((n, d) => n + (parseInt(d) || 1), 0) ?? 0;
      const human = await hit("DNPpfjzR43pxDMD0");
      await setType(bandit, "giant");
      ctx.restore(() => setType(bandit, "humanoid"));
      const giant = await hit("DNPpfjzR43pxDMD0");
      const melee = await hit("JFLG2W85cRg9lvcU");
      await setType(bandit, "humanoid");
      ctx.log(JSON.stringify({ human, giant, melee }));
      ctx.expect(dice(human) === 1, `thrown at a Humanoid: 1d8 force (${force(human).join(", ")})`);
      ctx.expect(dice(giant) === 2, `thrown at a Giant: 2d8 force (${force(giant).join(", ")})`);
      ctx.expect(melee.rolls.length && (dice(melee) === 0), `in melee against the Giant: none (${force(melee).join(", ") || "none"})`);
    });

    await part(ctx, "Book of Exalted Deeds", async () => {
      const book = await k.lend(fighter, DMG("dmgBookOfExalted"), { ready: true });
      const light = async () => { const l = await ctx.engine("tokenLight", { tokenId: fighter.id }); return { bright: l?.bright ?? 0, dim: l?.dim ?? 0 }; };
      const claw = await k.gm(`const w = t => canvas.scene.tokens.get(t).actor.items.find(i => (i.type === "weapon") && i.system.activities.some(a => a.type === "attack"))?.id; return { zombi: w(args.z), bandit: w(args.b) };`, { z: zombi.id, b: bandit.id });
      const dis = async (t, id) => (await ctx.engine("attackReasons", { attackerId: t.id, targetId: fighter.id, itemId: id })).disadvantage;
      const l0 = await light(), d0 = await dis(zombi, claw.zombi);
      const u = await k.use(fighter, book, "Af6i1srjXGNdzkGK", [fighter]);
      await pause(1500);
      const l1 = await light(), near = await dis(zombi, claw.zombi), human = await dis(bandit, claw.bandit);
      await at(zombi, 14, 27);
      const far = await dis(zombi, claw.zombi);
      await at(zombi, 14, 25);
      ctx.log(JSON.stringify({ l0, l1, d0, near, human, far, e: u.error }));
      ctx.expect(!l0.bright && !l0.dim, "the book carried, the halo not manifested: no light");
      ctx.expect((l1.bright === 10) && (l1.dim === 20), `the halo: 10 ft bright, 10 more dim (${l1.bright}/${l1.dim})`);
      ctx.expect(near.length > d0.length, `an Undead within 10 ft: Disadvantage (${near.join(", ")})`);
      ctx.expect(human.length === 0, `a Humanoid: none (${human.join(", ") || "none"})`);
      ctx.expect(far.length === d0.length, `the Undead 15 ft away: none (${far.join(", ") || "none"})`);
    });

    await part(ctx, "Book of Vile Darkness", async () => {
      const book = await k.lend(mage, DMG("dmgBookOfVileDar"), { ready: true });
      await at(mage, 13, 24);
      const say = async t => { const h = await ctx.hp(t); const u = await k.use(mage, book, "QCNkGQX4lTt0Dfi3", [t]); if ( u.usageMessageId ) await ctx.engine("rollCard", { messageId: u.usageMessageId }).catch(() => {}); await pause(3000); return { lost: h - (await ctx.hp(t)), r: u.r?.step ?? u.r?.unsettled, e: u.error }; };
      const human = await say(bandit), undead = await say(zombi);
      ctx.log(JSON.stringify({ human, undead }));
      ctx.expect(human.lost > 0, `the speech hurts a Humanoid (${human.lost})`);
      ctx.expect(undead.lost === 0, `not an Undead (${undead.lost})`);
      await at(mage, 10, 24);
    });

    await part(ctx, "Dark Shard Amulet", async () => {
      const amulet = await k.lend(mage, DMG("dmgDarkShardAmul"), { ready: true });
      await k.gm(`await canvas.scene.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": 1 }); return true;`, { t: mage.id, i: amulet });
      const spent = await uses(mage, amulet);
      await ctx.engine("longRest", { tokenId: mage.id });
      await pause(1500);
      const rested = await uses(mage, amulet);
      ctx.expect((spent?.value === 0) && (rested?.value === 1), `the attempt comes back on a Long Rest (${spent?.value} → ${rested?.value})`);
    });

    await part(ctx, "Potion of Fire Breath", async () => {
      const potion = await k.lend(fighter, DMG("dmgPotionOfFireB"));
      const BREATH = "tDobVPzjRHCozb5g";
      const before = await issues(fighter, potion, BREATH, "save");
      const u = await k.use(fighter, potion, "vnfADTiSU1nsTJSe", [fighter], { consume: true });
      const still = await uses(fighter, potion);
      const after = still ? await issues(fighter, potion, BREATH, "save") : ["the potion is gone from the sheet"];
      ctx.log(JSON.stringify({ before, still, after, e: u.error }));
      ctx.expect(before.length > 0, `not drunk: the breath is refused (${before.join(" | ") || "allowed"})`);
      ctx.expect(!after.length, `drunk: allowed (${after.join(" | ") || "no issue"})`);
      const lost = [];
      for ( let i = 0; i < 3; i++ ) { const h = await ctx.hp(bandit); await k.rig(1); await k.use(fighter, potion, BREATH, [bandit], { consume: true }, { wait: 2500 }); lost.push(h - (await ctx.hp(bandit))); }
      const left = await k.gm(`return canvas.scene.tokens.get(args.t).actor.items.get(args.i)?.system.activities.get(args.a).uses.value ?? null;`, { t: fighter.id, i: potion, a: BREATH });
      ctx.expect(lost.every(n => n > 0) && !left, `three breaths, then none left (${lost.join(", ")}; left ${left})`);
    });

    await part(ctx, "Sphere of Annihilation", async () => {
      const sphere = await k.lend(mage, DMG("dmgSphereOfAnnih"), { ready: true });
      // Low dice: 8 damage on 3 Hit Points, far from the massive damage that kills outright whatever the item.
      const errors = async () => (await ctx.clientErrors()).length;
      const down = async activity => {
        const before = await errors();
        await ctx.setHp(fighter, 3);
        await k.rig(1, ...Array(8).fill(1));
        const u = await k.use(mage, sphere, activity, [fighter]);
        // The forced dice end after 20 s: forced again for a card rolled by hand.
        if ( u.usageMessageId && ((await ctx.hp(fighter)) > 0) ) await k.rig(...Array(8).fill(1));
        if ( u.usageMessageId && ((await ctx.hp(fighter)) > 0) ) await ctx.engine("rollCard", { messageId: u.usageMessageId }).catch(() => {});
        await pause(4000);
        await k.unrig();
        const s = await k.gm(`const a = canvas.scene.tokens.get(args.t).actor; return { hp: a.system.attributes.hp.value, statuses: [...a.statuses], failures: a.system.attributes.death?.failure ?? null };`, { t: fighter.id });
        const max = await k.gm(`const a = canvas.scene.tokens.get(args.t).actor; await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max, "system.attributes.death.failure": 0 }); await new Promise(r => setTimeout(r, 2500));
          for ( const s of ["dead", "unconscious", "prone"] ) if ( a.statuses.has(s) ) { try { await a.toggleStatusEffect(s, { active: false }); } catch(err) { /* the engine took it off first */ } }
          return [...a.statuses];`, { t: fighter.id });
        await pause(1500);
        return { ...s, left: max, e: u.error, errors: (await errors()) - before };
      };
      const save = await down("eA2EcW8p6IoxeM4n");
      const touch = await down("zDwHatTZuDTnAu17");
      ctx.log(JSON.stringify({ save, touch }));
      ctx.expect((save.hp === 0) && save.statuses.includes("dead"), `the save failed, 0 Hit Points: dead at once (${save.statuses.join(",")})`);
      ctx.expect((touch.hp === 0) && !touch.statuses.includes("dead"), `the other activity (contrary): dying, not dead (${touch.statuses.join(",")})`);
    });

    await part(ctx, "Thunderous Greatclub", async () => {
      const club = await k.lend(fighter, DMG("dmgThunderousGre"), { ready: true });
      const bless = await k.lend(mage, PHB("spells", "phbsplBless00000"), { system: { method: "atwill" } });
      const conc = () => k.gm(`return [...(canvas.scene.tokens.get(args.t).actor.concentration?.effects ?? [])].length;`, { t: mage.id });
      await k.use(mage, bless, null, [mage], {}, { wait: 2500 });
      const c0 = await conc();
      const quake = async face => { await k.rig(face); const u = await k.use(fighter, club, "yLcHX3mcjhGVnbPj", [mage], {}, { wait: 3000 }); await k.unrig(); return { n: await conc(), e: u.error }; };
      const made = await quake(20), failed = await quake(1);
      ctx.log(JSON.stringify({ c0, made, failed }));
      ctx.expect((c0 === 1) && (made.n === 1), `save made: the concentration holds (${c0} → ${made.n})`);
      ctx.expect(failed.n === 0, `save failed: it ends (${failed.n})`);
      await k.gm(`await canvas.scene.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: fighter.id, i: club });
    });

    await part(ctx, "Tome of the Stilled Tongue", async () => {
      const tome = await k.lend(mage, DMG("dmgTomeOfTheStil"), { ready: true });
      const spell = await k.lend(mage, PHB("spells", "phbsplMagicMissi"));
      await setSlots(ctx, mage, { spell1: 2 });
      const slots = () => k.gm(`return canvas.scene.tokens.get(args.t).actor.system.spells.spell1.value;`, { t: mage.id });
      const u = await k.use(mage, tome, "0rgdvjQJsCN1p2Fa", [], { consume: true });
      const held = await k.gm(`return canvas.scene.tokens.get(args.t).actor.getFlag("${MODULE_ID}", "freeCast") ?? null;`, { t: mage.id });
      const s0 = await slots();
      await k.use(mage, spell, null, [bandit], { consume: true });
      const s1 = await slots();
      await k.use(mage, spell, null, [bandit], { consume: true });
      const s2 = await slots();
      ctx.log(JSON.stringify({ held, s: [s0, s1, s2], uses: await uses(mage, tome), e: u.error }));
      ctx.expect((s0 === 2) && (s1 === 2), `after the tome, the next spell takes no slot (${s0} → ${s1})`);
      ctx.expect(s2 === 1, `the one after does (${s1} → ${s2})`);
      ctx.expect((await uses(mage, tome))?.value === 0, "the tome's daily use is spent");
    });

    await part(ctx, "Wave", async () => {
      if ( !ctx.expect(!!wolf, "a Wolf on the scene") ) return;
      const wave = await k.lend(fighter, DMG("dmgWave000000000"), { ready: true });
      const has = () => k.gm(`return canvas.scene.tokens.get(args.t).actor.statuses.has("charmed");`, { t: wolf.id });
      await at(wolf, 15, 25);
      const spell = await k.gm(`const it = canvas.scene.tokens.get(args.t).actor.items.get(args.i); const a = it.system.activities.get("YtGNeczELIMudLQB"); return { type: a?.type, cached: a?.cachedSpell?.id ?? null };`, { t: fighter.id, i: wave });
      ctx.log(`Wave: ${JSON.stringify(spell)}`);
      const command = async () => {
        await k.rig(1, 1);
        const u = spell.cached ? await k.use(fighter, spell.cached, null, [wolf], {}, { wait: 3500 }) : await k.use(fighter, wave, "YtGNeczELIMudLQB", [wolf], {}, { wait: 3500 });
        await k.unrig();
        return { charmed: await has(), e: u.error, r: u.r?.targets?.map(t => ({ n: t.name, reason: t.reason ?? t.unaffected ?? null })) };
      };
      const land = await command();
      await k.gm(`await canvas.scene.tokens.get(args.t).actor.update({ "system.attributes.movement.swim": 30 }); return true;`, { t: wolf.id });
      const swim = await command();
      ctx.log(JSON.stringify({ land, swim }));
      ctx.expect(!land.charmed, "Dominate Beast on a Wolf that does not swim: unaffected");
      ctx.expect(swim.charmed, "given a Swim Speed: Charmed on the failed save");
    });

    // In combat: Sword of Answering, the Whip.
    await k.gm(`const a = canvas.scene.tokens.get(args.t).actor; if ( a.concentration?.effects?.size ) await a.endConcentration(); return true;`, { t: fighter.id });
    await ctx.setHp(bandit, 200);
    if ( ctx.expect(await k.fight([bandit, fighter, mage, zombi]), "combat: the Bandit's turn") ) {
      await part(ctx, "Sword of Answering", async () => {
        const sword = await k.lend(fighter, DMG("dmgSwordOfAnswer"), { ready: true });
        const blade = await k.gm(`return canvas.scene.tokens.get(args.t).actor.items.find(i => (i.type === "weapon") && i.system.activities.some(a => a.type === "attack"))?.id;`, { t: bandit.id });
        const struck = async () => {
          const since = await ctx.lastMessageId();
          await k.rig(19, 10, 10);
          await k.use(bandit, blade, null, [fighter], { usageConfig: { [MODULE_ID]: { autoReact: "first", cost: "free" } } }, { wait: 6000 });
          await k.unrig();
          const attacks = await rollsSince(ctx, since, ["attack"]);
          return attacks.filter(a => a.by !== "Bandit");
        };
        const why = await ctx.engine("attackReasons", { attackerId: fighter.id, targetId: bandit.id, itemId: sword }).catch(e => ({ error: e.message }));
        ctx.log(`the Guerrier's attack on the Bandit, before: ${JSON.stringify({ why, fighter: await k.statuses(fighter), bandit: await k.statuses(bandit) })}`);
        const near = await struck();
        ctx.log(`Sword: ${JSON.stringify(near)}, reaction left ${(await k.budget(fighter))?.reaction}`);
        const notes = async () => k.gm(`const m = game.messages.contents.filter(m => (m.type === "attack") || m.rolls?.some(r => r.dice?.[0]?.faces === 20)).slice(-2);
          return { rolls: m.map(x => ({ by: x.alias, flags: x.flags?.["${MODULE_ID}"], act: x.system?.activity?.uuid ?? x.flags?.dnd5e?.activity, opt: { a: x.rolls[0]?.options?.advantage, d: x.rolls[0]?.options?.disadvantage } })),
            effects: canvas.scene.tokens.get(args.f).actor.effects.map(e => e.name), items: canvas.scene.tokens.get(args.f).actor.items.filter(i => i.system.activities?.some?.(a => a.activation?.type === "reaction")).map(i => i.name) };`, { f: fighter.id });
        ctx.log(`what the roll holds: ${JSON.stringify(await notes()).slice(0, 850)}`);
        ctx.expect(near.length === 1, `the Bandit hurts the Guerrier from 5 ft: one answering attack (${near.length})`);
        // The Advantage is judged below, on a question answered by hand: with the test-only automatic reaction the roll carries no modifier.
        const again = await struck();
        ctx.expect(!again.length, `the Reaction spent: no second one (${again.length})`);
        await k.gm(`for ( const c of game.combats.get(args.c)?.combatants ?? [] ) await c.unsetFlag("${MODULE_ID}", "turn"); return true;`, { c: ctx.ownCombat });
        const since = await ctx.lastMessageId();
        await k.rig(19, 10, 10);
        const a = await answering(ctx, () => k.use(bandit, blade, null, [fighter], { usageConfig: { [MODULE_ID]: { autoReact: "ask", cost: "free" } } }, { wait: 6000 }), /Answering/i, /Answering/i, 15000);
        await k.unrig();
        const asked = (await rollsSince(ctx, since, ["attack"])).filter(x => x.by !== "Bandit");
        ctx.log(`asked at the GM: ${JSON.stringify({ seen: a.seen?.buttons, asked, notes: await notes() }).slice(0, 850)}`);
        ctx.expect(!!a.seen && (asked.length === 1) && /2d20(kh|adv)/.test(asked[0].f), `asked, accepted by hand: with Advantage (${asked[0]?.f ?? "none"})`);
        await k.gm(`await canvas.scene.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: fighter.id, i: sword });
      });

      await part(ctx, "Quaal's Feather Token (Whip)", async () => {
        const token = await k.lend(mage, DMG("dmgWhipQuaalsFea"));
        if ( !ctx.expect(await k.turnOf(mage), "the Magicien's turn") ) return;
        const p = await ctx.position(mage);
        const s = await ctx.engine("summonAt", { tokenId: mage.id, itemId: token, x: p.x + k.grid, y: p.y });
        await pause(2500);
        const whip = s?.tokens?.[0];
        if ( !ctx.expect(!!whip, "the whip is placed") ) return;
        // The token disappears once thrown.
        await k.gm(`await canvas.scene.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: mage.id, i: token });
        const lash = await k.gm(`return canvas.scene.tokens.get(args.t).actor.items.find(i => i.system.activities?.get("iL6QjXlETX8qZnV3"))?.id ?? null;`, { t: whip.id });
        await at(bandit, 13, 24);
        const b0 = (await k.budget(mage))?.bonus;
        await k.rig(15);
        await k.use(whip, lash, "iL6QjXlETX8qZnV3", [bandit]);
        const b1 = (await k.budget(mage))?.bonus;
        ctx.expect((b0 === 1) && (b1 === 0), `its attack takes the Magicien's Bonus Action, the thrown token gone from the sheet (${b0} → ${b1})`);
        await k.turnOf(bandit);
        if ( !ctx.expect(await k.turnOf(mage), "round 2: the Magicien's turn, the whip's skipped") ) return;
        const w0 = await ctx.position(whip);
        await ctx.engine("move", { tokenId: whip.id, point: { x: w0.x + (0.5 * k.grid), y: w0.y - (3.5 * k.grid) } }).catch(e => ctx.log(e.message));
        await pause(1500);
        const w1 = await ctx.position(whip);
        ctx.expect((Math.round((w0.y - w1.y) / k.grid) === 4) && ((await k.budget(mage))?.bonus === 0), `a 20 ft move pays the Bonus Action (${((w0.y - w1.y) / k.grid) * 5} ft)`);
        ctx.expect(!(await issues(whip, lash, "iL6QjXlETX8qZnV3", "attack")).length, "then its attack is free");
        await ctx.call("set-status", { tokenId: mage.id, statusId: "incapacitated", active: true });
        await pause(3000);
        ctx.expect(!(await ctx.liveTokens()).some(t => t.id === whip.id), "the Magicien Incapacitated: the whip goes");
        await ctx.call("set-status", { tokenId: mage.id, statusId: "incapacitated", active: false });
      });
    }
    await k.noErrors();
  }
};
