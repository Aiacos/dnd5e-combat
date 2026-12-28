/**
 * Core#452, the player side (`players: true`): the Zombi hits the Magicien of « claude player ». The window that offers Shield opens on the
 * player's client, never on the GM's, with the same verdict and the same default; 1. a hit that lands anyway, declined; 2. the same,
 * accepted: the player casts it, the hit lands, one slot spent; 3. a hit +5 stops, accepted: it misses.
 */
import { pause } from "../lib/faerun-f3.mjs";
import { script } from "../lib/faerun-f8.mjs";
import { SHIELD, MISS, LANDS, FIND, openTable, attackOf, setAc, clearAc, slotsOf, setSlots, dropShield, strike, said } from "../lib/shield-hit.mjs";

const AC = 10;
const FULL = { value: 4, override: 4 };

/** On the player's page: waits for the window, reads it, answers. */
const ANSWER = `
  for ( const stop = Date.now() + 20000; Date.now() < stop; await new Promise(r => setTimeout(r, 200)) ) {
    ${FIND}
    if ( !app ) continue;
    await new Promise(r => setTimeout(r, 600));
    seen.focused = app.element.ownerDocument.activeElement?.dataset?.action ?? null;
    (args.yes ? yes : app.element.querySelector("button[data-action=none]")).click();
    await new Promise(r => setTimeout(r, 1500));
    return seen;
  }
  return null;`;

export default {
  name: "shield-every-hit, on the player's client — the window, its verdict and its default (#452)",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien or Zombi missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    await openTable(ctx);
    const hp = await ctx.hp(mage);
    ctx.restore(() => ctx.setHp(mage, hp));
    const home = await ctx.position(zombi);
    ctx.restore(() => ctx.call("move-token", { tokenId: zombi.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
    const at = await ctx.position(mage);
    await ctx.call("move-token", { tokenId: zombi.id, x: at.x + await ctx.gridSize(), y: at.y, elevation: at.elevation });
    await ctx.ensureItem(mage, SHIELD);
    const slots = await slotsOf(ctx, mage);
    ctx.restore(() => setSlots(ctx, mage, slots));
    ctx.restore(() => clearAc(ctx, mage));
    ctx.restore(() => dropShield(ctx, mage));
    const slam = await attackOf(ctx, zombi);

    const who = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); for ( let i = 0; (i < 40) && !canvas.ready; i++ ) await new Promise(r => setTimeout(r, 250)); }
      return { gm: game.user.isGM, name: game.user.name, mage: !!canvas.tokens.get(args.m)?.actor?.isOwner };`, { scene: sceneId, m: mage.id });
    if ( !ctx.expect(!who.gm && who.mage, `a player who owns the Magicien (${JSON.stringify(who)})`) ) return;

    const hit = async (total, yes) => {
      await dropShield(ctx, mage); await setAc(ctx, mage, AC); await setSlots(ctx, mage, FULL);
      const since = await ctx.lastMessageId();
      const player = ctx.asPlayer(ANSWER, { yes });
      await pause(500);
      let onGm = false, done = false;
      const looking = (async () => { while ( !done ) { onGm ||= !!(await script(ctx, `${FIND} return !!app;`)); await pause(400); } })();
      const s = await strike(ctx, { attacker: zombi, target: mage, item: slam.id, face: total - slam.bonus, watch: false });
      s.shown = await player;
      done = true;
      await looking;
      const usage = (await ctx.messagesSince(since)).filter(m => (m.type === "usage") && (m.alias !== zombi.name)).map(m => m.id);
      s.authors = await script(ctx, `return args.ids.map(id => game.messages.get(id)?.author?.name ?? null);`, { ids: usage });
      s.onGm = onGm;
      return s;
    };
    const offered = (s, verdict, byDefault) => !!s.shown && !s.onGm && verdict.test(s.shown.label) && (s.shown.byDefault === byDefault);

    let s = await hit(AC + 7, false);
    ctx.expect(offered(s, LANDS, "none"), `1. lands anyway: the window opens at the player only, « will still land », not reacting by default (GM: ${s.onGm}; ${said(s)})`);
    ctx.expect((s.target?.hit === true) && (s.slots === 4) && !s.authors.length, `1. declined: nothing cast, nothing spent (${said(s)})`);
    s = await hit(AC + 7, true);
    ctx.expect(!s.onGm && (s.target?.hit === true) && (s.slots === 3) && (s.ac === AC + 5) && (s.authors.join() === who.name), `2. accepted: cast by the player (${s.authors}), it lands, AC +5 (${said(s)})`);
    s = await hit(AC + 4, true);
    ctx.expect(offered(s, MISS, "use0") && (s.target?.hit === false) && (s.slots === 3), `3. a hit +5 stops: « will miss », Shield by default; accepted, it misses (GM: ${s.onGm}; ${said(s)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
