/**
 * Arcana Unleashed, bench campaign C5 (checks 30, 33, 34): swaps and teleports.
 *  30. Benign Transposition and Fiendish Swap (`swapPlaces.teleport`):
 *      - the subclass feature (`maxSize: "med"`), the Bandit made Large, 20 feet away, targeted → DAS asks whether to do it anyway;
 *        answered no → nobody moves; the Bandit Medium again → the swap (both `blink`), no window;
 *      - the Conjurer Archmage's own Benign Transposition (no size in its stat block): the Large Bandit 20 feet away → swapped, no
 *        window;
 *      - Fiendish Swap (the Fiendish Vestige's `divine-power`, 60 feet): Kaalisti 30 feet away, targeted → swapped; 70 feet away →
 *        the window, answered no → nobody moves; no creature targeted → nothing moves (the native Teleport button stays).
 *      (The subclass feature's "no target" and "too far" cases: `arcana-benign-transposition`, V2.)
 *  33. Taisus, Teleport (legendary, data only: range 10 feet, `teleport.value` 120 feet): the destination the engine validates for
 *      the creature it moves (`teleportIssues`, as `onTeleport` does for the native button) — 110 feet away: not "too far"; 130
 *      feet away: "too far" (the limit is the activity's 120 feet).
 *  34. Recuperative Teleport (Baelnorn, `teleport: { activity, then }` on a native teleport activity): wounded, it teleports 30
 *      feet (the engine's self-teleport path) → accepted, moved, then healed on arrival (`then`).
 * Arène de test: Magicien, Bandit, Kaalisti; Taisus, Baelnorn, Conjurer Archmage and Fiendish Vestige Companion are posed from the
 * module's actors. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Restored: positions, the Bandit's size, placed actors, lent feature.
 */
import { aun, available, dasIdentifier, lend } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const SWAP_30 = "XGlCM8g2WBOVrBsa";
const ARCHMAGE_SWAP = "FM1jx9iCe8ufCsfg";
const FIENDISH_SWAP = "5PvwWn8gYFEYvlRb";
const RECUPERATIVE = "OKgvnqHKGFdxGbGX";

