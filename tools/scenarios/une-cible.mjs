/**
 * Core#358 steps 2b and 2c — bonus damage for one target only (DAMAGE.md DAM-11, DAM-04): Radiant Soul and Celestial Revelation.
 * Spell arena: the Lanceur (an NPC: its windows open on the GM's client), the Cible and the Cible voisine (999 HP). The Lanceur gets
 * Charisma 18 (+4), Radiant Soul, Celestial Revelation, Fireball as an at-will spell and a Dagger. Window timer 4 s.
 *  1. Fireball over both targets, out of combat: one window, the Radiant Soul box ticked in advance, a "for whom" list; the Cible
 *     voisine picked → the +4 on the roll once, and only the Cible voisine takes it (its damage is the other's plus 4, halved by a
 *     successful save like the rest).
 *  2. "None": no Radiant Soul part, both take the same damage.
 *  3. No answer: Radiant Soul used (ticked in advance), on the first target of the list.
 *  4. In combat, the Lanceur's turn: a Fireball (answered by its timer), then a second Fireball the same turn: no Radiant Soul box,
 *     no part (once per turn).
 *  5. Celestial Revelation (Radiant Soul removed). Heavenly Wings: on the Cible's turn not offered; on the Lanceur's turn a Fireball →
 *     its box ticked in advance, radiant, on one target only; on a later turn of the Lanceur, a Dagger attack on the Cible: the part,
 *     no "for whom" list. Necrotic Shroud (its effect lands on the enemies; the engine's own mark is on the aasimar, #409): the
 *     box offered, the part necrotic.
 * Lent items, abilities, positions, HP, effects, combat and settings restored.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const SRD = "Compendium.dnd5e";
const PHB = "Compendium.dnd-players-handbook";
const WINGS = "LP871kJdn8h4YNYZ";
const SHROUD = "CbkwF9PTlPUvnv7Q";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "une-cible — bonus damage for one target only: Radiant Soul and Celestial Revelation (Core#358)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Lanceur", "Cible", "Cible voisine"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Lanceur, Cible, Cible voisine required (tools/arene-sorts.mjs): not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const second = await ctx.token("Cible voisine");
    const grid = ARENE_SORTS.grid;
    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", 4]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }).catch(() => {}));
    }
    const casterData = await ctx.call("get-actor", { actorId: caster.actorId });
    const cha = casterData?.system?.abilities?.cha?.value ?? 10;
    const homes = new Map();
    for ( const t of [caster, target, second] ) homes.set(t.id, await ctx.position(t));
    ctx.restore(async () => {
      for ( const t of [caster, target, second] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation ?? 0 }).catch(() => {});
      }
      await ctx.call("update-actor", { actorId: caster.actorId, actorData: { "system.abilities.cha.value": cha } }).catch(() => {});
      for ( const t of [target, second] ) await ctx.setHp(t, 999).catch(() => {});
    });
    await ctx.call("update-actor", { actorId: caster.actorId, actorData: { "system.abilities.cha.value": 18 } });
    const soul = await ctx.ensureItem(caster, `${PHB}.classes.Item.phbwlkRadiantSou`);
    const fireball = await ctx.ensureItem(caster, `${SRD}.spells24.Item.phbsplFireball00`, { system: { method: "atwill" } });
    await pause(800);

    const bonusNames = d => (d.flags?.[MODULE_ID]?.bonuses ?? []).map(b => b.name ?? b.key ?? "");
    const has = (d, re) => bonusNames(d).some(n => re.test(n));
    const SOUL = /Radiant Soul|radieuse/i;
    const REVEAL = /Celestial Revelation|Révélation céleste/i;
    const boxes = d => (d.fields ?? []).filter(f => (f.type === "checkbox") && String(f.name ?? "").startsWith("bonus-"));
    const boxLike = (d, re) => boxes(d).find(f => re.test(`${f.label ?? ""} ${f.name ?? ""}`)) ?? null;
    const lists = d => (d.fields ?? []).filter(f => String(f.name ?? "").startsWith("target-"));
    const part = (d, re) => (d?.flags?.[MODULE_ID]?.bonuses ?? []).find(b => re.test(b.name ?? b.key ?? "")) ?? null;
    const t = await ctx.position(target);
    const s = await ctx.position(second);
    const fireballUse = { tokenId: caster.id, itemId: fireball, activityType: "save", consume: false, targetTokenIds: [],
      area: { shape: "circle", x: (t.x + s.x) / 2 + grid / 2, y: t.y + grid / 2, radius: grid } };

    /** Uses, answering each new GM window with `answer(dialog)` (null: left to its timer): the resolution, damage cards, windows. */
    const cast = async (use, answer) => {
      for ( const x of [target, second] ) await ctx.setHp(x, 999);
      const known = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
      const seen = [];
      const since = await ctx.lastMessageId();
      let done = false;
      const using = (async () => {
        const u = await ctx.use(use).catch(err => ({ error: err.message }));
        const r = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 60000 }).catch(() => null) : null;
        return { u, r };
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
      const { u, r } = await using;
      await pause(2000);
      const damages = (await ctx.messagesSince(since)).filter(m => m.type === "damage");
      const taken = Object.fromEntries((r?.targets ?? []).map(x => [x.token, { applied: x.damage?.applied ?? null, success: x.save?.success ?? null, name: x.name }]));
      ctx.log(`cast: ${JSON.stringify({ error: u?.error ?? null, windows: seen.map(d => ({ title: d.title, boxes: boxes(d).map(b => `${b.label ?? b.name}${b.checked ? " ✓" : ""}`),
        lists: lists(d).map(l => l.name) })), damages: damages.map(d => `${bonusNames(d).join(", ")}: ${(d.rolls ?? []).map(x => `${x.formula}=${x.total}`).join(" | ")}`), taken })}`);
      return { r, damages, seen, taken };
    };
    /** Which targets took the one-target part, read from the damage applied (±1 for rounding), the save halving everything. */
    const takers = (res, d, re, value) => {
      const all = (d?.rolls ?? []).map(x => Number(x.total) || 0);
      const bonus = part(d, re) ? value : 0;
      const base = all.reduce((a, b) => a + b, 0) - bonus;
      const expect = (x, extra) => (x.success ? Math.floor((base + extra) / 2) : base + extra);
      return Object.entries(res.taken).filter(([, x]) => bonus && (Math.abs((x.applied ?? -99) - expect(x, bonus)) <= 1)
        && (Math.abs((x.applied ?? -99) - expect(x, 0)) > 0)).map(([token]) => token);
    };
    const nameOf = (res, token) => res.taken[token]?.name ?? token;

    // --- 1. The Cible voisine picked -------------------------------------------------------------------------------------------------------
    {
      const picked = await cast(fireballUse, d => {
        const box = boxLike(d, SOUL);
        if ( !box ) return null;
        const list = lists(d)[0];
        const option = (list?.options ?? []).find(o => /voisine/i.test(o.label ?? ""));
        return { fields: { [box.name]: true, ...(list && option ? { [list.name]: option.value } : {}) }, button: "strike" };
      });
      const w = picked.seen.find(d => boxLike(d, SOUL));
      ctx.expect(!!w, "Fireball: one window with a Radiant Soul box");
      if ( w ) {
        ctx.expect(boxLike(w, SOUL).checked === true, "Radiant Soul's box is ticked in advance (it spends no use)");
        ctx.expect(lists(w).length === 1, `a "for whom" list for Radiant Soul (${lists(w).map(l => l.name).join(", ") || "none"})`);
      }
      const d = picked.damages.at(-1);
      if ( ctx.expect(!!d && has(d, SOUL), "the +4 of Radiant Soul on the roll") ) {
        const who = takers(picked, d, SOUL, 4);
        ctx.expect((who.length === 1) && /voisine/i.test(nameOf(picked, who[0])), `only the Cible voisine takes it (${who.map(x => nameOf(picked, x)).join(", ") || "nobody"})`);
      }
    }

    // --- 2. "None" ---------------------------------------------------------------------------------------------------------------------------
    {
      const none = await cast(fireballUse, d => (boxLike(d, SOUL) ? { button: "none" } : null));
      const d = none.damages.at(-1);
      ctx.expect(!!d && !has(d, SOUL), "\"None\": no Radiant Soul part");
    }

    // --- 3. No answer: the first target of the list --------------------------------------------------------------------------------------
    {
      const timed = await cast(fireballUse, () => null);
      const d = timed.damages.at(-1);
      if ( ctx.expect(!!d && has(d, SOUL), "no answer: Radiant Soul used (ticked in advance)") ) {
        const first = timed.r?.targets?.[0]?.token;
        const who = takers(timed, d, SOUL, 4);
        ctx.expect((who.length === 1) && (who[0] === first), `no answer: on the first target of the list, ${nameOf(timed, first)} (${who.map(x => nameOf(timed, x)).join(", ") || "nobody"})`);
      }
    }

    // --- 4. Once per turn, in combat ------------------------------------------------------------------------------------------------------
    await ctx.startCombat([caster, target]);
    const current = async () => { const c = (await ctx.combat())?.combat ?? (await ctx.combat()); return c?.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => {
      for ( let i = 0; (i < 4) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
      return (await current()) === token.id;
    };
    if ( ctx.expect(await turnOf(caster), "combat: the Lanceur's turn") ) {
      const a = await cast(fireballUse, () => null);
      ctx.expect(a.damages.some(d => has(d, SOUL)), "first Fireball of the turn: Radiant Soul");
      const b = await cast(fireballUse, () => null);
      ctx.expect(!b.seen.some(d => boxLike(d, SOUL)), "second Fireball of the turn: no Radiant Soul box");
      ctx.expect(!b.damages.some(d => has(d, SOUL)), "second Fireball of the turn: no Radiant Soul part");
    }

    // --- 5. Celestial Revelation ----------------------------------------------------------------------------------------------------------
    // Each form puts the engine's own « Celestial Revelation » mark on the aasimar (#409): Heavenly Wings, then Necrotic Shroud.
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: soul }).catch(() => {});
    const reveal = await ctx.ensureItem(caster, `${PHB}.origins.Item.phbsptCelestialR`);
    const dagger = await ctx.ensureItem(caster, `${SRD}.equipment24.Item.phbwepDagger0000`, { system: { equipped: true, proficient: 1 } });
    const { sceneId } = await ctx.scene();
    const holderOf = async tok => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: tok.id });
      return data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${sceneId}.Token.${tok.id}.Actor.${data.actorId}` };
    };
    const before = new Map();
    for ( const x of [caster, target, second] ) before.set(x.id, new Set((await ctx.effects(x)).map(e => e._id ?? e.id)));
    const dropNew = async () => {
      for ( const x of [caster, target, second] ) {
        const holder = await holderOf(x);
        for ( const e of (await ctx.effects(x)).filter(e => !before.get(x.id).has(e._id ?? e.id)) ) {
          await ctx.call("remove-embedded-effect", { ...holder, effectId: e._id ?? e.id }).catch(err => ctx.log(`effect not removed: ${err.message}`));
        }
      }
    };
    ctx.restore(dropNew);
    await ctx.call("move-token", { tokenId: caster.id, x: t.x - grid, y: t.y, elevation: 0 });
    await pause(800);
    const transform = async activityId => {
      await ctx.use({ tokenId: caster.id, itemId: reveal, activityId, consume: false, targetTokenIds: [], usageConfig: { [MODULE_ID]: { confirmed: true } } })
        .catch(err => ctx.log(`transformation ${activityId}: ${err.message}`));
      await pause(3000);
      return (await ctx.effects(caster)).map(e => e.name);
    };
    const prof = Number((await ctx.engine("stats", { tokenId: caster.id }))?.prof ?? 0);
    const wings = await transform(WINGS);
    ctx.log(`effects on the Lanceur: ${wings.join(", ")}`);
    if ( ctx.expect(wings.some(n => /Heavenly Wings|Ailes/i.test(n ?? "")), "Heavenly Wings on the Lanceur") ) {
      if ( ctx.expect(await turnOf(target), "combat: the Cible's turn") ) {
        const off = await cast(fireballUse, () => null);
        ctx.expect(!off.seen.some(d => boxLike(d, REVEAL)) && !off.damages.some(d => has(d, REVEAL)), "Heavenly Wings, on the Cible's turn: Celestial Revelation not offered, no part");
      }
      if ( ctx.expect(await turnOf(caster), "combat: the Lanceur's turn") ) {
        const on = await cast(fireballUse, () => null);
        const w = on.seen.find(x => boxLike(x, REVEAL));
        ctx.expect(!!w && (boxLike(w, REVEAL).checked === true) && (lists(w).length === 1), "Heavenly Wings, Fireball on the Lanceur's turn: a Celestial Revelation box ticked in advance, a \"for whom\" list");
        const d = on.damages.at(-1);
        if ( ctx.expect(!!d && has(d, REVEAL), "Celestial Revelation's part on the roll") ) {
          const p = part(d, REVEAL);
          ctx.expect((p?.chosenType ?? p?.damageType) === "radiant", `radiant (${p?.chosenType ?? p?.damageType})`);
          const who = takers(on, d, REVEAL, prof);
          ctx.expect((who.length === 1) && (who[0] === on.r?.targets?.[0]?.token), `no answer: on the first target only (${who.map(x => nameOf(on, x)).join(", ") || "nobody"})`);
        }
      }
      let hit = null;
      for ( let i = 0; (i < 8) && !hit; i++ ) {
        await ctx.nextTurn();
        await pause(1500);
        if ( !(await turnOf(caster)) ) continue;
        const r = await cast({ tokenId: caster.id, itemId: dagger, activityType: "attack", consume: false, targetTokenIds: [target.id] }, () => null);
        if ( r.r?.targets?.[0]?.hit ) hit = r;
      }
      if ( ctx.expect(!!hit, "the Dagger hits the Cible on a turn of the Lanceur (8 tries)") ) {
        const w = hit.seen.find(x => boxLike(x, REVEAL));
        ctx.expect(!!w && !lists(w).length, "an attack: the Celestial Revelation box, no \"for whom\" list");
        ctx.expect(hit.damages.some(d => has(d, REVEAL)), "an attack: the part on the hit target's roll");
      }
    }
    // Necrotic Shroud: offered, necrotic (#409).
    await dropNew();
    const shroud = await transform(SHROUD);
    ctx.log(`effects on the Lanceur after Necrotic Shroud: ${shroud.join(", ") || "none"}`);
    await ctx.nextTurn();
    await pause(1500);
    if ( ctx.expect(await turnOf(caster), "combat: a later turn of the Lanceur") ) {
      const n = await cast(fireballUse, () => null);
      ctx.expect(n.seen.some(d => boxLike(d, REVEAL)), "Necrotic Shroud: Celestial Revelation offered (#409)");
      const p = n.damages.map(d => part(d, REVEAL)).find(Boolean);
      ctx.expect((p?.chosenType ?? p?.damageType) === "necrotic", `Necrotic Shroud: the part is necrotic (${p?.chosenType ?? p?.damageType ?? "none"})`);
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
