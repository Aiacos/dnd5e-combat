/**
 * Issue #460, spec MENU.md MNU-37, MNU-40, MNU-41 (step 3c): the statuses palette of the Token HUD column on an actor's context menu,
 * by dnd5e's rule for its Token HUD (dnd5e 6.1.2 `TokenHUD5e#onToggleEffect`). The GM holds one creature; another creature's menu
 * is opened through the public `api.ui.showTokenMenu`, and the palette's images are clicked (left: `click`, right: `contextmenu`):
 *  1. the palette lists the statuses Foundry's Token HUD lists for this actor, in its order; it stays inside the window; the
 *     quick-conditions drawer stays the menu's last child (MNU-41);
 *  2. Prone: a left click sets it (marked, the palette stays open), a left click removes it; a right click sets it as overlay
 *     (framed), a left click removes it;
 *  3. Exhaustion: left, left, right, right — levels 1, 2, 1, 0, the image of the current level shown;
 *  4. Concentration: a left click while not concentrating sets it; a left click while concentrating ends it;
 *  5. Poisoned from two effects: a click opens dnd5e's « which source » window and removes nothing by itself;
 *  6. the creature in hand never changes and stays the only one controlled (MNU-33);
 *  7. on an UNLINKED creature (its effects live in the token's ActorDelta), the open palette follows a status set and removed from
 *     outside the column, without reopening.
 * Restored: the settings, every effect the scenario created, the window closed, the menu closed.
 */
const BOXES = ["actorMenuHudElevation", "actorMenuHudLevels", "actorMenuHudSort", "actorMenuHudLock", "actorMenuHudConfig",
  "actorMenuHudBars", "actorMenuHudVisibility", "actorMenuHudMovement", "actorMenuHudTarget", "actorMenuHudCombat"];
const SETTINGS = ["actorMenuHud", "actorMenuHudStatuses", ...BOXES];

const READ = `
function READ() {
  const menu = document.querySelector(".dnd5e-combat-menu");
  const column = menu?.querySelector(":scope > .hud-column");
  const palette = column?.querySelector(":scope > .hud-palette");
  const actor = canvas.scene.tokens.get(A.targetId)?.actor;
  const me = canvas.scene.tokens.get(A.meId)?.actor;
  const p = palette?.getBoundingClientRect();
  const exhaustion = actor?.effects.find(e => (e.type === "condition") && (e.system?.type === "exhaustion"));
  return { menu: !!menu, column: !!column, last: menu?.lastElementChild?.className ?? null,
    controls: column ? [...column.querySelectorAll(":scope > button")].map(b => b.dataset.control) : [],
    palette: palette ? { id: palette.dataset.palette, grid: palette.classList.contains("grid"),
      choices: [...palette.querySelectorAll("button")].map(b => ({ id: b.dataset.choice, active: b.classList.contains("active"),
        overlay: b.classList.contains("overlay"), img: b.querySelector("img")?.getAttribute("src") ?? "" })),
      inside: (p.left >= 0) && (p.top >= 0) && (p.right <= window.innerWidth) && (p.bottom <= window.innerHeight) } : null,
    statuses: [...(actor?.statuses ?? [])].sort(), effects: actor?.effects.map(e => e.id) ?? [],
    exhaustion: actor?.system.attributes.exhaustion ?? 0, exhaustionImg: exhaustion?.img ?? null,
    overlay: actor?.effects.some(e => e.statuses.has("prone") && e.getFlag("core", "overlay")) ?? false,
    me: me ? { statuses: [...me.statuses].sort(), effects: me.effects.size } : null,
    controlled: canvas.tokens.controlled.map(t => t.id) };
}
`;

const OPEN = `
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
await new Promise(r => setTimeout(r, 100));
canvas.tokens.releaseAll();
canvas.tokens.get(A.meId).control({ releaseOthers: true });
game.modules.get("dnd5e-combat").api.ui.showTokenMenu(canvas.tokens.get(A.targetId));
await new Promise(r => setTimeout(r, 200));
document.querySelector('.dnd5e-combat-menu .hud-column > button[data-control="statuses"]')?.click();
await new Promise(r => setTimeout(r, 200));
return READ();
`;

