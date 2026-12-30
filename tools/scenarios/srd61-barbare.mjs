/**
 * §434: the SRD 6.1 dnd5e Brutal Strike played in game (§433, points 4 and 5). Spell arena (Caster, Target, Hero). The Hero
 * (pregenerated Barbarian) receives, lent from the `dnd5e.classes24` compendium (SRD 6.1, not the Handbook), Reckless Attack,
 * Brutal Strike — the single item carrying the four strikes and their effects — and, at level 13, Improved Brutal Strike (empty
 * in this data). The Caster receives a club and the SRD 6.1 Sacred Flame. Checks:
 *  - level 9, Hamstring Blow: the Target carries "Hamstrung" only once, its ground Speed drops by exactly 15 ft (the effect
 *    already removes 15 ft through `movement.bonus`; the engine does not add its −15);
 *  - level 9, Staggering Blow requested without Improved Brutal Strike: nothing is placed (the option does not exist yet);
 *  - Forceful Blow: the Target is pushed 15 ft (3 cells);
 *  - level 13, Staggering Blow: the Target carries "Staggered"; it no longer threatens the Hero who moves away (no Opportunity
 *    Attack, witness before the hit); its saving throw against the Caster's Sacred Flame has Disadvantage;
 *  - level 13, Sundering Blow: the Target carries "Sundered"; a second attack by the Hero does not have the +5; the Caster's
 *    attack does, and the effect is consumed;
 *  - level 17 (Improved Brutal Strike (2)): two effects at once, Staggered and Sundered.
 * Puts back levels, positions, HP, effects; removes the lent items.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const SRD = "Compendium.dnd5e";
const EFFECTS = { hamstrung: "bg9jWpPRIJ0Q2vPY", staggered: "uacly0JAXLVwAS6y", sundered: "Q0ou16II1WEcCdyW" };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for ( const k of keys.slice(0, -1) ) o = (o[k] ??= {});
  o[keys.at(-1)] = value;
}

export default {
  name: "srd61-barbare — Coup brutal du SRD 6.1 : handicapant, puissant, chancelant, fendant, deux effets",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible", "Héros"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, target, hero] = await Promise.all(names.map(n => ctx.token(n)));
    const grid = ARENE_SORTS.grid;
    const homes = new Map();
    for ( const t of [caster, target, hero] ) homes.set(t.id, await ctx.position(t));
    const tc = homes.get(target.id);

    const lent = [];
    const lend = async (t, uuid, extra={}) => {
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      setPath(itemData, "flags.dnd5e.sourceId", uuid);
      for ( const [k, v] of Object.entries(extra) ) setPath(itemData, k, v);
      const r = await ctx.call("upsert-actor-item", { actorId: t.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      lent.push([t, r.id]);
      return r.id;
    };
    const cls = await ctx.itemId(hero.id, "barbarian");
    const levels0 = ((await ctx.call("get-actor", { actorId: hero.actorId })).items ?? []).find(i => i._id === cls)?.system?.levels ?? 1;
    const setLevel = n => ctx.call("upsert-actor-item", { actorId: hero.actorId, itemData: { "system.levels": n }, match: { path: "_id", value: cls } });
    ctx.restore(() => setLevel(levels0).catch(() => {}));

    const reset = async () => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      for ( const [t, id] of lent.splice(0) ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: t.actorId, itemId: id }).catch(() => {});
      for ( const t of [caster, target, hero] ) {
        for ( const e of await ctx.effects(t) ) {
          await ctx.call("remove-embedded-effect", { documentType: "Actor", id: t.actorId, effectId: e._id ?? e.id }).catch(() => {});
        }
        for ( const s of ["stunned", "prone"] ) await ctx.call("set-status", { tokenId: t.id, statusId: s, active: false }).catch(() => {});
        await ctx.setHp(t, 999).catch(() => {});
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: 0 }).catch(() => {});
      }
      await setLevel(levels0).catch(() => {});
      await ctx.call("update-actor", { actorId: hero.actorId, actorData: { "flags.dnd5e-combat.recklessTurn": null, "flags.dnd5e-combat.brutalTurn": null } }).catch(() => {});
      await pause(800);
    };
    ctx.restore(reset);
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await reset();
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${name}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    /** Combat: the Hero (20), the Caster (15), the Target (10); on the Hero's turn. */
    const fight = async () => {
      const order = [[hero, 20], [caster, 15], [target, 10]];
      await ctx.startCombat(order.map(([t]) => t));
      const c = await state();
      for ( const [t, v] of order ) await ctx.call("set-initiative", { combatantId: c.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
      for ( let i = 0; (i < 4) && ((await current()) !== hero.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
      return (await current()) === hero.id;
    };
    /** The terms of an attack formula that the second has in addition to the first ("+5"…), dice aside. */
    const terms = f => f.replace(/\s/g, "").split(/(?=[+-])/).filter(t => t && !/d20/.test(t));
    const extraTerms = (base, other) => {
      const left = terms(base);
      return terms(other).filter(t => { const i = left.indexOf(t); if ( i < 0 ) return true; left.splice(i, 1); return false; });
    };
    const attack = async (attacker, itemId, victim, usage={}) => {
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: attacker.id, itemId, activityType: "attack", targetTokenIds: [victim.id], usageConfig: { [MODULE_ID]: usage } });
      const r = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      await pause(1500);
      const msgs = await ctx.messagesSince(since);
      const roll = msgs.find(m => m.type === "attack")?.rolls?.[0] ?? null;
      return { hit: r?.targets?.find(t => t.name === victim.name)?.hit ?? null, mode: roll?.options?.advantageMode ?? null,
        formula: roll?.formula ?? "", total: roll?.total ?? null };
    };
    /** The Hero's Brutal Strike (reckless), until it hits (12 tries). */
    const brutal = async (axe, options) => {
      let a = null;
      for ( let i = 0; i < 12; i++ ) {
        await ctx.call("update-actor", { actorId: hero.actorId, actorData: { "flags.dnd5e-combat.brutalTurn": null } });
        a = await attack(hero, axe, target, { reckless: true, brutal: options });
        if ( a.hit ) break;
      }
      await pause(1500);
      return a?.hit ? a : null;
    };
    /** The Target's effects copied from a Brutal Strike effect: the copy keeps its source effect (`_stats.duplicateSource`) or name. */
    const NAMES = { [EFFECTS.hamstrung]: /Hamstrung/i, [EFFECTS.staggered]: /Staggered/i, [EFFECTS.sundered]: /Sundered/i };
    const effectsOf = async id => (await ctx.effects(target)).filter(e => !e.disabled
      && (String(e._stats?.duplicateSource ?? "").endsWith(`.ActiveEffect.${id}`) || NAMES[id].test(e.name ?? "")));
    const walk = async t => (await ctx.engine("stats", { tokenId: t.id }))?.speed?.walk ?? null;
    /** The Hero ready: level, SRD 6.1 Reckless Attack and Brutal Strike, the greataxe. */
    const ready = async level => {
      await setLevel(level);
      await lend(hero, `${SRD}.classes24.Item.phbbrbRecklessAt`);
      await lend(hero, `${SRD}.classes24.Item.phbbrbBrutalStri`);
      if ( level >= 13 ) await lend(hero, `${SRD}.classes24.Item.phbbrbImpBrutalS`);
      if ( level >= 17 ) await lend(hero, `${SRD}.classes24.Item.phbbrbImp2Brutal`);
      await pause(500);
      return ctx.itemId(hero.id, "greataxe");
    };
    const placeHero = async (dx, dy) => { await ctx.call("move-token", { tokenId: hero.id, x: tc.x + dx * grid, y: tc.y + dy * grid, elevation: 0 }); await pause(800); };

    await part("Coup handicapant (level 9)", async () => {
      const axe = await ready(9);
      await placeHero(-1, 0);
      const speed0 = await walk(target);
      if ( !ctx.expect(await fight(), "combat: on the Héros's turn") ) return;
      const a = await brutal(axe, ["hamstring"]);
      if ( !ctx.expect(!!a, "the Coup brutal hits (12 tries)") ) return;
      ctx.expect(a.mode !== 1, `the roll has no Advantage from Témérité (mode ${a.mode})`);
      const placed = await effectsOf(EFFECTS.hamstrung);
      ctx.expect(placed.length === 1, `the Cible carries « Hamstrung » only once (${(await ctx.effects(target)).map(e => e.name).join(", ") || "no effect"})`);
      const speed = await walk(target);
      ctx.expect((speed0 !== null) && (speed === speed0 - 15), `the Cible's walking Speed ${speed0} → ${speed} ft (−15 exactly, not −30)`);
      const changes = (placed[0]?.system?.changes ?? placed[0]?.changes ?? []).map(c => `${c.key} ${c.type ?? c.mode} ${c.value}`);
      ctx.log(`changes of the placed effect: ${changes.join(" ; ") || "none"}`);
    });

    await part("Coup chancelant without Coup brutal amélioré (level 9)", async () => {
      const axe = await ready(9);
      await placeHero(-1, 0);
      if ( !ctx.expect(await fight(), "combat: on the Héros's turn") ) return;
      const a = await brutal(axe, ["staggering"]);
      if ( !ctx.expect(!!a, "the Coup brutal hits (12 tries)") ) return;
      ctx.expect(!(await effectsOf(EFFECTS.staggered)).length, "level 9: the option does not exist, the Cible does not carry « Staggered »");
    });

    await part("Coup puissant", async () => {
      const axe = await ready(9);
      await placeHero(0, 1);   // under the Target: the push sends it upward, free cells
      if ( !ctx.expect(await fight(), "combat: on the Héros's turn") ) return;
      const a = await brutal(axe, ["forceful"]);
      if ( !ctx.expect(!!a, "the Coup brutal hits (12 tries)") ) return;
      let at = await ctx.position(target);
      for ( let n = 0; (n < 10) && (at.y === tc.y); n++ ) { await pause(500); at = await ctx.position(target); }
      const cells = Math.round((tc.y - at.y) / grid);
      ctx.expect((cells === 3) && (at.x === tc.x), `the Cible is pushed 3 squares (15 ft) away from the Héros (${cells} square(s), x ${tc.x} → ${at.x})`);
    });

    await part("Coup chancelant (level 13)", async () => {
      const axe = await ready(13);
      const flame = await lend(caster, `${SRD}.spells24.Item.phbsplSacredFlam`, { "system.method": "atwill" });
      // The Target armed with a club: it threatens whoever leaves its reach (witness before the hit).
      await lend(target, `${SRD}.equipment24.Item.phbwepClub000000`, { "system.equipped": true, "system.proficient": 1 });
      await placeHero(-1, 0);
      if ( !ctx.expect(await fight(), "combat: on the Héros's turn") ) return;
      const away = { x: tc.x - 4 * grid + grid / 2, y: tc.y + grid / 2 };
      const before = await ctx.engine("threats", { tokenId: hero.id, point: away });
      ctx.log(`control: moving away from the Cible is threatened by ${before.join(", ") || "nobody"}`);
      const a = await brutal(axe, ["staggering"]);
      if ( !ctx.expect(!!a, "the Coup brutal hits (12 tries)") ) return;
      ctx.expect((await effectsOf(EFFECTS.staggered)).length === 1, `the Cible carries « Staggered » (${(await ctx.effects(target)).map(e => e.name).join(", ")})`);
      const after = await ctx.engine("threats", { tokenId: hero.id, point: away });
      ctx.expect(before.includes("Cible") && !after.includes("Cible"), `staggered, the Cible no longer threatens the Héros moving away (before: ${before.join(", ") || "nobody"}; after: ${after.join(", ") || "nobody"})`);
      await ctx.nextTurn(); await pause(2500);   // Caster's turn: the effect holds until the start of the Hero's turn
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: caster.id, itemId: flame, activityType: "save", targetTokenIds: [target.id], consume: false });
      if ( used.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2000);
      const save = (await ctx.messagesSince(since)).find(m => (m.flags?.dnd5e?.roll?.type === "save") || (m.type === "save"));
      const mode = save?.rolls?.[0]?.options?.advantageMode ?? null;
      ctx.expect(mode === -1, `the Cible's save against the Flamme sacrée has Disadvantage (mode ${mode})`);
    });

    await part("Coup fendant (level 13)", async () => {
      const axe = await ready(13);
      const club = await lend(caster, `${SRD}.equipment24.Item.phbwepClub000000`, { "system.equipped": true, "system.proficient": 1 });
      await placeHero(-1, 0);
      await ctx.call("move-token", { tokenId: caster.id, x: tc.x, y: tc.y - grid, elevation: 0 });
      await pause(800);
      // Witness: the Caster's club attack bonus, without "Sundered".
      const plain = await attack(caster, club, target, { confirmed: true });
      if ( !ctx.expect(await fight(), "combat: on the Héros's turn") ) return;
      const a = await brutal(axe, ["sundering"]);
      if ( !ctx.expect(!!a, "the Coup brutal hits (12 tries)") ) return;
      ctx.expect((await effectsOf(EFFECTS.sundered)).length === 1, `the Cible carries « Sundered » (${(await ctx.effects(target)).map(e => e.name).join(", ")})`);
      const own = await attack(hero, axe, target, { reckless: true, brutal: false });
      ctx.expect(!extraTerms(a.formula, own.formula).length && (await effectsOf(EFFECTS.sundered)).length === 1,
        `the Héros's next attack: nothing more than its Coup brutal (« ${a.formula} » → « ${own.formula} »), the effect stays`);
      await ctx.nextTurn(); await pause(2500);   // the Lanceur's turn
      const other = await attack(caster, club, target, { confirmed: true });
      const extra = extraTerms(plain.formula, other.formula);
      ctx.expect((extra.length === 1) && (extra[0] === "+5"), `the Lanceur's attack: +5 from Sundered (« ${plain.formula} » → « ${other.formula} »)`);
      let gone = false;
      for ( let n = 0; (n < 12) && !gone; n++ ) { gone = !(await effectsOf(EFFECTS.sundered)).length; if ( !gone ) await pause(500); }
      ctx.expect(gone, "« Sundered » is consumed by that attack");
    });

    await part("Two effects (level 17)", async () => {
      const axe = await ready(17);
      await placeHero(-1, 0);
      if ( !ctx.expect(await fight(), "combat: on the Héros's turn") ) return;
      const a = await brutal(axe, ["staggering", "sundering"]);
      if ( !ctx.expect(!!a, "the Coup brutal hits (12 tries)") ) return;
      const st = (await effectsOf(EFFECTS.staggered)).length;
      const su = (await effectsOf(EFFECTS.sundered)).length;
      ctx.expect((st === 1) && (su === 1), `the Cible carries « Staggered » and « Sundered » (${st}, ${su})`);
    });
  }
};
