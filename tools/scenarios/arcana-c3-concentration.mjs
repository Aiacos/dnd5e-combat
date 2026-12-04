/**
 * Arcana Unleashed, bench campaign C3 (theme D, checks 16 and 22): the Concentration save and what helps it.
 *  16. The Concentration card: the save dnd5e rolls for the engine's request carries the DC in `rolls[0].options.target` (what the
 *      Core reads to offer a die after a failed save); Scholar's Anchoring Bangle (`rollBonus.succeed`): a failed save → its question;
 *      accepted → the concentration holds, the bangle's use is spent; with no use left → no question, the concentration ends. Ring of
 *      Dedicated Focus: a failed save → its question; accepted → one Hit Point Die spent (also in `arcana-c1-consommation`).
 *  22. Conjuration Adept (`effectWhile.if.concentratingOn` + `boosted`): the feat raised Intelligence — "Conjuration Focus (INT)" is
 *      on while the Magicien concentrates on a Conjuration spell (Flaming Sphere), off once the concentration ends, off while
 *      concentrating on a Transmutation spell (Fly); the WIS and CHA effects stay off.
 * Dice: each failed save is a forced natural 1 (`rigD20`), the damage a fixed 10 (DC 10).
 * Arène de test: Magicien (wizard 5). Items lent (`lend`). Needs the module active in the bench's world copy:
 * `ACTIVER=dnd-arcana-unleashed`. Remis en état : items prêtés, PV, dés de vie, concentration.
 */
import { answerChoice, aun, available, keepVitals, lend, openDialogs, readItem, vitals } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
/** The first option after the refusal ("No", "Keep"…): accepted. */
const accept = buttons => buttons[1]?.action ?? null;
const INT = "WJfdyURr8FrC18XC";
const WIS = "XkoHVPJbLjYx61qU";
const CHA = "wPIPil5BMBLyC8cY";

