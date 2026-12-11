/**
 * ROLLS spec (prive/specs/ROLLS.md), escaping a grapple, « Arène de test », GM side. The Paladin grapples the Magicien (the Grapple
 * option of his unarmed strike, played again until the Magicien fails), then the Magicien uses the engine's Escape:
 *  1. ROL-09 / ROL-146: the escape check is rolled without a window, with the better of Athletics and Acrobatics, against the
 *     grappler's DC, and the DC is on the roll (the card shows it);
 *  2. ROL-39: the Paladin carries a test feat declared `inescapable` (world overlay): the escape check has Disadvantage;
 *  3. ROL-39: the Magicien has Powerful Build (dnd5e's flag `powerfulBuild`): the escape check has Advantage.
 * Tokens, statuses, flags and lent items put back.
 */
const MODULE_ID = "dnd5e-combat";
const HOLD = "essai-prise-das";
const pause = ms => new Promise(r => setTimeout(r, ms));

const WATCH_GM = `
  if ( window.__dasGmRollHook ) Hooks.off("renderRollConfigurationDialog", window.__dasGmRollHook);
  window.__dasGmRolls = [];
  window.__dasGmRollHook = Hooks.on("renderRollConfigurationDialog", app => window.__dasGmRolls.push(String(app.title ?? "")));
  return true;`;
const UNWATCH_GM = `if ( window.__dasGmRollHook ) Hooks.off("renderRollConfigurationDialog", window.__dasGmRollHook); window.__dasGmRollHook = null; return window.__dasGmRolls ?? [];`;

