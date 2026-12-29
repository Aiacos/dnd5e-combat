/**
 * Review of #485, from the player client that owns the Guerrier and the Mage des refus: Potion of Fire Breath, Book of Exalted Deeds (halo seen
 * on the player's client), Tome of the Stilled Tongue, Book of Vile Darkness, and Sword of Answering's question. « Arène des refus ».
 */
import { setUp, part, pause, playerReady, playerUse, answerAtPlayer, rollsSince, DMG, PHB, MODULE_ID } from "../lib/aiacos-review.mjs";
import { setSlots } from "../lib/arcana.mjs";

export default {
  name: "review #485 — magic items of the Dungeon Master's Guide used by a player",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const k = await setUp(ctx, ["Guerrier des refus", "Mage des refus", "Mannequin des refus"], { settings: { reactionPrompts: "ask" } });
    if ( !k ) return;
    const [fighter, mage, dummy] = k.tokens;
    const home = await ctx.position(fighter);
    await k.put(dummy, home.x + k.grid, home.y); await k.put(mage, home.x, home.y + (2 * k.grid));
    if ( !(await playerReady(ctx, k.sceneId, fighter)) ) return;

    await part(ctx, "Potion of Fire Breath", async () => {
      const potion = await k.lend(fighter, DMG("dmgPotionOfFireB"));
      const drunk = await playerUse(ctx, fighter, potion, "vnfADTiSU1nsTJSe", [fighter], { flags: {} });
      await k.gm(`const i = canvas.scene.tokens.get(args.t).actor.items.get(args.i); if ( i && !i.system.uses.spent ) await i.update({ "system.uses.spent": 1 }); return true;`, { t: fighter.id, i: potion });
      const h = await ctx.hp(dummy);
      await k.rig(1);
      const b = await playerUse(ctx, fighter, potion, "tDobVPzjRHCozb5g", [dummy], { wait: 7000 });
      await k.unrig();
      ctx.expect(!drunk.error && !b.error && ((await ctx.hp(dummy)) < h), `the player drinks, then breathes fire on the Mannequin (${h} → ${await ctx.hp(dummy)}; ${drunk.error ?? b.error ?? "no error"})`);
    });

    await part(ctx, "Book of Exalted Deeds", async () => {
      const book = await k.lend(fighter, DMG("dmgBookOfExalted"), { ready: true });
      const u = await playerUse(ctx, fighter, book, "Af6i1srjXGNdzkGK", [fighter]);
      const seen = await ctx.asPlayer(`const l = canvas.tokens.get(args.t).document.light; return { bright: l.bright, dim: l.dim };`, { t: fighter.id });
      ctx.expect((seen.bright === 10) && (seen.dim === 20), `the halo lights the Guerrier on the player's client (${seen.bright}/${seen.dim}; ${u.error ?? "no error"})`);
    });

    await part(ctx, "Tome of the Stilled Tongue", async () => {
      const tome = await k.lend(mage, DMG("dmgTomeOfTheStil"), { ready: true });
      const spell = await k.lend(mage, PHB("spells", "phbsplMagicMissi"));
      await setSlots(ctx, mage, { spell1: 2 });
      const slots = () => k.gm(`return canvas.scene.tokens.get(args.t).actor.system.spells.spell1.value;`, { t: mage.id });
      const a = await playerUse(ctx, mage, tome, "0rgdvjQJsCN1p2Fa", []);
      const cast = () => ctx.asPlayer(`canvas.tokens.setTargets([args.d]);
        const u = await canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.contents[0].use({ "${MODULE_ID}": { confirmed: true, autoReact: "none" } }, { configure: false }, {}).catch(e => ({ error: e.message }));
        await new Promise(r => setTimeout(r, 5000)); return u?.error ?? null;`, { d: dummy.id, t: mage.id, i: spell });
      const e1 = await cast(), s1 = await slots();
      const e2 = await cast(), s2 = await slots();
      ctx.expect((s1 === 2) && (s2 === 1), `the player's next spell takes no slot, the one after does (2 → ${s1} → ${s2}; ${a.error ?? e1 ?? e2 ?? "no error"})`);
    });

    await part(ctx, "Sword of Answering", async () => {
      const sword = await k.lend(fighter, DMG("dmgSwordOfAnswer"), { ready: true });
      await k.gm(`await canvas.scene.tokens.get(args.t).update({ disposition: -1 }); return true;`, { t: mage.id });
      await k.put(mage, home.x, home.y + k.grid);
      if ( !ctx.expect(await k.fight([mage, fighter, dummy]), "combat: the hostile Mage's turn") ) return;
      const dagger = await ctx.itemId(mage.id, "dagger");
      const since = await ctx.lastMessageId();
      await k.rig(19);
      const going = k.use(mage, dagger, null, [fighter], { activityType: "attack", usageConfig: { [MODULE_ID]: { autoReact: "ask" } } });
      const seen = await answerAtPlayer(ctx, "Sword of Answering|Attack Reaction", "Answering|Attack Reaction|yes|use", 25000);
      await going;
      await pause(6000);
      const attacks = await rollsSince(ctx, since, ["attack"]);
      ctx.log(JSON.stringify({ seen, attacks }));
      ctx.expect(!!seen?.clicked, `the question opens at the Guerrier's player (${seen?.title ?? "none"}: ${seen?.buttons?.join(" / ") ?? ""})`);
      const answer = attacks.filter(a => /Guerrier/.test(a.by));
      ctx.expect((answer.length === 1) && /2d20(kh|adv)/.test(answer[0].f), `accepted: the answering attack, with Advantage (${answer.map(a => a.f).join(", ") || "none"})`);
      await k.gm(`await canvas.scene.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: fighter.id, i: sword });
    });
    await k.noErrors();
  }
};
