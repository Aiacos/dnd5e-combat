/**
 * ROLLS spec (prive/specs/ROLLS.md), GM side, « Arène de test » (no player connected):
 *  1. ROL-06: the Magicien's Sacred Flame on the Zombi (a monster) and on the Guerrier (a character whose player is absent) — each
 *     save is rolled at once, and no roll window opens on the GM's client.
 *  2. ROL-10: a free Athletics check of the Guerrier (no DC): the engine posts nothing after the roll (no verdict).
 *  3. ROL-46: Otiluke's Resilient Sphere on the Guerrier, an ally — the « willing? » question is left unanswered: at the end of the
 *     window delay (`combatWindowSeconds` fixed at 5) the Guerrier resists and rolls its save.
 *  4. ROL-154: the Paladin, next to the Guerrier and proficient in the skill, helps him — dnd5e's roll window of the Guerrier
 *     offers Help; asked, the window turns to Advantage and the check is rolled with two d20 keeping the higher.
 *  5. ROL-125: an Initiative request for the Guerrier, in a combat: its total becomes his Initiative.
 * Settings fixed and restored; tokens moved back, items lent removed, effects taken off.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(r => setTimeout(r, ms));

/** On the GM's client: count dnd5e's roll windows from now on. */
const WATCH_GM = `
  if ( window.__dasGmRollHook ) Hooks.off("renderRollConfigurationDialog", window.__dasGmRollHook);
  window.__dasGmRolls = [];
  window.__dasGmRollHook = Hooks.on("renderRollConfigurationDialog", app => window.__dasGmRolls.push(String(app.title ?? "")));
  return true;`;
const UNWATCH_GM = `if ( window.__dasGmRollHook ) Hooks.off("renderRollConfigurationDialog", window.__dasGmRollHook); window.__dasGmRollHook = null; return window.__dasGmRolls ?? [];`;

