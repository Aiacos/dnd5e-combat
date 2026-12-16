/**
 * Issue #411 (SUM-77): a mounted rider dropped to 0 Hit Points by damage in combat. dnd5e creates Unconscious with its Prone rider
 * (static id `dnd5eprone000000`) while `unseat` (runtime/summons/mount.mjs) toggled Prone too: the second create failed ("_id
 * [dnd5eprone000000] already exists" in the GM console) and `unseat` stopped before announcing the fall.
 * Test arena (Guerrier, Zombi), the mount rule lent as in `monture` (world overlay, restored).
 *  A. Mounted, in combat, the rider takes damage to exactly 0 HP: no "already exists" error, the fall announced, one Prone,
 *     Unconscious, next to the mount, the bond undone.
 *  B. Contrary, out of combat: the same.
 *  C. Contrary, on foot in combat: one Prone, Unconscious, no error (nothing to announce).
 * Each part starts clean (statuses removed, HP restored, bond undone); everything is put back at the end.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const MOUNT_ID = "essai-monture-das";
const BREAKERS = ["prone", "incapacitated", "paralyzed", "petrified", "stunned", "unconscious", "dead", "stable"];

export default {
  name: "issue #411 — a rider dropped to 0 HP in combat: one Prone, the fall announced (SUM-77)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier or Zombi missing: not applicable"); return; }
    const rider = await ctx.token("Guerrier");
    const mount = await ctx.token("Zombi");
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const state = async () => ctx.engine("mount", { tokenId: rider.id, targetId: mount.id });
    const hp0 = new Map([[rider, await ctx.hp(rider)], [mount, await ctx.hp(mount)]]);
    const death0 = await gm(`return foundry.utils.deepClone(canvas.scene.tokens.get(args.id)?.actor?.system.attributes.death ?? null);`, { id: rider.id });

    await ctx.call("upsert-actor-item", { actorId: mount.actorId, itemData: { name: "Essai : monture", type: "feat", img: "icons/svg/upgrade.svg",
      system: { identifier: MOUNT_ID } }, match: { path: "system.identifier", value: MOUNT_ID } });
    const lent = await ctx.itemId(mount.id, MOUNT_ID);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: mount.actorId, itemId: lent }).catch(() => {}));
    const { before } = await ctx.engine("overrideContent", { identifier: MOUNT_ID, entry: { mount: { rider: rider.actorId } } });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: MOUNT_ID, entry: before }).catch(() => {}));

    const clean = async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      await ctx.engine("mount", { action: "dismount", tokenId: rider.id }).catch(() => {});
      for ( const t of [rider, mount] ) {
        for ( const s of BREAKERS ) await ctx.removeStatusEffects(t, s).catch(() => {});
        await ctx.setHp(t, hp0.get(t)).catch(() => {});
      }
      if ( death0 ) await ctx.call("update-actor", { actorId: rider.actorId, actorData: { "system.attributes.death": death0 } }).catch(() => {});
      await pause(1000);
      await ctx.clientErrors().catch(() => []);
    };
    ctx.restore(clean);

    /** The rider's facts on the GM client: his Prone effects (id, name, statuses), statuses, HP, place. */
    const facts = () => gm(`
      const r = canvas.scene.tokens.get(args.r), m = canvas.scene.tokens.get(args.m);
      const a = r.actor;
      return { hp: a.system.attributes.hp.value, statuses: [...a.statuses].sort(),
        prone: a.effects.filter(e => e.statuses.has("prone")).map(e => ({ id: e.id, name: e.name, statuses: [...e.statuses] })),
        onMount: (r.x === m.x) && (r.y === m.y), dx: Math.round((r.x - m.x) / canvas.grid.size), dy: Math.round((r.y - m.y) / canvas.grid.size),
        mountStatuses: [...m.actor.statuses].sort(), mountPresent: !!canvas.scene.tokens.get(args.m) };`, { r: rider.id, m: mount.id });
    /** Every console error since the last read, with its stack — read raw, not cleared (the runner's own check counts them too). */
    const errors = async () => {
      const r = await ctx.call("get-client-errors", { levels: ["error", "uncaught", "unhandledrejection"], limit: 50 });
      return (r.entries ?? r.errors ?? []).map(e => ({ message: String(e.message ?? e.text ?? "").slice(0, 1500), stack: String(e.stack ?? "").slice(0, 2500) }));
    };
    const mountUp = async () => {
      await ctx.engine("mount", { action: "mount", tokenId: rider.id, targetId: mount.id }, { timeoutMs: 60000 }).catch(() => null);
      await pause(1000);
      const s = await state();
      return (s.token.mountedOn === mount.id) && (s.target.ridden === rider.id);
    };
    const part = async (label, mounted, victim, type, { combat=false }={}) => {
      await clean();
      try {
        // Next to the mount, so a mount can happen (same set-up as `monture`).
        const m0 = (await state()).target.position.cell;
        await ctx.engine("move", { tokenId: rider.id, cell: { i: m0.i + 1, j: m0.j } }, { timeoutMs: 60000 });
        if ( mounted && !ctx.expect(await mountUp(), `${label}: the Guerrier is in the saddle`) ) return;
        if ( combat ) { await ctx.startCombat([rider, mount]); await pause(1500); }
        await ctx.call("get-client-errors", { levels: ["error", "uncaught", "unhandledrejection", "log", "warn"], clear: true, limit: 200 });
        const hp = await ctx.hp(victim);
        await ctx.engine("hurt", { tokenId: victim.id, amount: hp, type });
        await pause(4000);
        const f = await facts();
        const errs = await errors();
        const dup = errs.filter(e => /already exists/.test(e.message));
        ctx.log(`${label}: ${JSON.stringify(f)}`);
        ctx.log(`${label}: ${errs.length} console error(s) — ${JSON.stringify(errs)}`);
        ctx.expect(!dup.length, `${label}: no "already exists" error (${dup.length})`);
        // The fall's announcement (float text + sound, then this log line) comes after the Prone in `unseat`.
        const logs = await ctx.engineLog();
        if ( mounted ) ctx.expect(logs.some(l => /falls from/.test(l)), `${label}: the fall is announced (${logs.filter(l => /falls|dismount|0 HP/.test(l)).join(" | ") || "nothing"})`);
        if ( victim === rider ) {
          ctx.expect(f.hp === 0, `${label}: the Guerrier is at 0 HP (${f.hp})`);
          ctx.expect(f.statuses.includes("unconscious"), `${label}: Unconscious (${f.statuses.join(", ")})`);
        }
        if ( mounted || (victim === rider) ) ctx.expect(f.prone.length === 1, `${label}: exactly one Prone effect on the Guerrier (${f.prone.length})`);
        if ( mounted ) {
          const s = await state();
          ctx.expect((s.token.mountedOn === null) && (s.target.ridden === null), `${label}: the bond is undone`);
          if ( f.mountPresent ) ctx.expect(!f.onMount && (Math.max(Math.abs(f.dx), Math.abs(f.dy)) <= 2), `${label}: the Guerrier is next to the Zombi (${f.dx}, ${f.dy})`);
        }
      } catch ( err ) { ctx.expect(false, `${label}: ${err.message}`); }
    };

    await part("A (mounted rider to 0 HP, in combat)", true, rider, "bludgeoning", { combat: true });
    await part("B (mounted rider to 0 HP, out of combat)", true, rider, "bludgeoning");
    await part("C (rider on foot to 0 HP, in combat)", false, rider, "bludgeoning", { combat: true });
    await clean();
  }
};
