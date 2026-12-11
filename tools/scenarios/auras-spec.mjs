/**
 * Areas spec (prive/specs/AREAS.md): what switches an aura off, in the "Arène de test". A synthetic feature lent to the Clerc carries an
 * ally aura of 10 feet (Resistance to Acid, `includeSelf: false`); the Guerrier, his ally, stands 10 feet away and resists acid.
 *  1. AOE-133: a wall between them stops the aura; made a grate, it no longer does; removed, the aura is back.
 *  2. AOE-135: the Clerc Paralyzed, Stunned, Unconscious, Petrified, then dead: the aura is off each time, back once the condition goes.
 *  3. AOE-136: the Guerrier hidden then brought into reach, or the Clerc hidden: no aura; the Guerrier on the Ethereal Plane: no aura.
 *  4. AOE-138, AOE-137: with `aurasOnlyInCombat` on, no aura out of combat; it comes on when combat starts and off when it ends.
 * Walls and wall changes do not ask for a new judgement (AOE-137 lists none): the scenario asks for one through the public hook
 * `dnd5e-combat.refreshAuras`. Settings, statuses, positions, visibility, the wall, the item and the copies are put back.
 */
const MODULE_ID = "dnd5e-combat";
const IDENTIFIER = "das-test-spec-aura";
const EFFECT = "dasSpecAuraEff01";
const ACTIVITY = "dasSpecAuraAct01";
// Name as a constant: the bench and the reference take the first two-space indented "name:" as the scenario's title.
const ITEM_NAME = "Spec Ward";
const STATUSES = ["paralyzed", "stunned", "unconscious", "petrified", "incapacitated", "dead", "ethereal"];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const SETUP = `
const actor = canvas.scene.tokens.get(args.token).actor;
const old = actor.items.filter(i => i.system?.identifier === args.identifier).map(i => i.id);
if ( old.length ) await actor.deleteEmbeddedDocuments("Item", old);
const [item] = await actor.createEmbeddedDocuments("Item", [{ name: args.name, type: "feat", img: "icons/magic/defensive/shield-barrier-glowing-blue.webp",
  flags: { "dnd5e-combat": { aura: { radius: 10, units: "ft", affects: "ally", effect: args.effect, includeSelf: false } } },
  system: { identifier: args.identifier, type: { value: "monster", subtype: "" },
    activities: { [args.activity]: { _id: args.activity, type: "utility", name: "Ward", activation: { type: "special" },
      target: { affects: { type: "ally" } }, effects: [{ _id: args.effect }] } } },
  effects: [{ _id: args.effect, name: args.name, img: "icons/magic/defensive/shield-barrier-glowing-blue.webp", transfer: false,
    system: { changes: [{ key: "system.traits.dr.value", value: "acid", type: "add" }] } }] }], { keepId: true });
return item.id;
`;
const CLEANUP = `
const actor = canvas.scene.tokens.get(args.token)?.actor;
const ids = actor?.items.filter(i => i.system?.identifier === args.identifier).map(i => i.id) ?? [];
if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
return true;
`;

