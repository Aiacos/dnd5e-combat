/**
 * Arcana Unleashed, bench campaign C1 (theme A, checks 1–2; family 5, Necromancy Adept): what a feature does right after its bearer's
 * own spell, at the slot's level (`afterCast.scaling: "slot"`, `healBonus: "slot"`), the cast level read from the usage card.
 *  1. Abjuration Adept (Alara, cleric 5): Shield of Faith cast at level 3 → the question names the feature; Alara chosen → 6 temporary
 *     hit points (2 × the slot's level). The usage card's `system.scaling` is 2 and `system.level` 3 (dnd5e 6.1.2 declares both: the
 *     Arcane Ward's recharge reads the second — played in `egide-abjurateur`).
 *  2. Undead Vitality (Necromancy Spellbook, Magicien, wizard 5): False Life cast at level 2 → only undead offered; the Zombi chosen →
 *     healed by 2 + 5 (the slot's level + the wizard level).
 *  3. Necromancy Adept (Magicien): False Life at level 3 → the question offers the smallest and the largest Hit Die; the largest chosen
 *     → healed by 1d6 + 3, one Hit Point Die spent. A cantrip of Necromancy (Toll the Dead) and a spell of another school with a slot
 *     (Magic Missile) → no question.
 *  4. Transmutation Adept (Magicien, on its turn): Jump cast at level 2 → "Yes" → +10 feet of walking speed (5 × the slot's level).
 * Arène de test: Alara, Magicien, Zombi, Bandit. Features and spells lent (`lend`), slots set for the scenario.
 * Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Remis en état : items prêtés, emplacements, PV,
 * PV temporaires, dés de vie, position du Zombi, combat.
 */
import { answerChoice, aun, available, buttonLike, keepVitals, lend, openDialogs, setSlots, vitals } from "../lib/arcana.mjs";

