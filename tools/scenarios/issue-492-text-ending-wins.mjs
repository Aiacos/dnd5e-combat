/**
 * Issue #492 (journal §840): the ending a monster's text gives ("until the end of its next turn") wins over the one-turn or one-round
 * expiry its item carries. Spell Arena, a combat of three: the creature (20), the Cible (10), the Cible voisine (5). Creatures imported
 * from the Monster Manual 2024 for the scenario; every save is forced by a modifier.
 *  1. Beholder Zombie, Eye Rays, on its own turn: Poisoned (data "1 turn") and Frightened (data "1 round"): still active on the Cible's
 *     turn, over once that turn has ended. A successful save places nothing.
 *  2. Its Paralyzing Ray (one minute, repeated save; no ending in turns in the text): the item's own length is kept.
 *  3. Spectator, Eye Rays: Frightened, same steps as 1.
 *  4. Placed during the Cible's own turn (a reaction, a Legendary Action): "its next turn" is the one of the next round.
 *  5. Shield Guardian, Protection ("until the start of the guardian's next turn"): active on the two other turns, over at its turn.
 * Restored: hit points, effects, combat, the imported creatures.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const MARK = "Issue 492: forced saves";
const POISONED = "XvZO30AwVhzcboC7", FRIGHTENED = "okGmSea9t9idzzrp", PARALYZED = "uqejMIv7S1xZmEcD", PROTECTED = "4neflArm7JowxOTM";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "issue #492 — the ending read from the text wins over the item's one-turn expiry (Spell Arena)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const cast = await ctx.cast({ "Zombie 492": "mmBeholderZombie", "Spectator 492": "mmSpectator00000", "Guardian 492": "mmShieldGuardian" }, { near: "Lanceur" });
    if ( Object.values(cast).some(t => !t) ) { ctx.log("Monster Manual missing: not applicable"); return; }
    const [target, neighbour] = await Promise.all(["Cible", "Cible voisine"].map(n => ctx.token(n)));
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;

    const clear = () => page(`const a = canvas.scene.tokens.get(args.t).actor;
      const ids = a.effects.filter(e => args.ids.some(id => (e._stats?.duplicateSource ?? e._stats?.compendiumSource ?? "").endsWith(id))).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`, { t: target.id, ids: [POISONED, FRIGHTENED, PARALYZED, PROTECTED] });
    const force = bonus => page(`const a = canvas.scene.tokens.get(args.t).actor;
      const old = a.effects.filter(e => e.name === args.name).map(e => e.id);
      if ( old.length ) await a.deleteEmbeddedDocuments("ActiveEffect", old);
      if ( args.bonus ) await a.createEmbeddedDocuments("ActiveEffect", [{ name: args.name, img: "icons/svg/downgrade.svg",
        system: { changes: ["wis", "con"].map(k => ({ key: "system.abilities." + k + ".bonuses.save", type: "add", value: String(args.bonus) })) } }]);
      return true;`, { t: target.id, name: MARK, bonus });
    const hp = await ctx.hp(target);
    ctx.restore(async () => { await clear(); await force(0); await ctx.setHp(target, hp); });
    await clear();

    /** The copy of an item's effect on the Cible: is it active, does the creature have the condition, which length is stored. */
    const copy = id => page(`const a = canvas.scene.tokens.get(args.t).actor;
      const e = a.effects.find(x => (x._stats?.duplicateSource ?? x._stats?.compendiumSource ?? "").endsWith(args.id));
      return e ? { active: e.active, conditions: [...a.statuses], duration: e._source.duration, start: e._source.start } : null;`, { t: target.id, id });
    const said = c => c ? `active ${c.active}, ${JSON.stringify(c.duration)}, started ${JSON.stringify(c.start)}` : "absent";
    const rayOf = (token, id) => page(`const items = canvas.scene.tokens.get(args.t).actor.items;
      for ( const i of items ) for ( const a of i.system.activities ?? [] ) if ( a.effects?.some(e => e._id === args.id) ) return { item: i.id, activity: a.id };
      return null;`, { t: token.id, id });
    const place = (token, id) => page(`const { placeItemEffect } = await import("/modules/${MODULE_ID}/scripts/adapter/effects/effects.mjs");
      const s = canvas.scene.tokens, item = s.get(args.from).actor.items.find(i => i.effects.has(args.id));
      return !!(await placeItemEffect(item, args.id, s.get(args.t).actor));`, { from: token.id, t: target.id, id });

    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    /** Passes turns until this token's turn begins (at least one turn is passed when `leave`). */
    const turnOf = async (token, { leave=false }={}) => {
      for ( let i = 0; (i < 4) && ((leave && !i) || ((await current()) !== token.id)); i++ ) { await ctx.nextTurn(); await pause(2000); }
      return ctx.expect((await current()) === token.id, `turn of ${token.name}`);
    };
    const fight = async creature => {
      await ctx.startCombat([creature, target, neighbour]);
      const combat = await state();
      for ( const [t, value] of [[creature, 20], [target, 10], [neighbour, 5]] ) {
        await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value, combatId: ctx.ownCombat });
      }
      return turnOf(creature);
    };
    /** Uses the ray that carries this effect; returns whether the Cible saved (null: no save seen). */
    const shoot = async (creature, id, bonus) => {
      await clear();
      await force(bonus);
      await ctx.setHp(target, 999);
      const ray = await rayOf(creature, id);
      if ( !ray ) return null;
      const used = await ctx.use({ tokenId: creature.id, itemId: ray.item, activityId: ray.activity, activityType: "save", targetTokenIds: [target.id], consume: false });
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      return r?.targets?.find(t => t.name === target.name)?.save?.success ?? null;
    };
    const holds = async (id, condition, when) => { const c = await copy(id); return ctx.expect(!!c?.active && (!condition || c.conditions.includes(condition)), `${when}: active (${said(c)})`); };
    const over = async (id, condition, when) => { const c = await copy(id); return ctx.expect(!c?.active && (!condition || !c?.conditions.includes(condition)), `${when}: over (${said(c)})`); };

    const ray = async (creature, id, condition) => {
      const what = `${creature.name}, ${condition}`;
      if ( !await turnOf(creature) ) return;
      if ( !ctx.expect((await shoot(creature, id, -40)) === false, `${what}: the Cible fails its save`) ) return;
      await holds(id, condition, `${what}, when placed`);
      await turnOf(target);
      await holds(id, condition, `${what}, during the Cible's own turn`);
      await turnOf(neighbour);
      await over(id, condition, `${what}, once the Cible's turn has ended`);
    };

    // 1 and 2. The Beholder Zombie.
    const zombie = cast["Zombie 492"];
    if ( await fight(zombie) ) {
      await ray(zombie, POISONED, "poisoned");
      await ray(zombie, FRIGHTENED, "frightened");
      await turnOf(zombie);
      ctx.expect((await shoot(zombie, FRIGHTENED, 40)) === true, "Zombie 492: the Cible makes its save");
      ctx.expect(!(await copy(FRIGHTENED)), "a successful save places nothing");
      await shoot(zombie, PARALYZED, -40);
      const c = await copy(PARALYZED);
      ctx.expect(!!c?.active && (c.duration.value === 60) && (c.duration.units === "seconds"), `Paralyzing Ray: its own minute is kept (${said(c)})`);
      await clear();

      // 4. Placed during the Cible's own turn.
      await turnOf(target);
      await place(zombie, POISONED);
      await turnOf(neighbour);
      await holds(POISONED, "poisoned", "placed on the Cible's turn, after that turn");
      await turnOf(target);
      await holds(POISONED, "poisoned", "placed on the Cible's turn, during its next turn");
      await turnOf(neighbour);
      await over(POISONED, "poisoned", "placed on the Cible's turn, after its next turn");
    }
    await ctx.endCombat();

    // 3. The Spectator.
    const spectator = cast["Spectator 492"];
    if ( await fight(spectator) ) await ray(spectator, FRIGHTENED, "frightened");
    await ctx.endCombat();

    // 5. The Shield Guardian.
    await clear();
    const guardian = cast["Guardian 492"];
    if ( await fight(guardian) ) {
      await place(guardian, PROTECTED);
      await holds(PROTECTED, null, "Protection, when placed");
      await turnOf(target);
      await holds(PROTECTED, null, "Protection, during the Cible's turn");
      await turnOf(neighbour);
      await holds(PROTECTED, null, "Protection, during the third creature's turn");
      await turnOf(guardian);
      await over(PROTECTED, null, "Protection, at the start of the guardian's turn");
    }
    await ctx.endCombat();
  }
};
