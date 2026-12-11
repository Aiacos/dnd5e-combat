/**
 * ROLLS spec (prive/specs/ROLLS.md), aids offered in dnd5e's roll window of a check, « Arène de test », GM side:
 *  1. ROL-23: a feature that pays for Advantage with a use (declared `rollAdvantage` with `uses`, as Helpful Friend; a test feat on the
 *     Guerrier, world overlay) — the window opens with Advantage preselected; rolled with Advantage, a use is spent; rolled Normal,
 *     none is.
 *  2. ROL-156: Guidance asked from the window — the Paladin, next to the Guerrier, carries the cantrip (lent): granted, the Paladin
 *     concentrates, the Guidance effect is on the Guerrier before the roll, and the check's formula has the 1d4.
 * Settings, items, effects and tokens put back.
 */
const MODULE_ID = "dnd5e-combat";
const FRIEND = "essai-ami-serviable";
const FRIEND_ACTIVITY = "essaiAmiServ0001";
const pause = ms => new Promise(r => setTimeout(r, ms));

/** On the GM's client: opens the actor's check window, optionally clicks an aid, then a roll button; returns what was seen. */
const WINDOW = `
  const actor = canvas.tokens.get(args.tokenId).actor;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const done = actor.rollSkill({ skill: args.skill }, { configure: true });
  let app = null;
  for ( let i = 0; (i < 40) && !app; i++ ) {
    app = Array.from(foundry.applications.instances.values()).find(a => (a.config?.subject === actor) && a.rendered);
    if ( !app ) await sleep(250);
  }
  if ( !app ) return { error: "no roll window" };
  const out = { advantage: !!app.config.rolls?.[0]?.options?.advantage };
  if ( args.aid ) {
    const button = app.element.querySelector('.dnd5e-combat-aid[data-aid^="' + args.aid + '."]');
    if ( !button ) return { error: "no aid button", aids: Array.from(app.element.querySelectorAll(".dnd5e-combat-aid")).map(b => b.dataset.aid) };
    button.click();
    for ( let i = 0; i < 60; i++ ) {
      await sleep(250);
      if ( button.isConnected === false || app.element.querySelector('.dnd5e-combat-aid[data-status="granted"]') ) break;
    }
    await sleep(800);
    out.guided = actor.effects.some(e => !e.disabled && /guidance|assistance/i.test(e.name ?? ""));
  }
  app.element.querySelector('button[data-action="' + args.button + '"]')?.click();
  const rolls = await done;
  return { ...out, formula: rolls?.[0]?.formula ?? null, d20: rolls?.[0]?.dice?.[0]?.results?.length ?? null };`;

export default {
  name: "rolls spec — aids in the check window: an Advantage paid by a use, Guidance asked from the window",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Guerrier", "Paladin"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Guerrier and Paladin required: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const paladin = await ctx.token("Paladin");
    const script = async (code, args) => (await ctx.call("run-script", { code: `const args = ${JSON.stringify(args ?? {})};\n${code}` }))?.result;
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before }).catch(() => {})); return r; };
    await setting("heroicInspiration", "off");
    await setting("successAtCost", false);
    const skill = await script(`const s = canvas.tokens.get(args.id).actor.system.skills;
      return ["ath", "itm", "prc", "sur", "ani", "his"].find(k => (s[k]?.proficient ?? s[k]?.value ?? 0) >= 1) ?? "ath";`, { id: fighter.id });
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await pause(800);
    };

    await part("ROL-23", async () => {
      const itemData = { name: "Test: helpful friend", type: "feat", img: "icons/svg/pawprint.svg",
        system: { identifier: FRIEND, activities: { [FRIEND_ACTIVITY]: { _id: FRIEND_ACTIVITY, type: "utility", name: "Helpful",
          activation: { type: "special" }, uses: { max: "3", spent: 0, recovery: [] } } } } };
      await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData, match: { path: "system.identifier", value: FRIEND } });
      const lent = await ctx.itemId(fighter.id, FRIEND);
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: lent }).catch(() => {}));
      const { before } = await ctx.engine("overrideContent", { identifier: FRIEND,
        entry: { rollAdvantage: { on: ["check"], proficient: true, uses: FRIEND_ACTIVITY } } });
      ctx.restore(() => ctx.engine("overrideContent", { identifier: FRIEND, entry: before }).catch(() => {}));
      await pause(800);
      const spent = async () => (((await ctx.call("get-actor", { actorId: fighter.actorId })).items ?? []).find(i => i._id === lent)
        ?.system?.activities?.[FRIEND_ACTIVITY]?.uses?.spent) ?? 0;
      const s0 = await spent();
      const adv = await script(WINDOW, { tokenId: fighter.id, skill, button: "advantage" });
      await pause(2000);
      const s1 = await spent();
      ctx.expect(!adv?.error && adv.advantage, `ROL-23: the window opens with Advantage preselected (${JSON.stringify(adv)})`);
      ctx.expect(/kh|adv/.test(adv?.formula ?? "") && (s1 === s0 + 1), `ROL-23: rolled with Advantage — a use is spent (${s0} → ${s1})`);
      const normal = await script(WINDOW, { tokenId: fighter.id, skill, button: "normal" });
      await pause(2000);
      const s2 = await spent();
      ctx.expect(!/kh|adv/.test(normal?.formula ?? "kh") && (s2 === s1), `ROL-23: rolled Normal — no use spent (${normal?.formula}; ${s1} → ${s2})`);
      await ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: lent }).catch(() => {});
    });

    await part("ROL-156", async () => {
      const r = await ctx.call("list-compendium-entries", { packId: "dnd-players-handbook.spells", nameFilter: "Guidance" }).catch(() => null);
      const entry = (Array.isArray(r) ? r : (r?.entries ?? [])).find(e => /^Guidance$/i.test(e.name ?? ""));
      if ( !ctx.expect(!!entry, "ROL-156: Guidance found in the Player's Handbook") ) return;
      await ctx.ensureItem(paladin, `Compendium.dnd-players-handbook.spells.Item.${entry.id ?? entry._id}`, { system: { method: "atwill" } });
      const grid = await ctx.gridSize();
      const f = await ctx.position(fighter);
      const p = await ctx.position(paladin);
      ctx.restore(() => ctx.call("move-token", { tokenId: paladin.id, x: p.x, y: p.y }).catch(() => {}));
      ctx.restore(() => ctx.removeEffectsNamed(fighter, /guidance|assistance/i).catch(() => {}));
      ctx.restore(() => ctx.removeStatusEffects(paladin, "concentrating").catch(() => {}));
      await ctx.call("move-token", { tokenId: paladin.id, x: f.x + grid, y: f.y });
      await pause(1000);
      const out = await script(WINDOW, { tokenId: fighter.id, skill, aid: "guidance", button: "normal" });
      if ( !ctx.expect(!out?.error, `ROL-156: the window offers the Paladin's Guidance (${JSON.stringify(out)})`) ) return;
      ctx.expect(out.guided, "ROL-156: granted, the Guidance effect is on the Guerrier before the roll");
      ctx.expect(/d4/.test(out.formula ?? ""), `ROL-156: the check's formula has the 1d4 (${out.formula})`);
      const conc = (await ctx.effects(paladin)).some(e => (e.statuses ?? []).includes("concentrating"));
      ctx.expect(conc, "ROL-156: the Paladin concentrates on Guidance (the spell is actually cast)");
    });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
