/**
 * Aiming at a token in a pile, projectiles (MNU-159): Magic Missile on a creature standing under a flying one. On the GM's client
 * and on a real player's, with real pointer and key events. Nothing is rolled: the use the engine launches is recorded and stopped.
 *  1. two clicks with no key: two projectiles for the flier; Tab, one click: the third for the creature below — the spell leaves
 *     with flier, flier, below;
 *  2. Tab first, two clicks: the choice stays after a click, both go to the creature below; Shift + Tab, one click: the flier.
 * Restored: the placed tokens, the lent spell, the targets, the pause.
 */
import { STEPS, stage } from "../lib/aim-stack-page.mjs";

export default {
  name: "aim — Magic Missile over a pile: each click gives a projectile to the chosen token, the choice stays after a click, GM and player",
  players: true,

  async run(ctx) {
    const s = await stage(ctx, { lend: ["magic-missile"], tokens: [{ name: "Flier", elevation: 10 }, { name: "Below", elevation: 0 }] });
    if ( !s ) return;
    const spell = "magic-missile";
    if ( !ctx.expect(!!s.items[spell], "the Wizard has Magic Missile") ) return;
    const point = s.cell(0, 0);

    for ( const [who, run] of s.sides ) {
      const a = await run(STEPS, { point, steps: [["aim", spell], ["snap", "open"], ["click"], ["click"], ["snap", "two"], ["tab", "tab"], ["snap", "chosen"], ["click"],
        ["launched", "use"], ["snap", "after"], ["close"]] });
      ctx.expect(a.opened && (a.open.aim?.kind === "projectiles") && (a.open.aim?.total === 3), `${who}: Magic Missile asks for three projectiles (${JSON.stringify(a.open.aim)})`);
      ctx.expect(a.two.aim?.picked === 2, `${who}: two clicks with no key, two projectiles given (${a.two.aim?.picked})`);
      ctx.expect(a.tab.prevented && (a.chosen.chosen === "Below") && (a.chosen.frame === "Below"), `${who}: Tab between two clicks chooses the creature below (${a.chosen.chosen})`);
      ctx.expect((a.use?.picks ?? []).join() === "Flier,Flier,Below", `${who}: the spell leaves with flier, flier, below (${JSON.stringify(a.use?.picks)})`);
      ctx.expect((a.after.chosen === null) && (a.after.frame === null), `${who}: the spell launched, the choice and the frame are gone`);

      const b = await run(STEPS, { point, steps: [["aim", spell], ["tab", "tab"], ["click"], ["snap", "one"], ["click"], ["snap", "two"], ["tab", "back", { shift: true }],
        ["snap", "other"], ["click"], ["launched", "use"], ["close"]] });
      ctx.expect((b.one.chosen === "Below") && (b.one.frame === "Below") && /Below \(2\/2\)/.test(b.one.line ?? ""), `${who}: the choice stays after a click (${b.one.chosen}, « ${b.one.line} »)`);
      ctx.expect((b.two.aim?.picked === 2) && (b.two.chosen === "Below"), `${who}: and after the second (${b.two.aim?.picked} given, ${b.two.chosen})`);
      ctx.expect(b.other.chosen === "Flier", `${who}: Shift + Tab goes back to the flier (${b.other.chosen})`);
      ctx.expect((b.use?.picks ?? []).join() === "Below,Below,Flier", `${who}: the spell leaves with below, below, flier (${JSON.stringify(b.use?.picks)})`);
      await s.back();
    }
  }
};
