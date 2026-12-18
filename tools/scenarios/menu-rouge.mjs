/**
 * Issue #460, spec MENU.md MNU-20 to MNU-22: the user setting "Offensive actions in red" (`actorMenuOffensiveRed`). The GM holds one
 * creature token; the menu of another creature is opened through the public `api.ui.showTokenMenu` and its buttons are read:
 *  1. setting off: no entry is marked, whatever the target;
 *  2. setting on, a hostile creature: the attacks (and the other offensive entries) wear the class and the red, with a bar on their
 *     left; « Observe » and the GM's entries do not; hovered, an offensive entry takes the menu's ink again (its CSS rule read as
 *     loaded: the bench's Chrome has no keyboard focus);
 *  3. setting on, a creature that is not hostile: the calm menu has nothing red; Shift pressed reveals the offensive entries, and
 *     every red entry is one of them (a neighbour module's entry is red only if it says so); Shift released hides them;
 *  4. a refused offensive entry (out of range, another level…) stays greyed — played when the menu has one;
 *  5. the unarmed choice (unarmed strike, Grapple, Shove) shows its offensive entries in red — played when the menu has it.
 * Restored: the setting, the menu closed, the token control.
 */
const MODULE_ID = "dnd5e-combat";
const SETTING = "actorMenuOffensiveRed";
const RED = "rgb(240, 136, 120)";

/** Opens the menu of `targetId` for `meId` (closing any open one) and reads its buttons. */
const OPEN = `
const pause = ms => new Promise(r => setTimeout(r, ms));
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
await pause(100);
canvas.tokens.releaseAll();
canvas.tokens.get(A.meId).control({ releaseOthers: true });
game.modules.get("${MODULE_ID}").api.ui.showTokenMenu(canvas.tokens.get(A.targetId));
await pause(200);
return READ();
`;

/** Reads the open menu: one row per button (text, classes, icon, colour, bar, opacity). */
const READ = `
function READ() {
  const menu = document.querySelector(".dnd5e-combat-menu");
  if ( !menu ) return { menu: false, rows: [] };
  const rows = [...menu.querySelectorAll(":scope > button")].map(b => {
    const style = getComputedStyle(b);
    return { label: b.textContent.trim(), offensive: b.classList.contains("offensive"), refused: b.classList.contains("refused"),
      icon: b.querySelector("i")?.className ?? "", color: style.color, bar: style.boxShadow, opacity: Number(style.opacity) };
  });
  return { menu: true, hint: !!menu.querySelector(".hint"), rows };
}
`;

/** A Shift key event on the open menu, then what it shows. */
const SHIFT = `
document.dispatchEvent(new KeyboardEvent(A.type, { key: "Shift", shiftKey: A.type === "keydown", bubbles: true }));
await new Promise(r => setTimeout(r, 150));
return READ();
`;

/** Clicks the entry with `label` (a choice opens its own menu) and reads what is open after. */
const CLICK = `
const button = [...document.querySelectorAll(".dnd5e-combat-menu > button")].find(b => b.textContent.trim() === A.label);
if ( !button ) return { menu: false, rows: [] };
button.click();
await new Promise(r => setTimeout(r, 200));
return READ();
`;

