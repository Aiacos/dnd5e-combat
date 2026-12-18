/**
 * Issue #460, spec MENU.md MNU-30 to MNU-33, MNU-38, MNU-40 (step 3a): the Token HUD controls on the right of an actor's context
 * menu. The GM holds one creature token; the menu of another creature is opened through the public `api.ui.showTokenMenu`, and the
 * column's buttons are clicked as the GM does:
 *  1. setting off: no column; on, with the six buttons at their default: the combat control only (MNU-30);
 *  2. every box ticked: front or back, lock, configure, visibility, target, combat, in the Token HUD's order, with the core's labels;
 *  3. each control acts on the menu's token only — the token in hand never changes, stays the only one controlled (MNU-33):
 *     combat (in, then out), target (on, then off), visibility, lock, front or back (above every token, then below);
 *     the menu stays open after each click and shows the new state (aria-pressed);
 *  4. configure closes the menu and opens the token's configuration;
 *  5. the GM's own token has the column too; a corpse does not (MNU-01, MNU-31);
 *  6. the menu with its column stays inside the window (MNU-40).
 * Restored: the settings, the token's combat, target, visibility, lock and sort, the dead status, the windows and the menu closed.
 */
const MODULE_ID = "dnd5e-combat";
const BOXES = ["actorMenuHudSort", "actorMenuHudLock", "actorMenuHudConfig", "actorMenuHudVisibility", "actorMenuHudTarget", "actorMenuHudCombat"];
// The fields and palettes (steps 3b, 3c) are played by menu-hud-niveaux and menu-hud-etats: unticked here.
const LATER = ["actorMenuHudElevation", "actorMenuHudLevels", "actorMenuHudBars", "actorMenuHudStatuses", "actorMenuHudMovement"];
const SETTINGS = ["actorMenuHud", ...BOXES, ...LATER];

/** Opens the menu of `targetId` for `meId` and reads its column. */
const OPEN = `
const pause = ms => new Promise(r => setTimeout(r, ms));
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
await pause(100);
canvas.tokens.releaseAll();
canvas.tokens.get(A.meId).control({ releaseOthers: true });
game.modules.get("${MODULE_ID}").api.ui.showTokenMenu(canvas.tokens.get(A.targetId));
await pause(200);
return READ(A.targetId);
`;

/** What the open menu's column shows and the state of the menu's token and of the token in hand. */
const READ = `
function READ(id) {
  const menu = document.querySelector(".dnd5e-combat-menu");
  const column = menu?.querySelector(":scope > .hud-column");
  const doc = canvas.tokens.get(id)?.document;
  const me = canvas.tokens.get(A.meId)?.document;
  const box = r => r && { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) };
  const m = menu?.getBoundingClientRect(), c = column?.getBoundingClientRect();
  return { menu: !!menu, column: !!column,
    controls: column ? [...column.querySelectorAll("button")].map(b => ({ id: b.dataset.control, label: b.getAttribute("aria-label"),
      pressed: b.getAttribute("aria-pressed") })) : [],
    entries: menu ? menu.querySelectorAll(":scope > button").length : 0,
    inside: !!m && [m, c].filter(Boolean).every(r => (r.left >= 0) && (r.top >= 0) && (r.right <= window.innerWidth) && (r.bottom <= window.innerHeight)),
    rects: { menu: box(m), column: box(c), window: [window.innerWidth, window.innerHeight] },
    token: doc ? { combat: !!doc.inCombat, targeted: !!doc.object?.isTargeted, hidden: !!doc.hidden, locked: !!doc.locked, sort: doc.sort } : null,
    me: me ? { combat: !!me.inCombat, targeted: !!me.object?.isTargeted, hidden: !!me.hidden, locked: !!me.locked, sort: me.sort } : null,
    controlled: canvas.tokens.controlled.map(t => t.id) };
}
`;

/** Clicks the column's control `control` of the open menu, waits, reads again. */
const CLICK = `
const button = document.querySelector(\`.dnd5e-combat-menu .hud-column button[data-control="\${A.control}"]\`);
if ( !button ) return { missing: true, ...READ(A.targetId) };
button.click();
for ( let i = 0; (i < 40) && button.disabled; i++ ) await new Promise(r => setTimeout(r, 50));
await new Promise(r => setTimeout(r, 250));
return READ(A.targetId);
`;