/** A left (`click`) or right (`contextmenu`) click on the status `status` of the open palette. */
const PICK = `
const entry = document.querySelector(\`.dnd5e-combat-menu .hud-palette button[data-choice="\${A.status}"]\`);
if ( !entry ) return { missing: true, ...READ() };
entry.dispatchEvent(A.right ? new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 })
  : new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
await new Promise(r => setTimeout(r, 700));
return READ();
`;

export default {
  name: "actor menu: Token HUD column, statuses palette by dnd5e's rule — prone, overlay, exhaustion, concentration, two sources (issue #460)",

  async run(ctx) {
    await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${READ}\n${code}` }))?.result;
    const all = await script(`return canvas.tokens.placeables.filter(t => t.actor && t.visible && ["character", "npc"].includes(t.actor.type)
      && !t.actor.statuses.size && !t.document.hidden).map(t => ({ id: t.id, name: t.name, type: t.actor.type, linked: t.document.actorLink,
      immune: [...(t.actor.system.traits?.ci?.value ?? [])] }));`);
    const me = all.find(t => t.type === "character") ?? all[0];
    // The menu's creature takes every status the steps set: none of them in its condition immunities (a zombie's Poisoned is
    // suppressed by dnd5e, 2026-12-18).
    const takes = t => !["prone", "exhaustion", "poisoned"].some(status => t.immune.includes(status));
    const other = all.find(t => (t !== me) && (t.type === "npc") && takes(t)) ?? all.find(t => (t !== me) && takes(t));
    if ( !me || !other ) { ctx.log("fewer than two creatures without a status: not applicable"); return; }
    ctx.log(`in hand: ${me.name}; menu of: ${other.name}`);
    const args = { meId: me.id, targetId: other.id };
    const open = () => script(OPEN, args);
    const pick = (status, right=false) => script(PICK, { ...args, status, right });

    const settings0 = {};
    for ( const key of SETTINGS ) settings0[key] = (await ctx.engine("setting", { key })).now;
    const before = await script("return READ();", args);
    ctx.restore(async () => {
      for ( const [key, value] of Object.entries(settings0) ) await ctx.engine("setting", { key, value });
      await script(`
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        for ( const app of [...foundry.applications.instances.values()] ) if ( app instanceof foundry.applications.api.DialogV2 ) await app.close();
        const actor = canvas.scene.tokens.get(A.targetId).actor;
        const ids = actor.effects.filter(e => !A.effects.includes(e.id)).map(e => e.id);
        if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
        canvas.tokens.releaseAll();
        return true;`, { ...args, effects: before.effects });
    });
    await ctx.engine("setting", { key: "actorMenuHud", value: true });
    await ctx.engine("setting", { key: "actorMenuHudStatuses", value: true });
    for ( const key of BOXES ) await ctx.engine("setting", { key, value: false });
    const unchanged = (r, label) => ctx.expect((JSON.stringify(r.me) === JSON.stringify(before.me)) && (r.controlled.join() === me.id),
      `${label}: the creature in hand is unchanged and stays the only one controlled`);

    // 1. The palette.
    let r = await open();
    const hud = await script(`const type = canvas.scene.tokens.get(A.targetId).actor.type;
      const list = [];
      for ( const s of foundry.utils.iterateValues(CONFIG.statusEffects) ) {
        if ( (s.hud === false) || (s.hud?.actorTypes?.includes(type) === false) ) continue;
        list.push({ id: s.id, label: game.i18n.localize(s.name ?? ""), order: s.order ?? 0 });
      }
      return list.sort((a, b) => (a.order - b.order) || a.label.localeCompare(b.label, game.i18n.lang)).map(s => s.id);`, args);
    ctx.log(`palette: ${(r.palette?.choices ?? []).length} statuses; Token HUD: ${hud.length}`);
    ctx.expect(r.controls.join() === "statuses", "the statuses box alone: the column shows its palette button");
    ctx.expect(r.palette?.id === "statuses" && r.palette.grid, "its button opens the statuses palette, a grid of images");
    ctx.expect((r.palette?.choices ?? []).map(c => c.id).join() === hud.join(), "the palette lists the Token HUD's statuses, in its order");
    ctx.expect(r.palette?.inside, "the palette stays inside the window");
    ctx.expect(/quick-conditions/.test(r.last ?? ""), `the quick-conditions drawer stays the menu's last child (${r.last})`);

    // 2. Prone.
    r = await pick("prone");
    ctx.expect(r.statuses.includes("prone") && r.palette?.choices.find(c => c.id === "prone")?.active, "left click: Prone, marked, the palette stays open");
    unchanged(r, "prone");
    r = await pick("prone");
    ctx.expect(!r.statuses.includes("prone"), "left click again: Prone removed");
    r = await pick("prone", true);
    ctx.expect(r.statuses.includes("prone") && r.overlay && r.palette?.choices.find(c => c.id === "prone")?.overlay,
      "right click: Prone as overlay, framed in the palette");
    r = await pick("prone");
    ctx.expect(!r.statuses.includes("prone"), "left click: the overlay Prone removed");

    // 3. Exhaustion.
    const levels = [];
    for ( const right of [false, false, true, true] ) {
      r = await pick("exhaustion", right);
      levels.push(r.exhaustion);
      if ( r.exhaustion ) ctx.expect(r.palette?.choices.find(c => c.id === "exhaustion")?.img.endsWith(`-${r.exhaustion}.svg`)
        || r.palette?.choices.find(c => c.id === "exhaustion")?.img === r.exhaustionImg, `exhaustion ${r.exhaustion}: the image of that level`);
    }
    ctx.expect(levels.join() === "1,2,1,0", `Exhaustion: left, left, right, right → ${levels.join(", ")}`);

    // 4. Concentration.
    r = await pick("concentrating");
    ctx.expect(r.statuses.includes("concentrating"), "Concentration, not concentrating: set");
    r = await pick("concentrating");
    ctx.expect(!r.statuses.includes("concentrating"), "Concentration while concentrating: ended");
    unchanged(r, "concentration");

    // 5. Poisoned from two effects: dnd5e asks which source.
    await script(`const actor = canvas.scene.tokens.get(A.targetId).actor;
      await actor.createEmbeddedDocuments("ActiveEffect", [1, 2].map(n => ({ name: \`Poison \${n}\`, img: "icons/svg/poison.svg",
        statuses: ["poisoned"] })));
      return true;`, args);
    r = await open();
    const dialogs = () => script(`return [...foundry.applications.instances.values()].filter(a => (a instanceof foundry.applications.api.DialogV2)
      && a.rendered).length;`);
    const d0 = await dialogs();
    r = await pick("poisoned");
    const d1 = await dialogs();
    ctx.expect((d1 === d0 + 1) && r.statuses.includes("poisoned"), `two sources: dnd5e's « which source » window opens, nothing removed yet (${d0} → ${d1})`);
    await script(`for ( const app of [...foundry.applications.instances.values()] ) if ( app instanceof foundry.applications.api.DialogV2 ) await app.close();
      return true;`);

    // 7. An unlinked creature: its effects live in the token's ActorDelta. The palette stays open while a status is set and removed
    // from outside the column (here a script; in play a shove, a spell, another user): it shows the change without reopening.
    const loose = all.find(t => (t.id !== me.id) && (t.type === "npc") && !t.linked);
    if ( !loose ) { ctx.log("no unlinked creature without a status: step 7 not played"); return; }
    const looseArgs = { meId: me.id, targetId: loose.id };
    ctx.restore(() => script(`await canvas.scene.tokens.get(A.targetId)?.actor?.toggleStatusEffect("prone", { active: false }); return true;`, looseArgs));
    r = await script(OPEN, looseArgs);
    ctx.expect((r.palette?.id === "statuses") && !r.palette.choices.find(c => c.id === "prone")?.active, `${loose.name} (unlinked): its palette open, Prone off`);
    const outside = active => script(`await canvas.scene.tokens.get(A.targetId).actor.toggleStatusEffect("prone", { active: ${active} });
      await new Promise(res => setTimeout(res, 400));
      return READ();`, looseArgs);
    r = await outside(true);
    ctx.expect(r.statuses.includes("prone") && (r.palette?.id === "statuses") && r.palette.choices.find(c => c.id === "prone")?.active,
      `Prone set from outside: the open palette shows it (${JSON.stringify({ statuses: r.statuses, shown: r.palette?.choices.find(c => c.id === "prone")?.active })})`);
    r = await outside(false);
    ctx.expect(!r.statuses.includes("prone") && (r.palette?.id === "statuses") && !r.palette.choices.find(c => c.id === "prone")?.active,
      `Prone removed from outside: the palette shows it off (${JSON.stringify({ statuses: r.statuses, shown: r.palette?.choices.find(c => c.id === "prone")?.active })})`);
  }
};
