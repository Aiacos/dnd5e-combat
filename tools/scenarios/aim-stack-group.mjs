/**
 * Aiming at a token in a pile, several creatures (MNU-160): a trial cantrip for up to three creatures (the engine's group aim, as
 * Bless opens it — no spell slot nor preparation needed here), on two allies, one flying over the other. On the GM's client and
 * on a real player's, with real pointer and key events. Nothing is rolled: the use the engine launches is recorded and stopped.
 *  1. a click with no key adds the flier; Tab, a click: the ally below is added;
 *  2. a second click on the chosen ally removes it, the flier stays; a third adds it again;
 *  3. Enter launches the spell on both, with fewer creatures than it may take.
 * Restored: the placed tokens, the trial cantrips, the targets, the pause.
 */
import { STEPS, stage } from "../lib/aim-stack-page.mjs";

export default {
  name: "aim — a spell for several creatures over a pile: a click adds the chosen token, a second click removes it, Enter launches, GM and player",
  players: true,

  async run(ctx) {
    const s = await stage(ctx, { trials: true, tokens: [{ name: "Flier", elevation: 10, disposition: 1 }, { name: "Below", elevation: 0, disposition: 1 }] });
    if ( !s ) return;
    if ( !ctx.expect(!!s.items.several, "the Wizard has the trial cantrip for several creatures") ) return;
    const point = s.cell(0, 0);

    for ( const [who, run] of s.sides ) {
      const a = await run(STEPS, { point, steps: [["aim", "several"], ["snap", "open"], ["click"], ["snap", "one"], ["tab", "tab"], ["click"], ["snap", "two"], ["click"], ["snap", "less"],
        ["click"], ["snap", "again"]] });
      const end = await run(STEPS, { point, steps: [["key", "Enter", "enter"], ["outcome", "end"], ["snap", "after"], ["close"]] });
      ctx.expect(a.opened && (a.open.aim?.kind === "group"), `${who}: the spell asks for several creatures (${JSON.stringify(a.open.aim)}; ${JSON.stringify(a.blocked ?? null)})`);
      ctx.expect(a.one.targets.join() === "Flier", `${who}: a click with no key adds the flier (${a.one.targets.join(", ")})`);
      ctx.expect(a.tab.prevented && (a.two.chosen === "Below") && (a.two.targets.join() === "Below,Flier"), `${who}: Tab then a click adds the ally below (${a.two.targets.join(", ")})`);
      ctx.expect((a.less.targets.join() === "Flier") && (a.less.chosen === "Below"), `${who}: a second click removes it, the flier stays, the choice too (${a.less.targets.join(", ")}; ${a.less.chosen})`);
      ctx.expect(a.again.targets.join() === "Below,Flier", `${who}: a third click adds it again (${a.again.targets.join(", ")})`);
      ctx.expect((end.end.use?.targets ?? []).join() === "Below,Flier", `${who}: Enter launches the spell on both (${JSON.stringify(end.end.use)}; ${JSON.stringify(end.end.dialogs)})`);
      ctx.expect((end.after.chosen === null) && (end.after.frame === null) && (end.after.line === null), `${who}: the spell launched, no choice, no frame, no line`);
      await s.back();
    }
  }
};
