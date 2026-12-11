/**
 * Core#358 step 1: on a weapon hit, the attacker chooses the damage type of four class features' extra damage, and whether the
 * optional ones are used at all — "Arène des frappes" (tools/arene-frappes.mjs). The Frappeur (Player's Handbook pre-made Fighter) is
 * lent each feature from the Player's Handbook; the Cible des frappes (Ogre, AC 1, 999 HP) is made immune to the feature's FIRST type,
 * so the damage it loses tells which type the extra damage dealt. `PART=<word>` plays only the parts whose name holds it.
 *  - Divine Fury (Barbarian 11, raging): the damage is automatic, its type is chosen (radiant first, necrotic): necrotic chosen, it
 *    counts; the second hit of the turn asks nothing and adds nothing; a new turn with no answer: radiant (the first type).
 *  - Divine Strike, Primal Strike, Lifedrinker: an optional part, ticked in advance in the "On hit" window (it spends no use). "None":
 *    no extra damage, nothing spent — the next hit of the turn offers it again; ticked, the second type chosen counts; the third hit
 *    of the turn offers nothing; a new turn with no answer: the part is used with its first type. Divine Strike and Primal Strike:
 *    "once on each of your turns" — a hit on the Cible's turn offers nothing; Lifedrinker ("once per turn") is offered there.
 * Settings it depends on fixed and restored (timed windows, 4 s). Lent items, rage effect, pact enchantment, the Cible's immunities and
 * HP, combat and positions put back. Not covered (no player client on the bench): the windows opening on the owning player's screen.
 */
import { ARENE_FRAPPES } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const CLASSES = "dnd-players-handbook.classes";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const only = (process.env.PART ?? "").toLowerCase();
const wanted = name => !only || name.toLowerCase().includes(only);

/**
 * The four features: what to lend, the item name (the type window's title), the bonus key (`bonus-<key>` box), the types in the
 * engine's order, optional or not.
 */
const FEATURES = [
  { name: "Divine Fury", item: "Divine Fury", key: "divine-fury", lend: ["phbbrbBarbarian0", "phbbrbDivineFury"], rage: true, types: ["radiant", "necrotic"], optional: false },
  { name: "Divine Strike", item: "Blessed Strikes", key: "blessed-strikes", lend: ["phbclcBlessedStr"], types: ["radiant", "necrotic"], optional: true, ownTurn: true },
  { name: "Primal Strike", item: "Elemental Fury", key: "elemental-fury", lend: ["phbdrdElementalF"], types: ["fire", "cold", "lightning", "thunder"], optional: true, ownTurn: true },
  { name: "Lifedrinker", item: "Lifedrinker", key: "lifedrinker", lend: ["phbinvPactBlade0", "phbinvLifedrinke"], pact: true, types: ["necrotic", "psychic", "radiant"], optional: true, ownTurn: false }
];

