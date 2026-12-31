/**
 * #468 — a saving throw asked by a spell (Fireball) while the Luck Point is offered in the roll window (`luckBeforeRoll`): the caster is
 * the GM's, the target a real player's character, with Lucky.
 *  1. The player clicks the Luck Point: one save, with Advantage, one point; Lucky not offered again though the save fails; the spell
 *     reads that save.
 *  2. The window is left alone (`combatWindowSeconds`): the save leaves by itself, plain, nothing spent in the window.
 *  3. Switched off: no button, the save as before.
 * Scene, actors, messages and settings are put back.
 */
import { CORE, PAGE, luckStage, noErrors, pause, show } from "../lib/luck-window.mjs";

/** Player: the next roll window of their character, `args.click` or not; then every question for `args.ms`, answered « keep ». */
const ANSWER = `${PAGE}
  const seen = new Set(foundry.applications.instances.keys()), job = window.__dasLuck = { done: false, questions: [] }, dice = CONFIG.Dice.randomUniform;
  (async () => {
    CONFIG.Dice.randomUniform = () => 0.92;
    const watch = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
      const keep = seen.has(id) ? null : app.element?.querySelector('button[data-action="pick0"]');
      if ( keep ) { seen.add(id); job.questions.push(plain(app.element.querySelector(".window-content")?.textContent)); keep.click(); }
    } }, 150);
    try {
      job.window = await until(windowOf, 15000);
      await wait(400);
      const button = luckButton(windowOf());
      job.button = button?.dataset.action ?? null;
      if ( args.click ) button?.click();
      await until(() => !windowOf(), 15000);
      await wait(8000);
    } finally { clearInterval(watch); CONFIG.Dice.randomUniform = dice; job.done = true; }
  })();
  return true;`;

export default {
  name: "Lucky before the roll: a saving throw asked by a spell, on the player's client (#468)",
  players: true,

  async run(ctx) {
    const stage = await luckStage(ctx, "DAS Lucky on a spell's save (test)");
    if ( !stage ) return;
    const { s, gm, on, points } = stage;
    ctx.restorePlayer(`delete window.__dasLuck; return true;`);
    const fireball = await gm(`const spell = { ...(await fromUuid("Compendium.dnd-players-handbook.spells.Item.phbsplFireball00")).toObject(), "system.method": "atwill" };
      const [i] = await game.actors.get(args.foe.actor).createEmbeddedDocuments("Item", [spell]); return i.id;`);

    const cast = async (label, click) => {
      await gm(`await game.actors.get(args.pc.actor).update({ "system.attributes.hp.value": 200 }); return true;`);
      const before = await points("pc"), since = await ctx.lastMessageId();
      await ctx.asPlayer(ANSWER, { ...s, ...s.pc, click });
      const used = await ctx.use({ tokenId: s.foe.token, itemId: fireball, activityType: "save", consume: false, targetTokenIds: [s.pc.token],
        usageConfig: { [CORE]: { confirmed: true, autoReact: null } }, area: { shape: "rectangle", x: 502, y: 502, width: 96, height: 96 } });
      const resolved = await ctx.settle(used.usageMessageId, { timeoutMs: 60000 });
      if ( used.regionId ) await ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {});
      let page = null;
      for ( let i = 0; (i < 20) && !page?.done; i++ ) { await pause(1000); page = await ctx.asPlayer("return window.__dasLuck;", {}); }
      const saves = await gm(`const list = game.messages.contents, from = args.since ? list.findIndex(m => m.id === args.since) + 1 : 0;
        return list.slice(from).filter(m => m.type === "save").map(m => ({ player: m.author.id === args.player, formula: m.rolls[0]?.formula, total: m.rolls[0]?.total }));`, { since });
      const out = { page, saves, read: resolved.targets?.[0]?.save?.total ?? null, spent: (await points("pc")) - before };
      ctx.log(`${label}: ${show(out)}`);
      ctx.expect(page?.window && (saves.length === 1) && saves[0].player && (out.read === saves[0].total), `${label}: one save, made by the player, read by the spell (${show(saves)}, ${out.read})`);
      return out;
    };

    let r = await cast("1. Luck Point clicked", true);
    ctx.expect((r.page?.button === "advantage") && /^2d20(adv|kh)/.test(r.saves[0]?.formula ?? "") && (r.spent === 1), `1. with Advantage, one point (${show([r.page?.button, r.saves, r.spent])})`);
    ctx.expect(r.page?.questions?.length === 0, `1. Lucky not offered again on the failed save (${show(r.page?.questions)})`);
    r = await cast("2. window left alone", false);
    ctx.expect((r.page?.button === "advantage") && /^1d20/.test(r.saves[0]?.formula ?? "") && (r.spent === 0), `2. a plain save, nothing spent (${show([r.saves, r.spent])})`);
    ctx.expect(r.page?.questions?.length === 1, `2. Lucky offered after the failed save, as before (${show(r.page?.questions)})`);
    await on(false);
    r = await cast("3. switched off", false);
    ctx.expect((r.page?.button === null) && /^1d20/.test(r.saves[0]?.formula ?? "") && (r.spent === 0) && (r.page?.questions?.length === 1), `3. off: no button, as before (${show([r.page, r.spent])})`);
    await noErrors(ctx);
  }
};
