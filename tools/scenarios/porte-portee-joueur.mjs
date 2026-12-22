/**
 * MOV-125, MOV-172 to MOV-175 — a player uses a door only from close by (world setting `doorReach`, on by default). Foundry's click on a
 * door icon (`DoorControl#_onMouseDown`) checks no distance. From a real player's client (`players: true`), owner of the « Magicien » of the
 * « Arène de test »; three doors on his line, 5 ft away (one square between), 25 ft away and, locked, 25 ft away on the line below:
 *  1. the near door: the click opens it, then closes it, without a word;
 *  2. the far door: the click is refused, with the sentence DAS · Loot & Trade uses for a trapped door; so is a write by a macro;
 *     Opposite: another token of this player's next to it, the Wizard still far: it opens;
 *  3. the far door through the engine's menu: the Wizard walks there first, then it opens;
 *  4. the far locked door: a request sent straight to the GM, as if picked from there, is not judged; from next to it, it is;
 *  5. the GM, with no token near: the click opens;
 *  6. the scene without a grid, then on hexagons, where nobody walks to a door: « Open » in the menu gives the far locked door's answer
 *     and the far closed door's, the very same, silent; opposite, next to the locked one: the handle, « This door is locked. »;
 *  7. the setting off: the player's click opens the far door, the Wizard has not moved.
 * The player's other tokens stand behind the Wizard meanwhile (any one of them near the door would do).
 * Put back: the scene's grid, the doors deleted, every token's place, the setting, the pause. Without a player's client, not applicable.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
/** CONST.WALL_DOOR_STATES, read on the Node side where the core's CONST does not exist. */
const CLOSED = 0, OPEN = 1, LOCKED = 2;
const SENTENCES = { en: "Too far to open this door.", fr: "Trop loin pour ouvrir cette porte." };

/** Click the icon the way PIXI calls the core handler on a left pointerdown (or write the door's state, `args.write`); what was said. */
const CLICK = `
  for ( let i = 0; (i < 50) && !canvas.walls.get(args.wallId)?.doorControl; i++ ) await new Promise(r => setTimeout(r, 100));
  const wall = canvas.walls.get(args.wallId);
  const control = wall?.doorControl;
  if ( !control ) return { error: "no door control on this canvas" };
  if ( args.tokenId ) canvas.tokens.get(args.tokenId)?.control({ releaseOthers: true });
  const said = [], n = ui.notifications, own = {};
  for ( const kind of ["info", "warn", "error"] ) { own[kind] = Object.hasOwn(n, kind) ? n[kind] : null; const was = n[kind]; n[kind] = function(text, ...rest) { said.push(kind + ": " + text); return was.call(this, text, ...rest); }; }
  const before = wall.document.ds, sounds = [], play = wall._playDoorSound;
  wall._playDoorSound = function(kind) { sounds.push(kind); return play.call(this, kind); };
  try {
    if ( args.write !== undefined ) await wall.document.update({ ds: args.write });
    else if ( args.menu ) await game.modules.get("dnd5e-combat").api.ui.doorMenu(wall).find(e => e.label === game.i18n.localize("DND5ECOMBAT.Menu.Ouvrir"))?.run();
    else await control._onMouseDown({ button: 0, type: "pointerdown", target: control, currentTarget: control, stopPropagation() {}, preventDefault() {} });
    await new Promise(r => setTimeout(r, 1000));
  }
  finally { delete wall._playDoorSound; for ( const kind of Object.keys(own) ) { if ( own[kind] ) n[kind] = own[kind]; else delete n[kind]; } }
  return { before, ds: wall.document.ds, said, sounds, locked: "info: " + game.i18n.localize("DND5ECOMBAT.Porte.Verrouillee"), lang: game.i18n.lang };`;