export default {
  name: "actor menu: « Offensive actions in red » — attacks red with a bar, the rest unchanged, Shift reveals exactly the red ones (issue #460)",

  async run(ctx) {
    await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${READ}\n${code}` }))?.result;
    const all = await script(`return canvas.tokens.placeables.filter(t => t.actor && t.visible && ["character", "npc"].includes(t.actor.type)
      && !t.actor.statuses.has("dead")).map(t => ({ id: t.id, name: t.name, disposition: t.document.disposition, type: t.actor.type }));`);
    const me = all.find(t => t.type === "character") ?? all[0];
    const foe = all.find(t => (t !== me) && (t.disposition * me?.disposition === -1));
    const calm = all.find(t => (t !== me) && (t.disposition === me?.disposition));
    if ( !me || !foe ) { ctx.log("no hostile creature facing a creature in hand: not applicable"); return; }
    ctx.log(`in hand: ${me.name}; hostile: ${foe.name}; same side: ${calm?.name ?? "none"}`);

    const before = (await ctx.engine("setting", { key: SETTING })).now;
    ctx.restore(async () => {
      await ctx.engine("setting", { key: SETTING, value: before });
      await script(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); canvas.tokens.releaseAll(); return true;`);
    });
    const open = targetId => script(OPEN, { meId: me.id, targetId });
    const red = row => row.offensive && (row.color === RED) && row.bar.includes(RED);
    const names = rows => rows.map(r => r.label).join(" | ");

    // 1. Off: nothing marked.
    await ctx.engine("setting", { key: SETTING, value: false });
    let r = await open(foe.id);
    ctx.log(`off, ${foe.name}: ${names(r.rows)}`);
    ctx.expect(r.menu && r.rows.length && !r.rows.some(x => x.offensive), "setting off: no entry is marked offensive");

    // 2. On, a hostile creature.
    await ctx.engine("setting", { key: SETTING, value: true });
    r = await open(foe.id);
    const offensive = r.rows.filter(x => x.offensive);
    ctx.log(`on, ${foe.name}: red = ${names(offensive)}; other = ${names(r.rows.filter(x => !x.offensive))}`);
    const attacks = r.rows.filter(x => /fa-sword|fa-bow-arrow/.test(x.icon) && !x.refused);
    ctx.expect(attacks.length > 0, `the menu of ${foe.name} has weapon attacks (${attacks.length})`);
    ctx.expect(attacks.every(red), "each weapon attack is red, its icon too, with a bar on its left");
    const quiet = r.rows.filter(x => /fa-eye|fa-gear/.test(x.icon));
    ctx.expect(quiet.length && quiet.every(x => !x.offensive && (x.color !== RED) && !x.bar.includes(RED)), `« ${names(quiet)} » stay unchanged`);
    // Hovered or focused: the bench's Chrome never has the keyboard focus (no :hover, no :focus-visible), so the rule is read as loaded.
    const hovered = await script(`
      // Foundry imports module sheets into a cascade layer ("@import … layer(modules)", core templates/views/layouts): the search
      // follows imports and nested rules.
      const find = rules => {
        for ( const rule of rules ) {
          if ( rule.selectorText?.includes("button.offensive:hover") ) return { color: rule.style.color, bar: rule.style.boxShadow };
          let nested = null;
          try { nested = rule.styleSheet?.cssRules ?? rule.cssRules ?? null; } catch { nested = null; }   // another origin: not ours
          const inner = nested ? find(nested) : null;
          if ( inner ) return inner;
        }
        return null;
      };
      for ( const sheet of document.styleSheets ) {
        let rules;
        try { rules = sheet.cssRules; } catch { continue; }   // a sheet from another origin cannot be read: not ours
        const found = find(rules);
        if ( found ) return found;
      }
      return null;`);
    ctx.expect(hovered && hovered.color.includes("--das-ink") && hovered.bar.includes("--das-offensive"),
      `hovered or focused, an offensive entry takes the menu's ink and keeps its bar (rule loaded: ${hovered?.color}; ${hovered?.bar})`);

    // 4. A refused offensive entry stays greyed.
    const refused = r.rows.find(x => x.offensive && x.refused);
    if ( refused ) ctx.expect(refused.opacity < 0.7, `a refused offensive entry stays greyed (« ${refused.label} », opacity ${refused.opacity})`);
    else ctx.log("no refused offensive entry in this menu: greyed case not played");

    // 5. The unarmed choice.
    const choice = r.rows.find(x => x.offensive && x.icon.includes("fa-hand-fist") && (r.rows.filter(y => y.icon.includes("fa-hand-fist")).length === 1));
    if ( choice ) {
      const sub = await script(CLICK, { label: choice.label });
      ctx.log(`« ${choice.label} »: ${names(sub.rows)}`);
      if ( sub.rows.length > 1 ) {
        ctx.expect(sub.rows.filter(x => !x.icon.includes("fa-hand-holding")).every(red), "its choice menu shows the unarmed strike, Grapple and Shove in red");
        ctx.expect(sub.rows.filter(x => x.icon.includes("fa-hand-holding")).every(x => !x.offensive), "« Release », if there, is not red");
      }
      else ctx.log("the unarmed entry is a single action here: choice menu not played");
    }
    else ctx.log("no unarmed entry in this menu: choice case not played");

    // 3. A creature that is not hostile: Shift reveals exactly the red entries.
    if ( !calm ) { ctx.log("no creature on the same side: Shift case not played"); return; }
    r = await open(calm.id);
    ctx.log(`on, ${calm.name}, calm: ${names(r.rows)}`);
    if ( !r.hint ) { ctx.log(`${calm.name}'s menu hides nothing: Shift case not played`); return; }
    ctx.expect(!r.rows.some(x => x.offensive), "the calm menu of a creature that is not hostile has nothing red");
    const shown = await script(SHIFT, { type: "keydown" });
    const added = shown.rows.filter(x => !r.rows.some(y => (y.label === x.label) && (y.icon === x.icon)));
    ctx.log(`Shift: added = ${names(added)}; red = ${names(shown.rows.filter(x => x.offensive))}`);
    ctx.expect(added.length > 0, `Shift reveals ${added.length} entries`);
    const redShown = shown.rows.filter(x => x.offensive);
    ctx.expect(redShown.length && redShown.every(x => added.includes(x)), "every red entry is one Shift revealed");
    ctx.expect(added.filter(x => /fa-sword|fa-bow-arrow|fa-hand-fist|fa-handshake-angle/.test(x.icon)).every(red),
      "the revealed attacks, unarmed strike and Help are red");
    const plain = added.filter(x => !x.offensive);
    if ( plain.length ) ctx.log(`revealed but not red (a neighbour module's entries that do not say they are offensive): ${names(plain)}`);
    const hidden = await script(SHIFT, { type: "keyup" });
    ctx.expect(!hidden.rows.some(x => x.offensive) && hidden.hint, "Shift released: hidden again, nothing red");
  }
};
