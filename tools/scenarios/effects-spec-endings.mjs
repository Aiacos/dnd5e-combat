/**
 * Effects spec (prive/specs/EFFECTS.md) — how effects end, in the Arène de test (RESTORED_KEEP positions). Spells lent from the
 * Player's Handbook, Shade Spirit from Ravenloft. Each part starts from a clean state and puts it back.
 *  1. EFF-103 (§366): Friends on the Bandit until it fails; the Magicien uses Friends' save again on the Guerrier, with no new
 *     concentration — the item that placed the charm forces a save, and the charm stays. (Charm Person ending it: `effects-endings-acts`.)
 *  2. EFF-107 (§43.2): in combat, on the Zombi's turn, Gaseous Form's effect on it — its own ending, with no roll: the Escape action
 *     ends it, no roll is made, the Action is spent. Then Gaseous Form and Otto's dance on the Zombi: Escape asks which (its window held 60 s);
 *     Gaseous Form is answered, and only that one ends.
 *  3. EFF-108 (§43.2): in combat, Ensnaring Strike's effect on the Bandit; on the Clerc's turn, « Free » from the Clerc: it comes into
 *     contact, spends its Action and makes the Athletics check — a 1: the Bandit stays Ensnared; next round, a 20: it is freed.
 *  4. EFF-117 (§367): Shade Spirit on the Clerc, alone far from everyone — its effect ends: no emanation card. Control: the Bandit next
 *     to it — the emanation card is posted.
 * Put back: combats, effects, concentration, positions, Hit Points, the lent items, the dice.
 */
import { RESTORED_KEEP } from "../lib/stages.mjs";

