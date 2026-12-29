/**
 * Familiars (SPEC §107), world `dnd-6`. The Wizard receives Find Familiar (Player's Handbook); the familiar is summoned by
 * `api.mcp.summonAt` (the supplied creature: the world's Stirge, to import nothing). Checks:
 *  - on summoning: recognized as a familiar, vision enabled, basic actions without the unarmed strike (Help included);
 *  - out of combat: dismissal into the pocket dimension (token removed, pocket noted with its HP); the recall refused too far
 *    and on an occupied cell; accepted at two cells (token recreated, same HP, vision and basic actions, pocket empty);
 *  - in combat, on the Wizard's turn: dismissal costs its action (budget), the recall then asks for it again — "Use
 *    anyway" (soft-mode window on the GM's side) — and the familiar enters combat with its own Initiative.
 * Restores combat, pocket, lent items; removes the familiar.
 */
const SPELL = "Compendium.dnd-players-handbook.spells.Item.phbsplFindFamili";
const CREATURE = "Actor.mmStirge00000000";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "familier — actions de base, vision, poche dimensionnelle",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien or Zombi missing: not applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const spellId = await ctx.ensureItem(wizard, SPELL);
    const grid = await ctx.gridSize();
    const home = await ctx.position(wizard);
    const tokens0 = new Set(tokens.map(t => t.id));
    ctx.restore(async () => {
      await ctx.engine("familiar", { tokenId: wizard.id, clear: true }).catch(() => {});
      for ( const t of (await ctx.liveTokens()).filter(t => !tokens0.has(t.id)) ) {
        await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      }
    });
    const state = id => ctx.engine("familiar", { tokenId: id });
    const familiarsNow = async () => (await ctx.liveTokens()).filter(t => !tokens0.has(t.id));
    const center = (cx, cy) => ({ x: home.x + (cx * grid) + (grid / 2), y: home.y + (cy * grid) + (grid / 2) });

    // 1. The summoning.
    const s = await ctx.engine("summonAt", { tokenId: wizard.id, itemId: spellId, actorUuid: CREATURE, x: home.x + (2 * grid), y: home.y });
    await pause(2500);
    const fam = s?.tokens?.[0];
    if ( !ctx.expect(!!fam, `the familiar is summoned (${fam?.name ?? "nothing"})`) ) return;
    let st = await state(fam.id);
    ctx.expect(st.familiar === true, "recognized as a familiar");
    ctx.expect(st.sight === true, "vision enabled on its token");
    ctx.expect(st.basics.includes("help") && st.basics.includes("dodge") && !st.basics.includes("unarmed"),
      `basic actions without the attack (${st.basics.join(", ")})`);
    ctx.expect(st.canPocket === true, "the GM can dismiss it");
    const hp0 = (await ctx.engine("stats", { tokenId: fam.id })).hp.value;

    // 2. Out of combat: the pocket, then the recall.
    const out = await ctx.engine("familiarPocket", { tokenId: fam.id });
    await pause(1500);
    ctx.expect(out.done === true, "dismissed into the pocket dimension");
    ctx.expect(!(await familiarsNow()).length, "its token is removed from the scene");
    st = await state(wizard.id);
    ctx.expect(!!st.pocket && (st.pocket.hp === null || st.pocket.hp === hp0), `the Magicien's pocket keeps it (${JSON.stringify(st.pocket)})`);
    ctx.expect(st.canRecall === true, "the Magicien can call it back");
    const far = await ctx.engine("familiarRecall", { tokenId: wizard.id, point: center(9, 0) });
    ctx.expect(!far.done && !!far.refusal, `at 45 ft: refused (${far.refusal})`);
    const busy = await ctx.engine("familiarRecall", { tokenId: wizard.id, point: center(0, 0) });
    ctx.expect(!busy.done && !!busy.refusal, `on the Magicien's square: refused (${busy.refusal})`);
    const back = await ctx.engine("familiarRecall", { tokenId: wizard.id, point: center(0, 2) });
    await pause(2000);
    ctx.expect(back.done === true, "called back two squares away");
    const again = (await familiarsNow())[0];
    if ( !ctx.expect(!!again, "its token is back") ) return;
    st = await state(again.id);
    ctx.expect(st.familiar && st.sight && st.basics.includes("help") && !st.basics.includes("unarmed"), "still a familiar, vision and basic actions");
    ctx.expect((await ctx.engine("stats", { tokenId: again.id })).hp.value === hp0, `same HP (${hp0})`);
    ctx.expect(!(await state(wizard.id)).pocket, "the pocket is empty");

    // 3. In combat, on the Wizard's turn.
    await ctx.startCombat([wizard, zombi]);
    const combat = await ctx.combat();
    for ( const [t, value] of [[wizard, 20], [zombi, 10]] ) {
      const cb = (combat.combatants ?? []).find(x => (x.tokenId === t.id) || (x.name === t.name));
      if ( cb ) await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: cb.id, value });
    }
    await pause(1000);
    const inCombat = await ctx.engine("familiarPocket", { tokenId: again.id });
    await pause(1500);
    ctx.expect(inCombat.done === true, "in combat: dismissed");
    const budget = await ctx.engine("budget", { tokenId: wizard.id });
    ctx.expect(budget?.action === 0 || budget?.action === false, `the Magicien's action is spent (${JSON.stringify(budget)})`);
    // The recall asks for an action again: the soft-mode window opens on the GM's side, we answer "Use anyway".
    const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    const pending = ctx.engine("familiarRecall", { tokenId: wizard.id, point: center(2, 0) }).catch(err => ({ error: String(err) }));
    const d = (await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 6000 }).catch(() => null))?.windows?.[0];
    ctx.expect(!!d, `without an action, the recall asks for confirmation (${d?.title ?? "no window"})`);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "go" });
    const recalled = await pending;
    await pause(2500);
    ctx.expect(recalled.done === true, "called back anyway");
    const third = (await familiarsNow())[0];
    const cbs = (await ctx.combat()).combatants ?? [];
    const joined = third ? cbs.find(c => c.tokenId === third.id) : null;
    ctx.expect(!!joined, `it rejoins the combat (initiative ${joined?.initiative ?? "?"})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
