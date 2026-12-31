/**
 * Helpers of the `legendary-ask-*` scenarios (PR #506, world setting `legendaryActions` on "ask"): the settings fixed for the run, a Death
 * Knight that also has a plain legendary action (nothing to aim, nothing to roll), and what a client sees of the fight between two turns.
 */
const MODULE_ID = "dnd5e-combat";
export const PLAIN = "Legendary test action";
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Read on a client: the fight, does its current turn wait for the GM's press (`flag`), the questions on screen, the waits shown to the table, the turns passed since `watchTurns`. */
export const LOOK = `
  const c = game.combats.get(args.cid);
  const questions = [...foundry.applications.instances.values()].filter(a => a.rendered && a.element?.querySelector('button[data-action="none"]')
    && a.element.querySelector('button[data-action="use0"]'));
  const state = () => ({ exists: !!c && game.combats.has(args.cid), round: c?.round ?? null, current: c?.combatant?.tokenId ?? null,
    flag: !!c?.combatant && (c.getFlag("${MODULE_ID}", "legendaryWait") === [c.id, c.round, c.combatant.id].join(".")), passed: [...(window.__dasTurns ?? [])],
    questions: questions.map(a => ({ title: a.title, buttons: [...a.element.querySelectorAll("button[data-action]")].map(b => b.textContent.trim()).filter(Boolean) })),
    waits: game.modules.get("${MODULE_ID}").api.ui.awaiting() });`;

/** The turns written from now on, by the token whose turn begins. */
const WATCH = `
  if ( window.__dasTurnHook ) Hooks.off("combatTurnChange", window.__dasTurnHook);
  window.__dasTurns = [];
  window.__dasTurnHook = Hooks.on("combatTurnChange", (combat, prior, current) => window.__dasTurns.push(current.tokenId));
  return true;`;
export const UNWATCH = `if ( window.__dasTurnHook ) Hooks.off("combatTurnChange", window.__dasTurnHook); delete window.__dasTurnHook; delete window.__dasTurns; return true;`;

/**
 * @param {object} ctx
 * @param {{near: string, names?: string[], settings?: object}} options
 * @returns {Promise<object|null>}  Null when the Monster Manual is not installed.
 */
export async function openLegendary(ctx, { near, names=["Legendary Knight"], settings={} }) {
  const gm = async (code, args={}, waitMs=28000) => (await ctx.call("run-script", { code, args: { cid: ctx.ownCombat, ...args }, waitMs }))?.result ?? null;
  const set = (key, value) => ctx.engine("setting", { key, value });
  for ( const [key, value] of Object.entries({ legendaryActions: "ask", combatWindowSeconds: 60, combatWindowUnlimited: false, ...settings }) ) {
    const kept = (await ctx.engine("setting", { key })).now;
    ctx.restore(() => set(key, kept));
    await set(key, value);
  }
  await ctx.closeWindowsAfter();
  const cast = await ctx.cast(Object.fromEntries(names.map(n => [n, "mmDeathKnight000"])), { near, disposition: -1 });
  const creatures = names.map(n => cast[n]);
  if ( creatures.some(t => !t) ) { ctx.log("Death Knight absent: not applicable"); return null; }
  ctx.restore(() => gm(UNWATCH));
  for ( const t of creatures ) await gm(`await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("Item", [{ type: "feat", name: "${PLAIN}",
    system: { activities: { dasLegendaryAsk0: { _id: "dasLegendaryAsk0", type: "utility", activation: { type: "legendary", value: 1, override: false } } } } }]); return true;`, { t: t.id });

  const look = () => gm(`${LOOK} return state();`);
  const until = async (test, ms=10000) => {
    let s = await look();
    for ( const stop = Date.now() + ms; !test(s) && (Date.now() < stop); ) { await pause(400); s = await look(); }
    return s;
  };
  return {
    gm, set, creatures, look, until,
    /** The fight, in this order; the first one's turn. */
    async fight(tokens) {
      await ctx.startCombat(tokens);
      const ids = await gm(`return Object.fromEntries(game.combats.get(args.cid).combatants.map(x => [x.tokenId, x.id]));`);
      let value = 5 * tokens.length;
      for ( const t of tokens ) { await ctx.call("set-initiative", { combatantId: ids[t.id], value, combatId: ctx.ownCombat }); value -= 5; }
      return ids;
    },
    /** Whose turn it is, one round later, set by hand (no question); the creatures as new, those of `without` with no legendary action left. */
    async turnOf(token, { without=[] }={}) {
      await gm(`const c = game.combats.get(args.cid);
        await c.update({ round: c.round + 1, turn: c.turns.findIndex(x => x.tokenId === args.t) });
        await new Promise(r => setTimeout(r, 1200));
        // After the turns skipped: dnd5e gives a creature its legendary actions back when its turn ends.
        for ( const id of args.creatures ) {
          const actor = canvas.tokens.get(id)?.actor;
          if ( !actor ) continue;
          for ( const key of ["legendaryTurn", "legendaryWindow", "legendaryLocked"] ) if ( actor.getFlag("${MODULE_ID}", key) ) await actor.unsetFlag("${MODULE_ID}", key);
          await actor.update({ "system.resources.legact.spent": args.without.includes(id) ? actor.system.resources.legact.max : 0 });
        }
        await new Promise(r => setTimeout(r, 500));
        ${WATCH}`, { t: token.id, creatures: creatures.map(t => t.id), without: without.map(t => t.id) });
    },
    /** The GM presses "next turn"; what is on screen a moment later. */
    async press(ms=1500) {
      await gm(`await game.combats.get(args.cid).nextTurn(); await new Promise(r => setTimeout(r, args.ms)); return true;`, { ms });
      return look();
    },
    /** Presses, and waits for the question. */
    async ask() {
      await gm(`await game.combats.get(args.cid).nextTurn(); return true;`);
      return until(s => s.questions.length > 0, 8000);
    },
    /** Answers the question on screen: a button's text, "none", "cross" or "escape". */
    answer: how => gm(`${LOOK}
      const app = questions[0];
      if ( !app ) return false;
      if ( args.how === "cross" ) (app.element.querySelector('[data-action="close"]') ?? { click: () => app.close() }).click();
      else if ( args.how === "escape" ) app.element.querySelector("button").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
      else if ( args.how === "none" ) app.element.querySelector('button[data-action="none"]').click();
      else [...app.element.querySelectorAll("button[data-action]")].find(b => b.textContent.includes(args.how)).click();
      return true;`, { how }),
    spent: token => gm(`return Number(canvas.tokens.get(args.t).actor.system.resources.legact.spent) || 0;`, { t: token.id }),
    /** The GM's page reloaded, the engine ready again. */
    async reload() {
      const before = await ctx.engine("status");
      await ctx.engine("reload").catch(() => {});
      for ( const stop = Date.now() + 120000; Date.now() < stop; ) {
        await pause(2000);
        const now = await ctx.engine("status").catch(() => null);
        if ( now?.ready && (now.bootedAt !== before.bootedAt) ) { await pause(3000); await gm(WATCH); return true; }
      }
      return false;
    }
  };
}
