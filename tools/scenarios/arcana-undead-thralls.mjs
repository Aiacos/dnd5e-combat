/**
 * Arcana Unleashed, V3 (lot 0 bench list): Undead Thralls (Necromancer 6) and Animate Dead. The feature raises the spell's effective
 * level by 1: 3 undead with a level 3 slot, 5 with a level 4 one. Its ModifyItem advancement (`TQyDraJOy8HtXiZL`) puts on Animate Dead
 * a remote enchantment (`WyUCK5w0TSWq7i7N`) that overrides the summon activity's profiles (count `2 + @scaling.increase * 2`) and adds
 * HP and necrotic damage bonuses.
 * Arène de test, Magicien: Animate Dead (Player's Handbook) and Undead Thralls lent (sources kept), the advancement played as dnd5e
 * plays it, then the spell's summon activity read:
 *  1. its Skeleton and Zombie profiles are still there (bench 2026-12-04: the module's override value is not valid JSON — a comma is
 *     missing between the two profiles — and the activity is left with one empty profile: nothing can be animated);
 *  2. the number of creatures the profiles give at slot 3 and 4 (dnd5e's count formula, `@scaling.increase` 0 and 1): 3 and 5;
 *  3. the HP and damage bonuses are there.
 * Fails until the module's data is fixed (or DAS corrects it). Needs the module active in the bench's world copy:
 * `ACTIVER=dnd-arcana-unleashed`. Remis en état : items prêtés (et l'enchantement posé avec eux).
 */
import { applyModifyItem, aun, available, lend } from "../lib/arcana.mjs";

const ANIMATE_DEAD = "Compendium.dnd-players-handbook.spells.Item.phbsplAnimateDea";

export default {
  name: "Arcana Unleashed — Undead Thralls : Animation des morts garde ses profils, 3 et 5 morts-vivants (V3)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien absent : non applicable"); return; }
    const mage = await ctx.token("Magicien");
    const spell = await lend(ctx, mage, ANIMATE_DEAD);
    const feat = await lend(ctx, mage, aun("subclasses", "aunUndeadThralls"));
    const read = async () => (await ctx.call("run-script", { code: `
      const item = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      const a = item?.system.activities.find(x => x.type === "summon");
      if ( !a ) return null;
      const data = a.getRollData?.() ?? item.getRollData();
      const count = (p, increase) => {
        if ( !p.count ) return 1;
        try { return new Roll(String(p.count), foundry.utils.mergeObject(foundry.utils.deepClone(data), { scaling: { increase } })).evaluateSync().total; }
        catch(err) { return "error: " + err.message; }
      };
      return { profiles: a.profiles.map(p => ({ name: p.name ?? null, uuid: p.uuid ?? null, count: p.count ?? null, at3: count(p, 0), at4: count(p, 1) })),
        bonuses: { hp: a.bonuses?.hp ?? "", attackDamage: a.bonuses?.attackDamage ?? "" }, effects: item.effects.map(e => e.name) };`,
    args: { t: mage.id, i: spell.itemId } }))?.result;

    const before = await read();
    ctx.log(`Animation des morts avant : ${JSON.stringify(before)}`);
    if ( !ctx.expect((before?.profiles?.length ?? 0) >= 2, "sans l'aptitude : le sort a ses profils Squelette et Zombi") ) return;
    const made = await applyModifyItem(ctx, mage, feat.itemId, "TQyDraJOy8HtXiZL");
    const mine = made.filter(m => m.item === spell.itemId);
    ctx.log(`avancement joué : ${JSON.stringify(made)}`);
    if ( !ctx.expect(mine.length === 1, "l'enchantement d'Undead Thralls est posé sur Animation des morts") ) return;
    const after = await read();
    ctx.log(`Animation des morts après : ${JSON.stringify(after)}`);

    const kept = (after?.profiles ?? []).filter(p => p.uuid);
    ctx.expect(kept.length >= 2, `les profils Squelette et Zombi restent (${(after?.profiles ?? []).map(p => p.name ?? p.uuid ?? "vide").join(", ")})`);
    const at3 = kept.map(p => p.at3), at4 = kept.map(p => p.at4);
    ctx.expect(kept.length && kept.every(p => p.at3 === 3), `emplacement 3 (niveau effectif 4) : 3 morts-vivants (${at3.join(", ") || "aucun profil"})`);
    ctx.expect(kept.length && kept.every(p => p.at4 === 5), `emplacement 4 (niveau effectif 5) : 5 morts-vivants (${at4.join(", ") || "aucun profil"})`);
    ctx.expect(!!after?.bonuses?.hp && !!after?.bonuses?.attackDamage, `bonus de PV et de dégâts nécrotiques posés (${JSON.stringify(after?.bonuses)})`);
  }
};
