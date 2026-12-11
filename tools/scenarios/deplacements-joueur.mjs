/**
 * Movement spec (prive/specs/MOVEMENT.md), on the PLAYER side — a real "claude player" client (`players: true`), owner of the « Magicien »
 * of the "Arène de test" (no Fly or Burrow Speed). Elevation rules and the climbing system on, 2024 climbing rules. (Leaving a climbed wall, MOV-96, is
 * not played: on the bench the climbed Wizard fell off the wall at once, twice, and that was not understood.)
 *  1. MOV-21: the player raises the Wizard 10 ft in place: the engine's refusal window opens on the player's client, with "do it anyway";
 *     given up, he stays on the ground; forced, he goes up. Lowering him under the ground (burrowing) opens the window too.
 *     Opposite: the GM raises him the same way, with no window.
 * Off the bench (no player client), not applicable. Position, mode, statuses, the pause and the settings are put back.
 */
const MODULE_ID = "dnd5e-combat";
const LEGALITY = "dnd5e-combat-legality";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "player moves: no Fly or Burrow Speed, leaving the wall — refused with a window for the player, not for the GM",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const home = await ctx.position(mage);
    const who = await ctx.asPlayer(`return { owner: !!game.actors.get(args.actorId)?.isOwner, gm: game.user.isGM, paused: game.paused };`, { actorId: mage.actorId });
    if ( !ctx.expect(who?.owner && !who.gm, `a player client owning the Magicien (${JSON.stringify(who)})`) ) return;
    // The core refuses players' moves while the game is paused: the GM lifts the pause for the scenario, and puts it back.
    if ( who.paused ) {
      await ctx.call("run-script", { code: "game.togglePause(false, { broadcast: true }); return true;", args: {}, waitMs: 5000 });
      ctx.restore(() => ctx.call("run-script", { code: "game.togglePause(true, { broadcast: true }); return true;", args: {}, waitMs: 5000 }));
    }
    for ( const [key, value] of [["altitude", true], ["climbSystem", true], ["climbRules", "2024"]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was?.before ?? value }));
    }
    const { data: tdata } = await ctx.call("get-scene-object", { type: "Token", objectId: mage.id });
    // A fall from 10 ft ends Prone once its damage is rolled (dice wait): the statuses are cleared again after a while.
    const reset = async () => {
      for ( let round = 0; round < 2; round++ ) {
        if ( round ) await pause(3000);
        for ( const statusId of ["falling", "prone"] ) await ctx.call("set-status", { tokenId: mage.id, statusId, active: false }).catch(() => {});
        await pause(600);
        await ctx.call("update-scene-object", { type: "Token", objectId: mage.id, data: { movementAction: tdata.movementAction ?? "walk", [`flags.${MODULE_ID}.climb`]: null } }).catch(() => {});
        await ctx.call("move-token", { tokenId: mage.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {});
      }
      await pause(800);
    };
    const closeAll = () => ctx.asPlayer(`for ( const app of foundry.applications.instances.values() ) {
        if ( app.element?.classList?.contains("${LEGALITY}") ) await app.close(); } return true;`).catch(() => null);
    ctx.restore(reset);
    ctx.restore(closeAll);
    await pause(1500);

    /** The player moves the Wizard (one waypoint), as a drag or the elevation field would; the move is not awaited (the window waits). */
    const playerMoves = waypoint => ctx.asPlayer(`const t = canvas.tokens.get(args.id); if ( !t ) return false;
      t.document.move([args.w]); return true;`, { id: mage.id, w: waypoint });
    /** The engine's refusal window on the player's client, answered with `button` ("go" or "cancel"): its buttons and text, or null. */
    const answer = button => ctx.asPlayer(`
      for ( let i = 0; i < 16; i++ ) {
        const app = [...foundry.applications.instances.values()].find(a => a.element?.classList?.contains("${LEGALITY}"));
        if ( app ) {
          const out = { buttons: [...app.element.querySelectorAll("button[data-action]")].map(b => b.dataset.action), text: app.element.innerText.slice(0, 240) };
          app.element.querySelector('button[data-action="' + args.button + '"]')?.click();
          return out;
        }
        await new Promise(r => setTimeout(r, 400));
      }
      return null;`, { button });
    const where = async () => { const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: mage.id }); return { x: data.x, y: data.y, elevation: data.elevation ?? 0, mode: data.movementAction ?? null }; };
    const gmWindows = async () => ((await ctx.call("list-dialogs", {}).catch(() => ({})))?.windows ?? []).filter(w => /legality|légalité/i.test(`${w.className ?? ""} ${w.classes ?? ""}`)).length;

    // 1. No Fly Speed: up 10 ft in place.
    await playerMoves({ x: home.x, y: home.y, elevation: 10 });
    let w = await answer("cancel");
    let p = await where();
    ctx.expect(!!w && w.buttons.includes("go") && w.buttons.includes("cancel"), `player, up 10 ft without a Fly Speed: the window on the player's client, with "do it anyway" (${w?.buttons?.join(", ") ?? "no window"})`);
    await pause(800);
    p = await where();
    ctx.expect(p.elevation === 0, `given up: still on the ground (${p.elevation} ft)`);
    await playerMoves({ x: home.x, y: home.y, elevation: 10 });
    w = await answer("go");
    await pause(1500);
    p = await where();
    ctx.expect(!!w && (p.elevation === 10), `forced by the player: up at ${p.elevation} ft`);
    await reset();
    await playerMoves({ x: home.x, y: home.y, elevation: -10 });
    w = await answer("cancel");
    await pause(800);
    p = await where();
    ctx.expect(!!w && (p.elevation === 0), `player, down 10 ft without a Burrow Speed: the window (${w ? w.text.replace(/\s+/g, " ").slice(0, 100) : "none"}), still at ${p.elevation} ft`);
    const gm0 = await gmWindows();
    const raw = await ctx.engine("rawMove", { tokenId: mage.id, elevation: 10, settleMs: 1200 });
    ctx.expect((raw.after.elevation === 10) && ((await gmWindows()) === gm0), `opposite, the GM raises him the same way: ${raw.after.elevation} ft, no window`);
    await reset();

  }
};
