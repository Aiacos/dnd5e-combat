/**
 * A piloted object (Spiritual Weapon) sent through a portal and back during its caster's turn: the copy the core creates on each scene is not
 * a new cast, so it brings no free command, and the command already paid stays as it was. « Arène de test », in combat: Clerc 20, Zombi 10.
 *  1. The turn of the cast: a free use is offered (witness).
 *  2. The next round, nothing commanded yet: through the portal and back, no command appears; the attack costs the Bonus Action.
 *  3. The round after: a move pays the Bonus Action; through the portal and back, the command keeps its move; the attack is free.
 *  4. The GM makes the weapon its actor's default token (« Assign Token », written as the core's button does): its marks leave the
 *     prototype. Were they there from before, « without DAS » and « ridden » with them: the next cast still offers its free use.
 * Restored: the weapon's prototype token, the fight, the Zombi's Hit Points, concentration, the temporary scene, the summoned token, the lent spell.
 */
import { TELEPORT } from "../lib/summon-cast.mjs";

const SPELL = "Compendium.dnd-players-handbook.spells.Item.phbsplSpiritualW";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "a piloted object through a portal during its caster's turn: no free command, the paid one is kept",

  async run(ctx) {
    const { tokens, sceneId: arena } = await ctx.scene();
    if ( !["Clerc", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Clerc and Zombi required: not applicable"); return; }
    await ctx.closeWindowsAfter();
    const [cleric, zombi] = await Promise.all(["Clerc", "Zombi"].map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const grid = await ctx.gridSize();
    const z = await ctx.position(zombi);
    const hp = await ctx.hp(zombi);
    const there = new Set(tokens.map(t => t.id));
    const level = await ctx.engine("setting", { key: "automationLevel", value: "full" });
    let other = null;
    ctx.restore(async () => {
      await ctx.endCombat();
      await gm(`const a = canvas.scene.tokens.get(args.id).actor; if ( a.concentration?.effects?.size ) await a.endConcentration(); return true;`, { id: cleric.id }).catch(() => {});
      await pause(1200);
      if ( other ) await gm(`await game.scenes.get(args.id)?.delete(); return true;`, { id: other }).catch(() => {});
      for ( const t of await ctx.liveTokens() ) if ( !there.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      await ctx.setHp(zombi, hp);
      await ctx.engine("setting", { key: "automationLevel", value: level.before });
    });
    await ctx.setHp(zombi, 300);

    const spell = await ctx.ensureItem(cleric, SPELL);
    await ctx.startCombat([cleric, zombi]);
    const s = await ctx.combat();
    const list = (s.combat ?? s.combats?.[0] ?? s).combatants;
    for ( const [t, value] of [[cleric, 20], [zombi, 10]] ) await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: list.find(x => x.tokenId === t.id).id, value });
    /** The Clerc's turn of a new round. */
    const turn = async () => {
      await gm(`const c = game.combats.get(args.combat); const at = c.turns.findIndex(x => x.tokenId === args.id);
        await c.update({ round: c.round + 1, turn: at }); return true;`, { combat: ctx.ownCombat, id: cleric.id });
      await pause(2000);
    };
    /** The Bonus Action left, and the weapon's command as written. */
    const state = id => gm(`const c = game.combats.get(args.combat), cb = c.combatants.find(x => x.tokenId === args.caster);
      const command = cb.getFlag("dnd5e-combat", "commands")?.[args.id] ?? null;
      return { bonus: cb.getFlag("dnd5e-combat", "turn")?.bonus ?? null, command };`, { combat: ctx.ownCombat, caster: cleric.id, id });
    const attack = async id => {
      const item = await gm(`return canvas.scene.tokens.get(args.id)?.actor.items.find(i => i.system.activities?.some(a => a.type === "attack"))?.id ?? null;`, { id });
      await ctx.use({ tokenId: id, itemId: item, activityType: "attack", targetTokenIds: [zombi.id] });
      await pause(3000);
    };
    /** Through the portal and back, next to the Zombi: the weapon's id there. */
    const portal = async id => {
      const gone = await gm(TELEPORT, { from: arena, to: other, ids: [id], x: 400, y: 400, size: 600 });
      await pause(1500);
      const back = await gm(TELEPORT, { from: other, to: arena, ids: [gone[id]], x: z.x + grid, y: z.y, size: grid });
      await pause(2000);
      return back[gone[id]];
    };

    // 1. The cast.
    await turn();
    const placed = await ctx.engine("summonAt", { tokenId: cleric.id, itemId: spell, x: z.x + grid, y: z.y });
    await pause(3000);
    let weapon = placed?.tokens?.[0]?.id ?? null;
    if ( !ctx.expect(!!weapon, `the weapon is placed (${weapon})`) ) return;
    let now = await state(weapon);
    ctx.expect(now.command?.paid && !now.command.used && now.command.turn, `1. the cast offers one use (${JSON.stringify(now)})`);
    const cast = JSON.stringify(now.command);
    other = await gm(`return (await Scene.create({ name: "DAS test - other scene", width: 2000, height: 2000, grid: { size: 100 } })).id;`);
    await pause(1000);

    // 2. Nothing commanded.
    await turn();
    weapon = await portal(weapon);
    now = await state(weapon);
    ctx.expect((JSON.stringify(now.command) === cast) && (now.bonus === 1), `2. through the portal and back: no command offered, the Bonus Action is there (${JSON.stringify(now)})`);
    await attack(weapon);
    now = await state(weapon);
    ctx.expect((now.bonus === 0) && (now.command?.used === 1), `2. the attack costs the Bonus Action (${JSON.stringify(now)})`);

    // 3. A move paid first.
    await turn();
    await ctx.engine("move", { tokenId: weapon, point: { x: z.x + (1.5 * grid), y: z.y + (1.5 * grid) } });
    await pause(2000);
    const paid = await state(weapon);
    if ( !ctx.expect((paid.bonus === 0) && paid.command?.move && !paid.command.used, `3. a move costs the Bonus Action (${JSON.stringify(paid)})`) ) return;
    weapon = await portal(weapon);
    now = await state(weapon);
    ctx.expect(JSON.stringify(now.command) === JSON.stringify(paid.command), `3. through the portal and back: the command keeps its move (${JSON.stringify(now)})`);
    await attack(weapon);
    now = await state(weapon);
    ctx.expect((now.bonus === 0) && (now.command?.used === 1), `3. the attack belongs to the command already paid (${JSON.stringify(now)})`);

    // 4. The prototype.
    const proto = await gm(`const token = canvas.scene.tokens.get(args.id), actor = token.baseActor, before = actor.prototypeToken.toObject();
      const copy = Object.assign(token.toObject(), { tokenId: null, x: null, y: null });
      await actor.update({ prototypeToken: copy }, { diff: false, recursive: false, noHook: true });
      await new Promise(resolve => setTimeout(resolve, 1500));
      const marks = { ...(actor.prototypeToken.flags["dnd5e-combat"] ?? {}) };
      const id = "dnd5e-combat", forced = { ...copy.flags[id], vanilla: true, ridden: "nobody" };
      actor.updateSource({ prototypeToken: { flags: { [id]: forced } } });   // on this page only: a write would be cleaned
      return { actor: actor.id, before, marks, forced: actor.prototypeToken.flags[id]?.object === true && actor.prototypeToken.flags[id]?.vanilla === true };`, { id: weapon });
    ctx.restore(() => gm(`await game.actors.get(args.actor).update({ prototypeToken: args.before }, { recursive: false, diff: false }); return true;`, proto));
    ctx.expect(!Object.keys(proto.marks).length, `4. assigned to its actor: no mark in the prototype (${JSON.stringify(proto.marks)})`);
    if ( !ctx.expect(proto.forced, "4. a prototype that had them from before (witness)") ) return;
    await gm(`await canvas.scene.tokens.get(args.caster).actor.endConcentration(); return true;`, { caster: cleric.id });
    await pause(2000);
    await turn();
    const again = await ctx.engine("summonAt", { tokenId: cleric.id, itemId: spell, x: z.x + grid, y: z.y });
    await pause(3000);
    weapon = again?.tokens?.[0]?.id ?? null;
    now = await state(weapon);
    const kept = await gm(`return Object.keys(canvas.scene.tokens.get(args.id)?.flags["dnd5e-combat"] ?? {});`, { id: weapon });
    ctx.expect(!!weapon && now.command?.paid && !now.command.used && !kept.includes("ridden"), `4. cast again: one use is offered (${JSON.stringify(now)}, ${kept.join(", ")})`);
  }
};
