/**
 * §80 — Hunger of Hadar and Ensnaring Strike (Player's Handbook, lent with no slot to the Wizard).
 *  1. Hunger of Hadar placed on the Fighter (area reduced to its cell, so as not to catch anyone else). The area holds
 *     one activity per moment; at the start of the Fighter's turn, "Start of Turn Damage" (cold); at the end of that same
 *     turn, "End of Turn Save" (Dexterity save, acid) — the cold does not prevent the acid.
 *  2. Ensnaring Strike on the Zombi (200 HP for the test), until it is Restrained; at the start of its turn, it takes the
 *     piercing damage of "Start of Turn Damage".
 */
import { RESTORED_KEEP } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item";
const MODULE_ID = "dnd5e-combat";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tickOf = m => m.flags?.[MODULE_ID]?.areaTick ?? null;

export default {
  name: "Faim de Hadar (froid au début du tour, acide à la fin) et Frappe piégeuse (dégâts au début du tour)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Guerrier", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Guerrier ou Zombi absent : non applicable"); return; }
    await ctx.stage({ ...RESTORED_KEEP, tokens: { ...RESTORED_KEEP.tokens, Zombi: [2800, 4900] } });
    const mage = await ctx.token("Magicien");
    const guerrier = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const endConcentration = async () => {
      for ( const e of (await ctx.effects(mage)).filter(e => /concentr/i.test(e.name ?? "")) ) {
        await ctx.call("remove-embedded-effect", { uuid: `Actor.${mage.actorId}`, effectId: e._id ?? e.id }).catch(() => {});
      }
    };
    ctx.restore(endConcentration);
    const hadar = await ctx.ensureItem(mage, `${PHB}.phbsplHungerofHa`, { system: { method: "atwill" } });
    const snare = await ctx.ensureItem(mage, `${PHB}.phbsplEnsnaringS`, { system: { method: "atwill" } });

    // 1. Hunger of Hadar.
    const hp0 = await ctx.hp(guerrier);
    ctx.restore(() => ctx.setHp(guerrier, hp0));
    const box = await ctx.box(guerrier);
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const used = await ctx.use({ tokenId: mage.id, itemId: hadar, activityType: "utility", area: { shape: "circle", ...centre, radius: box.width / 2 } });
    ctx.expect(used.used && !!used.regionId, "Faim de Hadar posée sur le Guerrier");
    if ( used.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
    await sleep(2000);
    const region = used.regionId ? (await ctx.call("get-scene-object", { type: "Region", objectId: used.regionId })).data : null;
    const state = region?.flags?.[MODULE_ID]?.area;
    ctx.expect(state?.activities?.turnStart === "G6bH5mBR3kkEYjYe" && state?.activities?.turnEnd === "FGDyvqQz5JQQc5mf",
      `zone qui dure, une activité par moment (${JSON.stringify(state && { on: state.on, activities: state.activities })})`);

    await ctx.startCombat([mage, guerrier]);
    const ticks = async () => (await ctx.messagesSince(used.usageMessageId)).filter(m => (m.type === "usage") && tickOf(m)?.token?.endsWith(guerrier.id));
    let start = null;
    let before = null;
    for ( let i = 0; (i < 4) && !start; i++ ) {
      before = await ctx.hp(guerrier);   // survey before the turn change: the cold applies at once
      await ctx.nextTurn(); await sleep(2500);
      start = (await ticks()).find(m => tickOf(m).event === "turnStart");
    }
    if ( ctx.expect(!!start, "début du tour du Guerrier dans la sphère : le froid est rejoué") ) {
      const r = await ctx.settle(start.id).catch(() => null);
      await sleep(1500);
      const after = await ctx.hp(guerrier);
      ctx.expect(r?.step === "done" && (after < before), `froid : résolution « ${r?.step} », PV ${before} → ${after}`);
    }
    await ctx.nextTurn(); await sleep(3000);
    const end = (await ticks()).find(m => tickOf(m).event === "turnEnd");
    if ( ctx.expect(!!end, "fin du tour du Guerrier dans la sphère : la sauvegarde d'acide est rejouée, malgré le froid du même tour") ) {
      const r = await ctx.settle(end.id).catch(() => null);
      const t = r?.targets?.find(x => x.name === "Guerrier");
      ctx.expect(r?.plan?.save?.ability === "dex" && !!t?.save, `acide : sauvegarde de Dextérité ${t?.save?.total} contre DD ${r?.plan?.save?.dc} (${t?.save?.success ? "réussie" : "ratée"})`);
    }
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    await endConcentration();
    if ( used.regionId ) await ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {});
    await sleep(1000);

    // 2. Ensnaring Strike.
    const { data: tok } = await ctx.call("get-scene-object", { type: "Token", objectId: zombi.id });
    const zhp = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, zhp));
    if ( !tok.actorLink ) {
      const max = tok.delta?.system?.attributes?.hp?.max ?? null;
      await ctx.call("update-scene-object", { type: "Token", objectId: zombi.id, data: { "delta.system.attributes.hp.max": 200 } });
      ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: zombi.id,
        data: max === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max } }).catch(() => {}));
    }
    ctx.restore(() => ctx.removeEffectsNamed(zombi, /Ensnared|piég|Entrav/i));
    await ctx.setHp(zombi, 200);
    const restrained = async () => (await ctx.effects(zombi)).some(e => !e.disabled && (e.statuses ?? []).includes("restrained"));
    let caught = false;
    const castHp = await ctx.hp(zombi);
    for ( let i = 0; (i < 15) && !caught; i++ ) {
      await endConcentration();
      const u = await ctx.use({ tokenId: mage.id, itemId: snare, activityType: "save", targetTokenIds: [zombi.id] });
      await ctx.settle(u.usageMessageId).catch(() => null);
      await sleep(1000);
      caught = await restrained();
    }
    if ( !ctx.expect(caught, "Frappe piégeuse : le Zombi est Entravé (15 essais au plus)") ) return;
    // §81: the data puts 1d6 on the casting save; the 2024 rule gives it only at the start of turns.
    const afterCast = await ctx.hp(zombi);
    ctx.expect(afterCast === castHp, `lancement : aucun dégât, réussie ou ratée (${castHp} → ${afterCast} PV)`);
    await ctx.startCombat([mage, zombi]);
    let hurt = false;
    for ( let i = 0; (i < 3) && !hurt; i++ ) {
      const before = await ctx.hp(zombi);
      await ctx.nextTurn(); await sleep(3500);
      const after = await ctx.hp(zombi);
      if ( after < before ) { hurt = true; ctx.log(`Zombi : ${before} → ${after} PV`); }
    }
    ctx.expect(hurt, "au début du tour du Zombi entravé : dégâts perforants de la Frappe piégeuse");
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    await endConcentration();
    await ctx.removeEffectsNamed(zombi, /Ensnared|piég|Entrav/i);

    // 3. §85: Wall of Thorns — a ring of thorns on a free cell; the Zombi walks into it (a real engine move): the sibling
    // "Traversal Save" (Dexterity, 7d8 slashing) is replayed on entry.
    const thorns = await ctx.ensureItem(mage, `${PHB}.phbsplWallofThor`, { system: { method: "atwill" } });
    const grid = await ctx.gridSize();
    const z0 = await ctx.position(zombi);
    ctx.restore(() => ctx.call("move-token", { tokenId: zombi.id, x: z0.x, y: z0.y, elevation: 0 }));
    const cell = { x: z0.x + 3 * grid, y: z0.y };   // three cells to the right of the Zombi
    const wall = await ctx.use({ tokenId: mage.id, itemId: thorns, activityId: "cgge2ISpX3u70Dof",
      area: { shape: "circle", x: cell.x + grid / 2, y: cell.y + grid / 2, radius: grid / 2 } });
    if ( wall.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: wall.regionId }).catch(() => {}));
    await sleep(2500);
    const wallState = wall.regionId ? (await ctx.call("get-scene-object", { type: "Region", objectId: wall.regionId })).data?.flags?.[MODULE_ID]?.area : null;
    ctx.expect(wallState?.activity === "dMiM7Qec4keU3w7B" && wallState?.on?.includes("enter"),
      `mur d'épines : zone qui dure, « Traversal Save » à l'entrée (${JSON.stringify(wallState && { on: wallState.on, activity: wallState.activity })})`);
    const sinceWall = await ctx.lastMessageId();
    await ctx.engine("move", { tokenId: zombi.id, point: { x: cell.x + grid / 2, y: cell.y + grid / 2 } });
    let entered = null;
    for ( const stop = Date.now() + 15000; !entered && (Date.now() < stop); await sleep(800) ) {
      entered = (await ctx.messagesSince(sinceWall)).find(m => (m.type === "usage") && (tickOf(m)?.event === "enter") && tickOf(m)?.token?.endsWith(zombi.id));
    }
    if ( ctx.expect(!!entered, "le Zombi entre dans le mur : la sauvegarde de traversée est rejouée") ) {
      const r = await ctx.settle(entered.id).catch(() => null);
      const damage = (await ctx.messagesSince(entered.id)).find(m => m.type === "damage");
      const formula = (damage?.rolls ?? []).map(x => x.formula).join(" | ");
      ctx.expect(r?.plan?.save?.ability === "dex" && /7d8/.test(formula), `traversée : sauvegarde de Dextérité, dégâts ${formula || "aucun"}`);
    }
  }
};
