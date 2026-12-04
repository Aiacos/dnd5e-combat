/**
 * Arcana Unleashed, V1 and V5 (lot 0 bench list; lot 6, F4): the Keyholes Dagger's enchantments.
 *  - V5: its "Evolve to Ten" enchantment is a remote profile (`…REMOTE`, effect of the module's `effects` pack): dnd5e resolves it,
 *    the dagger keeps DAS's identifier `keyholes-dagger` (from its source, lot 0), the evolution adds its rider activity "Transform
 *    Weapon (Ten)", and a weapon form stacks on top. The applied form carries `flags.dnd5e.enchantmentProfile` = the profile's
 *    `…REMOTE` id — what lot 6's `effectEnds` (KEYHOLES_FORMS) recognises.
 *  - V1: the data gives the forms no duration (instantaneous): nothing in dnd5e removes them. Lot 6 ends each form at the start of
 *    the wielder's next turn (`effectEnds: casterTurnStart`). The evolution, permanent, stays.
 * Arène de test, Magicien and Bandit: the dagger lent as dnd5e imports it (source kept), equipped and attuned; Evolve to Ten, then in
 * combat on the Magicien's turn Transform Weapon (Ten), Club form; the Bandit's turn: the form is still there; the Magicien's next turn:
 * it is gone, the evolution stays.
 * Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Remis en état : dague prêtée, combat.
 */
import { aun, available, dasIdentifier, lend, readItem } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const EVOLVE_TEN = "CHNmFDT992GSAz4f";
const TRANSFORM_TEN = "wlWB1Lqe7VflURUl";
const CLUB = "4LYxXVHtbKREMOTE";   // Transform Weapon (Ten), profile → effects.w3IVYTBFKLlFCt8A (Club)

export default {
  name: "Arcana Unleashed — Keyholes Dagger : évolution distante, forme d'arme finie au tour suivant (V1, V5)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien ou Bandit absent : non applicable"); return; }
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const lent = await lend(ctx, mage, aun("items", "aunKeyholesDagoQ"), { ready: true });
    const dagger = lent.itemId;
    const who = await dasIdentifier(ctx, mage, dagger);
    ctx.log(`dague prêtée : ${JSON.stringify(lent)} ; moteur : ${JSON.stringify(who)}`);
    ctx.expect(who?.identifier === "keyholes-dagger", `le moteur reconnaît la dague comme keyholes-dagger (${who?.identifier}, de ${who?.from})`);

    // --- V5: the remote evolution ---------------------------------------------------------------------------------------
    const evo = await ctx.engine("enchant", { tokenId: mage.id, itemId: dagger, activityId: EVOLVE_TEN, targetItemId: dagger });
    await pause(1200);
    const d1 = await readItem(ctx, mage, dagger);
    const evoEffect = d1?.effects?.find(e => e.id === evo?.effectId);
    ctx.log(`Evolve to Ten : ${JSON.stringify(evo)} → ${JSON.stringify(evoEffect)}`);
    ctx.expect(!!evoEffect, "Evolve to Ten : l'enchantement distant est posé (dnd5e lit le pack effects)");
    ctx.expect(evoEffect?.profile === "OnLei5igs3REMOTE", `il porte l'id du profil distant (${evoEffect?.profile})`);
    const acts = (await ctx.call("run-script", { code: `return [...(canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.activities ?? [])].map(a => a.id);`,
      args: { t: mage.id, i: dagger } }))?.result ?? [];
    if ( !ctx.expect(acts.includes(TRANSFORM_TEN), `l'évolution ajoute « Transform Weapon (Ten) » (${acts.length} activités)`) ) return;
    ctx.expect((await dasIdentifier(ctx, mage, dagger))?.identifier === "keyholes-dagger", "évoluée, la dague reste keyholes-dagger");

    // --- V1: the weapon form, in combat -----------------------------------------------------------------------------------
    await ctx.startCombat([mage, bandit]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    for ( const [t, value] of [[mage, 20], [bandit, 10]] ) {
      const c = (await state()).combatants.find(x => x.tokenId === t.id);
      await ctx.call("set-initiative", { combatantId: c.id, value, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => { for ( let i = 0; (i < 4) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(1200); } return (await current()) === token.id; };
    if ( !ctx.expect(await turnOf(mage), "tour du Magicien") ) return;

    const form = await ctx.engine("enchant", { tokenId: mage.id, itemId: dagger, activityId: TRANSFORM_TEN, targetItemId: dagger, profile: CLUB });
    await pause(1200);
    const d2 = await readItem(ctx, mage, dagger);
    const formEffect = d2?.effects?.find(e => e.id === form?.effectId);
    ctx.log(`forme Club : ${JSON.stringify(formEffect)} ; arme de base ${d2?.baseItem} ; nom ${d2?.name}`);
    if ( !ctx.expect(!!formEffect, "Transform Weapon (Ten) : la forme Club est posée") ) return;
    ctx.expect(formEffect.profile === CLUB, `la forme porte l'id de son profil distant, celui de KEYHOLES_FORMS (${formEffect.profile})`);
    ctx.expect(d2.baseItem === "club", `la dague est devenue un gourdin (arme de base ${d2.baseItem})`);
    ctx.expect(d2.effects.some(e => e.id === evo?.effectId), "évolution et forme empilées");
    ctx.log(`durée de la forme dans la donnée : ${JSON.stringify(formEffect.duration)}`);

    if ( !ctx.expect(await turnOf(bandit), "tour du Bandit") ) return;
    await pause(1500);
    ctx.expect((await readItem(ctx, mage, dagger))?.effects?.some(e => e.id === form.effectId), "tour du Bandit : la forme est toujours là");
    if ( !ctx.expect(await turnOf(mage), "tour suivant du Magicien") ) return;
    await pause(2500);
    const d3 = await readItem(ctx, mage, dagger);
    ctx.expect(!d3?.effects?.some(e => e.id === form.effectId), "début du tour suivant du Magicien : la forme est finie");
    ctx.expect(d3?.effects?.some(e => e.id === evo?.effectId), "l'évolution, permanente, reste");
    ctx.expect(d3?.baseItem !== "club", `la dague a repris sa forme (arme de base ${d3?.baseItem})`);
  }
};
