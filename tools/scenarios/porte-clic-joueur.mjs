/**
 * MOV-125, MOV-172, MOV-173 — a player's REAL left click on a door's icon: pointer events on the board, found by Foundry's own hit test
 * (`porte-portee-joueur` calls the icon's handler). From a real player's client (`players: true`), the « Magicien » of the « Arène de
 * test » and a familiar he really summoned, both this player's; a near door (5 ft), a far one (25 ft), a far locked one:
 *  1. near, the Wizard selected: the click opens, then closes, with the door's sound on both clients;
 *  2. far, the Wizard selected: refused, the sentence of opening or of closing; the door stays as it was, no sound on either client, nobody walks;
 *  3. far, the familiar selected, as far: refused the same way;
 *  4. the familiar next to the far door: it opens, the familiar selected or the Wizard (any token of the player's in reach counts);
 *  5. a right click never locks: a player has no such right in Foundry, and the menu does not offer it;
 *  6. opposite, the setting off: the very same far click opens.
 *  7. a locked door, far: no handle sound on either client, the sentence of a closed door, word for word; opposite: from close by, the
 *     handle sound on the player's client (Foundry plays it there alone) and no sentence;
 *  8. right click, far: the menu of the locked door is the closed one's, entry for entry; opposite: from close by, « Force it open » is there.
 * Put back: doors, tokens' places, the familiar, ownership, the lent spell, the setting, the pause.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const CLOSED = 0, OPEN = 1, LOCKED = 2;
const SENTENCES = { en: { [CLOSED]: "Too far to open this door.", [OPEN]: "Too far to close this door." },
  fr: { [CLOSED]: "Trop loin pour ouvrir cette porte.", [OPEN]: "Trop loin pour fermer cette porte." } };

/** On any client: from now on, the door sounds of the walls `args.ids`, in `window.dasDoorSounds`. */
const HEAR = `
window.dasDoorSounds = [];
for ( const id of args.ids ) {
  const wall = canvas.walls.get(id);
  if ( !wall ) return false;
  const own = wall._playDoorSound;
  wall._playDoorSound = function(kind) { window.dasDoorSounds.push(kind); return own.call(this, kind); };
}
return true;`;
const HEARD = "const heard = window.dasDoorSounds ?? []; window.dasDoorSounds = []; return heard;";

/** The player's page: selects `args.tokenId`, moves the pointer on the door's icon, presses and releases `args.button`. */
const CLICK = `
const wait = ms => new Promise(r => setTimeout(r, ms));
const view = canvas.app.view, wall = canvas.walls.get(args.wallId);
document.querySelector(".dnd5e-combat-menu")?.remove();
canvas.tokens.activate();
canvas.tokens.get(args.tokenId).control({ releaseOthers: true });
const point = { x: wall.midpoint[0], y: wall.midpoint[1] };
await canvas.animatePan({ ...point, duration: 0 });
await wait(700);
const at = canvas.clientCoordinatesFromCanvas(point);
const base = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true };
const button = args.button ?? 0;
const said = [], notify = ui.notifications.notify;
ui.notifications.notify = function(message, ...rest) { said.push(String(message?.message ?? message)); return notify.call(this, message, ...rest); };
window.dasDoorSounds = [];
let hit = null;
try {
  view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: 5, clientY: 5, button: -1, buttons: 0 }));
  await wait(80);
  view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
  await wait(200);
  hit = canvas.walls.hover?.id ?? null;
  view.dispatchEvent(new PointerEvent("pointerdown", { ...base, button, buttons: button === 2 ? 2 : 1 }));
  await wait(60);
  view.dispatchEvent(new PointerEvent("pointerup", { ...base, button, buttons: 0 }));
  await wait(1200);
}
finally { delete ui.notifications.notify; if ( ui.notifications.notify !== notify ) ui.notifications.notify = notify; }
const menu = document.querySelector(".dnd5e-combat-menu");
const labels = menu ? [...menu.querySelectorAll(":scope > button")].map(b => b.textContent.trim()) : [];
menu?.remove();
return { hit: hit === args.wallId, ds: wall.document.ds, said, sounds: window.dasDoorSounds, labels, lang: game.i18n.lang,
  lock: game.i18n.localize("DND5ECOMBAT.Menu.Verrouiller"), force: game.i18n.localize("DND5ECOMBAT.Menu.Forcer"), selected: canvas.tokens.controlled.map(t => t.id) };`;

