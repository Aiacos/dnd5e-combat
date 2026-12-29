/**
 * Review of #483: Master Transmuter (Panacea, `cures`) and Mage's Manacle (`targets.unaffectedIf`), from the player client that owns the
 * Guerrier and the Mage des refus, on the Mannequin des refus (a creature of the GM). « Arène des refus ».
 *  Panacea: Poisoned alone ends; Petrified alone ends (both at once: to-fix/arcana-panacea-both-conditions.mjs);
 *    contrary: Expend Spell Slot, another activity of the same item, ends nothing.
 *  Manacle, save forced to 1: neither Grappled nor Incapacitated → not bound; Grappled → Restrained; Grappled but Huge → not bound.
 * `ACTIVER=dnd-arcana-unleashed`.
 */
import { aun, available } from "../lib/arcana.mjs";
import { setUp, playerReady, playerUse, pause } from "../lib/aiacos-review.mjs";

export default {
  name: "review #483 — Master Transmuter's Panacea and Mage's Manacle, used by a player",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactive: not applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const k = await setUp(ctx, ["Mage des refus", "Guerrier des refus", "Mannequin des refus"]);
    if ( !k ) return;
    const [mage, fighter, dummy] = k.tokens;
    const home = await ctx.position(fighter);
    await k.put(mage, home.x + (2 * k.grid), home.y); await k.put(dummy, home.x + k.grid, home.y);
    const master = await k.lend(mage, aun("subclasses", "aunMasterTransmu"));
    const manacle = await k.lend(fighter, aun("items", "aunMagesManaclIw"), { ready: true });
    await pause(1500);
    if ( !(await playerReady(ctx, k.sceneId, mage)) ) return;
    const set = (s, on) => ctx.call("set-status", { tokenId: dummy.id, statusId: s, active: on });
    const clear = async () => { for ( const s of ["poisoned", "petrified", "grappled", "restrained"] ) if ( (await k.statuses(dummy)).includes(s) ) { await set(s, false).catch(() => {}); await ctx.removeStatusEffects(dummy, s).catch(() => {}); } await pause(600); };
    const asked = () => ctx.asPlayer(`const w = [...foundry.applications.instances.values()].filter(a => a.rendered && a.element?.querySelector?.('button[data-action="petrified"]'));
      const out = w.map(a => a.title + ": " + [...a.element.querySelectorAll("button[data-action]")].map(b => b.dataset.action).join(","));
      for ( const a of w ) a.element.querySelector('button[data-action="poisoned"]')?.click();
      return out;`);
    const panacea = async activity => { const r = await playerUse(ctx, mage, master, activity, [dummy], { nowait: true, wait: 4000 }); const q = await asked(); await pause(2000); return { r, q, left: await k.statuses(dummy) }; };

    for ( const s of ["poisoned", "petrified"] ) {
      await clear(); await set(s, true); await pause(800);
      const p = await panacea("Rjy8ZFJwwAu7F7LO");
      ctx.log(`Panacea, ${s}: ${JSON.stringify(p)}`);
      ctx.expect(!p.r?.error && !p.left.includes(s), `Panacea ends ${s}`);
    }
    await clear(); await set("poisoned", true); await pause(800);
    const other = await panacea("GUuacK69uCGBhesd");
    ctx.expect(other.left.includes("poisoned"), "another activity of the feature ends nothing");
    await clear();

    const bind = async () => { await k.rig(1); const r = await playerUse(ctx, fighter, manacle, "MlLydCLoGdwwH7f5", [dummy], { wait: 6000 }); await k.unrig(); return { r, left: await k.statuses(dummy) }; };
    const free = await bind();
    ctx.log(`Manacle, free: ${JSON.stringify(free)}`);
    ctx.expect(!free.r?.error && !free.left.includes("restrained"), "Manacle on a creature neither Grappled nor Incapacitated: not bound");
    await clear(); await set("grappled", true); await pause(800);
    const held = await bind();
    ctx.log(`Manacle, grappled: ${JSON.stringify(held)}`);
    ctx.expect(held.left.includes("restrained"), "Grappled, save failed: Restrained");
    await clear(); await set("grappled", true);
    const size = await k.gm(`const a = canvas.scene.tokens.get(args.id).actor; const was = a._source.system.traits.size; await a.update({ "system.traits.size": "huge" }); return was;`, { id: dummy.id });
    ctx.restore(() => k.gm(`await canvas.scene.tokens.get(args.id).actor.update({ "system.traits.size": args.s }); return true;`, { id: dummy.id, s: size }));
    await k.put(dummy, home.x + k.grid, home.y);
    await pause(1000);
    const huge = await bind();
    ctx.log(`Manacle, Huge: ${JSON.stringify(huge)}`);
    ctx.expect(!huge.left.includes("restrained"), "Grappled but Huge: not bound");
    await clear();
    await k.noErrors();
  }
};
