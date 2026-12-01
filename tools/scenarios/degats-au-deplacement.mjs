/**
 * §594 — moment `movesWillingly`: the creature hit carries a charge until the start of the caster's next turn; if it moves 5 ft or more
 * of its own accord, it takes thunder damage and the charge ends. Spell arena (Lanceur, Ennemi au contact). The Lanceur gets an
 * invented melee cantrip (name invented, no text) whose identifier is `booming-blade`, so the shipped rule (content/tashas.mjs) holds
 * for it whatever its ids — the shape a homebrew conversion makes: one melee weapon attack of the spell, slashing damage.
 * The target gets AC 1 and 300 HP. In a combat where the Lanceur acts first:
 *  1. level 1: a hit marks the target, no extra thunder on the hit; a willing step of one square (still within reach: no opportunity
 *     attack) deals the thunder damage, one d8, and the mark is gone;
 *  2. a push (`move-token`, a `displace` step) does nothing, the mark stays; standing still, it ends at the start of the caster's
 *     next turn;
 *  3. level 5: the hit adds one d8 thunder to the weapon roll; the willing step deals two d8;
 *  4. the other shape, the one the system gives a weapon cantrip (True Strike of the Player's Handbook, lent with the identifier
 *     `booming-blade`, an invented name and its enchantment emptied): the caster's own weapon (an invented one) is enchanted, its
 *     attack hits, the target is marked, a willing step deals one d8 thunder. Not applicable without the Player's Handbook.
 * Lent item, AC, HP, spellcasting level, positions restored.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const MARK = "booming-blade";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The invented cantrip: a melee weapon attack of the spell itself, no effect of its own. */
function cantrip() {
  const id = "dasMoveDmgAtk001";
  return {
    name: "Invented Thunder Edge", type: "spell", img: "icons/svg/sword.svg",
    system: {
      identifier: "booming-blade", level: 0, school: "evo", method: "atwill", prepared: 1,
      activation: { type: "action", value: 1 }, range: { units: "self" },
      target: { affects: { type: "creature", count: "1" } }, duration: { value: "1", units: "round" },
      activities: {
        [id]: {
          _id: id, type: "attack", activation: { type: "action", value: 1 },
          attack: { type: { value: "melee", classification: "weapon" }, ability: "" },
          range: { units: "ft", value: "5" }, target: { affects: { type: "creature", count: "1" } },
          damage: { includeBase: false, parts: [{ number: 1, denomination: 8, types: ["slashing"] }] }
        }
      }
    },
    flags: { [MODULE_ID]: { lentFrom: "scenario:degats-au-deplacement" } }
  };
}

