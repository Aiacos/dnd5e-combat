/**
 * Setting `stackUnfold` (on by default) — the dynamic stack and an object the engine does not pilot (spec STACK.md STK-90 to STK-98): a
 * trap token (a world NPC of creature type « Trap », « secret », locked) under a character. On the GM's client and on a real player's
 * (« claude player », the Wizard in hand); real pointer and key events. The trap is drawn above the creatures by its sort, the worst case:
 * Foundry has it under the pointer.
 *  1. the trap hidden, two creatures on it. Player: a pile of the two creatures, nothing of the trap — no chip, no count, no gap in the
 *     column, and with the setting off no Tab stop. GM: its chip at the bottom, faded, never the one picked on opening; a right click on
 *     that chip opens the trap's menu and a left click selects it, though the token is locked;
 *  2. the trap shown and still « secret »: no chip for the player; shown and no longer secret: a plain chip at the bottom on both clients,
 *     and the player's click on it attacks nothing; in an aim, the pile is the two creatures alone, on both clients;
 *  3. one creature left on the trap: it is picked on opening although Foundry has the trap there; in an aim nothing unfolds and the click
 *     takes the creature; the target key takes the creature;
 *  4. the trap 2×2: the column stands on the creature, not on the trap's centre; the pointer on the trap alone: no pile, the target key
 *     targets nothing;
 *  5. hidden again while the pile is unfolded: its chip goes at once, for good on the player's client;
 *  6. GM, a real selection rectangle over both: the locked trap is left out; opposite, unlocked, it is taken.
 * Restored: the placed tokens, the world actor, the settings, the targets, the selection, the pause.
 */
import { stage, pause } from "../lib/aim-stack-page.mjs";

const PAGE = String.raw`
const unfold = await import("/modules/dnd5e-combat/scripts/ui/stack-unfold.mjs");
const menus = await import("/modules/dnd5e-combat/scripts/ui/pointer-menu.mjs");
const now = () => { const u = unfold.unfoldedNow(); return u ? { names: u.names, picked: named(u.picked), objects: u.objects.map(named), alphas: u.alphas, label: u.label, slots: u.slots } : null; };
const moveTo = async p => { const at = client(p); view.dispatchEvent(mk("pointermove", at)); await pause(120); view.dispatchEvent(mk("pointermove", { x: at.x + 1, y: at.y })); await pause(280); };
const rectangle = async (from, to) => {
  const a = client(from), b = client(to), steps = 6;
  view.dispatchEvent(mk("pointermove", a));
  await pause(60);
  view.dispatchEvent(mk("pointerdown", a, { button: 0, buttons: 1 }));
  for ( let i = 1; i <= steps; i++ ) { await pause(50); view.dispatchEvent(mk("pointermove", { x: a.x + ((b.x - a.x) * i / steps), y: a.y + ((b.y - a.y) * i / steps) }, { buttons: 1 })); }
  await pause(60);
  const drawn = !!canvas.controls.select.active;
  view.dispatchEvent(mk("pointerup", b, { button: 0, buttons: 0 }));
  await pause(300);
  return drawn;
};
const out = {};
const was = { unfold: game.settings.get("dnd5e-combat", "stackUnfold"), click: game.settings.get("dnd5e-combat", "clickToAttack") };
try {
  for ( const [op, a, b] of A.steps ) {
    if ( op === "rest" ) { uses.length = 0; await hoverAt(a ?? A.point); await pause(350); }
    else if ( op === "aim" ) { out.opened = await aimAt("attack", A.point); await pause(350); }
    else if ( op === "move" ) await moveTo(a);
    else if ( op === "see" ) out[a] = { ...snap(), stack: now(), hand: canvas.tokens.controlled.map(t => t.document.name).sort(), used: uses.length, trapSeen: !!canvas.tokens.get(A.trap)?.visible,
      menu: menus.menu ? menus.menu.innerText.replace(/\s+/g, " ").trim().slice(0, 160) : null };
    else if ( op === "click" ) await clickAt(a, b ?? 0);
    else if ( op === "used" ) { for ( let i = 0; (i < 14) && !uses.length; i++ ) await pause(250); out[a] = uses[0] ?? null; }
    else if ( op === "target" ) { clearTargets(); out[a] = await press("t", { code: "KeyT" }); }
    else if ( op === "tab" ) out[a] = await press("Tab");
    else if ( op === "without" ) { for ( let i = 0; (i < 80) && now()?.names.includes(a); i++ ) await pause(100); }
    else if ( op === "update" ) { await canvas.scene.updateEmbeddedDocuments("Token", [{ _id: A.trap, ...a }], { animate: false }); await pause(b ?? 300); }
    else if ( op === "rectangle" ) out.drawn = await rectangle(a, b);
    else if ( op === "away" ) { view.dispatchEvent(mk("pointermove", { x: 5, y: 5 })); await pause(700); }
    else if ( op === "escape" ) await press("Escape");
    else if ( op === "close" ) await closeAim(A.point);
    else if ( op === "set" ) { await game.settings.set("dnd5e-combat", a, b); await pause(150); }
  }
}
finally {
  if ( game.settings.get("dnd5e-combat", "stackUnfold") !== was.unfold ) await game.settings.set("dnd5e-combat", "stackUnfold", was.unfold);
  if ( game.settings.get("dnd5e-combat", "clickToAttack") !== was.click ) await game.settings.set("dnd5e-combat", "clickToAttack", was.click);
  document.querySelector(".dnd5e-combat-menu")?.remove();
  clearTargets();
}
return out;`;

