/**
 * §327, lot K6 de la repasse des créatures : les Réactions des monstres lues dans le texte, et les identifiants du MM qui tombaient sur
 * une règle du PHB. Arène des sorts : le Lanceur (PNJ) et l'« Ennemi au contact ».
 *  - Counterattack (Warrior Commander) lent to the Lanceur: the Enemy strikes, the reaction is taken (`autoReact: "first"`), the hit is
 *    judged against AC + 4 and misses, and the +4 is gone once that attack is over ("against that attack");
 *  - Riposte (Capitaine pirate) : reconnue sous son identifiant propre (`mm-riposte`), plus la manœuvre du Maître de guerre ;
 *  - Souffle ralentissant (Dragon de cuivre adulte) : la cible qui rate perd ses Réactions.
 * Dice: the outcomes this scenario reads are forced through `api.mcp.rigD20` (Core#26) instead of tried until chance gives them.
 * Counterattack is only taken when +4 AC can turn the hit into a miss (a total from AC to AC + 3): a run of 20 club attacks with
 * no such total failed twice in a row on 2026-12-02 (totals of 4 to 14 missed, 19 to 21 hit through the +4). The club's d20 is
 * now forced to give AC + 1 (read from the Lanceur's AC and the club's to-hit bonus), never a critical. The Enemy's save against
 * the Slowing Breath shows 2 (a failure by more than two points), and `successAtCost` is fixed off so a narrow miss never opens
 * its window. The stage gives the Lanceur a fixed AC (`ac.override`), which ignores every AC bonus: it is lifted for the Counterattack part.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const MM = "Compendium.dnd-monster-manual.actors.Actor";
const PHB = "Compendium.dnd-players-handbook";
/** The engine's own identifier of the Warrior Commander's feature (content/sources.mjs). */
const COUNTER = "xmm-warrior-commander-counterattack";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for ( const k of keys.slice(0, -1) ) o = (o[k] ??= {});
  o[keys.at(-1)] = value;
}

