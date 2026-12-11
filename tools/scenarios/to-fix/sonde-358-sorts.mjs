/**
 * Core#358 step 2 — probe, written before any fix (it fails on the current code). Spell arena (Lanceur, Cible, Cible voisine).
 *  1. Empowered Evocation adds the Intelligence modifier to ONE damage roll of an Evocation spell: Scorching Ray (three rays, the
 *     target at AC 1) — exactly one ray's damage carries the engine's "Empowered Evocation" part.
 *  2. Radiant Soul ("you can add… against one of the spell's targets") on Fireball over the Cible and the Cible voisine: the caster is
 *     asked before the damage roll.
 *  3. Arcane Overload, Power Surge ("you can add your Proficiency Bonus to one damage roll", once per Long Rest) on the same Fireball:
 *     asked before the damage roll. Needs Arcana Unleashed in the bench world (ACTIVER=dnd-arcana-unleashed), otherwise skipped.
 * The Lanceur is an NPC: its windows open on the GM's client. Read-only for the engine; lent items, abilities, AC and HP restored.
 */
import { ARENE_SORTS } from "../../lib/stages.mjs";
import { answerChoice, aun, available, openDialogs } from "../../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const SRD = "Compendium.dnd5e";
const PHB = "Compendium.dnd-players-handbook";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "sonde-358-sorts — optional bonus damage on spells: Empowered Evocation once per cast, Radiant Soul and Power Surge asked on a save spell (Core#358)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Lanceur", "Cible", "Cible voisine"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Lanceur, Cible, Cible voisine required (tools/arene-sorts.mjs): not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const second = await ctx.token("Cible voisine");
    const grid = ARENE_SORTS.grid;
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const casterData = await ctx.call("get-actor", { actorId: caster.actorId });
    const targetData = await ctx.call("get-actor", { actorId: target.actorId });
    const abilities = casterData?.system?.abilities ?? {};
    const ac = { calc: targetData?.system?.attributes?.ac?.calc ?? "default", flat: targetData?.system?.attributes?.ac?.flat ?? null };
    ctx.restore(async () => {
      await ctx.call("update-actor", { actorId: caster.actorId, actorData: { "system.abilities.int.value": abilities.int?.value ?? 10,
        "system.abilities.cha.value": abilities.cha?.value ?? 10 } }).catch(() => {});
      await ctx.call("update-actor", { actorId: target.actorId, actorData: { "system.attributes.ac.calc": ac.calc, "system.attributes.ac.flat": ac.flat } }).catch(() => {});
      for ( const t of [target, second] ) await ctx.setHp(t, 999).catch(() => {});
    });
    await ctx.call("update-actor", { actorId: caster.actorId, actorData: { "system.abilities.int.value": 18, "system.abilities.cha.value": 18 } });
    await ctx.call("update-actor", { actorId: target.actorId, actorData: { "system.attributes.ac.calc": "flat", "system.attributes.ac.flat": 1 } });
    const bonusNames = d => (d.flags?.[MODULE_ID]?.bonuses ?? []).map(b => b.name ?? b.key ?? "");

    // --- 1. Empowered Evocation: one damage roll per cast -----------------------------------------------------------------------------------
    {
      const ray = await ctx.ensureItem(caster, `${SRD}.spells24.Item.phbsplScorchingR`, { system: { method: "atwill" } });
      await ctx.ensureItem(caster, `${SRD}.classes24.Item.phbwzdEmpoweredE`);
      await pause(800);
      let damages = null;
      for ( let i = 0; (i < 4) && !damages; i++ ) {
        await ctx.setHp(target, 999);
        const since = await ctx.lastMessageId();
        const used = await ctx.use({ tokenId: caster.id, itemId: ray, activityType: "attack", consume: false, targetTokenIds: [target.id] });
        if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        for ( const until = Date.now() + 60000; Date.now() < until; await pause(1000) ) {
          const chained = (await ctx.messagesSince(since)).filter(m => (m.type === "usage") && (m.flags?.[MODULE_ID]?.projectileOf ?? m.flags?.projectileOf));
          const steps = chained.map(m => (m.flags?.[MODULE_ID] ?? m.flags)?.resolution?.step);
          if ( (chained.length >= 2) && steps.every(s => ["done", "missed"].includes(s)) ) break;
        }
        await pause(2500);
        const found = (await ctx.messagesSince(since)).filter(m => m.type === "damage");
        ctx.log(`Scorching Ray cast ${i + 1}: ${found.length} damage roll(s), bonuses ${JSON.stringify(found.map(bonusNames))}`);
        if ( found.length >= 2 ) damages = found;
      }
      if ( ctx.expect(!!damages, "Scorching Ray: at least two rays hit (4 casts)") ) {
        const withBonus = damages.filter(d => bonusNames(d).some(n => /Empowered|améliorée/i.test(n)));
        ctx.expect(withBonus.length === 1, `Empowered Evocation on exactly one of ${damages.length} ray damage rolls (${withBonus.length})`);
      }
    }

    // --- 2 and 3. Radiant Soul, Power Surge on Fireball ------------------------------------------------------------------------------------
    {
      const arcana = await available(ctx);
      await ctx.ensureItem(caster, `${PHB}.classes.Item.phbwlkRadiantSou`);
      if ( arcana ) await ctx.ensureItem(caster, aun("feats", "aunArcaneOverlB1"));
      else ctx.log("dnd-arcana-unleashed inactive: Power Surge not probed (ACTIVER=dnd-arcana-unleashed)");
      const fireball = await ctx.ensureItem(caster, `${SRD}.spells24.Item.phbsplFireball00`, { system: { method: "atwill" } });
      await pause(800);
      const t = await ctx.position(target);
      const s = await ctx.position(second);
      const known = await openDialogs(ctx);
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: caster.id, itemId: fireball, activityType: "save", consume: false, targetTokenIds: [],
        area: { shape: "circle", x: (t.x + s.x) / 2 + grid / 2, y: t.y + grid / 2, radius: grid } }).catch(err => ({ error: err.message }));
      // Any window that names one of the two bonuses, answered with its first button.
      const asked = await answerChoice(ctx, /Radiant Soul|Âme radieuse|Power Surge|Arcane Overload/i, buttons => buttons[0]?.action ?? null, { ms: 25000, known });
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 60000 }).catch(() => null);
      await pause(2500);
      const damage = (await ctx.messagesSince(since)).filter(m => m.type === "damage").at(-1);
      const rolls = damage ? await script(`return (game.messages.get(args.id)?.rolls ?? []).map(r => ({ formula: r.formula, type: r.options?.type ?? null }));`, { id: damage.id }) : [];
      ctx.log(`Fireball: ${JSON.stringify({ error: used?.error ?? null, asked: asked && { title: asked.title, buttons: asked.buttons },
        bonuses: damage ? bonusNames(damage) : null, targets: (damage?.targets ?? []).map(x => x.name), rolls })}`);
      ctx.expect(!!damage, "Fireball: a damage roll");
      ctx.expect(!!asked && /Radiant Soul|Âme radieuse/i.test(asked.text), "Radiant Soul: asked before Fireball's damage roll");
      if ( arcana ) ctx.expect(!!asked && /Power Surge|Arcane Overload/i.test(asked.text), "Power Surge: asked before Fireball's damage roll");
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