export default {
  name: "actor menu: Token HUD controls on the right — combat, target, visibility, lock, front or back, configure on the menu's token only (issue #460)",

  async run(ctx) {
    await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${READ}\n${code}` }))?.result;
    const all = await script(`return canvas.tokens.placeables.filter(t => t.actor && t.visible && ["character", "npc"].includes(t.actor.type)
      && !t.actor.statuses.has("dead") && !t.document.hidden && !t.document.locked).map(t => ({ id: t.id, name: t.name, type: t.actor.type }));`);
    const me = all.find(t => t.type === "character") ?? all[0];
    const other = all.find(t => (t !== me) && (t.type === "npc")) ?? all.find(t => t !== me);
    if ( !me || !other ) { ctx.log("fewer than two creatures on the scene: not applicable"); return; }
    ctx.log(`in hand: ${me.name}; menu of: ${other.name}`);
    const args = { meId: me.id, targetId: other.id };

    // Restore: settings, then the token's state as it was, the combats this scenario created, the windows.
    const settings0 = {};
    for ( const key of SETTINGS ) settings0[key] = (await ctx.engine("setting", { key })).now;
    const state0 = await script(`const d = canvas.tokens.get(A.targetId).document;
      return { hidden: d.hidden, locked: d.locked, sort: d.sort, wasInCombat: !!d.inCombat, combats: game.combats.map(c => c.id) };`, args);
    ctx.restore(async () => {
      for ( const [key, value] of Object.entries(settings0) ) await ctx.engine("setting", { key, value });
      await script(`
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        const t = canvas.tokens.get(A.targetId);
        if ( t?.isTargeted ) t.setTarget(false, { releaseOthers: false });
        for ( const c of game.combats.filter(c => !A.combats.includes(c.id)) ) await c.delete();
        for ( const c of game.combats ) {
          const ids = c.combatants.filter(x => x.tokenId === A.targetId).map(x => x.id);
          if ( ids.length && !A.wasInCombat ) await c.deleteEmbeddedDocuments("Combatant", ids);
        }
        if ( t ) await t.document.update({ hidden: A.hidden, locked: A.locked, sort: A.sort });
        for ( const app of foundry.applications.instances.values() ) if ( app.document === t?.document ) await app.close();
        canvas.tokens.releaseAll();
        return true;`, { ...args, ...state0 });
    });
    const open = (targetId=other.id) => script(OPEN, { ...args, targetId });
    const click = control => script(CLICK, { ...args, control });
    const unchanged = (r, before) => (JSON.stringify(r.me) === JSON.stringify(before.me)) && (r.controlled.length === 1) && (r.controlled[0] === me.id);

    // 1. Off, then on with the six buttons at their default.
    for ( const key of LATER ) await ctx.engine("setting", { key, value: false });
    await ctx.engine("setting", { key: "actorMenuHud", value: false });
    let r = await open();
    ctx.expect(r.menu && !r.column, "setting off: no column");
    await ctx.engine("setting", { key: "actorMenuHud", value: true });
    for ( const key of BOXES ) await ctx.engine("setting", { key, value: key === "actorMenuHudCombat" });
    r = await open();
    ctx.expect(r.column && (r.controls.map(c => c.id).join() === "combat"), `on, the six buttons at their default: the combat control only (${r.controls.map(c => c.id).join(", ")})`);

    // 2. Every box ticked.
    for ( const key of BOXES ) await ctx.engine("setting", { key, value: true });
    r = await open();
    ctx.log(`controls: ${r.controls.map(c => `${c.id} « ${c.label} »`).join(", ")}`);
    ctx.expect(r.controls.map(c => c.id).join() === "sort,lock,config,visibility,target,combat", "every box ticked: the six controls, in the Token HUD's order");
    ctx.expect(r.controls.every(c => c.label && !c.label.startsWith("HUD.")), "each control carries the core's label");
    ctx.expect(r.inside, `the menu and its column stay inside the window (${JSON.stringify(r.rects)})`);
    if ( r.token.combat || r.me.combat ) { ctx.log("a token is already in a combat: the combat case is not played"); }

    // 3. Each control on the menu's token only.
    const base = r;
    const step = async (control, check, label) => {
      const after = await click(control);
      ctx.expect(!after.missing && after.menu && check(after), `${label} (${JSON.stringify(after.token)})`);
      ctx.expect(unchanged(after, base), `${control}: the token in hand is unchanged and stays the only one controlled`);
      return after;
    };
    if ( !base.token.combat && !base.me.combat ) {
      r = await step("combat", x => x.token.combat && (x.controls.find(c => c.id === "combat")?.pressed === "true"), "combat: the token enters the combat, the button shows it");
      r = await step("combat", x => !x.token.combat, "combat again: it leaves");
    }
    r = await step("target", x => x.token.targeted && (x.controls.find(c => c.id === "target")?.pressed === "true"), "target: targeted");
    r = await step("target", x => !x.token.targeted, "target again: untargeted");
    r = await step("visibility", x => x.token.hidden, "visibility: hidden");
    r = await step("visibility", x => !x.token.hidden, "visibility again: shown");
    r = await step("lock", x => x.token.locked, "lock: locked");
    r = await step("lock", x => !x.token.locked, "lock again: unlocked");
    const tops = await script(`const s = canvas.scene.tokens.filter(t => t.id !== A.targetId).map(t => t.sort);
      return { top: Math.max(...s), bottom: Math.min(...s) };`, args);
    r = await step("sort", x => x.token.sort > tops.top, `front or back: above every other token (top was ${tops.top})`);
    r = await step("sort", x => x.token.sort < tops.bottom, `front or back again: below every other token (bottom was ${tops.bottom})`);

    // 4. Configure.
    r = await script(`${CLICK.replace("return READ(A.targetId);", "")}
      const doc = canvas.tokens.get(A.targetId).document;
      const open = [...foundry.applications.instances.values()].some(app => app.document === doc && app.rendered);
      return { ...READ(A.targetId), configOpen: open };`, { ...args, control: "config" });
    ctx.expect(!r.menu && r.configOpen, "configure: the menu closes, the token's configuration opens");
    await script(`for ( const app of foundry.applications.instances.values() ) if ( app.document === canvas.tokens.get(A.targetId).document ) await app.close();
      return true;`, args);

    // 5. Own token; a corpse.
    r = await open(me.id);
    ctx.expect(r.column, "the GM's own token has the column too");
    await script(`await canvas.tokens.get(A.targetId).actor.toggleStatusEffect("dead", { active: true, overlay: true }); return true;`, args);
    ctx.restore(() => script(`const a = canvas.tokens.get(A.targetId)?.actor; if ( a?.statuses.has("dead") ) await a.toggleStatusEffect("dead", { active: false });
      return true;`, args));
    r = await open();
    ctx.expect(r.menu && !r.column, "a corpse's menu has no column");
    await script(`await canvas.tokens.get(A.targetId).actor.toggleStatusEffect("dead", { active: false }); return true;`, args);
  }
};
