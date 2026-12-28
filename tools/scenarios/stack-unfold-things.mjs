/**
 * Setting `stackUnfold` (on by default) — the dynamic stack and what is neither a token nor a door (ui/stack-unfold-things.mjs):
 * a creature standing on a chest and a trap that a neighbour module declares there (hook `pointTargets`, spec MNU-130). A probe plays
 * the neighbour, on the GM's client and on a real player's (« claude player », the Wizard in hand); real pointer events.
 *  1. the pointer rests on the creature: the pile unfolds with a chip for the trap, one for the chest, the creature on top and picked;
 *     the real token is not drawn meanwhile;
 *  2. the pointer on the chest's chip picks it and names it; the engine previews nothing there, whatever Foundry hovers;
 *  3. the neighbour marks the chest's entry as its own left click (`primary`): a left click on the chest's chip runs it at once, no
 *     menu; nothing is selected nor attacked; a right click there opens the chest's menu, the neighbour's entries alone; the pile
 *     waits under the menu; the entry runs from the menu too;
 *  4. a right click on the trap's chip, the hand shaking, opens the trap's menu; the trap has no such entry: a left click opens its
 *     menu too, and runs nothing;
 *  5. the neighbour takes the chest back while the pile is unfolded: a click on its chip at that instant opens nothing and runs nothing; the
 *     pointer still, the chip goes by itself (STK-98);
 *  6. in an aim nothing unfolds there: a thing cannot be aimed at, and one creature is no pile;
 *  7. opposite: the neighbour declares nothing — one creature, no pile;
 *  8. the neighbour declares an area there (`area`: a trap's zone of effect): it has no chip — alone with the creature, no pile; with
 *     the chest, the chest's chip alone; opposite, the pile off: the menu of the creature keeps its portrait.
 * Restored: the placed token, the settings, the probes, the targets, the pause.
 */
import { stage } from "../lib/aim-stack-page.mjs";

/** Page side, after the aim pile's tools: `A.steps` (`[op, a, b]`), what the named steps saw. `A.square`: where the probe declares. */
const PAGE = String.raw`
const unfold = await import("/modules/dnd5e-combat/scripts/ui/stack-unfold.mjs");
const menus = await import("/modules/dnd5e-combat/scripts/ui/pointer-menu.mjs");
const HOOK = "dnd5e-combat.pointTargets";
if ( !window.dasUnfoldProbe ) {
  const probe = window.dasUnfoldProbe = { give: [], ran: [], asked: 0 };
  const thing = (key, name, look, primary=false, area=false) => ({ id: "das-probe." + key, name, ...look, ...(area ? { area: true } : {}), bounds: { x: A.square.x, y: A.square.y, width: A.square.size, height: A.square.size },
    entries: () => [{ icon: "fa-solid fa-gear", label: "Probe: set up the " + key, run: () => { probe.ran.push(key + " set up"); } },
      { icon: "fa-solid fa-hand", label: "Probe: use the " + key, ...(primary ? { primary: true } : {}), run: () => { probe.ran.push(key); } }] });
  const things = { chest: thing("chest", "Probe chest", { img: "icons/svg/chest.svg" }, true), trap: thing("trap", "Probe trap", { icon: "fa-solid fa-skull-crossbones" }),
    zone: thing("zone", "Probe zone", { icon: "fa-solid fa-burst" }, false, true) };
  probe.id = Hooks.on(HOOK, (targets, { point }) => {
    probe.asked++;
    const { x, y, size } = A.square;
    if ( (point.x < x) || (point.x >= x + size) || (point.y < y) || (point.y >= y + size) ) return;
    for ( const key of probe.give ) targets.push(things[key]);
  });
}
const probe = window.dasUnfoldProbe;
const round = n => Math.round(n * 100) / 100;
const label = id => ({ "das-probe.chest": "chest", "das-probe.trap": "trap" }[id] ?? named(id));
const now = () => { const u = unfold.unfoldedNow(); return u ? { chips: u.ids.map(label), names: u.names, picked: label(u.picked), things: u.things.map(label), inside: u.inside,
  open: round(u.open), label: u.label, pinned: u.pinned, ring: u.ring, slots: u.slots, drawn: u.real.map(r => r.drawn).join() } : null; };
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
const out = {};
const was = { unfold: game.settings.get("dnd5e-combat", "stackUnfold"), click: game.settings.get("dnd5e-combat", "clickToAttack"), portraits: game.settings.get("dnd5e-combat", "menuPortraits") };
try {
  canvas.tokens.get(A.mage).control({ releaseOthers: true });
  for ( const [op, a, b] of A.steps ) {
    if ( op === "give" ) { probe.give = a; probe.ran.length = 0; }
    else if ( op === "rest" ) { uses.length = 0; await hoverAt(A.point); await pause(350); }
    else if ( op === "aim" ) { out.opened = await aimAt("attack", A.point); await pause(350); }
    else if ( op === "move" ) await moveTo(a);
    else if ( op === "wait" ) await pause(a);
    else if ( op === "see" ) out[a] = { ...snap(), stack: now(), hand: canvas.tokens.controlled.map(t => t.document.name).sort(), menu: menuText(), ran: [...probe.ran], used: uses.length,
      portraits: [...document.querySelectorAll(".dnd5e-combat-menu-portraits button")].map(el => el.getAttribute("aria-label") ?? el.title ?? "").join(" | ") };
    else if ( op === "click" ) await clickAt(a, b ?? 0);
    else if ( op === "shaky" ) await shakyClick(a, b ?? 0);
    else if ( op === "entry" ) { [...document.querySelectorAll(".dnd5e-combat-menu > button")].find(el => el.textContent.trim() === a)?.click(); await pause(500); }
    else if ( op === "away" ) { view.dispatchEvent(mk("pointermove", { x: 5, y: 5 })); await pause(900); }
    else if ( op === "escape" ) await press("Escape");
    else if ( op === "close" ) await closeAim(A.point);
    else if ( op === "set" ) { await game.settings.set("dnd5e-combat", a, b); await pause(200); }
  }
}
finally {
  if ( game.settings.get("dnd5e-combat", "stackUnfold") !== was.unfold ) await game.settings.set("dnd5e-combat", "stackUnfold", was.unfold);
  if ( game.settings.get("dnd5e-combat", "clickToAttack") !== was.click ) await game.settings.set("dnd5e-combat", "clickToAttack", was.click);
  if ( game.settings.get("dnd5e-combat", "menuPortraits") !== was.portraits ) await game.settings.set("dnd5e-combat", "menuPortraits", was.portraits);
  document.querySelector(".dnd5e-combat-menu")?.remove();
}
return out;`;
const UNPROBE = `if ( window.dasUnfoldProbe ) Hooks.off("dnd5e-combat.pointTargets", window.dasUnfoldProbe.id); delete window.dasUnfoldProbe; return true;`;

