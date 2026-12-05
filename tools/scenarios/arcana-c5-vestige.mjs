/**
 * Arcana Unleashed, bench campaign C5 (point carried over from C3): Vestige Recovery's teleport (`wardsAtZero.teleport`, 30 feet).
 * The feature's text makes the vestige teleport; the engine offers it (`mustMove: false`: a window "stay" / "pick a space", "stay" by
 * default). Played here to show what the table sees — not changed (a mandatory teleport needs its own text in the lang files):
 *  - the vestige at 0 Hit Points, "yes" → back to its Hit Point maximum, a Pact Magic slot spent;
 *  - then the window to its controller: two buttons, stay and pick a space within 30 feet; "stay" → the vestige has not moved.
 * Not played: the space picked on the canvas (a click by the vestige's controller).
 * Arène de test: Kaalisti (warlock 5). Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : items prêtés, vestige (token et acteur), emplacements, position.
 */
import { answerChoice, aun, available, lend, openDialogs, setSlots } from "../lib/arcana.mjs";

const SUMMON = "XJC90pq5QL1ogyZk";
const UNDEAD = "ACmUtexTxH6WALhK";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C5 — Vestige Recovery : la téléportation de 9 m proposée (rester ou choisir), pas imposée",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Kaalisti") ) { ctx.log("Kaalisti absent : non applicable"); return; }
    const warlock = await ctx.token("Kaalisti");
    const grid = await ctx.gridSize();
    const home = await ctx.position(warlock);
    const tokens0 = new Set((await ctx.liveTokens()).map(t => t.id));
    const actors0 = new Set((await ctx.call("list-actors", {})).map(a => a.id));
    const clear = async () => {
      for ( const t of (await ctx.liveTokens()).filter(t => !tokens0.has(t.id)) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    };
    ctx.restore(async () => {
      await clear();
      for ( const a of await ctx.call("list-actors", {}) ) if ( !actors0.has(a.id) ) await ctx.call("trash-document", { documentType: "Actor", documentId: a.id }).catch(() => {});
      await ctx.call("move-token", { tokenId: warlock.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {});
    });
    const hpOf = async tok => (await ctx.call("run-script", { code: `const a = canvas.tokens.get(args.t)?.actor;
      return a ? { value: a.system.attributes.hp.value, max: a.system.attributes.hp.max } : null;`, args: { t: tok.id } }))?.result ?? null;
    const pact = async () => (await ctx.call("run-script", { code: `return canvas.tokens.get(args.t)?.actor?.system.spells.pact?.value ?? null;`, args: { t: warlock.id } }))?.result;

    const companion = await lend(ctx, warlock, aun("subclasses", "aunVestigeCompan"));
    await lend(ctx, warlock, aun("subclasses", "aunVestigeRecove"));
    await setSlots(ctx, warlock, { pact: 2 });
    await clear();
    const s = await ctx.engine("summonAt", { tokenId: warlock.id, itemId: companion.itemId, activityId: SUMMON, profile: UNDEAD, x: home.x + grid, y: home.y })
      .catch(err => ({ error: err.message }));
    await pause(3000);
    const vestige = s?.tokens?.[0] ?? null;
    if ( !ctx.expect(!!vestige, `vestige invoqué (${vestige?.name ?? s?.error ?? "rien"})`) ) return;
    const before = await ctx.position(vestige);

    const hp = await hpOf(vestige);
    const known = await openDialogs(ctx);
    const hurt = ctx.engine("hurt", { tokenId: vestige.id, amount: hp.value + 5, type: "force" }).catch(err => ({ error: err.message }));
    const asked = await answerChoice(ctx, /Vestige Recovery/, buttons => buttons.find(b => /Vestige Recovery/i.test(b.label ?? ""))?.action ?? buttons.at(-1)?.action, { ms: 12000, known });
    // The teleport window to the vestige's controller (the GM): answered "stay".
    const where = await answerChoice(ctx, /./, buttons => buttons.find(b => b.action === "stay")?.action ?? null,
      { ms: 10000, known: [...known, ...(await openDialogs(ctx))] });
    await hurt;
    await pause(2500);
    const after = await ctx.position(vestige);
    const hp1 = await hpOf(vestige);
    ctx.log(`Vestige Recovery : ${JSON.stringify({ asked: asked && { title: asked.title, buttons: asked.buttons },
      teleport: where && { title: where.title, text: where.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160), buttons: where.buttons },
      hp: hp1, pact: await pact(), moved: (after.x !== before.x) || (after.y !== before.y) })}`);
    ctx.expect(!!asked, "à 0 PV, la question Vestige Recovery vient à l'occultiste ; « oui »");
    ctx.expect(hp1?.value === hp1?.max, `le vestige revient à son maximum de PV (${hp1?.value}/${hp1?.max})`);
    ctx.expect((await pact()) === 1, "un emplacement de pacte dépensé");
    ctx.expect(!!where && (where.buttons ?? []).length === 2, `puis la téléportation proposée à son contrôleur : rester, ou choisir une case à 9 m (${where?.buttons?.join(" / ") ?? "aucune fenêtre"})`);
    ctx.expect((after.x === before.x) && (after.y === before.y), "« rester » : le vestige n'a pas bougé (téléportation facultative dans le moteur, obligatoire dans le texte : laissé)");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
