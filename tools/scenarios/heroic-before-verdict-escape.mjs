/**
 * ROL-190 (Core#512, second part): the checks that free a creature, get out of a swallower, and hide under the "BG3" rules wait for the
 * Heroic Inspiration window, and are judged on the die that is kept. First part: `heroic-before-verdict`.
 * « Arène de test » (RESTORED_KEEP); the player « claude player » owns the Magicien. In each part the window stays open for 2 s.
 *  1. FREE — Ensnaring Strike on the Bandit, the Magicien in contact frees it: a. a 2 rerolled into a 20 frees; b. the 2 is kept, the Bandit
 *     stays ensnared; c. the GM's page rolls, the player is asked: same thing; d. nobody answers (window of 5 s): the 2 is kept, at the end.
 *  2. SWALLOWED — the Gelatinous Cube's Engulf, lent to the Zombi, holds the Magicien: a. a 2 rerolled into a 20, out; b. a 20 rerolled
 *     into a 2, still inside (the new roll must be used).
 *  3. BG3 HIDE — in the dark, the hidden Magicien enters the Zombi's view, the GM's page rolls: a. a 2 rerolled into a 20, unseen; b. the
 *     2 is kept, the Zombi suspects something; c. nobody answers (5 s): the 2 is kept; d. without Heroic Inspiration, judged at once.
 * Put back: effects, items, Inspiration, settings, positions, rotation, region.
 */
import { RESTORED_KEEP } from "../lib/stages.mjs";
import { ENGINE, heroicStage, pause, show } from "../lib/heroic-watch.mjs";

const ENSNARING = "Compendium.dnd-players-handbook.spells.Item.phbsplEnsnaringS";
const ENSNARED = "tFGMG3cjQTEeAhv2";
const CUBE = "Compendium.dnd-monster-manual.actors.Actor.mmGelatinousCube";

/** On the client that acts: the check launched, not awaited (its verdict is read in the log). */
const FREE = `${ENGINE}
  const { endFor, endingsOn } = await engine("runtime/effects/action-end.mjs");
  const [token, target] = [args.token, args.target].map(id => canvas.scene.tokens.get(id));
  const ending = endingsOn(target).find(e => e.check);
  if ( !ending ) return { error: "nothing to free" };
  endFor(token, target, ending).catch(err => console.error(err));
  return { dc: ending.check.dc };`;
const ESCAPE = `${ENGINE}
  const { escapeSwallow } = await engine("runtime/monsters/swallow.mjs");
  escapeSwallow(canvas.scene.tokens.get(args.token).actor).catch(err => console.error(err));
  return {};`;

