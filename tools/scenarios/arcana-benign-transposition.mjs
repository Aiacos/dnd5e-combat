/**
 * Arcana Unleashed, V2 (lot 0 bench list; lot 7, F6): Benign Transposition (Conjurer) swaps the wizard and a creature by its
 * `teleport` activity. dnd5e's teleport activity plans nothing by itself (the card's "Teleport" button moves controlled tokens); DAS's
 * `swapPlaces: { activity, teleport: true, maxSize: "med" }` swaps on the usage card when a creature is targeted, as far as the
 * activity reaches (30 feet), both by teleport.
 * Arène de test, Magicien and Guerrier (Medium): the feature lent.
 *  1. Guerrier 20 feet away, targeted: the two swap places; no window opens.
 *  2. Guerrier 40 feet away (beyond 30): DAS asks whether to do it anyway; answered no (window closed): nobody moves.
 *  3. No creature targeted: nothing moves (dnd5e's own teleport stays to the player).
 * Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Remis en état : positions, aptitude prêtée.
 */
import { aun, available } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const SWAP_30 = "XGlCM8g2WBOVrBsa";

export default {
  name: "Arcana Unleashed — Benign Transposition échange les places par téléportation (V2)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien ou Guerrier absent : non applicable"); return; }
    const mage = await ctx.token("Magicien");
    const ally = await ctx.token("Guerrier");
    const grid = await ctx.gridSize();
    const live = await ctx.liveTokens();
    const m0 = await ctx.position(mage);
    // A free row of squares beside the wizard: 4 and 8 squares to the right (or left), nobody in between at those squares.
    const busy = (x, y) => live.some(t => (t.id !== ally.id) && (t.id !== mage.id) && (Math.abs(t.x - x) < grid) && (Math.abs(t.y - y) < grid));
    const dir = [1, -1].find(d => !busy(m0.x + (4 * d * grid), m0.y) && !busy(m0.x + (8 * d * grid), m0.y)) ?? 1;
    const near = { x: m0.x + (4 * dir * grid), y: m0.y };
    const far = { x: m0.x + (8 * dir * grid), y: m0.y };
    await ctx.stage({ tokens: { Guerrier: [near.x, near.y] } });
    ctx.restore(() => ctx.call("move-token", { tokenId: mage.id, x: m0.x, y: m0.y, elevation: m0.elevation }).catch(() => {}));

    const featId = await ctx.ensureItem(mage, aun("subclasses", "aunBenignTranspo"));
    const windows = async () => (await ctx.engine("windows").catch(() => [])) ?? [];
    const known = new Set((await windows()).map(w => w.id));

    // 1. 20 feet, targeted: swapped.
    await ctx.use({ tokenId: mage.id, itemId: featId, activityId: SWAP_30, targetTokenIds: [ally.id] });
    await pause(3000);
    const m1 = await ctx.position(mage), a1 = await ctx.position(ally);
    ctx.log(`à 6 m : Magicien ${m0.x},${m0.y} → ${m1.x},${m1.y} ; Guerrier ${near.x},${near.y} → ${a1.x},${a1.y}`);
    ctx.expect((m1.x === near.x) && (m1.y === near.y), "à 6 m : le Magicien est à la place du Guerrier");
    ctx.expect((a1.x === m0.x) && (a1.y === m0.y), "à 6 m : le Guerrier est à la place du Magicien");
    const opened = (await windows()).filter(w => !known.has(w.id));
    ctx.expect(!opened.length, `aucune fenêtre ouverte (pas de placement natif concurrent)${opened.length ? ` : ${opened.map(w => w.title).join(", ")}` : ""}`);

    // 2. 40 feet: asked, answered no.
    await ctx.call("move-token", { tokenId: mage.id, x: m0.x, y: m0.y, elevation: m0.elevation });
    await ctx.call("move-token", { tokenId: ally.id, x: far.x, y: far.y, elevation: 0 });
    await pause(1200);
    await ctx.refill(mage, featId);
    const known2 = new Set((await windows()).map(w => w.id));
    await ctx.use({ tokenId: mage.id, itemId: featId, activityId: SWAP_30, targetTokenIds: [ally.id] });
    let ask = [];
    for ( let i = 0; (i < 10) && !ask.length; i++ ) { await pause(800); ask = (await windows()).filter(w => !known2.has(w.id)); }
    ctx.log(`à 12 m : fenêtre(s) ${ask.map(w => w.title).join(", ") || "aucune"}`);
    ctx.expect(ask.length > 0, "à 12 m (portée 9 m) : le moteur demande s'il faut le faire quand même");
    for ( const w of ask ) await ctx.engine("closeWindow", { id: w.id }).catch(() => {});
    await pause(2000);
    const m2 = await ctx.position(mage), a2 = await ctx.position(ally);
    ctx.expect((m2.x === m0.x) && (a2.x === far.x), "réponse non : personne ne bouge");

    // 3. No target: nothing moves.
    await ctx.refill(mage, featId);
    await ctx.use({ tokenId: mage.id, itemId: featId, activityId: SWAP_30, targetTokenIds: [] });
    await pause(2500);
    const m3 = await ctx.position(mage), a3 = await ctx.position(ally);
    ctx.expect((m3.x === m0.x) && (m3.y === m0.y) && (a3.x === far.x), "sans cible : personne ne bouge (la téléportation de dnd5e reste au joueur)");
    for ( const w of (await windows()).filter(w => !known.has(w.id)) ) await ctx.engine("closeWindow", { id: w.id }).catch(() => {});
  }
};
