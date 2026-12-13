/**
 * §149, §584: the grip of a Versatile weapon, read from the one list of what is held (`handsHeld`, adapter/spells/hands.mjs). « Arène des
 * refus » (`node tools/arene-refus.mjs`), the pregen Wizard and his Quarterstaff (1d6, 1d8 with two hands), Full automation.
 *  1. The staff alone in hand: two hands (1d8).
 * *  2. The staff and a lit torch (lit through api.ui.toggleLight): one hand (1d6) — before 2026-12-01 a torch was not counted.
 *  3. The staff and a dagger equipped: one hand.
 * Puts back what was equipped; removes the lent torch.
 */
const MODULE_ID = "dnd5e-combat";
const EQ = "Compendium.dnd-players-handbook.equipment.Item";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "versatile weapon — one or two hands from what is held",
  scene: "Arène des refus",

  async run(ctx) {
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook.equipment") ) { ctx.log("Player's Handbook missing: not applicable"); return; }
    const level = await ctx.call("get-setting", { namespace: MODULE_ID, key: "automationLevel" }).catch(() => null);
    if ( (level?.value ?? level) && !["full", "cinematic"].includes(level?.value ?? level) ) { ctx.log(`automation level ${level?.value ?? level}: not applicable`); return; }
    const mage = await ctx.token("Mage des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const actorId = (await ctx.call("get-scene-object", { type: "Token", objectId: mage.id })).data.actorId;
    // The pregen Wizard's staff: identifier « staff » in the Player's Handbook 3.0 (a Versatile weapon, also a focus).
    const staff = (await ctx.call("run-script", { code: `return canvas.tokens.get(${JSON.stringify(mage.id)})?.actor.items
      .find(i => (i.type === "weapon") && i.system.properties?.has("ver"))?.id ?? null;` }))?.result;
    if ( !staff ) { ctx.log("no Versatile weapon on the Mage: not applicable"); return; }
    const script = async code => (await ctx.call("run-script", { code: `const actor = canvas.tokens.get(${JSON.stringify(mage.id)})?.actor; ${code}` }))?.result;

    const original = await script(`return actor.items.filter(i => i.system?.equipped).map(i => i.id);`);
    ctx.restore(() => script(`const keep = ${JSON.stringify(original)};
      await actor.updateEmbeddedDocuments("Item", actor.items.filter(i => "equipped" in (i.system ?? {}))
        .filter(i => i.system.equipped !== keep.includes(i.id)).map(i => ({ _id: i.id, "system.equipped": keep.includes(i.id) })));`).catch(() => {}));
    ctx.restore(async () => {
      const fx = await script(`return actor.effects.filter(e => e.flags?.["${MODULE_ID}"]?.carriedLightOf).map(e => e.id);`).catch(() => []);
      for ( const id of fx ?? [] ) await ctx.call("remove-embedded-effect", { documentType: "Actor", id: actorId, effectId: id }).catch(() => {});
    });
    /** Only these weapons and shields equipped (other equipment untouched). */
    const equipOnly = ids => script(`const keep = ${JSON.stringify(ids)};
      await actor.updateEmbeddedDocuments("Item", actor.items.filter(i => (i.type === "weapon") || ((i.type === "equipment") && (i.system.type?.value === "shield")))
        .map(i => ({ _id: i.id, "system.equipped": keep.includes(i.id) })));`);
    /** Attacks the dummy with the staff; the attack mode dnd5e rolled with, read on the attack message. */
    const attack = async label => {
      const since = Date.now();
      await ctx.use({ tokenId: mage.id, itemId: staff, activityType: "attack", targetTokenIds: [dummy.id] });
      await pause(4000);
      const r = await script(`const ms = game.messages.contents.filter(m => (m.timestamp >= ${since}) && (m.speaker?.actor === actor.id));
        const atk = ms.find(m => m.rolls?.[0]?.options?.attackMode);
        const dmg = ms.filter(m => m.rolls?.some(r => r.constructor?.name === "DamageRoll")).flatMap(m => m.rolls.map(r => r.formula));
        return { mode: atk?.rolls?.[0]?.options?.attackMode ?? null, damage: dmg };`);
      ctx.log(`${label}: mode ${r?.mode}, damage ${r?.damage?.join(" | ") || "not rolled (miss)"}`);
      return r ?? {};
    };

    // 1. The staff alone.
    await equipOnly([staff]);
    await pause(800);
    const alone = await attack("staff alone");
    ctx.expect(alone.mode === "twoHanded", `staff alone: two hands (${alone.mode})`);
    ctx.expect(!alone.damage?.length || alone.damage.some(f => /d8/.test(f)), `staff alone: 1d8 damage (${alone.damage?.join(" | ")})`);

    // 2. A lit torch in the other hand.
    const torch = await ctx.ensureItem(mage, `${EQ}.gYKSyS7STTresmnS`);
    ctx.restore(async () => {
      for ( const id of [torch] ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: actorId, itemId: id }).catch(() => {});
    });
    await script(`await actor.items.get(${JSON.stringify(torch)})?.update({ "system.equipped": true });`);
    // Lit through the engine (the Mage also carries a lamp: the tinderbox would ask which source to light).
    const toggled = await script(`return await game.modules.get("${MODULE_ID}").api.ui.toggleLight(actor.items.get(${JSON.stringify(torch)}), true);`);
    ctx.log(`torch: ${JSON.stringify(toggled)}`);
    await pause(2000);
    const lit = await script(`return actor.effects.filter(e => e.flags?.["${MODULE_ID}"]?.carriedLightOf).length;`);
    ctx.expect(lit > 0, "the torch is lit");
    const withTorch = await attack("staff and lit torch");
    ctx.expect(withTorch.mode === "oneHanded", `staff and lit torch: one hand (${withTorch.mode})`);
    ctx.expect(!withTorch.damage?.length || withTorch.damage.some(f => /d6/.test(f)), `staff and lit torch: 1d6 damage (${withTorch.damage?.join(" | ")})`);
    for ( const id of await script(`return actor.effects.filter(e => e.flags?.["${MODULE_ID}"]?.carriedLightOf).map(e => e.id);`) ?? [] ) {
      await ctx.call("remove-embedded-effect", { documentType: "Actor", id: actorId, effectId: id }).catch(() => {});
    }
    await script(`await actor.items.get(${JSON.stringify(torch)})?.update({ "system.equipped": false });`);

    // 3. A dagger equipped beside the staff.
    const dagger = await script(`return actor.items.find(i => i.system.identifier === "dagger")?.id ?? null;`);
    if ( dagger ) {
      await equipOnly([staff, dagger]);
      await pause(800);
      const withDagger = await attack("staff and dagger");
      ctx.expect(withDagger.mode === "oneHanded", `staff and dagger: one hand (${withDagger.mode})`);
    }
    else ctx.log("no dagger on the Wizard: case 3 skipped");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
