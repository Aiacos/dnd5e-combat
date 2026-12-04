/**
 * Arcana Unleashed, bench campaign C3 (theme D, checks 18 to 21): a creature's own reroll or die after a d20.
 *  19. Spell Resistant (`rollBonus.magic`): the Guerrier fails the Mage's Command (forced natural 1) → 1d6 offered; he fails the
 *      Bandit's Alchemist's Fire (a mundane save, forced 1) → not offered.
 *  18. Indomitable Teleport (`afterRollBonus` on Indomitable): the Guerrier fails Command → Indomitable's reroll offered (forced 20:
 *      it succeeds; the question shows its bonus resolved, +1) → then the teleport question; accepted → the feature's Teleport
 *      activity is used (dnd5e's own teleport: its card, whose button plans the move — the move itself is the player's).
 *  20. Keyholes Dagger, Reroll Miss (`rollBonus.reroll`, `withItem`): before the third evolution ("Reroll Miss" is a hidden rider
 *      activity) → nothing offered; evolved (Ten, Many), the Magicien misses the Bandit with the dagger (forced 2) → the
 *      reroll offered (forced 20: hits), its use spent; a miss with another weapon (his quarterstaff) → nothing; a dagger miss with no
 *      use left → nothing. (The dagger's forms and evolution: `arcana-keyholes-dagger`.)
 *  21. Lucky Foot (`reroll.natural: 1`): a natural 1 on a Strength check the Guerrier makes against DC 1 (it succeeds anyway) → the
 *      reroll offered, accepted → the foot is used and disintegrates (removed from the sheet).
 * Arène de test: Guerrier (fighter), Magicien, Mage (Command lent, at will), Bandit (Alchemist's Fire lent). Items lent (`lend`).
 * Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Remis en état : items prêtés, positions, PV,
 * effets de Command, combat.
 */
import { answerChoice, aun, available, lend, openDialogs, readItem } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const COMMAND = "Compendium.dnd-players-handbook.spells.Item.phbsplCommand000";
const ALCHEMISTS_FIRE = "Compendium.dnd-players-handbook.equipment.Item.phbagAlchemistsF";
const INDOMITABLE = "Compendium.dnd-players-handbook.classes.Item.phbftrIndomitabl";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
/** The first option after the refusal ("No", "Keep"…): accepted. */
const accept = buttons => buttons[1]?.action ?? null;
const none = () => null;

