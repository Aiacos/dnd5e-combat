/**
 * Arcana Unleashed, bench campaign C6: combat moments — summary G checks 39, 41, 44; Heat Tolerant; Detonate.
 *  39. Spell Duelist's Trophy (attuned; `attackHits` with a melee spell attack → Dispelling Touch, `target: "source"`): the Clerc
 *      blesses the Bandit; the Ensorceleur's Shocking Grasp hits the Bandit → the question; yes → Dispel Magic is cast on the
 *      Bandit (the creature hit, not the caster) and Bless ends.
 *  44. Arcane Overload, Power Surge (`preDamageRoll`, `damageType: "weapon"`): the Ensorceleur's Fire Bolt (Evocation) hits → asked
 *      before the roll; yes → a part `@prof` is added, of the spell's damage type (fire), and the feat's use is spent.
 *  Heat Tolerant (Geothermal Vent, `takesDamage` via the facility's effect, Fire only): Alara carries the effect; the Ensorceleur's
 *  Fire
 *      Bolt hits her (critical, 20 damage) → the Reaction question; yes → 1d4 + her level (5) off the Fire damage.
 *  41. Harvest Undead (`becomesBloodied`): Bramo falls from full to under half his Hit Points (not 0) → one window only; yes → he
 *      regains his Wizard level (5) in Hit Points.
 *  Detonate (`burst`, `excludesOrigin`, `fallenDisadvantage`): Bramo's Detonate on the Bandit (Con save failed) → the explosion
 *  (Dex
 *      save) on the Zombi within 60 feet, not on the Bandit; the Bandit dropped to 0 by the spell → the Zombi saves with
 *      Disadvantage.
 * Arène de test: Clerc, Ensorceleur, Bandit, Alara, Bramo, Zombi. Needs the module active in the bench's world copy:
 * `ACTIVER=dnd-arcana-unleashed`.
 * Restored: lent items, effects, positions, HP.
 */
