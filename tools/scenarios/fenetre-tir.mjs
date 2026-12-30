/**
 * §518 (Discord, SpitFire, 2026-11-22: Baileywiki's Restored Keep): shooting through a window. "Arène des refus"
 * (`node tools/arene-refus.mjs`): the Mage (Fire Bolt), the Dummy five cells to the east, a core "window" wall (movement and
 * sound blocking, sight and light "proximity", threshold two cells: `canvas/layers/walls.mjs:474`) running north-south one cell
 * in front of the Mage.
 *  1. Mage near the window: the target is in sight (no "out of sight" refusal), no Cover due to the window;
 *  2. the same wall set to "solid wall" (a closed pane): Total Cover; set back to "per setting";
 *  3. Mage backed off three cells (beyond the threshold): out of sight, Total Cover — like Foundry's vision;
 *  4. from there, forced attack ("out of sight" legality window, "Use anyway"): the card is marked, Total Cover counts there as
 *     three-quarters (+5), the verdict is no longer an automatic failure ("cover") and, on a hit (Dummy's AC brought down to 1),
 *     damage is rolled.
 * Restores the Mage, the Dummy (place, HP, AC), removes the wall.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "fenêtre — tirer par une fenêtre, attaque forcée malgré un abri total (§518)",
  scene: "Arène des refus",

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const ray = await ctx.ensureItem(mage, `${PHB}phbsplFireBolt00`);
    const g = await ctx.gridSize();
    const script = async code => (await ctx.call("run-script", { code }))?.result;
    const where = async t => (await ctx.call("get-scene-object", { type: "Token", objectId: t.id })).data;
    const blink = (t, x, y) => script(`await canvas.scene.tokens.get("${t.id}").move([{ x: ${x}, y: ${y}, action: "blink" }],
      { "${MODULE_ID}": { cleared: true } }); return true;`);

    const home = await where(mage);
    const dHome = await where(dummy);
    const hp = await ctx.hp(dummy);
    ctx.restore(async () => {
      await blink(mage, home.x, home.y).catch(() => {});
      await blink(dummy, dHome.x, dHome.y).catch(() => {});
      await ctx.setHp(dummy, hp).catch(() => {});
    });
    // Dummy's AC brought down to 1 for the test: the forced attack hits (barring a natural 1), we see its damage.
    const ac = await script(`const a = canvas.scene.tokens.get("${dummy.id}").actor; const before = foundry.utils.deepClone(a._source.system.attributes.ac);
      await a.update({ "system.attributes.ac.calc": "flat", "system.attributes.ac.flat": 1 }); return before;`);
    ctx.restore(() => script(`await canvas.scene.tokens.get("${dummy.id}").actor.update({ "system.attributes.ac": ${JSON.stringify(ac ?? {})} }); return true;`).catch(() => {}));
    await blink(dummy, home.x + (5 * g), home.y);
    await pause(1000);

    // A core "window" wall, north-south, at the east edge of the cell in front of the Mage (Mage's center at 1.5 cells: under the
    // 2-cell threshold).
    const x = home.x + (2 * g);
    const distance = await script(`return canvas.dimensions.distance;`);
    const created = await ctx.call("create-walls", { walls: [{ c: [x, home.y - (3 * g), x, home.y + (4 * g)].map(Math.round),
      move: 20, sound: 20, sight: 30, light: 30, threshold: { sight: 2 * distance, light: 2 * distance, attenuation: true } }] });
    const wallId = (created?.walls ?? []).map(w => w.id ?? w._id).find(Boolean);
    if ( !wallId ) throw new Error(`wall not created (${JSON.stringify(created).slice(0, 200)})`);
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {}));
    await pause(800);
    const wall = await script(`const w = canvas.scene.walls.get("${wallId}"); return { sight: w.sight, move: w.move, threshold: w.threshold?.sight };`);
    if ( !ctx.expect(wall?.sight === 30 && wall?.move === 20 && wall?.threshold > 0, `window wall placed (${JSON.stringify(wall)})`) ) return;

    const cover = () => ctx.engine("cover", { attackerId: mage.id, targetId: dummy.id });
    const blind = () => script(`const { rangeStatus } = await import("/modules/${MODULE_ID}/scripts/runtime/engine/actions.mjs");
      const token = canvas.scene.tokens.get("${mage.id}"); const target = canvas.scene.tokens.get("${dummy.id}");
      const activity = token.actor.items.get("${ray}").system.activities.find(a => a.type === "attack");
      return rangeStatus(token, target, activity)?.blind ?? null;`);

    // 1. Near the window.
    ctx.expect((await blind()) === false, "near the window: the Mannequin is in view (no « hors de vue » refusal)");
    const near = await cover();
    ctx.expect(!near || near.degree === "none", `near the window: no cover due to the window (${near?.degree ?? "none"})`);

    // 2. The same wall set to "solid wall" (a closed pane).
    const mode = value => ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { "flags.dnd5e-combat.grateMode": value } }).then(() => pause(600));
    await mode("solid");
    const glass = await cover();
    ctx.expect(glass?.degree === "total", `wall set to « mur plein »: total cover (${glass?.degree ?? "none"})`);
    await mode("auto");

    // 3. Three cells back: the window is 4.5 cells from the Mage's center, beyond the threshold.
    await blink(mage, home.x - (3 * g), home.y);
    await pause(1000);
    ctx.expect((await blind()) === true, "far from the window: out of view (like Foundry's vision)");
    const far = await cover();
    ctx.expect(far?.degree === "total", `far from the window: total cover (${far?.degree ?? "none"})`);

    // 4. The forced attack: "Use anyway" in the legality window, then the verdict.
    const legality = async (ms=8000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${mage.name}`));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => { const d = await legality(300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {}); });
    const since = await ctx.lastMessageId();
    await script(`const { engage } = await import("/modules/${MODULE_ID}/scripts/runtime/engine/actions.mjs");
      const token = canvas.scene.tokens.get("${mage.id}"); const target = canvas.scene.tokens.get("${dummy.id}");
      const activity = token.actor.items.get("${ray}").system.activities.find(a => a.type === "attack");
      engage(token, target, activity, { fast: true }); return true;`);
    const d = await legality();
    const text = [d?.title, d?.content, d?.text].filter(Boolean).join(" ");
    ctx.expect(!!d && /sight|vue/i.test(text), `attack out of view: the legality window says so (${text.slice(0, 160)})`);
    if ( !d ) return;
    await ctx.call("answer-dialog", { id: d.id, button: "go" });
    let usage = null;
    for ( let i = 0; (i < 20) && !usage; i++ ) {
      await pause(500);
      usage = (await ctx.messagesSince(since)).find(m => (m.type === "usage") && m.flags?.[MODULE_ID]?.forcedThrough);
    }
    if ( !ctx.expect(!!usage, "forced: the usage card goes out, marked « passée outre »") ) return;
    const r = await ctx.settle(usage.id);
    const t = r.targets?.[0];
    const attack = (await ctx.messagesSince(usage.id)).find(m => m.type === "attack");
    const rolledAc = attack?.targets?.[0]?.ac ?? null;
    ctx.log(`forced: roll AC ${rolledAc}, verdict AC ${t?.ac}, cover ${t?.cover?.degree ?? "none"}, ${t?.reason}, roll ${r.attack?.roll?.total}`);
    ctx.expect(t?.cover?.degree === "threeQuarters", `forced: total cover counts as three-quarters (${t?.cover?.degree ?? "none"})`);
    ctx.expect((t?.ac !== null) && (t?.reason !== "cover"), `forced: no automatic miss (${t?.reason}, AC ${t?.ac})`);
    if ( Number.isFinite(rolledAc) ) ctx.expect(t.ac === rolledAc + 5, `forced: AC corrected +5 (${rolledAc} → ${t.ac})`);
    if ( t?.hit ) {
      const damage = (await ctx.messagesSince(usage.id)).find(m => m.type === "damage");
      ctx.expect(!!damage, "forced and hit: the damage is rolled");
    } else ctx.log(`forced, missed on the die (${r.attack?.roll?.total} against ${t?.ac}): the damage is not checked this time`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
