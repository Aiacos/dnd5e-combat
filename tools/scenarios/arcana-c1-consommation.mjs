/**
 * Arcana Unleashed, bench campaign C1 (theme A, checks 3 and 5): what the Core makes a feature spend without dnd5e's window.
 *  1. Grave Power (check 5; Necromancer 6, its ModifyItem advancement played on Arcane Recovery as dnd5e plays it): at 0
 *     Exhaustion, Arcane Recovery is still used (the data's Exhaustion consumption left out, `exhaustionOnUse`), its use spent,
 *     Exhaustion 0; at 2, used → Exhaustion 1.
 *  2. Ring of Dedicated Focus (check 3, Hit Dice): the Magicien concentrating (Fly) takes a hit it can't hold (temporary hit points
 *     first, DC 25) → the ring's question; accepted → one Hit Point Die spent, no more.
 *  3. Diamond Staff (check 3, `pays` with `cost: 2`): the Guerrier hits the Bandit with the staff → Stunning Hit offered; accepted
 *     → two charges spent, the Bandit's Constitution save played.
 * Arène de test: Magicien, Guerrier, Bandit. Items lent (`lend`), the advancement's clones removed with them.
 * Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Restored: lent items, HP, Temporary Hit
 * Points, Hit Dice, Exhaustion, Arcane Recovery, concentration, the Bandit's conditions.
 */
import { answerChoice, applyModifyItem, aun, available, buttonLike, keepVitals, lend, openDialogs, readItem, setSlots, vitals } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
/** The first option after the refusal ("No", "Keep"…): accepted. */
const accept = buttons => buttons[1]?.action ?? null;

export default {
  name: "Arcana Unleashed C1 — consommation sans fenêtre : Grave Power (Épuisement), Ring of Dedicated Focus (dé de vie), Diamond Staff (2 charges)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactive: not applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Guerrier", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Guerrier or Bandit missing: not applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    await keepVitals(ctx, wizard);
    const setExhaustion = n => ctx.call("update-actor", { actorId: wizard.actorId, actorData: { "system.attributes.exhaustion": n } });

    // 1. Grave Power.
    const recovery = await ctx.itemId(wizard.id, "arcane-recovery");
    const rec0 = await readItem(ctx, wizard, recovery);
    const setRecovery = spent => ctx.call("upsert-actor-item", { actorId: wizard.actorId, itemData: { "system.uses.spent": spent }, match: { path: "_id", value: recovery } });
    ctx.restore(() => setRecovery(rec0.uses.spent));
    const grave = await lend(ctx, wizard, aun("subclasses", "aunGravePower000"));
    const made = await applyModifyItem(ctx, wizard, grave.itemId, "bQ60shzNektNYSL6");
    ctx.log(`Grave Power advancement played: ${JSON.stringify(made)}`);
    const activity = (await ctx.call("run-script", { code: `const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      return [...(i?.system.activities ?? [])].map(a => ({ id: a.id, cons: a.consumption.targets.map(c => c.type + ":" + c.value) }));`,
    args: { t: wizard.id, i: recovery } }))?.result ?? [];
    ctx.log(`Arcane Recovery, activities: ${JSON.stringify(activity)}`);
    ctx.expect(activity.some(a => a.cons.some(c => c.startsWith("attribute"))), "the advancement adds the Exhaustion consumption to Arcane Recovery");
    for ( const [level, after] of [[0, 0], [2, 1]] ) {
      await setRecovery(0);
      await setExhaustion(level);
      await pause(500);
      const used = await ctx.use({ tokenId: wizard.id, itemId: recovery, activityId: activity[0]?.id, consume: true }).catch(err => ({ error: err.message }));
      await pause(2500);
      const v = await vitals(ctx, wizard);
      const spent = (await readItem(ctx, wizard, recovery))?.uses?.spent;
      ctx.log(`Exhaustion ${level}: ${JSON.stringify(used).slice(0, 200)}`);
      ctx.expect(!used?.error && (spent === 1), `Exhaustion ${level}: Arcane Recovery used, its use spent (${spent})`);
      ctx.expect(v.exhaustion === after, `Exhaustion ${level} → ${after} (${v.exhaustion})`);
    }
    await setExhaustion(0);

    // 2. Ring of Dedicated Focus.
    await lend(ctx, wizard, aun("items", "aunRingofDediccN"), { ready: true });
    await setSlots(ctx, wizard, { spell3: 2 });
    const fly = await ctx.itemId(wizard.id, "fly");
    ctx.restore(() => ctx.removeEffectsNamed(wizard, /^(Fly|Vol|Concentrat)/i).catch(() => {}));
    await ctx.use({ tokenId: wizard.id, itemId: fly, consume: false, targetTokenIds: [wizard.id], usageConfig: { spell: { slot: "spell3" } } });
    await pause(2500);
    await ctx.call("update-actor", { actorId: wizard.actorId, actorData: { "system.attributes.hp.temp": 100 } });
    const v0 = await vitals(ctx, wizard);
    let ring = null;
    for ( let n = 0; (n < 3) && !ring; n++ ) {
      const known = await openDialogs(ctx);
      await ctx.engine("hurt", { tokenId: wizard.id, amount: 50 });
      ring = await answerChoice(ctx, /Dedicated Focus/, accept, { ms: 15000, known });
    }
    ctx.log(`Ring of Dedicated Focus: ${JSON.stringify(ring)}`);
    ctx.expect(!!ring, "Ring of Dedicated Focus: the question comes after the failed concentration save");
    await pause(3000);
    const v1 = await vitals(ctx, wizard);
    ctx.expect(v1.hd === v0.hd - 1, `a single hit die spent (${v0.hd} → ${v1.hd})`);

    // 3. Diamond Staff.
    const staff = await lend(ctx, fighter, aun("items", "aunDiamondStaftz"), { ready: true });
    ctx.restore(async () => { for ( const s of ["stunned", "incapacitated"] ) await ctx.call("set-status", { tokenId: bandit.id, statusId: s, active: false }).catch(() => {}); });
    ctx.restore(() => ctx.removeEffectsNamed(bandit, /Stun|Étourdi/i).catch(() => {}));
    const charges0 = (await readItem(ctx, fighter, staff.itemId))?.uses?.spent ?? 0;
    let hit = null;
    for ( let n = 0; (n < 10) && !hit; n++ ) {
      const known = await openDialogs(ctx);
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: fighter.id, itemId: staff.itemId, activityId: "vpZ3Ovb0qNce3YW6", targetTokenIds: [bandit.id] });
      const asked = await answerChoice(ctx, /Diamond Staff|Stunning Hit/, buttonLike(/Diamond Staff/), { ms: 25000, known });
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      if ( r?.targets?.find(t => t.name === "Bandit")?.hit !== true ) continue;
      await pause(2500);
      hit = { asked, msgs: await ctx.messagesSince(since) };
    }
    if ( !ctx.expect(!!hit, "the Guerrier hits the Bandit with the staff (10 tries)") ) return;
    ctx.log(`Diamond Staff: ${JSON.stringify(hit.asked)}`);
    ctx.expect(!!hit.asked, "Stunning Hit offered on hit");
    const charges = (await readItem(ctx, fighter, staff.itemId))?.uses?.spent ?? 0;
    ctx.expect(charges === charges0 + 2, `two charges spent (${charges0} → ${charges})`);
    ctx.expect(hit.msgs.some(m => (m.type === "save") && /Bandit/.test(m.alias ?? "")), `the Bandit's Constitution save played (${hit.msgs.map(m => m.type).join(", ")})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