export default {
  name: "repasse-k6 — Réactions des monstres : parade lue dans le texte, identifiants propres, Réactions perdues (Arène des sorts)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Ennemi au contact"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} requis (tools/arene-sorts.mjs) : non applicable`); return; }
    if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-monster-manual.actors") ) { ctx.log("Monster Manual absent : non applicable"); return; }
    const [caster, enemy] = await Promise.all(names.map(n => ctx.token(n)));
    const lent = [];
    const lend = async (token, uuid, extra={}) => {
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      setPath(itemData, "flags.dnd5e.sourceId", uuid);
      for ( const [k, v] of Object.entries(extra) ) setPath(itemData, k, v);
      const r = await ctx.call("upsert-actor-item", { actorId: token.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      lent.push([token.actorId, r.id]);
      return r.id;
    };
    const clearOn = async (token, ...idents) => {
      const scene = (await ctx.scene()).sceneId;
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: token.id });
      const target = data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${scene}.Token.${token.id}.Actor.${data.actorId}` };
      for ( const e of await ctx.effectsFrom(token, ...idents) ) await ctx.call("remove-embedded-effect", { ...target, effectId: e.id }).catch(() => {});
    };
    ctx.restore(async () => {
      await clearOn(caster, COUNTER);
      await clearOn(enemy, "slowing-breath");
      for ( const [actorId, id] of lent.splice(0) ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: actorId, itemId: id }).catch(() => {});
      await ctx.setHp(enemy, 999).catch(() => {});
    });

    const atCost = await ctx.engine("setting", { key: "successAtCost" });
    ctx.restore(() => ctx.engine("setting", { key: "successAtCost", value: atCost.before }));
    await ctx.engine("setting", { key: "successAtCost", value: false });
    /** The next `count` dice on the GM client show `face` on a d20 (a smaller die shows the same fraction of its faces). */
    const rig = (face, count) => ctx.engine("rigD20", { face, count });

    // Counterattack: the Enemy strikes the Lanceur, whose AC can take a bonus (its fixed AC is put back after).
    const fixedAc = async value => (await ctx.call("run-script", { code: `const actor = canvas.tokens.get(${JSON.stringify(caster.id)}).actor;
      const before = actor._source.system.attributes.ac.override ?? null;
      await actor.update({ "system.attributes.ac.override": ${JSON.stringify(value)} });
      return { before };` }))?.result?.before ?? null;
    const ac0 = await fixedAc(null);
    ctx.restore(() => fixedAc(ac0));
    await lend(caster, `${MM}.mmWarriorCommand.Item.mmCounterattack0`);
    const club = await lend(enemy, `${PHB}.equipment.Item.phbwepClub000000`, { "system.equipped": true, "system.proficient": 1 });
    // The face giving a total of AC + 1: a hit that +4 AC turns into a miss.
    const odds = (await ctx.call("run-script", { code: `const caster = canvas.tokens.get(${JSON.stringify(caster.id)})?.actor;
      const item = canvas.tokens.get(${JSON.stringify(enemy.id)})?.actor?.items.get(${JSON.stringify(club)});
      const attack = item?.system.activities?.getByType?.("attack")?.[0];
      return { ac: caster?.system.attributes.ac.value ?? null, toHit: attack?.labels?.toHit ?? null };` }))?.result ?? {};
    const bonus = Number.parseInt(String(odds.toHit ?? "").replace(/\s/g, ""), 10);
    const face = (Number.isFinite(odds.ac) && Number.isFinite(bonus)) ? Math.min(19, Math.max(2, odds.ac + 1 - bonus)) : 16;
    ctx.log(`Counterattack: AC ${odds.ac}, club ${odds.toHit}: d20 forced to ${face}`);
    let reacted = null, tries = 0;
    for ( let i = 0; (i < 20) && !reacted; i++ ) {
      tries = i + 1;
      await clearOn(caster, COUNTER);
      await pause(400);
      await rig(face, 2);   // two draws in case of advantage or disadvantage
      const u = await ctx.use({ tokenId: enemy.id, itemId: club, activityType: "attack", targetTokenIds: [caster.id], rollDamage: true,
        usageConfig: { [MODULE_ID]: { autoReact: "first" } } });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      const judged = r?.targets?.find(t => t.name === "Lanceur");
      if ( judged?.ac === odds.ac + 4 ) reacted = { hit: judged.hit, left: (await ctx.effectsFrom(caster, COUNTER)).length };
    }
    ctx.log(`Counterattack: ${reacted ? `taken at try ${tries}` : "not taken"}`);
    ctx.expect(reacted?.hit === false, `hit, the Lanceur takes its Counterattack: judged against AC ${odds.ac + 4}, the club misses (20 tries at most)`);
    ctx.expect(reacted?.left === 0, `the +4 only held against that attack (${reacted?.left ?? "?"} effect left)`);
    await fixedAc(ac0);

    // Riposte du Capitaine pirate : son identifiant propre.
    const riposte = await lend(caster, `${MM}.mmPirateCaptain0.Item.mmRiposte0000000`);
    const id = (await ctx.engine("identify", { tokenId: caster.id })).find(r => r.id === riposte) ?? (await ctx.engine("identify", { tokenId: caster.id })).find(r => /Riposte/i.test(r.item));
    ctx.expect(id?.identifier === "mm-riposte", `Riposte du Capitaine : identifiant ${id?.identifier ?? "?"} (mm-riposte attendu)`);

    // Souffle ralentissant : la cible qui rate perd ses Réactions.
    const breath = await lend(caster, `${MM}.mmAdultCopperDra.Item.mmSlowingBreath0`);
    let failed = false;
    for ( let i = 0; (i < 20) && !failed; i++ ) {
      await clearOn(enemy, "slowing-breath");
      await pause(400);
      await rig(2, 2);   // the Enemy's save fails by more than two points
      const u = await ctx.use({ tokenId: caster.id, itemId: breath, activityType: "save", targetTokenIds: [enemy.id], consume: false,
        area: { shape: "rectangle", ...(await ctx.box(enemy)) } });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      failed = r?.targets?.find(t => t.name === enemy.name)?.save?.success === false;
    }
    ctx.log(`Slowing Breath: ${failed ? "save failed" : "save never failed"}`);
    if ( ctx.expect(failed, "l'Ennemi rate la sauvegarde du Souffle ralentissant (20 essais au plus)") ) {
      const stats = await ctx.engine("stats", { tokenId: enemy.id });
      ctx.expect(stats?.reactionBlocked === true, `Réactions perdues (${stats?.reactionBlocked})`);
      ctx.expect(stats?.actionOrBonus === true, `action OU action Bonus (${stats?.actionOrBonus})`);
    }
  }
};
