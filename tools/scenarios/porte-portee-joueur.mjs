/**
 * Door reach from a player's client (Discord report "Conflict with Arms Reach", 2026-12-09). Foundry's core door click
 * (`DoorControl#_onMouseDown`, client/canvas/containers/elements/door-control.mjs) checks the WALL_DOORS permission and the pause, never a
 * distance: a player who clicks a door icon opens it from anywhere on the map. DAS only brings the token to the door when the door is used
 * through DAS (left click with "click to move" on, or the right-click menu « Open »: `setDoorOpen` → `approachDoor`, scenario `porte`).
 * With "click to move" off (the default), the left click on the icon is the core's alone, and DAS adds no reach limit to it.
 * From a real player client (« claude player », `players: true`), owner of the « Magicien » of the « Arène de test »:
 *  1. a door five squares from the Wizard, the player selects the Wizard and clicks the door icon (the core click): the door opens, the
 *     Wizard has not moved;
 *  2. the same click closes it again.
 * Off the bench (no player client), not applicable.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "porte-portee-joueur — a player's core door click has no reach limit, DAS adds none",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const owner = await ctx.asPlayer(`return { owner: !!game.actors.get(args.actorId)?.isOwner, user: game.user.name, paused: game.paused,
      clickToMove: game.settings.get("dnd5e-combat", "clickToMove") };`, { actorId: mage.actorId });
    if ( !owner?.owner ) { ctx.log("the player does not own the Magicien: not applicable"); return; }
    ctx.log(`player ${owner.user}, click to move: ${owner.clickToMove}`);
    // The core refuses door clicks to players while the game is paused: the GM lifts the pause for the scenario, and puts it back.
    if ( owner.paused ) {
      await ctx.call("run-script", { code: "game.togglePause(false, { broadcast: true }); return true;", args: {}, waitMs: 5000 });
      ctx.restore(() => ctx.call("run-script", { code: "game.togglePause(true, { broadcast: true }); return true;", args: {}, waitMs: 5000 }));
      await pause(1000);
    }

    const grid = await ctx.gridSize();
    const home = await ctx.position(mage);
    const doorX = home.x + (6 * grid);
    const created = await ctx.call("create-walls", { walls: [{ c: [doorX, home.y, doorX, home.y + grid], preset: "door" }] });
    const wallId = created?.walls?.[0]?.id ?? created?.walls?.[0]?._id ?? null;
    if ( !wallId ) throw new Error(`door not created (${JSON.stringify(created).slice(0, 200)})`);
    ctx.restore(async () => {
      await ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {});
      const now = await ctx.position(mage);
      if ( (now.x !== home.x) || (now.y !== home.y) ) await ctx.call("move-token", { tokenId: mage.id, ...home }).catch(() => {});
    });

    // The player selects the Wizard and clicks the door icon, the way PIXI calls the core handler on a left pointerdown.
    const click = () => ctx.asPlayer(`
      for ( let i = 0; (i < 50) && !canvas.walls.get(args.wallId)?.doorControl; i++ ) await new Promise(r => setTimeout(r, 100));
      const wall = canvas.walls.get(args.wallId);
      const control = wall?.doorControl;
      if ( !control ) return { error: "no door control on the player's canvas" };
      canvas.tokens.get(args.tokenId)?.control({ releaseOthers: true });
      const event = { button: 0, type: "pointerdown", target: control, currentTarget: control, stopPropagation() {}, preventDefault() {} };
      await control._onMouseDown(event);
      await new Promise(r => setTimeout(r, 1000));
      return { ds: wall.document.ds };`, { wallId, tokenId: mage.id });

    const opened = await click();
    const there = await ctx.position(mage);
    ctx.expect(!opened?.error && (opened?.ds === CONST_OPEN), `1. door six squares away, the player's core click opens it (ds ${opened?.ds ?? opened?.error})`);
    ctx.expect((there.x === home.x) && (there.y === home.y), `1. the Wizard has not moved (${home.x},${home.y} → ${there.x},${there.y})`);

    await pause(500);
    const closed = await click();
    ctx.expect(!closed?.error && (closed?.ds === CONST_CLOSED), `2. the same click closes it again (ds ${closed?.ds ?? closed?.error})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};

/** CONST.WALL_DOOR_STATES, read on the Node side where the core's CONST does not exist. */
const CONST_CLOSED = 0;
const CONST_OPEN = 1;
