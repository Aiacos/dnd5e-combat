/**
 * Effects spec EFF-110 (journal §16.47, §471), from a real player client (« claude player », `players: true`), owner of the Magicien of
 * the Arène de test (RESTORED_KEEP positions: the Bandit, an NPC the player does not own, next to it). Lesser Restoration lent to the
 * Magicien (at will); the player casts it on the Bandit, as from the bar.
 *  1. The Bandit Blinded and Deafened: the player's client asks which one, offering both; the player picks the one not proposed by
 *     default — that one ends, the other stays, and the removal is made by the active GM (a cure query from the player, seen on the GM).
 *  2. Opposite: the Bandit only Blinded — no question on the player's client; Blinded ends, again through the active GM.
 * Put back: the Bandit's statuses, the recorders on both clients, the lent spell.
 */
import { RESTORED_KEEP } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const LESSER = "Compendium.dnd-players-handbook.spells.Item.phbsplLesserRest";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the player's client: every DialogV2 offering condition buttons; the non-default one is clicked when `args.pick`. */
const WATCH = `
  if ( window.__dasCureHook ) Hooks.off("renderDialogV2", window.__dasCureHook);
  window.__dasCureAsked = [];
  window.__dasCureHook = Hooks.on("renderDialogV2", app => {
    const conditions = ["blinded", "deafened", "poisoned", "paralyzed"];
    const buttons = Array.from(app.element?.querySelectorAll?.("button[data-action]") ?? []).filter(b => conditions.includes(b.dataset.action));
    const actions = buttons.map(b => b.dataset.action);
    if ( !actions.length ) return;
    const other = buttons.find(b => !b.classList.contains("default") && !b.autofocus) ?? buttons.at(-1);
    window.__dasCureAsked.push({ title: String(app.title ?? ""), actions, picked: other?.dataset.action ?? null });
    setTimeout(() => other?.click(), 400);
  });
  return true;`;
const UNWATCH = `if ( window.__dasCureHook ) Hooks.off("renderDialogV2", window.__dasCureHook); window.__dasCureHook = null; return true;`;
/** On the GM's client: the cure queries received, with their sender. */
const SPY = `
  const key = "${MODULE_ID}.cure";
  if ( !window.__dasCureSpy ) window.__dasCureSpy = { original: CONFIG.queries[key] };
  window.__dasCureSpy.calls = [];
  CONFIG.queries[key] = async (data, options={}) => {
    const r = await window.__dasCureSpy.original(data, options);
    window.__dasCureSpy.calls.push({ status: data?.status, target: data?.target, user: options.user?.name ?? null, gm: game.user.isGM, result: r });
    return r;
  };
  return true;`;
const UNSPY = `if ( window.__dasCureSpy ) { CONFIG.queries["${MODULE_ID}.cure"] = window.__dasCureSpy.original; delete window.__dasCureSpy; } return true;`;

