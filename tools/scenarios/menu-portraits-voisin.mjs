/**
 * Spec MENU.md MNU-130 to MNU-133: what a neighbour module declares under the pointer (hook `pointTargets`) gets a portrait beside the
 * tokens' and doors'. A probe plays the neighbour, on the GM's page then on a player's; real pointer events.
 *  1. a creature over a chest the probe declares: two portraits, the chest's with its name and image; the hook got the acting token and
 *     the point; chosen, the menu holds the probe's entries alone, named by the first line, the frame on its bounds; an entry runs once;
 *  2. malformed declarations, one with no entry and one whose `entries()` fails: no portrait, the creature's menu as alone;
 *  3. the chest alone on its square: the square's menu as before, no portrait, the hook not even asked;
 *  4. one's own token with nothing to offer over the chest: the press opens the chest's menu;
 *  5. the probe takes the chest back while the menu is open: the frame goes, its portrait leaves at the next click;
 *  6. a player: the probe keeps the chest from them — no portrait, no column; declared to them — two portraits.
 * Restored: the placed token, the settings, the probes, the selection.
 */
import { FREE_SQUARE, PICK, PLACE, PRESS, PROBE, READ, UNPROBE } from "../lib/menu-stack-page.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The probe neighbour: declares `A.give` ("chest", "bad" or nothing) in the square `A.square` (`{ x, y, size }`). */
const NEIGHBOUR = `
if ( window.dasNeighbour ) Hooks.off("dnd5e-combat.pointTargets", window.dasNeighbour.id);
const seen = [];
const { x, y, size } = A.square;
const chest = { id: "das-probe.chest", name: "Probe chest", img: "icons/svg/chest.svg", bounds: { x, y, width: size, height: size },
  entries: () => [{ icon: "fa-solid fa-box-open", label: "Probe: open", run: () => { window.dasNeighbour.ran++; } }, { label: "no run" }] };
const id = Hooks.on("dnd5e-combat.pointTargets", (targets, { token, point }) => {
  seen.push({ token: token?.id ?? null, inside: (point.x >= x) && (point.x < x + size) && (point.y >= y) && (point.y < y + size) });
  if ( !seen.at(-1).inside ) return;
  if ( window.dasNeighbour.give === "chest" ) targets.push(chest);
  if ( window.dasNeighbour.give === "bad" ) targets.push(null, { id: "das-probe.nameless", entries: chest.entries }, { ...chest, id: "das-probe.empty", entries: () => [] },
    { ...chest, id: "das-probe.broken", entries: () => { throw new Error("DAS probe: expected"); } }, { ...chest, id: "das-probe.flat", entries: [] });
});
window.dasNeighbour = { id, seen, give: A.give ?? null, ran: 0 };
return true;`;
const GIVE = `window.dasNeighbour.give = A.give; window.dasNeighbour.seen.length = 0; return true;`;
const REMOVE = `if ( window.dasNeighbour ) Hooks.off("dnd5e-combat.pointTargets", window.dasNeighbour.id); delete window.dasNeighbour; return true;`;

/** What the probe saw and the frame; `A.choose`: the entry of the menu to click first. */
const STATE = `${READ}
if ( A.choose ) {
  [...document.querySelectorAll(".dnd5e-combat-menu > button")].find(b => b.textContent.trim() === A.choose)?.click();
  await pause(400);
}
const { menuOutlineNow } = await import("/modules/dnd5e-combat/scripts/ui/menu-outline.mjs");
return { frame: menuOutlineNow(), seen: window.dasNeighbour?.seen ?? [], ran: window.dasNeighbour?.ran ?? 0, ...READ() };`;