import { answerChoice, aun, available, lend, openDialogs } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C6 — moments : Spell Duelist's Trophy, Arcane Overload, Heat Tolerant, Harvest Undead, Detonate",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Clerc", "Ensorceleur", "Bandit", "Alara", "Bramo", "Zombi"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const cleric = await ctx.token("Clerc");
    const sorcerer = await ctx.token("Ensorceleur");
    const bandit = await ctx.token("Bandit");
    const alara = await ctx.token("Alara");
    const bramo = await ctx.token("Bramo");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const all = [cleric, sorcerer, bandit, alara, bramo, zombi];
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    const regions = [];
    ctx.restore(async () => {
      await unrig();
      for ( const id of regions ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      for ( const t of all ) {
        await ctx.removeEffectsFrom(t, "bless", "geothermal-vent", "detonate").catch(() => {});
        await ctx.removeStatusEffects(t, "dead").catch(() => {});
        await ctx.removeStatusEffects(t, "unconscious").catch(() => {});
        await ctx.removeStatusEffects(t, "concentrating").catch(() => {});
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (4 * grid), y: rect.y + (24 * grid) };
    const place = (t, dx, dy=0) => ctx.call("move-token", { tokenId: t.id, x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), elevation: 0 });
    // The Ensorceleur next to the Bandit and to Alara; the Clerc a little away; Bramo and the Zombi out of the way for now.
    await place(sorcerer, 0); await place(bandit, 1, 0); await place(alara, 0, 1); await place(cleric, -3, 0);
    await place(bramo, -3, 4); await place(zombi, 6, 4);
    await pause(1500);
    const maxHp = t => script(`const hp = canvas.tokens.get(args.t)?.actor?.system.attributes.hp; return hp?.effectiveMax ?? hp?.max ?? null;`, { t: t.id });
    /** The rolls of a damage message: formula, total, damage type of each. */
    const rollsOf = id => script(`const m = game.messages.get(args.id); return (m?.rolls ?? []).map(r => ({ formula: r.formula, total: r.total, type: r.options?.type ?? null, types: r.options?.types ?? null }));`, { id });
    const damageAfter = async since => (await ctx.messagesSince(since)).filter(m => m.type === "damage");
    const shockingGrasp = await ctx.itemId(sorcerer.id, "shocking-grasp");
    const fireBolt = await ctx.itemId(sorcerer.id, "fire-bolt");

    // --- 39. Spell Duelist's Trophy ------------------------------------------------------------------------------------------------------------
    const atWill = { system: { method: "atwill" } };
    const blessId = await ctx.ensureItem(cleric, PHB + "phbsplBless00000", atWill);
    await lend(ctx, sorcerer, aun("items", "aunSpellDuelispp"), { ready: true });
    await pause(800);
    await ctx.setHp(bandit, 300);
    const b = await ctx.use({ tokenId: cleric.id, itemId: blessId, consume: false, targetTokenIds: [bandit.id] }).catch(err => ({ error: err.message }));
    if ( b?.usageMessageId ) await ctx.settle(b.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
    await pause(1500);
    const blessed = async () => (await ctx.effectsFrom(bandit, "bless")).filter(e => !e.disabled).length;
    const blessedBefore = await blessed();
    ctx.expect(blessedBefore > 0, `le Bandit est béni (${blessedBefore})`);
    {
      const known = await openDialogs(ctx);
      await rig(18, 1);
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: sorcerer.id, itemId: shockingGrasp, consume: false, targetTokenIds: [bandit.id], usageConfig: { [MODULE_ID]: { autoReact: null } } }).catch(err => ({ error: err.message }));
      await unrig();
      const asked = await answerChoice(ctx, /Trophy|Dispelling/i, buttons => buttons.find(x => /Trophy|Dispelling/i.test(x.label ?? ""))?.action ?? null, { ms: 20000, known });
      if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      let card = null;
      for ( const stop = Date.now() + 20000; !card && (Date.now() < stop); await pause(800) ) {
        const m = (await ctx.messagesSince(since)).find(x => x.flags?.[MODULE_ID]?.dispel);
        card = m ? { targets: (m.targets ?? []).map(t => t.name), ...m.flags[MODULE_ID].dispel } : null;
      }
      await pause(1500);
      const left = await blessed();
      const spellCards = (await ctx.messagesSince(since)).filter(m => /Dispel/i.test(m.flavor ?? m.title ?? m.content ?? "")).map(m => ({ alias: m.alias, targets: (m.targets ?? []).map(t => t.name) }));
      ctx.log(`Trophy : ${JSON.stringify({ error: u?.error ?? null, asked: asked && { title: asked.title, buttons: asked.buttons }, card, spellCards, left })}`);
      ctx.expect(!!asked, "Shocking Grasp touche : la question Dispelling Touch");
      ctx.expect(!!card && (card.ended?.length ?? 0) >= 1, `Dissipation de la magie jouée : ${JSON.stringify(card?.ended ?? null)}`);
      ctx.expect(left === 0, `elle vise la créature touchée : la Bénédiction du Bandit cesse (${left} effet(s) restant(s))`);
    }

    // --- 44. Arcane Overload, Power Surge ------------------------------------------------------------------------------------------------------
    const overload = (await lend(ctx, sorcerer, aun("feats", "aunArcaneOverlB1"))).itemId;
    await pause(800);
    const usesOf = (t, i) => script(`const it = canvas.tokens.get(args.t)?.actor?.items.get(args.i); return it ? it.system.uses.value : null;`, { t: t.id, i });
    {
      const prof = await script(`return canvas.tokens.get(args.t)?.actor?.system.attributes.prof ?? null;`, { t: sorcerer.id });
      const u0 = await usesOf(sorcerer, overload);
      const known = await openDialogs(ctx);
      await rig(18, 1);
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: sorcerer.id, itemId: fireBolt, consume: false, targetTokenIds: [bandit.id], usageConfig: { [MODULE_ID]: { autoReact: null } } }).catch(err => ({ error: err.message }));
      await unrig();
      // The hit window lists the bonuses as boxes: Power Surge's is ticked, then "Confirm".
      const surgeBox = (buttons, d) => {
        const boxes = (d?.fields ?? []).filter(f => f.type === "checkbox");
        const box = boxes.find(f => /Overload|Surge/i.test(`${f.label ?? ""} ${f.name ?? ""}`)) ?? boxes[0];
        const confirm = buttons.find(x => /Confirm|Valider|Strike|Frapper/i.test(x.label ?? "")) ?? buttons[0];
        return box ? { fields: { [box.name]: true }, button: confirm?.action } : null;
      };
      const asked = await answerChoice(ctx, /Arcane Overload|Power Surge/i, surgeBox, { ms: 20000, known });
      if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2000);
      const dmg = (await damageAfter(since)).at(-1);
      const rolls = dmg ? await rollsOf(dmg.id) : [];
      const surge = rolls.find(r => String(r.formula).trim() === String(prof)) ?? rolls.find(r => new RegExp(`(^|\\+\\s*)${prof}\\s*$`).test(String(r.formula)));
      ctx.log(`Arcane Overload : ${JSON.stringify({ error: u?.error ?? null, asked: asked && { title: asked.title, buttons: asked.buttons }, prof, rolls, uses: [u0, await usesOf(sorcerer, overload)] })}`);
      ctx.expect(!!asked, "Fire Bolt (Évocation) : la question Power Surge avant le jet");
      ctx.expect(!!surge, `le bonus de maîtrise (${prof}) est ajouté au jet de dégâts`);
      const types = rolls.map(r => r.type ?? (r.types ?? []).join("/"));
      ctx.expect(types.length > 0 && types.every(t => /fire/.test(t ?? "")), `44 — la part @prof prend le type du sort : feu (${types.join(" | ")})`);
      ctx.expect((u0 !== null) && (await usesOf(sorcerer, overload)) === u0 - 1, "l'utilisation du don est dépensée");
    }

    // --- Heat Tolerant (Geothermal Vent) -------------------------------------------------------------------------------------------------------
    {
      const vent = (await lend(ctx, alara, aun("bastions", "aunGeothermalVen"))).itemId;
      await pause(800);
      const g = await ctx.use({ tokenId: alara.id, itemId: vent, activityId: "zFj53S9CORLLQyhZ", consume: false, targetTokenIds: [alara.id] }).catch(err => ({ error: err.message }));
      if ( g?.usageMessageId ) await ctx.settle(g.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      let carries = false;
      for ( let i = 0; (i < 12) && !carries; i++ ) { carries = (await ctx.effectsFrom(alara, "geothermal-vent")).some(e => !e.disabled); if ( !carries ) await pause(1000); }
      ctx.expect(carries, `Alara porte « Heat Tolerant » (${g?.error ?? "ok"})`);
      const max = await maxHp(alara);
      await ctx.setHp(alara, max);
      const known = await openDialogs(ctx);
      // A natural 20 and every die at its highest: a critical Fire Bolt (20) that the reduction (6–9) cannot swallow whole.
      await rig(20, 3);
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: sorcerer.id, itemId: fireBolt, consume: false, targetTokenIds: [alara.id], usageConfig: { [MODULE_ID]: { autoReact: null } } }).catch(err => ({ error: err.message }));
      await unrig();
      const asked = await answerChoice(ctx, /Heat Tolerant|Geothermal|Withstand/i, buttons => buttons.find(x => /Heat|Geothermal|Withstand/i.test(x.label ?? ""))?.action ?? null, { ms: 20000, known });
      const r = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      await pause(2500);
      const dmg = (await damageAfter(since)).at(-1);
      const rolls = dmg ? await rollsOf(dmg.id) : [];
      const total = rolls.reduce((s, x) => s + (x.total ?? 0), 0);
      const lost = max - (await ctx.hp(alara));
      const logs = (await ctx.engineLog()).filter(l => /Heat|reduc|Geothermal/i.test(l)).slice(-4);
      ctx.log(`Heat Tolerant : ${JSON.stringify({ error: u?.error ?? null, asked: asked && { title: asked.title, buttons: asked.buttons }, total, lost, applied: r?.targets?.find(x => x.name === "Alara")?.damage ?? null, logs })}`);
      ctx.expect(!!asked, "Alara prend des dégâts de feu : la question Heat Tolerant");
      ctx.expect((total > 0) && (lost >= Math.max(0, total - 9)) && (lost <= Math.max(0, total - 6)), `1d4 + 5 retirés des dégâts de feu (${total} roulés, ${lost} perdus)`);
      await ctx.setHp(alara, max);
    }

    // --- 41. Harvest Undead --------------------------------------------------------------------------------------------------------------------
    {
      await lend(ctx, bramo, aun("subclasses", "aunHarvestUndead"));
      await pause(800);
      const max = await maxHp(bramo);
      await ctx.setHp(bramo, max);
      await pause(1000);
      const known = await openDialogs(ctx);
      const low = Math.max(1, Math.floor(max / 2) - 2);
      await ctx.setHp(bramo, low);
      await pause(3500);
      const windows = ((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).filter(w => !known.includes(w.id));
      const harvest = windows.filter(w => /Harvest Undead/i.test(JSON.stringify(w)));
      const asked = await answerChoice(ctx, /Harvest Undead/i, buttons => buttons.find(x => /Harvest/i.test(x.label ?? ""))?.action ?? null, { ms: 10000, known });
      await pause(3000);
      const after = await ctx.hp(bramo);
      ctx.log(`Harvest Undead : ${JSON.stringify({ max, low, windows: windows.map(w => w.title), asked: asked && { title: asked.title, buttons: asked.buttons }, after })}`);
      ctx.expect(harvest.length === 1, `41 — Ensanglanté : une seule fenêtre Harvest Undead (${harvest.length})`);
      ctx.expect(after === low + 5, `oui : Bramo regagne son niveau de magicien (${low} → ${after})`);
      await ctx.setHp(bramo, max);
    }

    // --- Detonate ------------------------------------------------------------------------------------------------------------------------------
    {
      const detonate = (await lend(ctx, bramo, aun("spells", "aunDetonate6PwEy"))).itemId;
      // In the scene's empty corner (the arena's other creatures stand within x 10–20, y 19–30): the Bandit 60+ feet from all of them,
      // the Zombi 15 feet from it, Bramo 65 feet from it (out of the 60-foot explosion).
      const at = (t, x, y) => ctx.call("move-token", { tokenId: t.id, x: rect.x + (x * grid), y: rect.y + (y * grid), elevation: 0 });
      await at(bandit, 31, 42); await at(zombi, 28, 42); await at(bramo, 18, 42);
      await pause(1500);
      /** Detonate on the Bandit (Con save forced to 1): who the explosion reached and how the Zombi rolled. */
      const blast = async bhp => {
        await ctx.setHp(bandit, bhp); await ctx.setHp(zombi, 100);
        await rig(1, 1);
        const since = await ctx.lastMessageId();
        const u = await ctx.use({ tokenId: bramo.id, itemId: detonate, activityId: "gzd1pO9UqWXZQjmv", consume: false, targetTokenIds: [bandit.id] }).catch(err => ({ error: err.message }));
        const r = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
        await unrig();
        for ( let i = 0; (i < 20) && ((await ctx.hp(zombi)) >= 100); i++ ) await pause(1000);
        await pause(2000);
        const msgs = await ctx.messagesSince(since);
        const saves = await script(`const out = [];
          for ( const m of game.messages.contents.slice(-30) ) for ( const roll of m.rolls ?? [] ) if ( (roll.constructor?.name ?? "").includes("D20") ) out.push({ alias: m.speaker?.alias, formula: roll.formula, total: roll.total, ability: roll.options?.ability ?? null, mode: roll.options?.advantageMode ?? null, id: m.id });
          return out;`);
        const later = msgs.map(m => m.id);
        const zSaves = (saves ?? []).filter(s => later.includes(s.id) && /Zombi/.test(s.alias ?? ""));
        const bSaves = (saves ?? []).filter(s => later.includes(s.id) && /Bandit/.test(s.alias ?? ""));
        return { error: u?.error ?? null, bandit: r?.targets?.find(x => x.name === "Bandit")?.save?.success ?? null, banditHp: await ctx.hp(bandit),
          zombiHp: await ctx.hp(zombi), zSaves, bSaves, bramoHp: await ctx.hp(bramo) };
      };
      const bramoHp = await ctx.hp(bramo);
      const d1 = await blast(300);
      ctx.log(`Detonate : ${JSON.stringify(d1)}`);
      ctx.expect(d1.bandit === false && d1.banditHp < 300, `le Bandit rate sa sauvegarde de Constitution et prend les dégâts (${d1.banditHp})`);
      ctx.expect(d1.zSaves.length >= 1 && d1.zombiHp < 100, `l'explosion touche le Zombi à 15 pieds (sauvegarde de Dextérité, ${d1.zombiHp} PV)`);
      ctx.expect(d1.bSaves.length === 1, `pas d'explosion sur la cible elle-même (${d1.bSaves.length} sauvegarde(s) du Bandit)`);
      ctx.expect(d1.bramoHp === bramoHp, "Bramo, à 65 pieds, n'est pas touché");
      ctx.expect(d1.zSaves.every(s => !/kl/.test(s.formula ?? "")), `Bandit debout : le Zombi sauvegarde sans désavantage (${d1.zSaves.map(s => s.formula).join(" | ")})`);
      const d2 = await blast(1);
      ctx.log(`Detonate, Bandit à 0 : ${JSON.stringify(d2)}`);
      ctx.expect(d2.banditHp === 0, "le sort fait tomber le Bandit à 0");
      ctx.expect(d2.zSaves.length >= 1 && d2.zSaves.every(s => /kl/.test(s.formula ?? "") || (s.mode === -1)), `Bandit tombé : le Zombi sauvegarde avec désavantage (${d2.zSaves.map(s => s.formula).join(" | ")})`);
      await ctx.removeStatusEffects(bandit, "dead").catch(() => {});
      await ctx.setHp(bandit, 300);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
