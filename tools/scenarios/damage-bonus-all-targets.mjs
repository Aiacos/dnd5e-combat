/**
 * Damage spec DAM-04 (journal §16, §19): bonus damage declared by content joins a roll only when every target of that roll justifies
 * it, in the Arène de test (Magicien, Bandit, Zombi). A synthetic feat lent to the Magicien, its rule set in the world overlay:
 *   { on: "preDamageRoll", if: { "target.creatureType": ["undead"] }, do: [{ type: "damage", formula: "5", damageType: "force" }] }
 *  1. Acid Splash over the Zombi (undead) and the Bandit (humanoid): one damage roll for both, the force part is dropped, and the GM
 *     is warned with its name;
 *  2. opposite: Acid Splash over the Zombi alone: the force part joins the roll.
 * Put back: positions, Hit Points, the lent feat, the overlay, the notification spy.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const IDENTIFIER = "das-test-undead-bane";
const NAME = "Undead bane (scenario)";
const RULE = { triggers: [{ on: "preDamageRoll", if: { "target.creatureType": ["undead"] },
  do: [{ type: "damage", formula: "5", damageType: "force" }] }] };

export default {
  name: "damage — a bonus part joins a roll only when every target justifies it, otherwise dropped with a warning",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Magicien", "Bandit", "Zombi"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Bandit and Zombi needed: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const script = async (code, args) => (await ctx.call("run-script", { code, args }))?.result;

    for ( const t of [bandit, zombi] ) {
      const home = await ctx.position(t);
      const hp = await ctx.hp(t);
      ctx.restore(async () => {
        await ctx.call("move-token", { tokenId: t.id, x: home.x, y: home.y, elevation: home.elevation ?? 0 });
        await ctx.setHp(t, hp);
      });
    }
    const itemData = { name: NAME, type: "feat", img: "icons/svg/skull.svg", system: { identifier: IDENTIFIER } };
    await ctx.call("upsert-actor-item", { actorId: mage.actorId, itemData, match: { path: "system.identifier", value: IDENTIFIER } });
    const lent = await ctx.itemId(mage.id, IDENTIFIER);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: mage.actorId, itemId: lent }));
    const { before } = await ctx.engine("overrideContent", { identifier: IDENTIFIER, entry: RULE });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: IDENTIFIER, entry: before }));

    // The GM's warnings, caught on the GM client while the scenario runs.
    await script(`if ( !globalThis.dasDamageWarns ) {
      globalThis.dasDamageWarns = { notes: [], warn: ui.notifications.warn };
      ui.notifications.warn = function(message, options) { globalThis.dasDamageWarns.notes.push(String(message)); return globalThis.dasDamageWarns.warn.call(this, message, options); };
    } return true;`);
    ctx.restore(() => script(`if ( globalThis.dasDamageWarns ) { ui.notifications.warn = globalThis.dasDamageWarns.warn; delete globalThis.dasDamageWarns; }
      return true;`));
    const warnings = () => script("const n = globalThis.dasDamageWarns?.notes ?? []; return n.splice(0, n.length);");

    const m = await ctx.position(mage);
    const place = async (token, dx) => ctx.call("move-token", { tokenId: token.id, x: m.x + (dx * grid), y: m.y, elevation: m.elevation ?? 0 });
    /** Acid Splash over a rectangle of `width` squares from the Zombi; returns the roll's damage types and the warnings. */
    const splash = async width => {
      await ctx.setHp(zombi, 200);
      await ctx.setHp(bandit, 200);
      await warnings();
      const box = await ctx.box(zombi);
      const u = await ctx.use({ tokenId: mage.id, identifier: "acid-splash", activityType: "save",
        area: { shape: "rectangle", x: box.x, y: box.y, width: width * grid, height: grid }, usageConfig: { [MODULE_ID]: { confirmed: true } } });
      // An instantaneous area is removed by the engine itself: a region already gone is only logged.
      if ( u.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: u.regionId })
        .catch(err => ctx.log(`area already removed: ${err.message}`)));
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 });
      await pause(1500);
      return { targets: (r.targets ?? []).map(t => t.name).sort(), damages: r.damageRoll?.damages ?? [], notes: await warnings() };
    };
    const forceOf = s => s.damages.filter(d => d.type === "force").reduce((a, d) => a + (d.value ?? 0), 0);

    // 1. Zombi and Bandit in one roll.
    await place(zombi, 4);
    await place(bandit, 5);
    await pause(800);
    const both = await splash(2);
    if ( ctx.expect(both.targets.join() === "Bandit,Zombi", `Acid Splash reaches the Zombi and the Bandit (${both.targets.join(", ")})`) ) {
      ctx.expect(both.damages.length && !forceOf(both),
        `not every target is undead: no force part in the roll (${JSON.stringify(both.damages.map(d => [d.type, d.value]))})`);
      ctx.expect(both.notes.some(n => n.includes(NAME)), `the GM is warned, naming the part (${both.notes.join(" | ") || "no warning"})`);
    }

    // 2. Opposite: the Zombi alone.
    await place(bandit, 8);
    await pause(800);
    const alone = await splash(1);
    if ( ctx.expect(alone.targets.join() === "Zombi", `Acid Splash reaches the Zombi alone (${alone.targets.join(", ")})`) ) {
      ctx.expect(forceOf(alone) === 5, `every target is undead: the force part joins the roll (${JSON.stringify(alone.damages.map(d => [d.type, d.value]))})`);
      ctx.expect(!alone.notes.some(n => n.includes(NAME)), `no warning (${alone.notes.join(" | ") || "none"})`);
    }
  }
};
