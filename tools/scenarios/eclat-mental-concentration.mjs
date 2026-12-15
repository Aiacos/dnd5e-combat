/**
 * Mind Sliver against a concentrating target (Discord, Fanarie, 2026-12-06), world `dnd-6`, Restored Keep. The Bandit concentrates on
 * Bless (lent from the Player's Handbook), the Magicien casts Mind Sliver until the Bandit fails its Intelligence save. The psychic damage
 * makes it roll a Concentration save — a saving throw, so it is the "next saving throw" the −1d4 applies to. Checks:
 *  - that Concentration save carries the −1d4;
 *  - the Mind Sliver effect is gone right after it (it used to stay and cost the following save another d4);
 *  - the following saving throw no longer carries the d4.
 * Logs, for diagnosis, the effect's creation time and the save card's time. Restores positions, HP, effects, lent items.
 */
import { RESTORED_KEEP } from "../lib/stages.mjs";

const SPELLS = "dnd-players-handbook.spells";
const BLESS = `Compendium.${SPELLS}.Item.phbsplBless00000`;
const SLIVER = "DMjD7IpAZuoVPCXY";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Éclat mental contre une cible concentrée — la sauvegarde de concentration consomme le −1d4",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Magicien", "Bandit"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes(SPELLS) ) { ctx.log("Manuel des joueurs absent : non applicable"); return; }
    await ctx.stage(RESTORED_KEEP);
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [mage, bandit] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const m = homes.get(mage.id).pos;

    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    await ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });

    // Bless on the Bandit's own (synthetic) actor, and its concentration; both removed at the end.
    const script = (code, args={}) => ctx.call("run-script", { code, args: { t: bandit.id, ...args } }).then(r => r?.result ?? null);
    const unconcentrate = () => script(`const a = canvas.tokens.get(args.t)?.actor; if ( !a ) return;
      for ( const e of [...(a.concentration?.effects ?? [])] ) await a.endConcentration(e);
      const lent = a.items.filter(i => i.getFlag("dnd5e-combat", "lentFrom") === args.uuid).map(i => i.id);
      if ( lent.length ) await a.deleteEmbeddedDocuments("Item", lent);`, { uuid: BLESS }).catch(() => {});
    const remettre = async () => {
      await unconcentrate();
      for ( const [id, h] of homes ) {
        const t = tokens.find(x => x.id === id);
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        await ctx.removeEffectsNamed(t, /Slivered|Éclat|Bless|Bénédiction/i);
        if ( id !== bandit.id ) await ctx.setHp(t, h.hp);
      }
    };
    ctx.restore(remettre);
    const concentrating = () => script(`return canvas.tokens.get(args.t)?.actor?.concentration?.effects?.size ?? 0;`);
    const concentrate = () => script(`const a = canvas.tokens.get(args.t)?.actor;
      for ( const e of [...(a.concentration?.effects ?? [])] ) await a.endConcentration(e);
      let item = a.items.find(i => i.getFlag("dnd5e-combat", "lentFrom") === args.uuid);
      if ( !item ) {
        const data = (await fromUuid(args.uuid)).toObject();
        foundry.utils.setProperty(data, "flags.dnd5e-combat.lentFrom", args.uuid);
        [item] = await a.createEmbeddedDocuments("Item", [data]);
      }
      const effect = await a.beginConcentrating(item.system.activities.contents[0]);
      return effect?.id ?? null;`, { uuid: BLESS });
    const sliverOn = async () => (await ctx.effects(bandit))
      .find(e => String(e._stats?.duplicateSource ?? e._stats?.compendiumSource ?? "").endsWith(`.ActiveEffect.${SLIVER}`)) ?? null;
    /** The Bandit's Concentration saves posted since `since`: formula, total, time. */
    const concentrationSaves = since => script(`const a = canvas.tokens.get(args.t)?.actor;
      return game.messages.contents.filter(m => (m.timestamp > args.since) && (m.system?.type === "concentration") && m.rolls?.length
        && ((m.speaker?.token === args.t) || (m.getAssociatedActor?.() === a)))
        .map(m => ({ formula: m.rolls[0].formula, total: m.rolls[0].total, at: m.timestamp }));`, { since });

    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const fight = async () => {
      await ctx.startCombat([mage, bandit]);
      const combat = await state();
      for ( const [t, v] of [[mage, 20], [bandit, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
      for ( let i = 0; (i < 3) && ((await current()) !== mage.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
      return (await current()) === mage.id;
    };
    const sliver = await ctx.ensureItem(mage, `Compendium.${SPELLS}.Item.phbsplMindSliver`);

    try {
      await ctx.call("move-token", { tokenId: bandit.id, x: m.x, y: m.y - 3 * grid, elevation: 0 });
      await pause(700);
      // In combat: out of combat, V14 expires a "1 round" effect as soon as the world time moves (SPEC §23).
      if ( !ctx.expect(await fight(), "combat : au tour du Magicien") ) return;
      let failed = null;
      for ( let i = 0; (i < 20) && !failed; i++ ) {
        await ctx.removeEffectsNamed(bandit, /Slivered|Éclat/i);
        if ( !(await concentrating()) ) await concentrate();
        if ( !i && !ctx.expect((await concentrating()) > 0, "le Bandit se concentre sur Bénédiction") ) return;
        // The Foundry client's clock stamps the chat messages, so `since` comes from it, not from the bench's clock.
        const since = (await script("return Date.now();")) ?? (Date.now() - 2000);
        const u = await ctx.use({ tokenId: mage.id, itemId: sliver, targetTokenIds: [bandit.id], activityType: "save" });
        const r = u.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
        const t = r?.targets?.find(x => x.name === bandit.name);
        if ( t?.save && !t.save.success ) failed = { since };
        else {
          // A successful save still takes half damage (Potent Cantrip), which posts its own Concentration save a moment later.
          // Let it land before the next try, so that it cannot be read as the next try's save.
          for ( const stop = Date.now() + 8000; Date.now() < stop; await pause(500) ) {
            if ( ((await concentrationSaves(since)) ?? []).length ) break;
          }
          await pause(1000);
        }
      }
      if ( !ctx.expect(!!failed, "Éclat mental : sauvegarde ratée (20 essais au plus)") ) return;

      // The damage asks for a Concentration save; the engine rolls it for the GM's Bandit.
      let saves = [];
      for ( const stop = Date.now() + 15000; !saves.length && (Date.now() < stop); await pause(500) ) saves = (await concentrationSaves(failed.since)) ?? [];
      if ( !ctx.expect(saves.length > 0, "les dégâts demandent une sauvegarde de concentration, jouée") ) {
        for ( const l of (await ctx.engineLog()).slice(-15) ) ctx.log(l.slice(0, 200));
        return;
      }
      const conc = saves.at(-1); // nothing follows the failed try, so the last one is its own save
      ctx.expect(/1d4/.test(conc.formula ?? ""), `la sauvegarde de concentration porte le −1d4 : « ${conc.formula} »`);
      await pause(2000);
      const left = await sliverOn();
      if ( left ) ctx.log(`effet encore là : créé à ${left._stats?.createdTime}, carte de concentration à ${conc.at} (écart ${conc.at - (left._stats?.createdTime ?? 0)} ms)`);
      if ( !ctx.expect(!left, "l'Éclat mental tombe après la sauvegarde de concentration") ) {
        for ( const l of (await ctx.engineLog()).slice(-15) ) ctx.log(l.slice(0, 200));
      }
      const next = await ctx.engine("rollSave", { tokenId: bandit.id, ability: "dex" });
      ctx.expect(!/1d4/.test(next.formula ?? ""), `la sauvegarde suivante ne porte plus le d4 : « ${next.formula} »`);
    } finally {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
    }
    await pause(1000);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
