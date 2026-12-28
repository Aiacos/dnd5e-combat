/**
 * Setting `stackUnfold` (on by default) — the dynamic stack (ui/stack-unfold.mjs): three creatures on one square, the top
 * one flying, and a neighbour on the square above, where the top chip of the unfolded pile is drawn. On the GM's client and on a real
 * player's (« claude player », the Wizard in hand), with real pointer events. Nothing is rolled: the use the engine launches is
 * recorded and stopped.
 *  1. the pointer rests on the pile: it unfolds, bottom first, the top one picked; no token has moved nor changed, and the real tokens
 *     of the pile are not drawn meanwhile; the chip of a token with a dynamic ring is drawn with that ring;
 *  2. the pointer on each chip picks its creature, its ring in the colour Foundry gives that token's border (red for a hostile one);
 *     over the top chip Foundry itself has the neighbour under the pointer;
 *  3. a left click on the top chip is about the flier, never the neighbour: the GM selects it, the player's click attacks it;
 *  4. the pointer away: the pile folds, and the real tokens are drawn again;
 *  5. a right click on the middle chip — the hand shaking, as a real click does — opens the menu of that creature; the pile stays
 *     unfolded under the menu, that chip picked, and the menu's frame is not drawn; the menu has no portraits beside it, the pile
 *     shows the others; the menu closed, the pile follows the pointer again;
 *  6. in an aim, the badge shows the Armor Class of the chip under the pointer and the click takes that creature — the bottom one,
 *     then the middle one with a shaking hand, then the flier from its chip over the neighbour; Tab is not the aim's there: the
 *     banner has no line about the pile and the key goes to Foundry, as anywhere else in an aim;
 *  7. opposite: with the setting off nothing unfolds, and the same click over the neighbour takes the neighbour, as before; a right
 *     click on the pile opens a menu with its portraits again.
 * Restored: the placed tokens, the settings, the targets, the pause.
 */
import { stage } from "../lib/aim-stack-page.mjs";

