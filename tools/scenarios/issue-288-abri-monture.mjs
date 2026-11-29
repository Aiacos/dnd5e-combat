/**
 * Issue #288: a rider and its mount share a space and never give each other cover (Player's Handbook 2024, "Mounted Combat").
 * Arena: the Fighter mounts the Zombie (synthetic `mount` item lent, rule set in the world overlay), the Sorcerer stands three
 * squares east of them, nothing else in between.
 *  1. the Sorcerer attacks the rider: no cover from the mount;
 *  2. the Sorcerer attacks the mount: no cover from its rider;
 *  3. the rider attacks the Sorcerer: its own mount under it gives the Sorcerer no cover.
 * Restores the item, the overlay, the link and the Sorcerer's position; other positions through the runner's safety net.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const MOUNT_ID = "essai-monture-abri-das";

export default {
  name: "issue #288 — a rider and its mount never cover each other",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Zombi", "Ensorceleur"].every(n => tokens.some(t => t.name === n)) ) {
      ctx.log("Guerrier, Zombi or Ensorceleur missing: not applicable");
      return;
    }
    const rider = await ctx.token("Guerrier");
    const mount = await ctx.token("Zombi");
    const sorc = await ctx.token("Ensorceleur");
    const g = await ctx.gridSize();
    const state = async () => ctx.engine("mount", { tokenId: rider.id, targetId: mount.id });

    // --- Lend the mount rule -------------------------------------------------------------------------------------------
    await ctx.call("upsert-actor-item", { actorId: mount.actorId, match: { path: "system.identifier", value: MOUNT_ID },
      itemData: { name: "Test: mount", type: "feat", img: "icons/svg/upgrade.svg", system: { identifier: MOUNT_ID } } });
    const lent = await ctx.itemId(mount.id, MOUNT_ID);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: mount.actorId, itemId: lent }).catch(() => {}));
    const { before } = await ctx.engine("overrideContent", { identifier: MOUNT_ID, entry: { mount: { rider: rider.actorId } } });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: MOUNT_ID, entry: before }).catch(() => {}));
    ctx.restore(async () => {
      await ctx.engine("mount", { action: "dismount", tokenId: rider.id }).catch(() => {});
      await ctx.removeStatusEffects(rider, "prone").catch(() => {});
    });

    // --- Mount up ------------------------------------------------------------------------------------------------------
    const BREAKERS = ["prone", "incapacitated", "paralyzed", "petrified", "stunned", "unconscious", "dead"];
    for ( const t of [rider, mount] ) for ( const status of BREAKERS ) await ctx.removeStatusEffects(t, status).catch(() => {});
    await pause(500);
    const m0 = (await state()).target.position.cell;
    await ctx.engine("move", { tokenId: rider.id, cell: { i: m0.i + 1, j: m0.j } }, { timeoutMs: 60000 });
    const up = await ctx.engine("mount", { action: "mount", tokenId: rider.id, targetId: mount.id }, { timeoutMs: 60000 });
    await pause(1000);
    const s = await state();
    if ( !ctx.expect((up.done === true) && (s.token.mountedOn === mount.id), "the Fighter is mounted on the Zombie") ) return;
    ctx.expect((s.token.position.x === s.target.position.x) && (s.token.position.y === s.target.position.y), "rider and mount share a space");

    // --- The Sorcerer three squares east, same row ---------------------------------------------------------------------
    const home = await ctx.position(sorc);
    ctx.restore(() => ctx.call("move-token", { tokenId: sorc.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
    const p = s.target.position;
    await ctx.call("move-token", { tokenId: sorc.id, x: p.x + (3 * g), y: p.y, elevation: p.elevation ?? 0 });
    await pause(800);

    const show = c => (c ? `${c.degree} [${(c.sources ?? []).join(", ")}]` : "none");
    const byCreature = c => !!c && ((c.sources ?? []).includes("creature") || c.byCreature === true);
    const onRider = await ctx.engine("cover", { attackerId: sorc.id, targetId: rider.id });
    ctx.expect(!byCreature(onRider), `the mount gives its rider no cover (${show(onRider)})`);
    const onMount = await ctx.engine("cover", { attackerId: sorc.id, targetId: mount.id });
    ctx.expect(!byCreature(onMount), `the rider gives its mount no cover (${show(onMount)})`);
    const fromRider = await ctx.engine("cover", { attackerId: rider.id, targetId: sorc.id });
    ctx.expect(!byCreature(fromRider), `the rider's own mount gives its target no cover (${show(fromRider)})`);
  }
};
