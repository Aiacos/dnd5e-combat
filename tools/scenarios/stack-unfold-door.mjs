/**
 * Setting `stackUnfold` (on by default) — the dynamic stack and a door (ui/stack-unfold-things.mjs): a creature standing
 * against a door, the door's icon half on its square, the door on the Wizard's side of it: who opens a door walks to its own side. Played on the
 * GM's client and on a real player's (« claude player », the Wizard in hand); real pointer events. The door stops movement only: the
 * Wizard keeps the creature in sight. A page run stays well under the connector's time for one command: a wait is its own run.
 *  1. the pointer rests on the door's icon, over the creature: the pile unfolds with a chip for the door under the creature's; the
 *     door is the one picked, as Foundry has it under the pointer, and it is named;
 *  2. the pointer on the creature's chip picks the creature;
 *  3. the pointer on the door's chip, away from its icon: a left click opens the door at once, as « Open » of its menu would (the
 *     character in hand goes to it first) — no menu, nothing selected; the door open, the pile folds;
 *  4. a right click there, the hand shaking, opens the door's menu: the door does not move, the pile waits under the menu;
 *  5. opposite: the door locked — the same left click opens neither the door nor a menu (the handle resists);
 *  5b. the GM with no token in hand: that left click swings the door as the core's click on its icon does — no menu, nobody walks;
 *  6. a left click on the icon itself, the door picked: the click stays what it was without the pile — no menu of the chip;
 *  7. the door opens while the pile is unfolded: the pile folds (its chip would lie);
 *  8. in an aim nothing unfolds there: a door cannot be aimed at, and one creature is no pile;
 *  9. opposite: the setting off — nothing unfolds on the icon.
 * Restored: the placed token and door, the settings, the targets, the pause.
 */
import { pause, stage } from "../lib/aim-stack-page.mjs";

/** GM page: a closed door along one edge of the creature's square (`A.x`; the creature on `A.side`, -1 left, 1 right), movement only; a point of its icon that is on the creature. */
const DOOR = String.raw`
const [w] = await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [A.x, A.y - 30, A.x, A.y + 30], door: 1, ds: 0, sight: 0, light: 0, sound: 0 }]);
for ( let i = 0; (i < 40) && !canvas.walls.get(w.id)?.doorControl; i++ ) await new Promise(r => setTimeout(r, 100));
await new Promise(r => setTimeout(r, 500));
const control = canvas.walls.get(w.id)?.doorControl;
if ( !control ) return null;
const left = control.x + control.hitArea.x, edge = (A.side > 0) ? (left + control.hitArea.width) : left;
return { id: w.id, uuid: w.uuid, edge, icon: { x: A.x + ((edge - A.x) / 2), y: A.y } };`;

/** Page side, after the aim pile's tools: `A.steps` (`[op, a, b]`), what the named steps saw. */
const PAGE = String.raw`
const unfold = await import("/modules/dnd5e-combat/scripts/ui/stack-unfold.mjs");
const menus = await import("/modules/dnd5e-combat/scripts/ui/pointer-menu.mjs");
const round = n => Math.round(n * 100) / 100;
const label = id => ((id === A.door.uuid) ? "door" : named(id));
const now = () => { const u = unfold.unfoldedNow(); return u ? { chips: u.ids.map(label), picked: label(u.picked), things: u.things.map(label), inside: u.inside,
  open: round(u.open), label: u.label, pinned: u.pinned, slots: u.slots, drawn: u.real.map(r => r.drawn).join() } : null; };
const shakyClick = async (p, button=0) => {
  const at = client(p), end = { x: at.x + 2, y: at.y + 1 }, held = (button === 2) ? 2 : 1;
  view.dispatchEvent(mk("pointerdown", at, { button, buttons: held }));
  await pause(30);
  view.dispatchEvent(mk("pointermove", end, { buttons: held }));
  await pause(30);
  view.dispatchEvent(mk("pointerup", end, { button, buttons: 0 }));
  await pause(700);
};
const moveTo = async p => { const at = client(p); view.dispatchEvent(mk("pointermove", at)); await pause(120); view.dispatchEvent(mk("pointermove", { x: at.x + 1, y: at.y })); await pause(280); };
const menuText = () => (menus.menu ? menus.menu.innerText.replace(/\s+/g, " ").trim().slice(0, 160) : null);
const out = { words: { door: game.i18n.localize("DND5ECOMBAT.Menu.Porte"), open: game.i18n.localize("DND5ECOMBAT.Menu.Ouvrir") } };
const was = { unfold: game.settings.get("dnd5e-combat", "stackUnfold") };
try {
  canvas.tokens.get(A.mage).control({ releaseOthers: true });
  for ( const [op, a, b] of A.steps ) {
    if ( op === "rest" ) { uses.length = 0; await hoverAt(A.point); await pause(350); }
    else if ( op === "aim" ) { out.opened = await aimAt("attack", A.point); await pause(350); }
    else if ( op === "move" ) await moveTo(a);
    else if ( op === "see" ) out[a] = { ...snap(), stack: now(), hand: canvas.tokens.controlled.map(t => t.document.name).sort(), menu: menuText(), used: uses.length,
      door: canvas.walls.hover?.id ?? null, state: canvas.scene.walls.get(A.door.id)?.ds ?? null };
    else if ( op === "click" ) await clickAt(a, b ?? 0);
    else if ( op === "release" ) { canvas.tokens.releaseAll(); await pause(200); }
    else if ( op === "shaky" ) await shakyClick(a, b ?? 0);
    else if ( op === "away" ) { view.dispatchEvent(mk("pointermove", { x: 5, y: 5 })); await pause(900); }
    else if ( op === "escape" ) await press("Escape");
    else if ( op === "close" ) await closeAim(A.point);
    else if ( op === "wait" ) await pause(a);
    else if ( op === "untilState" ) { for ( let n = 0; (n < (b / 200)) && (canvas.scene.walls.get(A.door.id)?.ds !== a); n++ ) await pause(200); await pause(500); }
    else if ( op === "swing" ) { await canvas.scene.walls.get(A.door.id).update({ ds: 1 }); await pause(400); }
    else if ( op === "untilDoor" ) { await new Promise(done => { Hooks.once("updateWall", () => done()); setTimeout(done, 12000); }); await pause(400); }
    else if ( op === "set" ) { await game.settings.set("dnd5e-combat", a, b); await pause(200); }
  }
}
finally {
  if ( game.settings.get("dnd5e-combat", "stackUnfold") !== was.unfold ) await game.settings.set("dnd5e-combat", "stackUnfold", was.unfold);
  document.querySelector(".dnd5e-combat-menu")?.remove();
}
return out;`;