const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const RHW = "Compendium.dnd-ravenloft-horrors-within.options.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "effects spec — the placing item's own save, Escape with no roll and its choice, Free with an Action and a check, nobody around",

  async run(ctx) {
    const packs = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "");
    if ( !packs.includes("dnd-players-handbook.spells") ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Magicien", "Clerc", "Bandit", "Zombi", "Guerrier", "Paladin", "Barde"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    await ctx.stage(RESTORED_KEEP);
    const [mage, clerc, bandit, zombi, guerrier, pal, bard] = await Promise.all(need.map(n => ctx.token(n)));
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;
    for ( const t of [mage, clerc, bandit, zombi, guerrier] ) {
      const hp = await ctx.hp(t);
      ctx.restore(() => ctx.setHp(t, hp));
    }
    const baseline = new Map();
    for ( const t of [mage, clerc, bandit, zombi, guerrier] ) baseline.set(t.id, new Set((await ctx.effects(t)).map(e => e._id ?? e.id)));
    const newEffects = async t => (await ctx.effects(t)).filter(e => !baseline.get(t.id).has(e._id ?? e.id));
    const fromEffect = async (t, id) => (await newEffects(t)).filter(e => ((e._id ?? e.id) === id) || String(e._stats?.duplicateSource ?? "").endsWith(`.ActiveEffect.${id}`));
    const unrig = () => script("CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;").catch(() => {});
    const reset = async () => {
      await unrig();
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      for ( const t of [mage, clerc, pal, bard] ) await ctx.removeStatusEffects(t, "concentrating");
      await pause(800);
      for ( const t of [mage, clerc, bandit, zombi, guerrier] ) {
        for ( const e of await newEffects(t) ) await ctx.call("remove-embedded-effect", { documentType: "Token", id: t.id, effectId: e._id ?? e.id }).catch(() => {});
      }
    };
    ctx.restore(reset);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const fight = async (first, second) => {
      await ctx.startCombat([first, second]);
      const combat = await state();
      for ( const [t, v] of [[first, 20], [second, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
      for ( let i = 0; (i < 3) && ((await current()) !== first.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
      return (await current()) === first.id;
    };
    const part = async (name, fn) => {
      if ( process.env.PART && !name.toLowerCase().includes(process.env.PART.toLowerCase()) ) return;
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await reset();
      await pause(1000);
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${name}: no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };
    const place = (target, caster, itemId, effectId) => ctx.engine("placeItemEffect", { tokenId: target.id, casterId: caster.id, itemId, effectId });

    await part("EFF-103 Friends", async () => {
      const friends = await ctx.ensureItem(mage, `${SPELLS}phbsplFriends000`, { system: { method: "atwill" } });
      const charmed = async () => (await ctx.effectsFrom(bandit, "friends")).length > 0;
      for ( let i = 0; (i < 20) && !(await charmed()); i++ ) {
        await ctx.removeStatusEffects(mage, "concentrating");
        const u = await ctx.use({ tokenId: mage.id, itemId: friends, consume: false, targetTokenIds: [bandit.id] });
        if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
        await pause(1500);
      }
      if ( !ctx.expect(await charmed(), "Friends: the Bandit fails its save and is charmed (20 tries at most)") ) return;
      const again = await ctx.use({ tokenId: mage.id, itemId: friends, consume: false, targetTokenIds: [guerrier.id], usageConfig: { concentration: { begin: false } } });
      if ( again?.usageMessageId ) await ctx.settle(again.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2000);
      const save = (await ctx.messagesSince(again.usageMessageId)).some(m => m.type === "save");
      ctx.expect(save, "Friends' save card, again, on the Guerrier: a save was forced");
      ctx.expect((await ctx.effects(mage)).some(e => (e.statuses ?? []).includes("concentrating")), "no new concentration replaced the first");
      ctx.expect(await charmed(), "the item that placed the charm forced a save: the charm on the Bandit stays");
    });

    await part("EFF-107 Escape", async () => {
      const gaseous = await ctx.ensureItem(mage, `${SPELLS}phbsplGaseousFor`, { system: { method: "atwill" } });
      const otto = await ctx.ensureItem(mage, `${SPELLS}phbsplOttosIrres`, { system: { method: "atwill" } });
      for ( const [key, value] of [["combatWindowSeconds", 60], ["combatWindowUnlimited", false]] ) {
        const was = await ctx.engine("setting", { key, value });
        ctx.restore(() => ctx.engine("setting", { key, value: was.before }));
      }
      if ( !ctx.expect(await fight(zombi, mage), "combat: the Zombi's turn") ) return;
      const gas =await place(zombi, mage, gaseous, "QeYsfnjEj2T9A3C8");
      await pause(1000);
      const own = (await ctx.engine("endings", { tokenId: zombi.id })).own ?? [];
      ctx.expect((own.length === 1) && (own[0].roll === null), `Gaseous Form: its own ending, with no roll (${JSON.stringify(own)})`);
      const since = await ctx.lastMessageId();
      await ctx.engine("actionEnd", { tokenId: zombi.id });
      await pause(2500);
      ctx.expect(!(await fromEffect(zombi, gas.effectId)).length, "Escape: Gaseous Form ends");
      const rolled = (await ctx.messagesSince(since)).filter(m => (m.rolls ?? []).length);
      ctx.expect(!rolled.length, `no roll is made (${rolled.map(m => m.type).join(", ") || "none"})`);
      ctx.expect((await ctx.engine("budget", { tokenId: zombi.id }))?.action === 0, "the Zombi's Action is spent");

      await ctx.nextTurn(); await pause(1500); await ctx.nextTurn(); await pause(1500);   // the Zombi's next turn
      const gas2 = await place(zombi, mage, gaseous, "QeYsfnjEj2T9A3C8");
      const dance = await place(zombi, mage, otto, "MpToumiJ2o3S16K7");
      await pause(1000);
      const both = (await ctx.engine("endings", { tokenId: zombi.id })).own ?? [];
      ctx.expect(both.length === 2, `two things to escape (${both.map(e => e.item).join(", ")})`);
      const before = ((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id);
      const running = ctx.engine("actionEnd", { tokenId: zombi.id }, { timeoutMs: 60000 }).catch(err => ({ error: err.message }));
      let dialog = null;
      for ( const stop = Date.now() + 15000; !dialog && (Date.now() < stop); ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: before, waitMs: 1500, details: true }).catch(() => null);
        dialog = (r?.windows ?? []).find(w => (w.buttons ?? []).length >= 2) ?? null;
      }
      const labels = (dialog?.buttons ?? []).map(b => b.label ?? "");
      if ( !ctx.expect(!!dialog && labels.some(l => /Gaseous|gazeuse/i.test(l)) && labels.some(l => /Otto/i.test(l)), `Escape asks which (${dialog?.title ?? "no window"}: ${labels.join(" | ")})`) ) { await running; return; }
      // Gaseous Form is answered (it ends with no roll; Otto's would open a repeated save): the window waits 60 s, so the answer is ours.
      const pick = dialog.buttons.find(b => /Gaseous|gazeuse/i.test(b.label ?? ""));
      await ctx.call("answer-dialog", { id: dialog.id, button: pick.action ?? pick.label });
      await running;
      await pause(2500);
      const gasLeft = (await fromEffect(zombi, gas2.effectId)).length > 0;
      const danceLeft = (await fromEffect(zombi, dance.effectId)).length > 0;
      ctx.expect(!gasLeft && danceLeft, `answered « ${pick.label} »: only that one ends (Gaseous Form ${gasLeft ? "stays" : "ends"}, dance ${danceLeft ? "stays" : "ends"})`);
    });

    await part("EFF-108 Free", async () => {
      const ensnare = await ctx.ensureItem(pal, `${SPELLS}phbsplEnsnaringS`);
      if ( !ctx.expect(await fight(clerc, bandit), "combat: the Clerc's turn") ) return;
      const net = await place(bandit, pal, ensnare, "tFGMG3cjQTEeAhv2");
      await pause(1000);
      const other = (await ctx.engine("endings", { tokenId: bandit.id })).byOther ?? [];
      ctx.expect((other.length === 1) && (other[0].roll === "check") && Number.isFinite(other[0].dc), `another creature may free it, with a check (${JSON.stringify(other)})`);
      const menu = (await ctx.engine("menu", { tokenId: clerc.id, targetId: bandit.id }))?.labels ?? [];
      ctx.expect(menu.some(l => /Free|Libérer/i.test(l)), `« Free » in the Clerc's menu on the Bandit (${menu.join(" | ")})`);
      const b = await ctx.position(bandit);
      const far = await ctx.position(clerc);
      ctx.expect(Math.max(Math.abs(far.x - b.x), Math.abs(far.y - b.y)) > grid, "the Clerc is not in contact yet");
      const attempt = async face => {
        const since = await ctx.lastMessageId();
        await ctx.engine("rigD20", { face, count: 2 });
        const r = await ctx.engine("actionEnd", { tokenId: clerc.id, targetId: bandit.id }, { timeoutMs: 90000 });
        await unrig();
        await pause(2000);
        const checks = (await ctx.messagesSince(since)).filter(m => (m.rolls ?? []).some(x => /d20/.test(x.formula ?? "")));
        return { done: r?.done, checks, budget: await ctx.engine("budget", { tokenId: clerc.id }) };
      };
      const fail = await attempt(1);
      const near = await ctx.position(clerc);
      ctx.expect(Math.max(Math.abs(near.x - b.x), Math.abs(near.y - b.y)) <= grid, "the Clerc came into contact");
      ctx.expect(fail.checks.length > 0, `the Clerc makes the check (${fail.checks.map(m => m.rolls?.[0]?.total).join(", ") || "no roll"})`);
      ctx.expect(fail.budget?.action === 0, `the Clerc's Action is spent (${JSON.stringify(fail.budget?.action)})`);
      ctx.expect(!fail.done && (await fromEffect(bandit, net.effectId)).length > 0, "a 1 on the check: the Bandit stays Ensnared");
      await ctx.nextTurn(); await pause(1500); await ctx.nextTurn(); await pause(1500);   // the Clerc's next turn
      const win = await attempt(20);
      ctx.expect(win.done && !(await fromEffect(bandit, net.effectId)).length, "next round, a 20: the active GM removes the effect, the Bandit is freed");
    });

    await part("EFF-117 Shade Spirit", async () => {
      if ( !packs.includes("dnd-ravenloft-horrors-within.options") ) { ctx.log("Ravenloft absent: not applicable"); return; }
      const uuid = `${RHW}rhwCSShadeSpirvt`;
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
      const lent = await ctx.call("upsert-actor-item", { actorId: bard.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: bard.actorId, itemId: lent.id }).catch(() => {}));
      await pause(800);
      const busy = new Set((await ctx.call("list-scene-objects", { type: "Token" })).objects.Token.map(t => `${Math.round(t.x / grid)},${Math.round(t.y / grid)}`));
      const b0 = await ctx.position(bard);
      let spot = null;
      for ( let dx = 6; (dx < 20) && !spot; dx++ ) {
        const x = b0.x + dx * grid, y = b0.y - 3 * grid;
        const around = [-1, 0, 1].flatMap(i => [-1, 0, 1].map(j => `${Math.round(x / grid) + i},${Math.round(y / grid) + j}`));
        if ( !around.some(c => busy.has(c)) ) spot = { x, y };
      }
      if ( !ctx.expect(!!spot, "a free spot with nobody around") ) return;
      const end = async () => {
        const u = await ctx.use({ tokenId: bard.id, itemId: lent.id, targetTokenIds: [clerc.id] });
        if ( u.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        await pause(1500);
        const on = (await ctx.effects(clerc)).some(e => !e.disabled && (e.statuses ?? []).includes("invisible"));
        const since = await ctx.lastMessageId();
        await ctx.removeStatusEffects(clerc, "invisible");
        await pause(5000);
        const card = (await ctx.messagesSince(since)).find(m => (m.type === "usage") && JSON.stringify(m.flags ?? {}).includes("abooAkpLL09oe1T8"));
        if ( card ) await ctx.settle(card.id, { timeoutMs: 45000 }).catch(() => null);
        return { on, card };
      };
      await ctx.call("move-token", { tokenId: clerc.id, x: spot.x, y: spot.y, elevation: 0 });
      await pause(800);
      const alone = await end();
      ctx.expect(alone.on, "Shade Spirit: the Clerc is Invisible");
      ctx.expect(!alone.card, "its effect ends with nobody around: no emanation card");
      await ctx.call("move-token", { tokenId: bandit.id, x: spot.x + grid, y: spot.y, elevation: 0 });
      await pause(800);
      const near = await end();
      ctx.expect(near.on && !!near.card, "control: the Bandit next to it, the same ending posts the emanation card");
    });
  }
};
