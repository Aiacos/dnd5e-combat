/**
 * #352 (§659): an ally aura whose effect one of the item's activities names (an "activity effect", which dnd5e never transfers to the
 * bearer). Without `includeSelf`, the engine copies such an effect on the bearer too (Aura of Warding, Player's Handbook 3.0.0); an
 * explicit `includeSelf: false` in the declaration says "allies only, never the bearer" and wins over that rule.
 * A synthetic feature is lent to the Clerc, declared by the item's own flag: an effect (Resistance to Acid, `transfer: false`) named by
 * its utility activity, and `aura: { radius: 5, affects: "ally", effect }`. The Guerrier (ally) and the Zombi (enemy) stand next to him.
 *  - with `includeSelf: false`: the Guerrier resists acid, the Clerc does not, the Zombi does not; the Guerrier 30 feet away no longer does;
 *  - without `includeSelf` (unchanged rule): the Clerc resists acid too, the Zombi still does not.
 * Restores positions, the item and the copies.
 */
const IDENTIFIER = "das-test-ally-only-aura";
const EFFECT = "dasAllyOnlyEff01";
const ACTIVITY = "dasAllyOnlyAct01";
// Name as a constant: the bench and the reference take the first two-space indented "name:" as the scenario's title.
const ITEM_NAME = "Sheltering Presence";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The synthetic item: an activity effect (named by the activity, not transferred) and the aura declared in the item's flag. */
const SETUP = `
const actor = canvas.scene.tokens.get(args.token).actor;
const old = actor.items.filter(i => i.system?.identifier === args.identifier).map(i => i.id);
if ( old.length ) await actor.deleteEmbeddedDocuments("Item", old);
const aura = { radius: 5, units: "ft", affects: "ally", effect: args.effect };
if ( args.includeSelf !== null ) aura.includeSelf = args.includeSelf;
const [item] = await actor.createEmbeddedDocuments("Item", [{ name: args.name, type: "feat", img: "icons/magic/defensive/shield-barrier-glowing-blue.webp",
  flags: { "dnd5e-combat": { aura } },
  system: { identifier: args.identifier, type: { value: "monster", subtype: "" },
    activities: { [args.activity]: { _id: args.activity, type: "utility", name: "Grant Shelter", activation: { type: "special" },
      target: { affects: { type: "ally" } }, effects: [{ _id: args.effect }] } } },
  effects: [{ _id: args.effect, name: args.name, img: "icons/magic/defensive/shield-barrier-glowing-blue.webp", transfer: false,
    system: { changes: [{ key: "system.traits.dr.value", value: "acid", type: "add" }] } }] }], { keepId: true });
return { itemId: item.id, onActivity: item.effects.get(args.effect)?.system?.isOnActivity ?? null, transfer: item.effects.get(args.effect)?.transfer };
`;
const CLEANUP = `
const actor = canvas.scene.tokens.get(args.token)?.actor;
if ( !actor ) return false;
const ids = actor.items.filter(i => i.system?.identifier === args.identifier).map(i => i.id);
if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
return true;
`;

