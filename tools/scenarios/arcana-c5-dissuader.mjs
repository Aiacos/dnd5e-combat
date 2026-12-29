/**
 * Arcana Unleashed, bench campaign C5 (check 36; family 2, Dissuader Repel): the Dissuader, equipped and attuned by the Guerrier.
 *  36. Dissuading Aura (`triggers` enter/turnEnd `replay` of "Dissuading Aura Save"):
 *      - the 30-foot Emanation is posed on the bearer and attached to him; he walks: it follows;
 *      - the Bandit walks into it, his Wisdom save forced to 1 → Frightened, the data's effect (`disabled: true` in the item)
 *        enabled on him.
 *  Repel (`onApproach`, the activity's range made "self"), in combat, the Bandit's turn:
 *      - the Bandit walks past the Guerrier: stopped in the first square within 5 feet, the question "approaches you"; Repel taken,
 *        the Strength saves forced to 1 → the Bandit pushed away (up to 30 feet), his walk does not resume; Repel's use (1 per
 *        dawn) spent;
 *      - no use left: no question, the walk goes on;
 *      - its use back, the question declined → the walk goes on to its end;
 *      - the Magicien (an ally) walks up to the Guerrier: no question.
 * Arène de test: Guerrier, Magicien, Bandit. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Restored: lent item, regions, effects, positions, HP, combat.
 */
import { answerChoice, aun, available, buttonLike, lend, openDialogs } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const AURA = "sfhYAB3hkwYoFsOy";
const REPEL = "KvHAPfJlexViNI2O";
const FRIGHTENED = "u42G5xyZ1F9QCbw8";

