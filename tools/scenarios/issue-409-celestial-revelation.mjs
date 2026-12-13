/**
 * Issue #409 — Celestial Revelation: the once-per-turn extra damage in each of the three forms (owner's answers, 2026-12-13). Spell
 * arena: the Lanceur (an NPC: its windows open on the GM's client) gets Charisma 18, Celestial Revelation (the book's item), Fireball as
 * an at-will spell; the Cible and the Cible voisine (999 HP). In combat, window timer 4 s, the extra damage left to its timer (ticked in
 * advance):
 *  1. Heavenly Wings: the Core's own one-minute « Celestial Revelation » effect on the aasimar; a Fireball on its turn — the part,
 *     radiant.
 *  2. Inner Radiance, used while the Heavenly Wings mark is still there: the new mark replaces it (one « Celestial Revelation »
 *     effect, Inner Radiance's); a Fireball on the Cible's turn — not offered; on the Lanceur's turn — the part, radiant. Where the
 *     book's « Searing Radiance » light lands is logged (the aasimar or the creatures around).
 *  3. Necrotic Shroud: the same effect; a Fireball on its turn — the part, necrotic. The token menu ends the transformation (« End:
 *     Celestial Revelation »): the effect is gone, and on the Lanceur's next turn nothing is offered.
 *  4. Necrotic Shroud again, then one minute and one second of world time: the mark is gone (the engine removes a spent mark; in
 *     combat the core neither deletes it nor marks it expired), and on the Lanceur's own turn, read from the combat, nothing is
 *     offered.
 * Lent items, abilities, positions, HP, effects, combat and settings restored.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const SRD = "Compendium.dnd5e";
const PHB = "Compendium.dnd-players-handbook";
const WINGS = "LP871kJdn8h4YNYZ";
const RADIANCE = "FRmhsQplIdcq6U0y";
const SHROUD = "CbkwF9PTlPUvnv7Q";
const REVEAL = /Celestial Revelation|Révélation céleste/i;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "issue #409 — Celestial Revelation: the extra damage in each form, its type from the form, ended from the token menu",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    if ( !["Lanceur", "Cible", "Cible voisine"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Lanceur, Cible, Cible voisine required (tools/arene-sorts.mjs): not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const second = await ctx.token("Cible voisine");
    const grid = ARENE_SORTS.grid;
    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", 4]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }).catch(() => {}));
    }
    const cha = (await ctx.call("get-actor", { actorId: caster.actorId }))?.system?.abilities?.cha?.value ?? 10;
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
    const fireball = await ctx.ensureItem(caster, `${SRD}.spells24.Item.phbsplFireball00`, { system: { method: "atwill" } });
    const reveal = await ctx.ensureItem(caster, `${PHB}.origins.Item.phbsptCelestialR`);
    if ( !reveal ) { ctx.log("no Player's Handbook Celestial Revelation: not applicable"); return; }
    await pause(800);

    // Effects created during the scenario, removed at the end (and between forms).
    const holderOf = async tok => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: tok.id });
      return data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${sceneId}.Token.${tok.id}.Actor.${data.actorId}` };
    };
    const before = new Map();
    for ( const x of [caster, target, second] ) before.set(x.id, new Set((await ctx.effects(x)).map(e => e._id ?? e.id)));
    const fresh = async x => (await ctx.effects(x)).filter(e => !before.get(x.id).has(e._id ?? e.id));
    const dropNew = async () => {
      for ( const x of [caster, target, second] ) {
        const holder = await holderOf(x);
        for ( const e of await fresh(x) ) await ctx.call("remove-embedded-effect", { ...holder, effectId: e._id ?? e.id }).catch(err => ctx.log(`effect not removed: ${err.message}`));
      }
    };
    ctx.restore(dropNew);

    const t = await ctx.position(target);
    const s = await ctx.position(second);
    await ctx.call("move-token", { tokenId: caster.id, x: t.x - grid, y: t.y, elevation: 0 });
    await pause(800);
    const fireballUse = { tokenId: caster.id, itemId: fireball, activityType: "save", consume: false, targetTokenIds: [],
      area: { shape: "circle", x: (t.x + s.x) / 2 + grid / 2, y: t.y + grid / 2, radius: grid } };
    const bonusNames = d => (d.flags?.[MODULE_ID]?.bonuses ?? []).map(b => b.name ?? b.key ?? "");
    const part = d => (d?.flags?.[MODULE_ID]?.bonuses ?? []).find(b => REVEAL.test(b.name ?? b.key ?? "")) ?? null;
    const boxes = d => (d.fields ?? []).filter(f => (f.type === "checkbox") && String(f.name ?? "").startsWith("bonus-"));
    const offered = d => boxes(d).some(f => REVEAL.test(`${f.label ?? ""} ${f.name ?? ""}`));

    /** A Fireball, every window left to its timer: the windows seen and the damage cards. */
    const cast = async () => {
      for ( const x of [target, second] ) await ctx.setHp(x, 999);
      const known = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
      const seen = [];
      const since = await ctx.lastMessageId();
      let done = false;
      const using = (async () => {
        const u = await ctx.use(fireballUse).catch(err => ({ error: err.message }));
        if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 60000 }).catch(() => null);
        return u;
      })().finally(() => { done = true; });
      for ( let after = 0; after < 3; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...known], waitMs: 1500, details: true }).catch(() => null);
        for ( const d of r?.windows ?? [] ) { known.add(d.id); seen.push(d); }
        if ( done ) after++;
      }
      const u = await using;
      await pause(2000);
      const damages = (await ctx.messagesSince(since)).filter(m => m.type === "damage");
      ctx.log(`Fireball: ${JSON.stringify({ error: u?.error ?? null, offered: seen.some(offered),
        damages: damages.map(d => `${bonusNames(d).join(", ")}: ${(d.rolls ?? []).map(x => `${x.formula}=${x.total}`).join(" | ")}`),
        part: damages.map(part).filter(Boolean).map(p => ({ type: p.chosenType ?? p.damageType ?? null, formula: p.formula ?? null })) })}`);
      return { seen, damages };
    };
    const transform = async activityId => {
      await ctx.use({ tokenId: caster.id, itemId: reveal, activityId, consume: false, targetTokenIds: [], usageConfig: { [MODULE_ID]: { confirmed: true } } })
        .catch(err => ctx.log(`transformation ${activityId}: ${err.message}`));
      await pause(3000);
      const mine = (await fresh(caster)).map(e => e.name);
      ctx.log(`effects on the Lanceur: ${mine.join(", ") || "none"}; on the Cible: ${(await fresh(target)).map(e => e.name).join(", ") || "none"}`);
      return mine;
    };
    const marked = names => names.some(n => REVEAL.test(n ?? ""));

    await ctx.startCombat([caster, target]);
    const current = async () => { const c = (await ctx.combat())?.combat ?? (await ctx.combat()); return c?.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => {
      for ( let i = 0; (i < 4) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
      return (await current()) === token.id;
    };
    /** On the Lanceur's turn, a Fireball: the part is there, of this type. */
    const partOfType = async (label, type) => {
      if ( !ctx.expect(await turnOf(caster), `${label}: the Lanceur's turn`) ) return;
      const r = await cast();
      ctx.expect(r.seen.some(offered), `${label}: Celestial Revelation offered on the Lanceur's turn`);
      const p = r.damages.map(part).find(Boolean);
      if ( ctx.expect(!!p, `${label}: Celestial Revelation's part on the roll`) ) {
        ctx.expect((p.chosenType ?? p.damageType) === type, `${label}: ${type} (${p.chosenType ?? p.damageType})`);
      }
    };

    // 1. Heavenly Wings.
    if ( await turnOf(caster) ) {
      const wings = await transform(WINGS);
      ctx.expect(marked(wings), `Heavenly Wings: the « Celestial Revelation » effect on the aasimar (${wings.join(", ") || "none"})`);
      await partOfType("Heavenly Wings", "radiant");
    }

    // 2. Inner Radiance, the Wings mark still there — then the contrary first: on the Cible's turn, not offered.
    await ctx.nextTurn();
    await pause(1500);
    if ( await turnOf(caster) ) {
      const radiance = await transform(RADIANCE);
      ctx.expect(marked(radiance), `Inner Radiance: the « Celestial Revelation » effect on the aasimar (${radiance.join(", ") || "none"})`);
      const marks = (await fresh(caster)).filter(e => REVEAL.test(e.name ?? "")).map(e => e._id ?? e.id);
      ctx.expect((marks.length === 1) && (marks[0] === RADIANCE), `Inner Radiance replaced the Wings mark: one mark, Inner Radiance's (${marks.join(", ") || "none"})`);
      const light = { caster: (await fresh(caster)).filter(e => /Searing|Radiance|rayonnement/i.test(e.name ?? "")).length,
        targets: (await fresh(target)).filter(e => /Searing|Radiance|rayonnement/i.test(e.name ?? "")).length
          + (await fresh(second)).filter(e => /Searing|Radiance|rayonnement/i.test(e.name ?? "")).length };
      ctx.log(`Inner Radiance's « Searing Radiance » light: on the aasimar ${light.caster}, on the creatures around ${light.targets}`);
      if ( ctx.expect(await turnOf(target), "Inner Radiance: the Cible's turn") ) {
        const off = await cast();
        ctx.expect(!off.seen.some(offered) && !off.damages.some(part), "Inner Radiance, on the Cible's turn: not offered, no part");
      }
      await partOfType("Inner Radiance", "radiant");
    }

    // 3. Necrotic Shroud, then the end from the token menu.
    await dropNew();
    await ctx.nextTurn();
    await pause(1500);
    if ( await turnOf(caster) ) {
      const shroud = await transform(SHROUD);
      ctx.expect(marked(shroud), `Necrotic Shroud: the « Celestial Revelation » effect on the aasimar (${shroud.join(", ") || "none"})`);
      await partOfType("Necrotic Shroud", "necrotic");
      const menu = await ctx.engine("menu", { tokenId: caster.id, targetId: caster.id }).catch(err => ({ labels: [], error: err.message }));
      const end = (menu.labels ?? []).find(l => REVEAL.test(l));
      ctx.log(`the Lanceur's own menu: ${(menu.labels ?? []).join(" | ")}`);
      if ( ctx.expect(!!end, `the token menu offers to end the transformation (${end ?? "none"})`) ) {
        await ctx.engine("menu", { tokenId: caster.id, targetId: caster.id, run: end });
        await pause(1500);
        const left = (await fresh(caster)).map(e => e.name);
        ctx.expect(!marked(left), `ended: no « Celestial Revelation » effect left (${left.join(", ") || "none"})`);
        await ctx.nextTurn();
        await pause(1500);
        if ( ctx.expect(await turnOf(caster), "the Lanceur's next turn") ) {
          const r = await cast();
          ctx.expect(!r.seen.some(offered) && !r.damages.some(part), "after the end: Celestial Revelation not offered, no part");
        }
      }
    }
    // 4. The mark's end after one minute.
    await dropNew();
    await ctx.nextTurn();
    await pause(1500);
    if ( await turnOf(caster) ) {
      const again = await transform(SHROUD);
      ctx.expect(marked(again), `Necrotic Shroud again: the mark (${again.join(", ") || "none"})`);
      const script = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 15000 });
      ctx.restore(() => script("await game.time.advance(-61);").catch(err => ctx.log(`world time not put back: ${err.message}`)));
      const read = async () => (await script(`return canvas.tokens.get(args.token).actor.effects.filter(e => e.flags?.["dnd5e-combat"]?.useMark)
        .map(e => ({ id: e.id, expired: e.duration?.expired ?? null, remaining: e.duration?.remaining ?? null, units: e.duration?.units ?? null,
          active: e.active, applied: e.parent.appliedEffects.includes(e), round: game.combat?.round, turn: game.combat?.combatant?.name }));`, { token: caster.id }))?.result ?? [];
      ctx.log(`before the minute: ${JSON.stringify(await read())}`);
      await script("await game.time.advance(61);");
      await pause(2500);
      const after = await read();
      ctx.log(`one minute later: ${JSON.stringify(after)}`);
      ctx.expect(!after.length, `one minute later: the mark is gone (${after.length} left)`);
      // The Lanceur's turn, read from the combat itself (the time advance may have moved the round).
      const current = async () => (await script("return game.combat?.combatant?.tokenId ?? null;"))?.result ?? null;
      for ( let i = 0; (i < 4) && (await current() !== caster.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
      if ( ctx.expect(await current() === caster.id, "one minute later: the Lanceur's turn") ) {
        const r = await cast();
        ctx.expect(!r.seen.some(offered) && !r.damages.some(part), "one minute later: Celestial Revelation not offered, no part");
      }
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
