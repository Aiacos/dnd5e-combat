/**
 * Arcana Unleashed, bench campaign C7 — lot 1 played (items and a creature): what only shows in play. Lot 1's bench list:
 *  8. Potion of Dragon's Breath (black, lent to the Guerrier): "Exhale" before drinking → the forceable refusal (window closed: no
 *     breath); "Drink" → the one-minute effect on the drinker, the empty flask kept on the sheet; "Exhale" then goes without a window;
 *     the minute passed (world time +70 s) → refused again.
 *  9. Mage Breaker (lent to the Guerrier): a hit that damages the concentrating Mage → his Concentration save has Disadvantage; no
 *     "Disadv. Concentration Check" effect left on him (dropped); a hit on the Bandit (not concentrating): no effect either.
 * 11. Staff of the Lost (lent to the Guerrier): its damage is bludgeoning.
 * 12. Go to Ground (Groundling Grunt, the module's creature, cast hostile): hit by the Rôdeur's scimitar (the Guerrier's Savage
 *     Attacker would roll the damage twice) → its Reaction is offered, accepted: the
 *     damage is halved.
 * Arène de test: Guerrier, Rôdeur, Mage, Bandit; the Groundling Grunt cast for the scenario. Needs the module active in the bench's world
 * copy: `ACTIVER=dnd-arcana-unleashed`. Remis en état : items prêtés, effets, concentration, positions, PV, heure du monde.
 */
import { answerChoice, aun, available, captureConsole, lend, openDialogs } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const POTION = aun("items", "aunPotionofDra5c");
const DRINK = "sro7HJpSckaMT4SR";
const EXHALE = "V4OMFWFYLCNKjQp0";
const BREATH_EFFECT = "dasBreathBlack00";
const MAGE_BREAKER = aun("items", "aunMageBreakerFf");
const STAFF = aun("items", "aunStaffoftheL1l");
const GRUNT = "Compendium.dnd-arcana-unleashed.actors.Actor.aunGroundlingGru";

