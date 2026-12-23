/**
 * The page side of the scenarios that place a spell's object for real, from a scroll or from the sheet: each string is the body of a
 * function that gets `args` (`id`: the caster's token, `item`, `x`, `y`), on the GM's page.
 */

/** Reads the scroll `args.item` for real, placed at (x, y); dnd5e's windows answered in the page, as the reader would. */
export const READ = `
Hooks.once("dnd5e.preSummon", a => { a.getPlacement = async () => [{ x: args.x, y: args.y, elevation: 0, rotation: 0 }]; });
const known = new Set(foundry.applications.instances.keys());
const timer = setInterval(() => {
  for ( const [id, app] of foundry.applications.instances ) {
    if ( known.has(id) || !app.rendered ) continue;
    const use = app.element.querySelector("button[data-action='use']")
      ?? [...app.element.querySelectorAll("button[data-activity-id]")].find(b => app.item?.system.activities.get(b.dataset.activityId)?.type === "summon");
    if ( use ) { known.add(id); use.click(); }
  }
}, 300);
setTimeout(() => clearInterval(timer), 12000);
canvas.scene.tokens.get(args.id).actor.items.get(args.item).system.activities.find(a => a.type === "cast")
  .use({ "dnd5e-combat": { confirmed: true, autoReact: "none" } }, { configure: false }).catch(err => console.error(err));
return true;`;

/** Casts the summoning spell `args.item` of the sheet, placed at (x, y). */
export const CAST = `
Hooks.once("dnd5e.preSummon", a => { a.getPlacement = async () => [{ x: args.x, y: args.y, elevation: 0, rotation: 0 }]; });
canvas.scene.tokens.get(args.id).actor.items.get(args.item).system.activities.find(a => a.type === "summon")
  .use({ "dnd5e-combat": { confirmed: true, autoReact: "none" } }, { configure: false }).catch(err => console.error(err));
return true;`;