export default {
  name: "areas spec — auras stopped by walls, off for conditions, hidden tokens, other planes, out of combat",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Clerc", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Clerc and Guerrier required: not applicable"); return; }
    const [cleric, fighter] = await Promise.all(["Clerc", "Guerrier"].map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [cleric, fighter] ) homes.set(t.id, await ctx.position(t));
    const script = (code, args) => ctx.call("run-script", { code, ...(args ? { args } : {}) }).then(r => r?.result);
    const refresh = async () => { await script(`Hooks.callAll("${MODULE_ID}.refreshAuras"); return true;`); await pause(2500); };
    const resistsAcid = async () => ((await script("return Array.from(canvas.tokens.get(args.t)?.actor?.system?.traits?.dr?.value ?? []);",
      { t: fighter.id })) ?? []).includes("acid");
    const status = (t, statusId, active) => ctx.call("set-status", { tokenId: t.id, statusId, active });
    const hide = (t, hidden) => ctx.call("update-scene-object", { type: "Token", objectId: t.id, data: { hidden } });
    let wallId = null;
    ctx.restore(async () => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      if ( wallId ) await ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {});
      for ( const t of [cleric, fighter] ) {
        for ( const s of STATUSES ) await status(t, s, false).catch(() => {});
        await hide(t, false).catch(() => {});
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
      }
      await script(CLEANUP, { token: cleric.id, identifier: IDENTIFIER }).catch(() => {});
      await pause(1500);
      for ( const t of [cleric, fighter] ) await ctx.removeEffectsFrom(t, IDENTIFIER).catch(() => {});
    });
    for ( const [key, value] of [["aurasOnlyInCombat", false], ["etherealPlane", true]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was?.before ?? value }));
    }
    if ( await resistsAcid() ) { ctx.log("the Guerrier already resists acid: not applicable"); return; }

    const home = homes.get(cleric.id);
    const z = home.elevation ?? 0;
    await ctx.call("move-token", { tokenId: fighter.id, x: home.x + (2 * g), y: home.y, elevation: z });
    await pause(1000);
    await script(SETUP, { token: cleric.id, identifier: IDENTIFIER, name: ITEM_NAME, effect: EFFECT, activity: ACTIVITY });
    await pause(3000);
    if ( !ctx.expect(await resistsAcid(), "the Guerrier, an ally 10 feet away, gets the aura (resists acid)") ) return;

    // 1. AOE-133: a wall between them, then a grate.
    const wx = Math.round(home.x + (1.5 * g));
    const created = await ctx.call("create-walls", { walls: [{ c: [wx, Math.round(home.y - (2 * g)), wx, Math.round(home.y + (3 * g))] }] });
    wallId = (created?.walls ?? []).map(w => w.id ?? w._id).find(Boolean) ?? null;
    if ( !ctx.expect(!!wallId, "a wall between the Clerc and the Guerrier") ) return;
    await refresh();
    ctx.expect(!(await resistsAcid()), "a wall between bearer and ally stops the aura");
    await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { "flags.dnd5e-combat.grateMode": "grate" } });
    await refresh();
    ctx.expect(await resistsAcid(), "the same wall made a grate does not stop it");
    await ctx.call("delete-scene-object", { type: "Wall", objectId: wallId });
    wallId = null;
    await refresh();

    // 2. AOE-135: conditions of the bearer.
    for ( const s of ["paralyzed", "stunned", "unconscious", "petrified", "dead"] ) {
      await status(cleric, s, true);
      await pause(2500);
      ctx.expect(!(await resistsAcid()), `the Clerc ${s}: the aura is off`);
      for ( const off of [s, "incapacitated"] ) await status(cleric, off, false).catch(() => {});
      await pause(2500);
      ctx.expect(await resistsAcid(), `${s} gone: the aura is back`);
    }

    // 3. AOE-136: hidden tokens, another plane.
    // The Guerrier hidden while it holds a copy: today it keeps it (the refresh leaves hidden tokens out). A fact, logged only.
    await hide(fighter, true);
    await pause(2500);
    ctx.log(`fact: the Guerrier hidden while in the aura ${(await resistsAcid()) ? "keeps" : "loses"} its copy`);
    // The Guerrier out of reach, hidden, then brought back into the aura: it does not receive it.
    await hide(fighter, false);
    await ctx.call("move-token", { tokenId: fighter.id, x: home.x + (8 * g), y: home.y, elevation: z });
    await pause(2500);
    ctx.expect(!(await resistsAcid()), "the Guerrier 40 feet away: no aura");
    await hide(fighter, true);
    await ctx.call("move-token", { tokenId: fighter.id, x: home.x + (2 * g), y: home.y, elevation: z });
    await pause(2500);
    ctx.expect(!(await resistsAcid()), "the Guerrier hidden, back within 10 feet: no aura");
    await hide(fighter, false);
    await pause(2500);
    ctx.expect(await resistsAcid(), "the Guerrier shown again: the aura is back");
    await hide(cleric, true);
    await pause(2500);
    ctx.expect(!(await resistsAcid()), "the Clerc hidden: no aura");
    await hide(cleric, false);
    await pause(2500);
    ctx.expect(await resistsAcid(), "the Clerc shown again: the aura is back");
    await status(fighter, "ethereal", true);
    await pause(2500);
    ctx.expect(!(await resistsAcid()), "the Guerrier on the Ethereal Plane: no aura");
    await status(fighter, "ethereal", false);
    await pause(2500);
    ctx.expect(await resistsAcid(), "back on the Material Plane: the aura is back");

    // 4. AOE-138: only in combat.
    await ctx.engine("setting", { key: "aurasOnlyInCombat", value: true });
    await pause(2500);
    ctx.expect(!(await resistsAcid()), "aurasOnlyInCombat on, out of combat: no aura");
    await ctx.startCombat([cleric, fighter]);
    await pause(2500);
    ctx.expect(await resistsAcid(), "combat starts: the aura comes on");
    await ctx.call("end-combat", { combatId: ctx.ownCombat });
    ctx.ownCombat = null;
    await pause(2500);
    ctx.expect(!(await resistsAcid()), "combat ends: the aura goes off");
    await ctx.engine("setting", { key: "aurasOnlyInCombat", value: false });
    await pause(2500);
    ctx.expect(await resistsAcid(), "the setting off: the aura is back out of combat");
  }
};
