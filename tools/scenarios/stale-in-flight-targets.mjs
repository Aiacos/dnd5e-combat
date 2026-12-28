/**
 * §125: an action the engine launches on its targets holds them until its resolution settles; another activity launched on exactly those
 * targets inherited them, so they are released and the targeting opens. A target the user sets by hand (T) serves as before, even after an
 * action that never settles (adapter/engine/show-targets.mjs). "Arène des refus", out of combat, on the GM's client.
 *  1. Control: nothing before, the Mannequin targeted by hand, Ray of Frost: used, the target kept.
 *  2. The Guerrier's Help on the Mannequin (a utility activity, no resolution), then the Mannequin targeted by hand, Ray of Frost: used.
 *     Before the fix: the target was released and the targeting opened.
 *  3. The Guerrier's greatsword on the raised Mannequin (out of reach), given up in the legality window (no card at all), then the same.
 *  4. Guard of §125: right after Help, the target it left is NOT set again by hand: Ray of Frost must not take it, the targeting opens.
 *  5. Bless on the Guerrier and the Mage: both get it, and Ray of Frost used right then does not take them.
 *  6. Help on the Mannequin, then Magic Missile clicked three times on it: the darts, chained by the engine, are all resolved.
 *  7. The guard of 4 across a real area damage roll: the Clerc's Spirit Guardians are up, the Guerrier helps the Mage, the Mannequin walks
 *     into the Emanation. For its damage roll the engine sets the Mannequin as the GM's target, then puts the Mage back (§55): the
 *     Guerrier's greatsword, from the sheet, must not strike the Mage.
 * It is what made `regle-forcee` fail right after `attaque-spec-approche` (no legality window: the use waited for a target).
 */
import { handTargets, pause } from "../lib/in-flight-targets.mjs";

export default {
  name: "targets set by hand after an action that never settles (Help, a window given up)",
  scene: "Arène des refus",

  async run(ctx) {
    const { dummy, mage, script, reset, grid, beside, place } = await handTargets(ctx, async (code, args) => (await ctx.call("run-script", { code, args, waitMs: 9000 }))?.result);

    // 7.
    await reset();
    const cleric = await ctx.token("Clerc des refus");
    const at = await ctx.position(cleric);
    const mageHome = await ctx.position(mage);
    ctx.restore(() => ctx.call("move-token", { tokenId: mage.id, x: mageHome.x, y: mageHome.y }));
    await place(at.x + 9 * grid, at.y);
    await ctx.call("move-token", { tokenId: mage.id, x: beside.x + grid, y: beside.y });
    const kept = await script("return { regions: canvas.scene.regions.map(r => r.id), effects: canvas.scene.tokens.get(args.c).actor.effects.map(e => e.id) };", { c: cleric.id });
    ctx.restore(() => script(`const gone = canvas.scene.regions.filter(r => !args.regions.includes(r.id)).map(r => r.id);
      if ( gone.length ) await canvas.scene.deleteEmbeddedDocuments("Region", gone);
      const a = canvas.scene.tokens.get(args.c).actor; const ids = a.effects.filter(e => !args.effects.includes(e.id)).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids);
      if ( window.dasSwaps ) { Hooks.off("targetToken", window.dasSwaps.hook); delete window.dasSwaps; } return true;`, { c: cleric.id, ...kept }));
    const spell = await ctx.ensureItem(cleric, "Compendium.dnd-players-handbook.spells.Item.phbsplSpiritGuar", { system: { method: "atwill" } });
    const v3 = await script(`return !!canvas.scene.tokens.get(args.c).actor.items.get(args.i).system.activities.get("tevaatMC9LZxVPLS");`, { c: cleric.id, i: spell });
    const used = await ctx.engine("use", { tokenId: cleric.id, itemId: spell, ...(v3 ? { activityId: "tevaatMC9LZxVPLS" } : { activityType: "save" }) });
    if ( !ctx.expect(!!used?.regions?.length, "Spirit Guardians is laid around the Clerc") ) return;
    await pause(3000);
    await reset();
    await script(`await engage(F, M, activityOf(F, "dnd5e-combat-help", "utility"), { fast: true });
      const seen = []; window.dasSwaps = { seen, hook: Hooks.on("targetToken", (user, token, on) => { if ( user.isSelf ) seen.push((on ? "+" : "-") + token.name); }) }; return true;`);
    await pause(1500);
    const held = await script("return [...game.user.targets].map(t => t.name);");
    ctx.expect(held?.join() === mage.name, `the Guerrier's Help holds the Mage (${held})`);
    await place(at.x + 2 * grid, at.y);
    let seen = [];
    for ( const stop = Date.now() + 25000; !seen.includes(`+${mage.name}`) && (Date.now() < stop); await pause(200) ) seen = (await script("return window.dasSwaps.seen;")) ?? [];
    ctx.expect(seen.includes(`+${dummy.name}`) && (seen.at(-1) === `+${mage.name}`), `the area's damage roll swapped the targets, then put the Mage back (${seen.join(", ")})`);
    const r = await script(`const before = game.messages.filter(m => (m.type === "attack") || ((m.type === "usage") && (m.speaker.token === F.id))).length;
      const used = await activityOf(F, "greatsword", "attack").use({ consume: false, subsequentActions: false }, { configure: false }, {});
      await wait(500);
      return { used: !!used, cards: game.messages.filter(m => (m.type === "attack") || ((m.type === "usage") && (m.speaker.token === F.id))).length - before,
        targets: [...game.user.targets].map(t => t.name) };`);
    ctx.expect(!r?.used && !r?.cards && !r?.targets.length, `§125: the Mage, only inherited from Help, is not struck (${JSON.stringify(r)})`);
  }
};
