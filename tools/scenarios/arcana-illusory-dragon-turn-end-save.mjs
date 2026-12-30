/**
 * Core#513: the save a creature Frightened by a piloted summon repeats at the end of its own turn is not a command of the summon: it was
 * refused (not the caster's turn, no Bonus Action left) and charged to the caster. Illusory Dragon, Frightening Appearance, the repeated
 * save `uHbXQIQ6l4JUTDTr`. Contrary: the breath, a real command, still costs the Bonus Action and is still refused off turn. GM and
 * player clients. Arène de test: Magicien, Zombi, Guerrier. `ACTIVER=dnd-arcana-unleashed`.
 */
import { aun, available } from "../lib/arcana.mjs";
import { setUp, pause, playerReady, MODULE_ID } from "../lib/aiacos-review.mjs";

export default {
  name: "piloted summon: the save repeated at the end of the target's turn is not a command (Core#513)",
  players: true,

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactive: not applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const k = await setUp(ctx, ["Magicien", "Zombi", "Guerrier"]);
    if ( !k ) return;
    const [mage, zombi, fighter] = k.tokens;
    const spell = await k.lend(mage, aun("spells", "aunIllusoryDralw"), { system: { method: "atwill" } });
    const verdict = await ctx.engine("identify", { tokenId: mage.id });
    ctx.expect((verdict ?? []).find(r => r.id === spell)?.identifier === "au-illusory-dragon", "the spell of the module is pinned to au-illusory-dragon");
    const rect = await k.gm(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const at = (c, r) => ({ x: rect.x + (c * k.grid), y: rect.y + (r * k.grid) });
    await k.put(mage, at(14, 24).x, at(14, 24).y); await k.put(zombi, at(20, 24).x, at(20, 24).y); await k.put(fighter, at(12, 27).x, at(12, 27).y);
    await ctx.setHp(zombi, 300);
    if ( !ctx.expect(await k.fight([mage, zombi, fighter]), "the Magicien's turn") ) return;
    const bonus = async () => (await k.budget(mage))?.bonus ?? null;
    const cast = async p => {
      const s = await ctx.engine("summonAt", { tokenId: mage.id, itemId: spell, x: p.x, y: p.y });
      await pause(2500);
      return s?.tokens?.[0] ?? null;
    };
    const itemsOf = d => k.gm(`const a = canvas.scene.tokens.get(args.id).actor; const of = i => a.items.find(x => x.system.identifier === i);
      return { breath: of("exhale-blast-of-energy")?.id, fear: of("frightening-appearance")?.id };`, { id: d.id });
    const fear = (d, items) => k.use(d, items.fear, "PIe36SXfuAauEt2d", [zombi]);
    const breath = async (d, items) => k.use(d, items.breath, "NJewK5aw8Ir1gymS", [], { area: { shape: "rectangle", ...(await ctx.box(zombi)) } });

    const d = await cast(at(16, 18));
    if ( !ctx.expect(!!d, `the dragon is placed (${d?.name ?? "nothing"})`) ) return;
    const items = await itemsOf(d);
    await k.rig(1);
    await fear(d, items);
    ctx.expect((await k.statuses(zombi)).includes("frightened"), "the Zombi, save failed, is Frightened");
    await k.rig(1);
    await breath(d, items);
    ctx.expect((await bonus()) === 0, `contrary, the breath is a command: the Bonus Action is spent (${await bonus()} left)`);
    if ( !ctx.expect(await k.turnOf(zombi), "the Zombi's turn") ) return;
    const issuesOf = (item, activity, type) => ctx.engine("issues", { tokenId: d.id, itemId: item, activityId: activity, activityType: type }).catch(e => [e.message]);
    const again = await issuesOf(items.fear, "uHbXQIQ6l4JUTDTr", "save");
    ctx.expect(!again.length, `the save repeated at the end of the Zombi's turn: nothing refused (${again.join(" | ") || "no issue"})`);
    const off = await issuesOf(items.breath, "NJewK5aw8Ir1gymS", "save");
    ctx.expect(off.length > 0, `contrary, the breath off the caster's turn: still refused (${off.join(" | ") || "no issue"})`);

    // Made by hand, it costs the caster nothing: no command opened or charged, nothing noted as spent on its card.
    const commands = () => k.gm(`return JSON.stringify(game.combats.map(c => c.combatants.find(x => x.tokenId === args.t)?.getFlag("${MODULE_ID}", "commands") ?? null));`, { t: mage.id });
    const before = await commands(), since = await ctx.lastMessageId();
    await k.rig(20);
    await k.use(d, items.fear, "uHbXQIQ6l4JUTDTr", [zombi]);
    const spent = (await ctx.messagesSince(since)).filter(m => m.type === "usage");
    const noted = await k.gm(`return args.ids.map(id => game.messages.get(id)?.getFlag("${MODULE_ID}", "spent") ?? null).filter(Boolean).length;`, { ids: spent.map(m => m.id) });
    ctx.expect((spent.length === 1) && (noted === 0) && ((await commands()) === before), `the save made by hand costs the caster nothing (${spent.length} card, ${noted} noted as spent)`);

    // The player who commands the dragon: same verdicts on their client.
    if ( await playerReady(ctx, k.sceneId, mage) ) {
      const seen = await ctx.asPlayer(`const a = canvas.tokens.get(args.d).actor, api = game.modules.get("${MODULE_ID}").api.ui;
        const of = (i, id) => api.issues(a.items.get(i).system.activities.get(id));
        return { owner: a.isOwner, save: of(args.fear, "uHbXQIQ6l4JUTDTr"), breath: of(args.breath, "NJewK5aw8Ir1gymS") };`, { d: d.id, fear: items.fear, breath: items.breath });
      ctx.expect(!seen.save.length && (seen.breath.length > 0), `player's client: the save not refused, the breath refused (owner ${seen.owner}, save: ${seen.save.join(" | ") || "no issue"}, breath: ${seen.breath.join(" | ") || "no issue"})`);
    }

    // Contrary, on the caster's next turn: a real command still costs what it did.
    if ( ctx.expect(await k.turnOf(mage), "the Magicien's next turn") ) {
      await k.rig(1);
      await breath(d, items);
      ctx.expect((await bonus()) === 0, `contrary, next turn: the breath costs the Bonus Action again (${await bonus()} left)`);
    }
    await k.noErrors();
  }
};
