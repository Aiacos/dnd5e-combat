/**
 * A reaction whose activity has an area AND a saving throw acts on the creature it targets (REA-77, issue #443).
 * Synthetic content only, registered through `api.content.register`: "Test Ward", a feat lent to the Zombi, with one reaction
 * activity (a 10 ft radius area + a Constitution save, `target: "source"`) triggered when a hostile creature casts a spell.
 * The Magicien casts Ray of Frost on the Zombi; the reaction is taken without a window (`autoReact: "first"`), and the area is
 * never placed by hand (REA-17):
 *  (a) DC 99: the Magicien fails its save -> the spell is countered (gate card `counterspell`, dissipated, no attack roll);
 *  (b) DC -20: the save succeeds -> the spell goes through (attack roll rolled).
 * In both cases the verdict comes in seconds (before the fix the gate waited its full 60 s for a resolution that never opened and
 * let the spell through), the resolution's only target is the Magicien, and no template or region is placed.
 * Settings fixed: `reactionPrompts` = ask, `combatWindowUnlimited` off. Everything is put back: item, registered table, settings,
 * the Mage NPC's visibility.
 */
const MODULE_ID = "dnd5e-combat";
const SOURCE = "scenario-reaction-area-target";
const WARD = "test-reaction-ward";
const ACTIVITY = "testWardAct00001";   // 16 characters, as Foundry ids
const MAX_VERDICT_MS = 25000;           // the unfixed gate waits 60 s
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "reaction with an area and a save — acts on the creature it targets, no template, verdict in seconds (REA-77, #443)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien or Zombi missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const script = (code, args={}, waitMs=20000) => ctx.call("run-script", { waitMs, args: { zombi: zombi.id, mage: mage.id, ...args }, code })
      .then(r => r.result ?? {});

    // Settings this scenario depends on.
    const settings = {};
    for ( const key of ["reactionPrompts", "combatWindowUnlimited"] ) settings[key] = (await ctx.engine("setting", { key }))?.now;
    ctx.restore(async () => { for ( const [key, value] of Object.entries(settings) ) await ctx.engine("setting", { key, value }).catch(() => {}); });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await ctx.engine("setting", { key: "combatWindowUnlimited", value: false });

    // Nobody else counters: the NPC Mage (its own Counterspell) is hidden for the scenario.
    for ( const other of tokens.filter(t => (t.name === "Mage") && !t.hidden) ) {
      await ctx.call("update-scene-object", { type: "Token", objectId: other.id, data: { hidden: true } });
      ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: other.id, data: { hidden: false } }).catch(() => {}));
      ctx.log(`${other.name} hidden for the scenario`);
    }

    // The invented reaction: registered rule + the feat lent to the Zombi.
    ctx.restore(() => script(`
      game.modules.get("${MODULE_ID}").api.content.unregister("${SOURCE}");
      const actor = canvas.tokens.get(args.zombi).actor;
      const ids = actor.items.filter(i => i.system?.identifier === "${WARD}").map(i => i.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
      return true;`).catch(() => {}));
    const made = await script(`
      const api = game.modules.get("${MODULE_ID}").api;
      const result = api.content.register("${SOURCE}", { "${WARD}": { triggers: [{ on: "castsSpell",
        do: [{ type: "use", activity: "${ACTIVITY}", target: "source" }] }] } });
      const actor = canvas.tokens.get(args.zombi).actor;
      const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Test Ward (reaction)", type: "feat", img: "icons/svg/aura.svg",
        system: { identifier: "${WARD}", description: { value: "<p>An invented reaction: a burst that makes the caster of a spell save.</p>" },
          activities: { "${ACTIVITY}": { _id: "${ACTIVITY}", type: "save", name: "Ward burst", activation: { type: "reaction", override: false },
            range: { units: "ft", value: "60" },
            target: { template: { type: "radius", size: "10", units: "ft", count: "1", contiguous: false, stationary: false },
              affects: { type: "creature", count: "", choice: false }, prompt: true },
            save: { ability: ["con"], dc: { calculation: "", formula: "99" } },
            damage: { onSave: "none", parts: [] }, effects: [], consumption: { targets: [], scaling: { allowed: false } } } } } }]);
      return { accepted: result.accepted, rejected: result.rejected, itemId: item.id };`);
    if ( !ctx.expect((made.accepted ?? []).includes(WARD), `the invented reaction is registered (${JSON.stringify(made.rejected ?? {})})`) ) return;
    const setDc = formula => script(`
      const item = canvas.tokens.get(args.zombi).actor.items.get(args.itemId);
      await item.update({ "system.activities.${ACTIVITY}.save.dc.formula": args.formula });
      return { dc: item.system.activities.get("${ACTIVITY}")?.save?.dc?.formula };`, { itemId: made.itemId, formula });
    const shapes = () => script(`return { templates: canvas.scene.templates.size, regions: canvas.scene.regions.size };`);

    /** The Magicien casts Ray of Frost on the Zombi; returns the gate card, the time it took, and what followed. */
    const cast = async () => {
      await ctx.setHp(zombi, hp0);
      const before = await ctx.lastMessageId();
      const shapesBefore = await shapes();
      const started = Date.now();
      await ctx.use({ tokenId: mage.id, identifier: "ray-of-frost", activityType: "attack", targetTokenIds: [zombi.id],
        usageConfig: { [MODULE_ID]: { autoReact: "first" } } });
      let gate = null;
      for ( const until = started + 70000; !gate && (Date.now() < until); await pause(500) ) {
        const messages = await ctx.messagesSince(before);
        gate = messages.map(m => m.flags?.[MODULE_ID]?.gate ?? m.flags?.gate).find(g => g?.kind === "counterspell") ?? null;
      }
      const elapsed = Date.now() - started;
      // The attack roll of a spell that went through comes a moment after the gate card.
      let attack = null;
      for ( const until = Date.now() + 8000; !attack && (Date.now() < until); await pause(500) ) {
        attack = (await ctx.messagesSince(before)).find(m => m.type === "attack") ?? null;
      }
      return { gate, elapsed, attack,
        shapesBefore, shapesAfter: await shapes() };
    };
    const verify = async (label, run, { dissipated }) => {
      ctx.expect(!!run.gate, `${label}: the reaction's verdict arrived (gate card)`);
      if ( !run.gate ) return;
      ctx.expect(run.elapsed < MAX_VERDICT_MS, `${label}: the verdict came in ${Math.round(run.elapsed / 1000)} s (limit ${MAX_VERDICT_MS / 1000} s)`);
      const resolution = await ctx.settle(run.gate.message).catch(() => null);
      ctx.expect(resolution?.targets?.length === 1 && resolution.targets[0].name === "Magicien",
        `${label}: the reaction's only target is the Magicien (${JSON.stringify((resolution?.targets ?? []).map(t => t.name))})`);
      const save = resolution?.targets?.[0]?.save;
      ctx.expect(!!save && (save.success === !dissipated), `${label}: Magicien's Constitution save ${save?.total ?? "?"} -> ${save?.success ? "success" : "failure"}`);
      ctx.expect(run.gate.dissipated === dissipated, `${label}: gate card says ${run.gate.dissipated ? "spell countered" : "the spell goes through"}`);
      ctx.expect(dissipated ? !run.attack : !!run.attack, dissipated ? `${label}: no attack roll (spell countered)` : `${label}: the attack roll was made (spell went through)`);
      ctx.expect(run.shapesAfter.templates === run.shapesBefore.templates && run.shapesAfter.regions === run.shapesBefore.regions,
        `${label}: no template or region placed (${JSON.stringify(run.shapesBefore)} -> ${JSON.stringify(run.shapesAfter)})`);
    };

    // (a) The Magicien fails its save: the spell is countered.
    ctx.expect((await setDc("99")).dc === "99", "(a) save DC 99");
    await verify("(a) failed save", await cast(), { dissipated: true });
    // (b) Contrary case: the save succeeds, the spell goes through.
    ctx.expect((await setDc("-20")).dc === "-20", "(b) save DC -20");
    await verify("(b) successful save", await cast(), { dissipated: false });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
