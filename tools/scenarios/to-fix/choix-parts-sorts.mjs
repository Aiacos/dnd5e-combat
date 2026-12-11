/**
 * Core#358 step 2a — optional bonus damage on spells that hit through a saving throw or an area (DAMAGE.md DAM-03, DAM-05).
 * Spell arena: the Lanceur (an NPC: its windows open on the GM's client) casts at the Cible and the Cible voisine (AC 1, 999 HP).
 * The Lanceur gets Intelligence and Charisma 18, Empowered Evocation, Radiant Soul and — with Arcana Unleashed active in the bench
 * world (ACTIVER=dnd-arcana-unleashed) — Arcane Overload, its uses raised to 3 for the test.
 *  1. Scorching Ray as a Wizard spell: Empowered Evocation on exactly one ray's damage (first damage roll of the cast, no question);
 *     Power Surge offered on the first ray, accepted, then not offered again on the next rays of the same cast; one use spent.
 *  2. Fireball as a Wizard spell over both targets: ONE window for the cast, with a Power Surge box not ticked (it spends a use) and
 *     no Radiant Soul box (Radiant Soul stays automatic until step 2b/2c, its part still on the roll); ticked → the Proficiency Bonus
 *     part on the roll, one use spent; Empowered Evocation on the roll.
 *  3. "None" → no Power Surge part, no use spent. 4. No answer (window timer 4 s) → no Power Surge part, no use spent.
 *  5. Fireball with no class recorded (the NPC has no Wizard class, the spell no source class) → no Empowered Evocation.
 * Lent items, abilities, AC, HP and settings restored.
 */