export default {
  name: "Heroic Inspiration before the verdict: freeing a creature, getting out of a swallower, hiding under the BG3 rules",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    const need = ["Magicien", "Paladin", "Bandit", "Zombi"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    await ctx.stage(RESTORED_KEEP);
    const [mage, paladin, bandit, zombi] = await Promise.all(need.map(n => ctx.token(n)));
    const grid = await ctx.gridSize();
    const { gm, player, set, inspired, inspire, play, expectVerdict, part } = await heroicStage(ctx, { settings: [["stealthRules", "2024"]] });
    const who = await player(`return { gm: game.user.isGM, owner: !!game.actors.get(args.actor)?.isOwner };`, { actor: mage.actorId });
    if ( !ctx.expect(!who.gm && who.owner, `a player client that owns the Magicien (${show(who)})`) ) return;
    const was = await inspired(mage.actorId);
    ctx.restore(() => inspire(mage.actorId, was));
    const place = async (token, x, y) => { await ctx.call("move-token", { tokenId: token.id, x, y, elevation: 0 }); await pause(700); };
    const drop = (token, id) => gm(`await canvas.scene.tokens.get(args.token).actor.effects.get(args.id)?.delete(); return true;`, { token: token.id, id });
    const has = (token, id) => gm(`return canvas.scene.tokens.get(args.token).actor.effects.has(args.id);`, { token: token.id, id });

    // --- 1. Free ---
    const b = await ctx.position(bandit);
    const others = (await ctx.call("list-scene-objects", { types: ["Token"] })).objects.Token.filter(t => t.id !== mage.id);
    const taken = (x, y) => others.some(t => (x < t.x + ((t.width ?? 1) * grid)) && (x + grid > t.x) && (y < t.y + ((t.height ?? 1) * grid)) && (y + grid > t.y));
    const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, j]) => [b.x + (i * grid), b.y + (j * grid)]).find(([x, y]) => !taken(x, y));
    const home = await ctx.position(mage);
    ctx.restore(() => place(mage, home.x, home.y));
    await place(mage, ...beside);
    const ensnaring = await ctx.ensureItem(paladin, ENSNARING);
    const free = async (label, { on=player, faces, answer, frees, seconds=20 }) => {
      await set("combatWindowSeconds", seconds);
      await inspire(mage.actorId, true);
      const { effectId } = await ctx.engine("placeItemEffect", { tokenId: bandit.id, casterId: paladin.id, itemId: ensnaring, effectId: ENSNARED });
      await pause(800);
      const r = await play({ pattern: "frees|fails to free", faces, answer, rolls: on, judges: on,
        start: async () => { const s = await on(FREE, { token: mage.id, target: bandit.id }); if ( s?.error ) throw new Error(s.error); } });
      expectVerdict(label, r, { verdict: frees ? / frees / : / fails to free /, unanswered: answer ? null : seconds });
      await pause(1000);
      ctx.expect((await has(bandit, effectId)) === !frees, `${label}: the Bandit is ${frees ? "free" : "still ensnared"}`);
      ctx.expect((await inspired(mage.actorId)) === (answer !== "pick1"), `${label}: Inspiration ${answer === "pick1" ? "spent" : "kept"}`);
      await drop(bandit, effectId);
    };
    await part("1a. free, 2 rerolled into 20", l => free(l, { faces: [2, 20], answer: "pick1", frees: true }));
    await part("1b. free, 2 kept", l => free(l, { faces: [2], answer: "pick0", frees: false }));
    await part("1c. free, rolled on the GM's page, 2 rerolled into 20", l => free(l, { on: gm, faces: [2, 20], answer: "pick1", frees: true }));
    await part("1d. free, nobody answers", l => free(l, { faces: [2], answer: null, frees: false, seconds: 5 }));

    // --- 2. Out of a swallower ---
    await part("2. swallowed", async () => {
      const { data: cube } = await ctx.call("get-compendium-entry", { uuid: CUBE });
      const { _id, folder, ownership, _stats, ...itemData } = cube.items.find(i => i.system?.identifier === "engulf");
      const made = await gm(`const [i] = await canvas.scene.tokens.get(args.token).actor.createEmbeddedDocuments("Item", [args.data]);
        return { id: i.id, effects: i.effects.map(e => ({ id: e.id, name: e.name, statuses: [...e.statuses] })) };`, { token: zombi.id, data: itemData });
      ctx.restore(() => gm(`await canvas.scene.tokens.get(args.token).actor.items.get(args.id)?.delete(); return true;`, { token: zombi.id, id: made.id }));
      const swallowed = made.effects.find(e => e.statuses.includes("restrained")) ?? made.effects[0];
      const hold = async () => { const { effectId } = await ctx.engine("placeItemEffect", { tokenId: mage.id, casterId: zombi.id, itemId: made.id, effectId: swallowed.id }); await pause(1500); return effectId; };
      const escape = async (label, { faces, answer, out }) => {
        await set("combatWindowSeconds", 20);
        await inspire(mage.actorId, true);
        const effectId = await hold();
        ctx.restore(() => drop(mage, effectId));
        if ( !ctx.expect(await has(mage, effectId), `${label}: the Magicien is engulfed (${show(made.effects)})`) ) return;
        const r = await play({ pattern: "escapes from|doesn't escape from", faces, answer, rolls: player, judges: player, start: () => player(ESCAPE, { token: mage.id }) });
        expectVerdict(label, r, { verdict: out ? / escapes from / : / doesn't escape from / });
        await pause(1500);
        ctx.expect((await has(mage, effectId)) === !out, `${label}: the Magicien is ${out ? "out" : "still inside"}`);
        await drop(mage, effectId);
        await pause(1000);
      };
      await part("2a. swallowed, 2 rerolled into 20", l => escape(l, { faces: [2, 20], answer: "pick1", out: true }));
      await part("2b. swallowed, 20 rerolled into 2", l => escape(l, { faces: [20, 2], answer: "pick1", out: false }));
    });

    // --- 3. BG3 Hide ---
    await part("3. BG3 Hide", async () => {
      for ( const t of tokens.filter(t => !["Zombi", "Magicien"].includes(t.name)) ) {
        const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
        if ( data.hidden ) continue;
        await ctx.call("update-scene-object", { type: "Token", objectId: t.id, data: { hidden: true } });
        ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: t.id, data: { hidden: false } }));
      }
      const { before } = await set("visionCones", true);
      ctx.restore(() => set("visionCones", before));
      await set("stealthRules", "bg3");
      const { data: z } = await ctx.call("get-scene-object", { type: "Token", objectId: zombi.id });
      ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: zombi.id, data: { rotation: z.rotation ?? 0 } }));
      await ctx.call("update-scene-object", { type: "Token", objectId: zombi.id, data: { rotation: 0 } });
      const region = await ctx.call("create-region", { sceneId, name: "Darkness (test)", color: "#000000",
        shapes: [{ type: "rectangle", x: z.x - (grid * 3), y: z.y - (grid * 5), width: grid * 7, height: grid * 11 }],
        behaviors: [{ type: "adjustDarknessLevel", name: "Darkness", system: { mode: 0, modifier: 1 } }] });
      ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: region?.id ?? region?.regionId ?? region?.region?.id }).catch(() => {}));
      await pause(1000);
      const stealth = (op, extra={}) => ctx.engine("stealth", { op, tokenId: mage.id, ...extra });
      ctx.restore(() => stealth("set", { on: false }));
      const enter = async (label, { faces, answer, unseen, seconds=20, inspiration=true }) => {
        await set("combatWindowSeconds", seconds);
        await inspire(mage.actorId, inspiration);
        await stealth("set", { on: false });
        await place(mage, z.x, z.y - (grid * 3));
        await stealth("set", { on: true });
        await pause(800);
        const r = await play({ pattern: "stealth: .*(unseen|suspects|spots)", faces, answer, rolls: gm, judges: gm, start: () => place(mage, z.x, z.y + (grid * 3)) });
        const verdict = unseen ? /unseen/ : /suspects something/;
        if ( inspiration ) expectVerdict(label, r, { verdict, unanswered: answer ? null : seconds });
        else ctx.expect(!r.window && (r.lines.length === 1) && verdict.test(r.lines[0].text), `${label}: no window, judged at once (${show(r.lines)})`);
        const s = await stealth("state");
        ctx.expect(s.hidden && ((s.views?.Zombi?.fails ?? 0) === (unseen ? 0 : 1)), `${label}: ${unseen ? "no" : "one"} failed test against the Zombi (${show(s)})`);
      };
      await part("3a. BG3 Hide, 2 rerolled into 20", l => enter(l, { faces: [2, 20], answer: "pick1", unseen: true }));
      await part("3b. BG3 Hide, 2 kept", l => enter(l, { faces: [2], answer: "pick0", unseen: false }));
      await part("3c. BG3 Hide, nobody answers", l => enter(l, { faces: [2], answer: null, unseen: false, seconds: 5 }));
      await part("3d. BG3 Hide without Heroic Inspiration", l => enter(l, { faces: [2], unseen: false, inspiration: false }));
    });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
