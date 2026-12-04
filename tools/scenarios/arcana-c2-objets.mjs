/**
 * Arcana Unleashed, bench campaign C2 (theme C, check 14; lot 9 § 4, N11 and N12): two magic items around familiars and monsters.
 *  14. Necklace of the Beastly Familiar (Azurite), Beast Transformation: the familiar becomes a Giant Octopus and keeps its own Hit
 *      Points, with Temporary Hit Points equal to the octopus's Hit Points. Played as the card's "Transform" button does it
 *      (`Actor#transformInto` with the activity's settings: the button acts on the selected tokens, which the bench can't click).
 *      Observed, not checked: the return to its own form when the Temporary Hit Points run out, and after 10 minutes — neither dnd5e nor
 *      DAS does it today (the item's own Foundry note asks for "Restore Transformation" by hand). Left to the decision on N11 (a brick);
 *      the scenario prints what it sees ("N11 :").
 *  N12. Arcanist's Bestiary: the Charm Monster it casts (the spell's copy dnd5e puts on the sheet) — the Zombi (Undead) makes its save
 *      with Disadvantage, the Bandit (Humanoid) without (`saveDisadvantageFor` declared on the book, read through the item that cast
 *      the copy).
 * Arène de test: Magicien (wizard), Zombi, Bandit. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : familier (token et acteur, forme d'origine), items prêtés, effets de Charme, temps du monde.
 */
import { aun, available, lend } from "../lib/arcana.mjs";

