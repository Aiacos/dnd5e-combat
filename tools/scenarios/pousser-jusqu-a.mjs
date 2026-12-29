/**
 * §714, §401, §655 (#358, step 3a): a push "up to" a distance is the PLAYER's choice, one question per push. World `dnd-6`, Arène de
 * test (feet). The four pushes: Repelling Blast (the Occultiste's Eldritch Blast, one question per beam that hits), Shield of the
 * Cavalier (the Guerrier), Forceful Hand (Bigby's Hand of the Magicien, distance = 5 ft + 5 × the modifier, worked out before the
 * question) and the Push mastery (the Guerrier's sword). For each, against the Bandit (300 HP):
 *  - the window offers the full distance first, then each square, then "Don't move it";
 *  - answered with the full distance: pushed that far; answered with a shorter one: pushed that far only;
 *  - answered "Don't move it": the target stays;
 *  - no answer before the timer (4 s): the full distance.
 * Repelling Blast also at character level 5 (two beams): each beam that hits asks its own question.
 * Shield of the Cavalier: Prone is still applied even at 0 ft (#358 step 7 will ask it); only logged here.
 * The GM's console: the core error that BLFX's own macro for Bigby's Hand may cause is left out (lib/blfx-early-image.mjs); any other fails.
 * Fixed: the windows' timer (4 s, not unlimited). Restored: positions, HP, states, lent items, summoned tokens, class level.
 */
import { watchEarlyImages } from "../lib/blfx-early-image.mjs";
import { askTheGm, pause, pushQuestions } from "../lib/push-question.mjs";

const MODULE_ID = "dnd5e-combat";
const CLASSES = "dnd-players-handbook.classes";
const PHB_SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const SHIELD = "Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgShieldOfTheCa";
const TIMER = 4;

function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for ( const k of keys.slice(0, -1) ) o = (o[k] ??= {});
  o[keys.at(-1)] = value;
}

