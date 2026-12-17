/**
 * Audit 2026-12-17 (user's game: a Large swarm "always had half cover" and melee attacks were "always out of range" at contact).
 * Measures, without changing any rule, what the engine says about melee reach and cover around Large creatures, on two dedicated
 * scenes built by the scenario: a square grid and a gridless one (100 px, 5 ft), same positions on both.
 * Cast (imported from the compendiums, unlinked tokens): a Large swarm (an Ogre made a swarm of Small creatures, its only weapon Claws
 * with a 0 ft reach), an Ogre (Large, not a swarm), two Bandit Captains (Medium, scimitar: a melee weapon that is not thrown).
 * For each case: `rangeCheck` (the legality window's range problems), `reachCheck` (gap in squares) and `cover` (degree and sources).
 * Written before its fix: it fails on the current code (gridless distance measured from the centres, a creature standing inside
 * the target's space counted as cover). Expectations are the 2024 rules: touching = within 5 ft reach, nothing between = no cover. The swarm's Claws (reach 0, "creatures
 * in the swarm's space") are expected out of range at contact and in range once the target is inside its space.
 * Restores: the viewed scene and the cover setting; deletes its scenes and actors.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const SETUP = `
const TEST = { "dnd5e-combat": { test: true, audit: "taille-g" } };
const first = async uuids => { for ( const u of uuids ) { const d = await fromUuid(u).catch(() => null); if ( d ) return d; } return null; };
const MM = id => "Compendium.dnd-monster-manual.actors.Actor." + id;
const SRD = id => "Compendium.dnd5e.actors24.Actor." + id;
const sources = {
  swarm: [MM("mmOgre0000000000"), SRD("mmOgre0000000000")],
  ogre: [MM("mmOgre0000000000"), SRD("mmOgre0000000000")],
  captain: [MM("mmBanditCaptain0"), SRD("mmBanditCaptain0")],
  other: [MM("mmBanditCaptain0"), SRD("mmBanditCaptain0")]
};
const names = { swarm: "AUD Swarm", ogre: "AUD Ogre", captain: "AUD Captain", other: "AUD Other" };
const actors = {};
for ( const [key, uuids] of Object.entries(sources) ) {
  const src = await first(uuids);
  if ( !src ) continue;
  const data = game.actors.fromCompendium(src);
  data.name = names[key];
  data.flags = { ...(data.flags ?? {}), ...TEST };
  data.prototypeToken = { ...(data.prototypeToken ?? {}), name: names[key], actorLink: false, disposition: key === "captain" ? 1 : -1 };
  // The swarm: a Large swarm of Small creatures whose only weapon is Claws with a 0 ft reach (targets in the swarm's space).
  if ( key === "swarm" ) {
    data.system.details.type.swarm = "sm";
    const weapon = data.items.find(i => (i.type === "weapon") && Object.values(i.system.activities ?? {}).some(a => a.type === "attack"));
    data.items = weapon ? [{ ...weapon, name: "Claws", system: { ...weapon.system, identifier: "das-audit-claws", range: { ...weapon.system.range, reach: 0 } } }] : [];
    // The Swarm trait (identifier "swarm"): the engine lets other creatures share its space, as for every swarm.
    data.items.push({ name: "Swarm", type: "feat", system: { identifier: "swarm", type: { value: "monster" }, description: { value: "" } } });
  }
  actors[key] = await Actor.implementation.create(data);
}
const parking = { swarm: [100, 100], ogre: [100, 400], captain: [100, 700], other: [100, 1000] };
const scenes = {};
for ( const [kind, type] of [["square", CONST.GRID_TYPES.SQUARE], ["gridless", CONST.GRID_TYPES.GRIDLESS]] ) {
  const scene = await Scene.create({ name: "DAS audit Large (" + kind + ")", width: 2000, height: 2000, padding: 0,
    grid: { type, size: 100, distance: 5, units: "ft" }, tokenVision: false, flags: TEST });
  const tokens = {};
  for ( const [key, actor] of Object.entries(actors) ) {
    const [x, y] = parking[key];
    const td = (await actor.getTokenDocument({ x, y })).toObject();
    td.level = scene.levels.contents[0]?.id ?? null;
    if ( !td.level ) delete td.level;
    const [t] = await scene.createEmbeddedDocuments("Token", [td]);
    tokens[key] = t.id;
  }
  scenes[kind] = { id: scene.id, tokens };
}
const weaponOf = actor => {
  const melee = actor.items.filter(i => (i.type === "weapon") && i.system.activities?.some(a => (a.type === "attack") && (a.attack?.type?.value === "melee")));
  return (melee.find(i => !i.system.properties?.has("thr")) ?? melee[0])?.id ?? null;
};
const info = Object.fromEntries(Object.entries(actors).map(([key, a]) => {
  const t = game.scenes.get(scenes.square.id).tokens.get(scenes.square.tokens[key]);
  const w = a.items.get(weaponOf(a));
  return [key, { actorId: a.id, size: a.system.traits?.size, swarm: a.system.details?.type?.swarm ?? "", weapon: weaponOf(a),
    weaponName: w?.name ?? null, reach: w?.system.range?.reach ?? null, width: t._source.width, height: t._source.height,
    depth: t._source.depth, shape: t._source.shape }];
}));
return { previous: canvas.scene?.id ?? null, actors: Object.values(actors).map(a => a.id), scenes, info };
`;

const CLEANUP = `
if ( args.previous && game.scenes.get(args.previous) ) await game.scenes.get(args.previous).view();
for ( const s of Object.values(args.scenes ?? {}) ) await game.scenes.get(s.id)?.delete();
await Actor.implementation.deleteDocuments((args.actors ?? []).filter(id => game.actors.get(id)));
return true;
`;

const VIEW = `
const scene = game.scenes.get(args.id);
await scene.view();
for ( let i = 0; (i < 50) && !(canvas.ready && (canvas.scene === scene)); i++ ) await new Promise(r => setTimeout(r, 200));
await new Promise(r => setTimeout(r, 800));
return canvas.scene?.id === scene.id;
`;

/** Places every named token (others parked) then measures attacker → target on the viewed scene. */
const MEASURE = `
const scene = canvas.scene;
const api = game.modules.get("dnd5e-combat").api.mcp;
const parking = { swarm: [100, 100], ogre: [100, 400], captain: [100, 700], other: [100, 1000] };
const updates = Object.entries(args.tokens).map(([key, id]) => {
  const p = args.place[key];
  return { _id: id, x: p ? p[0] : parking[key][0], y: p ? p[1] : parking[key][1], elevation: p?.[2] ?? 0 };
});
await scene.updateEmbeddedDocuments("Token", updates, { animate: false, teleport: true });
await new Promise(r => setTimeout(r, 700));
const a = scene.tokens.get(args.tokens[args.attacker]);
const t = scene.tokens.get(args.tokens[args.target]);
if ( args.status ) { await t.actor.toggleStatusEffect(args.status, { active: true }); await new Promise(r => setTimeout(r, 400)); }
const out = { at: { attacker: [a._source.x, a._source.y, a._source.elevation], target: [t._source.x, t._source.y, t._source.elevation] } };
try { out.range = api.rangeCheck({ tokenId: a.id, itemId: args.weapon, targetIds: [t.id], activityType: "attack" }); } catch(err) { out.rangeError = err.message; }
try { const r = await api.reachCheck({ tokenId: a.id, targetId: t.id }); out.reach = { weapon: r.weapon, reach: r.reach, gap: r.gap, vertical: r.vertical, status: r.status }; } catch(err) { out.reachError = err.message; }
try { const c = api.cover({ attackerId: a.id, targetId: t.id }); out.cover = c ? { degree: c.degree, sources: c.sources } : { degree: "none", sources: [] }; } catch(err) { out.coverError = err.message; }
if ( args.status ) await t.actor.toggleStatusEffect(args.status, { active: false });
return out;
`;

