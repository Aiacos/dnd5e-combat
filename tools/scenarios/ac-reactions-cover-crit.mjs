/**
 * Follow-up of Core#452 — the reactions offered only when their AC bonus stops the hit (`hit.stoppableBy`): the condition judges as the engine
 * does once the reaction is taken. Cover counts once; a Critical Hit on a 19 can be stopped, a natural 20 never.
 * Whirlwind of Sand (+2, Mummy Lord), Riposte (+3, Pirate Captain), Defensive Stance (+4, Pirate Admiral), Counterattack (+4, Warrior
 * Commander), Quarterstaff of the Acrobat (+5, lent to the Magicien). The Zombi strikes two squares away with a Reach weapon, d20 forced, the
 * AC set exactly by an effect; the Guerrier in between gives Half Cover. For each reaction, N its bonus:
 *  unchanged — AC 10, no cover: 1. total 9 + N: offered; 2. total 17: not offered; 3. a natural 20: not offered;
 *  cover (AC 12) — 4. total 11 + N: offered, taken, the hit misses; 5. total 12 + N and 13 + N: not offered (it was, for nothing);
 *  Critical Hit on a 19 — 6. total = AC: offered (it was not), taken, the hit misses; 7. AC 10: not offered.
 */
import { pause } from "../lib/faerun-f3.mjs";
import { script } from "../lib/faerun-f8.mjs";
import { finder, openTable, attackOf, setAc, clearAc, strike, said } from "../lib/shield-hit.mjs";

const AC = 10;
const CREATURES = {
  "Mummy Lord 452": { id: "mmMummyLord00000", n: 2, label: "whirlwind of sand", item: "whirlwind-of-sand" },
  "Pirate Captain 452": { id: "mmPirateCaptain0", n: 3, label: "riposte", item: "mm-riposte" },
  "Pirate Admiral 452": { id: "mmPirateAdmiral0", n: 4, label: "defensive stance", item: "defensive-stance" },
  "Warrior Commander 452": { id: "mmWarriorCommand", n: 4, label: "counterattack", item: "xmm-warrior-commander-counterattack" }
};
const STAFF = { n: 5, label: "quarterstaff|acrobat" };

export default {
  name: "ac-reactions-cover-crit — reactions that raise the AC: cover counted once, a Critical Hit on a 19 can be stopped (#452)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Zombi or Guerrier missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const fighter = await ctx.token("Guerrier");
    await openTable(ctx);
    const keep = async (key, value) => {
      const now = (await ctx.engine("setting", { key }))?.now;
      ctx.restore(() => ctx.engine("setting", { key, value: now }).catch(() => {}));
      await ctx.engine("setting", { key, value });
    };
    await keep("coverCreatures", true);
    const hp = await ctx.hp(mage);
    ctx.restore(() => ctx.setHp(mage, hp));
    const g = await ctx.gridSize();
    const at = await ctx.position(mage);
    for ( const t of [zombi, fighter, mage] ) {
      const home = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
    }
    const place = async (t, dx, dy=0) => { await ctx.call("move-token", { tokenId: t.id, x: at.x + (dx * g), y: at.y + (dy * g), elevation: at.elevation }); await pause(700); };
    const pike = await attackOf(ctx, zombi, await ctx.ensureItem(zombi, "Compendium.dnd-players-handbook.equipment.Item.phbwepPike000000", { ready: true }));
    if ( !ctx.expect(!!pike, `the Zombi's Reach weapon (${JSON.stringify(pike)})`) ) return;

    const threshold = value => script(ctx, `const a = canvas.tokens.get(args.t).actor; if ( args.v === null ) await a.unsetFlag("dnd5e", "weaponCriticalThreshold");
      else await a.setFlag("dnd5e", "weaponCriticalThreshold", args.v); return true;`, { t: zombi.id, v: value });
    const before = await script(ctx, `return canvas.tokens.get(args.t).actor.getFlag("dnd5e", "weaponCriticalThreshold") ?? null;`, { t: zombi.id });
    ctx.restore(() => threshold(before));

    const play = async (target, { n, label, item }, ready) => {
      const find = finder(label);
      const hit = async (total, { ac=AC, cover=false, answer="none" }={}) => {
        await ready?.();
        // The effect of a reaction taken before is still there (out of combat): dnd5e would renew it, not add a second bonus.
        for ( const e of item ? await ctx.effectsFrom(target, item) : [] ) {
          await script(ctx, `await canvas.tokens.get(args.t).actor.effects.get(args.e)?.delete(); return true;`, { t: target.id, e: e.id });
        }
        await place(target, 0);
        await place(fighter, cover ? 1 : 0, cover ? 0 : 7);
        await setAc(ctx, target, ac);
        return strike(ctx, { attacker: zombi, target, item: pike.id, face: total - pike.bonus, dice: 2, answer, find });
      };
      const tell = s => said(s).replace(/, slots.*/, "");
      const name = `${target.name} (+${n})`;

      let s = await hit(AC + n - 1);
      ctx.expect(!!s.shown && (s.target?.ac === AC), `${name} 1. no cover, total ${AC + n - 1}: offered (${tell(s)})`);
      s = await hit(17);
      ctx.expect(!s.shown && (s.target?.hit === true), `${name} 2. no cover, total 17: not offered (${tell(s)})`);
      s = await hit(20 + pike.bonus);
      ctx.expect(!s.shown && (s.target?.critical === true), `${name} 3. a natural 20: not offered (${tell(s)})`);

      s = await hit(AC + 2 + n - 1, { cover: true, answer: "yes" });
      ctx.expect(!!s.shown && (s.target?.hit === false) && (s.target?.ac === AC + 2 + n), `${name} 4. Half Cover, total ${AC + 1 + n}: offered, taken, it misses AC ${AC + 2 + n} (${tell(s)})`);
      for ( const total of [AC + 2 + n, AC + 3 + n] ) {
        s = await hit(total, { cover: true });
        ctx.expect(!s.shown && (s.target?.hit === true) && (s.target?.ac === AC + 2), `${name} 5. Half Cover, total ${total}: not offered, the bonus would not stop it (${tell(s)})`);
      }

      await threshold(19);
      const total = 19 + pike.bonus;
      s = await hit(total, { ac: total });
      ctx.expect(!!s.shown && (s.target?.critical === true), `${name} 6. a Critical Hit on a 19, total ${total} against ${total}: offered (${tell(s)})`);
      s = await hit(total, { ac: total, answer: "yes" });
      ctx.expect(!!s.shown && (s.target?.hit === false) && (s.target?.ac === total + n), `${name} 6. taken: it misses AC ${total + n} (${tell(s)})`);
      s = await hit(total);
      ctx.expect(!s.shown && (s.target?.critical === true), `${name} 7. a Critical Hit on a 19 the bonus does not stop: not offered (${tell(s)})`);
      await threshold(before);
      await clearAc(ctx, target);
    };

    await place(mage, 0, 9);
    await place(zombi, 2);
    for ( const [name, rule] of Object.entries(CREATURES) ) {
      const token = (await ctx.cast({ [name]: rule.id }))[name];
      if ( !ctx.expect(!!token, `${name} on the scene`) ) continue;
      await play(token, rule);
      await place(token, -6, 7);
    }

    const staff = await ctx.ensureItem(mage, "Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgQuarterstaffO", { ready: true });
    ctx.restore(() => clearAc(ctx, mage));
    await play(mage, STAFF, () => ctx.refill(mage, staff));

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