export default {
  name: "the dynamic stack: a chest and a trap a neighbour declares under a creature get their chips, a click opens their menu, GM and player",
  players: true,

  async run(ctx) {
    const s = await stage(ctx, { tokens: [{ name: "Guard", j: 1, ac: 15, disposition: -1 }] });
    if ( !s ) return;
    if ( !ctx.expect(!!s.items.attack, `the Wizard has a ranged attack (${s.items.attack?.name ?? "none"})`) ) return;
    ctx.restore(() => s.script(UNPROBE));
    ctx.restorePlayer(UNPROBE, {});
    const point = s.cell(0, 1);
    const square = { x: s.at.x, y: s.at.y + s.at.size, size: s.at.size };
    const on = [["set", "stackUnfold", true], ["set", "clickToAttack", "always"], ["give", ["chest", "trap"]]];

    for ( const [who, play] of s.sides ) {
      const run = steps => play(PAGE, { point, square, steps });
      const a = await run([...on, ["rest"], ["see", "open"]]);
      const pile = a.open.stack;
      if ( !ctx.expect(!!pile && (pile.chips.join() === "trap,chest,Guard"), `${who}: the pile unfolds with a chip for the trap, one for the chest, the creature on top (${JSON.stringify(pile?.chips ?? null)})`) ) { await s.back(); continue; }
      ctx.expect((pile.picked === "Guard") && (pile.things.join() === "trap,chest") && (pile.drawn === "false"), `${who}: the creature is picked, and its real token is not drawn meanwhile (${pile.picked}; things ${pile.things.join()}; drawn ${pile.drawn})`);
      // The pile opened under this very point with the top chip picked: it keeps it until the pointer has really moved.
      const [low, chestAt] = pile.slots, trapAt = { x: low.x, y: low.y + 10 };

      const b = await run([...on, ["rest"], ["move", chestAt], ["see", "chest"], ["click", chestAt], ["see", "direct"], ["click", chestAt, 2], ["see", "menu"], ["entry", "Probe: use the chest"], ["see", "ran"], ["away"], ["see", "folded"]]);
      ctx.expect((b.chest.stack?.picked === "chest") && (b.chest.stack.label === "Probe chest") && (b.chest.stack.ring === 0xffffff), `${who}: the pointer on the chest's chip picks it and names it (${b.chest.stack?.picked}; « ${b.chest.stack?.label} »; ring ${b.chest.stack?.ring})`);
      ctx.expect((b.chest.hover === "Guard") && (b.chest.badge === null), `${who}: Foundry still has the creature under the pointer, the engine previews nothing on a chest (Foundry: ${b.chest.hover}; badge « ${b.chest.badge} », on the creature « ${a.open.badge} »)`);
      ctx.expect((b.direct.menu === null) && (b.direct.ran.join() === "chest"), `${who}: a left click on it runs at once the entry the neighbour marks as the chest's own click, the second of its menu — no menu (menu « ${b.direct.menu} »; ran ${b.direct.ran.join()})`);
      ctx.expect((b.direct.hand.join() === "Magicien") && !b.direct.used && !b.direct.targets.length && (b.direct.stack?.picked === "chest"), `${who}: nothing is selected nor attacked by that click, the pile stays as it is (in hand ${b.direct.hand.join(", ")}; uses ${b.direct.used}; picked ${b.direct.stack?.picked})`);
      ctx.expect(/^Probe chest\b/.test(b.menu.menu ?? "") && /Probe: use the chest/.test(b.menu.menu) && !/Guard/.test(b.menu.menu.replace("Probe chest", "")), `${who}: a right click on it opens the chest's menu (« ${b.menu.menu} »)`);
      ctx.expect(!!b.menu.stack?.pinned && (b.menu.stack.picked === "chest"), `${who}: the pile waits under the menu, the chest picked (${JSON.stringify(b.menu.stack && { pinned: b.menu.stack.pinned, picked: b.menu.stack.picked })})`);
      ctx.expect(b.ran.ran.join() === "chest,chest", `${who}: the entry runs from the menu too, once (${b.ran.ran.join()})`);
      ctx.expect(b.folded.stack === null, `${who}: the pointer away, the pile folds`);
      await s.back();

      const c = await run([...on, ["rest"], ["move", trapAt], ["see", "trap"], ["shaky", trapAt, 2], ["see", "menu"], ["escape"], ["click", trapAt], ["see", "left"], ["escape"]]);
      ctx.expect((c.trap.stack?.picked === "trap") && (c.trap.stack.label === "Probe trap"), `${who}: the pointer on the trap's chip picks it (${c.trap.stack?.picked}; « ${c.trap.stack?.label} »)`);
      ctx.expect(/^Probe trap\b/.test(c.menu.menu ?? "") && /Probe: use the trap/.test(c.menu.menu), `${who}: a right click on it, the hand shaking, opens the trap's menu (« ${c.menu.menu} »)`);
      ctx.expect(/^Probe trap\b/.test(c.left.menu ?? "") && !c.left.ran.length, `${who}: the trap has no entry of its own for the left click — that click opens its menu and runs nothing (« ${c.left.menu} »; ran ${c.left.ran.join()})`);
      await s.back();

      const d = await run([...on, ["rest"], ["move", chestAt], ["give", ["trap"]], ["click", chestAt], ["see", "gone"], ["away"]]);
      ctx.expect((d.gone.menu === null) && !d.gone.ran.length && (d.gone.hand.join() === "Magicien") && !d.gone.used, `${who}: the neighbour took the chest back — a click on its chip opens nothing and does nothing else (menu « ${d.gone.menu} »; in hand ${d.gone.hand.join(", ")})`);
      await s.back();
      const d2 = await run([...on, ["rest"], ["see", "open"], ["give", ["trap"]], ["wait", 500], ["see", "gone"], ["away"]]);
      ctx.expect((d2.open.stack?.chips.join() === "trap,chest,Guard") && (d2.gone.stack === null), `${who}: the neighbour took the chest back, the pointer still — its chip does not stay (${JSON.stringify(d2.gone.stack?.chips ?? null)})`);
      await s.back();

      const e = await run([...on, ["aim"], ["rest"], ["see", "aim"], ["close"]]);
      ctx.expect(e.opened && (e.aim.stack === null), `${who}: in an aim nothing unfolds there: a thing cannot be aimed at, and one creature is no pile (${JSON.stringify(e.aim.stack?.chips ?? null)})`);
      await s.back();

      const f = await run([["set", "stackUnfold", true], ["give", []], ["rest"], ["see", "alone"], ["away"]]);
      ctx.expect(f.alone.stack === null, `${who}: opposite — the neighbour declares nothing: one creature, no pile (${JSON.stringify(f.alone.stack?.chips ?? null)})`);
      await s.back();

      const g = await run([["set", "stackUnfold", true], ["give", ["zone"]], ["rest"], ["see", "zone"], ["away"], ["give", ["chest", "zone"]], ["rest"], ["see", "both"], ["away"]]);
      ctx.expect(g.zone.stack === null, `${who}: an area the neighbour declares there (a trap's zone of effect) has no chip — alone with the creature, no pile (${JSON.stringify(g.zone.stack?.chips ?? null)})`);
      ctx.expect(g.both.stack?.chips.join() === "chest,Guard", `${who}: with the chest there too, the chest's chip alone under the creature's (${JSON.stringify(g.both.stack?.chips ?? null)})`);
      await s.back();
      const h = await run([["set", "stackUnfold", false], ["set", "menuPortraits", true], ["give", ["zone"]], ["rest"], ["click", point, 2], ["see", "menu"], ["escape"], ["away"]]);
      ctx.expect(/Probe zone/.test(h.menu.portraits) && (h.menu.portraits.split(" | ").length === 2), `${who}: opposite — the pile off, the menu of the creature keeps the area's portrait beside the creature's (« ${h.menu.portraits} »)`);
      await s.back();
    }
  }
};
