/**
 * Areas spec (prive/specs/AREAS.md): moving a lasting area (Moonbeam), in the "Arène des sorts", through the same intention the mouse
 * placement ends in (`moveZone`, runtime/areas/zones.mjs) — the placement itself waits for a real mouse and is not played here.
 *  1. AOE-103: in combat, on the Lanceur's turn, Moonbeam is cast over the Cible. Moving it the same turn: a forceable window says so
 *     (and that the action is spent); given up, the area stays.
 *  2. AOE-103, AOE-104: the Lanceur's next turn, a move of two squares opens no window: the active GM moves the area, the action is spent
 *     and a chat card says who moved what. Then a move of 80 ft: the window says it is too far (60 ft at most) and that the action is
 *     spent; forced, the area moves.
 *  3. AOE-104: the GM side of a player's request — a player who does not own the Lanceur is refused, the same player made owner is not.
 * Combat, regions, concentration, ownership, hit points and the lent spell are put back.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const CAST = `
const token = canvas.scene.tokens.get(args.token);
const activity = token.actor.items.get(args.item).system.activities.find(a => a.target?.template?.type);
const results = await activity.use({ consume: false, create: { measuredTemplate: false }, subsequentActions: false,
  "dnd5e-combat": { confirmed: true, autoReact: "none", areaPlaced: true } }, { configure: false }, {});
const [region] = await canvas.scene.createEmbeddedDocuments("Region", [{ name: activity.item.name + " [" + game.user.name + "]",
  color: game.user.color, shapes: [{ type: "circle", x: args.x, y: args.y, radius: args.radius }], restriction: { enabled: true, type: "move" }, levels: canvas.level ? [canvas.level.id] : [],
  visibility: CONST.REGION_VISIBILITY.ALWAYS, highlightMode: "coverage",
  flags: { dnd5e: { activity: activity.uuid, item: activity.item.uuid, origin: token.uuid } } }]);
return { message: results?.message?.id ?? null, region: region.id };
`;
/** Starts the move without waiting for it (its window waits for an answer); the result lands in a global read later. */
const MOVE = `
const { moveZone } = await import("/modules/dnd5e-combat/scripts/runtime/areas/zones.mjs");
const activity = canvas.scene.tokens.get(args.token).actor.items.get(args.item).system.activities.find(a => a.target?.template?.type);
globalThis.__dasSpecMove = "pending";
moveZone(activity, { x: args.x, y: args.y }).then(r => { globalThis.__dasSpecMove = r; }, err => { globalThis.__dasSpecMove = String(err); });
return true;
`;
const CENTRE = "const s = canvas.scene.regions.get(args.region)?.shapes?.[0]; return s ? { x: Math.round(s.x), y: Math.round(s.y) } : null;";

