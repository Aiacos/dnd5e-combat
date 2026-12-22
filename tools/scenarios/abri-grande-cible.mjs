/**
 * Cover of a Large target (audit 2026-12-17, user's game: a Large swarm "always had half cover", even against ranged attacks).
 * Two rules of the DMG 2024 method on a grid, played on two dedicated scenes built here (square and gridless, 100 px, 5 ft):
 * - the lines go to the corners of ANY ONE square the target occupies: a creature hiding one corner of a Large target's space
 *   gives no cover when another of its squares is clear (square grid; a gridless scene keeps the whole space);
 * - a creature standing inside the target's (or the attacker's) space is not between them: a hero inside a swarm gives no cover.
 * Synthetic actors from the Monster Manual / SRD (an Ogre made into a Large swarm). Checks cover only; melee reach on a gridless
 * scene is still audited by `to-fix/audit-taille-g.mjs`.
 * Restores: the viewed scene and the cover setting; deletes its scenes and actors.
 */
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export const SETUP = `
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

export const CLEANUP = `
if ( args.previous && game.scenes.get(args.previous) ) await game.scenes.get(args.previous).view();
for ( const s of Object.values(args.scenes ?? {}) ) await game.scenes.get(s.id)?.delete();
await Actor.implementation.deleteDocuments((args.actors ?? []).filter(id => game.actors.get(id)));
return true;
`;

export const VIEW = `
const scene = game.scenes.get(args.id);
await scene.view();
for ( let i = 0; (i < 50) && !(canvas.ready && (canvas.scene === scene)); i++ ) await new Promise(r => setTimeout(r, 200));
await new Promise(r => setTimeout(r, 800));
return canvas.scene?.id === scene.id;
`;

/** Places every named token (others parked) then measures attacker → target on the viewed scene. */
export const MEASURE = `
const scene = canvas.scene;
const api = game.modules.get("dnd5e-combat").api.mcp;
const parking = { swarm: [100, 100], ogre: [100, 400], captain: [100, 700], other: [100, 1000] };
const updates = Object.entries(args.tokens).map(([key, id]) => {
  const p = args.place[key];
  return { _id: id, x: p ? p[0] : parking[key][0], y: p ? p[1] : parking[key][1], elevation: p?.[2] ?? 0 };
});
// Park everyone first: a token left by the previous case must not block a move into its old space.
const displace = list => scene.moveTokens(Object.fromEntries(list.map(({ _id, ...to }) => [_id, { destination: { ...to, action: "displace" } }])), { animate: false });
await displace(Object.entries(args.tokens).map(([key, id]) => ({ _id: id, x: parking[key][0], y: parking[key][1], elevation: 0 })));
await new Promise(r => setTimeout(r, 300));
await displace(updates);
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

/** The cases: attacker, target, positions (top-left corner in px, elevation in ft), the cover the rules expect, and the grids. */
const S = [1000, 1000];   // the Large target's corner: it covers the squares (10..11, 10..11)
const CASES = [
  { id: "M→swarm, nothing between (control)", attacker: "captain", target: "swarm", place: { swarm: S, captain: [600, 1500] }, cover: "none" },
  { id: "M→swarm, a creature under one corner of the swarm (user's scene)", attacker: "captain", target: "swarm", place: { swarm: S, captain: [600, 1500], other: [1100, 1200] }, cover: "none", grids: ["square"] },
  { id: "M→ogre, a creature under one corner of the ogre", attacker: "captain", target: "ogre", place: { ogre: S, captain: [600, 1500], other: [1100, 1200] }, cover: "none", grids: ["square"] },
  { id: "M→swarm, the ogre screening every square (control)", attacker: "captain", target: "swarm", place: { swarm: S, captain: [500, 1000], ogre: [800, 1000] }, cover: "half" },
  { id: "M→swarm, other M inside the swarm (far cell)", attacker: "captain", target: "swarm", place: { swarm: S, captain: [900, 1000], other: [1100, 1100] }, cover: "none" },
  { id: "M→swarm, other M inside the swarm (near cell)", attacker: "captain", target: "swarm", place: { swarm: S, captain: [900, 1000], other: [1000, 1000] }, cover: "none" },
  { id: "M→swarm at range, other M inside the swarm", attacker: "captain", target: "swarm", place: { swarm: S, captain: [500, 1000], other: [1000, 1000] }, cover: "none" },
  { id: "M inside the swarm → swarm", attacker: "captain", target: "swarm", place: { swarm: S, captain: [1000, 1000] }, cover: "none" },
  { id: "swarm → M inside its space, other M beside it", attacker: "swarm", target: "captain", place: { swarm: S, captain: [1100, 1100], other: [1000, 1100] }, cover: "none" },
  { id: "M→ogre, other M behind the ogre", attacker: "captain", target: "ogre", place: { ogre: S, captain: [900, 1000], other: [1200, 1000] }, cover: "none" },
  { id: "M→M with the ogre between (control)", attacker: "captain", target: "other", place: { ogre: S, captain: [800, 1000], other: [1200, 1000] }, cover: "half" }
];

export default {
  name: "abri-grande-cible — cover of a Large target: one square at a time, and no cover from a creature sharing its space",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const setting = await ctx.engine("setting", { key: "cover" }).catch(() => null);
    if ( setting ) ctx.restore(() => ctx.engine("setting", { key: "cover", value: setting.before }));
    await ctx.engine("setting", { key: "cover", value: true }).catch(() => null);

    const setup = await gm(SETUP);
    if ( !ctx.expect(!!setup?.scenes?.square, "test scenes and actors ready") ) return;
    ctx.restore(() => gm(CLEANUP, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    for ( const kind of ["square", "gridless"] ) {
      const scene = setup.scenes[kind];
      if ( !ctx.expect(await gm(VIEW, { id: scene.id }), `${kind}: scene shown`) ) continue;
      await pause(500);
      for ( const c of CASES ) {
        if ( c.grids && !c.grids.includes(kind) ) continue;
        if ( !setup.info[c.attacker] || !setup.info[c.target] || Object.keys(c.place).some(k => !setup.info[k]) ) continue;
        const want = Object.fromEntries(Object.entries(c.place).map(([k, p]) => [k, [p[0], p[1]]]));
        const r = await gm(MEASURE, { tokens: scene.tokens, place: c.place, attacker: c.attacker, target: c.target, weapon: setup.info[c.attacker].weapon });
        const got = r?.at ? { [c.attacker]: r.at.attacker.slice(0, 2), [c.target]: r.at.target.slice(0, 2) } : {};
        const misplaced = Object.entries(got).filter(([k, xy]) => want[k] && ((xy[0] !== want[k][0]) || (xy[1] !== want[k][1])));
        ctx.expect(!misplaced.length, `[${kind}] ${c.id}: tokens where the case puts them${misplaced.length ? ` (${JSON.stringify(got)})` : ""}`);
        const degree = r?.cover?.degree ?? "?";
        ctx.expect(degree === c.cover, `[${kind}] ${c.id}: cover ${c.cover} (engine: ${degree} [${(r?.cover?.sources ?? []).join(", ")}])${r?.coverError ? ` (${r.coverError})` : ""}`);
      }
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