const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C1 — échelle : Abjuration Adept, Undead Vitality, Necromancy Adept, Transmutation Adept au niveau de l'emplacement",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Alara", "Magicien", "Zombi", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Alara, Magicien, Zombi ou Bandit absent : non applicable"); return; }
    const alara = await ctx.token("Alara");
    const wizard = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const bandit = await ctx.token("Bandit");
    for ( const t of [alara, wizard, zombi] ) await keepVitals(ctx, t);
    await setSlots(ctx, alara, { spell1: 4, spell2: 3, spell3: 2 });
    await setSlots(ctx, wizard, { spell1: 4, spell2: 3, spell3: 2 });

    /** Casts `itemId` at `level` and answers the question matching `re` with `pick`; rend { usage, asked }. */
    const cast = async (caster, itemId, level, targets, re, pick, ms=10000) => {
      const known = await openDialogs(ctx);
      const used = await ctx.use({ tokenId: caster.id, itemId, consume: false, targetTokenIds: targets.map(t => t.id),
        ...(level ? { usageConfig: { spell: { slot: `spell${level}` } } } : {}) });
      const asked = await answerChoice(ctx, re, pick, { ms, known });
      await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2500);
      return { usage: used.usageMessageId, asked };
    };
    const usageCard = async id => (await ctx.call("run-script", { code: `const m = game.messages.get(args.id);
      return m ? { scaling: m.system.scaling, level: m.system.level } : null;`, args: { id } }))?.result ?? null;

    // 1. Abjuration Adept.
    await lend(ctx, alara, aun("feats", "aunAbjurationAde"));
    const faith = await lend(ctx, alara, PHB("phbsplShieldofFa"));
    await ctx.call("update-actor", { actorId: alara.actorId, actorData: { "system.attributes.hp.temp": 0 } });
    const a = await cast(alara, faith.itemId, 3, [alara], /Abjuration Adept/, buttonLike(/^Alara$/));
    ctx.log(`Abjuration Adept : ${JSON.stringify(a.asked).slice(0, 1500)}`);
    ctx.expect(!!a.asked, "Abjuration Adept : la question vient après Bouclier de la foi lancé au niveau 3");
    const card = await usageCard(a.usage);
    ctx.expect(card?.scaling === 2 && card?.level === 3, `carte d'utilisation : system.scaling 2, system.level 3 (${JSON.stringify(card)})`);
    ctx.expect((await vitals(ctx, alara))?.temp === 6, `Abjuration Adept : 6 PV temporaires (2 × 3) — ${(await vitals(ctx, alara))?.temp}`);
    await ctx.removeEffectsNamed(alara, /Shield of Faith|Bouclier de la foi/i).catch(() => {});

    // 2. Undead Vitality: the Zombi within 60 feet of the Magicien, wounded.
    const grid = await ctx.gridSize();
    const home = await ctx.position(wizard);
    const zHome = await ctx.position(zombi);
    ctx.restore(() => ctx.call("move-token", { tokenId: zombi.id, x: zHome.x, y: zHome.y, elevation: zHome.elevation }).catch(() => null));
    await ctx.call("move-token", { tokenId: zombi.id, x: home.x + (3 * grid), y: home.y, elevation: home.elevation }).catch(() => null);
    await ctx.setHp(zombi, 2);
    const book = await lend(ctx, wizard, aun("subclasses", "aunNecromancySpe"));
    const falseLife = await lend(ctx, wizard, PHB("phbsplFalseLife0"));
    const u = await cast(wizard, falseLife.itemId, 2, [wizard], /Necromancy Spellbook|Undead Vitality/, buttonLike(/^Zombi$/));
    ctx.log(`Undead Vitality : ${JSON.stringify(u.asked)}`);
    ctx.expect(!!u.asked, "Undead Vitality : la question vient après Simulacre de vie au niveau 2");
    const offered = (u.asked?.buttons ?? []).slice(1);
    ctx.expect(offered.includes("Zombi") && !offered.some(n => ["Magicien", "Bandit", "Alara"].includes(n)), `seuls des morts-vivants proposés (${offered.join(", ")})`);
    ctx.expect((await ctx.hp(zombi)) === 2 + 7, `Undead Vitality : Zombi soigné de 2 + 5 = 7 (2 → ${await ctx.hp(zombi)})`);
    await ctx.call("run-script", { code: `await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.delete();`, args: { t: wizard.id, i: book.itemId } });

    // 3. Necromancy Adept.
    await lend(ctx, wizard, aun("feats", "aunNecromancyAde"));
    const max = (await vitals(ctx, wizard)).max;
    await ctx.setHp(wizard, max - 20);
    const v0 = await vitals(ctx, wizard);
    const n = await cast(wizard, falseLife.itemId, 3, [wizard], /Necromancy Adept/, buttonLike(/Largest|plus grand/i));
    ctx.log(`Necromancy Adept : ${JSON.stringify(n.asked)}`);
    ctx.expect((n.asked?.buttons ?? []).length === 3, `Necromancy Adept : « non », plus petit et plus grand dé proposés (${(n.asked?.buttons ?? []).join(" | ")})`);
    const v1 = await vitals(ctx, wizard);
    const healed = v1.hp - v0.hp;
    ctx.expect((healed >= 4) && (healed <= 9), `Necromancy Adept : soin 1d6 + 3, entre 4 et 9 (${healed})`);
    ctx.expect(v1.hd === v0.hd - 1, `un dé de vie dépensé (${v0.hd} → ${v1.hd})`);
    const toll = await lend(ctx, wizard, PHB("phbsplTolltheDea"));
    const t = await cast(wizard, toll.itemId, 0, [bandit], /Necromancy Adept/, () => null, 6000);
    ctx.expect(!t.asked, "Necromancy Adept : rien après un tour de magie de nécromancie (Glas)");
    const missile = await ctx.itemId(wizard.id, "magic-missile");
    const m = await cast(wizard, missile, 1, [bandit], /Necromancy Adept/, () => null, 6000);
    ctx.expect(!m.asked, "Necromancy Adept : rien après un sort d'une autre école (Projectile magique)");

    // 4. Transmutation Adept, on the Magicien's turn.
    await lend(ctx, wizard, aun("feats", "aunTransmutation"));
    const jump = await lend(ctx, wizard, PHB("phbsplJump000000"));
    await ctx.startCombat([wizard, bandit]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [tok, init] of [[wizard, 20], [bandit, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 3) && ((await current()) !== wizard.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    const w0 = (await vitals(ctx, wizard)).walk;
    const j = await cast(wizard, jump.itemId, 2, [wizard], /Transmutation Adept/, buttonLike(/^Oui$|^Yes$/));
    ctx.log(`Transmutation Adept : ${JSON.stringify(j.asked)}`);
    ctx.expect(!!j.asked, "Transmutation Adept : la question vient après Saut au niveau 2, pendant son tour");
    const w1 = (await vitals(ctx, wizard)).walk;
    ctx.expect(w1 === w0 + 10, `Transmutation Adept : vitesse +10 pi (5 × 2) — ${w0} → ${w1}`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
