/**
 * Door locks (SPEC §244, issue #22): a locked door placed for the scenario in the test Arena, four cells from the
 * Fighter, with a picking DC 15, a forcing DC 20 and a key "DAS test key".
 *  1. Without the key, the menu offers Pick and Force; "one attempt" setting: a failed pick (10) is noted, the entry says so, a
 *     second attempt is refused; the attempts reset to zero, a pick at 18 unlocks (closed), hook `doorUnlocked` "pick".
 *  2. Locked again: forcing at 25 opens it, hooks `noise` and `doorUnlocked` "force".
 *  3. Locked again, door "cannot be forced": Force disappears from the menu.
 *  4. The Fighter receives the key: "Unlock (key)" in the menu, and it opens without a roll.
 *  5. In combat, a real pick (the GM's dice) costs the action.
 *  6. Without a DC, the GM decides: the door stays locked, nothing is noted.
 *  Each judged attempt publishes `lockAttempt` (§247: manner, outcome, total). 7. The door menu (`api.ui.doorMenu`) hears one
 *  of its neighbors through `doorMenu`: its entry comes after those of the lock and before those of the GM; a cell's menu
 *  (`api.ui.groundMenu`) puts a neighbor's (`groundMenu`, §243) first.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const MODULE_ID = "dnd5e-combat";
const LOCKED = 2;
const KEY = "Clé d'essai DAS";

export default {
  name: "porte-serrure — crocheter, forcer, clé, DD caché",

  async run(ctx) {
    const fighter = await ctx.token("Guerrier").catch(() => null);
    const zombi = await ctx.token("Zombi").catch(() => null);
    if ( !fighter ) { ctx.log("Guerrier absent: not applicable"); return; }
    // O9d (§357): picking requires thieves' tools — the Fighter receives some for the scenario.
    await ctx.ensureItem(fighter, "Compendium.dnd-players-handbook.equipment.Item.phbtulThievesToo");
    const grid = await ctx.gridSize();
    const home = await ctx.position(fighter);
    const doorX = home.x + (4 * grid);
    const created = await ctx.call("create-walls", { walls: [{ c: [doorX, home.y, doorX, home.y + grid], preset: "door" }] });
    const wallId = created?.walls?.[0]?.id ?? created?.walls?.[0]?._id ?? null;
    if ( !wallId ) throw new Error(`door not created (${JSON.stringify(created).slice(0, 200)})`);
    const failure = await ctx.engine("setting", { key: "lockFailure", value: "once" });
    ctx.restore(async () => {
      await ctx.engine("setting", { key: "lockFailure", value: failure.before }).catch(() => {});
      await ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {});
      const now = await ctx.position(fighter);
      if ( (now.x !== home.x) || (now.y !== home.y) ) await ctx.call("move-token", { tokenId: fighter.id, ...home }).catch(() => {});
    });
    const setLock = (lock, extra={}) => ctx.call("update-scene-object", { type: "Wall", objectId: wallId,
      data: { ds: LOCKED, [`flags.${MODULE_ID}.lock`]: lock, [`flags.${MODULE_ID}.-=lockTries`]: null, ...extra } });
    const lock = { pickDc: 15, forceDc: 20, unforceable: false, key: KEY };
    await setLock(lock);
    await pause(800);
    const methods = r => (r?.entries ?? []).map(e => e.method + (e.spent ? "*" : "")).join(", ");
    const attempt = r => r?.fired?.find(f => f.hook === "lockAttempt") ?? null;

    // 1. Picking the lock.
    const missed = await ctx.engine("lock", { tokenId: fighter.id, wallId, method: "pick", total: 10 });
    ctx.expect((missed?.outcome === "failure") && (missed?.state === "locked"), `lockpicking at 10 vs 15: ${missed?.outcome}, ${missed?.state}`);
    ctx.expect(methods(missed) === "pick*, force", `without the key, after a failure: ${methods(missed)}`);
    const a1 = attempt(missed);
    ctx.expect((a1?.method === "pick") && (a1?.outcome === "failure") && (a1?.total === 10) && (a1?.door === wallId) && (a1?.token === fighter.id),
      `lockAttempt on the failure: ${JSON.stringify(a1)}`);
    ctx.expect(!missed?.fired?.some(f => f.hook === "doorUnlocked"), "no doorUnlocked on a failure");
    const again = await ctx.engine("lock", { tokenId: fighter.id, wallId, method: "pick", total: 30 });
    ctx.expect((again?.outcome === null) && (again?.state === "locked"), `second try refused (one try): ${again?.outcome}, ${again?.state}`);
    await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { [`flags.${MODULE_ID}.-=lockTries`]: null } });
    await pause(300);
    const picked = await ctx.engine("lock", { tokenId: fighter.id, wallId, method: "pick", total: 18 });
    ctx.expect((picked?.outcome === "success") && (picked?.state === "closed"), `lockpicking at 18: ${picked?.outcome}, ${picked?.state}`);
    ctx.expect(picked?.fired?.some(f => (f.hook === "doorUnlocked") && (f.method === "pick") && (f.door === wallId)),
      `doorUnlocked hook: ${JSON.stringify(picked?.fired)}`);
    const order = (picked?.fired ?? []).map(f => f.hook);
    ctx.expect((attempt(picked)?.outcome === "success") && (order.indexOf("lockAttempt") < order.indexOf("doorUnlocked")),
      `lockAttempt « success » before doorUnlocked: ${order.join(" → ")}`);

    // 2. Forcing.
    await setLock(lock);
    await pause(300);
    const forced = await ctx.engine("lock", { tokenId: fighter.id, wallId, method: "force", total: 25 });
    ctx.expect((forced?.outcome === "success") && (forced?.state === "open"), `forcing at 25: ${forced?.outcome}, ${forced?.state}`);
    ctx.expect(forced?.fired?.some(f => f.hook === "noise") && forced?.fired?.some(f => (f.hook === "doorUnlocked") && (f.method === "force")),
      `noise + doorUnlocked hooks: ${JSON.stringify(forced?.fired)}`);

    // 3. Cannot be forced.
    await setLock({ ...lock, unforceable: true });
    await pause(300);
    const solid = await ctx.engine("lock", { tokenId: fighter.id, wallId, method: "force", total: 40 });
    ctx.expect((solid?.outcome === "failure") && (solid?.state === "locked") && (methods(solid) === "pick"),
      `door that cannot be forced: ${solid?.outcome}, ${solid?.state}, menu ${methods(solid)}`);

    // 4. The key.
    await setLock(lock);
    const keyItem = await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { name: KEY, type: "loot" }, match: { path: "name", value: KEY } });
    const keyId = keyItem.itemId ?? keyItem.id ?? keyItem.item?._id;
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: keyId }).catch(() => {}));
    await pause(500);
    const opened = await ctx.engine("lock", { tokenId: fighter.id, wallId, method: "key" });
    ctx.expect((opened?.outcome === "success") && (opened?.state === "closed"), `with the key: ${opened?.outcome}, ${opened?.state}`);
    ctx.expect(opened?.fired?.some(f => (f.hook === "doorUnlocked") && (f.method === "key")), `doorUnlocked hook « key »: ${JSON.stringify(opened?.fired)}`);
    ctx.expect((attempt(opened)?.method === "key") && (attempt(opened)?.outcome === "success") && (attempt(opened)?.total === null),
      `lockAttempt of the key, with no total: ${JSON.stringify(attempt(opened))}`);
    await setLock(lock);
    await pause(300);
    const shown = await ctx.engine("lock", { tokenId: fighter.id, wallId, method: "pick", total: 1 });
    ctx.expect(methods(shown).startsWith("key"), `with the key, the menu offers it: ${methods(shown)}`);

    // 5. In combat, a real pick costs the action.
    if ( zombi ) {
      await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { [`flags.${MODULE_ID}.-=lockTries`]: null } });
      await ctx.startCombat([fighter, zombi]);
      await pause(800);
      const before = await ctx.engine("budget", { tokenId: fighter.id });
      const real = await ctx.engine("lock", { tokenId: fighter.id, wallId, method: "pick" });
      const after = await ctx.engine("budget", { tokenId: fighter.id });
      ctx.expect(["success", "failure"].includes(real?.outcome), `real lockpicking, judged against the DC: ${real?.outcome}, ${real?.state}`);
      ctx.expect((before?.action > 0) && (after?.action === 0), `the action is spent: ${before?.action} → ${after?.action}`);
    }

    // 6. Without a DC: the GM decides.
    await setLock({ pickDc: null, forceDc: null, unforceable: false, key: "" });
    await pause(300);
    const gm = await ctx.engine("lock", { tokenId: fighter.id, wallId, method: "pick", total: 30 });
    ctx.expect((gm?.outcome === "gm") && (gm?.state === "locked") && !Object.keys(gm?.tries ?? {}).length,
      `without a DC: ${gm?.outcome}, ${gm?.state}, tries ${JSON.stringify(gm?.tries)}`);
    ctx.expect(attempt(gm)?.outcome === "gm", `lockAttempt « gm »: ${JSON.stringify(attempt(gm))}`);

    // 7. The menus hear the neighbours (§243, §247).
    await setLock(lock);
    await pause(300);
    const PROBE = "DAS test probe";
    const doorMenu = await ctx.engine("placeMenu", { tokenId: fighter.id, wallId, probe: PROBE });
    const labels = doorMenu?.labels ?? [];
    const at = labels.indexOf(PROBE);
    ctx.expect((at > 1) && (at < labels.length - 1), `menu of the locked door: the neighbour's entry after the lock, before the GM (${labels.join(" | ")})`);
    ctx.expect((doorMenu?.seen?.[0]?.wall === wallId) && (doorMenu?.seen?.[0]?.token === fighter.id), `doorMenu context: ${JSON.stringify(doorMenu?.seen)}`);
    const quiet = await ctx.engine("placeMenu", { tokenId: fighter.id, wallId });
    ctx.expect(!(quiet?.labels ?? []).includes(PROBE) && (quiet?.labels?.length === labels.length - 1), `without a neighbour, the menu is the engine's: ${quiet?.labels?.join(" | ")}`);
    const point = { x: home.x + (2 * grid) + (grid / 2), y: home.y + (2 * grid) + (grid / 2) };
    const ground = await ctx.engine("placeMenu", { tokenId: fighter.id, ...point, probe: PROBE });
    // The installed neighbours may add their own entries before the probe: what counts is that it comes before the engine's.
    const move = (await ctx.call("run-script", { code: 'return game.i18n.localize("DND5ECOMBAT.Menu.SeDeplacer");' }))?.result;
    const probeAt = ground?.labels?.indexOf(PROBE) ?? -1;
    ctx.expect((probeAt >= 0) && (probeAt < ground.labels.indexOf(move)), `menu of a square: the neighbour's entry before those of the engine (${ground?.labels?.join(" | ")})`);
    ctx.expect((ground?.seen?.[0]?.point?.x === point.x) && (ground?.seen?.[0]?.point?.y === point.y), `groundMenu context: ${JSON.stringify(ground?.seen)}`);
  }
};
