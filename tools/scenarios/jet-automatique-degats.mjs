/**
 * #455 step 1: the "Damage and healing" row of the automatic roll table, on the value the table writes for « Players on, NPC off »
 * (`clickNpc`: on click for the GM's creatures, automatic for players). « Arène des refus », a real player client (`players: true`).
 *  1. the GM rolls the Mage's weapon: dnd5e's damage dialog opens on the GM client, no damage roll while it is open; « Normal »
 *     pressed, the card goes and the damage is applied;
 *  2. the player rolls the same attack: no dialog on his client, the damage is chained and applied.
 * Success at a Cost is switched off for the run. Restored: the setting, the dummy's hit points, the windows left open.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "automatic roll table — damage on click for the GM's creatures only: GM dialog, player automatic (#455)",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const hp0 = await ctx.hp(dummy);
    ctx.restore(() => ctx.setHp(dummy, hp0));
    const { sceneId } = await ctx.scene();
    const { data: mtok } = await ctx.call("get-scene-object", { type: "Token", objectId: mage.id });
    const weapon = ((await ctx.call("get-actor", { actorId: mtok.actorId })).items ?? []).find(i => (i.type === "weapon")
      && i.system?.equipped && Object.values(i.system?.activities ?? {}).some(a => a.type === "attack"));
    if ( !ctx.expect(!!weapon, `the Mage has an equipped weapon (${weapon?.name})`) ) return;
    const weaponUuid = `Actor.${mtok.actorId}.Item.${weapon._id}`;

    const before = (await ctx.engine("setting", { key: "damageFlow" }))?.now ?? "level";
    const atCost = (await ctx.engine("setting", { key: "successAtCost" }))?.now ?? false;
    ctx.restore(async () => { await ctx.engine("setting", { key: "damageFlow", value: before }); await ctx.engine("setting", { key: "successAtCost", value: atCost }); });
    await ctx.engine("setting", { key: "damageFlow", value: "clickNpc" });
    await ctx.engine("setting", { key: "successAtCost", value: false });
    await pause(1500);
    await ctx.asPlayer(`const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); } return true;`, { scene: sceneId });

    const WINDOW = `const app = [...foundry.applications.instances.values()].find(a => a.rendered && a.config?.["${MODULE_ID}"]?.dialog);
      if ( app && args.click ) app.element.querySelector('button[data-action="normal"]')?.click(); return !!app;`;
    const playerWindow = click => ctx.asPlayer(WINDOW, { click }).then(r => r === true).catch(() => false);
    const gmWindow = click => ctx.call("run-script", { code: WINDOW, args: { click } }).then(r => r?.result === true).catch(() => false);
    ctx.restore(async () => { await playerWindow(true); await gmWindow(true); });
    const damageCards = msgs => msgs.filter(m => m.type === "damage");
    const rolledOf = card => (card?.rolls ?? []).reduce((t, x) => t + Math.max(0, Number(x.total) || 0), 0);

    /** Attacks until a hit; `side` "gm" or "player". Rolls `watch(true|false)` while waiting; returns what was seen. */
    const shoot = async side => {
      for ( let i = 1; i <= 12; i++ ) {
        await ctx.setHp(dummy, hp0);
        const since = await ctx.lastMessageId();
        if ( side === "gm" ) await ctx.use({ tokenId: mage.id, itemId: weapon._id, targetTokenIds: [dummy.id], activityType: "attack", usageConfig: { [MODULE_ID]: { cost: "free" } } });
        else await ctx.asPlayer(`canvas.tokens.get(args.dummy)?.setTarget(true, { releaseOthers: true });
          const item = await fromUuid(args.item);
          await item.system.activities.find(a => a.type === "attack").use({ "${MODULE_ID}": { confirmed: true, autoReact: "none", cost: "free" } }, { configure: false }, {});
          return true;`, { item: weaponUuid, dummy: dummy.id });
        let opened = false;
        for ( const stop = Date.now() + 20000; Date.now() < stop; await pause(500) ) {
          const res = (await ctx.messagesSince(since)).map(m => m.flags?.[MODULE_ID]?.resolution).filter(Boolean).pop() ?? null;
          if ( res?.step === "missed" ) break;
          if ( await (side === "gm" ? gmWindow(false) : playerWindow(false)) ) { opened = true; break; }
          if ( res?.step === "done" ) break;
        }
        const res = (await ctx.messagesSince(since)).map(m => m.flags?.[MODULE_ID]?.resolution).filter(Boolean).pop() ?? null;
        if ( res?.step === "missed" ) { await pause(1000); continue; }
        return { since, opened };
      }
      return null;
    };

    // 1. The GM: the dialog, nothing rolled before the click.
    const gm = await shoot("gm");
    if ( ctx.expect(!!gm, "GM: an attack hits (twelve tries)") ) {
      ctx.expect(gm.opened, "GM: dnd5e's damage dialog opens on his client");
      ctx.expect(!damageCards(await ctx.messagesSince(gm.since)).length, "GM: no damage roll while it is open");
      await gmWindow(true);
      let cards = [];
      for ( const stop = Date.now() + 20000; (Date.now() < stop) && !cards.length; await pause(500) ) cards = damageCards(await ctx.messagesSince(gm.since));
      await pause(1500);
      ctx.expect(cards.length === 1 && ((await ctx.hp(dummy)) === hp0 - rolledOf(cards[0])), `GM: pressed, the card goes and the damage is applied (${cards.length} card)`);
    }

    // 2. The player: automatic.
    await gmWindow(true);
    const pl = await shoot("player");
    if ( ctx.expect(!!pl, "player: an attack hits (twelve tries)") ) {
      let cards = [];
      for ( const stop = Date.now() + 20000; (Date.now() < stop) && !cards.length; await pause(500) ) cards = damageCards(await ctx.messagesSince(pl.since));
      await pause(1500);
      ctx.expect(!pl.opened, "player: no dialog on his client");
      ctx.expect(cards.length === 1 && ((await ctx.hp(dummy)) === hp0 - rolledOf(cards[0])), `player: the damage is chained and applied (${cards.length} card)`);
    }
  }
};
