/**
 * Role fallbacks of the shipped rules (§597), world `dnd-6`, Restored Keep: a shipped rule keeps its official ids, and reaches a home
 * copy of the same spell through its fallback selectors — without changing anything for the official item.
 *
 * Toll the Dead (SRD): the engine plays the d12 against a wounded target and the d8 against an unhurt one whatever activity was
 * picked (`byWounds`, its two save activities by id; fallbacks `@save:<name>`). The Wizard is lent the official spell; two copies are
 * made from it at run time (nothing written here comes from a book):
 *  - « home copy »: same identifier and data, its own activity ids (what an importer or a home copy brings);
 *  - « renamed copy »: its own ids AND activities renamed, so no fallback can tell them apart.
 * Checks:
 *  1. The official spell: the verdict says each id was designated by the id (`via: "id"`), the rule reads the official ids.
 *  2. The home copy: each id designated by its selector (`via: "selector"`, `to` = the copy's id), the rule reads the copy's ids; in play,
 *     wounded target with the « healthy » activity → d12, unhurt target with the « damaged » activity → d8. Same as the official spell.
 *  3. The renamed copy: no fallback holds (`via: "none"`), the rule reads as written (the official ids) — what any copy read before §597.
 *  4. A creature feature on an unlinked token (batch 3): a copy of Freeze (Water Elemental, SRD 5.2, `dnd5e.monsterfeatures24`) put
 *     in the Bandit token's own items with its own effect id; the verdict designates that effect by its selector, and cold damage
 *     places it.
 *  5. An item with a use (batch 4): a copy of the Potion of Climbing (SRD 5.2, `dnd5e.equipment24`) with its own effect id, given
 *     to the Wizard; the verdict designates that effect by its selector, and drinking it gives a climbing speed equal to walking.
 * If the lent spell's activity names are translated (a non-English client with a translation module), the name fallbacks cannot hold:
 * part 2 is then not applicable, and says so.
 * Removes the lent spell and the copies, puts back positions and hit points.
 */
import { RESTORED_KEEP } from "../lib/stages.mjs";

const SPELLS = "dnd-players-handbook.spells";
const TOLL = "phbsplTolltheDea";
const HEALTHY = "LFXYm5sLg6D3ZilN";
const DAMAGED = "w9KUTNVoj3K8XSlv";
const COPY_HEALTHY = "homeTollHealthy1";
const COPY_DAMAGED = "homeTollDamaged1";
const FREEZE = "mmFreeze00000000";
const FREEZE_EFFECT = "B3otZdkyUcUlgrmk";
const COPY_FREEZE = "homeFreezeItem01";
const COPY_FREEZE_EFFECT = "homeFreezeEffec1";
const CLIMB = "dmgPotionOfClimb";
const CLIMB_EFFECT = "D6fYii3nkDC4Tsbi";
const COPY_CLIMB = "homeClimbPotion1";
const COPY_CLIMB_EFFECT = "homeClimbEffect1";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const text = value => JSON.stringify(value);

