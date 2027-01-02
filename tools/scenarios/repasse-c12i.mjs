/**
 * §315, sub-batch C12-i of the term-by-term pass: vision, stealth. Spell arena (Caster, Target).
 *  - Unobtrusive, Sniper: the Hidden Caster attacks the Target; on a miss, it stays Hidden; on a hit, it no longer is.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for ( const k of keys.slice(0, -1) ) o = (o[k] ??= {});
  o[keys.at(-1)] = value;
}

export default {
  name: "repasse-c12i — Tireur embusqué : un tir raté ne révèle pas (Arène des sorts)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, target] = await Promise.all(names.map(n => ctx.token(n)));
    const grid = ARENE_SORTS.grid;
    const home = await ctx.position(caster);
    const lent = [];
    const lend = async (uuid, extra={}) => {
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      setPath(itemData, "flags.dnd5e.sourceId", uuid);
      for ( const [k, v] of Object.entries(extra) ) setPath(itemData, k, v);
      const r = await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      lent.push(r.id);
      return r.id;
    };
    ctx.restore(async () => {
      await ctx.engine("stealth", { op: "set", tokenId: caster.id, on: false }).catch(() => {});
      await ctx.call("update-actor", { actorId: caster.actorId, actorData: { "flags.dnd5e-combat.-=hiddenBeforeAttack": null } }).catch(() => {});
      for ( const id of lent.splice(0) ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: id }).catch(() => {});
      await ctx.call("move-token", { tokenId: caster.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {});
    });
    // In full light, next to the Target, the Caster would be spotted at once: the scene in Darkness for the duration of the test.
    const { sceneId } = await ctx.scene();
    const was = (await ctx.call("get-scene", { sceneId })).environment?.globalLight?.enabled ?? true;
    await ctx.call("update-scene", { sceneId, sceneData: { "environment.globalLight.enabled": false } });
    ctx.restore(() => ctx.call("update-scene", { sceneId, sceneData: { "environment.globalLight.enabled": was } }).catch(() => {}));
    await pause(1500);
    await lend(`${PHB}.feats.Item.phbftSkulker0000`);
    const club = await lend(`${PHB}.equipment.Item.phbwepClub000000`, { "system.equipped": true, "system.proficient": 1 });
    // §435: the Target has a low AC and the Hidden attack has Advantage — a miss only came up one time in twenty or thirty
    // (one pass in three with no miss at all in 25 tries). Its AC is raised for the duration of the test: both outcomes
    // come up often, the rule judged is the same.
    const tScene = (await ctx.scene()).sceneId;
    const { data: tTok } = await ctx.call("get-scene-object", { type: "Token", objectId: target.id });
    const tUuid = tTok.actorLink ? `Actor.${tTok.actorId}` : `Scene.${tScene}.Token.${target.id}.Actor.${tTok.actorId}`;
    const guard = await ctx.call("upsert-embedded-effect", { uuid: tUuid, effectData: { name: "Garde haute (essai)", img: "icons/svg/shield.svg",
      transfer: false, disabled: false, changes: [{ key: "system.attributes.ac.bonus", value: "+6", type: "add" }] }, match: { path: "name", value: "Garde haute (essai)" } });
    ctx.restore(() => ctx.call("remove-embedded-effect", { uuid: tUuid, effectId: guard.effectId ?? guard.id ?? guard.effect?._id }).catch(() => {}));
    const t = await ctx.position(target);
    await ctx.call("move-token", { tokenId: caster.id, x: t.x - grid, y: t.y, elevation: 0 });
    await pause(800);
    const seen = { missed: false, hit: false };
    for ( let n = 0; (n < 25) && !(seen.missed && seen.hit); n++ ) {
      // The engine's "hidden" effect placed directly (hiding goes through a Stealth check, which is random).
      if ( !(await ctx.engine("stealth", { tokenId: caster.id })).hidden ) {
        await ctx.call("upsert-embedded-effect", { uuid: `Actor.${caster.actorId}`, effectData: { name: "Caché (essai)", img: "icons/svg/cowled.svg",
          transfer: false, disabled: false, flags: { "dnd5e-combat": { hidden: { dc: 30 } } } }, match: { path: "name", value: "Caché (essai)" } });
      }
      await pause(800);
      if ( !(await ctx.engine("stealth", { tokenId: caster.id })).hidden ) { ctx.expect(false, "the Lanceur could not hide"); return; }
      // Dice: the outcome still missing is forced (`rigD20`, both d20 of the Advantage roll) — 2 for a miss, 19 for a hit, judged by
      // total against the raised AC, no natural 1 or 20. The tries stay as a fallback.
      await ctx.engine("rigD20", { face: seen.missed ? 19 : 2, count: 2, ms: 20000 }).catch(() => null);
      const u = await ctx.use({ tokenId: caster.id, itemId: club, activityType: "attack", targetTokenIds: [target.id] });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2500);
      const hit = r?.targets?.find(x => x.name === "Cible")?.hit;
      if ( typeof hit !== "boolean" ) continue;
      const hidden = (await ctx.engine("stealth", { tokenId: caster.id })).hidden;
      if ( !hit && !seen.missed ) { seen.missed = true; ctx.expect(hidden, `miss from hiding: still hidden (${hidden})`); }
      if ( hit && !seen.hit ) { seen.hit = true; ctx.expect(!hidden, `hit: no longer hidden (${hidden})`); }
    }
    ctx.expect(seen.missed && seen.hit, `both outcomes seen (miss ${seen.missed}, hit ${seen.hit})`);
  }
};