export default {
  name: "degats-au-deplacement — willing move after a hit: thunder damage, the charge ends; pushed: nothing; caster's next turn: ends (§594)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Lanceur", "Ennemi au contact"].every(n => tokens.some(t => t.name === n)) ) {
      ctx.log("Lanceur and Ennemi au contact required (tools/arene-sorts.mjs): not applicable"); return;
    }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Ennemi au contact");
    const grid = ARENE_SORTS.grid;
    const homes = new Map();
    for ( const t of [caster, target] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const home = homes.get(target.id).pos;

    // Spellcasting level of the NPC caster (dnd5e: cantrip step = `attributes.spell.level` when it has no `details.level`).
    const casterData = await ctx.call("get-actor", { actorId: caster.actorId });
    const level0 = { spell: casterData?.system?.attributes?.spell?.level ?? 0, details: casterData?.system?.details?.level ?? null };
    const targetData = await ctx.call("get-actor", { actorId: target.actorId });
    const ac0 = { calc: targetData?.system?.attributes?.ac?.calc ?? "default", flat: targetData?.system?.attributes?.ac?.flat ?? null };
    const setLevel = level => ctx.call("update-actor", { actorId: caster.actorId, actorData: { "system.attributes.spell.level": level, "system.details.level": 0 } });
    ctx.restore(() => ctx.call("update-actor", { actorId: caster.actorId,
      actorData: { "system.attributes.spell.level": level0.spell, "system.details.level": level0.details } }).catch(() => {}));
    ctx.restore(() => ctx.call("update-actor", { actorId: target.actorId,
      actorData: { "system.attributes.ac.calc": ac0.calc, "system.attributes.ac.flat": ac0.flat } }).catch(() => {}));
    await ctx.call("update-actor", { actorId: target.actorId, actorData: { "system.attributes.ac.calc": "flat", "system.attributes.ac.flat": 1 } });

    const r = await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData: cantrip(),
      match: { path: `flags.${MODULE_ID}.lentFrom`, value: "scenario:degats-au-deplacement" } });
    const spellId = r.itemId ?? r.id ?? (await ctx.itemId(caster.id, "booming-blade"));
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: spellId }).catch(() => {}));

    const marks = async () => (await ctx.effects(target)).filter(e => (e.flags?.[MODULE_ID]?.mark ?? e.flags?.mark) === MARK);
    const { sceneId } = await ctx.scene();
    const { data: tdata } = await ctx.call("get-scene-object", { type: "Token", objectId: target.id });
    const holder = tdata.actorLink ? { documentType: "Actor", id: tdata.actorId } : { uuid: `Scene.${sceneId}.Token.${target.id}.Actor.${tdata.actorId}` };
    const clearMarks = async () => {
      for ( const e of await marks() ) await ctx.call("remove-embedded-effect", { ...holder, effectId: e._id ?? e.id }).catch(() => {});
    };
    const reset = async () => {
      await clearMarks();
      await ctx.setHp(target, 300);
      await ctx.call("move-token", { tokenId: target.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {});
      await pause(700);
    };
    ctx.restore(async () => {
      await clearMarks();
      for ( const [id, h] of homes ) {
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: 0 }).catch(() => {});
        const t = id === caster.id ? caster : target;
        if ( Number.isFinite(h.hp) ) await ctx.setHp(t, h.hp).catch(() => {});
      }
    });

    // A combat where the Lanceur acts first.
    await ctx.startCombat([caster, target]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat0 = await state();
    for ( const [t, v] of [[caster, 20], [target, 10]] ) {
      await ctx.call("set-initiative", { combatantId: combat0.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 3) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1200); }

    /** The cantrip's attack on the target, until it hits (AC 1: only a natural 1 misses). The damage cards of that hit. */
    const strike = async () => {
      for ( let i = 0; i < 4; i++ ) {
        const since = await ctx.lastMessageId();
        const used = await ctx.use({ tokenId: caster.id, itemId: spellId, activityType: "attack", consume: false, targetTokenIds: [target.id] });
        const res = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
        await pause(2500);
        if ( res?.targets?.some(t => t.hit) ) return (await ctx.messagesSince(since)).filter(m => m.type === "damage");
      }
      return null;
    };
    /** One willing step to the square west of the target (still next to the Lanceur): the bearer's damage cards it made. */
    const step = async () => {
      const since = await ctx.lastMessageId();
      const cell = { i: Math.round(home.y / grid), j: Math.round(home.x / grid) - 1 };
      await ctx.engine("rawMove", { tokenId: target.id, cell, action: "walk", settleMs: 2500 });
      await pause(1500);
      return (await ctx.messagesSince(since)).filter(m => (m.flags?.[MODULE_ID]?.bearerDamage ?? m.flags?.bearerDamage)?.moment === "movesWillingly");
    };
    const formulas = msgs => msgs.flatMap(m => (m.rolls ?? []).map(x => String(x.formula ?? ""))).join(" + ");
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await reset();
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${name}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };

    await part("level 1: hit, willing step → 1d8 thunder, the charge ends", async () => {
      await setLevel(1);
      await reset();
      const hit = await strike();
      if ( !ctx.expect(!!hit, "the cantrip hits (4 tries)") ) return;
      const bonuses = hit.flatMap(m => m.flags?.[MODULE_ID]?.bonuses ?? []);
      ctx.expect(!bonuses.some(b => b.damageType === "thunder"), `level 1: no extra thunder on the hit (rolls ${formulas(hit)})`);
      ctx.expect((await marks()).length === 1, "the target carries the charge after the hit");
      const hp = await ctx.hp(target);
      const cards = await step();
      ctx.expect(cards.length === 1, `one willing square: the bearer's damage card (${cards.length})`);
      ctx.expect(/^1d8/.test(formulas(cards)), `the damage is one d8 at level 1 (${formulas(cards)})`);
      ctx.expect((await ctx.hp(target)) < hp, `thunder damage applied (${hp} → ${await ctx.hp(target)})`);
      ctx.expect((await marks()).length === 0, "the charge ended");
    });

    await part("pushed: nothing; standing still: ends at the caster's next turn", async () => {
      await setLevel(1);
      const hit = await strike();
      if ( !ctx.expect(!!hit, "the cantrip hits (4 tries)") ) return;
      const hp = await ctx.hp(target);
      const since = await ctx.lastMessageId();
      await ctx.call("move-token", { tokenId: target.id, x: home.x - grid, y: home.y, elevation: 0 });
      await pause(2500);
      const cards = (await ctx.messagesSince(since)).filter(m => (m.flags?.[MODULE_ID]?.bearerDamage ?? m.flags?.bearerDamage)?.moment === "movesWillingly");
      ctx.expect(!cards.length && ((await ctx.hp(target)) === hp), `pushed one square: no damage (${cards.length} card, HP ${hp} → ${await ctx.hp(target)})`);
      ctx.expect((await marks()).length === 1, "pushed: the charge stays");
      // The target's turn, then the caster's: the charge ends as the caster's turn starts.
      await ctx.nextTurn(); await pause(1500);
      ctx.expect((await marks()).length === 1, "the target's own turn: the charge still there");
      await ctx.nextTurn(); await pause(2000);
      ctx.expect((await current()) === caster.id, "back to the caster's turn");
      ctx.expect((await marks()).length === 0, "the caster's next turn starts: the charge ended");
    });

    await part("level 5: extra 1d8 thunder on the hit, 2d8 on the willing step", async () => {
      await setLevel(5);
      for ( let i = 0; (i < 3) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1200); }
      const hit = await strike();
      if ( !ctx.expect(!!hit, "the cantrip hits (4 tries)") ) return;
      const bonuses = hit.flatMap(m => m.flags?.[MODULE_ID]?.bonuses ?? []);
      ctx.expect(bonuses.some(b => (b.damageType === "thunder") && /^1d8$/.test(String(b.formula))),
        `level 5: the hit carries 1d8 thunder (${JSON.stringify(bonuses.map(b => `${b.formula} ${b.damageType}`))}; rolls ${formulas(hit)})`);
      const cards = await step();
      ctx.expect(cards.length === 1, `one willing square: the bearer's damage card (${cards.length})`);
      ctx.expect(/^2d8/.test(formulas(cards)), `the damage is two d8 at level 5 (${formulas(cards)})`);
      ctx.expect((await marks()).length === 0, "the charge ended");
    });
    await part("enchant shape: own weapon enchanted, its hit marks, the willing step deals 1d8", async () => {
      const packs = await ctx.call("list-compendiums", {}).catch(() => null);
      if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook.spells") ) { ctx.log("Player's Handbook absent: enchant shape not applicable"); return; }
      await setLevel(1);
      for ( let i = 0; (i < 3) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1200); }
      // The cantrip: True Strike's data (one `enchant` activity on the caster's weapon), under the identifier, its changes emptied.
      const { data } = await ctx.call("get-compendium-entry", { uuid: "Compendium.dnd-players-handbook.spells.Item.phbsplTrueStrike" });
      const { _id, folder, ownership, _stats, ...spellData } = data;
      spellData.name = "Invented Weapon Charge";
      spellData.system = { ...spellData.system, identifier: "booming-blade", method: "atwill", prepared: 1 };
      spellData.effects = (spellData.effects ?? []).map(e => ({ ...e, changes: [], system: { ...(e.system ?? {}), changes: [] } }));
      spellData.flags = { ...(spellData.flags ?? {}), [MODULE_ID]: { lentFrom: "scenario:degats-au-deplacement:enchant" } };
      // Only one item under the identifier at a time: the attack-shaped one goes away for this part.
      await ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: spellId }).catch(() => {});
      const lent = await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData: spellData,
        match: { path: `flags.${MODULE_ID}.lentFrom`, value: "scenario:degats-au-deplacement:enchant" } });
      const enchantId = lent.itemId ?? lent.id;
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: enchantId }).catch(() => {}));
      const blade = await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData: {
        name: "Invented Practice Blade", type: "weapon", img: "icons/svg/sword.svg",
        system: { equipped: true, type: { value: "simpleM" }, damage: { base: { number: 1, denomination: 4, types: ["piercing"] } }, range: { reach: 5, units: "ft" },
          activities: { dasMoveDmgWpn001: { _id: "dasMoveDmgWpn001", type: "attack", activation: { type: "action", value: 1 },
            attack: { type: { value: "melee", classification: "weapon" } }, damage: { includeBase: true, parts: [] } } } },
        flags: { [MODULE_ID]: { lentFrom: "scenario:degats-au-deplacement:blade" } } },
        match: { path: `flags.${MODULE_ID}.lentFrom`, value: "scenario:degats-au-deplacement:blade" } });
      const bladeId = blade.itemId ?? blade.id;
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: bladeId }).catch(() => {}));
      await pause(800);
      await ctx.use({ tokenId: caster.id, itemId: enchantId, activityType: "enchant", consume: false,
        usageConfig: { [MODULE_ID]: { enchantItem: `Actor.${caster.actorId}.Item.${bladeId}` } } });
      const enchanted = async () => ((await ctx.call("get-actor", { actorId: caster.actorId })).items ?? []).find(i => i._id === bladeId)?.effects?.length ?? 0;
      let on = 0;
      for ( const stop = Date.now() + 20000; !on && (Date.now() < stop); await pause(500) ) on = await enchanted();
      if ( !ctx.expect(on > 0, "the caster's own weapon is enchanted") ) return;
      let hit = false;
      for ( let i = 0; (i < 4) && !hit; i++ ) {
        const used = await ctx.use({ tokenId: caster.id, itemId: bladeId, activityType: "attack", consume: false, targetTokenIds: [target.id],
          usageConfig: { [MODULE_ID]: { cost: "free" } } });
        const res = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
        await pause(2500);
        hit = !!res?.targets?.some(t => t.hit);
        if ( !hit && !(await enchanted()) ) break;   // a miss drops the enchantment too: one try only
      }
      if ( !ctx.expect(hit, "the enchanted weapon's attack hits") ) return;
      ctx.expect((await enchanted()) === 0, "the enchantment drops after the attack");
      ctx.expect((await marks()).length === 1, "the target carries the charge (placed for the spell, not for the weapon)");
      const cards = await step();
      ctx.expect(cards.length === 1 && /^1d8/.test(formulas(cards)), `one willing square: 1d8 thunder (${formulas(cards)})`);
      ctx.expect((await marks()).length === 0, "the charge ended");
    });

  }
};
