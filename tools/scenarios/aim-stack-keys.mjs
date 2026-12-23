/**
 * Aiming at a token in a pile, the key and its limits (MNU-142, MNU-144 to MNU-146, MNU-147 to MNU-151, MNU-154). On the GM's client and on a real
 * player's (« claude player », the Wizard in hand), with real pointer and key events. Nothing is rolled: the use the engine launches
 * is recorded and stopped.
 *  1. one token under the pointer: Tab is not taken (it reaches Foundry), no line, no frame;
 *  2. no aim open, the pointer over a pile: Tab is not taken;
 *  3. an aim over a pile of three, one of them dead: the dead one comes last; Ctrl + Tab is not taken, nor Tab typed in a text
 *     field; Tab then goes round the pile, the living one first;
 *  4. the pointer leaves the chosen token: the choice, the frame and the line go; back over the pile, the first choice is again
 *     the token Foundry highlights;
 *  5. Escape, then a right click, cancel the aim as before: the choice and the frame go with it;
 *  6. the banner turned off by the user: the key still chooses, the frame shows, no line;
 *  7. a creature the action refuses (an ally, for an action on an enemy) stays in the pile: chosen and clicked, the usual refusal
 *     is told; opposite, with no key: the enemy, nothing told;
 *  8. the Wizard standing on a creature's square: it is never in its own attack's pile, and the click reaches the creature;
 *  9. (player) a token joins the pile: the choice holds, the rank follows; the chosen token removed: the choice is forgotten —
 *     both with a pointer that does not move at all;
 * 10. a held key steps once and still never reaches Foundry; a window opened during the aim, one of its buttons holding the
 *     keyboard: Tab is left to it and the banner's line goes meanwhile; the same action used again, the pointer still: another aim, the choice is forgotten;
 * 11. one token under a door's icon (Foundry highlights nothing): no pile, no line, Tab is not taken; a pile under a door's icon:
 *     Tab is the only way to it, the click takes the chosen token and the door does not move;
 * 12. (GM) another scene shown during the aim: the choice, the frame and the line go.
 * Not played: the Wizard highlighted by Foundry over the creature it stands on (Foundry highlighted the creature here, even with the
 * Wizard's draw order raised: the key that then leads to the creature is held by tests/aim-stack.test.mjs only); the aim of an area, of a dash, of a recall (the key only looks at the aims that take a token: tests/aim-stack.test.mjs);
 * the Advantage and Disadvantage keys over a chosen token, the wheel (both go through code this piece leaves as it is).
 * Restored: the placed tokens, the trial cantrips, the banner's setting, the Wizard's place, the targets, the pause.
 */
import { STEPS, pause, stage } from "../lib/aim-stack-page.mjs";