export default {
  name: "Allies-only aura of an activity effect — includeSelf: false keeps the bearer out (#352)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Clerc", "Guerrier", "Zombi"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [cleric, fighter, zombie] = await Promise.all(names.map(n => ctx.token(n)));
    const all = [cleric, fighter, zombie];
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, await ctx.position(t));
    const script = (code, args) => ctx.call("run-script", { code, args }).then(r => r?.result);
    ctx.restore(async () => {
      await script(CLEANUP, { token: cleric.id, identifier: IDENTIFIER }).catch(() => {});
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
      }
      await ctx.quiet("the aura's copies gone, tokens back").catch(err => ctx.log(err.message));
      for ( const t of all ) await ctx.removeEffectsFrom(t, IDENTIFIER).catch(() => {});
    });
    const resistsAcid = async t => ((await ctx.call("run-script", {
      code: `return Array.from(canvas.tokens.get(args.t)?.actor?.system?.traits?.dr?.value ?? []);`, args: { t: t.id } }))?.result ?? []).includes("acid");
    for ( const t of all ) if ( await resistsAcid(t) ) { ctx.log(`${t.name} already resists acid: not applicable`); return; }
    const dispositions = await script(`return args.ids.map(id => canvas.scene.tokens.get(id)?.disposition);`, { ids: all.map(t => t.id) });
    ctx.log(`dispositions Clerc/Guerrier/Zombi: ${JSON.stringify(dispositions)}`);

    const home = homes.get(cleric.id);
    const z = home.elevation ?? 0;
    await ctx.call("move-token", { tokenId: fighter.id, x: home.x + grid, y: home.y, elevation: z });
    await ctx.call("move-token", { tokenId: zombie.id, x: home.x, y: home.y + grid, elevation: z });
    await ctx.until("the Guerrier and the Zombi beside the Clerc", async () => {
      const f = await ctx.position(fighter), e = await ctx.position(zombie);
      return (f.x === home.x + grid) && (f.y === home.y) && (e.x === home.x) && (e.y === home.y + grid);
    });

    // 1. Explicit includeSelf: false — allies only.
    const made = await script(SETUP, { token: cleric.id, identifier: IDENTIFIER, name: ITEM_NAME, effect: EFFECT, activity: ACTIVITY, includeSelf: false });
    ctx.log(`item: ${JSON.stringify(made)}`);
    ctx.expect(!!made?.itemId && (made.onActivity === true) && (made.transfer === false), "the item's effect is an activity effect, not transferred");
    await pause(3000);
    ctx.log(`includeSelf false: ${JSON.stringify({ Clerc: await ctx.effectsFrom(cleric, IDENTIFIER), Guerrier: await ctx.effectsFrom(fighter, IDENTIFIER),
      Zombi: await ctx.effectsFrom(zombie, IDENTIFIER) })}`);
    ctx.expect(await resistsAcid(fighter), "includeSelf false: the Guerrier, an ally 5 feet away, resists acid");
    ctx.expect(!(await resistsAcid(cleric)), "includeSelf false: the Clerc, bearer of the aura, does not resist acid");
    ctx.expect(!(await resistsAcid(zombie)), "includeSelf false: the Zombi, an enemy 5 feet away, does not resist acid");
    await ctx.call("move-token", { tokenId: fighter.id, x: home.x + (6 * grid), y: home.y, elevation: z });
    await pause(3000);
    ctx.expect(!(await resistsAcid(fighter)), "includeSelf false: the Guerrier, 30 feet away, no longer resists acid");
    ctx.expect(!(await resistsAcid(cleric)), "includeSelf false: the Clerc still does not resist acid");

    // 2. No includeSelf — the activity-effect rule, unchanged: the bearer gets the copy.
    await ctx.call("move-token", { tokenId: fighter.id, x: home.x + grid, y: home.y, elevation: z });
    await ctx.until("the Guerrier, back beside the Clerc, resists acid", () => resistsAcid(fighter));
    await script(SETUP, { token: cleric.id, identifier: IDENTIFIER, name: ITEM_NAME, effect: EFFECT, activity: ACTIVITY, includeSelf: null });
    await pause(3000);
    ctx.log(`no includeSelf: ${JSON.stringify({ Clerc: await ctx.effectsFrom(cleric, IDENTIFIER), Guerrier: await ctx.effectsFrom(fighter, IDENTIFIER) })}`);
    ctx.expect(await resistsAcid(cleric), "no includeSelf: the Clerc, bearer of an activity-effect ally aura, resists acid");
    ctx.expect(await resistsAcid(fighter), "no includeSelf: the Guerrier, 5 feet away, resists acid");
    ctx.expect(!(await resistsAcid(zombie)), "no includeSelf: the Zombi still does not resist acid");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