export default {
  name: "secours-roles — a shipped rule reaches a home copy through its role fallbacks, the official item reads its ids",
  section: "597",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Magicien", "Bandit"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Bandit required: not applicable"); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes(SPELLS) ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    await ctx.stage(RESTORED_KEEP);
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const home = { mage: await ctx.position(mage), bandit: await ctx.position(bandit), hp: await ctx.hp(bandit) };
    const { data: mtok } = await ctx.call("get-scene-object", { type: "Token", objectId: mage.id });
    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(async () => {
      await ctx.call("move-token", { tokenId: bandit.id, x: home.bandit.x, y: home.bandit.y, elevation: home.bandit.elevation ?? 0 }).catch(() => {});
      await ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
        data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {});
      await ctx.setHp(bandit, home.hp).catch(() => {});
    });
    const tough = value => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": value } });
    await ctx.call("move-token", { tokenId: bandit.id, x: home.mage.x, y: home.mage.y - 3 * grid, elevation: 0 });
    await pause(700);

    // --- The official spell, and two copies made from it -----------------------------------------------------------------------
    const officialId = await ctx.ensureItem(mage, `Compendium.${SPELLS}.Item.${TOLL}`);
    const actor = await ctx.call("get-actor", { actorId: mtok.actorId });
    const official = (actor.items ?? []).find(i => i._id === officialId);
    const acts = official?.system?.activities ?? {};
    if ( !acts[HEALTHY] || !acts[DAMAGED] ) { ctx.expect(false, `the lent Toll the Dead has its two official save activities (${Object.keys(acts).join(", ")})`); return; }
    const { _id, folder, ownership, _stats, flags, ...data } = official;
    const copy = async (name, rename) => {
      const activities = {
        [COPY_HEALTHY]: { ...acts[HEALTHY], _id: COPY_HEALTHY, ...(rename ? { name: "First bell" } : {}) },
        [COPY_DAMAGED]: { ...acts[DAMAGED], _id: COPY_DAMAGED, ...(rename ? { name: "Second bell" } : {}) }
      };
      await ctx.call("upsert-actor-item", { actorId: mtok.actorId, itemData: { ...data, name, system: { ...data.system, activities } },
        match: { path: "name", value: name } });
      const id = (await ctx.call("get-actor", { actorId: mtok.actorId })).items.find(i => i.name === name)?._id;
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: mtok.actorId, itemId: id }).catch(() => {}));
      return id;
    };
    const homeId = await copy("Toll the Dead (home copy)", false);
    const renamedId = await copy("Toll the Dead (renamed copy)", true);
    const read = async itemId => (await ctx.engine("verdict", { tokenId: mage.id, itemId }))[0];
    const vias = v => (v.verdict.roles ?? []).map(r => `${r.id}:${r.via}${r.to && (r.to !== r.id) ? `→${r.to}` : ""}${r.reason ? `(${r.reason})` : ""}`).sort();

    // --- 1. The official spell: the id path ------------------------------------------------------------------------------------
    let v = await read(officialId);
    ctx.expect(text(vias(v)) === text([`${HEALTHY}:id`, `${DAMAGED}:id`].sort()), `official: each id designated by the id (${vias(v).join(", ")})`);
    ctx.expect(text(v.entry?.byWounds) === text({ healthy: HEALTHY, wounded: DAMAGED }), `official: the rule reads the official ids (${text(v.entry?.byWounds)})`);

    // --- 2. The home copy: the fallbacks -------------------------------------------------------------------------------------------
    v = await read(homeId);
    const translated = (v.verdict.roles ?? []).some(r => (r.via === "none") && (r.reason === "none"))
      && !/target/i.test(`${acts[HEALTHY].name ?? ""} ${acts[DAMAGED].name ?? ""}`);
    if ( translated ) ctx.log(`the lent spell's activities are named « ${acts[HEALTHY].name} », « ${acts[DAMAGED].name} » (translated): the name fallbacks cannot hold, part 2 not applicable`);
    else {
      ctx.expect(text(vias(v)) === text([`${HEALTHY}:selector→${COPY_HEALTHY}`, `${DAMAGED}:selector→${COPY_DAMAGED}`].sort()),
        `home copy: each id designated by its selector (${vias(v).join(", ")})`);
      ctx.expect(text(v.entry?.byWounds) === text({ healthy: COPY_HEALTHY, wounded: COPY_DAMAGED }), `home copy: the rule reads the copy's ids (${text(v.entry?.byWounds)})`);
      const use = async (itemId, activityId) => {
        const since = await ctx.lastMessageId();
        const u = await ctx.use({ tokenId: mage.id, itemId, targetTokenIds: [bandit.id], activityType: "save", activityId });
        const r = u.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
        await pause(1500);
        const t = r?.targets?.find(x => x.name === bandit.name);
        return { failed: t?.save ? !t.save.success : null,
          damage: ((await ctx.messagesSince(since)).find(x => x.type === "damage")?.rolls ?? []).map(x => x.formula).join(" | ") };
      };
      const until = async fn => { for ( let i = 0; i < 20; i++ ) { const a = await fn(); if ( a.failed === true ) return a; } return null; };
      const hurt = await until(async () => { await tough(250); return use(homeId, COPY_HEALTHY); });
      ctx.expect(!!hurt && /d12/.test(hurt.damage), `home copy in play: wounded target, « healthy » activity → « ${hurt?.damage} »`);
      const fresh = await until(async () => { await tough(300); return use(homeId, COPY_DAMAGED); });
      ctx.expect(!!fresh && /d8/.test(fresh.damage) && !/d12/.test(fresh.damage), `home copy in play: unhurt target, « damaged » activity → « ${fresh?.damage} »`);
    }

    // --- 3. The renamed copy: no fallback holds, the rule reads as written ---------------------------------------------------------
    v = await read(renamedId);
    ctx.expect((v.verdict.roles ?? []).length === 2 && v.verdict.roles.every(r => r.via === "none"), `renamed copy: no fallback holds (${vias(v).join(", ")})`);
    ctx.expect(text(v.entry?.byWounds) === text({ healthy: HEALTHY, wounded: DAMAGED }), `renamed copy: the rule reads as written, as before §597 (${text(v.entry?.byWounds)})`);

    // --- 4. A creature feature on an unlinked token: Freeze (SRD 5.2), a copy with its own effect id ---------------------------
    // The copy lives in the token's own items (its delta), not on the base actor: the synthetic actor's item is what the engine reads.
    const { sceneId } = await ctx.scene();
    if ( bdata.actorLink ) ctx.log("the Bandit's token is linked: part 4 (unlinked token) not applicable");
    else {
      const { data: freeze } = await ctx.call("get-compendium-entry", { uuid: `Compendium.dnd5e.monsterfeatures24.Item.${FREEZE}` });
      const official = (freeze.effects ?? []).find(e => e._id === FREEZE_EFFECT);
      if ( !ctx.expect(!!official, `Freeze carries its official effect (${(freeze.effects ?? []).map(e => e._id).join(", ")})`) ) return;
      const { _id, folder, ownership, _stats, ...fdata } = freeze;
      const name = "Freeze (home copy)";
      const actorUuid = `Scene.${sceneId}.Token.${bandit.id}.Actor.${bdata.actorId}`;
      await ctx.call("upsert-embedded-item", { uuid: actorUuid, keepId: true,
        itemData: { ...fdata, _id: COPY_FREEZE, name, effects: [{ ...official, _id: COPY_FREEZE_EFFECT }] }, match: { path: "name", value: name } });
      ctx.restore(() => ctx.call("remove-embedded-item", { uuid: actorUuid, match: { path: "name", value: name } }).catch(() => {}));
      ctx.restore(async () => {
        for ( const e of await ctx.effectsFrom(bandit, "freeze") ) await ctx.call("remove-embedded-effect", { uuid: actorUuid, effectId: e.id }).catch(() => {});
      });
      const items = (await ctx.engine("itemData", { tokenId: bandit.id, itemId: COPY_FREEZE, paths: ["name"] }).catch(() => null));
      if ( !ctx.expect(items?.name === name, `the copy is on the Bandit's token (${JSON.stringify(items)})`) ) return;
      const base = ((await ctx.call("get-actor", { actorId: bdata.actorId })).items ?? []).some(i => i.name === name);
      ctx.expect(!base, "the copy is the token's own, not the base actor's");
      v = (await ctx.engine("verdict", { tokenId: bandit.id, itemId: COPY_FREEZE }))[0];
      ctx.expect(text(vias(v)) === text([`${FREEZE_EFFECT}:selector→${COPY_FREEZE_EFFECT}`]), `creature copy: the effect designated by its selector (${vias(v).join(", ")})`);
      ctx.expect(v.entry?.onDamageTaken?.effect === COPY_FREEZE_EFFECT, `creature copy: the rule places the copy's effect (${text(v.entry?.onDamageTaken)})`);
      await ctx.engine("hurt", { tokenId: bandit.id, amount: 1, type: "cold" });
      await pause(1500);
      const frozen = (await ctx.effectsFrom(bandit, "freeze")).filter(e => !e.disabled);
      ctx.expect(frozen.length === 1, `creature copy in play: cold damage → the Bandit carries the copy's Freeze effect (${frozen.map(e => e.effect).join(", ")})`);
    }

    // --- 5. An item with a use: Potion of Climbing (SRD 5.2), a copy with its own effect id, drunk by the Wizard ----------------
    {
      const { data: potion } = await ctx.call("get-compendium-entry", { uuid: `Compendium.dnd5e.equipment24.Item.${CLIMB}` });
      const official = (potion.effects ?? []).find(e => e._id === CLIMB_EFFECT);
      if ( !ctx.expect(!!official, `the Potion of Climbing carries its official effect (${(potion.effects ?? []).map(e => e._id).join(", ")})`) ) return;
      const { _id, folder, ownership, _stats, ...pdata } = potion;
      const name = "Potion of Climbing (home copy)";
      const activities = Object.fromEntries(Object.entries(pdata.system?.activities ?? {}).map(([id, a]) =>
        [id, { ...a, effects: (a.effects ?? []).map(e => (e._id === CLIMB_EFFECT ? { ...e, _id: COPY_CLIMB_EFFECT } : e)) }]));
      await ctx.call("upsert-actor-item", { actorId: mtok.actorId, keepId: true,
        itemData: { ...pdata, _id: COPY_CLIMB, name, system: { ...pdata.system, activities, quantity: 1 },
          effects: [{ ...official, _id: COPY_CLIMB_EFFECT }] }, match: { path: "name", value: name } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: mtok.actorId, match: { path: "name", value: name } }).catch(() => {}));
      ctx.restore(async () => {
        for ( const e of ((await ctx.engine("effectOrigins", { tokenId: mage.id })) ?? []).filter(x => x.effect === official.name) ) {
          await ctx.call("remove-embedded-effect", { uuid: `Actor.${mtok.actorId}`, effectId: e.id }).catch(() => {});
        }
      });
      v = await read(COPY_CLIMB);
      ctx.expect(text(vias(v)) === text([`${CLIMB_EFFECT}:selector→${COPY_CLIMB_EFFECT}`]), `item copy: the effect designated by its selector (${vias(v).join(", ")})`);
      ctx.expect(!!v.entry?.effectChanges?.[COPY_CLIMB_EFFECT], `item copy: the rule completes the copy's effect (${Object.keys(v.entry?.effectChanges ?? {}).join(", ")})`);
      const before = await ctx.engine("stats", { tokenId: mage.id });
      const used = await ctx.use({ tokenId: mage.id, itemId: COPY_CLIMB, activityType: "utility", targetTokenIds: [], consume: true });
      await pause(1200);
      await ctx.settle(used?.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
      await pause(2500);
      const after = await ctx.engine("stats", { tokenId: mage.id });
      const walk = after?.speed?.walk;
      const climb = after?.speed?.climb;
      const climber = ((await ctx.engine("effectOrigins", { tokenId: mage.id })) ?? []).filter(e => e.effect === official.name);
      ctx.expect(climber.length === 1, `item copy in play: the Wizard carries the copy's effect (${climber.length})`);
      ctx.expect(!!walk && (climb === walk), `item copy in play: climbing speed = walking speed (${before?.speed?.climb ?? 0} → ${climb}, walk ${walk})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
