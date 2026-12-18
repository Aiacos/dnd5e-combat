/**
 * Arcana Unleashed, bench campaign C2 (lot 9 6b, checks 1 and 5): the Vestige patron's vestige as a source.
 *  5. Vestige Power (Vestige patron 6, `aura` carried by the vestige, `copiesResistances`): Kaalisti within 30 feet of the Undead vestige
 *     has its Resistance to Necrotic; moved 60 feet away, she loses it; back near, she has it again. (The Celestial vestige has no
 *     Resistance in the data, the Fiendish one Fire — which Kaalisti already has.)
 *  1. Vestige Recovery (Vestige patron 10, `wardsAtZero`): damage that would drop the vestige to 0 Hit Points — it is held at 1 and
 *     Kaalisti is asked (GM side: no player connected). No Pact Magic slot left: no question, the vestige drops (and vanishes:
 *     `vanishesAtZero`). "No" (the question closed): the rest of the damage is applied and the vestige drops. "Yes": a Pact Magic slot
 *     spent, the vestige back to its Hit Point maximum (the teleport within 30 feet is offered to its controller, who may stay). In
 *     that order: "yes" spends Kaalisti's Reaction, and no question comes again while it is spent.
 * Not played: the space picked for the teleport (a click on the canvas by the vestige's controller); the question on a player's client.
 * Arène de test: Kaalisti (warlock 5). Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : items prêtés, vestige (token et acteur), emplacements, position.
 */
import { answerChoice, aun, available, buttonLike, lend, openDialogs, setSlots } from "../lib/arcana.mjs";

