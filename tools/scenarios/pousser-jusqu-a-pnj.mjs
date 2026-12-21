/**
 * §715 (#358, step 3b): an "up to" distance moved by a creature the GM plays. World `dnd-6`, Arène des sorts (5 ft squares).
 * The Lanceur is an NPC no player owns; the Héros (the Fighter pre-generated) is given a player owner (absent) for the scenario.
 *  1. Real monster texts, read by the Core: the Tough Boss's Warhammer ("pushes the target up to 10 feet", no "can") and the Air
 *     Elemental's Whirlwind ("is pushed up to 20 feet") are up-to moves (MOV-166).
 *  2. Default setting (`npcChoices` = max, the strongest without asking): the Lanceur's Thorn Whip (an up-to pull already before this
 *     step: the window used to open for the GM) pulls the Cible the full 10 ft and NO window opens; the Warhammer pushes the full
 *     10 ft, the Whirlwind 20 ft, with no window either (MOV-165).
 *  3. `npcChoices` = ask: one window for the GM offering 10 ft, 5 ft, "Don't move it"; the full distance, a shorter one, none, and
 *     the timer (4 s: the full distance) are honoured (Warhammer). Thorn Whip and the Whirlwind: a window, "5 ft" moves one square.
 *  4. The Héros' Shield of the Cavalier (a player's character) opens its window under BOTH values: "5 ft" moves one square.
 * Fixed: the windows' timer (4 s, not unlimited), `npcChoices`. Restored: positions, HP, states, lent items.
 */
import { pause, pushQuestions } from "../lib/push-question.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const MM = "Compendium.dnd-monster-manual.actors.Actor";
const THORN_WHIP = "Compendium.dnd-players-handbook.spells.Item.phbsplThornWhip0";
const SHIELD = "Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgShieldOfTheCa";
const TIMER = 4;
const NONE = /^(Don't|Ne pas)/i;

function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for ( const k of keys.slice(0, -1) ) o = (o[k] ??= {});
  o[keys.at(-1)] = value;
}

