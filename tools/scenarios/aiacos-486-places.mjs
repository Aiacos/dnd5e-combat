/**
 * Review of #486 (Player's Handbook 2024, second lot), the entries about places, light, summons and falling to 0, on the GM's side, each with
 * its contrary. Arène de test: Guerrier, Magicien, Bandit, Zombi; the Beast of the Land cast for its Charge.
 */
import { setUp, part, pause, answering, PHB, MODULE_ID } from "../lib/aiacos-review.mjs";

const C = id => PHB("classes", id), SP = id => PHB("spells", id);
const HUTS = `return canvas.scene.regions.filter(r => (r.getFlag("dnd5e", "item") ?? "").endsWith(".Item." + args.i)).map(r => r.id);`;

export default {
  name: "review #486 — Player's Handbook, second lot: teleports, light, huts, summons, 0 Hit Points",

  async run(ctx) {
    const beasts = await ctx.cast({ "Beast of the Land": "Compendium.dnd-players-handbook.actors.Actor.phbBeastoftheLan" }, { near: "Zombi" });
    const k = await setUp(ctx, ["Guerrier", "Magicien", "Bandit", "Zombi"], { settings: { reactionPrompts: "ask" } });
    if ( !k ) return;
    const [fighter, mage, bandit, zombi] = k.tokens;
    const rect = await k.gm(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const xy = (c, r) => ({ x: rect.x + (c * k.grid), y: rect.y + (r * k.grid) });
    const at = (t, c, r) => k.put(t, xy(c, r).x, xy(c, r).y);
    const cell = async t => { const p = await ctx.position(t); return [Math.round((p.x - rect.x) / k.grid), Math.round((p.y - rect.y) / k.grid)]; };
    const issues = (t, itemId, activityId, activityType) => ctx.engine("issues", { tokenId: t.id, itemId, activityId, activityType });
    const value = (t, i) => k.gm(`return canvas.scene.tokens.get(args.t).actor.items.get(args.i)?.system.uses.value ?? null;`, { t: t.id, i });
    const drop = (t, ...ids) => k.gm(`const a = canvas.scene.tokens.get(args.t).actor; await a.deleteEmbeddedDocuments("Item", args.ids.filter(i => a.items.get(i))); return true;`, { t: t.id, ids });
    const named = (t, re) => k.gm(`return canvas.scene.tokens.get(args.t).actor.effects.filter(e => !e.disabled && new RegExp(args.re).test(e.name)).length;`, { t: t.id, re });
    const jump = (t, i, c, r) => { const p = xy(c, r); return ctx.engine("teleport", { tokenId: t.id, itemId: i, x: p.x, y: p.y }).catch(e => ({ error: e.message })); };
    const regions0 = await k.gm(`return canvas.scene.regions.map(r => r.id);`), lights0 = await k.gm(`return canvas.scene.lights.map(l => l.id);`);
    ctx.restore(() => k.gm(`const r = canvas.scene.regions.filter(x => !args.r.includes(x.id)).map(x => x.id); if ( r.length ) await canvas.scene.deleteEmbeddedDocuments("Region", r);
      await new Promise(x => setTimeout(x, 1500)); const l = canvas.scene.lights.filter(x => !args.l.includes(x.id)).map(x => x.id); if ( l.length ) await canvas.scene.deleteEmbeddedDocuments("AmbientLight", l); return true;`, { r: regions0, l: lights0 }));
    const env = await k.gm(`const e = canvas.scene._source.environment; return { darknessLevel: e.darknessLevel, darknessLock: e.darknessLock, globalLight: e.globalLight?.enabled };`);
    const dark = async on => { await k.gm(`await canvas.scene.update({ "environment.darknessLock": false }); await canvas.scene.update({ environment: args.on ? { darknessLevel: 1, globalLight: { enabled: false } } : { darknessLevel: 0, globalLight: { enabled: true } } }, { animateDarkness: 0 }); return true;`, { on });
      await ctx.until(`the canvas shows the ${on ? "dark" : "light"}`, () => k.gm(`const e = canvas.environment;
        return canvas.ready && (Math.abs(e.darknessLevel - (args.on ? 1 : 0)) < 0.01) && (!!e.globalLightSource.active === !args.on);`, { on }));
      await ctx.quiet("the scene's light changed"); };
    ctx.restore(() => k.gm(`await canvas.scene.update({ environment: { darknessLevel: args.darknessLevel, darknessLock: args.darknessLock, globalLight: { enabled: args.globalLight } } }, { animateDarkness: 0 }); return true;`, env));
    await at(fighter, 14, 24); await at(mage, 14, 28); await at(bandit, 20, 24); await at(zombi, 20, 28);
    for ( const t of [bandit, zombi] ) await ctx.setHp(t, 300);

    await part(ctx, "Arcane Charge", async () => {
      const i = await k.lend(fighter, C("phbftrArcaneChar"));
      const far = await jump(fighter, i, 14, 16), c1 = await cell(fighter);
      const near = await jump(fighter, i, 14, 18), c2 = await cell(fighter);
      ctx.log(JSON.stringify({ far, near }));
      ctx.expect(!far.accepted && (c1[1] === 24), `40 ft: refused (${c1})`);
      ctx.expect(near.accepted && (c2[1] === 18), `30 ft: there (${c2})`);
      await ctx.call("list-dialogs", { dialogsOnly: true }).then(async r => { for ( const w of r?.windows ?? [] ) await ctx.call("answer-dialog", { id: w.id, close: true }).catch(() => {}); }).catch(() => {});
      await drop(fighter, i); await at(fighter, 14, 24);
    });

    await part(ctx, "Shadow Step, Cloak of Shadows", async () => {
      const step = await k.lend(fighter, C("phbmnkShadowStep")), cloak = await k.lend(fighter, C("phbmnkCloakOfSha"));
      await dark(false);
      const cb = await issues(fighter, cloak, "PCabpSdfoEUocWya", "utility"), sb = await issues(fighter, step, "Q1ZC1so4EDE9EyV7", "teleport");
      const light = await jump(fighter, step, 14, 20), l1 = await cell(fighter);
      await ctx.call("list-dialogs", { dialogsOnly: true }).then(async r => { for ( const w of r?.windows ?? [] ) await ctx.call("answer-dialog", { id: w.id, close: true }).catch(() => {}); }).catch(() => {});
      await at(fighter, 14, 24);
      await k.gm(`await canvas.scene.tokens.get(args.t).update({ sight: { enabled: true, visionMode: "darkvision", range: 120 } }); return true;`, { t: fighter.id });
      await dark(true);
      const cd = await issues(fighter, cloak, "PCabpSdfoEUocWya", "utility"), sd = await issues(fighter, step, "Q1ZC1so4EDE9EyV7", "teleport");
      const night = await jump(fighter, step, 14, 20), l2 = await cell(fighter);
      ctx.log(JSON.stringify({ cb, sb, light, l1, cd, sd, night, l2 }));
      ctx.expect(cb.length > 0 && !cd.length, `Cloak: refused in Bright Light, allowed in the dark (${cb.join(" | ") || "allowed"}; ${cd.join(" | ") || "allowed"})`);
      ctx.expect((sb.length > 0 || !light.accepted) && (l1[1] === 24), `Shadow Step from Bright Light: refused (${l1})`);
      ctx.expect(night.accepted && (l2[1] === 20), `in the dark: there (${l2})`);
      await k.use(fighter, cloak, "PCabpSdfoEUocWya", [fighter]);
      const on = await named(fighter, "Cloak of Shadows");
      await ctx.call("set-status", { tokenId: fighter.id, statusId: "incapacitated", active: true });
      await ctx.until("the shroud gone", async () => !(await named(fighter, "Cloak of Shadows")));
      ctx.expect((on === 1) && !(await named(fighter, "Cloak of Shadows")), "the shroud ends when the monk is Incapacitated");
      await ctx.call("set-status", { tokenId: fighter.id, statusId: "incapacitated", active: false });
      await dark(false);
      await drop(fighter, step, cloak); await at(fighter, 14, 24);
    });

    await part(ctx, "Warping Implosion", async () => {
      const i = await k.lend(mage, C("phbscrWarpingImp"));
      await at(zombi, 18, 28); await at(bandit, 24, 28); await at(fighter, 14, 20);
      const h = await ctx.hp(zombi), hb = await ctx.hp(bandit);
      const planning = await ctx.engine("setting", { key: "teleportPlanning", value: false });
      ctx.restore(() => ctx.engine("setting", { key: "teleportPlanning", value: planning.before }).catch(() => {}));
      // The area covers the arena's other creatures too: every save and every die at 1.
      await k.rig(...Array(60).fill(1));
      const u = await ctx.engine("use", { tokenId: mage.id, itemId: i, activityId: "vzZYiRx2QTrcZ2gY", consume: true }).catch(e => ({ error: e.message }));
      if ( u.messageId ) await ctx.settle(u.messageId, { timeoutMs: 18000 }).catch(e => ctx.log(e.message));
      await pause(2500); await k.unrig();
      const r = await jump(mage, i, 14, 34);
      await pause(1500);
      ctx.log(JSON.stringify(u));
      const z = await cell(zombi), m = await cell(mage);
      ctx.log(JSON.stringify({ r, z, m, lost: [h - (await ctx.hp(zombi)), hb - (await ctx.hp(bandit))], uses: await value(mage, i) }));
      ctx.expect(m[1] === 34, `the sorcerer is 30 ft away (${m})`);
      ctx.expect((h - (await ctx.hp(zombi))) > 0, "a creature within 30 ft of the space left, save failed: hurt");
      ctx.expect((z[0] <= 15) && (Math.abs(z[1] - 28) <= 1), `and pulled next to that space (${z})`);
      ctx.expect((await ctx.hp(bandit)) === hb, "50 ft away: nothing");
      await k.gm(`await canvas.scene.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": 0 }); return true;`, { t: mage.id, i });
      const spend = await k.gm(`const t = canvas.scene.tokens.get(args.t).actor.items.get(args.i).system.activities.get("UjaOsNJI24Z4yhMi").consumption.targets; return t.map(x => x.type + ":" + x.value);`, { t: mage.id, i });
      await k.gm(`await canvas.scene.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": 1 }); return true;`, { t: mage.id, i });
      const after = await k.gm(`const a = canvas.scene.tokens.get(args.t).actor.items.get(args.i).system.activities.get("vzZYiRx2QTrcZ2gY"); return { targets: a.consumption.targets.map(x => x.type + ":" + x.value), item: a.item.system.uses.value };`, { t: mage.id, i });
      ctx.log(`the item's own order, Warp then Implode: Warp spends ${spend}; then Implode asks ${JSON.stringify(after)}`);
      await drop(mage, i); await at(mage, 14, 28); await at(zombi, 20, 28); await at(bandit, 20, 24); await at(fighter, 14, 24);
    });

    await part(ctx, "Radiance of the Dawn", async () => {
      const dk = await k.lend(zombi, SP("phbsplDarkness00"), { system: { method: "atwill" } }), dawn = await k.lend(mage, C("phbclcRadianceOf"));
      const box = await ctx.box(bandit);
      await k.use(zombi, dk, null, [], { area: { shape: "circle", x: box.x + (k.grid / 2), y: box.y + (k.grid / 2), radius: 3 * k.grid } }, { settle: false, wait: 3500 });
      const lights = () => k.gm(`return canvas.scene.lights.filter(l => !args.l.includes(l.id)).map(l => ({ negative: l.config.negative, dim: l.config.dim }));`, { l: lights0 });
      const l0 = await lights();
      const h = await ctx.hp(bandit);
      await k.rig(1, 1, 1);
      const u = await ctx.engine("use", { tokenId: mage.id, itemId: dawn, activityType: "save" });
      if ( u.messageId ) await ctx.settle(u.messageId, { timeoutMs: 20000 }).catch(() => {});
      await pause(5000); await k.unrig();
      const l1 = await lights();
      ctx.log(JSON.stringify({ l0, l1, u, lost: h - (await ctx.hp(bandit)) }));
      ctx.expect(l0.some(l => l.negative) && !l1.some(l => l.negative), `the magical Darkness is dispelled (${l0.length} → ${l1.filter(l => l.negative).length})`);
      ctx.expect(!l1.some(l => !l.negative), `a flash: no light left on the scene (${JSON.stringify(l1)})`);
      await k.gm(`const a = canvas.scene.tokens.get(args.t).actor; if ( a.concentration?.effects?.size ) await a.endConcentration(); return true;`, { t: zombi.id });
      await drop(mage, dawn); await pause(1000);
    });

    await part(ctx, "Improved Duplicity", async () => {
      const ids = [await k.lend(mage, C("phbclcInvokeDupl")), await k.lend(mage, C("phbclcImprovedDu"))];
      const p = xy(19, 28);
      const s = await ctx.engine("summonAt", { tokenId: mage.id, itemId: ids[0], x: p.x, y: p.y });
      await ctx.quiet("the illusion placed");
      const w = t => k.gm(`return canvas.scene.tokens.get(args.t).actor.items.find(i => (i.type === "weapon") && i.system.activities.some(a => a.type === "attack"))?.id;`, { t: t.id });
      const mw = await w(mage);
      const adv = async (a, i, t) => (await ctx.engine("attackReasons", { attackerId: a.id, targetId: t.id, itemId: i })).advantage;
      const near = await adv(mage, mw, zombi), far = await adv(mage, mw, bandit);
      ctx.log(JSON.stringify({ s: s?.tokens?.[0]?.name, near, far }));
      ctx.expect(!!s?.tokens?.length && (near.length > far.length), `the cleric, 30 ft away, against a creature 5 ft from the illusion: Advantage (${near.join(", ")})`);
      for ( const t of s?.tokens ?? [] ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      await drop(mage, ...ids);
    });

    await part(ctx, "Leomund's Tiny Hut", async () => {
      const i = await k.lend(mage, SP("phbsplLeomundsTi"), { system: { method: "atwill" } });
      const marks = async () => (await ctx.effectsFrom(mage, "leomunds-tiny-hut")).filter(e => !(e.statuses ?? []).includes("concentrating")).length;
      const huts = async () => (await k.gm(HUTS, { i })).length;
      const standing = () => ctx.until("one hut: a mark, an area", async () => ((await marks()) === 1) && ((await huts()) === 1));
      // Without `then`, a fixed pause: the hut cast again must leave one only.
      const cast = async (then=null) => { const u = await ctx.engine("use", { tokenId: mage.id, itemId: i }); if ( then ) await then(); else await pause(4000); return u; };
      await cast(standing);
      const a = [await marks(), await huts()];
      ctx.expect((a[0] === 1) && (a[1] === 1), `cast: one mark, one area (${a})`);
      await cast();
      const b = [await marks(), await huts()];
      ctx.expect((b[0] === 1) && (b[1] === 1), `cast again: the first one ends (${b})`);
      const p0 = xy(8, 28);
      await k.gm(`await canvas.scene.tokens.get(args.t).move([{ x: args.x, y: args.y, action: "walk" }], { "${MODULE_ID}": { cleared: true } }); return true;`, { t: mage.id, ...p0 });
      await ctx.until("the hut ended", async () => !(await marks()) && !(await huts()));
      const c = [await marks(), await huts()];
      ctx.expect(!c[0] && !c[1], `the caster 30 ft out of the hut: the spell ends (${c[0]} mark(s), ${c[1]} area(s) left)`);
      // The globe: the Zombi, 15 ft outside, casts the same spell at level 3 then 4 on the Magicien inside.
      await at(mage, 14, 28); await at(zombi, 19, 28);
      await cast(standing);
      await ctx.quiet("the hut set");
      const blight = async level => {
        const id = await k.lend(zombi, SP("phbsplBlight0000"), { system: { method: "atwill", level } });
        await ctx.setHp(mage, 200); await pause(500);
        await k.rig(1, ...Array(10).fill(1));
        const u = await k.use(zombi, id, null, [mage], {}, { wait: 2500 });
        await k.unrig();
        const lost = 200 - (await ctx.hp(mage));
        await drop(zombi, id);
        return { lost, e: u.error, step: u.r?.step ?? u.r?.unsettled, target: u.r?.targets?.map(t => t.reason ?? t.unaffected ?? null) };
      };
      const third = await blight(3), fourth = await blight(4);
      ctx.log(JSON.stringify({ hut: [await marks(), await huts()], third, fourth }));
      ctx.expect(!third.lost && !third.e, `inside the hut, a level 3 spell from outside: nothing (${third.lost})`);
      ctx.expect(fourth.lost > 0, `a level 4 spell: hurt (${fourth.lost})`);
      await k.gm(`const a = canvas.scene.tokens.get(args.t).actor; for ( const e of a.effects.filter(e => /Hut/i.test(e.name)) ) await e.delete(); return true;`, { t: mage.id });
      await at(zombi, 20, 28); await ctx.quiet("the hut taken down");
      await drop(mage, i); await at(mage, 14, 28); await ctx.quiet("the spell taken back");
      const srd = await k.lend(mage, "Compendium.dnd5e.spells24.Item.phbsplLeomundsTi", { system: { method: "atwill" } });
      const count = async () => [(await ctx.effectsFrom(mage, "tiny-hut")).filter(e => !(e.statuses ?? []).includes("concentrating")).length, (await k.gm(HUTS, { i: srd })).length];
      await ctx.engine("use", { tokenId: mage.id, itemId: srd });
      await ctx.until("the SRD hut: a mark, an area", async () => String(await count()) === "1,1");
      const d0 = await count();
      await k.gm(`await canvas.scene.tokens.get(args.t).move([{ x: args.x, y: args.y, action: "walk" }], { "${MODULE_ID}": { cleared: true } }); return true;`, { t: mage.id, ...p0 });
      await ctx.until("the SRD hut ended", async () => String(await count()) === "0,0");
      const d1 = await count();
      ctx.expect((String(d0) === "1,1") && (String(d1) === "0,0"), `control, the Core's own Tiny Hut (SRD), same move: it ends (${d0} → ${d1})`);
      await drop(mage, srd); await at(mage, 14, 28);
    });

    await part(ctx, "Magic Jar", async () => {
      const i = await k.lend(mage, SP("phbsplMagicJar00"), { system: { method: "atwill" } });
      await at(zombi, 15, 28);
      const read = () => k.gm(`const a = canvas.scene.tokens.get(args.t).actor; return { walk: a.system.attributes.movement.walk, on: a.effects.filter(e => !e.disabled && /Catatonic/.test(e.name)).length };`, { t: mage.id });
      if ( !ctx.expect(await k.fight([zombi, mage, bandit, fighter]), "combat: the Zombi's turn, next to the Magicien") ) return;
      const p = xy(20, 28), threats = () => ctx.engine("threats", { tokenId: zombi.id, point: { x: p.x + (k.grid / 2), y: p.y + (k.grid / 2) } });
      const r0 = await read(), t0 = await threats();
      const u = await k.use(mage, i, "rWrSlmlxvdtAcieq", []);
      const r1 = await read(), t1 = await threats();
      ctx.log(JSON.stringify({ r0, r1, t0, t1, e: u.error }));
      ctx.expect((r1.on === 1) && (r0.walk > 0) && !r1.walk, `cast with no target: Catatonic on the caster, Speed 0 (${r0.walk} → ${r1.walk})`);
      ctx.expect(t0.length && !t1.length, `no Reaction left to the body: no Opportunity Attack (${t0} → ${t1.join(", ") || "none"})`);
      await k.gm(`const a = canvas.scene.tokens.get(args.t).actor; await a.deleteEmbeddedDocuments("ActiveEffect", a.effects.filter(e => /Catatonic/.test(e.name)).map(e => e.id)); return true;`, { t: mage.id });
      await ctx.call("end-combat", { combatId: ctx.ownCombat }); ctx.ownCombat = null;
      await drop(mage, i); await at(zombi, 20, 28);
    });

    await part(ctx, "Beast of the Land", async () => {
      const beast = beasts["Beast of the Land"];
      if ( !ctx.expect(!!beast, "the Beast on the scene") ) return;
      const i = await k.gm(`const a = canvas.scene.tokens.get(args.t).actor; await a.update({ "flags.dnd5e.summon.mod": 5 }); return a.items.find(x => x.system.activities?.get("YDTFH2Wfs5q1HOSu"))?.id ?? null;`, { t: beast.id });
      await at(beast, 21, 28);
      const size = v => k.gm(`await canvas.scene.tokens.get(args.t).actor.update({ "system.traits.size": args.v }); return true;`, { t: zombi.id, v });
      ctx.restore(() => size("med"));
      const charge = async a => { await k.rig(18); const u = await k.use(beast, i, a, [zombi], { usageConfig: { [MODULE_ID]: { cost: "free" } } }, { wait: 3500 }); await k.unrig(); const p = (await k.statuses(zombi)).includes("prone"); if ( p ) { await ctx.call("set-status", { tokenId: zombi.id, statusId: "prone", active: false }).catch(() => {}); await ctx.removeStatusEffects(zombi, "prone").catch(() => {}); } return { p, hit: u.r?.targets?.[0]?.hit, e: u.error }; };
      const med = await charge("YDTFH2Wfs5q1HOSu");
      await size("huge"); await at(zombi, 20, 28);
      const huge = await charge("YDTFH2Wfs5q1HOSu");
      ctx.log(JSON.stringify({ med, huge }));
      ctx.expect(med.hit && med.p, "Charge on a Medium creature: Prone");
      ctx.expect(huge.hit && !huge.p, "on a Huge one: not");
      await size("med"); await at(beast, 30, 34); await at(zombi, 20, 28);
    });

    await part(ctx, "Undying Sentinel", async () => {
      const ids = [await k.lend(fighter, C("phbpdnPaladin000"), { system: { levels: 4 } }), await k.lend(fighter, C("phbpdnUndyingSen"))];
      const max = await k.gm(`return canvas.scene.tokens.get(args.t).actor.system.attributes.hp.max;`, { t: fighter.id });
      await ctx.setHp(fighter, 5); await pause(800);
      const a = await answering(ctx, () => ctx.engine("hurt", { tokenId: fighter.id, amount: 6 }), /Undying Sentinel/i, /Undying|rise|yes|use/i, 12000);
      await ctx.until("the Hit Points given back", async () => (await ctx.hp(fighter)) === Math.min(max, 13));
      const hp = await ctx.hp(fighter);
      ctx.log(JSON.stringify({ seen: a.seen, hp, max, uses: await value(fighter, ids[1]) }));
      ctx.expect(!!a.seen && ((await value(fighter, ids[1])) === 0), "0 Hit Points: asked, the use spent");
      ctx.expect(hp === Math.min(max, 13), `1 Hit Point, then three times the Paladin level 4: 13 (${hp})`);
      await ctx.setHp(fighter, 5); await pause(800);
      const b = await answering(ctx, () => ctx.engine("hurt", { tokenId: fighter.id, amount: 6 }), /Undying Sentinel/i, /none/i, 5000);
      ctx.expect(!b.seen && ((await ctx.hp(fighter)) === 0), "without a use: not asked, 0 Hit Points");
      await ctx.setHp(fighter, max); await drop(fighter, ...ids);
    });

    await part(ctx, "Inspiring Movement", async () => {
      const ids = [await k.lend(mage, C("phbbrdBard000000"), { system: { levels: 6 } }), await k.lend(mage, C("phbbrdBardicInsp")), await k.lend(mage, C("phbbrdInspiringM"))];
      await k.gm(`await canvas.scene.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.max": "3", "system.uses.spent": 0 }); return true;`, { t: mage.id, i: ids[1] });
      await at(bandit, 15, 28); await at(zombi, 22, 28);
      if ( !ctx.expect(await k.fight([bandit, zombi, fighter, mage]), "the Bandit's turn, next to the bard") ) return;
      const a = await answering(ctx, () => ctx.nextTurn(), /Inspiring Movement/i, /Inspiring Movement|Move|use|yes/i, 12000);
      await ctx.until("a Bardic Inspiration and the Reaction spent", async () => ((await value(mage, ids[1])) === 2) && !(await k.budget(mage))?.reaction);
      const u = await value(mage, ids[1]);
      const reaction = (await k.budget(mage))?.reaction;
      const b = await answering(ctx, () => ctx.nextTurn(), /Inspiring Movement/i, /none/i, 6000);
      ctx.log(JSON.stringify({ a: a.seen, u, reaction, b: b.seen }));
      ctx.expect(!!a.seen && (u === 2) && !reaction, `an enemy ends its turn 5 ft away: offered; a Reaction and an Inspiration spent (${u}, ${reaction})`);
      ctx.expect(!b.seen, "an enemy ending its turn 40 ft away: not offered");
    });
    await k.noErrors();
  }
};