export default {
  name: "porte-portee-joueur — a player opens or closes a door only from close by; the GM, or the setting off: from anywhere (MOV-172)",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const owner = await ctx.asPlayer(`return { owner: !!game.actors.get(args.actorId)?.isOwner, user: game.user.name, paused: game.paused,
      others: canvas.scene.tokens.filter(t => (t.id !== args.tokenId) && t.isOwner).map(t => ({ id: t.id, name: t.name, x: t.x, y: t.y })) };`,
    { actorId: mage.actorId, tokenId: mage.id });
    if ( !owner?.owner ) { ctx.log("the player does not own the Magicien: not applicable"); return; }
    ctx.log(`player ${owner.user}; other tokens of theirs: ${owner.others.map(t => t.name).join(", ") || "none"}`);
    const script = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 8000 }).then(r => r?.result);
    if ( owner.paused ) {   // Foundry refuses doors to players during a pause
      await script("game.togglePause(false, { broadcast: true }); return true;");
      ctx.restore(() => script("game.togglePause(true, { broadcast: true }); return true;"));
      await pause(1000);
    }
    const was = await ctx.engine("setting", { key: "doorReach", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "doorReach", value: was.before }).catch(() => {}));

    const grid = await ctx.gridSize();
    const home = await ctx.position(mage);
    const door = async (squares, row=0) => {
      const x = home.x + (squares * grid), y = home.y + (row * grid);
      const created = await ctx.call("create-walls", { walls: [{ c: [x, y, x, y + grid], preset: "door" }] });
      const id = created?.walls?.[0]?.id ?? created?.walls?.[0]?._id ?? null;
      if ( !id ) throw new Error(`door not created (${JSON.stringify(created).slice(0, 200)})`);
      ctx.restore(() => ctx.call("delete-scene-object", { type: "Wall", objectId: id }).catch(() => {}));
      return id;
    };
    const put = (id, { x, y }) => script("await canvas.scene.tokens.get(args.id).move({ x: args.x, y: args.y, action: 'displace' }, { animate: false }); return true;", { id, x, y });
    ctx.restore(async () => { for ( const t of owner.others ) await put(t.id, t).catch(() => {}); });
    for ( const t of owner.others ) await put(t.id, { x: home.x - grid, y: home.y });
    const goHome = async () => { await ctx.call("move-token", { tokenId: mage.id, ...home }).catch(() => {}); await pause(1200); };
    ctx.restore(goHome);
    const near = await door(2), far = await door(6), locked = await door(6, 1);
    const setDoor = (id, ds) => ctx.call("update-scene-object", { type: "Wall", objectId: id, data: { ds } });
    await setDoor(locked, LOCKED);
    await pause(500);
    const click = (wallId, more={}) => ctx.asPlayer(CLICK, { wallId, tokenId: mage.id, ...more });
    const show = r => JSON.stringify(r);
    const refused = r => (r?.ds === CLOSED) && (r.said?.length === 1) && (r.said[0] === `warn: ${SENTENCES[r.lang] ?? SENTENCES.en}`);

    // 1. Near.
    let r = await click(near);
    ctx.expect((r?.ds === OPEN) && !r.said.length, `1. a door 5 ft away: the player's click opens it, nothing said (${show(r)})`);
    r = await click(near);
    ctx.expect((r?.ds === CLOSED) && !r.said.length, `1. and closes it (${show(r)})`);

    // 2. Far.
    r = await click(far);
    ctx.expect(refused(r), `2. a door 25 ft away: refused once, Loot & Trade's sentence (${show(r)})`);
    r = await click(far, { write: OPEN });
    ctx.expect(refused(r), `2. a macro's write from the same place: refused the same way (${show(r)})`);
    const still = await ctx.position(mage);
    ctx.expect((still.x === home.x) && (still.y === home.y), "2. the Wizard has not moved");

    const friend = owner.others[0];
    if ( friend ) {
      await put(friend.id, { x: home.x + (6 * grid), y: home.y });
      await pause(800);
      r = await click(far);
      ctx.expect((r?.ds === OPEN) && !r.said.length, `2. opposite, ${friend.name}, also this player's, next to it: it opens (${show(r)})`);
      await put(friend.id, { x: home.x - grid, y: home.y });
      await setDoor(far, CLOSED);
      await pause(800);
    }

    // 3. The engine's own door action.
    r = await click(far, { menu: true });
    const there = await ctx.position(mage);
    ctx.expect((r?.ds === OPEN) && !r.said.length && (Math.abs(there.x - home.x) >= (4 * grid)), `3. « Open » in the menu: walks there (${(there.x - home.x) / grid} squares), then opens (${show(r)})`);
    await goHome();
    await setDoor(far, CLOSED);

    // 4. A lock, asked of the GM without the player's client having a say.
    const ask = () => ctx.asPlayer(`const answer = await game.users.activeGM.query("dnd5e-combat.doorLock", { wall: canvas.walls.get(args.wallId).document.uuid,
      token: canvas.tokens.get(args.tokenId).document.uuid, method: "pick", total: 30 }, { timeout: 8000 });
      await new Promise(r => setTimeout(r, 800));
      return { outcome: answer?.outcome ?? null, ds: canvas.walls.get(args.wallId).document.ds };`, { wallId: locked, tokenId: mage.id });
    await ctx.call("update-scene-object", { type: "Wall", objectId: locked, data: { "flags.dnd5e-combat.lock": { pickDc: 15, forceDc: 20, unforceable: false, key: "" } } });
    await pause(500);
    r = await ask();
    ctx.expect((r?.outcome === null) && (r?.ds === LOCKED), `4. a lock asked from 25 ft away: not judged, still locked (${show(r)})`);
    await ctx.call("move-token", { tokenId: mage.id, x: home.x + (5 * grid), y: home.y + grid });
    await pause(1500);
    r = await ask();
    ctx.expect((r?.outcome === "success") && (r?.ds === CLOSED), `4. opposite, next to it: judged, unlocked (${show(r)})`);
    await goHome();

    // 5. The GM.
    r = await script(CLICK, { wallId: far });
    ctx.expect((r?.ds === OPEN) && !r.said.length, `5. the GM's click opens it from anywhere (${show(r)})`);
    await setDoor(far, CLOSED);
    await pause(500);

    // 6. Without squares.
    const { sceneId } = await ctx.scene();
    const gridType = async type => {
      const was = await script(`const s = game.scenes.get(args.sceneId), was = s.grid.type;
        if ( was !== args.type ) await s.update({ "grid.type": args.type }); return was;`, { sceneId, type });
      await pause(3000);   // both canvases redraw
      return was;
    };
    const square = await gridType(0);
    ctx.restore(() => gridType(square));
    for ( const [type, name] of [[0, "no grid"], [2, "hexagons"]] ) {
      await gridType(type);
      await setDoor(locked, LOCKED);
      await setDoor(far, CLOSED);
      await put(mage.id, home);
      await pause(800);
      const closedDoor = await click(far, { menu: true }), lockedDoor = await click(locked, { menu: true });
      const at = await ctx.position(mage);
      ctx.expect(refused(closedDoor) && !closedDoor.sounds.length && (lockedDoor?.ds === LOCKED) && (show(lockedDoor.said) === show(closedDoor.said))
        && !lockedDoor.sounds.length, `6. ${name}, « Open » from afar: closed ${show(closedDoor)}, locked ${show(lockedDoor)}`);
      ctx.expect((at.x === home.x) && (at.y === home.y), `6. ${name}: the Wizard has not moved`);
      await put(mage.id, { x: home.x + (5 * grid), y: home.y + grid });
      await pause(800);
      r = await click(locked, { menu: true });
      ctx.expect((r?.ds === LOCKED) && (r.said.join() === r.locked) && (r.sounds.join() === "test"), `6. ${name}, opposite, next to the locked one (${show(r)})`);
      await put(mage.id, home);
    }
    await gridType(square);

    // 7. The setting off.
    await ctx.engine("setting", { key: "doorReach", value: false });
    await pause(500);
    r = await click(far);
    const end = await ctx.position(mage);
    ctx.expect((r?.ds === OPEN) && !r.said.length && (end.x === home.x) && (end.y === home.y), `7. setting off: the player's click opens it from there (${show(r)})`);
  }
};