export default {
  name: "Arcana Unleashed C5 — Dissuader : l'aura suit le porteur, Effrayé activé, Repel à l'approche",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactive: not applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier, Magicien or Bandit missing: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of [fighter, mage, bandit] ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const regions = [];
    ctx.restore(async () => {
      await script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
      for ( const id of regions ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      await ctx.removeEffectsFrom(bandit, "dissuader").catch(() => {});
      await ctx.call("set-status", { tokenId: bandit.id, statusId: "frightened", active: false }).catch(() => {});
      await ctx.call("set-status", { tokenId: bandit.id, statusId: "prone", active: false }).catch(() => {});
      for ( const t of [fighter, mage, bandit] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (12 * grid), y: rect.y + (6 * grid) };
    const place = (t, dx, dy=0) => ctx.call("move-token", { tokenId: t.id, x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), elevation: 0 });
    const cell = (dx, dy) => script(`return canvas.grid.getOffset({ x: args.x + 1, y: args.y + 1 });`, { x: anchor.x + (dx * grid), y: anchor.y + (dy * grid) });
    const at = async t => { const p = await ctx.position(t); return { col: Math.round((p.x - anchor.x) / grid), row: Math.round((p.y - anchor.y) / grid) }; };
    const gap = async () => { const a = await at(bandit); return Math.max(Math.abs(a.col), Math.abs(a.row)); };

    const staff = (await lend(ctx, fighter, aun("items", "aunDissuader6CCG"), { ready: true })).itemId;
    await pause(1500);
    const usesLeft = () => script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.activities.get(args.a)?.uses?.value ?? null;`,
      { t: fighter.id, i: staff, a: REPEL });
    const repelRange = await script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.activities.get(args.a)?.range?.units ?? null;`,
      { t: fighter.id, i: staff, a: REPEL });
    ctx.expect(repelRange === "self", `data fix: the range of Repel is « personnelle » (${repelRange})`);
    await place(fighter, 0); await place(mage, 0, 8); await place(bandit, 10, 0);
    await pause(1200);

    // --- 36. Dissuading Aura -----------------------------------------------------------------------------------------------------------
    const aura = await ctx.engine("use", { tokenId: fighter.id, itemId: staff, activityId: AURA }).catch(err => ({ error: err.message }));
    for ( const r of aura?.regions ?? [] ) regions.push(r.id);
    ctx.log(`Dissuading Aura: ${JSON.stringify(aura)}`);
    const [zone] = aura?.regions ?? [];
    if ( ctx.expect(!!zone, `the emanation is placed (${aura?.error ?? `${aura?.regions?.length} region`})`) ) {
      ctx.expect((zone.shapes.join() === "emanation") && (zone.attachedTo === fighter.id), `emanation attached to the bearer (${zone.shapes.join()}, ${zone.attachedTo})`);
      const center = () => script(`const r = canvas.scene.regions.get(args.id); const b = r?.bounds; return b ? { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) } : null;`, { id: zone.id });
      const c0 = await center();
      await place(fighter, 0, 2);
      await pause(2000);
      const c1 = await center();
      ctx.log(`aura centre: ${JSON.stringify(c0)} → ${JSON.stringify(c1)}`);
      ctx.expect(!!c0 && !!c1 && (Math.abs((c1.y - c0.y) - (2 * grid)) < 2), "the bearer walks 3 m: the aura follows them");
      await place(fighter, 0);
      await pause(1500);
      await ctx.setHp(bandit, 300);
      const since = await ctx.lastMessageId();
      await rig(1, 1);
      await place(bandit, 4, 0);
      let frightened = null;
      for ( let i = 0; (i < 10) && !frightened; i++ ) {
        await pause(1000);
        frightened = (await ctx.effectsFrom(bandit, "dissuader")).find(e => e.statuses.includes("frightened")) ?? null;
      }
      await unrig();
      const replays = (await ctx.messagesSince(since)).filter(m => (m.type === "usage") && m.flags?.["dnd5e-combat"]?.areaTick);
      ctx.log(`Bandit in the aura: ${replays.length} replay(s), effect ${JSON.stringify(frightened)}`);
      ctx.expect(replays.some(m => m.flags["dnd5e-combat"].areaTick.event === "enter"), "the Bandit enters the aura: the Wisdom save replays");
      ctx.expect(!!frightened && !frightened.disabled, `save failed: Effrayé, the data effect (disabled in the item) active on them (${frightened ? `disabled ${frightened.disabled}` : "missing"})`);
    }
    for ( const id of regions.splice(0) ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
    await ctx.removeEffectsFrom(bandit, "dissuader").catch(() => {});
    await ctx.call("set-status", { tokenId: bandit.id, statusId: "frightened", active: false }).catch(() => {});
    await pause(1000);

    // --- Repel -------------------------------------------------------------------------------------------------------------------------------
    await place(fighter, 0); await place(bandit, 6, 0); await place(mage, 0, 8);
    await pause(1000);
    await ctx.startCombat([fighter, mage, bandit]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [tok, init] of [[mage, 20], [bandit, 15], [fighter, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => {
      for ( let i = 0; (i < 6) && ((await current()) !== token.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1300); }
      return (await current()) === token.id;
    };
    /** `walker` walks to (col, row) of the anchor; `pick` answers the question if one comes. Returns the question, where he stands. */
    const approach = async (walker, col, row, pick, { rigged=false }={}) => {
      const known = await openDialogs(ctx);
      const target = await cell(col, row);
      const walking = ctx.engine("move", { tokenId: walker.id, cell: target }, { timeoutMs: 90000 }).catch(err => ({ error: err.message }));
      const asked = await answerChoice(ctx, /Repel|approche|approach|Dissuader|Reaction|Réaction/i,
        (buttons, d) => buttons.some(b => /Repel/.test(b.label ?? "")) ? pick(buttons, d) : null,
        { ms: 15000, known, before: rigged ? () => rig(1, 6) : null });
      if ( asked ) ctx.log(`  question: ${asked.title} — ${asked.buttons.join(" / ")}`);
      if ( asked && !asked.buttons.some(b => /Repel/.test(b)) ) return { asked: null, other: asked, walked: await walking, at: await at(walker) };
      const walked = await walking;
      await pause(4000);
      await unrig();
      return { asked, walked, at: await at(walker) };
    };

    // Each walk on a turn of its own (30 feet of Speed): from (3, 1) to (-1, 1), along the Guerrier at (0, 0) — 20 feet, never leaving his
    // reach (no Opportunity Attack question to mistake for Repel's).
    const fresh = async () => { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1200); return turnOf(bandit); };
    if ( await turnOf(bandit) ) {
      await ctx.setHp(bandit, 300);
      await place(bandit, 3, 1);
      await pause(1000);
      const uses0 = await usesLeft();
      const taken = await approach(bandit, -1, 1, buttonLike(/Repel/), { rigged: true });
      ctx.log(`Repel taken: ${JSON.stringify({ asked: taken.asked && { title: taken.asked.title, buttons: taken.asked.buttons }, at: taken.at })}`);
      ctx.expect(!!taken.asked, "the Bandit passes 1.5 m from the Guerrier: the « s'approche de vous » question comes");
      const dist = await gap();
      ctx.expect(dist >= 3, `Repel, Strength save failed: the Bandit is pushed back (${dist} square(s) from the Guerrier)`);
      ctx.expect(!((taken.at.col === -1) && (taken.at.row === 1)), `their walk does not resume (arrived at ${taken.at.col}, ${taken.at.row}; goal -1, 1)`);
      const uses1 = await usesLeft();
      ctx.expect(uses1 === uses0 - 1, `the Repel use is spent (${uses0} → ${uses1})`);
      const repelZone = await script(`return canvas.scene.regions.filter(r => r.getFlag("dnd5e", "activity")?.endsWith(args.a)).map(r => r.id);`, { a: REPEL });
      regions.push(...(repelZone ?? []));
    }
    // No use left: no question, the walk goes on.
    if ( await fresh() ) {
      await place(bandit, 3, 1);
      await pause(1200);
      const none = await approach(bandit, -1, 1, () => null);
      ctx.log(`without a use: ${JSON.stringify({ asked: !!none.asked, at: none.at })}`);
      ctx.expect(!none.asked, "no use left: no question");
      ctx.expect((none.at.col === -1) && (none.at.row === 1), `the walk goes to the end (${none.at.col}, ${none.at.row})`);
    }
    await script(`const a = canvas.tokens.get(args.t)?.actor; const act = a?.items.get(args.i)?.system.activities.get(args.a);
      if ( act ) await act.update({ "uses.spent": 0 }); return act?.uses?.value ?? null;`, { t: fighter.id, i: staff, a: REPEL });
    if ( await fresh() ) {
      await place(bandit, 3, 1);
      await pause(1200);
      const declined = await approach(bandit, -1, 1, () => null);
      ctx.log(`refusal: ${JSON.stringify({ asked: !!declined.asked, at: declined.at })}`);
      ctx.expect(!!declined.asked, "Repel given back: the question comes back");
      ctx.expect((declined.at.col === -1) && (declined.at.row === 1), `refused: the walk goes to the end (${declined.at.col}, ${declined.at.row})`);
    }
    if ( await turnOf(mage) ) {
      await place(mage, 0, 6);
      await pause(1000);
      const ally = await approach(mage, 1, 1, () => null);
      ctx.log(`ally: ${JSON.stringify({ asked: !!ally.asked, at: ally.at })}`);
      ctx.expect(!ally.asked, "an ally (the Magicien) approaches: no question");
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    void FRIGHTENED;
  }
};