export default {
  name: "pousser-jusqu-a-pnj — a GM creature takes the full \"up to\" distance by default, asks the GM when set to (#358 step 3b)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible", "Héros"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const packs = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "");
    if ( !packs.includes("dnd-monster-manual.actors") || !packs.includes("dnd-dungeon-masters-guide.equipment") ) { ctx.log("Monster Manual or Dungeon Master's Guide missing: not applicable"); return; }
    const [caster, target, hero] = await Promise.all(names.map(n => ctx.token(n)));
    const grid = ARENE_SORTS.grid;
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const { squares, watching } = pushQuestions(ctx);
    const homes = new Map();
    for ( const t of [caster, target, hero] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });

    const s = await ctx.engine("setting", { key: "combatWindowUnlimited", value: false });
    ctx.restore(() => ctx.engine("setting", { key: "combatWindowUnlimited", value: s.before }).catch(() => {}));
    const t2 = await ctx.engine("setting", { key: "combatWindowSeconds", value: TIMER });
    ctx.restore(() => ctx.engine("setting", { key: "combatWindowSeconds", value: t2.before }).catch(() => {}));

    // The setting under test: read as it stands (the default), then set per part. A Core without it fails here, then goes on.
    let hasSetting = true;
    const npcChoices = await ctx.engine("setting", { key: "npcChoices" }).catch(() => null);
    if ( !ctx.expect(npcChoices?.before === "max", `the setting npcChoices exists and defaults to "max" (${npcChoices?.before ?? "unknown setting"})`) ) hasSetting = !!npcChoices;
    if ( hasSetting ) ctx.restore(() => ctx.engine("setting", { key: "npcChoices", value: npcChoices.before }).catch(() => {}));
    const setChoices = value => ctx.engine("setting", { key: "npcChoices", value });

    const lent = [];
    const lend = async (token, uuid) => {
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      setPath(itemData, "flags.dnd5e.sourceId", uuid);
      const r = await ctx.call("upsert-actor-item", { actorId: token.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      lent.push({ actorId: token.actorId, id: r.id });
      return r.id;
    };
    // Two rows below the Cible's home: nothing to the east to stop a push.
    const T0 = { x: homes.get(target.id).pos.x, y: homes.get(target.id).pos.y + (2 * grid) };
    const place = async (author, gap=1) => {
      await ctx.call("move-token", { tokenId: target.id, x: T0.x, y: T0.y, elevation: 0 });
      await ctx.call("move-token", { tokenId: author.id, x: T0.x - (gap * grid), y: T0.y, elevation: 0 });
      await pause(700);
    };
    const remettre = async () => {
      for ( const t of [caster, target, hero] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
      }
      await ctx.removeStatusEffects(target, "prone"); await ctx.call("set-status", { tokenId: target.id, statusId: "prone", active: false }).catch(() => {});
      await ctx.removeEffectsNamed(target, /Knocked Down|Renvers/i);
      await ctx.setHp(target, 999).catch(() => {});
    };
    ctx.restore(remettre);
    ctx.restore(async () => {
      for ( const i of lent.splice(0) ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: i.actorId, itemId: i.id }).catch(() => {});
    });

    /** Plays `shoot` from `author` until it lands, answering the questions with `answers`; what the windows offered and how far the Cible moved. */
    const trial = async (author, answers, shoot, landed, wait, gap=1) => {
      for ( let n = 0; n < 20; n++ ) {
        await ctx.setHp(target, 999).catch(() => {});
        await place(author, gap);
        const { seen, result } = await watching(answers, async () => {
          const r = await shoot();
          if ( landed(r) ) await pause(wait ?? (answers.length && !answers.includes(null) ? 3500 : (TIMER + 4) * 1000));
          return r;
        });
        if ( landed(result) ) return { seen, moved: await squares(target, T0) };
      }
      return null;
    };
    const hit = r => r?.targets?.find(t => t.name === "Cible")?.hit === true;
    const failed = r => r?.targets?.find(t => t.name === "Cible")?.save?.success === false;
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await remettre();
      await pause(800);
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${name}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };

    // The Héros gets a player owner, absent from the table (the bench has no player online): a character whose player is away.
    await gm(`const actor = game.actors.get(args.a); const user = game.users.find(u => !u.isGM);
      if ( !user ) return false;
      const had = user.id in actor._source.ownership;
      globalThis.__pjjPnj = { user: user.id, had, level: actor._source.ownership[user.id] ?? null };
      await actor.update({ [\`ownership.\${user.id}\`]: 3 });
      return true;`, { a: hero.actorId });
    ctx.restore(() => gm(`const actor = game.actors.get(args.a); const was = globalThis.__pjjPnj;
      if ( !was ) return false;
      await actor.update(was.had ? { [\`ownership.\${was.user}\`]: was.level } : { [\`ownership.-=\${was.user}\`]: null });
      delete globalThis.__pjjPnj;
      return true;`, { a: hero.actorId }).catch(() => {}));
    // The author's player: the Lanceur has none, the Héros has one (or the question could not tell them apart).
    const owners = await gm(`const a = id => canvas.scene.tokens.get(id)?.actor?.hasPlayerOwner; return { caster: a(args.c), hero: a(args.h) };`, { c: caster.id, h: hero.id });
    ctx.expect(owners.caster === false, `the Lanceur is played by the GM, no player owns it (${owners.caster})`);
    ctx.expect(owners.hero === true, `the Héros is a player's character (${owners.hero})`);

    const warhammerId = await lend(caster, `${MM}.mmToughBoss00000.Item.iD5121TXziB6ZcSt`);
    const whirlId = await lend(caster, `${MM}.mmAirElemental00.Item.mmWhirlwind00000`);
    const attack = id => async () => {
      const u = await ctx.use({ tokenId: caster.id, itemId: id, activityType: "attack", targetTokenIds: [target.id], rollDamage: true });
      return ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    };
    const whirl = async () => {
      const u = await ctx.use({ tokenId: caster.id, itemId: whirlId, activityType: "save", targetTokenIds: [target.id], consume: false });
      return ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    };

    // 1. The monsters' own texts, read by the Core (MOV-166).
    await part("reading", async () => {
      const read = async (itemId, kinds) => gm(`const item = canvas.scene.tokens.get(args.t)?.actor?.items.get(args.i);
        const { monsterPushes } = await import("/modules/${MODULE_ID}/scripts/core/monsters/monster-text.mjs");
        return monsterPushes(item?.system?.description?.value ?? "", args.kinds).map(t => t.do[0]);`, { t: caster.id, i: itemId, kinds });
      const hammer = await read(warhammerId, { attack: true });
      ctx.expect(hammer.length === 1 && hammer[0].upTo === true && hammer[0].distance === 10, `Warhammer ("pushes the target up to 10 feet") is read as an up-to push: ${JSON.stringify(hammer)}`);
      const wind = await read(whirlId, { save: true });
      ctx.expect(wind.length === 1 && wind[0].upTo === true && wind[0].distance === 20, `Whirlwind ("is pushed up to 20 feet") is read as an up-to push: ${JSON.stringify(wind)}`);
    });

    // 2. Default: the GM's creature takes the full distance and no window opens.
    const whipId = await ctx.ensureItem(caster, THORN_WHIP);
    const whip = async () => {
      const u = await ctx.use({ tokenId: caster.id, itemId: whipId, activityType: "attack", targetTokenIds: [target.id] });
      return ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    };
    await part("default, Thorn Whip", async () => {
      const r = await trial(caster, [], whip, hit, 3500, 4);
      if ( !ctx.expect(!!r, "Thorn Whip: it lands (20 tries at most)") ) return;
      ctx.expect(r.seen.length === 0, `default: no window for a GM creature's Thorn Whip (${r.seen.length})`);
      ctx.expect(r.moved === 2, `default: the Cible is pulled the full 10 ft, ${r.moved} square(s) (expected 2)`);
    });
    await part("default, Warhammer", async () => {
      const r = await trial(caster, [], attack(warhammerId), hit, 3500);
      if ( !ctx.expect(!!r, "Warhammer: it lands (20 tries at most)") ) return;
      ctx.expect(r.seen.length === 0, `default: no window for a GM creature (${r.seen.length})`);
      ctx.expect(r.moved === 2, `default: the Cible is pushed the full 10 ft, ${r.moved} square(s) (expected 2)`);
    });
    await part("default, Whirlwind", async () => {
      const r = await trial(caster, [], whirl, failed, 3500);
      if ( !ctx.expect(!!r, "Whirlwind: the Cible fails the save (20 tries at most)") ) return;
      ctx.expect(r.seen.length === 0, `default: no window for the Whirlwind (${r.seen.length})`);
      ctx.expect(r.moved === 4, `default: the Cible is pushed the full 20 ft, ${r.moved} square(s) (expected 4)`);
    });

    // 3. Ask the GM: the window of §401 for a creature the GM plays.
    await part("ask, Warhammer", async () => {
      if ( !ctx.expect(hasSetting, "npcChoices can be set to ask") ) return;
      await setChoices("ask");
      const check = (name, r, answered, expected) => {
        if ( !ctx.expect(!!r, `ask ${name}: it lands (20 tries at most)`) ) return;
        ctx.expect(r.seen.length === 1, `ask ${name}: one window for the GM (${r.seen.length})`);
        const offered = r.seen[0]?.labels ?? [];
        ctx.expect(offered.length === 3 && offered[0] === "10 ft" && offered[1] === "5 ft" && NONE.test(offered[2]), `ask ${name}: the window offers 10 ft, 5 ft, "Don't move it" (${offered.join(" | ")})`);
        ctx.expect((r.seen[0]?.answered ?? null) === answered, `ask ${name}: answered ${answered ?? "nothing (timer)"} (${r.seen[0]?.answered ?? "no answer"})`);
        ctx.expect(r.moved === expected, `ask ${name}: the Cible moved ${r.moved} square(s) (expected ${expected})`);
      };
      check("full distance", await trial(caster, [/^10 ft/], attack(warhammerId), hit), "10 ft", 2);
      check("shorter", await trial(caster, [/^5 ft/], attack(warhammerId), hit), "5 ft", 1);
      check("don't move it", await trial(caster, [NONE], attack(warhammerId), hit), "Don't move it", 0);
      check("timer", await trial(caster, [null], attack(warhammerId), hit), null, 2);
    });
    await part("ask, Thorn Whip", async () => {
      if ( !ctx.expect(hasSetting, "npcChoices can be set to ask") ) return;
      await setChoices("ask");
      const r = await trial(caster, [/^5 ft/], whip, hit, undefined, 4);
      if ( !ctx.expect(!!r, "ask Thorn Whip: it lands (20 tries at most)") ) return;
      ctx.expect(r.seen.length === 1 && r.seen[0].labels[0] === "10 ft", `ask Thorn Whip: one window for the GM, the longest choice is 10 ft (${r.seen.length} / ${r.seen[0]?.labels?.[0]})`);
      ctx.expect(r.moved === 1, `ask Thorn Whip: answered 5 ft, the Cible moved ${r.moved} square(s) (expected 1)`);
    });
    await part("ask, Whirlwind", async () => {
      if ( !ctx.expect(hasSetting, "npcChoices can be set to ask") ) return;
      await setChoices("ask");
      const r = await trial(caster, [/^5 ft/], whirl, failed);
      if ( !ctx.expect(!!r, "ask Whirlwind: the Cible fails the save (20 tries at most)") ) return;
      ctx.expect(r.seen.length === 1 && r.seen[0].labels[0] === "20 ft", `ask Whirlwind: one window, the longest choice is 20 ft (${r.seen.length} / ${r.seen[0]?.labels?.[0]})`);
      ctx.expect(r.moved === 1, `ask Whirlwind: answered 5 ft, the Cible moved ${r.moved} square(s) (expected 1)`);
    });

    // 4. A player's character asks under both values.
    await part("player's character", async () => {
      const shield = await ctx.ensureItem(hero, SHIELD, { ready: true });
      const bash = async () => {
        const u = await ctx.use({ tokenId: hero.id, itemId: shield, activityType: "attack", targetTokenIds: [target.id], usageConfig: { [MODULE_ID]: { confirmed: true } } });
        return ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      };
      for ( const value of (hasSetting ? ["max", "ask"] : ["default"]) ) {
        if ( hasSetting ) await setChoices(value);
        const r = await trial(hero, [/^5 ft/], bash, hit);
        if ( !ctx.expect(!!r, `Héros, ${value}: the shield bash lands (20 tries at most)`) ) continue;
        ctx.expect(r.seen.length === 1, `Héros, ${value}: the player's character still gets its window (${r.seen.length})`);
        ctx.expect(r.moved === 1, `Héros, ${value}: answered 5 ft, the Cible moved ${r.moved} square(s) (expected 1)`);
      }
    });
  }
};