export default {
  name: "Arcana Unleashed C7 — lot 1 en jeu : Potion of Dragon's Breath, Mage Breaker, Staff of the Lost, Go to Ground",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Guerrier", "Rôdeur", "Mage", "Bandit"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const fighter = await ctx.token("Guerrier");
    const mage = await ctx.token("Mage");
    const bandit = await ctx.token("Bandit");
    const ranger = await ctx.token("Rôdeur");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    const keep = async t => { if ( !homes.has(t.id) ) homes.set(t.id, { token: t, ...(await ctx.position(t)), hp: await ctx.hp(t) }); };
    for ( const t of [fighter, ranger, mage, bandit] ) await keep(t);
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    const time0 = await script(`return game.time.worldTime;`);
    ctx.restore(async () => {
      await unrig();
      await script(`const a = canvas.tokens.get(args.t)?.actor; for ( const e of [...(a?.effects ?? [])].filter(e => e.statuses?.has("concentrating") || /Concentrat|Disadv/i.test(e.name)) ) await e.delete(); return true;`, { t: mage.id }).catch(() => {});
      for ( const [id, h] of homes ) {
        await ctx.call("move-token", { tokenId: id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(h.token, h.hp).catch(() => {});
      }
      const now = await script(`return game.time.worldTime;`).catch(() => null);
      if ( Number.isFinite(now) && Number.isFinite(time0) && (now > time0) ) await ctx.engine("advanceTime", { seconds: time0 - now }).catch(() => {});
    });
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (24 * grid), y: rect.y + (36 * grid) };
    const place = (t, dx, dy=0) => ctx.call("move-token", { tokenId: t.id, x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), elevation: 0 });
    await place(fighter, 0, 0); await place(mage, 1, 0); await place(bandit, 0, 1);
    await pause(1500);
    const log = await captureConsole(ctx);
    const errorsOf = async () => { const e = await ctx.clientErrors(); return e.map(x => x.message ?? x.text).join(" | ").slice(0, 300); };
    /** The damage rolls posted since `t0` (ms): total and damage types. */
    const damageSince = t0 => script(`return game.messages.filter(m => m.timestamp >= args.t0).flatMap(m => (m.rolls ?? [])
      .filter(r => r.constructor.name === "DamageRoll" || (r.options?.type !== undefined) || r.options?.types)
      .map(r => ({ total: r.total, type: r.options?.type ?? null, types: r.options?.types ?? null, speaker: m.speaker?.alias ?? null })));`, { t0 });
    const effectsNamed = (t, re) => script(`const a = canvas.tokens.get(args.t)?.actor;
      return (a?.effects ?? []).filter(e => new RegExp(args.re, "i").test(e.name) || (e.origin ?? "").includes(args.re)).map(e => ({ id: e.id, name: e.name, origin: e.origin, duration: e.duration?.seconds ?? null }));`, { t: t.id, re });

    // --- 8. Potion of Dragon's Breath -----------------------------------------------------------------------------------------------------
    const potion = (await lend(ctx, fighter, POTION, { system: { quantity: 1 } })).itemId;
    await pause(1000);
    const exhale = async () => {
      const known = await openDialogs(ctx);
      const since = await ctx.lastMessageId();
      const box = await ctx.box(bandit);
      const used = ctx.use({ tokenId: fighter.id, itemId: potion, activityId: EXHALE, consume: false, targetTokenIds: [bandit.id],
        area: { shape: "rectangle", x: box.x, y: box.y, width: box.width, height: box.height },
        usageConfig: { [MODULE_ID]: { confirmed: false } } }).catch(err => ({ error: err.message }));
      const win = await answerChoice(ctx, /Dragon|Breath|Exhale|souffle|effet|effect/i, () => null, { ms: 8000, known });
      const u = await used;
      if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      if ( u?.regionId ) await ctx.call("delete-scene-object", { type: "Region", objectId: u.regionId }).catch(() => {});
      await pause(1000);
      const cards = (await ctx.messagesSince(since)).filter(m => m.flags?.dnd5e?.activity?.id === EXHALE || /Exhale/.test(m.flavor ?? "")).length;
      return { window: win && { title: win.title, text: win.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 160) }, used: !!u?.usageMessageId, cards, error: u?.error ?? null };
    };
    const e1 = await exhale();
    ctx.log(`Exhale avant de boire : ${JSON.stringify(e1)}`);
    ctx.expect(!!e1.window && !e1.used, "8 — Exhale avant de boire : refus forçable (fenêtre fermée, pas de souffle)");
    const drunk = await ctx.use({ tokenId: fighter.id, itemId: potion, activityId: DRINK, consume: true }).catch(err => ({ error: err.message }));
    if ( drunk?.usageMessageId ) await ctx.settle(drunk.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
    await pause(2000);
    const breath = await script(`const a = canvas.tokens.get(args.t)?.actor;
      return { effects: a.effects.filter(e => (e._stats?.duplicateSource ?? "").endsWith(".ActiveEffect." + args.e) || e.name === "Dragon's Breath")
        .map(e => ({ id: e.id, name: e.name, seconds: e.duration?.seconds ?? null })), flask: !!a.items.get(args.i) };`, { t: fighter.id, e: BREATH_EFFECT, i: potion });
    ctx.log(`Potion bue : ${JSON.stringify({ error: drunk?.error ?? null, ...breath })}`);
    ctx.expect(breath.effects.some(e => e.seconds === 60), "boire : effet d'une minute sur le buveur");
    ctx.expect(breath.flask, "la fiole vide reste sur la fiche (le souffle y vit)");
    const e2 = await exhale();
    ctx.log(`Exhale après avoir bu : ${JSON.stringify(e2)}`);
    ctx.expect(!e2.window && e2.used, "Exhale accepté sans fenêtre pendant la minute");
    await ctx.engine("advanceTime", { seconds: 70 });
    await pause(2500);
    const left = await script(`return canvas.tokens.get(args.t)?.actor?.effects.filter(e => e.name === "Dragon's Breath" && !e.disabled && !e.isExpired).length ?? null;`, { t: fighter.id });
    const e3 = await exhale();
    ctx.log(`Exhale après la minute : ${JSON.stringify({ ...e3, left })}`);
    ctx.expect(!!e3.window && !e3.used, `la minute passée : refusé de nouveau (effets restants ${left})`);
    await script(`const a = canvas.tokens.get(args.t)?.actor; for ( const e of a.effects.filter(e => e.name === "Dragon's Breath") ) await e.delete(); return true;`, { t: fighter.id });

    // --- 9. Mage Breaker -------------------------------------------------------------------------------------------------------------------
    const breaker = (await lend(ctx, fighter, MAGE_BREAKER, { ready: true })).itemId;
    const fly = await ctx.itemId(mage.id, "fly");
    await ctx.setHp(mage, 200); await ctx.setHp(bandit, 200);
    const conc = await ctx.engine("concentrate", { tokenId: mage.id, itemId: fly });
    await pause(1200);
    const strike = async target => {
      const t0 = await script(`return Date.now();`);
      await log.clear();
      await rig(18, 1);
      const u = await ctx.use({ tokenId: fighter.id, itemId: breaker, consume: false, targetTokenIds: [target.id] }).catch(err => ({ error: err.message }));
      await pause(2500);
      if ( u?.usageMessageId ) await ctx.engine("rollCard", { messageId: u.usageMessageId }).catch(() => null);
      const res = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      await unrig();
      await pause(4000);
      const line = (res?.targets ?? []).find(x => x.name === target.name) ?? null;
      const saves = await script(`return game.messages.filter(m => (m.timestamp >= args.t0) && m.rolls?.length && /concentrat/i.test((m.flavor ?? "") + " " + JSON.stringify(m.flags?.dnd5e?.roll ?? {})))
        .map(m => ({ flavor: (m.flavor ?? "").slice(0, 80), formula: m.rolls[0].formula, mode: m.rolls[0].options?.advantageMode ?? null, dice: m.rolls[0].dice?.[0]?.results?.length ?? null }));`, { t0 });
      return { error: u?.error ?? null, hit: line?.hit ?? null, applied: line?.damage?.applied ?? null, types: line?.damage ?? null, saves,
        effects: await effectsNamed(target, "Disadv"), console: (await log.lines(30)).filter(l => /concentrat|Mage Breaker|breaker/i.test(l)) };
    };
    const m1 = await strike(mage);
    ctx.log(`Mage Breaker sur le Mage concentré : ${JSON.stringify({ ...m1, types: undefined, conc })}`);
    ctx.expect((m1.applied ?? 0) > 0, `9 — le coup blesse le Mage (${m1.applied})`);
    ctx.expect(m1.saves.some(s => (s.mode === -1) || /kl/.test(s.formula)) || m1.console.some(l => /Disadvantage on Mage's Concentration saving throw/.test(l)),
      `sa sauvegarde de Concentration a le Désavantage (${JSON.stringify(m1.saves)})`);
    ctx.expect(!m1.effects.length, `aucun effet « Disadv. Concentration Check » posé (${JSON.stringify(m1.effects)})`);
    const m2 = await strike(bandit);
    ctx.log(`Mage Breaker sur le Bandit : ${JSON.stringify({ ...m2, types: undefined })}`);
    ctx.expect(!m2.effects.length && !m2.saves.length, "une cible non concentrée : ni effet ni sauvegarde");
    await script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.equipped": false }); return true;`, { t: fighter.id, i: breaker });

    // --- 11. Staff of the Lost ------------------------------------------------------------------------------------------------------------
    const staff = (await lend(ctx, fighter, STAFF, { ready: true })).itemId;
    const ts = await script(`return Date.now();`);
    await rig(18, 1);
    const su = await ctx.use({ tokenId: fighter.id, itemId: staff, activityId: "FqiRy88Jo7fptplN", consume: false, targetTokenIds: [bandit.id] }).catch(err => ({ error: err.message }));
    await pause(2500);
    if ( su?.usageMessageId ) await ctx.engine("rollCard", { messageId: su.usageMessageId }).catch(() => null);
    if ( su?.usageMessageId ) await ctx.settle(su.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    await unrig();
    await pause(1500);
    const types = (await damageSince(ts)).filter(x => x.speaker === fighter.name);
    ctx.log(`Staff of the Lost : ${JSON.stringify({ error: su?.error ?? null, types })}`);
    ctx.expect(types.length && types.every(x => (x.type === "bludgeoning") || (x.types ?? []).includes("bludgeoning")), "11 — Staff of the Lost : dégâts contondants");
    await script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.equipped": false }); return true;`, { t: fighter.id, i: staff });

    // --- 12. Go to Ground ------------------------------------------------------------------------------------------------------------------
    const cast = await ctx.cast({ "Groundling Grunt": GRUNT }, { near: "Guerrier", disposition: -1 });
    const grunt = cast["Groundling Grunt"];
    if ( ctx.expect(!!grunt, "le Groundling Grunt est posé (hostile)") ) {
      await place(grunt, 3, 3); await place(ranger, 2, 3);
      const gMax = await script(`return canvas.tokens.get(args.t)?.actor?.system.attributes.hp.max ?? null;`, { t: grunt.id });
      await ctx.setHp(grunt, gMax);
      await pause(1200);
      const tg = await script(`return Date.now();`);
      const scimitar = await ctx.itemId(ranger.id, "scimitar");
      const known = await openDialogs(ctx);
      await rig(18, 1);
      const hp0 = await ctx.hp(grunt);
      const gu = ctx.use({ tokenId: ranger.id, itemId: scimitar, consume: false, targetTokenIds: [grunt.id], usageConfig: { [MODULE_ID]: { autoReact: "all" } } })
        .catch(err => ({ error: err.message }));
      const asked = await answerChoice(ctx, /Go to Ground|Groundling|Reaction|Réaction/i, buttons => (buttons.find(b => /Go to Ground|Use|Utiliser|Yes|Oui/i.test(b.label ?? "")) ?? buttons.at(-1))?.action ?? null,
        { ms: 15000, known });
      const g = await gu;
      await pause(2000);
      if ( g?.usageMessageId ) await ctx.engine("rollCard", { messageId: g.usageMessageId }).catch(() => null);
      const res = g?.usageMessageId ? await ctx.settle(g.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      await unrig();
      await pause(1500);
      const line = (res?.targets ?? []).find(x => x.name === grunt.name) ?? null;
      const lost = hp0 - (await ctx.hp(grunt));
      const rolls = (await damageSince(tg)).filter(x => x.speaker === ranger.name);
      // The first damage roll is the one the engine applied (its chained roll); `rollCard` above, a no-op when the damage is already
      // rolled, may post a second one that nothing applies (bench C7, official pass: 7 applied, 9 rolled after).
      const rolled = Number(rolls[0]?.total) || 0;
      const traits = await script(`const a = canvas.tokens.get(args.t)?.actor; return { dr: [...(a?.system.traits.dr.value ?? [])], di: [...(a?.system.traits.di.value ?? [])] };`, { t: grunt.id });
      ctx.log(`jets de dégâts : ${JSON.stringify({ rolls, traits })}`);
      ctx.log(`Go to Ground : ${JSON.stringify({ error: g?.error ?? null, asked: asked && { title: asked.title, buttons: asked.buttons }, hit: line?.hit ?? null, damage: line?.damage ?? null, reaction: line?.reaction ?? null, lost, rolled })}`);
      ctx.expect(!!asked, "12 — Groundling touché : sa réaction Go to Ground est proposée");
      ctx.expect((rolled > 1) && (lost === Math.floor(rolled / 2)), `les dégâts sont divisés par deux (${lost} PV perdus sur ${rolled} roulés)`);
    }

    const errors = await errorsOf();
    ctx.expect(!errors, `aucune erreur dans la console du MJ${errors ? ` — ${errors}` : ""}`);
  }
};
