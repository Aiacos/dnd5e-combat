/**
 * Written before its fix: on a creature both Poisoned and Petrified, Panacea (Master Transmuter) asks which condition to end and ends one; the
 * text ends both. `curesAll` ends all of them but has no activity filter (`curesOn`). From the player client that owns the Mage des refus,
 * on the Mannequin des refus. « Arène des refus ». `ACTIVER=dnd-arcana-unleashed`.
 */
import { aun, available } from "../../lib/arcana.mjs";
import { setUp, playerReady, playerUse, pause } from "../../lib/aiacos-review.mjs";

export default {
  name: "to fix — Master Transmuter's Panacea ends Poisoned and Petrified together",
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
    await pause(1500);
    if ( !(await playerReady(ctx, k.sceneId, mage)) ) return;
    const set = (s, on) => ctx.call("set-status", { tokenId: dummy.id, statusId: s, active: on });
    const clear = async () => { for ( const s of ["poisoned", "petrified", "grappled", "restrained"] ) if ( (await k.statuses(dummy)).includes(s) ) { await set(s, false).catch(() => {}); await ctx.removeStatusEffects(dummy, s).catch(() => {}); } await pause(600); };
    const asked = () => ctx.asPlayer(`const w = [...foundry.applications.instances.values()].filter(a => a.rendered && a.element?.querySelector?.('button[data-action="petrified"]'));
      const out = w.map(a => a.title + ": " + [...a.element.querySelectorAll("button[data-action]")].map(b => b.dataset.action).join(","));
      for ( const a of w ) a.element.querySelector('button[data-action="poisoned"]')?.click();
      return out;`);
    const panacea = async activity => { const r = await playerUse(ctx, mage, master, activity, [dummy], { nowait: true, wait: 4000 }); const q = await asked(); await pause(2000); return { r, q, left: await k.statuses(dummy) }; };

    await clear(); await set("poisoned", true); await set("petrified", true); await pause(800);
    const two = await k.statuses(dummy);
    if ( ctx.expect(two.includes("poisoned") && two.includes("petrified"), `both conditions set (${two.join(",")})`) ) {
      const p = await panacea("Rjy8ZFJwwAu7F7LO");
      ctx.log(`Panacea, both: ${JSON.stringify(p)}`);
      ctx.expect(!p.q.length && !p.left.includes("poisoned") && !p.left.includes("petrified"),
        `both conditions end, without a choice (asked: ${p.q.join(" | ") || "nothing"}; left: ${p.left.join(",") || "none"})`);
    }
    await clear();
    await k.noErrors();
  }
};