const SUMMON = "XJC90pq5QL1ogyZk";
const UNDEAD = "ACmUtexTxH6WALhK";   // the Undead vestige's profile: Resistance to Necrotic, which Kaalisti does not have
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C2 — Vestige Power (résistances du vestige à 30 ft) et Vestige Recovery (vestige retenu à 0 PV)",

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
    const companion = await lend(ctx, warlock, aun("subclasses", "aunVestigeCompan"));
    const summon = async () => {
      await clear();
      const s = await ctx.engine("summonAt", { tokenId: warlock.id, itemId: companion.itemId, activityId: SUMMON, profile: UNDEAD, x: home.x + grid, y: home.y })
        .catch(err => ({ error: err.message }));
      await pause(3000);
      return s?.tokens?.[0] ?? null;
    };
    const resistances = async tok => (await ctx.call("run-script", { code: `const a = canvas.tokens.get(args.t)?.actor;
      return a ? [...(a.system.traits.dr?.value ?? [])].sort() : null;`, args: { t: tok.id } }))?.result ?? null;
    const hpOf = async tok => (await ctx.call("run-script", { code: `const a = canvas.tokens.get(args.t)?.actor;
      return a ? { value: a.system.attributes.hp.value, max: a.system.attributes.hp.max } : null;`, args: { t: tok.id } }))?.result ?? null;

    // 5. Vestige Power.
    const own = await resistances(warlock);
    await lend(ctx, warlock, aun("subclasses", "aunVestigePower0"));
    const vestige = await summon();
    if ( !ctx.expect(!!vestige, `Vestige Power : vestige invoqué (${vestige?.name ?? "rien"})`) ) return;
    const its = await resistances(vestige);
    await pause(1500);
    const near = await resistances(warlock);
    ctx.log(`Vestige Power : vestige ${JSON.stringify(its)}, Kaalisti seule ${JSON.stringify(own)}, à 5 ft ${JSON.stringify(near)}`);
    ctx.expect(its?.length > 0, `Vestige Power : le vestige a des Résistances (${its?.join(", ")})`);
    ctx.expect(its?.every(r => near?.includes(r)), `Vestige Power : Kaalisti, à 5 ft du vestige, a ses Résistances (${near?.join(", ")})`);
    await ctx.call("move-token", { tokenId: warlock.id, x: home.x - (12 * grid), y: home.y, elevation: 0 });
    await pause(2500);
    const away = await resistances(warlock);
    ctx.log(`Vestige Power : à 65 ft ${JSON.stringify(away)}`);
    ctx.expect(its?.filter(r => !own?.includes(r)).every(r => !away?.includes(r)), `Vestige Power : à 65 ft, elle les perd (${away?.join(", ") || "aucune"})`);
    await ctx.call("move-token", { tokenId: warlock.id, x: home.x, y: home.y, elevation: 0 });
    await pause(2500);
    const back = await resistances(warlock);
    ctx.expect(its?.every(r => back?.includes(r)), `Vestige Power : revenue près du vestige, elle les a de nouveau (${back?.join(", ")})`);

    // 1. Vestige Recovery.
    await lend(ctx, warlock, aun("subclasses", "aunVestigeRecove"));
    const pact = () => ctx.call("run-script", { code: `return canvas.tokens.get(args.t)?.actor?.system.spells.pact?.value ?? null;`, args: { t: warlock.id } }).then(r => r?.result);
    const knock = async (tok, pick, ms=12000) => {
      const hp = await hpOf(tok);
      const known = await openDialogs(ctx);
      const hurt = ctx.engine("hurt", { tokenId: tok.id, amount: hp.value + 5, type: "force" }).catch(err => ({ error: err.message }));
      let held = null;
      const asked = await answerChoice(ctx, /Vestige Recovery/, pick, { ms, known, before: async () => { held = (await hpOf(tok))?.value ?? null; } });
      await hurt;
      await pause(3000);
      return { asked, held, hp: await hpOf(tok), alive: (await ctx.liveTokens()).some(t => t.id === tok.id) };
    };
    await setSlots(ctx, warlock, { pact: 0 });
    let v = await summon();
    if ( ctx.expect(!!v, "Vestige Recovery : vestige invoqué, sans emplacement de pacte") ) {
      const none = await knock(v, () => null, 6000);
      ctx.expect(!none.asked, "Vestige Recovery : plus d'emplacement de pacte, aucune question");
      ctx.expect(!none.alive || (none.hp?.value === 0), `Vestige Recovery : sans emplacement, le vestige tombe (${none.alive ? `${none.hp?.value} PV` : "disparu"})`);
    }
    await setSlots(ctx, warlock, { pact: 2 });
    v = await summon();
    if ( ctx.expect(!!v, "Vestige Recovery : vestige invoqué, deux emplacements de pacte") ) {
      const no = await knock(v, () => null);
      ctx.log(`non : ${JSON.stringify({ asked: no.asked && { title: no.asked.title, buttons: no.asked.buttons }, hp: no.hp, alive: no.alive })}`);
      ctx.expect(!!no.asked, "Vestige Recovery : à 0 PV, la question vient à l'occultiste");
      ctx.expect(no.held === 1, `Vestige Recovery: while the question is open, the vestige is held at 1 Hit Point (${no.held})`);
      ctx.expect(!no.alive || (no.hp?.value === 0), `Vestige Recovery : « non », le vestige tombe (${no.alive ? `${no.hp?.value} PV` : "disparu"})`);
      ctx.expect((await pact()) === 2, `Vestige Recovery : « non », aucun emplacement dépensé (${await pact()})`);
    }
    v = await summon();
    if ( ctx.expect(!!v, "Vestige Recovery : vestige invoqué de nouveau") ) {
      const known = await openDialogs(ctx);
      const yes = await knock(v, buttons => buttons.find(b => /Vestige Recovery/i.test(b.label ?? ""))?.action ?? buttons[0]?.action);
      // The teleport question to its controller (the GM, a canvas pick): left as it is, the vestige stays.
      const where = await answerChoice(ctx, /./, () => null, { ms: 4000, known: [...known, ...(await openDialogs(ctx)).filter(() => false)] });
      ctx.log(`oui : ${JSON.stringify({ asked: yes.asked && { title: yes.asked.title, buttons: yes.asked.buttons }, hp: yes.hp, pact: await pact(), then: where?.title ?? null })}`);
      ctx.expect(!!yes.asked, "Vestige Recovery : la question revient au vestige suivant");
      ctx.expect(yes.alive && (yes.hp?.value === yes.hp?.max), `Vestige Recovery : « oui », le vestige revient à son maximum de PV (${yes.hp?.value}/${yes.hp?.max})`);
      ctx.expect((await pact()) === 1, `Vestige Recovery : un emplacement de pacte dépensé (${await pact()} sur 2)`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