export default {
  name: "effects spec — Lesser Restoration from a player on an NPC: which condition is asked, the active GM removes it; one condition, no question",
  players: true,

  async run(ctx) {
    const packs = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "");
    if ( !packs.includes("dnd-players-handbook.spells") ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const { tokens, sceneId } = await ctx.scene();
    if ( !["Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Bandit required: not applicable"); return; }
    await ctx.stage(RESTORED_KEEP);
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const gm = async code => (await ctx.call("run-script", { code }))?.result;
    const itemId = await ctx.ensureItem(mage, LESSER, { system: { method: "atwill" } });
    await pause(1500);
    const who = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); for ( let i = 0; (i < 40) && !canvas.ready; i++ ) await new Promise(r => setTimeout(r, 250)); }
      for ( let i = 0; (i < 20) && !canvas.tokens.get(args.mt)?.actor?.items.get(args.i); i++ ) await new Promise(r => setTimeout(r, 250));
      return { gm: game.user.isGM, name: game.user.name, mage: !!game.actors.get(args.m)?.isOwner, bandit: !!canvas.tokens.get(args.b)?.actor?.isOwner,
        sees: !!canvas.tokens.get(args.b), activeGM: !!game.users.activeGM, spell: !!canvas.tokens.get(args.mt)?.actor?.items.get(args.i) };`,
    { scene: sceneId, m: mage.actorId, mt: mage.id, b: bandit.id, i: itemId });
    if ( !ctx.expect(!who.gm && who.mage && !who.bandit && who.sees && who.activeGM && who.spell,
      `a player client that owns the Magicien (with the spell), not the Bandit, a GM connected (${JSON.stringify(who)})`) ) return;
    const conditions = ["blinded", "deafened"];
    const clearBandit = async () => { for ( const s of conditions ) { await ctx.removeStatusEffects(bandit, s); await ctx.call("set-status", { tokenId: bandit.id, statusId: s, active: false }).catch(() => {}); } };
    ctx.restore(clearBandit);
    ctx.restore(() => ctx.asPlayer(UNWATCH).catch(() => {}));
    ctx.restore(() => gm(UNSPY).catch(() => {}));
    const statuses = async () => new Set((await ctx.effects(bandit)).filter(e => !e.disabled).flatMap(e => e.statuses ?? []));
    const cast = async () => {
      await ctx.asPlayer(WATCH);
      await gm(SPY);
      const r = await ctx.asPlayer(`
        try {
          canvas.tokens.get(args.b)?.setTarget(true, { releaseOthers: true });
          const activity = canvas.tokens.get(args.mt).actor.items.get(args.i).system.activities.contents[0];
          const u = await activity.use({ "${MODULE_ID}": { confirmed: true, autoReact: "none" } }, { configure: false }, {});
          return { message: u?.message?.id ?? null };
        } catch(err) { return { error: String(err?.message ?? err).slice(0, 300) }; }`, { b: bandit.id, mt: mage.id, i: itemId });
      await pause(4000);
      const asked = await ctx.asPlayer("return window.__dasCureAsked ?? [];");
      const calls = await gm("return window.__dasCureSpy?.calls ?? [];");
      await ctx.asPlayer(UNWATCH);
      await gm(UNSPY);
      return { r, asked, calls };
    };

    // 1. Two conditions it can end.
    for ( const s of conditions ) await ctx.call("set-status", { tokenId: bandit.id, statusId: s, active: true });
    await pause(1000);
    const one = await cast();
    if ( !ctx.expect(!one.r?.error, `the player casts Lesser Restoration on the Bandit (${JSON.stringify(one.r)})`) ) return;
    const asked = one.asked[0];
    ctx.expect((one.asked.length === 1) && conditions.every(c => asked.actions.includes(c)), `the player's client asks which condition, offering both (${JSON.stringify(one.asked)})`);
    const picked = asked?.picked;
    const left = await statuses();
    const kept = conditions.find(c => c !== picked);
    ctx.expect(conditions.includes(picked), `the player answered with a condition button (${picked})`);
    ctx.expect(!!picked && !left.has(picked) && left.has(kept), `the player picked « ${picked} »: it ends, « ${kept} » stays (${[...left].join(", ") || "none"})`);
    ctx.expect(one.calls.some(c => (c.status === picked) && (c.user === who.name) && c.gm && (c.result !== 0)),
      `the active GM removed it, at the player's query (${JSON.stringify(one.calls)})`);
    await clearBandit();

    // 2. One condition only.
    await ctx.call("set-status", { tokenId: bandit.id, statusId: "blinded", active: true });
    await pause(1000);
    const two = await cast();
    ctx.expect(!two.r?.error && !two.asked.length, `one condition only: no question on the player's client (${JSON.stringify(two.asked)})`);
    ctx.expect(!(await statuses()).has("blinded"), "Blinded ends");
    ctx.expect(two.calls.some(c => (c.status === "blinded") && (c.user === who.name) && c.gm), `again removed by the active GM (${JSON.stringify(two.calls)})`);
  }
};