import { ARENE_SORTS } from "../../lib/stages.mjs";
import { aun, available } from "../../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const SRD = "Compendium.dnd5e";
const PHB = "Compendium.dnd-players-handbook";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "choix-parts-sorts — optional bonus damage on save and area spells: one window per cast, Power Surge asked, Empowered Evocation once per cast (Core#358)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Lanceur", "Cible", "Cible voisine"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Lanceur, Cible, Cible voisine required (tools/arene-sorts.mjs): not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const second = await ctx.token("Cible voisine");
    const grid = ARENE_SORTS.grid;
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", 4]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }).catch(() => {}));
    }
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

    const arcana = await available(ctx);
    if ( !arcana ) ctx.log("dnd-arcana-unleashed inactive: Power Surge not played (ACTIVER=dnd-arcana-unleashed)");
    await ctx.ensureItem(caster, `${SRD}.classes24.Item.phbwzdEmpoweredE`);
    await ctx.ensureItem(caster, `${PHB}.classes.Item.phbwlkRadiantSou`);
    const overload = arcana ? await ctx.ensureItem(caster, aun("feats", "aunArcaneOverlB1")) : null;
    const usesLeft = () => script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.uses.value ?? null;`, { t: caster.id, i: overload });
    const refillUses = () => ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData: { "system.uses.max": "3", "system.uses.spent": 0 }, match: { path: "_id", value: overload } });
    if ( overload ) await refillUses();
    const ray = await ctx.ensureItem(caster, `${SRD}.spells24.Item.phbsplScorchingR`, { system: { method: "atwill", sourceItem: "class:wizard" } });
    const fireball = await ctx.ensureItem(caster, `${SRD}.spells24.Item.phbsplFireball00`, { system: { method: "atwill", sourceItem: "class:wizard" } });
    const setClass = cls => ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData: { "system.sourceItem": cls ? `class:${cls}` : "" }, match: { path: "_id", value: fireball } });
    await pause(800);

    const bonusNames = d => (d.flags?.[MODULE_ID]?.bonuses ?? []).map(b => b.name ?? b.key ?? "");
    const has = (d, re) => bonusNames(d).some(n => re.test(n));
    const SURGE = /Overload|Surge/i;
    const SOUL = /Radiant Soul|radieuse/i;
    const EMPOWERED = /Empowered|améliorée/i;
    const boxes = d => (d.fields ?? []).filter(f => (f.type === "checkbox") && String(f.name ?? "").startsWith("bonus-"));
    const boxLike = (d, re) => boxes(d).find(f => re.test(`${f.label ?? ""} ${f.name ?? ""}`)) ?? null;

    /** Casts, answering each new GM window with `answer(dialog)` (null: left to its timer); the damage cards and the windows seen. */
    const cast = async (use, answer, { rays=false }={}) => {
      for ( const t of [target, second] ) await ctx.setHp(t, 999);
      const known = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
      const seen = [];
      const since = await ctx.lastMessageId();
      let done = false;
      const using = (async () => {
        const u = await ctx.use(use).catch(err => ({ error: err.message }));
        if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 60000 }).catch(() => null);
        if ( rays ) {
          for ( const until = Date.now() + 60000; Date.now() < until; await pause(1000) ) {
            const chained = (await ctx.messagesSince(since)).filter(m => (m.type === "usage") && (m.flags?.[MODULE_ID]?.projectileOf ?? m.flags?.projectileOf));
            const steps = chained.map(m => (m.flags?.[MODULE_ID] ?? m.flags)?.resolution?.step);
            if ( (chained.length >= 2) && steps.every(s => ["done", "missed"].includes(s)) ) break;
          }
        }
        return u;
      })().finally(() => { done = true; });
      for ( let after = 0; after < 3; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...known], waitMs: 1500, details: true }).catch(() => null);
        for ( const d of r?.windows ?? [] ) {
          known.add(d.id);
          seen.push(d);
          const params = answer(d);
          if ( params ) await ctx.call("answer-dialog", { id: d.id, ...params }).catch(() => {});
        }
        if ( done ) after++;
      }
      const u = await using;
      await pause(2000);
      const damages = (await ctx.messagesSince(since)).filter(m => m.type === "damage");
      ctx.log(`cast: ${JSON.stringify({ error: u?.error ?? null, windows: seen.map(d => ({ title: d.title, boxes: boxes(d).map(b => `${b.label ?? b.name}${b.checked ? " ✓" : ""}`) })),
        damages: damages.map(bonusNames) })}`);
      return { damages, seen };
    };
    const t = await ctx.position(target);
    const s = await ctx.position(second);
    const fireballUse = { tokenId: caster.id, itemId: fireball, activityType: "save", consume: false, targetTokenIds: [],
      area: { shape: "circle", x: (t.x + s.x) / 2 + grid / 2, y: t.y + grid / 2, radius: grid } };
    const tickSurge = d => (boxLike(d, SURGE) ? { fields: { [boxLike(d, SURGE).name]: true }, button: "strike" } : null);

    // --- 1. Scorching Ray: Empowered Evocation once per cast; Power Surge offered once per cast -----------------------------------------
    {
      if ( overload ) await refillUses();
      const u0 = overload ? await usesLeft() : null;
      let result = null;
      for ( let i = 0; (i < 4) && !result; i++ ) {
        const r = await cast({ tokenId: caster.id, itemId: ray, activityType: "attack", consume: false, targetTokenIds: [target.id] }, tickSurge, { rays: true });
        if ( r.damages.length >= 2 ) result = r;
        else if ( overload ) await refillUses();
      }
      if ( ctx.expect(!!result, "Scorching Ray: at least two rays hit (4 casts)") ) {
        const empowered = result.damages.filter(d => has(d, EMPOWERED)).length;
        ctx.expect(empowered === 1, `Empowered Evocation on exactly one of ${result.damages.length} ray damage rolls (${empowered})`);
        ctx.expect(!result.seen.some(d => boxLike(d, EMPOWERED)), "Empowered Evocation is never asked (written exception)");
        if ( overload ) {
          const offered = result.seen.filter(d => boxLike(d, SURGE)).length;
          ctx.expect(offered === 1, `Power Surge offered on one ray only, once per cast (${offered} windows)`);
          ctx.expect(result.damages.filter(d => has(d, SURGE)).length === 1, "Power Surge on exactly one ray's damage");
          ctx.expect((await usesLeft()) === u0 - 1, `one use of Arcane Overload spent (${u0} → ${await usesLeft()})`);
        }
      }
    }

    // --- 2. Fireball, Power Surge ticked ---------------------------------------------------------------------------------------------------
    {
      if ( overload ) await refillUses();
      const u0 = overload ? await usesLeft() : null;
      const r = await cast(fireballUse, tickSurge);
      const damage = r.damages.at(-1);
      if ( ctx.expect(!!damage, "Fireball: a damage roll") ) {
        ctx.expect(has(damage, EMPOWERED), "Fireball (a Wizard spell): Empowered Evocation on its damage roll");
        ctx.expect(!r.seen.some(d => boxLike(d, SOUL)), "Radiant Soul: no box (stays automatic until step 2b/2c)");
        ctx.expect(has(damage, SOUL), "Radiant Soul: its part still on the roll, as before");
        if ( overload ) {
          const windows = r.seen.filter(d => boxLike(d, SURGE));
          ctx.expect(windows.length === 1, `one window for the cast, not one per target (${windows.length})`);
          ctx.expect(windows[0] && (boxLike(windows[0], SURGE).checked !== true), "Power Surge's box is not ticked in advance (it spends a use)");
          ctx.expect(has(damage, SURGE), "Power Surge ticked: the Proficiency Bonus part is on the roll");
          ctx.expect((await usesLeft()) === u0 - 1, `one use of Arcane Overload spent (${u0} → ${await usesLeft()})`);
        }
      }
    }

    if ( overload ) {
      // --- 3. "None" ---------------------------------------------------------------------------------------------------------------------
      await refillUses();
      const u0 = await usesLeft();
      const none = await cast(fireballUse, d => (boxLike(d, SURGE) ? { button: "none" } : null));
      ctx.expect(none.seen.some(d => boxLike(d, SURGE)), "Fireball: Power Surge offered again on a new cast");
      ctx.expect(!!none.damages.at(-1) && !has(none.damages.at(-1), SURGE), "\"None\": no Power Surge part");
      ctx.expect((await usesLeft()) === u0, `"None": no use spent (${u0} → ${await usesLeft()})`);
      // --- 4. No answer --------------------------------------------------------------------------------------------------------------------
      const timed = await cast(fireballUse, () => null);
      ctx.expect(timed.seen.some(d => boxLike(d, SURGE)), "Fireball: the window opens (left to its timer)");
      ctx.expect(!!timed.damages.at(-1) && !has(timed.damages.at(-1), SURGE), "no answer: Power Surge not used (a rare resource)");
      ctx.expect((await usesLeft()) === u0, `no answer: no use spent (${u0} → ${await usesLeft()})`);
    }

    // --- 5. No class recorded: not a Wizard spell ------------------------------------------------------------------------------------------
    {
      await setClass("");
      const r = await cast(fireballUse, d => (boxLike(d, SURGE) ? { button: "none" } : null));
      await setClass("wizard");
      const damage = r.damages.at(-1);
      if ( ctx.expect(!!damage, "Fireball with no class: a damage roll") ) {
        ctx.expect(!has(damage, EMPOWERED), `Fireball with no class recorded on a caster without the Wizard class: no Empowered Evocation (${bonusNames(damage).join(", ") || "none"})`);
      }
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
