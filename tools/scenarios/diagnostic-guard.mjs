/**
 * §729: the world diagnostic's before/after guard. Faulty repairs played on purpose (`diagnosticGuardTrial`, fake tasks after the real
 * ones of the same pass) on a levelled character, an unlinked token and a world item:
 *  - a class emptied like issue #456 (deleted, created again at level 1 without its choices);
 *  - an item deleted; a quantity lost; a repair that deletes an item then throws halfway;
 *  - on the token: one of its own items deleted; on the world item: the item itself deleted, then its quantity lost;
 *  - a sheet the guard cannot read before its task (the token: the task must not run), and one it cannot read after (the
 *    character, Fire Bolt deleted: put back); both come first, and the rest of the pass is still played and reported.
 * Each time: the root comes back as it was just before that task (every field the no-loss snapshot reads), the task is reported failed
 * with the loss in plain words, and the real repairs of the pass (Midi cleaning, the missing enchantment rebuilt) are kept.
 * On a Core without the guard (7d11bef5) every fault stays; on bdeb80e7 the unreadable sheet stops the whole pass. Actors, token, scene, world item, folder and backups are removed.
 */
import { BUILD, SNAPSHOT, STATE, CONTENT, BUILD_FIELDS } from "./diagnostic-no-loss.mjs";

const MODULE_ID = "dnd5e-combat";

// An NPC with an unlinked token on a scene made for the test, and a world item in a folder, shared with the players.
const OTHERS = `
const scene = await Scene.implementation.create({ name: "DAS diagnostic guard (test)", width: 1000, height: 1000, active: false });
const npc = await Actor.implementation.create({ name: "DAS guard token (test)", type: "npc", prototypeToken: { actorLink: false },
  flags: { "${MODULE_ID}": { scenario: "diagnostic-guard" } } });
const [token] = await scene.createEmbeddedDocuments("Token", [{ ...(await npc.getTokenDocument()).toObject(), x: 100, y: 100 }]);
const [own] = await token.actor.createEmbeddedDocuments("Item", [{ name: "Guard rations", type: "consumable", system: { quantity: 7 } }]);
const folder = await Folder.implementation.create({ name: "DAS guard (test)", type: "Item" });
const world = await Item.implementation.create({ name: "DAS guard world item (test)", type: "loot", folder: folder.id,
  ownership: { default: 2 }, system: { quantity: 9 } });
return { sceneId: scene.id, npcId: npc.id, tokenUuid: token.uuid, ownId: own.id, worldId: world.id, worldUuid: world.uuid, folderId: folder.id };`;

const READ_OTHERS = `
const token = fromUuidSync(args.tokenUuid);
const world = game.items.get(args.worldId);
return { tokenItems: token?.actor?.items.map(i => [i.id, i.system.quantity]) ?? null,
  world: world ? { quantity: world.system.quantity, folder: world.folder?.id ?? null, ownership: world.ownership.default } : null };`;

const CLEAN = `
if ( args.worldId ) await game.items.get(args.worldId)?.delete();
if ( args.folderId ) await game.folders.get(args.folderId)?.delete();
if ( args.sceneId ) await game.scenes.get(args.sceneId)?.delete();
if ( args.npcId ) await game.actors.get(args.npcId)?.delete();
return true;`;