export default {
  name: "areas spec — moving Moonbeam: same turn, cost, too far, who may move it",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, target] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const script = (code, args) => ctx.call("run-script", { code, ...(args ? { args } : {}) }).then(r => r?.result);
    const regions = [];
    const hp0 = await ctx.hp(target);
    const textOf = d => [d?.title, d?.content, d?.text].filter(Boolean).join(" ");
    const windowFor = async (ms=8000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").includes("Moonbeam") || (w.title ?? "").includes("Rayon de lune"));
        if ( d ) return d;
      }
      return null;
    };
    const result = async () => {
      for ( let i = 0; i < 20; i++ ) { const r = await script("return globalThis.__dasSpecMove;"); if ( r !== "pending" ) return r; await pause(250); }
      return "pending";
    };
    ctx.restore(async () => {
      const d = await windowFor(300);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {});
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      for ( const id of regions.splice(0) ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      await ctx.removeEffectsNamed(caster, /concentr/i).catch(() => {});
      await ctx.setHp(target, hp0).catch(() => {});
      await script("delete globalThis.__dasSpecMove; return true;").catch(() => {});
    });
    await ctx.setHp(target, 999);
    const moonbeam = await ctx.ensureItem(caster, `${SPELLS}phbsplMoonbeam00`);

    await ctx.startCombat([caster, target]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    let combat = await state();
    for ( const [t, v] of [[caster, 20], [target, 1]] ) {
      await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
    }
    const casterTurn = async () => {
      for ( let i = 0; i < 4; i++ ) {
        combat = await state();
        if ( combat.combatants?.find(x => x.id === combat.currentCombatantId)?.tokenId === caster.id ) return true;
        await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1500);
      }
      return false;
    };
    if ( !ctx.expect(await casterTurn(), "the Lanceur's turn") ) return;

    const box = await ctx.box(target);
    const at = { x: box.x + (g / 2), y: box.y + (g / 2) };
    const cast = await script(CAST, { token: caster.id, item: moonbeam, x: at.x, y: at.y, radius: g });
    if ( cast?.region ) regions.push(cast.region);
    if ( !ctx.expect(!!cast?.message && !!cast?.region, `Moonbeam cast over the Cible (${JSON.stringify(cast)})`) ) return;
    await ctx.settle(cast.message).catch(() => null);
    await pause(800);

    // 1. Same turn: refused, given up.
    const two = { x: at.x, y: at.y + (2 * g) };
    await script(MOVE, { token: caster.id, item: moonbeam, ...two });
    let d = await windowFor();
    ctx.expect(!!d && /later turns|tours suivants/i.test(textOf(d)), `same turn: the window says so (${textOf(d).slice(0, 200)})`);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
    await result();
    let centre = await script(CENTRE, { region: cast.region });
    ctx.expect(centre?.x === Math.round(at.x) && centre?.y === Math.round(at.y), `given up: the area stays (${JSON.stringify(centre)})`);

    // Not the Lanceur's turn (the Cible's): refused too, given up.
    await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1500);
    await script(MOVE, { token: caster.id, item: moonbeam, ...two });
    d = await windowFor();
    ctx.expect(!!d, `on the Cible's turn: a window (${textOf(d).slice(0, 200)})`);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
    await result();
    centre = await script(CENTRE, { region: cast.region });
    ctx.expect(centre?.y === Math.round(at.y), `given up: the area stays (${JSON.stringify(centre)})`);

    // 2. Next turn of the Lanceur: two squares, no window; the action spent, a card.
    if ( !ctx.expect(await casterTurn(), "the Lanceur's next turn") ) return;
    const fresh = await ctx.engine("budget", { tokenId: caster.id }).catch(() => null);
    ctx.expect(fresh?.action === 1, `a new turn: the Lanceur has his action (${fresh?.action})`);
    const since = await ctx.lastMessageId();
    await script(MOVE, { token: caster.id, item: moonbeam, ...two });
    const moved = await result();
    d = await windowFor(1500);
    ctx.expect(!d && (moved === true), `two squares on a later turn: no window, moved (${moved}${d ? `, window ${textOf(d).slice(0, 120)}` : ""})`);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "go" });
    await pause(1000);
    centre = await script(CENTRE, { region: cast.region });
    ctx.expect(centre?.y === Math.round(two.y), `the area is two squares further (${JSON.stringify(centre)})`);
    const card = (await ctx.messagesSince(since)).find(m => m.flags?.[MODULE_ID]?.zoneMoved);
    ctx.expect(!!card && (card.flags[MODULE_ID].zoneMoved.cost === "action"), `a chat card says who moved it, for the action (${JSON.stringify(card?.flags?.[MODULE_ID]?.zoneMoved ?? null)})`);
    const budget = await ctx.engine("budget", { tokenId: caster.id }).catch(() => null);
    ctx.expect(budget?.action === 0, `the Lanceur's action is spent (${budget?.action})`);

    // Too far (80 ft from the centre), with no action left: the window says both; forced, it moves.
    const far = { x: two.x + (16 * g), y: two.y };
    await script(MOVE, { token: caster.id, item: moonbeam, ...far });
    d = await windowFor();
    ctx.expect(!!d && /at most|au plus/i.test(textOf(d)), `80 ft: the window says it is too far (${textOf(d).slice(0, 200)})`);
    ctx.expect(!!d && /action/i.test(textOf(d)), "and that the action is already spent");
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "go" });
    await result();
    await pause(1000);
    centre = await script(CENTRE, { region: cast.region });
    ctx.expect(centre?.x === Math.round(far.x), `forced: the area moves there (${JSON.stringify(centre)})`);

    // 3. The GM side of a player's request.
    const player = await script(`
      const { handleMoveZone } = await import("/modules/dnd5e-combat/scripts/runtime/areas/zones.mjs");
      const user = game.users.find(u => !u.isGM);
      if ( !user ) return null;
      const token = canvas.scene.tokens.get(args.token);
      const activity = token.actor.items.get(args.item).system.activities.find(a => a.target?.template?.type);
      const region = canvas.scene.regions.get(args.region);
      const payload = p => ({ region: region.uuid, point: p, activity: activity.uuid });
      const before = token.actor.ownership[user.id];
      const refused = await handleMoveZone(payload({ x: args.x, y: args.y }), { user });
      const stayed = region.shapes[0].x;
      await token.actor.update({ [\`ownership.\${user.id}\`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
      let allowed;
      try { allowed = await handleMoveZone(payload({ x: args.x, y: args.y }), { user }); }
      finally { await token.actor.update(before === undefined ? { [\`ownership.-=\${user.id}\`]: null } : { [\`ownership.\${user.id}\`]: before }); }
      return { name: user.name, refused, stayed: Math.round(stayed), allowed, after: Math.round(canvas.scene.regions.get(args.region).shapes[0].x) };`,
    { token: caster.id, item: moonbeam, region: cast.region, x: far.x - (2 * g), y: far.y });
    if ( !player ) { ctx.log("no player user in the world: part 3 not applicable"); return; }
    ctx.expect(player.refused === false && player.stayed === Math.round(far.x), `${player.name}, not the Lanceur's owner: refused, the area stays (${JSON.stringify(player)})`);
    ctx.expect(player.allowed === true && player.after === Math.round(far.x - (2 * g)), `${player.name}, made owner: the GM moves it`);
  }
};