/** The cases: attacker, target, positions (top-left corner in px, elevation in ft), and what the rules expect. */
const S = [1000, 1000];   // the Large target's corner: it covers the squares (10..11, 10..11)
const CASES = [
  { id: "M→swarm orth", attacker: "captain", target: "swarm", place: { swarm: S, captain: [900, 1000] }, inReach: true, cover: "none" },
  { id: "M→swarm diag", attacker: "captain", target: "swarm", place: { swarm: S, captain: [900, 900] }, inReach: true, cover: "none" },
  { id: "M→swarm orth far side", attacker: "captain", target: "swarm", place: { swarm: S, captain: [1200, 1100] }, inReach: true, cover: "none" },
  { id: "M→ogre orth", attacker: "captain", target: "ogre", place: { ogre: S, captain: [900, 1000] }, inReach: true, cover: "none" },
  { id: "M→ogre diag", attacker: "captain", target: "ogre", place: { ogre: S, captain: [900, 900] }, inReach: true, cover: "none" },
  { id: "M→M orth (control)", attacker: "captain", target: "other", place: { other: S, captain: [900, 1000] }, inReach: true, cover: "none" },
  { id: "M→M diag (control)", attacker: "captain", target: "other", place: { other: S, captain: [900, 900] }, inReach: true, cover: "none" },
  { id: "ogre→M orth", attacker: "ogre", target: "captain", place: { ogre: S, captain: [900, 1000] }, inReach: true, cover: "none" },
  { id: "ogre→M diag", attacker: "ogre", target: "captain", place: { ogre: S, captain: [900, 900] }, inReach: true, cover: "none" },
  { id: "swarm claws→M orth (reach 0)", attacker: "swarm", target: "captain", place: { swarm: S, captain: [900, 1000] }, inReach: false, cover: "none" },
  { id: "swarm claws→M inside its space", attacker: "swarm", target: "captain", place: { swarm: S, captain: [1100, 1100] }, inReach: true, cover: null },
  { id: "M→swarm, other M inside the swarm (far cell)", attacker: "captain", target: "swarm", place: { swarm: S, captain: [900, 1000], other: [1100, 1100] }, inReach: true, cover: "none" },
  { id: "M→swarm, other M inside the swarm (near cell)", attacker: "captain", target: "swarm", place: { swarm: S, captain: [900, 1000], other: [1000, 1000] }, inReach: true, cover: "none" },
  { id: "workaround: No cover condition on the swarm, other M inside it", attacker: "captain", target: "swarm", status: "coverNone", place: { swarm: S, captain: [900, 1000], other: [1100, 1100] }, inReach: true, cover: "none" },
  { id: "M inside the swarm → swarm", attacker: "captain", target: "swarm", place: { swarm: S, captain: [1000, 1000] }, inReach: true, cover: "none" },
  { id: "M→swarm orth, both at 10 ft", attacker: "captain", target: "swarm", place: { swarm: [...S, 10], captain: [900, 1000, 10] }, inReach: true, cover: "none" },
  { id: "M at 5 ft → swarm on the ground, orth", attacker: "captain", target: "swarm", place: { swarm: S, captain: [900, 1000, 5] }, inReach: true, cover: "none" },
  { id: "M→ogre orth, other M behind the ogre", attacker: "captain", target: "ogre", place: { ogre: S, captain: [900, 1000], other: [1200, 1000] }, inReach: true, cover: "none" }
];

