/**
 * Heroes of Faerun F6, brick A, seen from a PLAYER's client (« claude player », opened by the bench: `players: true`), « Arène de test »:
 * Rallying Cry (`purple-dragon-rook`, `atInitiative`), the Guerrier stands in for the Rook's bearer, the Clerc is the creature rallied.
 *  1. at the Guerrier's FIRST Initiative, the list of creatures opens at the PLAYER who owns him, not at the GM while that player is connected;
 *  2. the player ticks the Clerc and confirms: the GM checks the answer (the activity was used, the Clerc is a legitimate creature) and the Clerc
 *     receives Heroic Inspiration, the use is spent; the engine says it settled the offer once;
 *  3. in a second combat the player closes the list without ticking: nothing is given, the use is not spent.
 * Puts back: ownership, uses, Inspiration, lent items, combat.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { clearLog, waitLine } from "../lib/faerun-f6.mjs";

const PLAYER = "claude player";
const CRY = /Rallying Cry|Purple Dragon Rook/i;

export default {
  name: "faerun F6 A — player's client: the Rallying Cry list opens for the owner at his first Initiative, who ticks a creature",
  scene: "Arène de test",
  players: true,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { sceneId, tokens } = await ctx.scene();
    if ( ["Guerrier", "Clerc"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Guerrier and Clerc required: not applicable"); return; }
    const rook = await ctx.token("Guerrier");
    const cleric = await ctx.token("Clerc");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [rook, cleric] ) homes.set(t.id, await ctx.position(t));
    for ( const t of [rook, cleric] ) ctx.restore(() => { const h = homes.get(t.id); return ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}); });
    const home = homes.get(rook.id);
    await ctx.call("move-token", { tokenId: cleric.id, x: home.x + (3 * grid), y: home.y, elevation: 0 });

    const cry = (await lend(ctx, rook, HOF("hofPurpleDragonR"))).itemId;
    const spent = () => script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.uses.spent;`, { t: rook.id, i: cry });
    const setSpent = n => script(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": args.n }); return true;`, { t: rook.id, i: cry, n });
    const inspired = () => script(`return !!canvas.tokens.get(args.t).actor.system.attributes.inspiration;`, { t: cleric.id });
    const setInspired = v => script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.inspiration": args.v }); return true;`, { t: cleric.id, v });
    const was = await inspired();
    ctx.restore(() => setInspired(was).catch(() => {}));
    ctx.restore(() => setSpent(0).catch(() => {}));
    await setSpent(0); await setInspired(false);

    const own = await script(`const a = game.actors.get(args.id); const u = game.users.getName(args.user);
      if ( !u ) return { error: "no user" };
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { userId: u.id, before };`, { id: rook.actorId, user: PLAYER });
    if ( !ctx.expect(!!own && !own.error, `the player account « ${PLAYER} » exists (${own?.error ?? "ok"})`) ) return;
    ctx.restore(() => script(`const a = game.actors.get(args.id);
      await a.update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } }); return true;`,
    { id: rook.actorId, u: own.userId, before: own.before }).catch(() => {}));
    await pause(1000);

    const readWho = () => ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = canvas.tokens.get(args.lead)?.actor;
      return { gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null, owner: !!actor?.isOwner, active: !!game.modules.get("dnd5e-combat")?.api?.active };`, { scene: sceneId, lead: rook.id });
    let who = await readWho();
    for ( let i = 0; (i < 10) && !who?.owner; i++ ) { await pause(1500); who = await readWho(); }
    if ( !ctx.expect(!who.gm && who.owner && who.activeGM && who.active, `a player client owning the Guerrier, an active GM, the Core active (${JSON.stringify(who)})`) ) return;

    /** The Guerrier's first Initiative; the list is looked for at the player's client (ticked by `tick`: true, or closed) and at the GM's. */
    const roll = async tick => {
      await ctx.endCombat();
      await ctx.startCombat([rook, cleric]);
      await pause(1200);
      const ids = await script(`return Object.fromEntries(game.combats.get(args.cid).combatants.map(x => [x.tokenId, x.id]));`, { cid: ctx.ownCombat });
      await clearLog(ctx);
      await ctx.call("set-initiative", { combatantId: ids[rook.id], value: 18, combatId: ctx.ownCombat });
      let seen = null;
      let atGm = [];
      for ( const stop = Date.now() + 30000; Date.now() < stop && !seen; await pause(700) ) {
        atGm = atGm.concat((((await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null))?.windows ?? []).map(w => w.title ?? "").filter(t => CRY.test(t))));
        seen = await ctx.asPlayer(`
          const w = [...foundry.applications.instances.values()].find(a => a.rendered && /Rallying Cry|Purple Dragon Rook/i.test(a.title ?? ""));
          if ( !w ) return null;
          const rows = [...w.element.querySelectorAll("label.dnd5e-combat-pick-row")].map(l => l.textContent.replace(/\\s+/g, " ").trim());
          if ( args.tick ) {
            const box = [...w.element.querySelectorAll("label.dnd5e-combat-pick-row")].find(l => /Clerc/.test(l.textContent))?.querySelector("input[data-pick]");
            if ( box ) box.checked = true;
            w.element.querySelector('button[data-action="ok"]')?.click();
          } else await w.close();
          return { title: w.title, rows, acted: true };`, { tick });
      }
      const settled = await waitLine(ctx, /Initiative offer settled/, { ms: 30000 });
      await pause(1500);
      return { seen, atGm, settled };
    };

    let r = await roll(true);
    ctx.log(`ticked: ${JSON.stringify(r)}`);
    ctx.expect(!!r.seen, "the list opens at the player's client");
    ctx.expect(!r.atGm.length, `not at the GM while the player is connected${r.atGm.length ? ` (« ${r.atGm[0]} »)` : ""}`);
    ctx.expect(r.seen?.rows?.length === 1 && /Clerc/.test(r.seen.rows[0]) && !/Guerrier/.test(r.seen.rows.join(" ")), `the list holds the Clerc only, not the bearer (${JSON.stringify(r.seen?.rows)})`);
    ctx.expect(/used, 1 given/.test(r.settled ?? ""), `the engine says the offer was settled, one given (${r.settled})`);
    ctx.expect(await inspired(), "the Clerc has Heroic Inspiration, given by the GM from the player's answer");
    ctx.expect((await spent()) === 1, `the use is spent (${await spent()} of 1)`);

    await setSpent(0); await setInspired(false);
    r = await roll(false);
    ctx.log(`closed: ${JSON.stringify(r)}`);
    ctx.expect(!!r.seen && !r.atGm.length, "the list opens at the player's client again, not at the GM");
    ctx.expect(/not used, 0 given/.test(r.settled ?? ""), `closed without ticking: the engine says not used, none given (${r.settled})`);
    ctx.expect(!(await inspired()) && (await spent()) === 0, "... nobody inspired, the use is not spent");
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