export default {
  name: "Arcana Unleashed C5 — échanges et téléportations : Benign Transposition, Fiendish Swap, Taisus, Recuperative Teleport",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit", "Kaalisti"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Bandit ou Kaalisti absent : non applicable"); return; }
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const warlock = await ctx.token("Kaalisti");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of [mage, bandit, warlock] ) homes.set(t.id, await ctx.position(t));
    ctx.restore(async () => {
      for ( const t of [mage, bandit, warlock] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
      }
    });
    // A free stretch of the arena: an anchor square, the rest placed from it.
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y, w: r.width, h: r.height };`);
    const anchor = { x: rect.x + (2 * grid), y: rect.y + (2 * grid) };
    const place = (t, dx, dy=0) => ctx.call("move-token", { tokenId: t.id, x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), elevation: 0 });
    const at = async t => { const p = await ctx.position(t); return { col: Math.round((p.x - anchor.x) / grid), row: Math.round((p.y - anchor.y) / grid) }; };
    const windows = async () => (await ctx.engine("windows").catch(() => [])) ?? [];
    const newWindows = async (known, ms=8000) => {
      let found = [];
      for ( const stop = Date.now() + ms; (Date.now() < stop) && !found.length; ) { await pause(700); found = (await windows()).filter(w => !known.has(w.id)); }
      return found;
    };
    const closeAll = async list => { for ( const w of list ) await ctx.engine("closeWindow", { id: w.id }).catch(() => {}); await pause(1500); };
    const itemOf = async (token, id, re) => script(`const a = canvas.tokens.get(args.t)?.actor;
      return (a?.items.get(args.id) ?? a?.items.find(i => new RegExp(args.re, "i").test(i.name)))?.id ?? null;`, { t: token.id, id, re });

    // --- 30. Benign Transposition (subclass), size limit ----------------------------------------------------------------------------
    const size0 = await script(`const t = canvas.tokens.get(args.t); return { size: t.actor.system.traits.size, w: t.document.width, h: t.document.height };`, { t: bandit.id });
    ctx.restore(() => script(`const t = canvas.tokens.get(args.t); await t.actor.update({ "system.traits.size": args.s.size });
      await t.document.update({ width: args.s.w, height: args.s.h });`, { t: bandit.id, s: size0 }).catch(() => {}));
    const setSize = s => script(`const t = canvas.tokens.get(args.t); await t.actor.update({ "system.traits.size": args.s });
      await t.document.update({ width: 1, height: 1 }); return t.actor.system.traits.size;`, { t: bandit.id, s });
    const feat = (await lend(ctx, mage, aun("subclasses", "aunBenignTranspo"))).itemId;
    await place(mage, 0); await place(bandit, 4); await place(warlock, 0, 6);
    await setSize("lg");
    await pause(1200);
    let known = new Set((await windows()).map(w => w.id));
    await ctx.use({ tokenId: mage.id, itemId: feat, activityId: SWAP_30, targetTokenIds: [bandit.id] });
    const big = await newWindows(known);
    ctx.log(`Bandit Grand à 6 m : ${big.map(w => w.title).join(", ") || "aucune fenêtre"}`);
    ctx.expect(big.length > 0, "Benign Transposition, cible Grande (au plus Moyenne) : le moteur demande s'il faut le faire quand même");
    await closeAll(big);
    ctx.expect(((await at(mage)).col === 0) && ((await at(bandit)).col === 4), "réponse non : personne ne bouge");
    await setSize("med");
    await pause(800);
    await ctx.refill(mage, feat);
    known = new Set((await windows()).map(w => w.id));
    await ctx.use({ tokenId: mage.id, itemId: feat, activityId: SWAP_30, targetTokenIds: [bandit.id] });
    await pause(3000);
    ctx.expect(((await at(mage)).col === 4) && ((await at(bandit)).col === 0), "Bandit Moyen à 6 m : les deux échangent leurs places");
    const opened = (await windows()).filter(w => !known.has(w.id));
    ctx.expect(!opened.length, `aucune fenêtre${opened.length ? ` : ${opened.map(w => w.title).join(", ")}` : ""}`);
    await closeAll(opened);

    // --- 30. Conjurer Archmage: no size limit ---------------------------------------------------------------------------------------
    const cast = await ctx.cast({ "Conjurer Archmage": aun("actors", "aunConjurerArchm") }, { near: "Magicien", disposition: -1 });
    const archmage = cast["Conjurer Archmage"];
    if ( ctx.expect(!!archmage, "Conjurer Archmage posé") ) {
      const swapItem = await itemOf(archmage, "IrxKBDlaxHMHyHMP", "Benign Transposition");
      const id = swapItem ? await dasIdentifier(ctx, archmage, swapItem) : null;
      ctx.log(`Conjurer Archmage : ${JSON.stringify(id)}`);
      ctx.expect(id?.identifier === "aun-benign-transposition" || id?.id === "aun-benign-transposition", `son Benign Transposition est reconnu (${id?.identifier ?? id?.id})`);
      await place(archmage, 0, 2); await place(bandit, 4, 2);
      await setSize("lg");
      await pause(1200);
      known = new Set((await windows()).map(w => w.id));
      await ctx.use({ tokenId: archmage.id, itemId: swapItem, activityId: ARCHMAGE_SWAP, targetTokenIds: [bandit.id] });
      await pause(3000);
      const win = (await windows()).filter(w => !known.has(w.id));
      ctx.expect(((await at(archmage)).col === 4) && ((await at(bandit)).col === 0), "Conjurer Archmage : échange avec le Bandit Grand (pas de taille dans son bloc)");
      ctx.expect(!win.length, `aucune fenêtre${win.length ? ` : ${win.map(w => w.title).join(", ")}` : ""}`);
      await closeAll(win);
      await setSize("med");
    }

    // --- 30. Fiendish Swap -----------------------------------------------------------------------------------------------------------
    const fiend = (await ctx.cast({ "Fiendish Vestige": aun("actors", "aunFiendishVesti") }, { near: "Kaalisti", disposition: 1 }))["Fiendish Vestige"];
    if ( ctx.expect(!!fiend, "vestige fiélon posé") ) {
      const power = await itemOf(fiend, "aunDivinePower00", "Divine Power");
      await place(fiend, 0, 4); await place(warlock, 6, 4);
      await pause(1200);
      await ctx.use({ tokenId: fiend.id, itemId: power, activityId: FIENDISH_SWAP, targetTokenIds: [warlock.id] });
      await pause(3000);
      ctx.expect(((await at(fiend)).col === 6) && ((await at(warlock)).col === 0), "Fiendish Swap, Kaalisti à 9 m : échangés");
      await place(fiend, 0, 4); await place(warlock, 14, 4);
      await pause(1200);
      known = new Set((await windows()).map(w => w.id));
      await ctx.use({ tokenId: fiend.id, itemId: power, activityId: FIENDISH_SWAP, targetTokenIds: [warlock.id] });
      const far = await newWindows(known);
      ctx.expect(far.length > 0, "Fiendish Swap, Kaalisti à 21 m (portée 18 m) : fenêtre « faire quand même »");
      await closeAll(far);
      ctx.expect(((await at(fiend)).col === 0) && ((await at(warlock)).col === 14), "réponse non : personne ne bouge");
      await ctx.use({ tokenId: fiend.id, itemId: power, activityId: FIENDISH_SWAP, targetTokenIds: [] });
      await pause(2500);
      ctx.expect(((await at(fiend)).col === 0) && ((await at(warlock)).col === 14), "sans cible : personne ne bouge");
      await closeAll((await windows()).filter(w => !known.has(w.id)));
    }

    // --- 33. Taisus, Teleport ----------------------------------------------------------------------------------------------------------
    const taisus = (await ctx.cast({ Taisus: aun("actors", "aunTaisus0000000") }, { near: "Magicien", disposition: -1 })).Taisus;
    if ( ctx.expect(!!taisus, "Taisus posé") ) {
      const tele = await itemOf(taisus, "hqYhlj1DXUKMhfrT", "^Teleport");
      await place(taisus, 0, 8); await place(bandit, 2, 8);
      await pause(1200);
      const judge = cells => script(`const { teleportIssues } = await import("/modules/dnd5e-combat/scripts/runtime/movement/teleport.mjs");
        const taisus = canvas.tokens.get(args.taisus); const target = canvas.tokens.get(args.target).document;
        const activity = taisus.actor.items.get(args.item)?.system.activities.find(a => a.type === "teleport");
        if ( !activity ) return { error: "no teleport activity" };
        const to = { x: target.x + (args.cells * canvas.grid.size), y: target.y, elevation: 0 };
        return { range: activity.range?.value ?? null, value: activity.teleport?.value ?? null, units: activity.teleport?.units ?? null,
          issues: teleportIssues(activity, target, to).map(i => i.notice) };`, { taisus: taisus.id, target: bandit.id, item: tele, cells });
      const near = await judge(22), beyond = await judge(26);
      ctx.log(`Taisus : 110 ft ${JSON.stringify(near)} ; 130 ft ${JSON.stringify(beyond)}`);
      ctx.expect((Number(near?.value) === 120) && (Number(near?.range) === 10), `la donnée : portée 3 m, téléportation 36 m (${near?.range} / ${near?.value} ${near?.units})`);
      ctx.expect(Array.isArray(near?.issues) && !near.issues.includes("Retour.TropLoin"), `la créature à 33 m : pas « trop loin » (${near?.issues?.join(", ") || "rien"})`);
      ctx.expect(beyond?.issues?.includes("Retour.TropLoin"), `la créature à 39 m : « trop loin » (${beyond?.issues?.join(", ") || "rien"})`);
    }

    // --- 34. Recuperative Teleport -------------------------------------------------------------------------------------------------------
    const baelnorn = (await ctx.cast({ Baelnorn: aun("actors", "aunBaelnorn00000") }, { near: "Magicien", disposition: -1 })).Baelnorn;
    if ( ctx.expect(!!baelnorn, "Baelnorn posé") ) {
      const recup = await itemOf(baelnorn, "aunRecuperativeT", "Recuperative");
      await place(baelnorn, 0, 10);
      await pause(1000);
      const max = (await ctx.engine("stats", { tokenId: baelnorn.id }).catch(() => null))?.hp?.max ?? 100;
      await ctx.setHp(baelnorn, Math.max(1, max - 60));
      const p0 = await ctx.position(baelnorn);
      const to = { x: p0.x + (6 * grid), y: p0.y };
      const r = await ctx.engine("teleport", { tokenId: baelnorn.id, itemId: recup, x: to.x, y: to.y }).catch(err => ({ error: err.message }));
      await pause(3500);
      const p1 = await ctx.position(baelnorn);
      const hp1 = await ctx.hp(baelnorn);
      ctx.log(`Recuperative Teleport : ${JSON.stringify(r)} ; PV ${max - 60} → ${hp1}`);
      ctx.expect(r?.accepted === true, `téléportation acceptée par l'activité native (${r?.error ?? "ok"})`);
      ctx.expect((p1.x === to.x) && (p1.y === to.y), "le Baelnorn est à 9 m, à la case choisie");
      ctx.expect(hp1 > max - 60, `puis soigné à l'arrivée (${max - 60} → ${hp1} PV)`);
      void RECUPERATIVE;
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