export default {
  name: "audit-taille-g — melee reach and cover around Large creatures (swarm, Ogre, controls), square and gridless scenes",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const setting = await ctx.engine("setting", { key: "cover" }).catch(() => null);
    if ( setting ) ctx.restore(() => ctx.engine("setting", { key: "cover", value: setting.before }));
    await ctx.engine("setting", { key: "cover", value: true }).catch(() => null);

    const setup = await gm(SETUP);
    if ( !ctx.expect(!!setup?.scenes?.square, "test scenes and actors ready") ) return;
    ctx.restore(() => gm(CLEANUP, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    for ( const [key, i] of Object.entries(setup.info) ) ctx.log(`${key}: size ${i.size}${i.swarm ? ` (swarm of ${i.swarm})` : ""}, token ${i.width}x${i.height} depth ${i.depth}, weapon ${i.weaponName} (reach ${i.reach})`);

    for ( const kind of ["square", "gridless"] ) {
      const scene = setup.scenes[kind];
      if ( !ctx.expect(await gm(VIEW, { id: scene.id }), `${kind}: scene shown`) ) continue;
      await pause(500);
      for ( const c of CASES ) {
        if ( !setup.info[c.attacker] || !setup.info[c.target] || Object.keys(c.place).some(k => !setup.info[k]) ) continue;
        const want = Object.fromEntries(Object.entries(c.place).map(([k, p]) => [k, [p[0], p[1]]]));
        const r = await gm(MEASURE, { tokens: scene.tokens, place: c.place, attacker: c.attacker, target: c.target, weapon: setup.info[c.attacker].weapon, status: c.status ?? null });
        const got = r?.at ? { [c.attacker]: r.at.attacker.slice(0, 2), [c.target]: r.at.target.slice(0, 2) } : {};
        const misplaced = Object.entries(got).filter(([k, xy]) => want[k] && ((xy[0] !== want[k][0]) || (xy[1] !== want[k][1])));
        ctx.expect(!misplaced.length, `[${kind}] ${c.id}: tokens where the case puts them${misplaced.length ? ` (${JSON.stringify(got)})` : ""}`);
        const out = (r?.range ?? []).some(p => ["outOfRange", "tooClose"].includes(p.issue));
        const degree = r?.cover?.degree ?? "?";
        ctx.log(`[${kind}] ${c.id}: range ${JSON.stringify(r?.range ?? r?.rangeError)} · gap ${JSON.stringify(r?.reach?.gap ?? r?.reachError)} (reach ${JSON.stringify(r?.reach?.reach)}, vertical ${JSON.stringify(r?.reach?.vertical)}) · cover ${degree} [${(r?.cover?.sources ?? []).join(", ")}]${r?.coverError ? ` (${r.coverError})` : ""}`);
        ctx.expect(out === !c.inReach, `[${kind}] ${c.id}: ${c.inReach ? "within reach" : "out of reach"} (engine: ${out ? "out of range" : "in range"})`);
        if ( c.cover ) ctx.expect(degree === c.cover, `[${kind}] ${c.id}: cover ${c.cover} (engine: ${degree} [${(r?.cover?.sources ?? []).join(", ")}])`);
      }
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
