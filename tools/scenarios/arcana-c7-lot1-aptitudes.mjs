/**
 * Arcana Unleashed, bench campaign C7 — lot 1 played (subclass features): what only shows in play. Lot 1's bench list:
 *  4. Bursting Shot (lent to the Rôdeur, range fixed to "any"): its 10-foot area laid by hand on the Bandit, away from the archer — the
 *     Bandit and the Zombi next to it take the force damage, the archer (out of the area) nothing.
 *  6. Focused Strike (lent to the Moine; its effect created by the data fix, `spellSaveDisadvantage`, `effectEnds casterTurnStart`), in
 *     combat: on the Moine's turn the feature on the Bandit → the effect on the Bandit; the Moine's Sleep → the Bandit's save has
 *     Disadvantage (engine log "Focused Strike"); the Magicien's Sleep on the Bandit → no Disadvantage; the effect ends at the start of
 *     the Moine's next turn.
 * Arène de test: Rôdeur, Moine, Magicien, Bandit, Zombi. Needs the module active in the bench's world copy:
 * `ACTIVER=dnd-arcana-unleashed`. Remis en état : items prêtés, effets, positions, PV, combat.
 */
import { aun, available, captureConsole, lend } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const BURSTING = aun("subclasses", "aunBurstingShot0");
const BURST_DAMAGE = "3fRAWcVNR3YF3G69";
const FOCUSED = aun("subclasses", "aunFocusedStrike");
const FOCUSED_USE = "DCYlRpcNDDCrxSY0";
const SLEEPY = /Sleep|Sommeil|Unconscious|Inconscient|Incapacitated|Neutralis/i;