/** Page side, after the aim pile's tools: `A.steps` (`[op, a, b]`), what the named steps saw. */
const PAGE = String.raw`
const unfold = await import("/modules/dnd5e-combat/scripts/ui/stack-unfold.mjs");
const menus = await import("/modules/dnd5e-combat/scripts/ui/pointer-menu.mjs");
const round = n => Math.round(n * 100) / 100;
const pileIds = [A.ids.Below, A.ids.Middle, A.ids.Flier];
/** Each token of the pile as its document has it, and whether it is shown. Its image is left out: a neighbour module makes a flier's float and fade by itself. */
const real = () => pileIds.map(id => { const t = canvas.tokens.get(id), d = t.document._source; return [d.x, d.y, d.elevation, d.hidden, t.visible, t.mesh.visible].join(); }).join(" | ");
/** Is each real token of the pile drawn on this client: its image and its name. */
const drawn = () => pileIds.map(id => { const t = canvas.tokens.get(id); return (t.mesh.renderable !== false) && (t.nameplate?.renderable !== false); }).join();
const now = () => { const u = unfold.unfoldedNow(); return u ? { names: u.names, picked: named(u.picked), inside: u.inside, open: round(u.open), label: u.label, pinned: u.pinned, ring: u.ring, border: Number(canvas.tokens.get(u.picked)._getBorderColor()), hostile: Number(CONFIG.Canvas.dispositionColors.HOSTILE), rings: u.rings.join(), ringed: pileIds.map(id => canvas.tokens.get(id).hasDynamicRing).join(), slots: u.slots.map(s => ({ x: s.x, y: s.y })) } : null; };
/** A click as a hand does it: the pointer moves two pixels while the button is down. */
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
const hand = () => canvas.tokens.controlled.map(t => t.document.name).sort();
const used = async () => { for ( let i = 0; (i < 14) && !uses.length; i++ ) await pause(250); await pause(250); return uses[0] ?? null; };
const out = {};
const was = { unfold: game.settings.get("dnd5e-combat", "stackUnfold"), click: game.settings.get("dnd5e-combat", "clickToAttack"), portraits: game.settings.get("dnd5e-combat", "menuPortraits") };
try {
  for ( const [op, a, b] of A.steps ) {
    if ( op === "rest" ) { uses.length = 0; out.before = real(); await hoverAt(A.point); await pause(350); }
    else if ( op === "aim" ) { out.opened = await aimAt("attack", A.point); await pause(350); }
    else if ( op === "move" ) await moveTo(a);
    else if ( op === "see" ) out[a] = { ...snap(), stack: now(), real: real(), drawn: drawn(), hand: hand(), hud: !!canvas.hud?.token?.rendered, portraits: document.querySelectorAll(".dnd5e-combat-menu-portraits button").length, menu: menus.menu ? menus.menu.innerText.replace(/\s+/g, " ").trim().slice(0, 160) : null };
    else if ( op === "click" ) await clickAt(a, b ?? 0);
    else if ( op === "shaky" ) await shakyClick(a, b ?? 0);
    else if ( op === "ring" ) { await canvas.scene.updateEmbeddedDocuments("Token", [{ _id: A.ids[a], "ring.enabled": true, "ring.colors.ring": "#d43c2c" }]); await pause(900); }
    else if ( op === "used" ) out[a] = await used();
    else if ( op === "away" ) { view.dispatchEvent(mk("pointermove", { x: 5, y: 5 })); await pause(900); }
    else if ( op === "escape" ) await press("Escape");
    else if ( op === "tab" ) { out.tab = await press("Tab"); await pause(200); }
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

export default {
  name: "the dynamic stack: it opens under a resting pointer, each chip picks its creature, the click and the aim take it, GM and player",
  players: true,

  async run(ctx) {
    const { before } = await ctx.engine("setting", { key: "hitChancePlayers", value: "full" });
    ctx.restore(() => ctx.engine("setting", { key: "hitChancePlayers", value: before }));
    const s = await stage(ctx, { tokens: [
      { name: "Neighbour", j: 0, ac: 15 },
      { name: "Below", j: 1, elevation: 0, ac: 19 },
      { name: "Middle", j: 1, elevation: 0, sort: 5, ac: 17, disposition: -1 },
      { name: "Flier", j: 1, elevation: 10, ac: 13 }] });
    if ( !s ) return;
    if ( !ctx.expect(!!s.items.attack, `the Wizard has a ranged attack (${s.items.attack?.name ?? "none"})`) ) return;
    const point = s.cell(0, 1);
    const ac = (badge, value) => { const shown = /(?:AC|CA) (\d+)/.exec(badge ?? ""); const cover = /\+(\d) (?:AC|CA)/.exec(badge ?? ""); return !!shown && ((Number(shown[1]) - Number(cover?.[1] ?? 0)) === value); };
    const on = [["set", "stackUnfold", true]];
    await s.gm(PAGE, { point, steps: [["ring", "Middle"]] });

    for ( const [who, run] of s.sides ) {
      const gm = who === "GM";
      const a = await run(PAGE, { point, steps: [...on, ["rest"], ["see", "open"]] });
      const pile = a.open.stack;
      if ( !ctx.expect(!!pile && (pile.names.join() === "Below,Middle,Flier"), `${who}: the pile unfolds under a resting pointer, bottom first (${JSON.stringify(pile?.names ?? null)})`) ) { await s.back(); continue; }
      ctx.expect((pile.picked === "Flier") && (a.open.hover === "Flier"), `${who}: the top one is picked, the one Foundry highlights (${pile.picked}; ${a.open.hover})`);
      ctx.expect(/Flier/.test(pile.label ?? "") && /\+10/.test(pile.label ?? ""), `${who}: its chip is named, with its height above the pile (« ${pile.label} »)`);
      ctx.expect(a.open.real === a.before, `${who}: no token has moved nor changed (${a.before} → ${a.open.real})`);
      ctx.expect(a.open.drawn === "false,false,false", `${who}: the real tokens of the pile are not drawn while it is unfolded (${a.open.drawn})`);
      ctx.expect((pile.rings === pile.ringed) && (pile.rings.split(",")[1] === "true"), `${who}: the chip of a token with a dynamic ring is drawn with that ring, the middle one at least (tokens ${pile.ringed}; chips ${pile.rings})`);
      const [low, mid, top] = pile.slots;
      ctx.expect((Math.abs(low.x - point.x) < 1) && (Math.abs(low.y - point.y) < 1) && (mid.y < low.y) && (top.y < mid.y), `${who}: the bottom chip is on the pile's square, the others above it (${[low, mid, top].map(p => Math.round(p.y)).join(", ")})`);
      const lowAt = { x: low.x, y: low.y + 10 };

      const b = await run(PAGE, { point, steps: [...on, ["set", "clickToAttack", "always"], ["rest"], ["move", lowAt], ["see", "low"], ["move", mid], ["see", "mid"], ["move", top], ["see", "top"],
        ["click", top], ...(gm ? [] : [["used", "use"]]), ["see", "clicked"], ["away"], ["see", "folded"]] });
      ctx.expect((b.low.stack?.picked === "Below") && (b.mid.stack?.picked === "Middle") && (b.top.stack?.picked === "Flier"), `${who}: the pointer on a chip picks its creature (${[b.low, b.mid, b.top].map(x => x.stack?.picked).join(", ")})`);
      ctx.expect((b.mid.stack?.ring === b.mid.stack?.border) && (b.mid.stack?.ring === b.mid.stack?.hostile), `${who}: the ring of the picked chip has the colour of that token's border, red for this hostile one (ring ${b.mid.stack?.ring}; border ${b.mid.stack?.border}; hostile ${b.mid.stack?.hostile})`);
      ctx.expect(b.top.hover === "Neighbour", `${who}: over the top chip, Foundry itself has the neighbour under the pointer (${b.top.hover})`);
      if ( gm ) ctx.expect((b.clicked.hand.join() === "Flier") && !b.clicked.hud, `${who}: a left click on the top chip selects the flier, not the neighbour (${b.clicked.hand.join(", ")})`);
      else ctx.expect(((b.use?.targets ?? []).join() === "Flier") && (b.clicked.hand.join() === "Magicien"), `${who}: a left click on the top chip attacks the flier, not the neighbour (${JSON.stringify(b.use)})`);
      ctx.expect((b.folded.stack === null) && (b.folded.drawn === "true,true,true"), `${who}: the pointer away, the pile folds and the real tokens are drawn again (${b.folded.drawn})`);
      await s.back();

      const c = await run(PAGE, { point, steps: [...on, ["set", "menuPortraits", true], ["rest"], ["move", mid], ["shaky", mid, 2], ["see", "menu"], ["escape"], ["see", "closed"], ["away"], ["see", "folded"]] });
      ctx.expect(/^Middle\b/.test(c.menu.menu ?? ""), `${who}: a right click on the middle chip, the hand shaking, opens the menu of that creature (« ${c.menu.menu} »)`);
      ctx.expect(c.menu.portraits === 0, `${who}: that menu has no portraits beside it, their setting on: the pile shows the other creatures (portraits: ${c.menu.portraits})`);
      ctx.expect(c.menu.frame === null, `${who}: no frame is drawn on the scene while the pile is unfolded: the picked chip shows it (frame ${c.menu.frame})`);
      ctx.expect(!!c.menu.stack?.pinned && (c.menu.stack.picked === "Middle") && (c.menu.drawn === "false,false,false") && !c.menu.hud, `${who}: under the menu the pile stays unfolded, that chip picked, and no Token HUD opened (${JSON.stringify(c.menu.stack && { pinned: c.menu.stack.pinned, picked: c.menu.stack.picked })})`);
      ctx.expect(!c.closed.menu && !!c.closed.stack && !c.closed.stack.pinned && (c.closed.stack.picked === "Middle"), `${who}: the menu closed, the pile follows the pointer again (${JSON.stringify(c.closed.stack && { pinned: c.closed.stack.pinned, picked: c.closed.stack.picked })})`);
      ctx.expect((c.folded.stack === null) && (c.folded.drawn === "true,true,true"), `${who}: then the pointer away, it folds and the real tokens are drawn again (${c.folded.drawn})`);

      const d = await run(PAGE, { point, steps: [...on, ["aim"], ["move", lowAt], ["see", "low"], ["click", lowAt], ["used", "use"], ["close"]] });
      ctx.expect(d.opened && (d.low.stack?.picked === "Below") && ac(d.low.badge, 19), `${who}: in an aim, the badge shows the Armor Class of the chip under the pointer (${d.low.stack?.picked}; « ${d.low.badge} »)`);
      ctx.expect((d.use?.targets ?? []).join() === "Below", `${who}: the click launches the attack on the bottom creature (${JSON.stringify(d.use)})`);
      await s.back();

      const g = await run(PAGE, { point, steps: [...on, ["aim"], ["move", mid], ["shaky", mid], ["used", "use"], ["close"]] });
      ctx.expect((g.use?.targets ?? []).join() === "Middle", `${who}: in an aim, a click on the middle chip with a shaking hand takes the middle creature (${JSON.stringify(g.use)})`);
      await s.back();

      const h = await run(PAGE, { point, steps: [...on, ["aim"], ["move", lowAt], ["see", "low"], ["tab"], ["see", "tabbed"], ["close"]] });
      ctx.expect((h.low.stack?.picked === "Below") && (h.low.line === null) && (h.tabbed.chosen === null) && (h.tab?.reached === true), `${who}: Tab is not the aim's while the pile is on: no line about the pile in the banner, no token chosen with the key, the key reaches Foundry (line ${h.low.line}; chosen ${h.tabbed.chosen}; ${JSON.stringify(h.tab)})`);
      await s.back();

      const e = await run(PAGE, { point, steps: [...on, ["aim"], ["move", top], ["see", "top"], ["click", top], ["used", "use"], ["close"]] });
      ctx.expect((e.top.stack?.picked === "Flier") && (e.top.hover === "Neighbour") && ac(e.top.badge, 13), `${who}: on the top chip, over the neighbour, the badge is the flier's (${e.top.stack?.picked}; Foundry: ${e.top.hover}; « ${e.top.badge} »)`);
      ctx.expect((e.use?.targets ?? []).join() === "Flier", `${who}: the click there launches the attack on the flier (${JSON.stringify(e.use)})`);
      await s.back();

      const f = await run(PAGE, { point, steps: [["set", "stackUnfold", false], ["aim"], ["see", "rest"], ["move", top], ["see", "top"], ["click", top], ["used", "use"], ["close"]] });
      ctx.expect((f.rest.stack === null) && (f.top.stack === null), `${who}: opposite — with the setting off, nothing unfolds`);
      ctx.expect(ac(f.top.badge, 15) && ((f.use?.targets ?? []).join() === "Neighbour"), `${who}: opposite — the same click takes the neighbour, as before (« ${f.top.badge} »; ${JSON.stringify(f.use)})`);
      await s.back();

      const p = await run(PAGE, { point, steps: [["set", "stackUnfold", false], ["set", "menuPortraits", true], ["rest"], ["shaky", point, 2], ["see", "menu"], ["escape"], ["away"]] });
      ctx.expect(!!p.menu.menu && (p.menu.stack === null) && (p.menu.portraits === 3), `${who}: opposite — with the setting off, a right click on the pile opens a menu with a portrait for each of the three (« ${(p.menu.menu ?? "").slice(0, 40)} »; portraits: ${p.menu.portraits})`);
      await s.back();
    }
  }
};