export default {
  name: "rolls spec — escaping a grapple: no window, the better skill, the DC on the roll, Inescapable, Powerful Build",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Magicien", "Paladin"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Paladin required: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const paladin = await ctx.token("Paladin");
    const script = async code => (await ctx.call("run-script", { code }))?.result;
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); return r; };
    await setting("successAtCost", false);
    await setting("heroicInspiration", "off");
    await setting("combatWindowSeconds", 5);
    ctx.restore(() => script(UNWATCH_GM).catch(() => {}));
    const grid = await ctx.gridSize();
    const homes = [];
    for ( const t of [mage, paladin] ) homes.push([t, await ctx.position(t)]);
    ctx.restore(async () => { for ( const [t, p] of homes ) await ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y }).catch(() => {}); });
    ctx.restore(() => ctx.removeStatusEffects(mage, "grappled").catch(() => {}));
    const m = homes[0][1];
    await ctx.call("move-token", { tokenId: paladin.id, x: m.x + grid, y: m.y });
    await pause(800);
    const statusesOf = async token => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: token.id });
      const own = [...(data.delta?.effects ?? [])].flatMap(e => e.statuses ?? []);
      const actor = data.actorLink ? await ctx.call("get-actor", { actorId: data.actorId }) : null;
      return [...own, ...(actor?.effects ?? []).filter(e => !e.disabled).flatMap(e => e.statuses ?? [])];
    };
    const engineItem = async (token, kind) => ((await ctx.call("get-actor", { actorId: token.actorId })).items ?? [])
      .find(i => i.flags?.[MODULE_ID]?.basicAction === kind);

    await ctx.startCombat([paladin, mage]);
    let unarmed = null;
    for ( const until = Date.now() + 6000; !unarmed && (Date.now() < until); await pause(400) ) unarmed = await engineItem(paladin, "unarmed");
    if ( !ctx.expect(!!unarmed, "the Paladin has the engine's unarmed strike") ) return;
    let dc = null;
    const grapple = async () => {
      for ( let i = 0; i < 20; i++ ) {
        if ( (await statusesOf(mage)).includes("grappled") ) return true;
        const used = await ctx.use({ tokenId: paladin.id, itemId: unarmed._id, activityType: "save", targetTokenIds: [mage.id],
          usageConfig: { [MODULE_ID]: { confirmed: true, saveChoice: "best", choice: "dnd5eCombatGrapl" } } });
        const r = await ctx.settle(used.usageMessageId);
        dc = r?.plan?.save?.dc ?? dc;
        await pause(800);
      }
      return (await statusesOf(mage)).includes("grappled");
    };
    const escapeItem = await (async () => {
      let found = null;
      for ( const until = Date.now() + 6000; !found && (Date.now() < until); await pause(400) ) found = await engineItem(mage, "escape");
      return found;
    })();
    if ( !ctx.expect(!!escapeItem, "the Magicien has the engine's Escape") ) return;
    /** One escape attempt: the check's skill, DC, formula and number of d20, and the roll windows seen on the GM's client. */
    const escape = async () => {
      if ( !(await grapple()) ) return null;
      await script(WATCH_GM);
      const used = await ctx.use({ tokenId: mage.id, itemId: escapeItem._id, activityType: "utility" });
      let check = null;
      for ( const until = Date.now() + 8000; !check && (Date.now() < until); await pause(300) ) {
        check = (await ctx.messagesSince(used.usageMessageId)).find(x => x.type === "check") ?? null;
      }
      const windows = await script(UNWATCH_GM);
      if ( !check ) return { windows };
      const read = await script(`const m = game.messages.get(${JSON.stringify(check.id)}); const r = m?.rolls?.[0];
        return { skill: m?.system?.skill ?? m?.flags?.dnd5e?.roll?.skillId ?? null, target: r?.options?.target ?? null, formula: r?.formula ?? null,
          d20: r?.dice?.[0]?.results?.length ?? null };`);
      await pause(1500);
      return { ...read, windows };
    };
    const better = await script(`const s = canvas.tokens.get(${JSON.stringify(mage.id)}).actor.system.skills;
      return (s.acr.total > s.ath.total) ? "acr" : "ath";`);

    // 1. The plain escape.
    const plain = await escape();
    if ( !ctx.expect(!!plain?.skill, `ROL-09: the escape check is rolled (${JSON.stringify(plain)})`) ) return;
    ctx.expect(!plain.windows.length, `ROL-09: rolled without a window (${JSON.stringify(plain.windows)})`);
    ctx.expect(plain.skill === better, `ROL-146: the better of Athletics and Acrobatics (${better}: ${plain.skill})`);
    ctx.expect(Number.isFinite(dc) && (plain.target === dc), `ROL-09 / ROL-146: against the grappler's DC, carried by the roll for its card (${plain.target} = ${dc})`);
    ctx.expect(plain.d20 === 1, `ROL-39: without Inescapable or Powerful Build, one d20 (${plain.formula})`);

    // 2. Inescapable on the grappler.
    const itemData = { name: "Test: inescapable hold", type: "feat", img: "icons/svg/net.svg", system: { identifier: HOLD } };
    await ctx.call("upsert-actor-item", { actorId: paladin.actorId, itemData, match: { path: "system.identifier", value: HOLD } });
    const lent = await ctx.itemId(paladin.id, HOLD);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: paladin.actorId, itemId: lent }).catch(() => {}));
    const { before } = await ctx.engine("overrideContent", { identifier: HOLD, entry: { inescapable: true } });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: HOLD, entry: before }).catch(() => {}));
    await pause(800);
    const held = await escape();
    ctx.expect(/kl|dis/.test(held?.formula ?? "") && (held?.d20 === 2), `ROL-39: Inescapable — the escape check has Disadvantage (${held?.formula})`);
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: paladin.actorId, itemId: lent }).catch(() => {});
    await pause(800);

    // 3. Powerful Build on the Magicien.
    const flag0 = (await ctx.call("get-actor", { actorId: mage.actorId })).flags?.dnd5e?.powerfulBuild ?? null;
    ctx.restore(() => ctx.call("update-actor", { actorId: mage.actorId,
      actorData: flag0 === null ? { "flags.dnd5e.-=powerfulBuild": null } : { "flags.dnd5e.powerfulBuild": flag0 } }).catch(() => {}));
    await ctx.call("update-actor", { actorId: mage.actorId, actorData: { "flags.dnd5e.powerfulBuild": true } });
    await pause(800);
    const strong = await escape();
    ctx.expect(/kh|adv/.test(strong?.formula ?? "") && (strong?.d20 === 2), `ROL-39: Powerful Build — the escape check has Advantage (${strong?.formula})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
