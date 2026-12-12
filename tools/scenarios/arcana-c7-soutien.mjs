/**
 * Arcana Unleashed, bench campaign C7 (summary H, checks 49 and 50): the Help action's rider, and Heroic Inspiration given by an
 * activity.
 *  49. Arcane Safeguard (`helpsCheck`), lent to Bramo: Bramo gives the Help action to the Guerrier's Athletics check (the engine's
 *      check aid, `kind: "help"`) — the window opens for Bramo, accepted: Sheltering Aid gives the Guerrier Temporary Hit Points
 *      equal to Bramo's Proficiency Bonus. A helper with no token on the scene (a world actor carrying the feat): the Help is
 *      given, no window.
 *  50. `givesInspiration`:
 *      - Arcane Artist (lent to Bramo), Inspiring Magic on the Guerrier: he gains Heroic Inspiration, with the engine's card;
 *      - Arcane Undertaker (lent to Bramo), Understanding of Death: Bramo himself gains it;
 *      - Inspiring Magic on the Bandit (an NPC): nothing given (`setHeroic` is for characters), no error.
 * Arène de test: Bramo, Guerrier, Bandit. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Restored: lent items, Temporary Hit Points, Heroic Inspiration, actor without a token.
 */
import { answerChoice, aun, available, keepVitals, lend, openDialogs, vitals } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const SAFEGUARD = aun("feats", "aunArcaneSafegid");
const ARTIST = aun("feats", "aunArcaneArtiss3");
const UNDERTAKER = aun("feats", "aunArcaneUnder1Z");
const INSPIRING = "A0knmPb3QQHbFO5C";
const DEATH = "tTJUeXT9SioiENdC";

