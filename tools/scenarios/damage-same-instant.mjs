/**
 * Journal §892 — damage applied to one creature at the same instant counts every time (found with two traps of 5 damage set off by
 * one arrival: 5 Hit Points lost instead of 10). dnd5e's `applyDamage` writes absolute Hit Points computed from what it reads, and a
 * client's sheet changes when the server answers: two applications started together read the same Hit Points. The engine now applies
 * one at a time per creature (adapter/health/hp-order.mjs).
 * Arène de test, the Zombi (unlinked token), out of combat, the GM's client. The engine's own application path
 * (`applyDamageToToken`, adapter/engine/messages.mjs) is called several times in the same tick, then the path of a rule's damage rolled
 * by the engine (`inflict`, adapter/damage/retaliation.mjs: a card, then the same application). Fire, exact amounts, no window.
 *  1. control: one application of 3 — 3 Hit Points lost;
 *  2. two applications of 3 started together — 6 lost (3 before the fix);
 *  3. three applications of 2 started together — 6 lost, each log entry telling its own before and after;
 *  4. from full Hit Points: 4 damage, 3 healed, 2 damage started together — 3 lost;
 *  5. two damages of 3 rolled by the engine at the same instant, each with its card — 6 lost.
 * Put back: the Zombi's Hit Points.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the GM's client: the applications of `args.hits` started in the same tick; what each log entry says. */
const TOGETHER = `
  const { applyDamageToToken } = await import("/modules/${MODULE_ID}/scripts/adapter/engine/messages.mjs");
  const token = canvas.scene.tokens.get(args.t);
  const entries = await Promise.all(args.hits.map(h => applyDamageToToken(token.uuid, [{ type: h.type, value: h.value, properties: new Set() }])));
  return entries.map(e => (e ? [e.before.value, e.after.value] : null));`;

/** On the GM's client: two damages rolled by the engine in the same tick, each with its card. */
const ROLLED = `
  const { inflict } = await import("/modules/${MODULE_ID}/scripts/adapter/damage/retaliation.mjs");
  const token = canvas.scene.tokens.get(args.t);
  const speaker = ChatMessage.implementation.getSpeaker({ token });
  const entries = await Promise.all(args.amounts.map(n => inflict({ step: { formula: String(n), damageType: "fire" }, targetUuid: token.uuid,
    speaker, flavor: "damage-same-instant" })));
  return entries.map(e => (e ? [e.before.value, e.after.value] : null));`;

export default {
  name: "damage — applications started at the same instant on one creature all count (§892)",
  levels: ["full"],
  kind: "regression",
  fails: "2. two applications of 3 started together",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Zombi") ) { ctx.log("Zombi needed: not applicable"); return; }
    const zombi = await ctx.token("Zombi");
    const script = async (code, args) => (await ctx.call("run-script", { code, args }))?.result;
    const max = await script("return canvas.scene.tokens.get(args.t)?.actor?.system?.attributes?.hp?.max ?? null;", { t: zombi.id });
    if ( !(max >= 10) ) { ctx.log(`the Zombi needs 10 Hit Points at least (maximum ${max}): not applicable`); return; }
    const home = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, home));

    /** The Zombi at full Hit Points, then `run`; returns what the script says and the Hit Points the document holds afterwards. */
    const from = async (run) => {
      await ctx.setHp(zombi, max);
      await pause(600);
      const said = await run();
      await pause(800);
      return { said, hp: await ctx.hp(zombi) };
    };
    const fire = value => ({ type: "fire", value });
    const together = hits => from(() => script(TOGETHER, { t: zombi.id, hits }));

    let r = await together([fire(3)]);
    if ( !ctx.expect(r.hp === max - 3, `1. control, one application of 3 fire: ${max} → ${max - 3} Hit Points (${r.hp}, log ${JSON.stringify(r.said)})`) ) return;

    r = await together([fire(3), fire(3)]);
    ctx.expect(r.hp === max - 6, `2. two applications of 3 started together: ${max} → ${max - 6} Hit Points (${r.hp}, log ${JSON.stringify(r.said)})`);

    r = await together([fire(2), fire(2), fire(2)]);
    ctx.expect(r.hp === max - 6, `3. three applications of 2 started together: ${max} → ${max - 6} Hit Points (${r.hp})`);
    ctx.expect(JSON.stringify(r.said) === JSON.stringify([[max, max - 2], [max - 2, max - 4], [max - 4, max - 6]]),
      `3. each log entry tells its own before and after (${JSON.stringify(r.said)})`);

    r = await together([fire(4), { type: "healing", value: 3 }, fire(2)]);
    ctx.expect(r.hp === max - 3, `4. 4 damage, 3 healed, 2 damage started together: ${max} → ${max - 3} Hit Points (${r.hp}, log ${JSON.stringify(r.said)})`);

    const since = await ctx.lastMessageId();
    r = await from(() => script(ROLLED, { t: zombi.id, amounts: [3, 3] }));
    const cards = (await ctx.messagesSince(since)).length;
    ctx.expect(r.hp === max - 6, `5. two damages of 3 rolled by the engine at the same instant: ${max} → ${max - 6} Hit Points (${r.hp}, log ${JSON.stringify(r.said)}, ${cards} card(s))`);
  }
};
