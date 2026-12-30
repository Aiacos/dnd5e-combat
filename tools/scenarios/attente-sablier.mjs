/**
 * §381 (issue #35): who the table is waiting for — Arena, the Zombie. The GM's client opens a real engine window
 * (`timedWait`, the one used for Reactions and choices), marked for the Zombie.
 *  1. Open: a "reaction" wait in the GM's name, on the Zombie's token, with its timeout, without anything of what it asks;
 *     answered (`answer-dialog`): the wait ends.
 *  2. Left unanswered (short timeout): it resolves by itself and the wait ends.
 *  3. Cancelled (window closed without choosing): the wait ends.
 * The hourglass drawing and what a player sees of it are checked in the browser (only one client here).
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "attente — sablier : publiée à l'ouverture, retirée à la réponse, au délai, à l'annulation",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Zombi") ) { ctx.log("Zombi required: not applicable"); return; }
    const zombie = await ctx.token("Zombi");
    const list = async () => (await ctx.engine("awaiting", { action: "list" })) ?? [];
    const ours = async () => (await list()).filter(e => e.token?.endsWith(`Token.${zombie.id}`));
    const result = () => ctx.engine("awaiting", { action: "result" });
    const probeDialog = async (ms=8000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => /DAS awaiting probe/.test(w.title ?? ""));
        if ( d ) return d;
      }
      return null;
    };
    const settled = async (ms=20000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(300) ) {
        const r = await result();
        if ( r.done ) return r;
      }
      return result();
    };
    ctx.restore(async () => {
      const d = await probeDialog(500);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "no" }).catch(() => {});
    });

    // 1. Answered.
    await ctx.engine("awaiting", { action: "open", tokenId: zombie.id, kind: "reaction", seconds: 30 });
    const open = await ours();
    ctx.expect(open.length === 1, `one pending wait published for the Zombi (${open.length})`);
    const e = open[0] ?? {};
    ctx.expect(e.kind === "reaction" && e.gm === true && e.seconds === 30, `kind « reaction », GM's window, 30 s delay (${e.kind}, ${e.gm}, ${e.seconds})`);
    const keys = Object.keys(e).sort().join(",");
    ctx.expect(keys === "actor,gm,id,kind,player,refreshed,seconds,since,token,userId,userName", `nothing but the public shape (${keys})`);
    ctx.expect(!JSON.stringify(e).includes("probe"), "nothing of what the window asks");
    const d1 = await probeDialog();
    if ( ctx.expect(!!d1, "the window is open at the GM's") ) await ctx.call("answer-dialog", { id: d1.id, button: "yes" });
    const r1 = await settled();
    ctx.expect(r1.value === "yes", `the answer comes back (${r1.value})`);
    ctx.expect(!(await ours()).length, "answered: the wait is removed");

    // 2. Timeout.
    await ctx.engine("awaiting", { action: "open", tokenId: zombie.id, kind: "choice", seconds: 3 });
    ctx.expect((await ours()).length === 1, "delay: a wait published");
    const r2 = await settled(12000);
    ctx.expect(r2.value === "timeout", `at the end of the delay, the default answer (${r2.value})`);
    ctx.expect(!(await ours()).length, "delay: the wait is removed");

    // 3. Cancelled.
    await ctx.engine("awaiting", { action: "open", tokenId: zombie.id, kind: "roll", seconds: 30 });
    const d3 = await probeDialog();
    if ( ctx.expect(!!d3, "cancellation: the window is open") ) await ctx.call("answer-dialog", { id: d3.id, close: true }).catch(async () => {
      await ctx.call("answer-dialog", { id: d3.id, button: "no" });
    });
    await settled();
    ctx.expect(!(await ours()).length, "cancelled: the wait is removed");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