export default {
  name: "Arcana Unleashed C3 — concentration : DD sur la carte, Scholar's Anchoring Bangle, Ring of Dedicated Focus, Conjuration Adept",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien absent : non applicable"); return; }
    const wizard = await ctx.token("Magicien");
    await keepVitals(ctx, wizard);
    const endConcentration = () => ctx.call("run-script", { code: `const a = canvas.tokens.get(args.t)?.actor;
      for ( const e of [...(a?.concentration?.effects ?? [])] ) await a.endConcentration(e);`, args: { t: wizard.id } }).catch(() => {});
    ctx.restore(endConcentration);
    const concentrating = async () => (await ctx.call("run-script", { code: `return canvas.tokens.get(args.t)?.actor?.concentration?.effects?.size ?? 0;`,
      args: { t: wizard.id } }))?.result ?? 0;
    const concentrate = async identifier => {
      await endConcentration();
      await ctx.engine("concentrate", { tokenId: wizard.id, itemId: await ctx.itemId(wizard.id, identifier) });
      await pause(1500);
    };
    /** The last Concentration save of the Magicien: its total and the DC its roll carries. */
    const lastSave = async () => (await ctx.call("run-script", { code: `
      const a = canvas.tokens.get(args.t)?.actor;
      const m = game.messages.contents.slice(-15).reverse().find(m => (m.system?.type === "concentration") && (m.speaker?.actor === a?.id) && m.rolls?.length);
      return m ? { id: m.id, total: m.rolls[0].total, target: m.rolls[0].options?.target ?? null, d20: m.rolls[0].d20?.total ?? null } : null;`,
    args: { t: wizard.id } }))?.result ?? null;
    /** 10 damage on a forced natural 1 (DC 10, failed); the question of `re`, answered by `pick`, if one comes. */
    const failSave = async (re, pick) => {
      await ctx.setHp(wizard, 999);
      const known = await openDialogs(ctx);
      await ctx.engine("rigD20", { face: 1, count: 1 });
      await ctx.engine("hurt", { tokenId: wizard.id, amount: 10 });
      const asked = await answerChoice(ctx, re, pick, { ms: 12000, known });
      await pause(2500);
      return asked;
    };

    // 16. Scholar's Anchoring Bangle.
    const bangle = await lend(ctx, wizard, aun("items", "aunScholarsAncLx"), { ready: true });
    await concentrate("fly");
    if ( !ctx.expect((await concentrating()) > 0, "le Magicien se concentre sur Vol") ) return;
    const asked = await failSave(/Bangle|Single-Minded/i, accept);
    const save = await lastSave();
    ctx.log(`sauvegarde de concentration : ${JSON.stringify(save)} ; question : ${JSON.stringify(asked)}`);
    ctx.expect(save?.target === 10, `la carte porte le DD dans rolls[0].options.target (${save?.target})`);
    ctx.expect(save?.d20 === 1, `d20 forcé à 1 (${save?.d20}) : sauvegarde ratée (${save?.total} < 10)`);
    ctx.expect(!!asked, "Bangle : la question vient après la sauvegarde ratée");
    ctx.expect((await concentrating()) > 0, "Bangle accepté : la concentration tient");
    const b1 = await readItem(ctx, wizard, bangle.itemId);
    ctx.expect(b1?.uses?.spent === 1, `l'utilisation du bracelet est dépensée (${b1?.uses?.spent}/${b1?.uses?.max})`);
    const again = await failSave(/Bangle|Single-Minded/i, accept);
    ctx.expect(!again, `Bangle sans utilisation : pas de question (${again?.title ?? "aucune"})`);
    ctx.expect((await concentrating()) === 0, "la concentration est rompue");

    // 16. Ring of Dedicated Focus (the bangle, spent, asks nothing).
    await lend(ctx, wizard, aun("items", "aunRingofDediccN"), { ready: true });
    await concentrate("fly");
    const v0 = await vitals(ctx, wizard);
    const ring = await failSave(/Dedicated Focus/i, accept);
    ctx.log(`Ring of Dedicated Focus : ${JSON.stringify(ring)}`);
    ctx.expect(!!ring, "Ring of Dedicated Focus : la question vient après la sauvegarde ratée");
    const v1 = await vitals(ctx, wizard);
    ctx.expect(v1.hd === v0.hd - 1, `un seul dé de vie dépensé (${v0.hd} → ${v1.hd})`);
    await endConcentration();

    // 22. Conjuration Adept.
    const adept = await lend(ctx, wizard, aun("feats", "aunConjurationAd"));
    const asi = (await ctx.call("run-script", { code: `
      const item = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      const adv = (item?.system.advancement ?? []).find?.(a => a.type === "AbilityScoreImprovement")
        ?? Object.values(item?.system.advancement ?? {}).find(a => a.type === "AbilityScoreImprovement");
      if ( !adv ) return null;
      await item.update({ ["system.advancement." + (adv.id ?? adv._id) + ".value.assignments"]: { int: 1 } });
      return adv.id ?? adv._id;`, args: { t: wizard.id, i: adept.itemId } }))?.result;
    if ( !ctx.expect(!!asi, `Conjuration Adept : l'amélioration de caractéristique porte sur l'Intelligence (${asi})`) ) return;
    const states = async () => {
      await pause(1500);
      const item = await readItem(ctx, wizard, adept.itemId);
      return Object.fromEntries([[INT, "int"], [WIS, "wis"], [CHA, "cha"]].map(([id, k]) => [k, item?.effects?.find(e => e.id === id)?.disabled ?? null]));
    };
    const s0 = await states();
    ctx.log(`sans concentration : ${JSON.stringify(s0)}`);
    ctx.expect(s0.int === true, `sans concentration, Conjuration Focus (INT) est éteint (${s0.int})`);
    await concentrate("flaming-sphere");
    const s1 = await states();
    ctx.log(`concentration sur Sphère de feu (Invocation) : ${JSON.stringify(s1)}`);
    ctx.expect(s1.int === false, `concentration d'Invocation : Conjuration Focus (INT) s'allume (${s1.int})`);
    ctx.expect((s1.wis !== false) && (s1.cha !== false), `les effets WIS et CHA restent éteints (${s1.wis}, ${s1.cha})`);
    await endConcentration();
    const s2 = await states();
    ctx.expect(s2.int === true, `fin de la concentration : Conjuration Focus (INT) s'éteint (${s2.int})`);
    await concentrate("fly");
    const s3 = await states();
    ctx.expect(s3.int === true, `concentration de Transmutation (Vol) : Conjuration Focus (INT) reste éteint (${s3.int})`);
    await endConcentration();

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