export default {
  name: "the dynamic stack: a door whose icon lies on a creature gets its chip, a left click on the chip opens the door, a right click its menu, GM and player",
  players: true,

  async run(ctx) {
    const s = await stage(ctx, { tokens: [{ name: "Guard", i: 1, j: 1, ac: 15, disposition: -1 }] });
    if ( !s ) return;
    if ( !ctx.expect(!!s.items.attack, `the Wizard has a ranged attack (${s.items.attack?.name ?? "none"})`) ) return;
    // The door between the creature and the Wizard: the square the Wizard walks to, on its side of the door, is free.
    const guard = s.cell(1, 1), side = (s.mage.x > guard.x) ? -1 : 1;
    const door = await s.script(DOOR, { x: guard.x - (side * s.at.size / 2), y: guard.y, side });
    if ( !ctx.expect(!!door, "the door is placed and has its icon") ) return;
    const state = (ds, wait) => s.script(`const w = canvas.scene.walls.get(A.id); if ( w && (w.ds !== A.ds) ) await w.update({ ds: A.ds }); await new Promise(r => setTimeout(r, A.wait)); return true;`, { id: door.id, ds, wait });
    const shut = wait => state(0, wait);
    ctx.restore(() => s.script(`if ( canvas.scene.walls.get(A.id) ) await canvas.scene.deleteEmbeddedDocuments("Wall", [A.id]); await new Promise(r => setTimeout(r, 600)); return true;`, { id: door.id }));
    const on = [["set", "stackUnfold", true]];

    for ( const [who, play] of s.sides ) {
      const run = steps => play(PAGE, { point: door.icon, door, steps });
      const a = await run([...on, ["rest"], ["see", "open"]]);
      const pile = a.open.stack;
      if ( !ctx.expect(!!pile && (pile.chips.join() === "door,Guard"), `${who}: the pointer on the door's icon, over the creature — the pile unfolds with the door's chip under the creature's (${JSON.stringify(pile?.chips ?? null)}; Foundry's door: ${a.open.door === door.id})`) ) { await s.back(); continue; }
      ctx.expect((a.open.door === door.id) && (pile.picked === "door") && (pile.label === a.words.door), `${who}: the door is the one picked, as Foundry has it under the pointer, and it is named (${pile.picked}; « ${pile.label} »)`);
      // The door's chip stands on the creature's centre; its icon stays on the edge of the square.
      const [low, high] = pile.slots, chip = { x: low.x + (side * s.at.size * 0.3), y: low.y + 10 };
      if ( !ctx.expect(((chip.x - door.edge) * side) > 4, `the trial point of the door's chip is off its icon (${Math.round(chip.x)}, the icon ends at ${Math.round(door.edge)})`) ) { await s.back(); continue; }

      const b = await run([...on, ["rest"], ["move", high], ["see", "guard"], ["move", chip], ["see", "chip"], ["click", chip], ["see", "clicked"]]);
      Object.assign(b, await run([["untilState", 1, 9000], ["see", "opened"], ["away"]]));
      ctx.expect(b.guard.stack?.picked === "Guard", `${who}: the pointer on the creature's chip picks the creature (${b.guard.stack?.picked})`);
      ctx.expect((b.chip.stack?.picked === "door") && (b.chip.door === null), `${who}: the pointer on the door's chip, away from its icon, picks the door (${b.chip.stack?.picked}; Foundry's door: ${b.chip.door})`);
      ctx.expect((b.clicked.menu === null) && (b.opened.menu === null) && (b.opened.state === 1), `${who}: a left click there opens the door at once, with no menu (menu « ${b.opened.menu} »; door state ${b.opened.state})`);
      ctx.expect((b.opened.hand.join() === "Magicien") && !b.opened.used && (b.opened.stack === null), `${who}: the character in hand went to open it, nothing else is selected or used, and the door open, the pile folds (in hand ${b.opened.hand.join(", ")}; pile ${JSON.stringify(b.opened.stack?.chips ?? null)})`);
      await shut(600);
      await s.back();

      const c = await run([...on, ["rest"], ["move", chip], ["shaky", chip, 2], ["see", "menu"], ["escape"], ["away"], ["see", "folded"]]);
      ctx.expect((c.menu.menu ?? "").startsWith(a.words.door) && c.menu.menu.includes(a.words.open), `${who}: a right click on the door's chip, the hand shaking, opens the door's menu (« ${c.menu.menu} »)`);
      ctx.expect((c.menu.state === 0) && (c.menu.hand.join() === "Magicien") && !c.menu.used && !!c.menu.stack?.pinned, `${who}: the door does not move, nothing is selected, the pile waits under the menu (door state ${c.menu.state}; in hand ${c.menu.hand.join(", ")}; pinned ${c.menu.stack?.pinned})`);
      ctx.expect(c.folded.stack === null, `${who}: the menu closed and the pointer away, the pile folds`);
      await s.back();

      await state(2, 600);
      const l = await run([...on, ["rest"], ["move", chip], ["see", "chip"], ["click", chip]]);
      Object.assign(l, await run([["wait", 6000], ["see", "after"], ["away"]]));
      ctx.expect((l.chip.stack?.picked === "door") && (l.after.menu === null) && (l.after.state === 2), `${who}: opposite — the door locked: the same left click opens neither the door nor a menu (picked ${l.chip.stack?.picked}; menu « ${l.after.menu} »; door state ${l.after.state})`);
      await shut(600);
      await s.back();

      if ( who === "GM" ) {
        const h = await run([...on, ["release"], ["rest"], ["move", chip], ["see", "chip"], ["click", chip], ["wait", 800], ["see", "after"], ["away"]]);
        ctx.expect((h.chip.stack?.picked === "door") && !h.chip.hand.length, `GM, no token in hand: the pile unfolds there too and the door's chip is picked (${h.chip.stack?.picked ?? null}; in hand ${h.chip.hand.join(", ") || "nobody"})`);
        ctx.expect((h.after.state === 1) && (h.after.menu === null) && !h.after.hand.length, `GM, no token in hand: a left click on the chip swings the door as the core's click on its icon does, with no menu (door state ${h.after.state}; menu « ${h.after.menu} »)`);
        await shut(600);
        await s.back();
      }

      const d = await run([...on, ["rest"], ["see", "before"], ["click", door.icon], ["wait", 1500], ["see", "after"], ["away"]]);
      ctx.expect((d.before.stack?.picked === "door") && (d.after.menu === null), `${who}: a left click on the icon itself, the door picked, stays the click it was without the pile: no menu of the chip (menu « ${d.after.menu} »; door state ${d.after.state}; pile ${JSON.stringify(d.after.stack?.chips ?? null)})`);
      await shut(600);
      await s.back();

      // The GM opens the door from its own page; for the player, the GM opens it while the player's page waits for the news.
      let e;
      if ( who === "GM" ) e = await run([...on, ["rest"], ["see", "open"], ["swing"], ["see", "after"], ["away"]]);
      else {
        const swing = pause(5000).then(() => s.script(`await canvas.scene.walls.get(A.id).update({ ds: 1 }); return true;`, { id: door.id }));
        e = await run([...on, ["rest"], ["see", "open"], ["untilDoor"], ["see", "after"], ["away"]]);
        await swing;
      }
      ctx.expect(!!e.open.stack && (e.after.state === 1) && (e.after.stack === null), `${who}: the door opens while the pile is unfolded — the pile folds (before ${JSON.stringify(e.open.stack?.chips ?? null)}; door state ${e.after.state}; after ${JSON.stringify(e.after.stack?.chips ?? null)})`);
      await shut(600);
      await s.back();

      const f = await run([...on, ["aim"], ["rest"], ["see", "aim"], ["close"]]);
      ctx.expect(f.opened && (f.aim.stack === null), `${who}: in an aim nothing unfolds there: a door cannot be aimed at, and one creature is no pile (${JSON.stringify(f.aim.stack?.chips ?? null)})`);
      await s.back();

      const g = await run([["set", "stackUnfold", false], ["rest"], ["see", "off"], ["away"]]);
      ctx.expect((g.off.stack === null) && (g.off.door === door.id), `${who}: opposite — the setting off: nothing unfolds on the icon (${JSON.stringify(g.off.stack?.chips ?? null)})`);
      await s.back();
    }
  }
};
