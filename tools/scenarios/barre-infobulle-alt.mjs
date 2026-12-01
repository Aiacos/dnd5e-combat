/**
 * Combat UI §80 (calliban, Discord #support, 2026-11-29): Alt held over the Bar shows each slot's full tooltip; once Alt is
 * released, EVERY slot visited goes back to its short tooltip, not only the last one hovered. Played only when Combat UI is
 * active, on the « Arène de test », Sylaene's Bar (her token controlled by the GM).
 *  1. Alt down, three slots hovered: each takes the full tooltip; Alt up: all three short again.
 *  2. Alt down, two slots hovered, the window loses the focus (Alt-Tab never sends the keyup): both short again.
 *  3. « Always full tooltips » on (`barFullTooltips`): Alt up restores nothing, the slots stay full.
 * Keyboard and pointer events are dispatched in the GM page (the bench has no real keyboard); what is read is each slot's
 * `data-tooltip-html`, the attribute the core tooltip manager shows.
 * Restored: the token's control, the client setting.
 */
const UI_ID = "darsh-dnd-ui";

export default {
  name: "Combat UI Bar: slots hovered with Alt held go back to the short tooltip on Alt release or focus loss (Combat UI §80)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene missing: not applicable"); return; }
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}` }))?.result;
    if ( !(await script(`return !!game.modules.get("${UI_ID}")?.active;`)) ) { ctx.log("Combat UI not active: not applicable"); return; }
    const druid = await ctx.token("Sylaene");

    const full0 = await script(`return game.settings.get("${UI_ID}", "barFullTooltips");`);
    ctx.restore(() => script(`await game.settings.set("${UI_ID}", "barFullTooltips", A.v); return true;`, { v: full0 }));
    ctx.restore(() => script(`canvas.tokens.releaseAll(); return true;`));
    await script(`await game.settings.set("${UI_ID}", "barFullTooltips", false); return true;`);

    // Sylaene's Bar: control her token, wait for slots that have something to describe.
    const ready = await script(`
      canvas.tokens.releaseAll();
      canvas.tokens.get(A.id)?.control({ releaseOthers: true });
      for ( const end = Date.now() + 10000; Date.now() < end; await new Promise(r => setTimeout(r, 200)) ) {
        const bar = game.modules.get("${UI_ID}").api.bar;
        const cells = bar?.element ? [...bar.element.querySelectorAll(".ddu-cell[data-ref]")] : [];
        if ( (bar?.actor?.id === canvas.tokens.get(A.id)?.actor?.id) && (cells.length >= 3) ) return { cells: cells.length };
      }
      return null;`, { id: druid.id });
    ctx.expect(!!ready, `Sylaene's Bar is shown with at least three slots (${JSON.stringify(ready)})`);
    if ( !ready ) return;

    /**
     * Alt down, hover `count` slots in turn (pointerover with altKey, as the mouse does while Alt is held), then `release`
     * ("keyup" or "blur"). Returns, per slot, whether it held the full tooltip while Alt was down and whether it is short after.
     */
    const play = (count, release) => script(`
      const bar = game.modules.get("${UI_ID}").api.bar;
      const pause = ms => new Promise(r => setTimeout(r, ms));
      // Slots whose full tooltip differs from the short one (an item with a description), fresh from a render.
      bar.render?.();
      await pause(400);
      const all = [...bar.element.querySelectorAll(".ddu-cell[data-ref]")];
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt", altKey: true, bubbles: true }));
      const visited = [];
      for ( const cell of all ) {
        if ( visited.length >= A.count ) break;
        const short = cell.dataset.tooltipHtml;
        const prev = visited.at(-1)?.cell ?? null;
        if ( prev ) prev.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, altKey: true, relatedTarget: cell }));
        cell.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, altKey: true, relatedTarget: prev }));
        await pause(500);
        const full = cell.dataset.tooltipHtml;
        if ( full && (full !== short) ) visited.push({ cell, short, full });
      }
      const during = visited.map(v => v.cell.dataset.tooltipHtml === v.full);
      if ( A.release === "blur" ) window.dispatchEvent(new Event("blur"));
      else document.dispatchEvent(new KeyboardEvent("keyup", { key: "Alt", altKey: false, bubbles: true }));
      await pause(300);
      const after = visited.map(v => v.cell.dataset.tooltipHtml === v.short);
      visited.at(-1)?.cell.dispatchEvent(new PointerEvent("pointerout", { bubbles: true }));
      return { visited: visited.length, during, after, refs: visited.map(v => v.cell.dataset.ref) };`, { count, release });

    // 1. Alt released over the last of three slots.
    let r = await play(3, "keyup");
    ctx.log(`1. keyup: ${JSON.stringify(r)}`);
    ctx.expect(r?.visited === 3, `1. three slots took the full tooltip with Alt held (${r?.visited})`);
    ctx.expect(r?.during.every(Boolean), `1. each slot held its full tooltip while Alt was down (${JSON.stringify(r?.during)})`);
    ctx.expect((r?.after.length === 3) && r.after.every(Boolean), `1. Alt up: every slot visited is short again (${JSON.stringify(r?.after)})`);

    // 2. The window loses the focus (Alt-Tab) instead of a keyup.
    r = await play(2, "blur");
    ctx.log(`2. blur: ${JSON.stringify(r)}`);
    ctx.expect((r?.after.length === 2) && r.after.every(Boolean), `2. focus lost: both slots short again (${JSON.stringify(r?.after)})`);

    // 3. Full tooltips always on: nothing to restore.
    await script(`await game.settings.set("${UI_ID}", "barFullTooltips", true); return true;`);
    r = await play(2, "keyup");
    ctx.log(`3. always full: ${JSON.stringify(r)}`);
    ctx.expect((r?.visited === 2) && r.after.every(v => !v), `3. « always full tooltips »: the slots stay full after Alt up (${JSON.stringify(r?.after)})`);
  }
};