export default {
  name: "menu — stacked elements: what a neighbour module declares gets a portrait (MNU-130 to MNU-133)",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}`, waitMs: 30000 }))?.result;
    const player = (code, args={}) => ctx.asPlayer(`const A = args;\n${code}`, args);
    const mage = await ctx.token("Magicien");
    const actorId = await script(`return canvas.tokens.placeables.find(t => (t.actor?.type === "npc") && (t.document.disposition === -1) && game.actors.has(t.document.actorId))?.document.actorId ?? null;`);
    if ( !mage || !actorId ) throw new Error("the scene needs the Wizard and a hostile creature of a world actor");
    const spot = await script(FREE_SQUARE, { near: mage.id });
    if ( !spot ) throw new Error("no free square near the Wizard");
    const before = {};
    for ( const [key, value] of [["menuPortraits", true], ["stackUnfold", false], ["actorMenuGesture", "right"]] ) before[key] = (await ctx.engine("setting", { key, value })).before;
    const placed = [];
    ctx.restore(async () => {
      await script(REMOVE);
      await script(UNPROBE);
      await script(`await canvas.scene.deleteEmbeddedDocuments("Token", A.ids.filter(id => canvas.scene.tokens.has(id))); return true;`, { ids: placed });
      for ( const [key, value] of Object.entries(before) ) await ctx.engine("setting", { key, value });
    });
    const [one] = await script(PLACE, { actorId, tokens: [{ x: spot.x, y: spot.y, elevation: 0, name: "Stack one", displayName: 30 }] });
    placed.push(one.id);
    await script(PROBE);
    const press = (args={}) => script(PRESS, { point: spot.center, ...args });
    const names = r => JSON.stringify(r.portraits.map(p => `${p.kind}:${p.label}${p.pressed ? "*" : ""}`));
    const lone = (r, what) => ctx.expect(r.menu && !r.portraits.length && (r.name === null) && r.about?.startsWith(one.id), `${what}: the creature's menu as alone (${names(r)}, ${r.about})`);

    // 1. A creature over a declared chest.
    let r = await press();
    lone(r, "no neighbour listens");
    await script(NEIGHBOUR, { square: spot, give: "chest" });
    r = await press({ hold: [mage.id] });
    ctx.expect(names(r) === '["token:Stack one*","declared:Probe chest"]', `the creature and the chest (${names(r)})`);
    ctx.expect(r.portraits[1]?.img === "icons/svg/chest.svg", `the chest's own image (${r.portraits[1]?.img})`);
    let s = await script(STATE);
    ctx.expect(s.seen.length && s.seen.every(c => (c.token === mage.id) && c.inside), `the hook got the Wizard and the point (${JSON.stringify(s.seen[0])})`);
    await script(PICK, { pick: 1 });
    s = await script(STATE);
    ctx.expect((JSON.stringify(s.labels) === '["Probe: open"]') && (s.name === "Probe chest") && (s.controlled.join() === mage.id), `chosen: its entries alone, its name, the Wizard still in hand (${JSON.stringify([s.labels, s.name, s.controlled])})`);
    ctx.expect((s.frame?.about === "das-probe.chest") && (s.frame.x === spot.x) && (s.frame.y === spot.y), `the frame is on the bounds it gave (${JSON.stringify(s.frame)})`);
    s = await script(STATE, { choose: "Probe: open" });
    ctx.expect((s.ran === 1) && !s.menu && !s.frame, `its entry runs once, the menu and the frame go (${JSON.stringify([s.ran, s.menu, s.frame])})`);

    // 2. Declarations that cannot be shown.
    await script(GIVE, { give: "bad" });
    lone(await press(), "malformed, empty or failing declarations");

    // 5. Taken back while the menu is open.
    await script(GIVE, { give: "chest" });
    await press();
    await script(PICK, { pick: 1 });
    await script(GIVE, { give: null });
    await pause(800);
    s = await script(STATE);
    ctx.expect(s.menu && !s.frame, `taken back while the menu is open: no frame (${JSON.stringify(s.frame)})`);

    // 6. A player.
    const paused = await script("const was = game.paused; if ( was ) game.togglePause(false, { broadcast: true }); return was;");
    if ( paused ) ctx.restore(() => script("game.togglePause(true, { broadcast: true }); return true;"));
    const set = await player(`if ( canvas.scene?.id !== A.scene ) { await game.scenes.get(A.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
      const before = {};
      for ( const [key, value] of [["menuPortraits", true], ["stackUnfold", false], ["actorMenuGesture", "right"]] ) {
        before[key] = game.settings.get("dnd5e-combat", key); await game.settings.set("dnd5e-combat", key, value);
      }
      return before;`, { scene: sceneId });
    ctx.restorePlayer(`document.querySelector(".dnd5e-combat-menu")?.remove(); canvas.tokens.releaseAll();
      if ( window.dasNeighbour ) Hooks.off("dnd5e-combat.pointTargets", window.dasNeighbour.id); delete window.dasNeighbour;
      window.dasStackHooks?.forEach(([name, id]) => Hooks.off(name, id)); delete window.dasStackHooks;
      for ( const [key, value] of Object.entries(args.before) ) await game.settings.set("dnd5e-combat", key, value); return true;`, { before: set });
    await player(PROBE);
    await player(NEIGHBOUR, { square: spot, give: null });
    r = await player(PRESS, { point: spot.center, hold: [mage.id] });
    s = await player(STATE);
    ctx.expect(!r.gm && s.seen.length, `a player's client asks the probe too (${s.seen.length})`);
    lone(r, "a player, the probe keeps the chest from them");
    await player(GIVE, { give: "chest" });
    r = await player(PRESS, { point: spot.center, hold: [mage.id] });
    ctx.expect(names(r) === '["token:Stack one*","declared:Probe chest"]', `declared to them: two portraits (${names(r)})`);

    // 3. The chest alone on its square.
    await script(`await canvas.scene.deleteEmbeddedDocuments("Token", [A.id]); return true;`, { id: one.id });
    await script(GIVE, { give: "chest" });
    r = await press({ hold: [mage.id] });
    s = await script(STATE);
    ctx.expect(r.menu && !r.portraits.length && !r.labels.includes("Probe: open") && !s.seen.length, `the chest alone on its square: the square's menu as before (${JSON.stringify([r.labels, s.seen.length])})`);

    // 4. One's own token, nothing to offer, over the chest.
    const own = await script(`const t = canvas.tokens.get(A.id); return { x: t.document.x, y: t.document.y, center: { x: t.center.x, y: t.center.y } };`, { id: mage.id });
    await script(REMOVE);
    await script(NEIGHBOUR, { square: { x: own.x, y: own.y, size: spot.size }, give: "chest" });
    await script(PROBE, { quiet: mage.id });
    r = await press({ point: own.center, hold: [mage.id] });
    ctx.expect(r.taken && (r.hover === mage.id) && r.labels.includes("Probe: open"), `one's own token with no entry over the chest: the chest's menu (${JSON.stringify([r.taken, r.labels])})`);
  }
};
