/**
 * Review of #486, from the player client that owns the Guerrier and the Mage des refus: the questions of Undying Sentinel, Tides of Chaos and
 * Unbreakable Majesty open at the player's; the player uses Rage of the Gods, Magic Jar and Bulwark of Force. « Arène des refus ».
 */
import { setUp, part, pause, playerReady, playerUse, answerAtPlayer, rollsSince, PHB, MODULE_ID } from "../lib/aiacos-review.mjs";

const C = id => PHB("classes", id), SP = id => PHB("spells", id);

export default {
  name: "review #486 — Player's Handbook, second lot: used by a player",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const k = await setUp(ctx, ["Guerrier des refus", "Mage des refus", "Mannequin des refus"], { settings: { reactionPrompts: "ask" } });
    if ( !k ) return;
    const [fighter, mage, dummy] = k.tokens;
    const home = await ctx.position(fighter);
    await k.put(dummy, home.x + k.grid, home.y); await k.put(mage, home.x, home.y + k.grid);
    if ( !(await playerReady(ctx, k.sceneId, fighter)) ) return;
    const has = (t, re) => ctx.asPlayer(`return canvas.tokens.get(args.t).actor.effects.filter(e => !e.disabled && new RegExp(args.re).test(e.name)).length;`, { t: t.id, re });
    const value = (t, i) => k.gm(`return canvas.scene.tokens.get(args.t).actor.items.get(args.i)?.system.uses.value ?? null;`, { t: t.id, i });

    await part(ctx, "Rage of the Gods", async () => {
      const rage = await k.lend(fighter, C("phbbrbRage000000")), gods = await k.lend(fighter, C("phbbrbRageOfTheG"));
      const u0 = await playerUse(ctx, fighter, rage, "dnd5eactivity000", [fighter]);
      const u1 = await playerUse(ctx, fighter, gods, "L33U6oEzv0vPpPHj", [fighter]);
      ctx.expect((await has(fighter, "Rage of the Gods")) === 1, `the player rages, then takes the divine form (${u0.error ?? u1.error ?? "no error"})`);
    });

    await part(ctx, "Bulwark of Force", async () => {
      const wall = await k.lend(fighter, C("phbftrBulwarkOfF"));
      const w = await playerUse(ctx, fighter, wall, "kkW9jQgIjD2MKFfw", [mage]);
      ctx.expect((await has(mage, "Bulwark of Force")) === 1, `Bulwark of Force on the Mage (${w.error ?? "no error"})`);
    });

    await part(ctx, "Undying Sentinel", async () => {
      const lvl = await k.lend(fighter, C("phbpdnPaladin000"), { system: { levels: 2 } }), rise = await k.lend(fighter, C("phbpdnUndyingSen"));
      await ctx.setHp(fighter, 4); await pause(1000);
      const going = ctx.engine("hurt", { tokenId: fighter.id, amount: 5, type: "force" });
      const seen = await answerAtPlayer(ctx, "Undying Sentinel", "Undying|rise|yes|use", 20000);
      await going; await pause(4000);
      const hp = await ctx.hp(fighter);
      ctx.log(JSON.stringify({ seen, hp }));
      ctx.expect(!!seen?.clicked && ((await value(fighter, rise)) === 0), `asked at the paladin's player (${seen?.buttons?.join(" / ") ?? "nothing"})`);
      ctx.expect(hp === 7, `1 + 3 × level 2 = 7 Hit Points (${hp})`);
      await k.gm(`const a = canvas.scene.tokens.get(args.t).actor; await a.deleteEmbeddedDocuments("Item", args.i.filter(x => a.items.get(x))); await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max }); return true;`, { t: fighter.id, i: [lvl, rise] });
    });

    await part(ctx, "Tides of Chaos", async () => {
      const tides = await k.lend(mage, C("phbscrTidesOfCha")), ray = await k.lend(mage, SP("phbsplRayofFrost"));
      const since = await ctx.lastMessageId();
      await k.rig(10, 11);
      await playerUse(ctx, mage, ray, null, [dummy], { flags: { autoReact: "ask" }, nowait: true, wait: 500 });
      const seen = await answerAtPlayer(ctx, "Tides of Chaos", "Tides|yes|use", 20000);
      const t0 = Date.now();
      let atk = [];
      while ( !atk.length && (Date.now() - t0 < 25000) ) { await pause(400); atk = await rollsSince(ctx, since, ["attack"]); }
      const seconds = Math.round((Date.now() - t0) / 100) / 10;
      await k.unrig();
      const spent = await value(mage, tides);
      ctx.log(JSON.stringify({ seen, atk, seconds, spent }));
      // The same shot without the feature: the Mannequin stands next to the Mage, the Advantage shows as a Disadvantage gone.
      await k.gm(`await canvas.scene.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: mage.id, i: tides });
      const since2 = await ctx.lastMessageId();
      await playerUse(ctx, mage, ray, null, [dummy], { flags: { autoReact: "ask" }, wait: 4000 });
      const [plain] = await rollsSince(ctx, since2, ["attack"]);
      ctx.expect(!!seen?.clicked && !!plain && (atk[0]?.mode === Math.min(1, plain.mode + 1)) && (spent === 0), `asked at the player before the roll, accepted: Advantage, the use spent (${atk[0]?.f ?? "no attack"} against ${plain?.f ?? "no attack"}, ${spent})`);
    });

    await part(ctx, "Unbreakable Majesty", async () => {
      await k.lend(mage, C("phbbrdBard000000"), { system: { levels: 14 } });
      const m = await k.lend(mage, C("phbbrdUnbreakabl"));
      const club = await k.lend(dummy, PHB("equipment", "phbwepClub000000"), { system: { proficient: 1 } });
      const u = await playerUse(ctx, mage, m, "FyhxcGTa0d3Q8Oum", [mage]);
      ctx.expect((await has(mage, "Majestic Presence")) === 1, `the player assumes the presence (${u.error ?? "no error"})`);
      await k.put(dummy, home.x + k.grid, home.y + k.grid);
      await k.rig(19, 1);
      const going = k.use(dummy, club, null, [mage], { activityType: "attack", usageConfig: { [MODULE_ID]: { autoReact: "ask" } } });
      const seen = await answerAtPlayer(ctx, "Unbreakable Majesty", "Majesty|yes|use", 20000);
      const r = await going; await k.unrig();
      const hit = r.r?.targets?.[0]?.hit;
      ctx.log(JSON.stringify({ seen, hit }));
      ctx.expect(hit === false, `the Mannequin's hit, save failed: a miss (question at the player: ${seen?.title ?? "none"})`);
    });
    await part(ctx, "Magic Jar", async () => {
      const jar = await k.lend(mage, SP("phbsplMagicJar00"), { system: { method: "atwill" } });
      const j = await playerUse(ctx, mage, jar, "rWrSlmlxvdtAcieq", [], { wait: 10000 });
      ctx.expect((await has(mage, "Catatonic")) === 1, `Magic Jar, no target: Catatonic on the caster (${j.error ?? "no error"})`);
      await k.gm(`const a = canvas.scene.tokens.get(args.t).actor; await a.deleteEmbeddedDocuments("ActiveEffect", a.effects.filter(e => /Catatonic/.test(e.name)).map(e => e.id)); return true;`, { t: mage.id });
    });
    await k.noErrors();
  }
};