const FIND_FAMILIAR = "Compendium.dnd-players-handbook.spells.Item.phbsplFindFamili";
const CR0 = "Actor.mmStirge00000000";
const TRANSFORM = "K281HiCTpxbL6G5G";
const CHARM = "2fdXgEILINw5hYcp";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C2 — collier du familier bestial (forme, PV temporaires ; retour : N11) et Arcanist's Bestiary (Désavantage hors Humanoïde)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Zombi ou Bandit absent : non applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const home = await ctx.position(wizard);
    const tokens0 = new Set((await ctx.liveTokens()).map(t => t.id));
    const actors0 = new Set((await ctx.call("list-actors", {})).map(a => a.id));
    const time0 = (await ctx.call("run-script", { code: `return game.time.worldTime;` }))?.result;
    ctx.restore(async () => {
      await ctx.call("run-script", { code: `for ( const t of canvas.scene.tokens.filter(t => !args.old.includes(t.id)) ) {
          if ( t.actor?.isPolymorphed ) await t.actor.revertOriginalForm({ renderSheet: false }).catch(() => null);
        }`, args: { old: [...tokens0] }, waitMs: 20000 }).catch(() => {});
      await ctx.engine("familiar", { tokenId: wizard.id, clear: true }).catch(() => {});
      for ( const t of (await ctx.liveTokens()).filter(t => !tokens0.has(t.id)) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      for ( const a of await ctx.call("list-actors", {}) ) if ( !actors0.has(a.id) ) await ctx.call("trash-document", { documentType: "Actor", documentId: a.id }).catch(() => {});
      if ( Number.isFinite(time0) ) await ctx.call("run-script", { code: `await game.time.advance(args.t - game.time.worldTime);`, args: { t: time0 } }).catch(() => {});
    });
    const newTokens = async () => (await ctx.call("run-script", { code: `return canvas.scene.tokens.filter(t => !args.old.includes(t.id)).map(t => ({
        id: t.id, name: t.name, polymorphed: !!t.actor?.isPolymorphed, hp: t.actor?.system.attributes.hp.value ?? null,
        temp: Number(t.actor?.system.attributes.hp.temp) || 0 }));`, args: { old: [...tokens0] } }))?.result ?? [];

    // 14. Necklace of the Beastly Familiar.
    const find = await lend(ctx, wizard, FIND_FAMILIAR);
    const necklace = await lend(ctx, wizard, aun("items", "aunNecklaceoftdK"), { ready: true });
    const s = await ctx.engine("summonAt", { tokenId: wizard.id, itemId: find.itemId, actorUuid: CR0, x: home.x + (2 * grid), y: home.y })
      .catch(err => ({ error: err.message }));
    await pause(2500);
    const familiar = s?.tokens?.[0];
    if ( ctx.expect(!!familiar, `collier : familier invoqué (${familiar?.name ?? s?.error ?? "rien"})`) ) {
      const hp0 = (await newTokens())[0]?.hp;
      const r = await ctx.call("run-script", { code: `
        const activity = canvas.tokens.get(args.w)?.actor?.items.get(args.n)?.system.activities.get(args.a);
        const source = await fromUuid(activity.profiles[0].uuid);
        await canvas.tokens.get(args.f).actor.transformInto(source, activity.settings);
        return { beast: source.name, beastHp: source.system.attributes.hp.max };`,
      args: { w: wizard.id, n: necklace.itemId, a: TRANSFORM, f: familiar.id }, waitMs: 30000 }).catch(err => ({ error: err.message }));
      await pause(3000);
      const shaped = (await newTokens())[0];
      ctx.log(`collier : ${JSON.stringify({ transform: r?.result ?? r, before: hp0, after: shaped })}`);
      ctx.expect(shaped?.polymorphed === true, `collier : le familier prend la forme de la bête (${shaped?.name})`);
      ctx.expect(shaped?.hp === hp0, `collier : il garde ses propres PV (${hp0} → ${shaped?.hp})`);
      ctx.expect(shaped?.temp === r?.result?.beastHp, `collier : PV temporaires = PV de la bête (${shaped?.temp} / ${r?.result?.beastHp})`);
      if ( shaped ) {
        await ctx.engine("hurt", { tokenId: shaped.id, amount: shaped.temp, type: "force" }).catch(() => null);
        await pause(3000);
        const drained = (await newTokens())[0];
        ctx.log(`N11 : PV temporaires à 0 → ${drained?.polymorphed ? "toujours transformé (aucun retour automatique)" : "forme d'origine"} ${JSON.stringify(drained)}`);
        await ctx.engine("advanceTime", { seconds: 601 }).catch(() => null);
        await pause(3000);
        const later = (await newTokens())[0];
        ctx.log(`N11 : 10 minutes passées → ${later?.polymorphed ? "toujours transformé (aucun retour automatique)" : "forme d'origine"} ${JSON.stringify(later)}`);
      }
    }

    // N12. Arcanist's Bestiary.
    await lend(ctx, wizard, aun("items", "aunArcanistsBeXG"), { ready: true });
    let copy = null;
    for ( let n = 0; (n < 10) && !copy; n++ ) {
      await pause(500);
      copy = (await ctx.call("run-script", { code: `const a = canvas.tokens.get(args.t)?.actor;
        return a?.items.find(i => (i.type === "spell") && String(i.getFlag("dnd5e", "cachedFor") ?? "").endsWith(args.c))?.id ?? null;`,
      args: { t: wizard.id, c: CHARM } }))?.result ?? null;
    }
    if ( ctx.expect(!!copy, "Arcanist's Bestiary : la copie de Charm Monster est sur la fiche") ) {
      const saveOf = async target => {
        const u = await ctx.use({ tokenId: wizard.id, itemId: copy, consume: false, targetTokenIds: [target.id] });
        const r = await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
        const id = r?.targets?.find(t => t.name === target.name)?.save?.messageId;
        const formula = id ? (await ctx.call("run-script", { code: `return game.messages.get(args.m)?.rolls?.[0]?.formula ?? null;`, args: { m: id } }))?.result : null;
        await ctx.removeEffectsNamed(target, /Charm|Charmé/i).catch(() => {});
        return formula;
      };
      ctx.restore(() => ctx.removeEffectsNamed(zombi, /Charm|Charmé/i).catch(() => {}));
      ctx.restore(() => ctx.removeEffectsNamed(bandit, /Charm|Charmé/i).catch(() => {}));
      const undead = await saveOf(zombi);
      ctx.expect(/kl|dis/.test(undead ?? ""), `Arcanist's Bestiary : le Zombi (Mort-vivant) sauvegarde avec le Désavantage (${undead})`);
      const humanoid = await saveOf(bandit);
      ctx.expect(!!humanoid && !/kl|kh|dis|adv/.test(humanoid), `Arcanist's Bestiary : le Bandit (Humanoïde) sauvegarde sans Désavantage (${humanoid})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