export default {
  name: "choix-type-arme — weapon hit: the attacker chooses the type of Divine Fury, Divine Strike, Primal Strike, Lifedrinker, and whether to use the optional ones (Core#358)",
  scene: ARENE_FRAPPES.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Frappeur", "Cible des frappes"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Frappeur and Cible des frappes required (tools/arene-frappes.mjs): not applicable"); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes(CLASSES) ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const hero = await ctx.token("Frappeur");
    const target = await ctx.token("Cible des frappes");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;

    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", 4]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }).catch(() => {}));
    }
    const traits = await script("return Array.from(canvas.tokens.get(args.t).actor._source.system.traits.di.value ?? []);", { t: target.id });
    ctx.restore(() => script("await canvas.tokens.get(args.t).actor.update({ 'system.traits.di.value': args.v }); return true;", { t: target.id, v: traits ?? [] }));
    ctx.restore(() => ctx.setHp(target, 999).catch(() => {}));
    const weapon = await script(`const a = canvas.tokens.get(args.t).actor;
      return (a.items.find(i => (i.type === "weapon") && i.system.equipped && i.system.activities?.some(x => x.type === "attack"))
        ?? a.items.find(i => (i.type === "weapon") && i.system.activities?.some(x => x.type === "attack")))?.id ?? null;`, { t: hero.id });
    if ( !ctx.expect(!!weapon, "the Frappeur has a melee weapon") ) return;

    const lend = async id => {
      const uuid = `Compendium.${CLASSES}.Item.${id}`;
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
      const r = await ctx.call("upsert-actor-item", { actorId: hero.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      const drop = () => ctx.call("remove-embedded-item", { documentType: "Actor", id: hero.actorId, itemId: r.id }).catch(() => {});
      ctx.restore(drop);
      return { id: r.id, drop };
    };

    /** One attack until it hits (natural 1s retried); `answer(dialog)` answers each window or leaves it to its timer (null). */
    const hit = async answer => {
      for ( let n = 0; n < 6; n++ ) {
        await ctx.setHp(target, 999);
        const seen = [];
        const known = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
        let done = false;
        const using = (async () => {
          const u = await ctx.use({ tokenId: hero.id, itemId: weapon, activityType: "attack", targetTokenIds: [target.id], usageConfig: { [MODULE_ID]: { confirmed: true } } });
          return u?.usageMessageId ? ctx.settle(u.usageMessageId, { timeoutMs: 60000 }).catch(() => null) : null;
        })().finally(() => { done = true; });
        for ( let after = 0; after < 3; ) {
          const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...known], waitMs: 1500, details: true }).catch(() => null);
          for ( const d of r?.windows ?? [] ) {
            known.add(d.id);
            seen.push(d);
            const params = answer(d);
            if ( params ) await ctx.call("answer-dialog", { id: d.id, ...params }).catch(() => {});
          }
          if ( done ) after++;
        }
        const r = await using;
        const t = r?.targets?.find(x => x.name === target.name);
        if ( t?.hit !== true ) { ctx.log(`attack ${n + 1}: no hit`); continue; }
        const per = {};
        for ( const d of r.damageRoll?.damages ?? [] ) per[d.type] = (per[d.type] ?? 0) + (d.value ?? 0);
        let hp = await ctx.hp(target);
        for ( let i = 0; (i < 15) && (hp === 999); i++ ) { await pause(400); hp = await ctx.hp(target); }
        await pause(600);
        hp = await ctx.hp(target);
        return { per, lost: 999 - hp, seen };
      }
      return null;
    };
    const boxOf = (d, f) => (d.fields ?? []).find(x => x.name === `bonus-${f.key}`) ?? null;
    const typeWindow = (d, f) => String(d.title ?? "").startsWith(f.item) && f.types.every(type => (d.buttons ?? []).some(b => b.action === type));
    /** The pact weapon's own damage type window (Pact of the Blade): it keeps the weapon's slashing damage. */
    const weaponType = d => ((d.buttons ?? []).some(b => b.action === "slashing") ? { button: "slashing" } : null);
    const told = h => `${JSON.stringify(h.per)}, ${h.lost} HP lost; windows: ${h.seen.map(d => d.title).join(" | ") || "none"}`;
    /** The extra damage of the feature on this hit: the types of `f` the roll carries. */
    const extra = (h, f) => f.types.filter(type => (h.per[type] ?? 0) > 0);
    const turnOf = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const toTurnOf = async token => {
      for ( let i = 0; (i < 4) && ((await turnOf()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
      return (await turnOf()) === token.id;
    };

    for ( const f of FEATURES ) {
      if ( !wanted(f.name) ) continue;
      try {
        const lent = [];
        for ( const id of f.lend ) lent.push(await lend(id));
        if ( f.lend[0] === "phbbrbBarbarian0" ) await ctx.call("upsert-actor-item", { actorId: hero.actorId, itemData: { "system.levels": 11 }, match: { path: "_id", value: lent[0].id } });
        let rageEffect = null;
        if ( f.rage ) {
          const rage = await lend("phbbrbRage000000");
          lent.push(rage);
          rageEffect = await script(`const a = canvas.tokens.get(args.t).actor; const item = a.items.get(args.i);
            const [e] = await a.createEmbeddedDocuments("ActiveEffect", [{ name: "Rage (test)", img: item.img, origin: item.uuid }]); return e.id;`,
            { t: hero.id, i: rage.id });
        }
        let pactEffect = null;
        if ( f.pact ) {
          pactEffect = (await ctx.engine("enchant", { tokenId: hero.id, itemId: lent[0].id, activityId: "8MSXmrGSgc6xHotB", targetItemId: weapon }))?.effectId ?? null;
          ctx.expect(!!pactEffect, `${f.name}: the weapon is the pact weapon`);
        }
        await script("await canvas.tokens.get(args.t).actor.update({ 'system.traits.di.value': args.v }); return true;", { t: target.id, v: [f.types[0]] });
        await ctx.startCombat([hero, target]);
        const c0 = await ctx.combat();
        const combat = c0.combat ?? c0.combats?.[0] ?? c0;
        for ( const [t, v] of [[hero, 20], [target, 1]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
        if ( !ctx.expect(await toTurnOf(hero), `${f.name}: the Frappeur's turn`) ) continue;
        const second = f.types[1];

        if ( f.optional ) {
          // "None": no extra damage, nothing spent.
          let box = null;
          const none = await hit(d => { if ( boxOf(d, f) ) { box = boxOf(d, f); return { button: "none" }; } return weaponType(d); });
          if ( ctx.expect(!!none, `${f.name}: the first attack hits`) ) {
            ctx.log(`${f.name}, "None": ${told(none)}`);
            ctx.expect(!!box, `${f.name}: the "On hit" window offers the extra damage`);
            ctx.expect(box?.checked === true, `${f.name}: its box is ticked in advance (no use spent)`);
            ctx.expect(!extra(none, f).length, `${f.name}: "None" — no extra damage (${extra(none, f).join(", ") || "none"})`);
          }
        }
        // The second type chosen: it is the one that counts (the Cible is immune to the first).
        let offered = null;
        let asked = null;
        const chosen = await hit(d => {
          if ( boxOf(d, f) ) { offered = boxOf(d, f); return { fields: { [`bonus-${f.key}`]: true }, button: "strike" }; }
          if ( typeWindow(d, f) ) { asked = d; return { button: second }; }
          return weaponType(d);
        });
        if ( ctx.expect(!!chosen, `${f.name}: an attack hits`) ) {
          ctx.log(`${f.name}, ${second} chosen: ${told(chosen)}`);
          if ( f.optional ) ctx.expect(!!offered, `${f.name}: refused before, the extra damage is offered again on the next hit of the turn`);
          else ctx.expect(!chosen.seen.some(w => boxOf(w, f)), `${f.name}: not optional, no box in the "On hit" window`);
          ctx.expect(!!asked, `${f.name}: a window asks the type (${f.types.join(", ")})`);
          ctx.expect(extra(chosen, f).join() === second, `${f.name}: the extra damage is ${second} (${extra(chosen, f).join(", ") || "none"})`);
          const total = Object.values(chosen.per).reduce((a, b) => a + b, 0);
          ctx.expect(chosen.lost === total - (chosen.per[f.types[0]] ?? 0) && (chosen.per[second] ?? 0) > 0,
            `${f.name}: the Cible, immune to ${f.types[0]}, takes the ${second} damage (${told(chosen)})`);
        }
        // Once per turn: the next hit of the turn asks nothing and adds nothing.
        const again = await hit(weaponType);
        if ( again ) {
          ctx.log(`${f.name}, same turn: ${told(again)}`);
          ctx.expect(!again.seen.some(d => boxOf(d, f) || typeWindow(d, f)), `${f.name}: the next hit of the turn opens no window for it`);
          ctx.expect(!extra(again, f).length, `${f.name}: the next hit of the turn adds nothing (${extra(again, f).join(", ") || "none"})`);
        }
        // Outside the bearer's turn (Divine Fury: only to end this turn).
        if ( await toTurnOf(target) && f.optional ) {
          let off = null;
          const out = await hit(d => { if ( boxOf(d, f) ) { off = boxOf(d, f); return { button: "none" }; } return weaponType(d); });
          if ( out ) ctx.log(`${f.name}, the Cible's turn: ${told(out)}`);
          if ( f.ownTurn ) ctx.expect(!off, `${f.name}: "once on each of your turns" — not offered on the Cible's turn`);
          else ctx.expect(!!off, `${f.name}: "once per turn" — offered on the Cible's turn too`);
        }
        // A new turn, no answer at all: the timer uses the extra damage with the first type.
        if ( ctx.expect(await toTurnOf(hero), `${f.name}: the Frappeur's next turn`) ) {
          const timed = await hit(d => (typeWindow(d, f) || boxOf(d, f) ? null : weaponType(d)));
          if ( timed ) {
            ctx.log(`${f.name}, timer: ${told(timed)}`);
            ctx.expect(extra(timed, f).join() === f.types[0], `${f.name}: no answer — the extra damage is used, ${f.types[0]} (${extra(timed, f).join(", ") || "none"})`);
          }
        }
        if ( rageEffect ) await ctx.call("remove-embedded-effect", { documentType: "Actor", id: hero.actorId, effectId: rageEffect }).catch(() => {});
        if ( pactEffect ) await ctx.call("remove-embedded-effect", { uuid: `Actor.${hero.actorId}.Item.${weapon}`, effectId: pactEffect }).catch(() => {});
        for ( const l of lent.reverse() ) await l.drop();
      }
      catch ( err ) { ctx.expect(false, `${f.name}: ${err.message}`); }
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await ctx.setHp(target, 999);
      await pause(800);
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${f.name}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    }
  }
};
