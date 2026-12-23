/**
 * Aiming at a token in a pile, a rider and its mount (MNU-147, MNU-157, MNU-158): at the centre of the pair both are under the pointer, and
 * the one Foundry does not highlight was out of an aim's reach. On the GM's client and on a real player's, with real pointer and
 * key events. Nothing is rolled: the use the engine launches is recorded and stopped.
 *  1. a rider mounts a Large mount; the Wizard aims a ranged attack at the centre of the pair: both are in the pile, the one
 *     Foundry highlights first (which one is logged, not judged here: the scenario « rider-above-mount » holds that);
 *  2. with no key the click takes the highlighted one; Tab chooses the other one, framed and named 2/2, and the click takes it;
 *  3. at a corner of the mount the rider does not cover, the mount is alone: Tab is not taken, no line, no frame.
 * Restored: the placed tokens, the lent item and its rule, the targets, the pause.
 */
import { STEPS, pause, stage } from "../lib/aim-stack-page.mjs";

const MOUNT_ID = "trial-mount-das";

export default {
  name: "aim — a rider on its mount: Tab reaches the one of the pair Foundry does not highlight, the click takes it, GM and player",
  players: true,

  async run(ctx) {
    const s = await stage(ctx, { w: 3, h: 3, tokens: [{ name: "Mount", i: 0, j: 0, side: 2 }, { name: "Rider", i: 2, j: 0 }],
      // The creature can be mounted by anyone the scenario forces on it: a lent item whose rule is set in the world's overlay.
      before: async ({ actorId, script }) => {
        await ctx.call("upsert-actor-item", { actorId, itemData: { name: "Trial: mount", type: "feat", img: "icons/svg/upgrade.svg", system: { identifier: MOUNT_ID } },
          match: { path: "system.identifier", value: MOUNT_ID } });
        ctx.restore(() => script(`const a = game.actors.get(A.actorId); const ids = a.items.filter(i => i.system?.identifier === A.id).map(i => i.id); if ( ids.length ) await a.deleteEmbeddedDocuments("Item", ids); return true;`,
          { actorId, id: MOUNT_ID }));
        const { before } = await ctx.engine("overrideContent", { identifier: MOUNT_ID, entry: { mount: {} } });
        ctx.restore(() => ctx.engine("overrideContent", { identifier: MOUNT_ID, entry: before }));
      } });
    if ( !s ) return;
    if ( !ctx.expect(!!s.items.attack, `the Wizard has a ranged attack (${s.items.attack?.name ?? "none"})`) ) return;
    ctx.restore(() => ctx.engine("mount", { action: "dismount", tokenId: s.ids.Rider }).catch(() => null));
    const up = await ctx.engine("mount", { action: "mount", tokenId: s.ids.Rider, targetId: s.ids.Mount }, { timeoutMs: 60000 });
    await pause(1200);
    if ( !ctx.expect(up.done === true, "the rider mounts") ) return;
    const centre = { x: s.at.x + s.at.size, y: s.at.y + s.at.size };
    const corner = { x: s.at.x + (s.at.size * 0.2), y: s.at.y + (s.at.size * 0.2) };

    for ( const [who, run] of s.sides ) {
      const a = await run(STEPS, { point: centre, steps: [["aim", "attack"], ["snap", "over"], ["click"], ["launched", "use"], ["close"]] });
      const top = a.over.hover;
      const other = (top === "Rider") ? "Mount" : "Rider";
      ctx.log(`${who}: at the centre of the pair Foundry highlights the ${top}`);
      ctx.expect(a.opened && [...a.over.pile].sort().join() === "Mount,Rider" && (a.over.pile[0] === top), `${who}: the rider and its mount are both in the pile, the highlighted one first (${a.over.pile.join(", ")})`);
      ctx.expect(new RegExp(`${top} \\(1/2\\).*Tab`).test(a.over.line ?? ""), `${who}: the banner names it, 1/2, and the key (« ${a.over.line} »)`);
      ctx.expect((a.use?.targets ?? []).join() === top, `${who}: with no key the click takes the highlighted one (${JSON.stringify(a.use)})`);

      const b = await run(STEPS, { point: centre, steps: [["aim", "attack"], ["tab", "tab"], ["snap", "chosen"], ["click"], ["launched", "use"], ["close"]] });
      ctx.expect(b.tab.prevented && (b.chosen.chosen === other) && (b.chosen.frame === other), `${who}: Tab chooses the other one of the pair, framed (${b.chosen.chosen}, frame ${b.chosen.frame})`);
      ctx.expect(new RegExp(`${other} \\(2/2\\)`).test(b.chosen.line ?? ""), `${who}: the banner names it, 2/2 (« ${b.chosen.line} »)`);
      ctx.expect((b.use?.targets ?? []).join() === other, `${who}: the click launches the attack on it (${JSON.stringify(b.use)})`);

      const c = await run(STEPS, { point: corner, steps: [["aim", "attack"], ["snap", "over"], ["tab", "tab"], ["snap", "pressed"], ["close"]] });
      ctx.expect((c.over.pile.join() === "Mount") && (c.over.line === null), `${who}: at a corner the rider does not cover, the mount is alone: no line (${c.over.pile.join(", ")}; « ${c.over.line} »)`);
      ctx.expect(c.tab.reached && (c.pressed.chosen === null) && (c.pressed.frame === null), `${who}: there Tab is not taken, it reaches Foundry: no choice, no frame (${JSON.stringify(c.tab)})`);
      await s.back();
    }
  }
};