export default {
  name: "rolls spec — GM side: rolled at once, free check, unanswered willing question, Help on a check",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Magicien", "Guerrier", "Zombi", "Paladin"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const mage = await ctx.token("Magicien");
    const fighter = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const paladin = await ctx.token("Paladin");
    const script = async code => (await ctx.call("run-script", { code }))?.result;
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); return r; };
    await setting("combatWindowSeconds", 5);
    await setting("combatWindowUnlimited", false);
    await setting("successAtCost", false);
    await setting("heroicInspiration", "off");
    await setting("legendaryResistance", "never");
    ctx.restore(() => script(UNWATCH_GM).catch(() => {}));
    const homes = [];
    for ( const t of [mage, fighter, zombi, paladin] ) homes.push([t, await ctx.position(t)]);
    ctx.restore(async () => { for ( const [t, p] of homes ) await ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y }).catch(() => {}); });
    const hp0 = new Map();
    for ( const t of [fighter, zombi] ) { hp0.set(t.id, await ctx.hp(t)); ctx.restore(() => ctx.setHp(t, hp0.get(t.id))); }
    ctx.restore(async () => { for ( const st of ["unconscious", "prone", "incapacitated"] ) await ctx.removeStatusEffects(fighter, st).catch(() => {}); });
    const targetOf = (r, t) => r?.targets?.find(x => x.name === t.name) ?? null;
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await pause(800);
    };
    const atWill = { system: { method: "atwill" } };

    await part("ROL-06", async () => {
      const flame = await ctx.ensureItem(mage, `${PHB}phbsplSacredFlam`, atWill);
      for ( const t of [zombi, fighter] ) {
        await script(WATCH_GM);
        const start = Date.now();
        const u = await ctx.use({ tokenId: mage.id, itemId: flame, targetTokenIds: [t.id] });
        const r = await ctx.settle(u.usageMessageId, { timeoutMs: 30000 });
        const seconds = (Date.now() - start) / 1000;
        const windows = await script(UNWATCH_GM);
        const save = targetOf(r, t)?.save;
        ctx.expect(Number.isFinite(save?.total) && (seconds < 15), `ROL-06: ${t.name}'s save is rolled at once (${save?.total}, ${seconds.toFixed(1)} s)`);
        ctx.expect(!windows.length, `ROL-06: no roll window on the GM's client for ${t.name} (${JSON.stringify(windows)})`);
      }
    });

    await part("ROL-10", async () => {
      await pause(1500);
      const since = await ctx.lastMessageId();
      const r = await ctx.engine("rollCheck", { tokenId: fighter.id, skill: "ath" });
      await pause(4000);
      const after = await ctx.messagesSince(since);
      const rolls = after.filter(m => (m.rolls ?? []).length);
      const others = after.filter(m => !(m.rolls ?? []).length);
      ctx.expect(Number.isFinite(r?.total) && (rolls.length === 1), `ROL-10: one free Athletics check (${r?.total}, ${rolls.length} roll message(s))`);
      const target = rolls[0]?.rolls?.[0]?.options?.target ?? null;
      ctx.expect(!Number.isFinite(target), `ROL-10: no DC on the roll (${target})`);
      ctx.expect(!others.length && !rolls.some(m => m.flags?.[MODULE_ID]?.resolution),
        `ROL-10: the engine posts no verdict after it (${others.map(m => m.type ?? m.id).join(", ") || "nothing"})`);
    });

    await part("ROL-46", async () => {
      // Sacred Flame (ROL-06) may have dropped the Guerrier: a creature at 0 Hit Points fails without a roll.
      await ctx.setHp(fighter, Math.max(hp0.get(fighter.id) ?? 0, 30));
      for ( const st of ["unconscious", "prone", "incapacitated"] ) await ctx.removeStatusEffects(fighter, st).catch(() => {});
      await pause(1000);
      const sphere = await ctx.ensureItem(mage, `${PHB}phbsplOtilukesRe`, atWill);
      ctx.restore(() => ctx.removeEffectsNamed(fighter, /sph[eè]re|sphere/i).catch(() => {}));
      ctx.restore(() => ctx.removeStatusEffects(mage, "concentrating").catch(() => {}));
      const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
      const using = ctx.use({ tokenId: mage.id, itemId: sphere, activityType: "save", targetTokenIds: [fighter.id], consume: false });
      let asked = null;
      for ( const stop = Date.now() + 15000; !asked && (Date.now() < stop); ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 1500, details: true }).catch(() => null);
        asked = (r?.windows ?? []).find(d => /consent|willing/i.test(`${d.title ?? ""} ${d.content ?? d.text ?? ""}`)) ?? null;
      }
      ctx.expect(!!asked, "ROL-46: the question whether the Guerrier is willing is asked");
      const u = await using;
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 });
      const save = targetOf(r, fighter)?.save;
      ctx.expect(!!save && (save.auto !== "willing") && Number.isFinite(save.total),
        `ROL-46: no answer — the Guerrier resists and rolls (${JSON.stringify(save)})`);
      await ctx.removeEffectsNamed(fighter, /sph[eè]re|sphere/i).catch(() => {});
      await ctx.removeStatusEffects(mage, "concentrating").catch(() => {});
    });

    await part("ROL-154", async () => {
      const grid = await ctx.gridSize();
      const f = homes[1][1];
      await ctx.call("move-token", { tokenId: paladin.id, x: f.x + grid, y: f.y });
      await pause(800);
      let skill = null;
      for ( const s of ["ath", "itm", "ins", "prc", "rel", "per", "med"] ) {
        const aids = await ctx.engine("skillAids", { tokenId: fighter.id, skill: s });
        if ( aids.some(a => (a.kind === "help") && (a.helper === "Paladin")) ) { skill = s; break; }
      }
      if ( !ctx.expect(!!skill, "ROL-154: the Paladin, next to the Guerrier, offers Help on a skill he is proficient in") ) return;
      const far = await (async () => {
        await ctx.call("move-token", { tokenId: paladin.id, x: f.x + 4 * grid, y: f.y });
        await pause(800);
        const aids = await ctx.engine("skillAids", { tokenId: fighter.id, skill });
        await ctx.call("move-token", { tokenId: paladin.id, x: f.x + grid, y: f.y });
        await pause(800);
        return aids.some(a => (a.kind === "help") && (a.helper === "Paladin"));
      })();
      ctx.expect(!far, "ROL-154: 20 feet away, the Paladin offers no Help");
      const out = await script(`
        const actor = canvas.tokens.get(${JSON.stringify(fighter.id)}).actor;
        const done = actor.rollSkill({ skill: ${JSON.stringify(skill)} }, { configure: true });
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        let app = null;
        for ( let i = 0; (i < 40) && !app; i++ ) {
          app = Array.from(foundry.applications.instances.values()).find(a => (a.config?.subject === actor) && a.rendered && a.element?.querySelector(".dnd5e-combat-aid"));
          if ( !app ) await sleep(250);
        }
        if ( !app ) return { error: "no roll window with aids" };
        const button = app.element.querySelector('.dnd5e-combat-aid[data-aid^="help."]');
        if ( !button ) return { error: "no Help button", aids: Array.from(app.element.querySelectorAll(".dnd5e-combat-aid")).map(b => b.dataset.aid) };
        button.click();
        for ( let i = 0; (i < 40) && !app.config.advantage; i++ ) await sleep(250);
        await sleep(500);
        const mode = app.config.rolls?.[0]?.options?.advantageMode;
        const adv = app.element.querySelector('button[data-action="advantage"]');
        const advDefault = !!adv && (adv.autofocus || adv.classList.contains("default") || adv.hasAttribute("autofocus"));
        adv?.click();
        const rolls = await done;
        return { advantage: !!app.config.advantage, mode, adv: CONFIG.Dice.D20Roll.ADV_MODE.ADVANTAGE, advDefault,
          formula: rolls?.[0]?.formula ?? null, dice: rolls?.[0]?.dice?.[0]?.results?.length ?? null };`);
      if ( !ctx.expect(!out?.error, `ROL-154: the Guerrier's roll window offers Help (${JSON.stringify(out)})`) ) return;
      ctx.expect(out.advantage && (out.mode === out.adv), `ROL-154: granted, the window turns to Advantage (mode ${out.mode}, default button ${out.advDefault})`);
      ctx.expect(/kh|adv/.test(out.formula ?? "") && (out.dice === 2), `ROL-154: the check is rolled with Advantage (${out.formula}, ${out.dice} d20)`);
    });

    await part("ROL-125", async () => {
      await ctx.startCombat([fighter, zombi]);
      const r = await ctx.engine("groupRoll", { tokenIds: [fighter.id], type: "initiative", combat: ctx.ownCombat, label: "DAS test — initiative" });
      const total = r?.entries?.[0]?.total;
      await pause(1500);
      const s = await ctx.combat();
      const combat = s.combat ?? s.combats?.[0] ?? s;
      const init = combat.combatants?.find(x => x.tokenId === fighter.id)?.initiative;
      ctx.expect(Number.isFinite(total) && (init === total), `ROL-125: the Initiative request's total becomes the Guerrier's Initiative (${total} → ${init})`);
    });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
