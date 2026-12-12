/**
 * Doors at a distance (SPEC §18.24, §152): the Guerrier opens then closes a door four cells from him, like the "Open" /
 * "Close" entry of the menu (`api.mcp.door` → `setDoorOpen` → `approachDoor`). He first walks up into contact, on his side of the
 * wall, then acts. On 2026-10-11 (§147 → §152), `approachDoor` read a `maxCost` that was never declared: any door out of reach
 * threw a ReferenceError and the menu did nothing.
 * Arène de test: a one-cell door placed for the scenario (x = 3360, along the Guerrier's row), removed at the end.
 * Core#319 (2026-12-06): the door changes through the core's own door click (`DoorControl#_onMouseDown`, counted by
 * `api.mcp.door`), the click modules such as Monk's Active Tiles wrap to fire their door triggers — once per open or close, and
 * once on a locked door (its "check lock"), which stays locked. Before, DAS wrote `ds` itself and those modules never saw it.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "porte — ouvrir et fermer une porte à distance",

  async run(ctx) {
    const fighter = await ctx.token("Guerrier").catch(() => null);
    if ( !fighter ) { ctx.log("Guerrier absent : non applicable"); return; }
    const grid = await ctx.gridSize();
    const home = await ctx.position(fighter);
    const doorX = home.x + (4 * grid);
    const created = await ctx.call("create-walls", { walls: [{ c: [doorX, home.y, doorX, home.y + grid], preset: "door" }] });
    const wallId = created?.walls?.[0]?.id ?? created?.walls?.[0]?._id ?? null;
    if ( !wallId ) throw new Error(`porte non créée (${JSON.stringify(created).slice(0, 200)})`);
    ctx.restore(async () => {
      await ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {});
      const now = await ctx.position(fighter);
      if ( (now.x !== home.x) || (now.y !== home.y) ) await ctx.call("move-token", { tokenId: fighter.id, ...home }).catch(() => {});
    });
    await pause(1000);

    const opened = await ctx.engine("door", { tokenId: fighter.id, wallId, open: true });
    ctx.expect(opened?.state === "open", `porte à 4 cases : ${opened?.state}`);
    ctx.expect((opened?.x === doorX - grid) && (opened?.y === home.y), `le Guerrier s'est avancé au contact (${home.x} → ${opened?.x})`);

    ctx.expect((opened?.coreClicks === 1) && (opened?.wallUpdates === 1),
      `opened through the core door click: ${opened?.coreClicks} click(s), ${opened?.wallUpdates} update(s)`);

    const closed = await ctx.engine("door", { tokenId: fighter.id, wallId, open: false });
    ctx.expect(closed?.state === "closed", `au contact, elle se ferme : ${closed?.state}`);
    ctx.expect((closed?.coreClicks === 1) && (closed?.wallUpdates === 1),
      `closed through the core door click: ${closed?.coreClicks} click(s), ${closed?.wallUpdates} update(s)`);

    const again = await ctx.engine("door", { tokenId: fighter.id, wallId, open: false });
    ctx.expect((again?.state === "closed") && (again?.coreClicks === 0) && (again?.wallUpdates === 0),
      `already closed: no click (${again?.coreClicks}), no update (${again?.wallUpdates})`);

    await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { ds: 2 } });
    await pause(500);
    const locked = await ctx.engine("door", { tokenId: fighter.id, wallId, open: true });
    ctx.expect((locked?.state === "locked") && (locked?.coreClicks === 1) && (locked?.wallUpdates === 0),
      `a locked door is tried through the core click and stays locked: ${locked?.state}, ${locked?.coreClicks} click(s), ${locked?.wallUpdates} update(s)`);
  }
};