export default {
  name: "pousser-jusqu-a — Repelling Blast, Shield of the Cavalier, Forceful Hand and Push let the player choose the distance (#358 step 3a)",

  async run(ctx) {
    await askTheGm(ctx);   // the bench's characters have no player owner (§715)
    const { tokens } = await ctx.scene();
    const need = ["Occultiste", "Guerrier", "Magicien", "Bandit"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes(CLASSES) || !JSON.stringify(packs ?? "").includes("dnd-dungeon-masters-guide.equipment") ) {
      ctx.log("Player's Handbook or Dungeon Master's Guide missing: not applicable"); return;
    }
    const [warlock, fighter, mage, bandit] = await Promise.all(need.map(n => ctx.token(n)));
    const all = [warlock, fighter, mage, bandit];
    const grid = await ctx.gridSize();
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const { squares, watching } = pushQuestions(ctx);
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const tokens0 = new Set(tokens.map(t => t.id));

    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", TIMER]] ) {
      const s = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: s.before }).catch(() => {}));
    }

    // A free column west of every token of the arena: the author on A, the target one square south on B.
    const A = { x: 1400, y: 4200 };
    const B = { x: 1400, y: A.y + grid };
    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    const place = async (t, p) => { await ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: 0 }); await pause(600); };
    const lend = async (token, uuid) => {
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      setPath(itemData, "flags.dnd5e.sourceId", uuid);
      const r = await ctx.call("upsert-actor-item", { actorId: token.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: token.actorId, itemId: r.id }).catch(() => {}));
      return r.id;
    };
    const remettre = async () => {
      await gm(`for ( const id of args.ids ) { const a = canvas.scene.tokens.get(id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); }
        return true;`, { ids: [mage.id] }).catch(() => {});
      for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      for ( const [id, h] of homes ) {
        const t = tokens.find(x => x.id === id);
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        await ctx.removeStatusEffects(t, "prone"); await ctx.call("set-status", { tokenId: id, statusId: "prone", active: false }).catch(() => {});
        await ctx.removeEffectsNamed(t, /Knocked Down|Renvers/i);
        if ( id !== bandit.id ) await ctx.setHp(t, h.hp);
      }
    };
    ctx.restore(remettre);
    const consoleErrors = await watchEarlyImages(ctx);
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await remettre();
      await pause(800);
      const errors = await consoleErrors();
      ctx.expect(!errors.length, `${name}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };

    const hit = r => r?.targets?.find(t => t.name === "Bandit")?.hit === true;
    /**
     * Plays `shoot` until it lands (a hit, or a failed save), answering the questions with `answers`; the push is measured from B.
     * Rewinds with `afterTry` between tries (a miss leaves nothing behind).
     */
    const push = async (answers, shoot, { landed=hit, wait=null }={}) => {
      for ( let n = 0; n < 20; n++ ) {
        await place(bandit, B);
        await tough();
        const { seen, result } = await watching(answers, async () => {
          const r = await shoot();
          if ( landed(r) ) await pause(wait ?? (answers.every(Boolean) ? 3500 : (TIMER + 4) * 1000));
          return r;
        });
        if ( landed(result) ) return { seen, moved: await squares(bandit, B), at: await ctx.position(bandit) };
      }
      return null;
    };
    const ASK_NONE = /^(Don't|Ne pas)/i;
    /** The four standard cases of one push of `full` squares: the full distance, a shorter one, none, the timer. */
    const cases = async (label, shoot, full, options={}) => {
      const check = (name, r, answered, expected) => {
        if ( !ctx.expect(!!r, `${label} ${name}: it lands (20 tries at most)`) ) return;
        ctx.expect(r.seen.length === 1, `${label} ${name}: one question (${r.seen.length})`);
        const offered = r.seen[0]?.labels ?? [];
        ctx.expect(offered[0] === `${full * 5} ft` && offered.at(-1)?.match(ASK_NONE) && offered.length === full + 1,
          `${label} ${name}: the window offers the full distance first, each square, then "Don't move it" (${offered.join(" | ")})`);
        ctx.expect(r.seen[0]?.answered === answered, `${label} ${name}: answered ${answered ?? "nothing (timer)"} (${r.seen[0]?.answered ?? "no answer"})`);
        ctx.expect(r.moved === expected, `${label} ${name}: the target moved ${r.moved} square(s) (expected ${expected})`);
      };
      const fullName = `${full * 5} ft`;
      check("full distance", await push([new RegExp(`^${full * 5} ft`)], shoot, options), fullName, full);
      check("shorter", await push([/^5 ft/], shoot, options), "5 ft", 1);
      check("don't move it", await push([ASK_NONE], shoot, options), "Don't move it", 0);
      check("timer", await push([null], shoot, options), null, full);
    };

    // 1. Repelling Blast.
    const blast = await ctx.itemId(warlock.id, "eldritch-blast");
    const shootBlast = async () => {
      const u = await ctx.use({ tokenId: warlock.id, itemId: blast, activityType: "attack", targetTokenIds: [bandit.id], usageConfig: { [MODULE_ID]: { confirmed: true } } });
      return ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    };
    await part("Repelling Blast", async () => {
      const repel = await lend(warlock, `Compendium.${CLASSES}.Item.phbinvRepellingB`);
      const { effectId } = await ctx.engine("enchant", { tokenId: warlock.id, itemId: repel, activityId: "OXhI1TDQxORrGAgc", targetItemId: blast });
      if ( !ctx.expect(!!effectId, "Eldritch Blast carries the Repelling enchantment") ) return;
      ctx.restore(() => ctx.call("remove-embedded-effect", { uuid: `Actor.${warlock.actorId}.Item.${blast}`, effectId }).catch(() => {}));
      await place(warlock, A);
      await cases("Repelling Blast", shootBlast, 2);

      // Two beams (character level 5): each beam that hits asks its own question.
      const { items } = await ctx.call("get-actor", { actorId: warlock.actorId });
      const klass = items.find(i => i.type === "class");
      if ( !klass ) return ctx.log("no class item on the Occultiste: the two-beam case is skipped");
      const level0 = klass.system.levels;
      await ctx.call("upsert-actor-item", { actorId: warlock.actorId, itemData: { "system.levels": 5 }, match: { path: "_id", value: klass._id } });
      ctx.restore(() => ctx.call("upsert-actor-item", { actorId: warlock.actorId, itemData: { "system.levels": level0 }, match: { path: "_id", value: klass._id } }).catch(() => {}));
      let two = null;
      for ( let n = 0; (n < 15) && !two; n++ ) {
        await place(bandit, B);
        await tough();
        const { seen } = await watching([/^5 ft/, ASK_NONE], async () => { await shootBlast(); await pause(9000); });
        const moved = await squares(bandit, B);
        if ( seen.length === 2 ) two = { seen, moved };
        else ctx.log(`two beams: ${seen.length} question(s) this try, ${moved} square(s)`);
      }
      if ( !ctx.expect(!!two, "two beams: both hit within 15 tries, each with its own question") ) return;
      ctx.expect(two.moved === 1, `two beams, answered 5 ft then "Don't move it": the target moved ${two.moved} square(s) (expected 1)`);
    });

    // 2. Shield of the Cavalier.
    await part("Shield of the Cavalier", async () => {
      const shield = await ctx.ensureItem(fighter, SHIELD, { ready: true });
      await place(fighter, A);
      const shoot = async () => {
        const u = await ctx.use({ tokenId: fighter.id, itemId: shield, activityType: "attack", targetTokenIds: [bandit.id], usageConfig: { [MODULE_ID]: { confirmed: true } } });
        return ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      };
      await cases("Shield of the Cavalier", shoot, 2);
      const probe = await push([ASK_NONE], shoot);
      const prone = !!(await ctx.engine("stats", { tokenId: bandit.id }))?.statuses?.includes("prone");
      ctx.log(`Shield of the Cavalier, answered 0 ft: moved ${probe?.moved}, Prone ${prone} (today Prone does not depend on the answer: #358 step 7)`);
    });

    // 3. Forceful Hand.
    await part("Forceful Hand", async () => {
      const spell = await ctx.ensureItem(mage, `${PHB_SPELLS}phbsplBigbysHand`);
      await place(mage, { x: A.x - (2 * grid), y: A.y });
      const s = await ctx.engine("summonAt", { tokenId: mage.id, itemId: spell, x: A.x, y: A.y });
      await pause(2500);
      const hand = s?.tokens?.[0] ?? null;
      if ( !ctx.expect(!!hand, `Bigby's Hand is placed (${hand?.name ?? "nothing"})`) ) return;
      const fist = await ctx.itemId(hand.id, "forceful-hand");
      // The hand's token actor carries the caster's spellcasting modifier (flags.dnd5e.summon.mod); the world actor behind it does not.
      const caster = await ctx.call("get-actor", { actorId: mage.actorId });
      const mod = Math.floor(((caster.system?.abilities?.int?.value ?? NaN) - 10) / 2);
      if ( !ctx.expect(Number.isFinite(mod), `the caster's spellcasting modifier (${mod})`) ) return;
      const full = Math.floor((5 + (5 * mod)) / 5);
      ctx.log(`Forceful Hand: 5 ft + 5 × ${mod} = ${5 + (5 * mod)} ft (${full} squares)`);
      // The hand is Large: one square above A, the target (on B) lies straight south of its centre, so the push runs south.
      const HAND = { x: A.x, y: A.y - grid };
      const failed = r => r?.targets?.find(t => t.name === "Bandit")?.save?.success === false;
      const shoot = async () => {
        await place(hand, HAND);   // the hand follows its target: back on its square for each try
        const u = await ctx.use({ tokenId: hand.id, itemId: fist, activityType: "save", targetTokenIds: [bandit.id], usageConfig: { [MODULE_ID]: { confirmed: true } } });
        return ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      };
      await cases("Forceful Hand", shoot, full, { landed: failed });
      // The hand follows its target: it moves the same one square after a 5 ft push.
      const r = await push([/^5 ft/], shoot, { landed: failed });
      if ( r ) {
        const h = await ctx.position(hand);
        ctx.expect((h.x === HAND.x) && (h.y === HAND.y + grid), `the hand follows its target by the same one square (${h.x},${h.y}, expected ${HAND.x},${HAND.y + grid})`);
      }
    });

    // 4. The Push weapon mastery.
    await part("Push mastery", async () => {
      const sword = await ctx.itemId(fighter.id, "greatsword");
      const setMastery = m => ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.mastery": m }, match: { path: "_id", value: sword } });
      ctx.restore(() => setMastery("graze").catch(() => {}));
      await setMastery("push");
      await place(fighter, A);
      const shoot = async () => {
        const u = await ctx.use({ tokenId: fighter.id, itemId: sword, activityType: "attack", targetTokenIds: [bandit.id] });
        return ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      };
      await cases("Push", shoot, 2);
    });
  }
};
