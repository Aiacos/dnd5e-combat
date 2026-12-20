/**
 * Heroes of Faerun F8 lot C: the Domestic Wonder's Mechanical Determination (`fortitude: { breakers: ["lightning"] }`), « Arène des sorts ».
 *  - the content key the Core computes for the creature's ability (no identifier in the data) carries the rule;
 *  - 4 slashing at 3 Hit Points: a Constitution save at DC 9 (5 + 4); a rigged 20 passes: 1 Hit Point, the token stays;
 *  - the same blow with a rigged 1: the save fails, the token leaves the scene (the destruction waits for the save, then happens);
 *  - 4 lightning: no save at all, the creature is destroyed.
 * Restores: lent items, summoned tokens, combat, dice.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF_ITEM, pause, hasHeroes, unrig, combatWith } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

export default {
  name: "faerun F8 C — Domestic Wonder: Mechanical Determination (save at 0 HP, not against lightning)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur");
    const foe = await ctx.token("Cible");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 20000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    const startActors = new Set((await ctx.call("list-actors", {})).map(a => a.id));
    ctx.restore(async () => { for ( const a of await ctx.call("list-actors", {}) ) if ( !startActors.has(a.id) ) await ctx.call("trash-document", { documentType: "Actor", documentId: a.id }).catch(() => {}); });
    const tokensNow = async () => (await ctx.liveTokens()).map(t => t.id);

    const wonder = (await lend(ctx, lead, HOF_ITEM("hofDomesticWonde"))).itemId;
    const fight = await combatWith(ctx, [[lead, 20], [foe, 10]]);
    ctx.expect(await fight.turnOf(lead), "the Lanceur's turn");
    const home = await ctx.position(lead);
    const summon = async dx => {
      const r = await ctx.engine("summonAt", { tokenId: lead.id, itemId: wonder, x: home.x + dx * grid, y: home.y }).catch(err => ({ error: err.message }));
      await pause(3500);
      const made = r?.tokens?.[0] ?? null;
      if ( made ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Token", objectId: made.id }).catch(() => {}));
      return made;
    };
    const first = await summon(2);
    if ( !ctx.expect(!!first, "the Domestic Wonder is summoned") ) { await ctx.endCombat(); return; }

    // The key the Core computes for the creature's ability, and the rule it carries.
    const read = await script(`const a = canvas.scene.tokens.get(args.t).actor;
      const hit = a.items.map(i => ({ name: i.name, id: game.modules.get("dnd5e-combat").api.content.of(i)?.id ?? null,
        rule: game.modules.get("dnd5e-combat").api.content.of(i)?.entry?.fortitude ?? null })).filter(x => x.rule);
      return { hit, items: a.items.map(i => i.name) };`, { t: first.id });
    ctx.log(`creature items: ${JSON.stringify(read?.items)}; with the rule: ${JSON.stringify(read?.hit)}`);
    ctx.expect(read?.hit?.length === 1, `exactly one item of the creature carries the fortitude rule (${JSON.stringify(read?.hit)})`);

    const hit = async (token, hp, value, type, die) => {
      await script(`await canvas.scene.tokens.get(args.t).actor.update({ "system.attributes.hp.value": args.hp }); return true;`, { t: token.id, hp });
      await unrig(ctx);
      if ( die ) await ctx.engine("rigD20", { sequence: [die, die, die] });
      const since = await ctx.lastMessageId();
      await script(`await canvas.scene.tokens.get(args.t).actor.applyDamage([{ value: args.value, type: args.type }]); return true;`, { t: token.id, value, type });
      await pause(5000);
      const save = (await ctx.messagesSince(since)).find(m => m.flags?.["dnd5e-combat"]?.fortitude) ?? null;
      const hpNow = await script(`return canvas.scene.tokens.get(args.t)?.actor?.system.attributes.hp.value ?? null;`, { t: token.id });
      await unrig(ctx);
      return { save, hpNow, present: (await tokensNow()).includes(token.id) };
    };

    const pass = await hit(first, 3, 4, "slashing", 20);
    ctx.expect(!!pass.save, "4 slashing at 3 HP: the fortitude save is rolled");
    ctx.expect(pass.save?.flags?.["dnd5e-combat"]?.fortitude?.dc === 9, `DC 9 (${pass.save?.flags?.["dnd5e-combat"]?.fortitude?.dc})`);
    ctx.expect(pass.present && pass.hpNow === 1, `a 20 passes: the token stays at 1 HP (${pass.hpNow}, present ${pass.present})`);

    const fail = await hit(first, 3, 4, "slashing", 1);
    ctx.expect(!!fail.save, "the same blow again: the save is rolled");
    ctx.expect(!fail.present, "a 1 fails: the creature is destroyed, its token leaves the scene");

    const second = await summon(3);
    if ( ctx.expect(!!second, "a second Domestic Wonder is summoned") ) {
      const light = await hit(second, 3, 4, "lightning", 20);
      ctx.expect(!light.save, "4 lightning: no save is rolled");
      ctx.expect(!light.present, "4 lightning: destroyed at once");
    }
    await ctx.endCombat();
  }
};
