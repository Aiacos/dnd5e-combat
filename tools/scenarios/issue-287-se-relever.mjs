/**
 * Issue #287: standing up from the token menu showed "undefined stands up (undefined HP)" over the token — `standUp` used the key of
 * the return to HP (`Relever.Fait`, {name} and {hp}) without its values. The Fighter is laid Prone out of combat, stands up through
 * the same function as the menu entry (`stand`), and the floating text it shows (hook `dnd5e-combat.notice`, on the GM client) is read:
 * it names the token and says nothing of HP. Restored: Prone, the listener.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "issue-287 — standing up names the creature (no « undefined »)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const name = ["Guerrier", "Bramo"].find(n => tokens.some(t => t.name === n));
    if ( !name ) { ctx.log("no PC (Guerrier, Bramo) on the scene: not applicable"); return; }
    const pc = await ctx.token(name);
    ctx.restore(() => ctx.removeStatusEffects(pc, "prone").catch(() => {}));

    await ctx.call("run-script", { code: `
      window.__das287 = [];
      if ( !window.__das287Hook ) window.__das287Hook = Hooks.on("${MODULE_ID}.notice", d => window.__das287.push(d));
      return true;` });
    ctx.restore(() => ctx.call("run-script", { code: `
      if ( window.__das287Hook ) Hooks.off("${MODULE_ID}.notice", window.__das287Hook);
      delete window.__das287Hook; delete window.__das287; return true;` }).catch(() => {}));

    await ctx.call("set-status", { tokenId: pc.id, statusId: "prone", active: true });
    await pause(500);
    const s = await ctx.engine("stand", { tokenId: pc.id });
    ctx.expect(s.offered && s.stood, `${pc.name} Prone: standing up offered and done (${JSON.stringify(s)})`);
    await pause(300);
    const seen = (await ctx.call("run-script", { code: `return (window.__das287 ?? []).map(d => ({ text: d.text, kind: d.kind }));` }))?.result ?? [];
    const text = seen.find(d => d.kind === "gain")?.text ?? "";
    ctx.expect(!!text, `a floating text is shown (${JSON.stringify(seen)})`);
    ctx.expect(!/undefined/.test(text), `no « undefined » in it: « ${text} »`);
    ctx.expect(text.includes(pc.name), `it names the token (${pc.name}): « ${text} »`);
    ctx.expect(!/\b(HP|PV|PF)\b/.test(text), `it says nothing of hit points: « ${text} »`);
  }
};