export default {
  name: "Arcana Unleashed C7 — soutien et inspiration : Arcane Safeguard (Sheltering Aid), Arcane Artist, Arcane Undertaker",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Bramo", "Guerrier", "Bandit"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const bramo = await ctx.token("Bramo");
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const errorsOf = async () => { const e = await ctx.clientErrors(); return e.map(x => x.message ?? x.text).join(" | ").slice(0, 300); };
    await keepVitals(ctx, fighter);
    const inspired = t => script(`return canvas.tokens.get(args.t)?.actor?.system.attributes.inspiration ?? null;`, { t: t.id });
    const setInspired = (t, on) => script(`const a = canvas.tokens.get(args.t)?.actor; if ( a?.type === "character" ) await a.update({ "system.attributes.inspiration": args.on }); return true;`, { t: t.id, on });
    for ( const t of [bramo, fighter] ) {
      const was = await inspired(t);
      ctx.restore(() => setInspired(t, !!was).catch(() => {}));
    }

    // --- 49. Arcane Safeguard ---------------------------------------------------------------------------------------------------------------
    await lend(ctx, bramo, SAFEGUARD);
    await script(`await canvas.tokens.get(args.t)?.actor?.update({ "system.attributes.hp.temp": 0 }); return true;`, { t: fighter.id });
    const prof = await script(`return canvas.tokens.get(args.t)?.actor?.system.attributes.prof ?? null;`, { t: bramo.id });
    const known = await openDialogs(ctx);
    const aid = ctx.engine("skillAid", { tokenId: fighter.id, helperTokenId: bramo.id, kind: "help", skill: "ath" }).catch(err => ({ error: err.message }));
    const asked = await answerChoice(ctx, /Safeguard|Sheltering|Soutien|Help|Aid/i,
      buttons => (buttons.find(b => /Sheltering|Use|Utiliser|Yes|Oui/i.test(b.label ?? "")) ?? buttons.at(-1))?.action ?? null, { ms: 15000, known });
    const given = await aid;
    await pause(2500);
    const v = await vitals(ctx, fighter);
    ctx.log(`Soutien de Bramo : ${JSON.stringify({ given, asked: asked && { title: asked.title, buttons: asked.buttons, text: asked.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 200) }, temp: v?.temp, prof })}`);
    ctx.expect(given?.granted === true, "le Soutien est donné");
    ctx.expect(!!asked, "49 — la fenêtre de l'aidant (Arcane Safeguard) s'ouvre");
    ctx.expect(v?.temp === prof, `Sheltering Aid : le Guerrier reçoit des PV temporaires = maîtrise de Bramo (${v?.temp} / ${prof})`);

    // A helper with no token on the scene: a world actor with the feat.
    await script(`await canvas.tokens.get(args.t)?.actor?.update({ "system.attributes.hp.temp": 0 }); return true;`, { t: fighter.id });
    const ghost = await script(`
      const doc = await fromUuid(args.uuid);
      const data = game.items.fromCompendium(doc, { keepId: false });
      const actor = await Actor.implementation.create({ name: "Aidant sans token (C7)", type: "character", items: [data],
        flags: { "${MODULE_ID}": { scenario: "arcana-c7-soutien" } } });
      return actor?.id ?? null;`, { uuid: SAFEGUARD });
    ctx.restore(() => script(`await game.actors.get(args.a)?.delete(); return true;`, { a: ghost }).catch(() => {}));
    if ( ctx.expect(!!ghost, "un acteur du monde avec le don, sans token") ) {
      const known2 = await openDialogs(ctx);
      const r = script(`
        const { requestSkillAid } = await import("/modules/${MODULE_ID}/scripts/runtime/rolls/skill-aid.mjs");
        const helper = game.actors.get(args.a); const tester = canvas.scene.tokens.get(args.t);
        return await requestSkillAid({ kind: "help", helper, tester, skill: "ath" });`, { a: ghost, t: fighter.id }).catch(err => ({ error: err.message }));
      const none = await answerChoice(ctx, /Safeguard|Sheltering|Soutien|Help|Aid/i, () => null, { ms: 6000, known: known2 });
      const ok = await r;
      await pause(1500);
      const v2 = await vitals(ctx, fighter);
      ctx.log(`Soutien sans token : ${JSON.stringify({ ok, window: none?.title ?? null, temp: v2?.temp })}`);
      ctx.expect(ok === true, "le Soutien de l'aidant sans token est donné");
      ctx.expect(!none && !v2?.temp, `l'aidant sans token sur la scène : ni fenêtre, ni PV temporaires (${none?.title ?? "aucune fenêtre"}, ${v2?.temp})`);
    }

    // --- 50. givesInspiration ---------------------------------------------------------------------------------------------------------------
    const artist = (await lend(ctx, bramo, ARTIST)).itemId;
    const undertaker = (await lend(ctx, bramo, UNDERTAKER)).itemId;
    await setInspired(fighter, false);
    await setInspired(bramo, false);
    await pause(800);
    const giveWith = async (itemId, activityId, targets) => {
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: bramo.id, itemId, activityId, consume: false, targetTokenIds: targets.map(t => t.id) }).catch(err => ({ error: err.message }));
      await pause(3000);
      const cards = (await ctx.messagesSince(since)).filter(m => m.flags?.[MODULE_ID]?.heroic).map(m => ({ alias: m.alias, kind: m.flags[MODULE_ID].heroic.kind }));
      return { error: u?.error ?? null, cards };
    };
    const a = await giveWith(artist, INSPIRING, [fighter]);
    const fighterIn = await inspired(fighter);
    ctx.log(`Inspiring Magic sur le Guerrier : ${JSON.stringify({ ...a, fighterIn })}`);
    ctx.expect(fighterIn === true, "50 — Arcane Artist : l'allié ciblé reçoit l'Inspiration héroïque");
    ctx.expect(a.cards.some(c => c.kind === "given"), `la carte de l'Inspiration donnée (${JSON.stringify(a.cards)})`);
    const b = await giveWith(undertaker, DEATH, []);
    const bramoIn = await inspired(bramo);
    ctx.log(`Understanding of Death : ${JSON.stringify({ ...b, bramoIn })}`);
    ctx.expect(bramoIn === true, "Arcane Undertaker : l'utilisateur reçoit l'Inspiration héroïque");
    const c = await giveWith(artist, INSPIRING, [bandit]);
    const banditIn = await script(`return canvas.tokens.get(args.t)?.actor?.system.attributes.inspiration ?? null;`, { t: bandit.id });
    ctx.log(`Inspiring Magic sur le Bandit : ${JSON.stringify({ ...c, banditIn })}`);
    ctx.expect(!c.cards.length && !banditIn, "une cible PNJ : rien n'est donné");

    const errors = await errorsOf();
    ctx.expect(!errors, `aucune erreur dans la console du MJ${errors ? ` — ${errors}` : ""}`);
  }
};