/** The GM's page: gives the summoned creature to the player; who it was before, and what summoned it. */
const GIVE = `
const token = canvas.scene.tokens.get(args.id), base = token?.baseActor ?? token?.actor;
if ( !base ) return { error: "nothing summoned" };
const ownership = { ...base.ownership };
await base.update({ ["ownership." + args.player]: 3 });
return { id: token.id, name: token.name, actor: base.id, ownership, origin: token.actor.getFlag("dnd5e", "summon.origin") ?? null };`;

export default {
  name: "porte-clic-joueur — a player's real left click on a door icon: refused from afar, their summon selected too; from close by it opens (MOV-172)",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const gm = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 20000 }).then(r => r?.result);
    const who = await ctx.asPlayer(`return { owner: !!game.actors.get(args.a)?.isOwner, gm: game.user.isGM, id: game.user.id, paused: game.paused,
      others: canvas.scene.tokens.filter(t => (t.id !== args.t) && t.isOwner).map(t => ({ id: t.id, x: t.x, y: t.y })) };`, { a: mage.actorId, t: mage.id });
    if ( !ctx.expect(who?.owner && !who.gm, `a player's client, owner of the Magicien (${JSON.stringify(who)})`) ) return;
    if ( who.paused ) {
      await gm("game.togglePause(false, { broadcast: true }); return true;");
      ctx.restore(() => gm("game.togglePause(true, { broadcast: true }); return true;"));
    }
    const was = await ctx.engine("setting", { key: "doorReach", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "doorReach", value: was.before }).catch(() => {}));
    await ctx.closeWindowsAfter();

    const grid = await ctx.gridSize();
    const home = await ctx.position(mage);
    const put = (id, { x, y }) => gm("await canvas.scene.tokens.get(args.id).move({ x: args.x, y: args.y, action: 'displace' }, { animate: false }); return true;", { id, x, y });
    ctx.restore(async () => { for ( const t of who.others ) await put(t.id, t).catch(() => {}); });
    for ( const t of who.others ) await put(t.id, { x: home.x - grid, y: home.y });
    ctx.restore(() => put(mage.id, home).catch(() => {}));

    // The familiar, really summoned, beside the Wizard.
    const spell = await ctx.ensureItem(mage, "Compendium.dnd-players-handbook.spells.Item.phbsplFindFamili");
    const beside = { x: home.x, y: home.y + grid };
    const before0 = new Set((await ctx.liveTokens()).map(t => t.id));
    ctx.restore(async () => {
      for ( const t of await ctx.liveTokens() ) if ( !before0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    });
    const made = await ctx.engine("summonAt", { tokenId: mage.id, itemId: spell, ...beside, actorUuid: "Actor.mmStirge00000000" });
    await pause(2000);
    const pet = await gm(GIVE, { id: made?.tokens?.[0]?.id ?? "", player: who.id });
    if ( pet?.id ) {
      ctx.restore(async () => {
        await gm("await game.actors.get(args.id)?.update({ ownership: args.ownership }, { diff: false, recursive: false }); return true;", { id: pet.actor, ownership: pet.ownership }).catch(() => {});
      });
    }
    if ( !ctx.expect(!!pet?.id && !!pet.origin, `a familiar summoned by the Wizard, given to the player (${pet?.error ?? pet?.name})`) ) return;

    const door = async (squares, row=0) => {
      const x = home.x + (squares * grid), y = home.y + (row * grid);
      const made = await ctx.call("create-walls", { walls: [{ c: [x, y, x, y + grid], preset: "door" }] });
      const id = made?.walls?.[0]?.id ?? made?.walls?.[0]?._id;
      ctx.restore(() => ctx.call("delete-scene-object", { type: "Wall", objectId: id }).catch(() => {}));
      return id;
    };
    const near = await door(2), far = await door(6), locked = await door(6, 1);
    const set = async (id, ds) => { await ctx.call("update-scene-object", { type: "Wall", objectId: id, data: { ds } }); await pause(500); };
    await set(locked, LOCKED);
    await pause(1500);
    const ids = [near, far, locked];
    if ( !ctx.expect(await ctx.asPlayer(HEAR, { ids }) && await gm(HEAR, { ids }), "the doors are drawn on both clients") ) return;

    /** The click, and the door sounds the GM's client played meanwhile. */
    const click = async (wallId, tokenId, more={}) => {
      await gm(HEARD);
      const r = await ctx.asPlayer(CLICK, { wallId, tokenId, ...more });
      return { ...r, gmSounds: await gm(HEARD) };
    };
    const show = r => JSON.stringify({ hit: r.hit, ds: r.ds, said: r.said, sounds: r.sounds, gmSounds: r.gmSounds });
    const done = (r, ds) => r.hit && (r.ds === ds) && !r.said.length && (r.sounds.length === 1) && (r.gmSounds.length === 1);
    const refused = (r, ds) => r.hit && (r.ds === ds) && (r.said.length === 1) && (r.said[0] === (SENTENCES[r.lang] ?? SENTENCES.en)[ds])
      && !r.sounds.length && !r.gmSounds.length;
    const places = async () => JSON.stringify([await ctx.position(mage), await ctx.position(pet)].map(p => [p.x, p.y]));
    const before = await places();

    // 1. Near.
    let r = await click(near, mage.id);
    ctx.expect(done(r, OPEN), `1. near, the Wizard selected: opens, one sound each (${show(r)})`);
    r = await click(near, mage.id);
    ctx.expect(done(r, CLOSED), `1. and closes (${show(r)})`);
    await set(near, OPEN);   // out of the way of their sight

    // 2 and 3. Far, closed then open, for the Wizard then for the familiar.
    for ( const [step, id, name] of [[2, mage.id, "the Wizard"], [3, pet.id, "the familiar"]] ) {
      await set(far, CLOSED);
      r = await click(far, id);
      ctx.expect(refused(r, CLOSED) && (r.selected[0] === id), `${step}. far and closed, ${name} selected: refused, silent (${show(r)})`);
      await set(far, OPEN);
      r = await click(far, id);
      ctx.expect(refused(r, OPEN), `${step}. far and open, ${name} selected: not closed, silent (${show(r)})`);
    }
    ctx.expect((await places()) === before, "2, 3. nobody walked");

    // 4. The familiar next to the far door, the Wizard still far.
    await set(far, CLOSED);
    await put(pet.id, { x: home.x + (5 * grid), y: home.y });
    await pause(1000);
    r = await click(far, pet.id);
    ctx.expect(done(r, OPEN), `4. the familiar next to the door, selected: opens (${show(r)})`);
    r = await click(far, mage.id);
    ctx.expect(done(r, CLOSED), `4. the Wizard selected and far, the familiar next to the door: closes (${show(r)})`);

    // 5. The right button.
    r = await click(far, pet.id, { button: 2 });
    ctx.expect(r.hit && (r.ds === CLOSED) && !r.labels.includes(r.lock), `5. right click: not locked, no « ${r.lock} » offered (${r.labels.join(", ") || "no menu"})`);

    // 7. The locked door, far for both, then the familiar next to it.
    await put(pet.id, beside);
    await pause(1000);
    r = await click(locked, mage.id);
    ctx.expect(r.hit && (r.ds === LOCKED) && (r.said.length === 1) && (r.said[0] === (SENTENCES[r.lang] ?? SENTENCES.en)[CLOSED]) && !r.sounds.length
      && !r.gmSounds.length, `7. far and locked: the sentence of a closed door, silent (${show(r)})`);
    const closedMenu = await click(far, mage.id, { button: 2 });
    r = await click(locked, mage.id, { button: 2 });
    ctx.expect(r.hit && closedMenu.hit && (closedMenu.ds === CLOSED) && r.labels.length && (r.labels.join() === closedMenu.labels.join()),
      `8. far, right click: closed « ${closedMenu.labels.join(", ")} », locked « ${r.labels.join(", ")} »`);
    await put(pet.id, { x: home.x + (5 * grid), y: home.y + grid });
    await pause(1000);
    r = await click(locked, mage.id);
    ctx.expect(r.hit && (r.ds === LOCKED) && !r.said.length && (r.sounds.join() === "test"), `7. locked, from close by: the handle, no sentence (${show(r)})`);
    r = await click(locked, mage.id, { button: 2 });
    ctx.expect(r.hit && r.labels.includes(r.force), `8. from close by, « ${r.force} » is offered (${r.labels.join(", ")})`);

    // 6. The setting off: the same far click.
    await put(pet.id, beside);
    await ctx.engine("setting", { key: "doorReach", value: false });
    await pause(1000);
    r = await click(far, mage.id);
    ctx.expect(done(r, OPEN), `6. setting off: the same click opens from afar (${show(r)})`);
  }
};
