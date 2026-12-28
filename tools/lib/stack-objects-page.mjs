/**
 * Shared by the scenarios of an object in the dynamic stack (`stack-unfold-objects`, `stack-unfold-attackable`; spec STACK.md §9): the
 * page that plays a list of steps with real pointer and key events, and a trap token (a world NPC of creature type « Trap »).
 */

/** Page side, after `TOOLS` (tools/lib/aim-stack-page.mjs). `A.steps`: [operation, ...]; `A.trap`: the trap token's id. */
export const PAGE = String.raw`
const unfold = await import("/modules/dnd5e-combat/scripts/ui/stack-unfold.mjs");
const menus = await import("/modules/dnd5e-combat/scripts/ui/pointer-menu.mjs");
const now = () => { const u = unfold.unfoldedNow(); return u ? { names: u.names, picked: named(u.picked), objects: u.objects.map(named), alphas: u.alphas, label: u.label, slots: u.slots } : null; };
const moveTo = async p => { const at = client(p); view.dispatchEvent(mk("pointermove", at)); await pause(120); view.dispatchEvent(mk("pointermove", { x: at.x + 1, y: at.y })); await pause(280); };
const rectangle = async (from, to) => {
  const a = client(from), b = client(to), steps = 6;
  view.dispatchEvent(mk("pointermove", a));
  await pause(60);
  view.dispatchEvent(mk("pointerdown", a, { button: 0, buttons: 1 }));
  for ( let i = 1; i <= steps; i++ ) { await pause(50); view.dispatchEvent(mk("pointermove", { x: a.x + ((b.x - a.x) * i / steps), y: a.y + ((b.y - a.y) * i / steps) }, { buttons: 1 })); }
  await pause(60);
  const drawn = !!canvas.controls.select.active;
  view.dispatchEvent(mk("pointerup", b, { button: 0, buttons: 0 }));
  await pause(300);
  return drawn;
};
const out = {};
const was = { unfold: game.settings.get("dnd5e-combat", "stackUnfold"), click: game.settings.get("dnd5e-combat", "clickToAttack") };
try {
  for ( const [op, a, b] of A.steps ) {
    if ( op === "rest" ) { uses.length = 0; await hoverAt(a ?? A.point); await pause(350); }
    else if ( op === "aim" ) { out.opened = await aimAt("attack", A.point); await pause(350); }
    else if ( op === "move" ) await moveTo(a);
    else if ( op === "see" ) out[a] = { ...snap(), stack: now(), hand: canvas.tokens.controlled.map(t => t.document.name).sort(), used: uses.length, trapSeen: !!canvas.tokens.get(A.trap)?.visible,
      menu: menus.menu ? menus.menu.innerText.replace(/\s+/g, " ").trim().slice(0, 160) : null };
    else if ( op === "click" ) await clickAt(a, b ?? 0);
    else if ( op === "used" ) { for ( let i = 0; (i < 14) && !uses.length; i++ ) await pause(250); out[a] = uses[0] ?? null; }
    else if ( op === "target" ) { clearTargets(); out[a] = await press("t", { code: "KeyT" }); }
    else if ( op === "tab" ) out[a] = await press("Tab");
    else if ( op === "without" ) { for ( let i = 0; (i < 80) && now()?.names.includes(a); i++ ) await pause(100); }
    else if ( op === "update" ) { await canvas.scene.updateEmbeddedDocuments("Token", [{ _id: A.trap, ...a }], { animate: false }); await pause(b ?? 300); }
    else if ( op === "rectangle" ) out.drawn = await rectangle(a, b);
    else if ( op === "away" ) { view.dispatchEvent(mk("pointermove", { x: 5, y: 5 })); await pause(700); }
    else if ( op === "escape" ) await press("Escape");
    else if ( op === "close" ) await closeAim(A.point);
    else if ( op === "set" ) { await game.settings.set("dnd5e-combat", a, b); await pause(150); }
  }
}
finally {
  if ( game.settings.get("dnd5e-combat", "stackUnfold") !== was.unfold ) await game.settings.set("dnd5e-combat", "stackUnfold", was.unfold);
  if ( game.settings.get("dnd5e-combat", "clickToAttack") !== was.click ) await game.settings.set("dnd5e-combat", "clickToAttack", was.click);
  document.querySelector(".dnd5e-combat-menu")?.remove();
  clearTargets();
}
return out;`;

/** Makes the trap, hidden, « secret » and locked, drawn above the creatures by its sort; restored with its actor. */
export async function makeTrap(ctx, s, { name, x, y }) {
  const made = await s.script(`
      const actor = await Actor.implementation.create({ name: A.name, type: "npc", system: { attributes: { hp: { value: 10, max: 10 } }, details: { type: { value: "custom", custom: "Trap" } } } });
      const data = (await actor.getTokenDocument({ x: A.x, y: A.y, hidden: true, locked: true, disposition: CONST.TOKEN_DISPOSITIONS.SECRET, displayName: 50, sort: 50, width: 1, height: 1 })).toObject();
      const [doc] = await canvas.scene.createEmbeddedDocuments("Token", [data]);
      return { actor: actor.id, trap: doc.id };`, { name, x, y });
  ctx.restore(() => s.script(`// DAS · Loot & Trade gives a trap token its region and asks before it is deleted: its own option passes the question, the region goes here.
      const region = canvas.scene.regions.find(r => r.flags["darsh-loot"]?.trapToken === A.trap);
      if ( canvas.scene.tokens.has(A.trap) ) await canvas.scene.deleteEmbeddedDocuments("Token", [A.trap], { dloTrapDelete: true });
      if ( region && canvas.scene.regions.has(region.id) ) await canvas.scene.deleteEmbeddedDocuments("Region", [region.id], { dloTrapDelete: true });
       await game.actors.get(A.actor)?.delete(); return true;`, made));
  return made;
}