const TRAP = "Spikes";

export default {
  name: "the dynamic stack: a trap token under a character — the GM's faded bottom chip, nothing for the player while hidden, never aimed at, GM and player",
  players: true,

  async run(ctx) {
    const { before } = await ctx.engine("setting", { key: "hitChancePlayers", value: "full" });
    ctx.restore(() => ctx.engine("setting", { key: "hitChancePlayers", value: before }));
    const s = await stage(ctx, { tokens: [{ name: "Guard", j: 1, ac: 15 }, { name: "Flier", j: 1, elevation: 10, ac: 13 }] });
    if ( !s ) return;
    if ( !ctx.expect(!!s.items.attack, `the Wizard has a ranged attack (${s.items.attack?.name ?? "none"})`) ) return;
    const point = s.cell(0, 1), size = s.at.size;
    const made = await s.script(`
      const actor = await Actor.implementation.create({ name: A.name, type: "npc", system: { attributes: { hp: { value: 10, max: 10 } }, details: { type: { value: "custom", custom: "Trap" } } } });
      const data = (await actor.getTokenDocument({ x: A.x, y: A.y, hidden: true, locked: true, disposition: CONST.TOKEN_DISPOSITIONS.SECRET, displayName: 50, sort: 50, width: 1, height: 1 })).toObject();
      const [doc] = await canvas.scene.createEmbeddedDocuments("Token", [data]);
      return { actor: actor.id, trap: doc.id };`, { name: TRAP, x: s.at.x, y: s.at.y + size });
    ctx.restore(() => s.script(`// DAS · Loot & Trade gives a trap token its region and asks before it is deleted: its own option passes the question, the region goes here.
      const region = canvas.scene.regions.find(r => r.flags["darsh-loot"]?.trapToken === A.trap);
      if ( canvas.scene.tokens.has(A.trap) ) await canvas.scene.deleteEmbeddedDocuments("Token", [A.trap], { dloTrapDelete: true });
      if ( region && canvas.scene.regions.has(region.id) ) await canvas.scene.deleteEmbeddedDocuments("Region", [region.id], { dloTrapDelete: true });
       await game.actors.get(A.actor)?.delete(); return true;`, made));
    const set = (id, data) => s.script(`await canvas.scene.updateEmbeddedDocuments("Token", [{ _id: A.id, ...A.data }], { animate: false, teleport: true }); await new Promise(r => setTimeout(r, 900)); return true;`, { id, data });
    const trap = data => set(made.trap, data);
    const on = [["set", "stackUnfold", true]];
    const play = (run, steps) => run(PAGE, { point, trap: made.trap, steps });
    const [[, gm], [, player]] = s.sides;
    const chips = seen => seen?.stack?.names.join() ?? null;
    const onSpot = (slot, at) => (Math.abs(slot.x - at.x) < 1) && (Math.abs(slot.y - at.y) < 1);

    // The Armor Class the badge prints holds the cover's bonus (a creature of the scene stands in between): taken off before comparing. The trap's is 10.
    const ac = (badge, value) => { const shown = /(?:AC|CA) (\d+)/.exec(badge ?? ""); const cover = /\+(\d) (?:AC|CA)/.exec(badge ?? ""); return !!shown && ((Number(shown[1]) - Number(cover?.[1] ?? 0)) === value); };

    // 1. Hidden, locked, « secret ».
    let p = await play(player, [...on, ["rest"], ["see", "open"], ["away"], ["set", "stackUnfold", false], ["aim"], ["see", "aim"], ["close"]]);
    ctx.expect((chips(p.open) === "Guard,Flier") && !p.open.trapSeen && !p.open.stack.objects.length, `player, hidden trap: the pile is the two creatures, nothing of the trap (${chips(p.open)})`);
    ctx.expect(!!p.open.stack && onSpot(p.open.stack.slots[0], point), "player, hidden trap: the lowest creature stands on the square, no gap under it");
    ctx.expect((p.aim.pile.slice().sort().join() === "Flier,Guard") && /\/2\b/.test(p.aim.line ?? ""), `player, hidden trap, the setting off: Tab goes round the two creatures, the count says two (${p.aim.pile.join()}; « ${p.aim.line} »)`);
    await s.back();
    let g = await play(gm, [...on, ["rest"], ["see", "open"], ["away"]]);
    const pile = g.open.stack;
    if ( !ctx.expect(chips(g.open) === `${TRAP},Guard,Flier`, `GM, hidden trap: its chip is at the bottom (${chips(g.open)})`) ) return;
    ctx.expect((pile.alphas.join() === "0.5,1,1") && (pile.picked === "Flier"), `GM, hidden trap: its chip is faded, the others are not; the top creature is picked (${pile.alphas.join()}; ${pile.picked})`);
    const lowAt = { x: pile.slots[0].x, y: pile.slots[0].y + (size * 0.25) };
    g = await play(gm, [...on, ["rest"], ["move", lowAt], ["see", "low"], ["click", lowAt, 2], ["see", "menu"], ["escape"], ["click", lowAt], ["see", "clicked"], ["away"]]);
    ctx.expect((g.low.stack?.picked === TRAP) && g.low.stack.label?.startsWith(TRAP), `GM: the pointer on that chip picks the trap and names it (« ${g.low.stack?.label} »)`);
    ctx.expect(new RegExp(`^${TRAP}\\b`).test(g.menu.menu ?? ""), `GM: a right click on the chip of the locked trap opens its menu (« ${g.menu.menu} »)`);
    ctx.expect(g.clicked.hand.join() === TRAP, `GM: a left click on the chip selects the locked trap (${g.clicked.hand.join()})`);

    // 2. Shown.
    await trap({ hidden: false });
    p = await play(player, [...on, ["rest"], ["see", "open"], ["away"]]);
    ctx.expect(p.open.trapSeen && (chips(p.open) === "Guard,Flier"), `player, trap shown but « secret »: Foundry gives it no click, it has no chip (${chips(p.open)})`);
    await trap({ disposition: -1 });
    for ( const [who, run] of s.sides ) {
      const a = await play(run, [...on, ["set", "clickToAttack", "always"], ["rest"], ["see", "open"], ["move", lowAt], ["click", lowAt], ["see", "clicked"], ["away"]]);
      ctx.expect((chips(a.open) === `${TRAP},Guard,Flier`) && (a.open.stack.alphas.join() === "1,1,1") && (a.open.stack.picked === "Flier"), `${who}, trap shown: its chip is at the bottom, drawn as the others, not the picked one (${chips(a.open)}; ${a.open.stack?.picked})`);
      if ( who !== "GM" ) ctx.expect((a.clicked.stack?.picked === TRAP) && !a.clicked.used && !a.clicked.targets.length && (a.clicked.hand.join() === "Magicien"), `${who}: a left click on the trap's chip attacks nothing and selects nothing (uses ${a.clicked.used}; targets ${a.clicked.targets.join()}; picked ${a.clicked.stack?.picked}; in hand ${a.clicked.hand.join()})`);
      await s.back();
      const b = await play(run, [...on, ["aim"], ["see", "aim"], ["close"]]);
      ctx.expect(b.opened && (chips(b.aim) === "Guard,Flier") && onSpot(b.aim.stack.slots[0], point), `${who}, in an aim: the pile is the two creatures alone, the trap cannot be picked (${chips(b.aim)})`);
      await s.back();
    }

    // 3. One creature left on the trap.
    await set(s.ids.Flier, { x: s.at.x + (2 * size), elevation: 0 });
    for ( const [who, run] of s.sides ) {
      const a = await play(run, [...on, ["rest"], ["see", "open"], ["away"]]);
      ctx.expect((chips(a.open) === `${TRAP},Guard`) && (a.open.hover === TRAP) && (a.open.stack.picked === "Guard"), `${who}: Foundry has the trap under the pointer, the creature is the one picked on opening (Foundry: ${a.open.hover}; ${a.open.stack?.picked})`);
      const b = await play(run, [...on, ["aim"], ["see", "aim"], ["click", point], ["used", "use"], ["close"]]);
      ctx.expect(b.opened && (b.aim.stack === null) && ac(b.aim.badge, 15), `${who}, in an aim: one creature is no pile, the badge is the creature's although Foundry has the trap there (« ${b.aim.badge} »)`);
      ctx.expect((b.use?.targets ?? []).join() === "Guard", `${who}, in an aim: the click takes the creature (${JSON.stringify(b.use)})`);
      await s.back();
      const c = await play(run, [...on, ["rest"], ["target", "key"], ["see", "targeted"], ["away"]]);
      ctx.expect(c.targeted.targets.join() === "Guard", `${who}: the target key takes the creature, not the trap (${c.targeted.targets.join()})`);
    }

    // 4. 2×2: the creature on its lower left square.
    await trap({ x: s.at.x, y: s.at.y, width: 2, height: 2 });
    for ( const [who, run] of s.sides ) {
      const a = await play(run, [...on, ["rest"], ["see", "open"], ["rest", s.cell(1, 0)], ["see", "alone"], ["target", "key"], ["see", "targeted"], ["away"]]);
      const low = a.open.stack?.slots[0];
      ctx.expect((chips(a.open) === `${TRAP},Guard`) && onSpot(low, point) && (low.w > size * 1.9), `${who}, a 2×2 trap: the column stands on the creature, not on the trap's centre (${Math.round(low?.x)}, ${Math.round(low?.y)}; creature ${point.x}, ${point.y})`);
      ctx.expect((a.alone.hover === TRAP) && (a.alone.stack === null) && !a.targeted.targets.length, `${who}, the pointer on the trap alone: no pile, the target key targets nothing (Foundry: ${a.alone.hover}; targets ${a.targeted.targets.join()})`);
    }

    // 5. Hidden again under an unfolded pile.
    const [seen] = await Promise.all([play(player, [...on, ["rest"], ["see", "open"], ["without", TRAP], ["see", "gone"], ["rest"], ["see", "after"], ["away"]]),
      (async () => { await pause(6000); await trap({ hidden: true }); })()]);
    ctx.expect((chips(seen.open) === `${TRAP},Guard`) && (seen.gone.stack === null), `player: the trap hidden again while the pile is unfolded, its chip goes at once (${chips(seen.open)} → ${chips(seen.gone)})`);
    ctx.expect((seen.after.stack === null) && (seen.after.hover === "Guard"), `player: one creature is left, no pile any more (${chips(seen.after)}; Foundry: ${seen.after.hover})`);
    await trap({ hidden: false });
    g = await play(gm, [...on, ["rest"], ["see", "open"], ["update", { hidden: true }], ["see", "gone"], ["rest"], ["see", "after"], ["away"]]);
    ctx.expect((g.open.stack?.alphas.join() === "1,1") && (g.gone.stack === null) && (g.after.stack?.alphas.join() === "0.5,1"), `GM: hidden again, the pile folds, then unfolds with the faded chip (${g.open.stack?.alphas.join()} → ${g.after.stack?.alphas.join()})`);

    // 6. The selection rectangle.
    const from = { x: s.at.x - (size * 0.6), y: s.at.y - (size * 0.6) }, to = { x: s.at.x + (size * 1.5), y: s.at.y + (size * 1.9) };
    g = await play(gm, [...on, ["rectangle", from, to], ["see", "locked"]]);
    ctx.expect(g.drawn && (g.locked.hand.join() === "Guard"), `GM: a selection rectangle over the creature and the locked trap takes the creature alone (${g.locked.hand.join()})`);
    await trap({ locked: false });
    g = await play(gm, [...on, ["rectangle", from, to], ["see", "free"]]);
    ctx.expect(g.drawn && (g.free.hand.join() === `Guard,${TRAP}`), `GM: opposite — the trap unlocked, the rectangle takes both (${g.free.hand.join()})`);
  }
};
