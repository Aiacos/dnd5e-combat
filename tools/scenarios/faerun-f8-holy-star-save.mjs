/**
 * Heroes of Faerun F8, Holy Star of Mystra, the numbers of the deflection and of the cover on saves, « Arène des sorts »:
 *  1. the replay uses the CASTER's own spell save DC (not the bearer's): the two DCs differ, the caster's die is forced between them, and
 *     the DC the replay asks for and its outcome follow the caster's (one direction each way);
 *  2. the replay spends nothing: the caster's slots after the cast and its replay are those of the cast alone; an UPCAST spell is replayed
 *     at the level it was cast at (the replay card's scaling);
 *  3. a targeted Dexterity save against the bearer gets +5 from the mote, and an area (Fireball) too; without the mote, neither.
 * Puts back: slots, lent items, effects, hit points, the Cible's DC bonus.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots, lend } from "../lib/arcana.mjs";
import { hasHeroes, pause } from "../lib/faerun-f3.mjs";
import { script, fixedBlast } from "../lib/faerun-f8.mjs";
import { lendStar, clearStar, castStar, castAtBearer, slotsLeft } from "../lib/faerun-f8-star.mjs";

const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const YES = /turn it back|le retourner|devolver|renvoy/i;

export default {
  name: "faerun F8 — Holy Star of Mystra: the caster's own DC and level in the replay, +5 on Dexterity saves",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const bearer = await ctx.token("Lanceur");
    const foe = await ctx.token("Cible");
    const hp = new Map();
    for ( const t of [bearer, foe] ) hp.set(t, await ctx.hp(t));
    const mode0 = (await ctx.engine("setting", { key: "reactionPrompts" }))?.now ?? "level";
    ctx.restore(async () => {
      await ctx.engine("setting", { key: "reactionPrompts", value: mode0 }).catch(() => {});
      for ( const [t, v] of hp ) await ctx.setHp(t, v).catch(() => {});
    });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await ctx.setHp(bearer, 500);
    await setSlots(ctx, bearer, { spell8: 9 });
    await setSlots(ctx, foe, { spell2: 9, spell3: 9, spell5: 3 });
    const star = await lendStar(ctx, bearer);
    ctx.restore(() => clearStar(ctx, bearer, star).catch(() => {}));
    const lendFoe = async id => (await lend(ctx, foe, PHB(id), { system: { method: "spell" } })).itemId;
    const mockery = await lendFoe("phbsplViciousMoc");
    const hold = await lendFoe("phbsplHoldPerson");
    const fireball = await lendFoe("phbsplFireball00");
    const actorOf = (t, expr) => script(ctx, `const a = canvas.tokens.get(args.t).actor; return ${expr};`, { t: t.id });
    const wisMod = await actorOf(foe, "a.system.abilities.wis.save.value");
    const dexMod = await actorOf(bearer, "a.system.abilities.dex.save.value");
    const bearerDc = await actorOf(bearer, "a.system.attributes.spell.dc");
    const dc0 = await actorOf(foe, "a.system.bonuses.spell.dc ?? \"\"");
    const baseDc = await actorOf(foe, "a.system.attributes.spell.dc");
    const setFoeDc = async target => script(ctx, `const a = canvas.tokens.get(args.t).actor; await a.update({ "system.bonuses.spell.dc": args.v }); return a.system.attributes.spell.dc;`, { t: foe.id, v: String(target - baseDc + (Number(dc0) || 0)) });
    ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.bonuses.spell.dc": args.v }); return true;`, { t: foe.id, v: dc0 }).catch(() => {}));
    const clean = () => script(ctx, `const a = canvas.tokens.get(args.t).actor; const ids = a.effects.filter(e => e.statuses.has("paralyzed") || e.statuses.has("concentrating")).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return true;`, { t: foe.id });
    ctx.restore(() => clean().catch(() => {}));
    const withMote = async on => {
      const has = await actorOf(bearer, "a.effects.some(e => e.name === \"Holy Star of Mystra\")");
      if ( on && !has ) { await setSlots(ctx, bearer, { spell8: 9 }); await castStar(ctx, bearer, star, { target: null }); }
      if ( !on && has ) await clearStar(ctx, bearer, star);
      await pause(1000);
    };
    const flush = () => ctx.call("get-client-errors", { levels: ["log", "warn"], clear: true, limit: 200 });
    const saveTotals = async cards => {
      const out = [];
      for ( const m of cards.filter(c => c.type === "save") ) {
        out.push(await script(ctx, `const m = game.messages.get(args.id); return { who: m.getAssociatedActor()?.name ?? null, total: m.rolls[0]?.total ?? null };`, { id: m.id }));
      }
      return out;
    };

    await withMote(true);
    ctx.log(`bearer spell DC ${bearerDc}, Cible base DC ${baseDc}, Cible Wisdom save ${wisMod}, bearer Dexterity save ${dexMod}`);

    // 1. The DC of the replay is the caster's, whichever is higher.
    for ( const [label, foeDc, total, hurt] of [["higher than the bearer's", bearerDc + 6, bearerDc + 3, true], ["lower than the bearer's", bearerDc - 6, bearerDc - 3, false]] ) {
      const dc = await setFoeDc(foeDc);
      const face = Math.min(20, Math.max(1, total - wisMod));
      await ctx.setHp(foe, 500);
      await flush();
      const r = await castAtBearer(ctx, { foe, bearer, itemId: mockery, pick: YES, foeFace: face });
      const lines = (await ctx.engineLog()).map(String);
      const asked = lines.filter(l => /saving throw DC \d+ requested from/.test(l));
      ctx.log(`DC ${label}: foe DC ${dc}, total ${face + wisMod}, requests ${JSON.stringify(asked.map(l => l.slice(-60)))}`);
      ctx.expect(!r.error && !!r.asked && r.replay.length === 1, `the spell was turned back (${r.replay.length} replay)`);
      ctx.expect(dc === foeDc && foeDc !== bearerDc, `the two DCs differ (Cible ${dc}, Lanceur ${bearerDc})`);
      ctx.expect(asked.some(l => new RegExp(`DC ${dc} requested from ${foe.name}`).test(l)), `the replay asks the Cible for DC ${dc}, his own (${JSON.stringify(asked.map(l => l.slice(-50)))})`);
      const lost = 500 - (await ctx.hp(foe));
      ctx.expect(hurt ? lost > 0 : lost === 0, `his total ${face + wisMod} ${hurt ? "fails" : "succeeds"} against DC ${dc}: ${hurt ? "he is hurt" : "he is not"} (${lost} lost)`);
    }
    await setFoeDc(baseDc);

    // 2. Nothing more is spent, and the level is the one the spell was cast at.
    const slots0 = await slotsLeft(ctx, foe, 5);
    await clean();
    const up = await castAtBearer(ctx, { foe, bearer, itemId: hold, slot: 5, pick: YES, foeFace: 1 });
    await pause(2000);
    const slots1 = await slotsLeft(ctx, foe, 5);
    const scaling = up.replay[0] ? await script(ctx, `return game.messages.get(args.id).system.scaling ?? 0;`, { id: up.replay[0].id }) : null;
    const original = up.cards.find(m => m.type === "usage" && !m.flags?.["dnd5e-combat"]?.areaTick);
    const originalScaling = original ? await script(ctx, `return game.messages.get(args.id).system.scaling ?? 0;`, { id: original.id }) : null;
    ctx.log(`upcast: slots ${slots0} -> ${slots1}, scaling original ${originalScaling} replay ${scaling}`);
    ctx.expect(up.replay.length === 1 && !up.error, `the upcast spell was turned back (${up.replay.length} replay)`);
    ctx.expect(slots1 === slots0 - 1, `the cast spent one level 5 slot, its replay none (${slots0} -> ${slots1})`);
    ctx.expect(scaling === 3 && originalScaling === 3, `the replay is at the level it was cast at: 3 above Hold Person's level (original ${originalScaling}, replay ${scaling})`);
    await clean();

    // 3. +5 on Dexterity saves, targeted and area, with the mote; none without it.
    const blast = await fixedBlast(ctx, foe, "Scenario targeted blast", [["1d4", ["fire"]]], { dc: 15 });
    for ( const [on, label] of [[true, "with the mote"], [false, "without the mote"]] ) {
      await withMote(on);
      ctx.log(`${label}: ${JSON.stringify(await actorOf(bearer, "({ statuses: [...a.statuses].filter(s => /cover/.test(s)), coverBonus: a.coverBonus, acCover: a.system.attributes.ac.cover, ac: a.system.attributes.ac.value, dexSave: a.system.abilities.dex.save.value })"))}`);
      await ctx.setHp(bearer, 500);
      // Targeted Dexterity save.
      let since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face: 20, count: 3 });
      const used = await ctx.use({ tokenId: foe.id, itemId: blast, consume: false, targetTokenIds: [bearer.id], usageConfig: { "dnd5e-combat": { autoReact: null } } });
      await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(err => ctx.log(`settle: ${err.message}`));
      await pause(2500);
      let totals = (await saveTotals(await ctx.messagesSince(since))).filter(s => s.who === bearer.name);
      ctx.log(`targeted Dexterity save ${label}: ${JSON.stringify(totals)}`);
      ctx.expect(totals.length === 1 && totals[0].total === 20 + dexMod + (on ? 5 : 0), `a targeted Dexterity save ${label}: 20 + ${dexMod}${on ? " + 5" : ""} = ${20 + dexMod + (on ? 5 : 0)} (${totals[0]?.total})`);
      // Area (Fireball taking only him).
      await ctx.setHp(bearer, 500);
      const area = await castAtBearer(ctx, { foe, bearer, itemId: fireball, slot: 3, face: 20, ms: 6000, area: { shape: "rectangle", ...(await ctx.box(bearer)) } });
      totals = (await saveTotals(area.cards)).filter(s => s.who === bearer.name);
      ctx.log(`area Dexterity save ${label}: ${JSON.stringify(totals)}, all ${JSON.stringify(await saveTotals(area.cards))}, types ${JSON.stringify(area.types)}, error ${area.error}`);
      ctx.expect(totals.length >= 1 && totals[0].total === 20 + dexMod + (on ? 5 : 0), `an area Dexterity save ${label}: ${20 + dexMod + (on ? 5 : 0)} (${totals[0]?.total})`);
      await ctx.setHp(bearer, 500);
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
