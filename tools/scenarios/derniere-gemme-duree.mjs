/**
 * SUM-131 — the last of a consumable that summons by itself: dnd5e deletes the gem as it is broken, and its type has no duration of its
 * own. « Arène de test », out of combat, the Magicien breaks an elemental gem (one hour) with two in the stack (one is left: the witness),
 * then the last one: both times the elemental has its end time, one hour later.
 * Put back: the gems, the summoned tokens.
 */
const GEM = "Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgBlueElemental";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const BREAK = `
Hooks.once("dnd5e.preSummon", a => { a.getPlacement = async () => [{ x: args.x, y: args.y, elevation: 0, rotation: 0 }]; });
canvas.scene.tokens.get(args.id).actor.items.get(args.item).system.activities.find(a => a.type === "summon")
  .use({ "dnd5e-combat": { confirmed: true, autoReact: "none" } }, { configure: false }).catch(err => console.error(err));
return game.time.worldTime;`;

const STATE = `const t = canvas.scene.tokens.get(args.id), f = t?.flags["dnd5e-combat"] ?? {}, gem = canvas.scene.tokens.get(args.mage).actor.items.get(args.item);
return { left: gem?.system.quantity ?? 0, expiresAt: f.expiresAt ?? null, kept: f.summonItem?.flags?.["dnd5e-combat"]?.kept ?? null, size: JSON.stringify(f.summonItem ?? "").length };`;

export default {
  name: "derniere-gemme-duree — what the last elemental gem summons still ends after its hour (SUM-131)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien required: not applicable"); return; }
    await ctx.closeWindowsAfter();
    const mage = await ctx.token("Magicien");
    const gm = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 20000 }).then(r => r?.result);
    const grid = await ctx.gridSize(), home = await ctx.position(mage);
    const there = new Set(tokens.map(t => t.id));
    const clear = async () => {
      for ( const t of await ctx.liveTokens() ) if ( !there.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    };
    ctx.restore(clear);

    for ( const quantity of [2, 1] ) {
      const tag = (quantity === 2) ? "a gem left" : "the last gem";
      const item = await gm(`const d = (await fromUuid(args.gem)).toObject(); d.system.quantity = args.quantity; delete d._id;
        const [made] = await canvas.scene.tokens.get(args.id).actor.createEmbeddedDocuments("Item", [d]); return made.id;`, { id: mage.id, gem: GEM, quantity });
      ctx.restore(() => gm("await canvas.scene.tokens.get(args.id).actor.items.get(args.item)?.delete(); return true;", { id: mage.id, item }));
      const now = await gm(BREAK, { id: mage.id, item, x: home.x + (3 * grid), y: home.y + (3 * grid) });
      let made = null;
      for ( let i = 0; (i < 20) && !made; i++ ) { await pause(600); made = (await ctx.liveTokens()).find(t => !there.has(t.id)) ?? null; }
      await pause(2000);
      const s = made ? await gm(STATE, { id: made.id, mage: mage.id, item }) : null;
      ctx.expect(!!s && (s.left === quantity - 1), `${tag}: the elemental is placed (${JSON.stringify(s)})`);
      const lasts = (s?.expiresAt ?? 0) - now;
      ctx.expect((lasts >= 3600) && (lasts < 3700), `${tag}: it ends one hour later (${s?.expiresAt ? `${lasts} s` : "no end time"})`);
      await clear();
      await pause(800);
    }
  }
};
