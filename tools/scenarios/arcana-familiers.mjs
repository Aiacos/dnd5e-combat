/**
 * Arcana Unleashed, V6 (lot 0 bench list; lot 4, F2): the familiars the module adds are treated as familiars (§107: own initiative,
 * basic actions without the attack, vision, dimensional pocket).
 *  - Elemental Familiar and Otherworldly Familiar: their enchantment ("Elemental Energy", "Enchant") put on Find Familiar adds five
 *    summon activities to the spell (riders): summoned from the spell, `find-familiar`'s rule applies.
 *  - Necromancy Spellbook: its "Summon Undead Familiar" activity is on the feature itself; DAS declares `summon: { familiar: true }`
 *    on `necromancy-spellbook` (lot 4).
 *  - Necklace of the Beastly Familiar (Azurite): its cast activity's copy of Find Familiar (when dnd5e has made it on the sheet).
 * Arène de test, Magicien: the features and the spell lent, each familiar summoned by `api.mcp.summonAt` (a CR 0 creature supplied, the
 * Stirge of the world, for the "by CR" summons), then its state read (`api.mcp.familiar`).
 * Battle Familiar (replace the existing familiar) is not played: lot 4 left that part to the table (lot 9 table).
 * Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Remis en état : invocations (tokens et acteurs),
 * items prêtés, poche.
 */
import { aun, available, lend } from "../lib/arcana.mjs";

const FIND_FAMILIAR = "Compendium.dnd-players-handbook.spells.Item.phbsplFindFamili";
const CR0 = "Actor.mmStirge00000000";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed — familiers élémentaire, d'outre-monde, du grimoire et du collier reconnus comme familiers (V6)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien absent : non applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const grid = await ctx.gridSize();
    const home = await ctx.position(wizard);
    const tokens0 = new Set((await ctx.liveTokens()).map(t => t.id));
    const actors0 = new Set((await ctx.call("list-actors", {})).map(a => a.id));
    const clear = async () => {
      for ( const t of (await ctx.liveTokens()).filter(t => !tokens0.has(t.id)) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    };
    ctx.restore(async () => {
      await ctx.engine("familiar", { tokenId: wizard.id, clear: true }).catch(() => {});
      await clear();
      for ( const a of await ctx.call("list-actors", {}) ) if ( !actors0.has(a.id) ) await ctx.call("trash-document", { documentType: "Actor", documentId: a.id }).catch(() => {});
    });
    const summon = async (label, args) => {
      await clear();
      const s = await ctx.engine("summonAt", { tokenId: wizard.id, x: home.x + (2 * grid), y: home.y, ...args }).catch(err => ({ error: err.message }));
      await pause(2500);
      const fam = s?.tokens?.[0];
      if ( !ctx.expect(!!fam, `${label} : invoqué (${fam?.name ?? s?.error ?? "rien"})`) ) return;
      const st = await ctx.engine("familiar", { tokenId: fam.id });
      ctx.log(`${label} : ${JSON.stringify({ familiar: st.familiar, sight: st.sight, basics: st.basics, canPocket: st.canPocket })}`);
      ctx.expect(st.familiar === true, `${label} : reconnu comme familier`);
      ctx.expect(st.basics.includes("help") && !st.basics.includes("unarmed"), `${label} : actions de base sans l'attaque (${st.basics.join(", ")})`);
    };

    // 1-2. Elemental / Otherworldly Familiar: the enchantment on Find Familiar, then one of the activities it adds.
    const spell = await lend(ctx, wizard, FIND_FAMILIAR);
    for ( const [label, uuid, enchantId, riderId] of [
      ["Elemental Familiar (acide)", aun("feats", "aunElementalFami"), "zAyEWaJHR3KtwzoR", "Acid Elemental Familiar"],
      ["Otherworldly Familiar (nécrotique)", aun("feats", "aunOtherworldlyF"), "U9Q5ylLD13l7lKpe", "Otherworldly Necrotic Familiar"]
    ] ) {
      const before = new Set(((await ctx.call("run-script", { code: `return [...(canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.activities ?? [])].map(a => a.id);`,
        args: { t: wizard.id, i: spell.itemId } }))?.result ?? []));
      const feat = await lend(ctx, wizard, uuid);
      const ench = await ctx.engine("enchant", { tokenId: wizard.id, itemId: feat.itemId, activityId: enchantId, targetItemId: spell.itemId })
        .catch(err => ({ error: err.message }));
      await pause(1200);
      // dnd5e copies the rider activities onto the spell under new ids: found by name among the new ones.
      const acts = (await ctx.call("run-script", { code: `return [...(canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.activities ?? [])].map(a => ({ id: a.id, name: a.name, type: a.type }));`,
        args: { t: wizard.id, i: spell.itemId } }))?.result ?? [];
      const added = acts.filter(a => !before.has(a.id));
      ctx.log(`${label} : enchantement ${JSON.stringify(ench)}, ajoutées : ${added.map(a => a.name).join(", ")}`);
      const rider = added.find(a => (a.type === "summon") && (a.name === riderId));
      if ( !ctx.expect(!!rider, `${label} : l'enchantement ajoute ses invocations à Appel de familier`) ) continue;
      await summon(label, { itemId: spell.itemId, activityId: rider.id, actorUuid: CR0 });
      // The enchantment comes off before the next one (one enchantment of the kind on the spell).
      if ( ench?.effectId ) await ctx.call("run-script", { code: `await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.effects.get(args.e)?.delete();`,
        args: { t: wizard.id, i: spell.itemId, e: ench.effectId } }).catch(() => {});
      await pause(800);
    }

    // 3. Necromancy Spellbook: the summon on the feature.
    const book = await lend(ctx, wizard, aun("subclasses", "aunNecromancySpe"));
    await summon("Necromancy Spellbook (squelette)", { itemId: book.itemId, activityId: "vyRxhUtaKh4LiX4R" });

    // 4. Necklace of the Beastly Familiar: its copy of Find Familiar, when dnd5e has made one.
    await lend(ctx, wizard, aun("items", "aunNecklaceoftdK"), { ready: true });
    await pause(1500);
    const cached = (await ctx.call("run-script", { code: `const actor = canvas.tokens.get(args.t)?.actor;
      const necklace = actor?.items.find(i => i.system.identifier === "necklace-of-the-beastly-familiar-azurite");
      const copy = actor?.items.find(i => (i.getFlag("dnd5e", "cachedFor") ?? "").includes(necklace?.id ?? "-"));
      return copy ? { id: copy.id, identifier: copy.system.identifier } : null;`, args: { t: wizard.id } }))?.result;
    ctx.log(`collier : copie du sort ${JSON.stringify(cached)}`);
    if ( cached?.id ) await summon("Collier du familier bestial", { itemId: cached.id, actorUuid: CR0 });
    else ctx.log("collier : dnd5e n'a pas fait de copie du sort sur la fiche — non joué");
  }
};
