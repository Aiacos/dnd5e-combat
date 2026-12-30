/**
 * Issue #510 (follow-up of #492, journal §840): the ending written in an effect's own description holds when the effect carries a status
 * that is not a condition of the rules (cursed, marked). Spell Arena, a combat of three: the creature (20), the Cible (10), the Cible
 * voisine (5). Creatures imported from their books for the scenario.
 *  1. Arch-hag, Crackling Wave (save forced to fail): the curse holds through the hag's next turn, over once that turn has ended.
 *  2. Adult Gold Dragon, Guiding Bolt (attack forced to hit): the mark, same steps.
 *  3. Animal Lord, Animal Spirit (Hunter): over at the start of its next turn, as before (the engine also declares this ending).
 *  4. Ramya Vasavadan (Ravenloft, skipped when missing), Words of Silence: over with the target's next turn, as before (same).
 *  5. Contrary: the 2014 Ghast's Stench, a condition of the rules whose text says "you" for the victim, keeps its own length.
 * Restored: hit points, effects, combat, the imported creatures.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const MARK = "Issue 510: forced rolls";
const CURSED = "HReb3n2o9Yq4fVDW", BOLT = "rHzZCeXfdeTcYyk8", PREY = "ERS5n6nHszCnoySl", SILENCED = "o2pdaKPiO93JrHkI", STENCH = "OVBiaD85V1M70hc7";
const RAMYA = "Compendium.dnd-ravenloft-horrors-within.actors.Actor.rhwRamyaVasavada";
const GHAST_2014 = "Compendium.dnd5e.monsters.Actor.IyIybE5t2adMEVUM";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "issue #510 — the ending of a curse's or a mark's own text holds (Spell Arena)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const [target, neighbour] = await Promise.all(["Cible", "Cible voisine"].map(n => ctx.token(n)));
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;

    const clear = () => page(`const a = canvas.scene.tokens.get(args.t).actor;
      const ids = a.effects.filter(e => args.ids.some(id => (e._stats?.duplicateSource ?? e._stats?.compendiumSource ?? "").endsWith(id))).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`, { t: target.id, ids: [CURSED, BOLT, PREY, SILENCED, STENCH] });
    /** A modifier put on a creature for the scenario: the Cible's Dexterity saves, or the dragon's spell attacks. */
    const force = (token, key, bonus) => page(`const a = canvas.scene.tokens.get(args.t).actor;
      const old = a.effects.filter(e => e.name === args.name).map(e => e.id);
      if ( old.length ) await a.deleteEmbeddedDocuments("ActiveEffect", old);
      if ( args.bonus ) await a.createEmbeddedDocuments("ActiveEffect", [{ name: args.name, img: "icons/svg/downgrade.svg",
        system: { changes: [{ key: args.key, type: "add", value: String(args.bonus) }] } }]);
      return true;`, { t: token.id, name: MARK, key, bonus });
    const hp = await ctx.hp(target);
    ctx.restore(async () => { await clear(); await force(target, "", 0); await ctx.setHp(target, hp); });
    await clear();

    /** The copy of an item's effect on the Cible: is it active, which length is stored. */
    const copy = id => page(`const a = canvas.scene.tokens.get(args.t).actor;
      const e = a.effects.find(x => (x._stats?.duplicateSource ?? x._stats?.compendiumSource ?? "").endsWith(args.id));
      return e ? { active: e.active, statuses: [...e.statuses], duration: e._source.duration } : null;`, { t: target.id, id });
    const said = c => c ? `active ${c.active}, ${JSON.stringify(c.duration)}` : "absent";
    /** The item and the activity that place an effect, on a creature's sheet. */
    const sourceOf = (token, id) => page(`const items = canvas.scene.tokens.get(args.t).actor.items;
      for ( const i of items ) for ( const a of i.system.activities ?? [] ) if ( a.effects?.some(e => e._id === args.id) ) return { item: i.id, activity: a.id, type: a.type };
      return null;`, { t: token.id, id });
    const place = (token, id) => page(`const { placeItemEffect } = await import("/modules/${MODULE_ID}/scripts/adapter/effects/effects.mjs");
      const s = canvas.scene.tokens, item = s.get(args.from).actor.items.find(i => i.effects.has(args.id));
      return !!(await placeItemEffect(item, args.id, s.get(args.t).actor));`, { from: token.id, t: target.id, id });

    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    /** Passes turns until this token's turn begins. */
    const turnOf = async token => {
      for ( let i = 0; (i < 4) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(2000); }
      return ctx.expect((await current()) === token.id, `turn of ${token.name}`);
    };
    /** Imports the creature, plays `run` on its turn in a combat of three, ends the combat. */
    const fight = async (name, source, run) => {
      const creature = (await ctx.cast({ [name]: source }, { near: "Lanceur" }))[name];
      if ( !creature ) { ctx.log(`${name}: sheet missing, not played`); return; }
      await clear();
      await ctx.setHp(target, 999);
      await ctx.startCombat([creature, target, neighbour]);
      const combat = await state();
      for ( const [t, value] of [[creature, 20], [target, 10], [neighbour, 5]] ) {
        await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value, combatId: ctx.ownCombat });
      }
      if ( await turnOf(creature) ) await run(creature);
      await ctx.endCombat();
    };
    /** Uses the activity that places this effect on the Cible; `area`: with an area drawn around the Cible alone. */
    const use = async (creature, id, { area=false }={}) => {
      const from = await sourceOf(creature, id);
      if ( !ctx.expect(!!from, `${creature.name}: the activity that places the effect is found`) ) return null;
      const used = await ctx.use({ tokenId: creature.id, itemId: from.item, activityId: from.activity, activityType: from.type, targetTokenIds: [target.id], consume: false,
        ...(area ? { area: { shape: "rectangle", ...(await ctx.box(target)) } } : {}) });
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      return r?.targets?.find(t => t.name === target.name) ?? null;
    };
    const holds = async (id, when) => { const c = await copy(id); return ctx.expect(!!c?.active, `${when}: active (${said(c)})`); };
    const over = async (id, when) => { const c = await copy(id); return ctx.expect(!c?.active, `${when}: over (${said(c)})`); };
    /** "Until the end of the source's next turn", once placed on the source's turn. */
    const throughNextTurn = async (creature, id, what) => {
      await holds(id, `${what}, when placed`);
      await turnOf(target);
      await holds(id, `${what}, during the Cible's turn`);
      await turnOf(neighbour);
      await holds(id, `${what}, during the third creature's turn`);
      await turnOf(creature);
      await holds(id, `${what}, during the source's next turn`);
      await turnOf(target);
      await over(id, `${what}, once the source's next turn has ended`);
    };

    // 1. The Arch-hag.
    await fight("Hag 510", "mmArchhag0000000", async hag => {
      await force(target, "system.abilities.dex.bonuses.save", -40);
      const hit = await use(hag, CURSED, { area: true });
      ctx.expect(hit?.save?.success === false, "Crackling Wave: the Cible fails its save");
      await throughNextTurn(hag, CURSED, "Crackling Wave");
      await force(target, "", 0);
    });

    // 2. The Adult Gold Dragon.
    await fight("Dragon 510", "mmAdultGoldDrago", async dragon => {
      await force(dragon, "system.bonuses.rsak.attack", 40);
      let hit = false;
      for ( let i = 0; (i < 4) && !hit; i++ ) hit = !!(await use(dragon, BOLT))?.hit;   // a natural 1 misses
      if ( ctx.expect(hit, "Guiding Bolt hits the Cible") ) await throughNextTurn(dragon, BOLT, "Guiding Bolt");
    });

    // 3. The Animal Lord.
    await fight("Lord 510", "mmAnimalLord0000", async lord => {
      await place(lord, PREY);
      await holds(PREY, "Marked as Prey, when placed");
      await turnOf(neighbour);
      await holds(PREY, "Marked as Prey, during the third creature's turn");
      await turnOf(lord);
      await over(PREY, "Marked as Prey, at the start of the lord's next turn");
    });

    // 4. Ramya Vasavadan.
    await fight("Ramya 510", RAMYA, async ramya => {
      await place(ramya, SILENCED);
      await turnOf(target);
      await holds(SILENCED, "Words of Silence, during the Cible's turn");
      await turnOf(neighbour);
      await over(SILENCED, "Words of Silence, once the Cible's turn has ended");
    });

    // 5. Contrary: a condition of the rules, not named by a reference the engine reads.
    await fight("Ghast 510", GHAST_2014, async ghast => {
      await place(ghast, STENCH);
      const c = await copy(STENCH);
      ctx.expect(!!c?.statuses.includes("poisoned") && (c.duration.value === 1) && (c.duration.units === "rounds") && (c.duration.expiry === "turnStart"),
        `Stench (2014): the length of the sheet is kept (${said(c)})`);
    });
  }
};
