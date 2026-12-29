/**
 * §361, batch O9g of the item pass: Elven Cloak. Test arena (Fighter, Zombie).
 *  The Zombie's passive Perception against the Fighter loses 5 when the Fighter wears the attuned cloak; stowed, it comes back.
 */
const DMG = "Compendium.dnd-dungeon-masters-guide.equipment.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "repasse-o9g2 — Cape elfique : Perception passive des ennemis −5",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier or Zombi missing: not applicable"); return; }
    if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-dungeon-masters-guide.equipment") ) {
      ctx.log("Dungeon Master's Guide missing: not applicable"); return;
    }
    const fighter = await ctx.token("Guerrier");
    const { data: ftok } = await ctx.call("get-scene-object", { type: "Token", objectId: fighter.id });
    const set = (itemId, data) => ctx.call("upsert-actor-item", { actorId: ftok.actorId, itemData: data, match: { path: "_id", value: itemId } });
    const passive = async () => (await ctx.engine("stealth", { op: "observers", tokenId: fighter.id }))?.find(o => o.name === "Zombi")?.passive;
    const cloak = await ctx.ensureItem(fighter, `${DMG}dmgCloakOfElvenk`);
    await set(cloak, { system: { equipped: false, attuned: false } });
    await pause(400);
    const plain = await passive();
    await set(cloak, { system: { equipped: true, attuned: true } });
    await pause(400);
    const cloaked = await passive();
    ctx.expect(Number.isFinite(plain) && (cloaked === plain - 5), `passive Perception of the Zombi: ${plain} → ${cloaked} with the cape`);
    await set(cloak, { system: { equipped: false, attuned: false } });
  }
};