export default {
  name: "Arcana Unleashed C3 — relances : Spell Resistant, Indomitable Teleport, Keyholes Dagger, Lucky Foot",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Magicien", "Guerrier", "Mage", "Bandit"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const wizard = await ctx.token("Magicien");
    const fighter = await ctx.token("Guerrier");
    const mage = await ctx.token("Mage");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const all = [wizard, fighter, mage, bandit];
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const home = homes.get(wizard.id);
    const place = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y + (dy * grid), elevation: 0 });
    const clean = async () => {
      await ctx.removeEffectsFrom(fighter, "command").catch(() => {});
      await ctx.removeEffectsNamed(fighter, /^(Command|Injonction|Burning|En feu)/i).catch(() => {});
      await ctx.setHp(fighter, 999).catch(() => {});
    };
    ctx.restore(async () => {
      await clean();
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });
    const removeItem = (t, id) => ctx.call("remove-embedded-item", { documentType: "Actor", id: t.actorId, itemId: id }).catch(() => {});
    const command = (await lend(ctx, mage, COMMAND, { system: { method: "atwill" } })).itemId;
    const fire = (await lend(ctx, bandit, ALCHEMISTS_FIRE, { system: { quantity: 20 } })).itemId;

    /** `source` uses `itemId` on the Guerrier, his save forced to a natural 1; the question of `re`, answered by `pick` (`before` first). */
    const saveAgainst = async (source, itemId, { re, pick=accept, before=null, next=null }) => {
      await clean();
      await pause(500);
      const known = await openDialogs(ctx);
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face: 1, count: 1 });
      const u = await ctx.use({ tokenId: source.id, itemId, consume: false, targetTokenIds: [fighter.id] });
      const asked = await answerChoice(ctx, re, pick, { ms: 15000, known, before });
      // A second question that follows the first one's answer, before the save is settled (Indomitable Teleport).
      const then = next ? await answerChoice(ctx, next.re, next.pick ?? accept, { ms: 15000, known }) : null;
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2000);
      return { asked, then, r, msgs: await ctx.messagesSince(since) };
    };

    await place(wizard, 0, 0);
    await place(fighter, 2, 0);
    await place(bandit, 3, 0);
    await place(mage, 6, 0);
    await pause(1000);

    // 19. Spell Resistant.
    const resistant = await lend(ctx, fighter, aun("feats", "aunSpellResistan"));
    const s1 = await saveAgainst(mage, command, { re: /Spell Resistant|Magic Resistant/i });
    ctx.log(`Spell Resistant, Command : ${JSON.stringify(s1.asked)}`);
    ctx.expect(!!s1.asked && /1d6/.test(s1.asked.text), "Spell Resistant : 1d6 proposé sur la sauvegarde ratée contre un sort");
    ctx.expect(s1.msgs.some(m => m.flags?.[MODULE_ID]?.rollBonus?.item === "spell-resistant"), "le d6 est lancé et ajouté");
    await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.uses.spent": 0 }, match: { path: "_id", value: resistant.itemId } });
    const s2 = await saveAgainst(bandit, fire, { re: /Spell Resistant|Magic Resistant/i, pick: none });
    const fireSave = s2.msgs.find(m => (m.type === "save") && (m.alias === "Guerrier"));
    ctx.expect(!!fireSave, `le Feu grégeois du Bandit demande une sauvegarde au Guerrier (${s2.msgs.map(m => m.type).join(", ")})`);
    ctx.expect(!s2.asked, `Feu grégeois (non magique) : Spell Resistant pas proposé (${s2.asked?.title ?? "aucune question"})`);
    await removeItem(fighter, resistant.itemId);

    // 18. Indomitable Teleport.
    await lend(ctx, fighter, INDOMITABLE, { system: { uses: { max: "1", spent: 0 } } });
    const teleport = await lend(ctx, fighter, aun("subclasses", "aunIndomitableTe"));
    const known = await openDialogs(ctx);
    const reroll20 = () => ctx.engine("rigD20", { face: 20, count: 1 });
    const i1 = await saveAgainst(mage, command, { re: /^Indomitable(?! Teleport)/i, before: reroll20, next: { re: /Indomitable Teleport|Teleport/i } });
    ctx.log(`Indomitable : ${JSON.stringify(i1.asked)}`);
    ctx.expect(!!i1.asked, "Indomitable : la relance est proposée sur la sauvegarde ratée");
    const reroll = i1.msgs.find(m => m.flags?.[MODULE_ID]?.rollBonus?.item === "indomitable")?.flags[MODULE_ID].rollBonus;
    ctx.expect(reroll?.reroll?.new >= 20, `la relance réussit (${JSON.stringify(reroll)})`);
    ctx.log(`Indomitable Teleport : ${JSON.stringify(i1.then)}`);
    ctx.expect(!!i1.then, "Indomitable Teleport : la question vient après la relance réussie");
    ctx.expect(/\+\s*1\b/.test(i1.asked?.text ?? "") && !/@/.test(i1.asked?.text ?? ""), "la question d'Indomitable montre le bonus résolu (+1, niveau de guerrier)");
    await pause(3000);
    // dnd5e's teleport activity: its usage card (its "Teleport" button plans the move) — read by the card's activity type.
    const teleportCard = (await ctx.call("run-script", { code: `
      return game.messages.contents.slice(-12).some(m => (m.type === "usage") && (m.getAssociatedActivity?.()?.type === "teleport")
        && (m.getAssociatedActivity()?.item?.id === args.i));`, args: { i: teleport.itemId } }))?.result;
    ctx.expect(teleportCard === true, "accepté : l'activité Teleport de dnd5e est utilisée (sa carte, bouton « Teleport »)");
    await removeItem(fighter, teleport.itemId);

    // 20. Keyholes Dagger, Reroll Miss.
    const dagger = (await lend(ctx, wizard, aun("items", "aunKeyholesDagoQ"), { ready: true })).itemId;
    const staff = await ctx.itemId(wizard.id, "staff");
    await place(bandit, 1, 0);
    await pause(800);
    const strike = async (itemId, { face, re=/Keyholes|Reroll Miss/i, pick=accept, before=null }) => {
      await ctx.setHp(bandit, 300);
      const known2 = await openDialogs(ctx);
      await ctx.engine("rigD20", { face, count: 1 });
      const u = await ctx.use({ tokenId: wizard.id, itemId, activityType: "attack", targetTokenIds: [bandit.id] });
      const q = await answerChoice(ctx, re, pick, { ms: 12000, known: known2, before });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      return { q, r, t: r?.targets?.find(x => x.name === "Bandit") };
    };
    // Before the third evolution, "Reroll Miss" is a hidden rider activity: nothing offered.
    const k0 = await strike(dagger, { face: 2, pick: none });
    ctx.expect(k0.t?.hit === false && !k0.q, `dague sans la 3e évolution (Evolve to Many) : pas de relance (${k0.q?.title ?? "aucune"})`);
    for ( const activityId of ["CHNmFDT992GSAz4f", "atNPhgKzSrD7SUXc"] ) {
      await ctx.engine("enchant", { tokenId: wizard.id, itemId: dagger, activityId, targetItemId: dagger });
      await pause(1200);
    }
    const unlocked = (await ctx.call("run-script", { code: `const a = canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.activities.find(x => (x.name === "Reroll Miss") && x.flags?.dnd5e?.dependentOn);
      return a ? a.canUse : null;`, args: { t: wizard.id, i: dagger } }))?.result;
    ctx.expect(unlocked === true, `Evolve to Ten puis Evolve to Many : la copie visible de « Reroll Miss » est ajoutée et utilisable (${unlocked})`);
    const k1 = await strike(dagger, { face: 2, before: reroll20 });
    ctx.log(`dague, attaque ratée : ${JSON.stringify(k1.q)} ; ${JSON.stringify({ hit: k1.t?.hit, total: k1.r?.attack?.roll?.total })}`);
    ctx.expect(!!k1.q, "Keyholes Dagger : attaque ratée avec la dague → la relance est proposée");
    ctx.expect(k1.t?.hit === true, "la relance (20) touche");
    const uses = (await ctx.call("run-script", { code: `const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      const a = i?.system.activities.find(x => (x.name === "Reroll Miss") && x.flags?.dnd5e?.dependentOn); return a ? { spent: a.uses.spent, max: a.uses.max } : null;`, args: { t: wizard.id, i: dagger } }))?.result;
    ctx.expect(uses?.spent === 1, `l'utilisation de « Reroll Miss » est dépensée (${JSON.stringify(uses)})`);
    if ( staff ) {
      const k2 = await strike(staff, { face: 2, pick: none });
      ctx.expect(k2.t?.hit === false && !k2.q, `attaque ratée avec le bâton : pas de relance (${k2.q?.title ?? "aucune"})`);
    }
    const k3 = await strike(dagger, { face: 2, pick: none });
    ctx.expect(k3.t?.hit === false && !k3.q, `dague sans utilisation : pas de relance (${k3.q?.title ?? "aucune"})`);
    await removeItem(wizard, dagger);

    // 21. Lucky Foot.
    const foot = (await lend(ctx, fighter, aun("items", "aunLuckyFootNp8N"), { ready: true })).itemId;
    const known3 = await openDialogs(ctx);
    await ctx.engine("rigD20", { face: 1, count: 1 });
    await ctx.call("run-script", { code: `const a = canvas.tokens.get(args.t)?.actor;
      a.rollAbilityCheck({ ability: "str", target: 1 }, { configure: false }); return true;`, args: { t: fighter.id } });
    const lf = await answerChoice(ctx, /Lucky Foot|Lucky Reroll/i, accept, { ms: 12000, known: known3 });
    ctx.log(`Lucky Foot : ${JSON.stringify(lf)}`);
    ctx.expect(!!lf, "Lucky Foot : un 1 naturel sur un test réussi (DD 1) → la relance est proposée");
    await pause(2500);
    const left = await readItem(ctx, fighter, foot);
    ctx.log(`Lucky Foot après usage : ${JSON.stringify(left?.uses ?? null)}`);
    ctx.expect(!left, `utilisée, la patte se désintègre (retirée de la fiche : ${left ? `encore là, ${left.uses?.spent}/${left.uses?.max}` : "oui"})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