export default {
  name: "aim — Tab over a pile and its limits: one token, no aim, Ctrl, a text field, a window's button, a door's icon, the dead last, a refused creature, the choice forgotten, GM and player",
  players: true,

  async run(ctx) {
    const s = await stage(ctx, { trials: true, tokens: [
      { name: "Top", i: 0, j: 0, sort: 5 }, { name: "Corpse", i: 0, j: 0, sort: 3, dead: true }, { name: "Low", i: 0, j: 0, sort: 1 },
      { name: "Lone", i: 2, j: 0 },
      { name: "Foe", i: 2, j: 1, sort: 2 }, { name: "Friend", i: 2, j: 1, sort: 1, disposition: 1 }] });
    if ( !s ) return;
    if ( !ctx.expect(!!s.items.attack, `the Wizard has a ranged attack (${s.items.attack?.name ?? "none"})`) ) return;
    const [pile, lone, sides] = [s.cell(0, 0), s.cell(2, 0), s.cell(2, 1)];
    const quiet = x => (x.chosen === null) && (x.frame === null) && (x.line === null);

    for ( const [who, run] of s.sides ) {
      // --- 1, 2. One token; no aim -------------------------------------------------------------------------------------------
      const one = await run(STEPS, { point: lone, steps: [["aim", "attack"], ["snap", "over"], ["tab", "tab"], ["snap", "pressed"], ["close"]] });
      ctx.expect(one.opened && (one.over.pile.join() === "Lone") && (one.over.line === null), `${who}: one token under the pointer, no line (${one.over.pile.join(", ")}; « ${one.over.line} »)`);
      ctx.expect(one.tab.reached && quiet(one.pressed), `${who}: there Tab is not taken, it reaches Foundry: no choice, no frame (${JSON.stringify(one.tab)})`);
      const idle = await run(STEPS, { point: pile, steps: [["hover"], ["tab", "tab"], ["snap", "pressed"]] });
      ctx.expect(idle.tab.reached && quiet(idle.pressed) && (idle.pressed.pile.length === 0), `${who}: no aim open, Tab over a pile is not taken (${JSON.stringify(idle.tab)})`);

      // --- 3, 4. A pile of three, one dead -----------------------------------------------------------------------------------
      const a = await run(STEPS, { point: pile, steps: [["aim", "attack"], ["snap", "over"], ["tab", "ctrl", { ctrl: true }], ["snap", "afterCtrl"], ["field", "field"], ["snap", "afterField"],
        ["tab", "k1"], ["snap", "s1"], ["tab", "k2"], ["snap", "s2"], ["tab", "k3"], ["snap", "s3"], ["tab", "k4"], ["snap", "s4"],
        ["hover", lone], ["snap", "away"], ["hover", pile], ["snap", "back"], ["close"]] });
      ctx.expect(a.opened && (a.over.pile.join() === "Top,Low,Corpse"), `${who}: the dead creature comes after the living ones, and stays (${a.over.pile.join(", ")})`);
      ctx.expect(/Top \(1\/3\)/.test(a.over.line ?? ""), `${who}: the banner names the highlighted one, 1/3 (« ${a.over.line} »)`);
      ctx.expect(!a.ctrl.prevented && a.ctrl.reached && (a.afterCtrl.chosen === null), `${who}: Ctrl + Tab is not taken (${JSON.stringify(a.ctrl)})`);
      ctx.expect(!a.field.prevented && (a.afterField.chosen === null) && (a.afterField.aim !== null), `${who}: Tab typed in a text field is not taken, the aim stays open (${JSON.stringify(a.field)})`);
      ctx.expect([a.s1.chosen, a.s2.chosen, a.s3.chosen].join() === "Low,Corpse,Top", `${who}: Tab goes round the pile, the living one first (${[a.s1.chosen, a.s2.chosen, a.s3.chosen].join(", ")})`);
      ctx.expect([a.k1, a.k2, a.k3].every(k => k.prevented && !k.reached), `${who}: none of those presses reaches Foundry`);
      ctx.expect((a.s2.frame === "Corpse") && /Corpse \(3\/3\)/.test(a.s2.line ?? ""), `${who}: the dead one can be chosen, framed, 3/3 (« ${a.s2.line} »)`);
      ctx.expect((a.s4.chosen === "Low") && quiet(a.away), `${who}: the pointer leaves the chosen token: the choice, the frame and the line go (${JSON.stringify({ chosen: a.away.chosen, frame: a.away.frame, line: a.away.line })})`);
      ctx.expect((a.back.chosen === null) && (a.back.frame === null) && /Top \(1\/3\)/.test(a.back.line ?? ""), `${who}: back over the pile, the first choice is again the highlighted token (« ${a.back.line} »)`);

      // --- 5. Escape and the right click ---------------------------------------------------------------------------------------
      const esc = await run(STEPS, { point: pile, steps: [["aim", "attack"], ["tab", "tab"], ["snap", "chosen"], ["key", "Escape", "esc"], ["snap", "after"], ["close"]] });
      ctx.expect((esc.chosen.chosen === "Low") && (esc.after.aim === null) && quiet(esc.after), `${who}: Escape cancels the aim, the choice and the frame go (${JSON.stringify(esc.after.aim)}; ${esc.after.chosen})`);
      const right = await run(STEPS, { point: pile, steps: [["aim", "attack"], ["tab", "tab"], ["snap", "chosen"], ["click", pile, 2], ["snap", "after"], ["close"]] });
      ctx.expect((right.chosen.chosen === "Low") && (right.after.aim === null) && quiet(right.after), `${who}: a right click cancels the aim, the choice and the frame go (${right.after.chosen})`);

      // --- 6. The banner turned off ----------------------------------------------------------------------------------------------
      const off = await run(STEPS, { point: pile, steps: [["banner", false], ["aim", "attack"], ["tab", "tab"], ["snap", "chosen"], ["close"], ["banner", true]] });
      ctx.expect(off.tab.prevented && (off.chosen.chosen === "Low") && (off.chosen.frame === "Low") && (off.chosen.line === null), `${who}: the banner turned off, the key still chooses and frames, no line (${off.chosen.chosen}; « ${off.chosen.line} »)`);

      // --- 7. A creature the action refuses --------------------------------------------------------------------------------------
      const r = await run(STEPS, { point: sides, steps: [["aim", "foes"], ["snap", "over"], ["tab", "tab"], ["snap", "chosen"], ["click"], ["outcome", "end"], ["close"]] });
      const told = JSON.stringify([r.end.use?.issues ?? null, r.end.dialogs]);
      ctx.log(`${who}: the trial aim — ${JSON.stringify(r.over.aim)}; after the click: ${JSON.stringify(r.end.shows?.aim ?? null)}, ${r.end.shows?.dialogs} window(s), targets ${(r.end.targets ?? []).join(", ")}`);
      ctx.expect(r.opened && (r.over.pile.join() === "Foe,Friend"), `${who}: the ally the action refuses stays in the pile (${r.over.pile.join(", ")}; ${JSON.stringify(r.blocked ?? null)})`);
      ctx.expect((r.chosen.chosen === "Friend") && (r.chosen.frame === "Friend"), `${who}: Tab chooses it (${r.chosen.chosen})`);
      ctx.expect(/Friend/.test(told) && ((r.end.use?.targets ?? r.end.targets).join() === "Friend"), `${who}: clicked, it is taken and the usual refusal is told (${told.slice(0, 260)})`);
      const e = await run(STEPS, { point: sides, steps: [["aim", "foes"], ["click"], ["outcome", "end"], ["close"]] });
      ctx.expect(((e.end.use?.targets ?? []).join() === "Foe") && !e.end.use?.issues?.length && !e.end.dialogs.length, `${who}: opposite — with no key the enemy is taken, nothing told (${JSON.stringify(e.end.use)})`);

      // --- 10. A held key, a window holding the keyboard, the same action used again ------------------------------------------
      const h = await run(STEPS, { point: pile, steps: [["aim", "attack"], ["tab", "k1"], ["snap", "s1"], ["tab", "held", { repeat: true }], ["snap", "s2"],
        ["window", "win"], ["snap", "s3"], ["again", "attack", "reopened"], ["snap", "s4"], ["close"]] });
      ctx.expect((h.s1.chosen === "Low") && h.held.prevented && !h.held.reached && (h.s2.chosen === "Low"), `${who}: a held key steps once, and its repeats do not reach Foundry (${h.s2.chosen}; ${JSON.stringify(h.held)})`);
      ctx.expect(!!h.win && h.win.inForm && h.win.focused && !h.win.prevented && (h.s3.chosen === "Low") && (h.s3.aim !== null),
        `${who}: a window's button holding the keyboard keeps its Tab, the choice does not move (${JSON.stringify(h.win)}; ${h.s3.chosen})`);
      ctx.expect(h.reopened && (h.s4.aim !== null) && (h.s4.chosen === null) && (h.s4.frame === null) && !/Low/.test(h.s4.line ?? ""),
        `${who}: the same action used again, the pointer still: another aim, the choice and the frame are forgotten (${h.s4.chosen}; ${h.s4.frame}; « ${h.s4.line} »)`);

      const w = await run(STEPS, { point: pile, steps: [["aim", "attack"], ["snap", "over"], ["window", "win"], ["snap", "after"], ["close"]] });
      ctx.expect(/Top \(1\/3\)/.test(w.over.line ?? "") && !!w.win && (w.win.line === null) && /Top \(1\/3\)/.test(w.after.line ?? ""),
        `${who}: while a window's button holds the keyboard the banner does not offer the key; the window closed, the line is back, the pointer still (« ${w.over.line} »; « ${w.win?.line} »; « ${w.after.line} »; front window: ${w.win?.front})`);

      await s.back();
    }

    // --- 11. One token under a door's icon ------------------------------------------------------------------------------------
    const door = await s.script(`const [w] = await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [A.x, A.y - 30, A.x, A.y + 30], door: 1, ds: 1 }]);
      await new Promise(r => setTimeout(r, 900)); return w.id;`, { x: lone.x, y: lone.y });
    const noDoor = () => s.script(`if ( canvas.scene.walls.get(A.id) ) await canvas.scene.deleteEmbeddedDocuments("Wall", [A.id]); await new Promise(r => setTimeout(r, 600)); return true;`, { id: door });
    ctx.restore(noDoor);
    for ( const [who, run] of s.sides ) {
      const d = await run(STEPS, { point: lone, steps: [["aim", "attack"], ["snap", "over"], ["tab", "tab"], ["snap", "pressed"], ["key", "Escape", "esc"], ["close"]] });
      ctx.expect(d.opened && (d.over.hover === null) && (d.over.pile.join() === "Lone"), `${who}: under a door's icon Foundry highlights nothing, one token is there (highlighted: ${d.over.hover}; ${d.over.pile.join(", ")})`);
      ctx.expect((d.over.line === null) && d.tab.reached && quiet(d.pressed), `${who}: that is no pile: no line, Tab is not taken, no choice (« ${d.over.line} »; ${JSON.stringify(d.tab)}; ${d.pressed.chosen})`);
    }
    await noDoor();
    const gate = await s.script(`const [w] = await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [A.x, A.y - 30, A.x, A.y + 30], door: 1, ds: 1 }]);
      await new Promise(r => setTimeout(r, 900)); return w.id;`, { x: pile.x, y: pile.y });
    const noGate = () => s.script(`if ( canvas.scene.walls.get(A.id) ) await canvas.scene.deleteEmbeddedDocuments("Wall", [A.id]); await new Promise(r => setTimeout(r, 600)); return true;`, { id: gate });
    ctx.restore(noGate);
    for ( const [who, run] of s.sides ) {
      const g = await run(STEPS, { point: pile, steps: [["aim", "attack"], ["snap", "over"], ["tab", "tab"], ["snap", "pressed"], ["click"], ["outcome", "end"], ["close"]] });
      const state = await s.script(`return canvas.scene.walls.get(A.id)?.ds ?? null;`, { id: gate });
      ctx.expect(g.opened && (g.over.hover === null) && (g.over.pile.length === 3) && /^Tab/.test(g.over.line ?? ""), `${who}: a pile under a door's icon: Foundry highlights nothing, the banner gives the key alone (highlighted: ${g.over.hover}; ${g.over.pile.join(", ")}; « ${g.over.line} »)`);
      ctx.expect(g.tab.prevented && (g.pressed.chosen === g.over.pile[0]) && (g.pressed.frame === g.over.pile[0]), `${who}: there Tab is the way to the pile: its first token is chosen and framed (${g.pressed.chosen})`);
      ctx.expect(((g.end.use?.targets ?? []).join() === g.over.pile[0]) && (state === 1), `${who}: the click takes the chosen token and the door does not move (${JSON.stringify(g.end.use)}; door state ${state})`);
    }
    await noGate();

    // --- 12. Another scene shown during the aim (GM) ----------------------------------------------------------------------------
    const sc = await s.gm(STEPS, { point: pile, steps: [["aim", "attack"], ["tab", "tab"], ["snap", "chosen"], ["scene", "away"], ["snap", "home"], ["close"]] });
    ctx.log(`GM: another scene shown during the aim — the aim there: ${JSON.stringify(sc.away?.aim ?? null)}; back: ${JSON.stringify(sc.home.aim)}`);
    ctx.expect((sc.chosen.chosen === "Low") && !!sc.away?.scene && quiet(sc.away) && (sc.home.chosen === null) && (sc.home.frame === null),
      `GM: another scene shown during the aim: the choice, the frame and the line go (${JSON.stringify(sc.away && { chosen: sc.away.chosen, frame: sc.away.frame, line: sc.away.line })}; back: ${sc.home.chosen})`);

    // --- 8. The Wizard on a creature's square ----------------------------------------------------------------------------------
    await s.script(`await canvas.scene.tokens.get(A.mage).update({ x: A.x, y: A.y }, { animate: false, teleport: true }); await new Promise(r => setTimeout(r, 900)); return true;`,
      { mage: s.mage.id, x: s.at.x + (2 * s.at.size), y: s.at.y });
    for ( const [who, run] of s.sides ) {
      const own = await run(STEPS, { point: lone, steps: [["aim", "attack"], ["snap", "over"], ["click"], ["outcome", "end"], ["close"]] });
      ctx.expect(own.opened && (own.over.pile.join() === "Lone") && (own.over.line === null), `${who}: the Wizard is never in its own attack's pile: one token, no line (highlighted: ${own.over.hover}; pile: ${own.over.pile.join(", ")}; « ${own.over.line} »)`);
      ctx.expect((own.end.use?.targets ?? []).join() === "Lone", `${who}: the click reaches the creature (${JSON.stringify(own.end.use)}; ${JSON.stringify(own.end.dialogs)})`);
    }
    await s.back();

    // --- 9. A token joins the pile, the chosen one leaves it (player) ---------------------------------------------------------
    const held = await s.player(STEPS, { point: pile, steps: [["aim", "attack"], ["tab", "tab"], ["snap", "chosen"]] });
    await s.script(`await canvas.scene.tokens.get(A.id).update({ x: A.x, y: A.y }, { animate: false, teleport: true }); return true;`, { id: s.ids.Lone, x: s.at.x, y: s.at.y });
    await pause(1200);
    const joined = await s.player(STEPS, { point: pile, steps: [["snap", "now"]] });
    ctx.expect((held.chosen.chosen === "Low") && (joined.now.chosen === "Low") && (joined.now.frame === "Low"), `player: a token joins the pile, the pointer still: the choice holds (${joined.now.chosen})`);
    ctx.expect((joined.now.pile.length === 4) && /Low \(2\/4\)/.test(joined.now.line ?? ""), `player: the rank follows (${joined.now.pile.join(", ")}; « ${joined.now.line} »)`);
    await s.script(`await canvas.scene.deleteEmbeddedDocuments("Token", [A.id]); return true;`, { id: s.ids.Low });
    await pause(1200);
    const left = await s.player(STEPS, { point: pile, steps: [["snap", "now"], ["close"]] });
    ctx.expect((left.now.chosen === null) && (left.now.frame === null) && !/Low/.test(left.now.line ?? ""), `player: the chosen token removed, the pointer still: the choice and the frame are forgotten (« ${left.now.line} »)`);
  }
};
