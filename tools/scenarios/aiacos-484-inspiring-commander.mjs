/**
 * Review of #484: Inspiring Commander (`inspiring-commander`, Heroes of Faerûn, Banneret level 18) declares `grantsConditionImmunities`
 * charmed and frightened. « Arène des refus », the Guerrier des refus owned by a real player client. Charm Monster, save forced to 1.
 *  1. Contrary: without the feature the spell charms the Guerrier.
 *  2. The feature lent as a script or an import does (its Trait advancement not applied): both immunities on the GM's client and on the
 *     player's; the same spell, same failed save, leaves no Charmed.
 *  3. The feature removed: the immunities go with it.
 *  4. The feature's own Trait advancement, applied on a copy of the sheet: it gives the same two immunities by itself.
 */
import { lend } from "../lib/arcana.mjs";

const FEATURE = "Compendium.dnd-heroes-faerun.options.Item.hofPdkInspiringC";
const CHARM = "Compendium.dnd-players-handbook.spells.Item.phbsplCharmMonst";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "review #484 — Inspiring Commander: immune to Charmed and Frightened, on the GM's side and the player's",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    if ( !(await script(`return !!game.packs.get("dnd-heroes-faerun.options");`)) ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const fighter = await ctx.token("Guerrier des refus");
    const mage = await ctx.token("Mage des refus");
    const READ = `const a = canvas.tokens.get(args.t)?.actor; return { ci: [...(a?.system.traits.ci.value ?? [])].sort(), charmed: !!a?.statuses.has("charmed") };`;
    const atGm = () => script(READ, { t: fighter.id });
    const atPlayer = () => ctx.asPlayer(READ, { t: fighter.id });
    const both = r => r?.ci?.includes("charmed") && r?.ci?.includes("frightened");
    const who = await ctx.asPlayer(`const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.t)?.actor?.isOwner };`, { scene: sceneId, t: fighter.id });
    if ( !ctx.expect(!who.gm && who.owner, "a player client owning the Guerrier") ) return;

    const charm = (await lend(ctx, mage, CHARM, { system: { method: "atwill" } })).itemId;
    ctx.restore(() => ctx.removeEffectsFrom(fighter, "charm-monster").catch(() => {}));
    // The Guerrier's save is rolled on its player's client: the die is forced there as well as at the GM's.
    const playerDie = on => ctx.asPlayer(`window.__reviewDie ??= CONFIG.Dice.randomUniform;
      CONFIG.Dice.randomUniform = args.on ? (() => 0.975) : window.__reviewDie; if ( !args.on ) delete window.__reviewDie; return true;`, { on });
    ctx.restore(() => playerDie(false).catch(() => {}));
    const cast = async () => {
      await ctx.engine("rigD20", { sequence: [1, 1] });
      await playerDie(true);
      const u = await ctx.use({ tokenId: mage.id, itemId: charm, consume: false, targetTokenIds: [fighter.id] });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(e => ({ error: e.message }));
      await pause(2500);
      await playerDie(false);
      return r;
    };

    const start = await atGm();
    ctx.expect(!start.ci.includes("charmed") && !start.ci.includes("frightened"), `at the start, no immunity (${start.ci.join(",") || "none"})`);
    const r1 = await cast();
    const s1 = await atGm();
    ctx.log(`without: ${JSON.stringify({ s1, targets: r1?.targets?.map(t => ({ n: t.name, save: t.save })), e: r1?.error }).slice(0, 400)}`);
    ctx.expect(s1.charmed, "without the feature: the failed save leaves the Guerrier Charmed");
    await ctx.removeEffectsFrom(fighter, "charm-monster");
    await pause(1500);
    ctx.expect(!(await atGm()).charmed, "Charmed removed before the second cast");

    const { itemId } = await lend(ctx, fighter, FEATURE);
    await pause(2500);
    const gm = await atGm(), player = await atPlayer();
    ctx.log(`with: ${JSON.stringify({ gm, player })}`);
    ctx.expect(both(gm), "with the feature: Charmed and Frightened immunities at the GM");
    ctx.expect(both(player), "and on the player's client");
    const r2 = await cast();
    const s2 = await atGm();
    ctx.log(`with, cast: ${JSON.stringify({ s2, targets: r2?.targets?.map(t => ({ n: t.name, save: t.save })), e: r2?.error }).slice(0, 400)}`);
    ctx.expect(!s2.charmed, "the same spell, same forced die: not Charmed");

    await script(`await canvas.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: fighter.id, i: itemId });
    await pause(2500);
    const after = await atGm();
    ctx.expect(!after.ci.includes("charmed") && !after.ci.includes("frightened"), `the feature removed: the immunities go (${after.ci.join(",") || "none"})`);

    const own = await script(`const doc = await fromUuid(args.uuid);
      const copy = canvas.tokens.get(args.t).actor.clone({}, { keepId: false });
      const data = doc.toObject(); data._id = foundry.utils.randomID();
      copy.updateSource({ items: [...copy._source.items, data] });
      const adv = [...(copy.items.get(data._id)?.advancement?.byId ? Object.values(copy.items.get(data._id).advancement.byId) : [])].find(a => a.type === "Trait");
      if ( !adv ) return { error: "no Trait advancement" };
      const grants = [...(adv.configuration.grants ?? [])];
      await adv.apply(18, { chosen: new Set(grants) });
      return { grants, ci: [...copy._source.system.traits.ci.value] };`, { uuid: FEATURE, t: fighter.id }).catch(e => ({ error: e.message }));
    ctx.log(`its own advancement: ${JSON.stringify(own)}`);
    ctx.expect(both(own), "the feature's own Trait advancement gives both immunities on a sheet levelled up in dnd5e");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