export default {
  name: "Arcana Unleashed C7 — lot 1 en jeu : Bursting Shot (gabarit posé sur la cible), Focused Strike (Désavantage aux sauvegardes)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Rôdeur", "Moine", "Magicien", "Bandit", "Zombi"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const ranger = await ctx.token("Rôdeur");
    const monk = await ctx.token("Moine");
    const wizard = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const zombi = await ctx.token("Zombi");
    const all = [ranger, monk, wizard, bandit, zombi];
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { token: t, ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    ctx.restore(async () => {
      await unrig();
      for ( const t of [bandit, zombi] ) await ctx.removeEffectsNamed(t, SLEEPY).catch(() => {});
      await ctx.removeEffectsFrom(bandit, "focused-strike").catch(() => {});
      for ( const [id, h] of homes ) {
        await ctx.call("move-token", { tokenId: id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(h.token, h.hp).catch(() => {});
      }
    });
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (24 * grid), y: rect.y + (36 * grid) };
    const place = (t, dx, dy=0) => ctx.call("move-token", { tokenId: t.id, x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), elevation: 0 });
    await place(ranger, 0, 0); await place(monk, 1, 4); await place(wizard, 0, 4); await place(bandit, 6, 0); await place(zombi, 7, 0);
    await pause(1500);
    const log = await captureConsole(ctx);
    const errorsOf = async () => { const e = await ctx.clientErrors(); return e.map(x => x.message ?? x.text).join(" | ").slice(0, 300); };

    // --- 4. Bursting Shot -------------------------------------------------------------------------------------------------------------------
    const burst = (await lend(ctx, ranger, BURSTING)).itemId;
    for ( const t of [ranger, bandit, zombi] ) await ctx.setHp(t, 200);
    const hp0 = { ranger: await ctx.hp(ranger), bandit: await ctx.hp(bandit), zombi: await ctx.hp(zombi) };
    const box = await ctx.box(bandit);
    const u = await ctx.use({ tokenId: ranger.id, itemId: burst, activityId: BURST_DAMAGE, consume: false, targetTokenIds: [bandit.id, zombi.id],
      area: { shape: "rectangle", x: box.x - grid, y: box.y - grid, width: box.width + (3 * grid), height: box.height + (2 * grid) } }).catch(err => ({ error: err.message }));
    await pause(2500);
    if ( u?.usageMessageId ) await ctx.engine("rollCard", { messageId: u.usageMessageId }).catch(() => null);
    const res = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
    if ( u?.regionId ) await ctx.call("delete-scene-object", { type: "Region", objectId: u.regionId }).catch(() => {});
    await pause(1500);
    const lost = { ranger: hp0.ranger - (await ctx.hp(ranger)), bandit: hp0.bandit - (await ctx.hp(bandit)), zombi: hp0.zombi - (await ctx.hp(zombi)) };
    ctx.log(`Bursting Shot : ${JSON.stringify({ error: u?.error ?? null, region: u?.regionId ?? null, targets: (res?.targets ?? []).map(x => ({ name: x.name, applied: x.damage?.applied ?? null })), lost })}`);
    if ( !res?.targets?.length ) ctx.log(`console : ${JSON.stringify(await log.lines(25))}`);
    ctx.expect(!u?.error && !!u?.usageMessageId, "4 — Bursting Shot : la zone se pose sur la cible, loin de l'archer (portée « any »)");
    const applied = n => (res?.targets ?? []).find(x => x.name === n)?.damage?.applied ?? 0;
    ctx.expect((applied(bandit.name) > 0) && (applied(zombi.name) > 0) && (lost.bandit > 0) && (lost.zombi > 0),
      `la cible et la créature voisine subissent les dégâts de force (${applied(bandit.name)} / ${applied(zombi.name)})`);
    ctx.expect(lost.ranger === 0, "l'archer, hors de la zone, rien");

    // --- 6. Focused Strike ------------------------------------------------------------------------------------------------------------------
    const focused = (await lend(ctx, monk, FOCUSED)).itemId;
    const monkSleep = await ctx.itemId(monk.id, "sleep");
    const wizardSleep = await ctx.itemId(wizard.id, "sleep");
    await place(bandit, 2, 4);
    await ctx.startCombat([monk, wizard, bandit]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [tok, init] of [[monk, 20], [wizard, 15], [bandit, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => {
      for ( let i = 0; (i < 6) && ((await current()) !== token.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1300); }
      return (await current()) === token.id;
    };
    /** `caster`'s Sleep on the Bandit, the save forced to 15: the save's roll mode and the engine's lines. */
    const sleepOn = async (caster, itemId) => {
      await ctx.removeEffectsNamed(bandit, SLEEPY).catch(() => {});
      await log.clear();
      const b = await ctx.box(bandit);
      await rig(15, 2);
      const r = await ctx.use({ tokenId: caster.id, itemId, consume: false, targetTokenIds: [bandit.id],
        area: { shape: "rectangle", x: b.x, y: b.y, width: b.width, height: b.height } }).catch(err => ({ error: err.message }));
      const res2 = r?.usageMessageId ? await ctx.settle(r.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      if ( r?.regionId ) await ctx.call("delete-scene-object", { type: "Region", objectId: r.regionId }).catch(() => {});
      await unrig();
      await pause(1200);
      const line = (res2?.targets ?? []).find(x => x.name === bandit.name) ?? null;
      const roll = line?.save?.messageId ? await script(`const m = game.messages.get(args.m); const r = m?.rolls?.[0];
        return r ? { formula: r.formula, mode: r.options?.advantageMode ?? null, dice: r.dice?.[0]?.results?.length ?? null } : null;`, { m: line.save.messageId }) : null;
      await ctx.removeEffectsNamed(bandit, SLEEPY).catch(() => {});
      await script(`for ( const t of args.ts ) { const a = canvas.tokens.get(t)?.actor; for ( const e of [...(a?.effects ?? [])].filter(e => e.statuses?.has("concentrating")) ) await e.delete(); } return true;`, { ts: [monk.id, wizard.id] });
      return { error: r?.error ?? null, save: line?.save ?? null, roll, focused: (await log.lines(40)).filter(l => /Focused Strike/i.test(l)) };
    };
    const disadvantaged = s => (s.roll?.mode === -1) || /kl/.test(s.roll?.formula ?? "") || s.focused.length > 0;
    if ( ctx.expect(await turnOf(monk), "le tour du Moine") ) {
      const f = await ctx.use({ tokenId: monk.id, itemId: focused, activityId: FOCUSED_USE, consume: false, targetTokenIds: [bandit.id] }).catch(err => ({ error: err.message }));
      if ( f?.usageMessageId ) await ctx.settle(f.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
      await pause(2000);
      const marked = (await ctx.effectsFrom(bandit, "focused-strike")).filter(e => !e.disabled);
      ctx.log(`Focused Strike : ${JSON.stringify({ error: f?.error ?? null, marked })}`);
      ctx.expect(marked.length === 1, "6 — Focused Strike : l'effet est posé sur le Bandit");
      const own = await sleepOn(monk, monkSleep);
      ctx.log(`Sommeil du Moine : ${JSON.stringify(own)}`);
      ctx.expect(disadvantaged(own), "un sort à sauvegarde du Moine : le Bandit a le Désavantage");
      const other = await sleepOn(wizard, wizardSleep);
      ctx.log(`Sommeil du Magicien : ${JSON.stringify(other)}`);
      ctx.expect(!!other.save && !disadvantaged(other), "le sort d'un autre lanceur : pas de Désavantage");
      await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1500);
      const still = (await ctx.effectsFrom(bandit, "focused-strike")).filter(e => !e.disabled).length;
      ctx.expect(still === 1, "l'effet tient pendant le tour suivant (Magicien)");
      await turnOf(monk);
      let gone = false;
      for ( let i = 0; !gone && (i < 10); i++ ) { await pause(800); gone = !(await ctx.effectsFrom(bandit, "focused-strike")).some(e => !e.disabled); }
      ctx.expect(gone, "l'effet tombe au début du tour suivant du Moine");
    }

    const errors = await errorsOf();
    ctx.expect(!errors, `aucune erreur dans la console du MJ${errors ? ` — ${errors}` : ""}`);
  }
};
