/**
 * §636 — the lifecycle of a use, published on the client that uses the activity: `dnd5e-combat.usage` (`begin`, then `end` with its
 * reason) and `api.ui.usages()`. Test arena, the Sorcerer's Fire Bolt:
 *  1. used without a target: the engine opens its aiming — one `begin` (kind `spell`, the Sorcerer's token), the use is listed
 *     open and stays open while the aiming waits (longer than the grace);
 *  2. Escape: `end` with `cancelled`, at once, nothing left open;
 *  3. used on the Zombie: one `begin`, then `end` with `used` once the card exists — never `cancelled`, however many times the
 *     engine relaunched the use in between.
 * Put back: the listener, the Zombie's hit points, the user's targets.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const LISTEN = `
  globalThis.__dasUsageSeen = [];
  if ( globalThis.__dasUsageHook ) Hooks.off("${MODULE_ID}.usage", globalThis.__dasUsageHook);
  globalThis.__dasUsageHook = Hooks.on("${MODULE_ID}.usage", e => globalThis.__dasUsageSeen.push({ id: e.id, phase: e.phase,
    reason: e.reason, kind: e.kind, activity: e.activity?.uuid ?? null, item: e.item?.name ?? null, token: e.token?.id ?? null,
    user: e.user?.id ?? null }));
  return true;`;

const UNLISTEN = `
  if ( globalThis.__dasUsageHook ) Hooks.off("${MODULE_ID}.usage", globalThis.__dasUsageHook);
  delete globalThis.__dasUsageHook; delete globalThis.__dasUsageSeen;
  return true;`;

const READ = `
  const api = game.modules.get("${MODULE_ID}").api.ui;
  return { seen: globalThis.__dasUsageSeen ?? [], open: api.usages(), aiming: api.targeting(), me: game.user.id };`;

/** Starts the use without waiting for it (the aiming holds it), no target chosen. */
const AIM = `
  const token = canvas.tokens.get(args.token);
  const item = token.actor.items.find(i => i.system?.identifier === "fire-bolt");
  const activity = item.system.activities.find(a => a.type === "attack");
  for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
  token.control({ releaseOthers: true });
  activity.use({}, { configure: false }).catch(() => {});
  return { activity: activity.uuid };`;

const ESCAPE = `
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  return true;`;

export default {
  name: "use lifecycle — begin at the click, end cancelled on Escape, end used at the card (§636)",

  async run(ctx) {
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const page = (code, args={}) => ctx.call("run-script", { waitMs: 15000, args, code }).then(r => r.result ?? {});
    await page(LISTEN);
    ctx.restore(() => page(UNLISTEN).catch(() => {}));
    ctx.restore(() => page(ESCAPE).catch(() => {}));

    // 1. The aiming holds the use open.
    const { activity } = await page(AIM, { token: sorc.id });
    await pause(600);
    let r = await page(READ);
    if ( !ctx.expect(!!r.aiming, `the engine aims (${r.aiming?.kind ?? "no aiming"})`) ) return;
    const begin = r.seen.filter(e => e.phase === "begin");
    ctx.expect((begin.length === 1) && (begin[0].activity === activity), `one begin for the activity (${begin.length})`);
    ctx.expect((begin[0]?.kind === "spell") && (begin[0]?.token === sorc.id) && (begin[0]?.user === r.me),
      `begin: kind ${begin[0]?.kind}, the Sorcerer's token, this user`);
    ctx.expect((r.open.length === 1) && (r.open[0].activity === activity) && (r.open[0].id === begin[0]?.id), `api.ui.usages lists it (${r.open.length})`);
    await pause(2500);
    r = await page(READ);
    ctx.expect((r.open.length === 1) && !r.seen.some(e => e.phase === "end"), "still open after the grace: the aiming holds it");

    // 2. Escape gives it up.
    await page(ESCAPE);
    await pause(300);
    r = await page(READ);
    const end = r.seen.filter(e => e.phase === "end");
    ctx.expect((end.length === 1) && (end[0].reason === "cancelled") && (end[0].id === begin[0]?.id), `Escape: end ${end[0]?.reason ?? "missing"}, same id`);
    ctx.expect(!r.open.length && !r.aiming, "nothing left open");

    // 3. A use that leaves.
    await page(LISTEN);
    const used = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombi.id] });
    await ctx.settle(used.usageMessageId);
    await pause(1800);
    r = await page(READ);
    const mine = r.seen.filter(e => e.activity === activity);
    ctx.log(`use on the Zombie: ${mine.map(e => e.phase + (e.reason ? `:${e.reason}` : "")).join(", ")}`);
    ctx.expect(mine.filter(e => e.phase === "begin").length === 1, "one begin, whatever the relaunches");
    const ends = mine.filter(e => e.phase === "end");
    ctx.expect((ends.length === 1) && (ends[0].reason === "used"), `one end: ${ends.map(e => e.reason).join(", ") || "missing"}`);
    ctx.expect(!r.open.length, "nothing left open");
  }
};
