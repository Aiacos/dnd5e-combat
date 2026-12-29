/**
 * Heroes of Faerun F8, Holy Star of Mystra, the deflection (`saveReflect`, `by: "caster"`), « Arène des sorts »: the Lanceur carries the
 * mote; the Cible casts spells at him. Succeeding on a saving throw against a spell of level 7 or lower that targeted only him and made
 * no area opens a window; accepted, the spell's own caster plays it again against HIMSELF, with his own DC (nothing but a Reaction spent).
 *  1. Vicious Mockery (a save, damage): the save succeeds; « No »: nothing happens; « Turn it back »: the Cible makes the save, fails
 *     (hurt) or succeeds (unhurt), with his own DC, and the Lanceur is unhurt in both;
 *  2. a spell cast at level 7 is offered; the same spell cast at level 8 is not (the level it was CAST at, not the spell's);
 *  3. no window: a save that fails; an attack spell (no save); a spell on two creatures; an area spell (Fireball) that took only him;
 *     the mote gone;
 *  4. in combat, the Reaction is spent by the first deflection: the next spell opens no window.
 * Puts back: slots, lent items, effects, hit points, combat, the Reactions setting.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots, answerChoice, lend } from "../lib/arcana.mjs";
import { hasHeroes, pause } from "../lib/faerun-f3.mjs";
import { script } from "../lib/faerun-f8.mjs";
import { lendStar, clearStar, castStar } from "../lib/faerun-f8-star.mjs";

const MODULE_ID = "dnd5e-combat";
const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const WINDOW = /deflect|renvoy|desvi|devolv/i;
const NO = /^(No|Non|Não)$/i;
const YES = /turn it back|le retourner|devolver|renvoy/i;

export default {
  name: "faerun F8 — Holy Star of Mystra: a succeeded save against a single-target spell of level 7 or lower can be deflected at its caster",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const bearer = await ctx.token("Lanceur");
    const foe = await ctx.token("Cible");
    const third = await ctx.token("Cible voisine");
    const hp = new Map();
    for ( const t of [bearer, foe, third] ) hp.set(t, await ctx.hp(t));
    const mode0 = (await ctx.engine("setting", { key: "reactionPrompts" }))?.now ?? "level";
    ctx.restore(async () => {
      await ctx.engine("setting", { key: "reactionPrompts", value: mode0 }).catch(() => {});
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      for ( const [t, v] of hp ) await ctx.setHp(t, v).catch(() => {});
    });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await setSlots(ctx, bearer, { spell8: 6 });
    await setSlots(ctx, foe, { spell3: 9, spell7: 9, spell8: 9 });
    const star = await lendStar(ctx, bearer);
    ctx.restore(() => clearStar(ctx, bearer, star).catch(() => {}));
    const spell = async id => (await lend(ctx, foe, PHB(id), { system: { method: "spell" } })).itemId;
    const mockery = await spell("phbsplViciousMoc");
    const hold = await spell("phbsplHoldPerson");
    const fireball = await spell("phbsplFireball00");
    const bolt = await spell("phbsplFireBolt00");
    const dcOf = (token, itemId) => script(ctx, `const it = canvas.tokens.get(args.t).actor.items.get(args.i);
      return it.system.activities.find(a => a.type === "save")?.save?.dc?.value ?? null;`, { t: token.id, i: itemId });
    const motes = async () => (await script(ctx, `return canvas.tokens.get(args.t).actor.effects.filter(e => e.name === "Holy Star of Mystra").length;`, { t: bearer.id })) ?? 0;
    const reactions = async () => (await ctx.engine("budget", { tokenId: bearer.id }))?.reaction ?? null;

    /**
     * The Cible casts `itemId` at the targets. The bearer's save is forced to `face`; if a window opens it is answered with `pick`
     * (the Cible's own save is then forced to `foeFace`). Returns what the window said, the hit points each lost, and the replay card.
     */
    async function cast(itemId, { slot=null, targets=[bearer], face=20, pick=null, foeFace=1, ms=30000, activityId=null, noMote=false, area=null }={}) {
      await ctx.setHp(foe, 500);
      // Hit points of the bearer are only ever healed here: damage would make him roll a concentration save and could end the mote.
      if ( (await ctx.hp(bearer)) < 500 ) await ctx.setHp(bearer, 500);
      if ( !noMote && !(await motes()) ) { await setSlots(ctx, bearer, { spell8: 6 }); await castStar(ctx, bearer, star, { target: null }); await ctx.engine("rigD20", { face: 20, count: 4 }); }
      await ctx.engine("rigD20", { face, count: 4 });
      const since = await ctx.lastMessageId();
      const used = ctx.use({ tokenId: foe.id, itemId, ...(activityId ? { activityId } : {}), consume: true, targetTokenIds: area ? [] : targets.map(t => t.id), ...(area ? { area } : {}),
        usageConfig: { ...(slot ? { spell: { slot: `spell${slot}` } } : {}), [MODULE_ID]: { autoReact: null } } }).catch(err => ({ error: err.message }));
      const asked = await answerChoice(ctx, WINDOW, buttons => (pick ? buttons.find(b => pick.test(b.label ?? ""))?.action ?? null : null),
        { ms, before: pick === YES ? () => ctx.engine("rigD20", { face: foeFace, count: 4 }) : null });
      const done = await used;
      if ( done?.usageMessageId ) await ctx.settle(done.usageMessageId, { timeoutMs: 45000 }).catch(err => ctx.log(`settle: ${err.message}`));
      await pause(3000);
      const replay = (await ctx.messagesSince(since)).filter(m => m.type === "usage" && m.flags?.[MODULE_ID]?.areaTick);
      ctx.log(`cast ${itemId.slice(0, 4)}: used ${JSON.stringify(done?.error ?? done?.usageMessageId ?? null)}, messages ${JSON.stringify((await ctx.messagesSince(since)).map(m => m.type))}, window ${JSON.stringify(asked?.buttons ?? null)}`);
      return { asked, replay, types: (await ctx.messagesSince(since)).map(m => m.type), foeLost: 500 - (await ctx.hp(foe)), bearerLost: 500 - (await ctx.hp(bearer)), error: done?.error ?? null };
    }
    const buttons = r => (r.asked?.buttons ?? []);
    /** The cast happened (no error) and produced a card of this type: an absence of window means something. */
    const ran = (r, type) => !r.error && r.types.includes(type);

    await ctx.setHp(bearer, 500);
    await castStar(ctx, bearer, star, { target: null });
    ctx.expect((await motes()) === 1, "the Lanceur carries the mote");
    ctx.log(`mote effects: ${JSON.stringify(await script(ctx, `const a = canvas.tokens.get(args.t).actor; return a.effects.map(e => ({ n: e.name, dis: e.disabled, sup: e.isSuppressed, applied: a.appliedEffects.includes(e), origin: e.origin, dup: e._stats?.duplicateSource }));`, { t: bearer.id }))}`);

    // 1. Vicious Mockery: the three answers.
    await ctx.call("get-client-errors", { levels: ["log", "warn"], clear: true, limit: 200 });
    let r = await cast(mockery, { pick: NO });
    ctx.log(`engine log: ${JSON.stringify((await ctx.engineLog()).slice(-14).map(l => String(l).slice(0, 160)))}`);
    ctx.log(`mockery, « No »: ${JSON.stringify({ asked: buttons(r), foe: r.foeLost, bearer: r.bearerLost, replay: r.replay.length })}`);
    ctx.expect(!!r.asked && buttons(r).length === 2, `a save succeeded against a single-target cantrip: a window with two answers (${JSON.stringify(buttons(r))})`);
    ctx.expect(!r.replay.length && r.foeLost === 0 && r.bearerLost === 0, `« No »: nothing is turned back, nobody is hurt (${r.replay.length} replay, ${r.foeLost}, ${r.bearerLost})`);

    const foeDc = await dcOf(foe, mockery);
    r = await cast(mockery, { pick: YES, foeFace: 1 });
    ctx.log(`mockery, turned back, the caster fails: ${JSON.stringify({ foe: r.foeLost, bearer: r.bearerLost, replay: r.replay.length, dc: foeDc })}`);
    ctx.expect(r.replay.length === 1 && r.foeLost > 0 && r.bearerLost === 0, `« Turn it back », the caster fails his save: HE is hurt, the Lanceur is not (${r.foeLost}, ${r.bearerLost})`);
    const rep = r.replay[0] ? await ctx.settle(r.replay[0].id, { timeoutMs: 20000 }).catch(() => null) : null;
    ctx.log(`replay: ${JSON.stringify({ targets: rep?.targets?.map(t => t.name), dc: rep?.plan?.save?.dc ?? rep?.targets?.[0]?.dc ?? null })}`);
    ctx.expect((rep?.targets ?? []).length === 1 && rep.targets[0].name === foe.name, `... the one target of the replay is the Cible himself (${JSON.stringify(rep?.targets?.map(t => t.name))})`);

    r = await cast(mockery, { pick: YES, foeFace: 20 });
    ctx.expect(r.replay.length === 1 && r.foeLost === 0 && r.bearerLost === 0, `« Turn it back », the caster succeeds his save: nobody is hurt (${r.foeLost}, ${r.bearerLost})`);

    // 2. The level it was cast at: Hold Person at 7 is offered, at 8 it is not.
    r = await cast(hold, { slot: 7, pick: NO });
    ctx.expect(!!r.asked, `a spell cast with a level 7 slot is offered (${JSON.stringify(buttons(r))})`);
    r = await cast(hold, { slot: 8, pick: null, ms: 16000 });
    ctx.expect(!r.asked && ran(r, "save"), `the same spell cast with a level 8 slot: no window, and the bearer did make his save (the level it was cast at counts; ${JSON.stringify(r.types)})`);

    // 3. No window.
    // The Cible's DC raised out of reach of the bearer's bonus: the save fails whatever the die.
    const dc0 = await script(ctx, `const a = canvas.tokens.get(args.t).actor; const v = a.system.bonuses.spell.dc; await a.update({ "system.bonuses.spell.dc": "+30" }); return v ?? "";`, { t: foe.id });
    ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.bonuses.spell.dc": args.v }); return true;`, { t: foe.id, v: dc0 }).catch(() => {}));
    r = await cast(mockery, { face: 1, ms: 16000 });
    await script(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.bonuses.spell.dc": args.v }); return true;`, { t: foe.id, v: dc0 });
    ctx.expect(!r.asked && ran(r, "save"), `a failed save: the save was made, no window (${JSON.stringify(r.types)})`);
    r = await cast(bolt, { ms: 16000 });
    ctx.expect(!r.asked && ran(r, "attack"), `an attack spell (no saving throw to succeed): its attack was resolved (the damage makes the bearer roll a concentration save), no window (${JSON.stringify(r.types)})`);
    r = await cast(hold, { slot: 3, targets: [bearer, third], ms: 16000 });
    ctx.expect(!r.asked && ran(r, "save"), `a spell on two creatures: both saved, no window (${JSON.stringify(r.types)})`);
    r = await cast(fireball, { slot: 3, ms: 16000, area: { shape: "rectangle", ...(await ctx.box(bearer)) } });
    ctx.expect(!r.asked && ran(r, "save"), `an area spell (Fireball) that took only him: he saved, no window (${JSON.stringify(r.types)})`);
    await clearStar(ctx, bearer, star);
    await pause(1500);
    r = await cast(mockery, { ms: 16000, noMote: true });
    ctx.expect(!r.asked && (await motes()) === 0, "the mote gone (concentration ended): no window");

    // 4. In combat: the Reaction spent by the first deflection.
    await castStar(ctx, bearer, star, { target: null });
    await ctx.startCombat([bearer, foe]);
    await pause(1500);
    const live = await ctx.combat(); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[foe, 20], [bearer, 10]] ) await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    const current = async () => { const st = await ctx.combat(); const c = st.combat ?? st.combats?.[0] ?? st; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 4) && ((await current()) !== foe.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    const before = await reactions();
    r = await cast(mockery, { pick: YES, foeFace: 20 });
    const after = await reactions();
    ctx.expect(!!r.asked && before > 0 && after === 0, `in combat the deflection spends the Reaction (${before} -> ${after})`);
    r = await cast(mockery, { ms: 16000 });
    ctx.expect(!r.asked, "the Reaction spent: the next spell opens no window");
    await ctx.endCombat();
    ctx.ownCombat = null;
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
