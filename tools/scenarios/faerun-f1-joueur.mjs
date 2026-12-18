/**
 * Heroes of Faerun F1, player side: the reaction questions of Shared Resilience (`shared-resilience`), Elemental Rebuke
 * (`elemental-rebuke`) and Chilling Retribution (`chilling-retribution`) open for the PLAYER who owns the creature, never at the GM
 * while that player is connected (model: `reaction-window-owner`). « Arène des refus », a real player client (« claude player »,
 * owner of the Guerrier des refus, opened by the test bench: `players: true`), in combat.
 * The Guerrier (Fighter raised to 15, Indomitable with one use) is lent the three items of the premium module `dnd-heroes-faerun`.
 *  1. Shared Resilience: the Mannequin des refus is made friendly for the run (a GM creature: its save is rolled at the GM, the dice
 *     forced), the Mage des refus (made hostile) casts Command on it, the save fails: the question opens at the Guerrier's player.
 *  2. The hostile Mage hits the Guerrier with its dagger (natural 19): Elemental Rebuke and Chilling Retribution are asked at the
 *     Guerrier's player, each window is declined there.
 * Every question is declined (nothing is spent). Puts back dispositions, positions, Hit Points, levels, lent items, settings, combat.
 */
import { lend } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const COMMAND = "Compendium.dnd-players-handbook.spells.Item.phbsplCommand000";
const INDOMITABLE = "Compendium.dnd-players-handbook.classes.Item.phbftrIndomitabl";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "faerun F1 — the questions of Shared Resilience, Elemental Rebuke and Chilling Retribution open for the owner player",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const fighter = await ctx.token("Guerrier des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const mage = await ctx.token("Mage des refus");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 12000, args, code }))?.result;
    const where = async t => (await ctx.call("get-scene-object", { type: "Token", objectId: t.id })).data;
    const home = { fighter: await where(fighter), dummy: await where(dummy), mage: await where(mage) };
    const place = (t, x, y) => script(`await canvas.scene.tokens.get(args.id).move([{ x: args.x, y: args.y, action: "blink" }], { "${MODULE_ID}": { cleared: true } }); return true;`, { id: t.id, x, y });
    for ( const [t, h] of [[fighter, home.fighter], [dummy, home.dummy], [mage, home.mage]] ) ctx.restore(() => place(t, h.x, h.y).catch(() => {}));
    for ( const [t, h] of [[dummy, home.dummy], [mage, home.mage]] ) {
      ctx.restore(() => script(`await canvas.scene.tokens.get(args.id).update({ disposition: args.d });`, { id: t.id, d: h.disposition }).catch(() => {}));
    }
    for ( const t of [fighter, dummy] ) { const v = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, v)); }

    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("reactionPrompts", "ask");
    await setting("refusalMode", "off");

    const actor = await ctx.call("get-actor", { actorId: fighter.actorId });
    const cls = (actor.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "fighter"));
    if ( !ctx.expect(!!cls, "the Guerrier has its fighter class") ) return;
    const setLevel = n => ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.levels": n }, match: { path: "_id", value: cls._id } });
    ctx.restore(() => setLevel(cls.system.levels).catch(() => {}));
    await setLevel(15);
    await lend(ctx, fighter, INDOMITABLE, { system: { uses: { max: "1", spent: 0 } } });
    await lend(ctx, fighter, HOF("hofPdkSharedResi"));
    await lend(ctx, fighter, HOF("hofOngElementalR"));
    await lend(ctx, fighter, HOF("hofWiwChillingRe"));
    const command = (await lend(ctx, mage, COMMAND, { system: { method: "atwill" } })).itemId;
    const dagger = await ctx.itemId(mage.id, "dagger");
    await pause(1500);

    await script(`await canvas.scene.tokens.get(args.d).update({ disposition: 1 }); await canvas.scene.tokens.get(args.m).update({ disposition: -1 });`, { d: dummy.id, m: mage.id });

    const who = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = canvas.tokens.get(args.fighter)?.actor;
      return { gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null, owner: !!actor?.isOwner, active: !!game.modules.get("${MODULE_ID}")?.api?.active };`, { scene: sceneId, fighter: fighter.id });
    ctx.log(`player client: ${JSON.stringify(who)}`);
    if ( !ctx.expect(!who.gm && who.owner && who.activeGM && who.active, "a player client owning the Guerrier, an active GM, the Core active") ) return;

    // The Guerrier beside the Mannequin (an ally for the run), the Mage 40 ft away; in combat, the Mage first.
    const grid = await ctx.gridSize();
    await place(fighter, home.fighter.x, home.fighter.y);
    await place(dummy, home.fighter.x + grid, home.fighter.y);
    await place(mage, home.fighter.x + 2 * grid, home.fighter.y + 3 * grid);
    await pause(1000);
    await ctx.startCombat([mage, fighter, dummy]);
    await pause(1500);
    const cb = await ctx.combat(); const live = cb.combat ?? cb.combats?.[0] ?? cb;
    for ( const [t, n] of [[mage, 20], [fighter, 15], [dummy, 10]] ) {
      await ctx.call("set-initiative", { combatantId: live.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 4) && ((await current()) !== mage.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === mage.id, "combat: the Mage's turn") ) return;

    /**
     * The windows of the player's client for `ms`: reaction windows and choice questions, each declined by a click on its 'no' answer (a
     * window closed without an answer is asked again at the GM). Gives `title | text` of every window met (the text names the items offered).
     */
    const atPlayer = async ms => {
      const seen = [];
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(500) ) {
        const found = await ctx.asPlayer(`
          const w = [...foundry.applications.instances.values()].find(a => a.rendered && (a.element?.classList?.contains("dnd5e-combat-reaction") || a.element?.classList?.contains("das-themed")));
          if ( !w ) return null;
          const out = w.title + " | " + w.element.textContent.replace(/\\s+/g, " ").trim();
          const buttons = [...w.element.querySelectorAll("button[data-action]")];
          const no = w.element.querySelector('button[data-action="none"]') ?? buttons.find(b => /^\\s*(no|non|keep|garder|decline|refus)/i.test(b.textContent)) ?? buttons[0];
          if ( no ) no.click(); else await w.close();
          return out;`);
        if ( found ) seen.push(found);
      }
      return seen;
    };
    /** The windows of the GM's client matching `re` now (not answered). */
    const atGm = async re => ((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.title ?? "").filter(t => re.test(t));
    const SHARED = /Shared Resilience|Résilience partagée/i;
    const REBUKE = /Elemental Rebuke|Réprimande élémentaire|Rebuke/i;
    const CHILL = /Chilling Retribution|Rétribution glaciale/i;

    // 1. Shared Resilience: the Mage casts Command on the Mannequin, whose save fails: the Guerrier's player is asked.
    await ctx.engine("rigD20", { sequence: [1] });
    const cast = ctx.use({ tokenId: mage.id, itemId: command, consume: false, targetTokenIds: [dummy.id] });
    const [seenPlayer, seenGm] = await Promise.all([atPlayer(15000), (async () => { let found = []; for ( let i = 0; i < 12; i++ ) { found = found.concat(await atGm(SHARED)); await pause(1000); } return found; })()]);
    await cast;
    ctx.log(`windows at the player: ${JSON.stringify(seenPlayer)}`);
    ctx.expect(seenPlayer.some(t => SHARED.test(t)), `Shared Resilience: the question opens at the Guerrier's player (${seenPlayer.join(" | ") || "none"})`);
    ctx.expect(!seenGm.length, `Shared Resilience: not at the GM while the player is connected${seenGm.length ? ` (« ${seenGm[0]} »)` : ""}`);
    await pause(3000);

    // 2. The hostile Mage hits the Guerrier (natural 19): the two reactions of the Guerrier are asked at its player.
    await ctx.call("next-turn", { combatId: ctx.ownCombat }).catch(() => {});
    await ctx.call("previous-turn", { combatId: ctx.ownCombat }).catch(() => {});
    await pause(2000);
    await ctx.engine("rigD20", { face: 19, count: 1 });
    const hit = ctx.use({ tokenId: mage.id, itemId: dagger, activityType: "attack", targetTokenIds: [fighter.id], usageConfig: { [MODULE_ID]: { autoReact: "ask" } } });
    const [seenHit, gmHit] = await Promise.all([atPlayer(25000), (async () => { let found = []; for ( let i = 0; i < 20; i++ ) { found = found.concat(await atGm(new RegExp(`${REBUKE.source}|${CHILL.source}`, "i"))); await pause(1000); } return found; })()]);
    await hit;
    ctx.log(`windows at the player after the hit: ${JSON.stringify(seenHit)}`);
    ctx.expect(seenHit.some(t => REBUKE.test(t)), `Elemental Rebuke: the question opens at the Guerrier's player (${seenHit.join(" | ") || "none"})`);
    ctx.expect(seenHit.some(t => CHILL.test(t)), `Chilling Retribution: the question opens at the Guerrier's player (${seenHit.join(" | ") || "none"})`);
    ctx.expect(!gmHit.length, `neither at the GM while the player is connected${gmHit.length ? ` (« ${gmHit[0]} »)` : ""}`);
    await pause(3000);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