export default {
  name: "diagnostic-guard — a faulty repair that loses what it did not announce is put back, reported, and the rest of the pass kept",
  covers: ["module/scripts/runtime/diagnostic/", "module/scripts/core/diagnostic/"],

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 300000 });
    const script = async (code, args) => { const r = await ctx.call("run-script", { code, args, waitMs: 30000 }); return r?.result ?? r; };
    const actors = [], backups = [], others = {};
    const hadPack = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => [])) ?? "").includes("world.das-backups");
    ctx.restore(() => api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors }));
    ctx.restore(() => script(CLEAN, others));

    const hero = await script(BUILD, { name: "DAS guard hero (test)", scenario: "diagnostic-guard" });
    if ( hero?.actorId ) actors.push(hero.actorId);
    if ( !ctx.expect(!!hero?.actorId, `levelled character built (${hero?.error ?? "ok"})`) ) return;
    Object.assign(others, await script(OTHERS, {}));
    if ( !ctx.expect(!!others.tokenUuid && !!others.worldId, "unlinked token and world item made") ) return;
    const root = `Actor.${hero.actorId}`;
    const before = await script(SNAPSHOT, { actorId: hero.actorId });
    const othersBefore = await script(READ_OTHERS, others);

    // One pass: the real repairs of the sheet first (Midi traces, the missing enchantment), then the faults.
    // The two unreadable sheets come first: the faults after them must still be played and reported.
    const faults = [
      { uuid: others.tokenUuid, fault: "quantity", itemId: others.ownId, unreadable: "before" },
      { uuid: root, fault: "unreadable-after", itemId: hero.boltId },
      { uuid: root, fault: "empty-class" },
      { uuid: root, fault: "delete-item", itemId: hero.swordId },
      { uuid: root, fault: "quantity", itemId: hero.ammoId },
      { uuid: root, fault: "throw-halfway", itemId: hero.ropeId },
      { uuid: others.tokenUuid, fault: "delete-item", itemId: others.ownId },
      { uuid: others.worldUuid, fault: "delete-item" },
      { uuid: others.worldUuid, fault: "quantity" }
    ];
    const trial = await api("diagnosticGuardTrial", { faults, checks: ["clean-midi", "item-effects"], roots: [root] });
    if ( trial.backup?.uuid ) backups.push(trial.backup.uuid);
    for ( const r of trial.results ) ctx.log(`${r.ok ? "ok" : "FAILED"} [${r.check}] ${r.line}`);
    // The guard reports on the console what it put back: read here, so that only those are allowed.
    const logged = JSON.stringify((await ctx.clientErrors()) ?? []);
    ctx.expect(!/TypeError|ReferenceError/.test(logged), "no script error on the console");

    const real = trial.results.filter(r => r.check !== "guard-trial");
    ctx.expect(real.length === 2 && real.every(r => r.ok && !r.guard), `the real repairs succeed, the guard silent (${real.map(r => r.check)})`);
    const fake = trial.results.filter(r => r.check === "guard-trial");
    ctx.expect(fake.length === faults.length, `the pass went to its end: ${fake.length} of ${faults.length} faulty repairs reported`);
    const expected = [/read before|lue avant/, /read after.*put back|relue après.*remise/, /level 5 → 1|niveau .* 5 → 1/, /Longsword|Épée longue/, /quantity .*17 → 1|quantité .*17 → 1/, /Rope|Corde/,
      /Guard rations/, /DAS guard world item/, /quantity 9 → 1|quantité .* 9 → 1/];
    fake.forEach((r, i) => {
      const restored = faults[i].unreadable ? null : true;   // unreadable before: nothing to put back, the task never ran
      ctx.expect(!r.ok && r.guard?.restored === restored, `fault « ${faults[i].fault} » on ${faults[i].uuid.split(".")[0]}: reported failed, put back`);
      ctx.expect(expected[i].test(r.line), `fault « ${faults[i].fault} »: the report names the loss (${r.line})`);
    });
    ctx.expect(/halfway/.test(fake[5]?.line ?? ""), "the repair that threw: its error and the guard's put-back are both reported");

    await new Promise(resolve => setTimeout(resolve, 1000));
    const after = await script(SNAPSHOT, { actorId: hero.actorId });
    const fields = [...BUILD_FIELDS, ...STATE, ...CONTENT.filter(k => k !== "dnd5eFlags")];
    for ( const old of before.items ) {
      const now = after?.items.find(i => i.id === old.id);
      const lost = now ? fields.filter(k => JSON.stringify(old[k]) !== JSON.stringify(now[k])) : ["the item"];
      ctx.expect(!lost.length, `« ${old.name} » as before the faults${lost.length ? `, lost: ${lost.join(", ")}` : ""}`);
    }
    for ( const k of ["level", "hp", "slots", "currency", "favorites"] ) {
      ctx.expect(JSON.stringify(before[k]) === JSON.stringify(after?.[k]), `${k} as before (${JSON.stringify(before[k])} → ${JSON.stringify(after?.[k])})`);
    }
    ctx.expect(!after?.items.some(i => i.midi.length), "kept: the Midi cleaning made before the faults");
    const ammo = after?.items.find(i => i.id === hero.ammoId);
    ctx.expect((ammo?.effects.length ?? 0) > 0, "kept: the enchantment rebuilt before the faults");
    const othersAfter = await script(READ_OTHERS, others);
    ctx.expect(JSON.stringify(othersAfter) === JSON.stringify(othersBefore),
      `unlinked token and world item as before (${JSON.stringify(othersBefore)} → ${JSON.stringify(othersAfter)})`);
  }
};
