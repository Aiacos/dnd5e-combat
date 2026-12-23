/**
 * Aiming at a token in a pile (MNU-143, MNU-147, MNU-152 to MNU-154, MNU-157, MNU-158): a creature stands under a flying one, on the same square. On the
 * GM's client and on a real player's (« claude player », the Wizard in hand), with real pointer and key events. Nothing is rolled:
 * the use the engine launches is recorded and stopped.
 *  1. the Wizard aims a ranged attack at the square: Foundry highlights the flier; the banner names it, « 1/2 », and gives the key;
 *     no frame yet; the badge shows the flier's Armor Class;
 *  2. Tab: the press goes no further; the creature below is chosen, framed, named « 2/2 »; the badge shows ITS Armor Class at once;
 *  3. the click launches the attack on the creature below; the choice, the frame and the line are gone with the aim;
 *  4. opposite: with no key pressed, the click takes the flier, as before;
 *  5. Shift + Tab from the first goes to the last, Tab from the last comes back to the first.
 * Restored: the placed tokens, the reveal setting, the targets, the pause.
 */
import { STEPS, stage } from "../lib/aim-stack-page.mjs";

export default {
  name: "aim — a creature under a flier: Tab chooses it, the frame, the banner and the Armor Class follow, the click takes it, GM and player",
  players: true,

  async run(ctx) {
    const { before } = await ctx.engine("setting", { key: "hitChancePlayers", value: "full" });
    ctx.restore(() => ctx.engine("setting", { key: "hitChancePlayers", value: before }));
    const s = await stage(ctx, { tokens: [
      { name: "Flier", elevation: 10, ac: 13 },
      { name: "Below", elevation: 0, ac: 19 }] });
    if ( !s ) return;
    if ( !ctx.expect(!!s.items.attack, `the Wizard has a ranged attack (${s.items.attack?.name ?? "none"})`) ) return;
    const point = s.cell(0, 0);
    // The Armor Class the badge prints holds the cover's bonus when the creature has cover: taken off before comparing.
    const ac = (badge, value) => { const shown = /(?:AC|CA) (\d+)/.exec(badge ?? ""); const cover = /\+(\d) (?:AC|CA)/.exec(badge ?? ""); return !!shown && ((Number(shown[1]) - Number(cover?.[1] ?? 0)) === value); };

    for ( const [who, run] of s.sides ) {
      const a = await run(STEPS, { point, steps: [["aim", "attack"], ["snap", "over"], ["tab", "tab"], ["snap", "chosen"], ["click"], ["launched", "use"], ["snap", "after"], ["close"]] });
      ctx.expect(a.opened && (a.over.aim?.kind === "target"), `${who}: the aim of ${s.items.attack.name} opens`);
      ctx.expect((a.over.hover === "Flier") && (a.over.pile.join() === "Flier,Below"), `${who}: Foundry highlights the flier, the pile is flier then below (${a.over.hover}; ${a.over.pile.join(", ")})`);
      ctx.expect(/Flier \(1\/2\).*Tab/.test(a.over.line ?? ""), `${who}: the banner names the flier, 1/2, and the key (« ${a.over.line} »)`);
      ctx.expect((a.over.chosen === null) && (a.over.frame === null), `${who}: no choice and no frame before the key`);
      ctx.expect(ac(a.over.badge, 13), `${who}: the badge shows the flier's Armor Class (« ${a.over.badge} »)`);
      ctx.expect(a.tab.prevented && !a.tab.reached, `${who}: Tab is taken, Foundry never sees it (${JSON.stringify(a.tab)})`);
      ctx.expect((a.chosen.chosen === "Below") && (a.chosen.frame === "Below"), `${who}: the creature below is chosen and framed (${a.chosen.chosen}, frame ${a.chosen.frame})`);
      ctx.expect(/Below \(2\/2\).*Tab/.test(a.chosen.line ?? ""), `${who}: the banner names it, 2/2 (« ${a.chosen.line} »)`);
      ctx.expect(ac(a.chosen.badge, 19), `${who}: the badge shows ITS Armor Class without a mouse move (« ${a.chosen.badge} »)`);
      ctx.expect(a.chosen.hover === "Flier", `${who}: Foundry's own highlight has not moved (${a.chosen.hover})`);
      ctx.expect((a.use?.targets ?? []).join() === "Below", `${who}: the click launches the attack on the creature below (${JSON.stringify(a.use)})`);
      ctx.expect((a.after.chosen === null) && (a.after.frame === null) && (a.after.line === null), `${who}: the aim over, no choice, no frame, no line (${JSON.stringify({ chosen: a.after.chosen, frame: a.after.frame, line: a.after.line })})`);

      const b = await run(STEPS, { point, steps: [["aim", "attack"], ["click"], ["launched", "use"], ["close"]] });
      ctx.expect((b.use?.targets ?? []).join() === "Flier", `${who}: opposite — with no key pressed the click takes the flier (${JSON.stringify(b.use)})`);

      const c = await run(STEPS, { point, steps: [["aim", "attack"], ["tab", "back", { shift: true }], ["snap", "last"], ["tab", "tab"], ["snap", "first"], ["close"], ["snap", "closed"]] });
      ctx.expect(c.back.prevented && (c.last.chosen === "Below"), `${who}: Shift + Tab from the first goes to the last (${c.last.chosen})`);
      ctx.expect((c.first.chosen === "Flier") && (c.first.frame === "Flier") && /Flier \(1\/2\)/.test(c.first.line ?? ""), `${who}: Tab from the last comes back to the first, framed (${c.first.chosen}, « ${c.first.line} »)`);
      ctx.expect((c.closed.aim === null) && (c.closed.chosen === null) && (c.closed.frame === null), `${who}: a right click cancels the aim, the choice and the frame go`);
      await s.back();
    }
  }
};
