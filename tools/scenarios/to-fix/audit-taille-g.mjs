/**
 * Audit 2026-12-17 (user's game: a Large swarm "always had half cover" and melee attacks were "always out of range" at contact).
 * Measures, without changing any rule, what the engine says about melee reach and cover around Large creatures, on two dedicated
 * scenes built by the scenario: a square grid and a gridless one (100 px, 5 ft), same positions on both.
 * Cast (imported from the compendiums, unlinked tokens): a Large swarm (an Ogre made a swarm of Small creatures, its only weapon Claws
 * with a 0 ft reach), an Ogre (Large, not a swarm), two Bandit Captains (Medium, scimitar: a melee weapon that is not thrown).
 * For each case: `rangeCheck` (the legality window's range problems), `reachCheck` (gap in squares) and `cover` (degree and sources).
 * Written before its fix. Cover was fixed on 2026-12-18 (see `abri-grande-cible.mjs`, whose code this file shares); what still
 * fails is melee reach on the gridless scene (distance measured from the centres). Expectations are the 2024 rules: touching =
 * within 5 ft reach, nothing between = no cover. The swarm's Claws (reach 0, "creatures in the swarm's space") are expected out of
 * range at contact and in range once the target is inside its space.
 * Restores: the viewed scene and the cover setting; deletes its scenes and actors.
 */
import { pause, SETUP, CLEANUP, VIEW, MEASURE } from "../abri-grande-cible.mjs";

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
