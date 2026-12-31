/**
 * §889: on a sheet translated by Babele, the rules read in a monster feature's English text still hold. FRENCH CLIENT ONLY (bench: LANGUE=fr);
 * otherwise not applicable. « Arène des refus », creatures imported from their compendium as a GM does (Babele and dnd5e at work):
 *  - Hunter Shark, Bite (its condition is translated, the English kept): no Advantage on an unhurt target, Advantage on a hurt one;
 *  - Dire Worg, Warp Step (its target and range are translated, no English kept): recognized as a teleport that takes one creature along,
 *    3 squares accepted; refused at the first square beyond 30 ft, counted between the nearest squares of its two spaces (9 squares for this Huge creature).
 *  - before them, a reading sweep, nothing played: each of the 23 features concerned (Monster Manual, Ravenloft) and its copies (SRD 5.2,
 *    Ravenloft's own bestiary) is read from its translated compendium; the rule the Core gives it must be the one of its English text.
 * The same features on made-up sheets, in both languages: tests/french-monster-rules.test.mjs.
 */
import { setUp } from "../lib/aiacos-review.mjs";

const MM = "dnd-monster-manual.actors";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const SRD = "dnd5e.actors24", RAVENLOFT = "dnd-ravenloft-horrors-within.actors", COPIES = "dnd-ravenloft-horrors-within.fallback-actors";
const MM_FR = "dnd-monster-manual-fr", PHB_FR = "dnd-players-handbook-fr", RAVENLOFT_FR = "dnd-ravenloft-horrors-within-fr";
/** Which module translates each compendium. */
const TRANSLATED_BY = { [MM]: MM_FR, [SRD]: PHB_FR, [RAVENLOFT]: RAVENLOFT_FR, [COPIES]: RAVENLOFT_FR };
const both = (actor, item) => [[MM, actor, item], [SRD, actor, item]];
const held = { on: "preAttackRoll", does: "advantage", when: ["target.grappledBySource"] }, wounded = { ...held, when: ["target.wounded"] };
const reacts = (on, ...when) => ({ on, does: "use", when });

/** The 23 features: [name, where it is (compendium, creature, item), the rule its English text gives]. */
const FEATURES = [
  ["Ankheg, Bite", both("mmAnkheg00000000", "mmBite0000000000"), held],
  ["Bugbear Stalker, Morningstar", both("mmBugbearStalker", "YFpjAATelvlz5oyb"), held],
  ["Bugbear Warrior, Light Hammer", both("mmBugbearWarrior", "ST0XpSUdRn52jAF0"), held],
  ["Mimic, Bite", both("mmMimic000000000", "mmBite0000000000"), held],
  ["Doppelganger, Slam", both("mmDoppelganger00", "mmSlam0000000000"), { ...held, when: ["combat.firstRound"] }],
  ["Giant Shark, Bite", both("mmGiantShark0000", "mmBite0000000000"), wounded],
  ["Hunter Shark, Bite", both("mmHunterShark000", "mmBite0000000000"), wounded],
  ["Piranha, Bite", both("mmPiranha0000000", "mmBite0000000000"), wounded],
  ["Swarm of Piranhas, Bites", both("mmSwarmOfPiranha", "mmBites000000000"), wounded],
  ["Black Pudding, Split", both("mmBlackPudding00", "mmSplit000000000"), reacts("isDamaged", "lightning", "slashing")],
  ["Ochre Jelly, Split", both("mmOchreJelly0000", "mmSplit000000000"), reacts("isDamaged", "lightning", "slashing")],
  ["Stone Giant, Deflect Missile", both("mmStoneGiant0000", "mmDeflectMissile"), reacts("isDamaged", "bludgeoning", "piercing", "slashing", "activity.isAttack")],
  ["Elemental Cultist, Elemental Absorption", [[MM, "mmElementalCulti", "mmElementalAbsor"], [COPIES, "1UqRh2KUlyq2plIy", "mmElementalAbsor"]],
    reacts("isDamaged", "acid", "cold", "fire", "lightning", "thunder")],
  ["Shoggoth, Cold Sprint", [[RAVENLOFT, "rhwShoggoth00000", "oaO60CxJhiY283ZQ"]], reacts("isDamaged", "cold")],
  ["Bodytaker Plant, Transfer Harm", [[RAVENLOFT, "rhwBodytakerPlan", "Fay02sPo4HI6ciER"]], reacts("isHit")],
  ["Gremishka, Magic Allergy", [[RAVENLOFT, "rhwGremishka0000", "crvwhnDVGYhIa0fK"]], reacts("castsSpell")],
  ["Viktra Mordenheim, Redirect Attack", [[RAVENLOFT, "rhwViktraMordenh", "4emRTDDpihdlynJA"]], reacts("isAttacked")],
  ["Vladeska Drakov, Redirect Attack", [[RAVENLOFT, "rhwVladeskaDrako", "i6tgiuQOyvs8pvSY"]], reacts("isAttacked")],
  ["Wilfred Godefroy, Redirect Attack", [[RAVENLOFT, "rhwWilfredGodefr", "Y56dEQZ0s0JkcSuh"]], reacts("isAttacked")],
  ["Dire Worg, Warp Step", [[MM, "mmDireWorg000000", "mmWarpStep000000"]], { teleport: { passengers: { count: 1, within: 5, units: "ft" } } }],
  ["Lich, Deathly Teleport", both("mmLich0000000000", "43ZbhFhGR7uIY1j6"), { teleport: { area: "left" } }],
  ["Mummy Lord, Whirlwind of Sand", both("mmMummyLord00000", "Hp6Uq0ZvymMIEGys"), { teleport: { area: "arrival" } }],
  ["Nalfeshnee, Pursuit", both("mmNalfeshnee0000", "mmPursuit0000000"), { teleport: { destination: { near: "creature", within: 10, units: "ft", trigger: true } } }]
];

/** On the GM's client: what the Core reads of each feature, from its translated compendium. Nothing is created. */
const READ = `const { contentOf } = await import("/modules/dnd5e-combat/scripts/adapter/content/content.mjs");
  const { selfTeleportOf } = await import("/modules/dnd5e-combat/scripts/runtime/movement/teleport.mjs");
  const out = [];
  for ( const [pack, actorId, itemId] of args.places ) {
    if ( !game.modules.get(args.translatedBy[pack])?.active ) { out.push({ skip: args.translatedBy[pack] + " not active" }); continue; }
    if ( !game.packs.has(pack) ) { out.push({ skip: "compendium " + pack + " not there" }); continue; }
    const item = (await game.packs.get(pack).getDocument(actorId))?.items.get(itemId);
    if ( !item ) { out.push({ missing: true }); continue; }
    const kept = item.flags.babele?.originalPayload, entry = contentOf(item).entry ?? {}, activities = item.system.activities.contents;
    const jump = activities.find(a => a.id === entry.teleport?.activity) ?? null;
    out.push({ name: item.parent.name + ", " + item.name, translated: !!kept?.description && (kept.description !== item.system.description.value),
      conditions: activities.filter(a => a.activation.condition).map(a => ({ shown: a.activation.condition, kept: kept?.activities?.[a.id]?.condition ?? null })),
      triggers: (entry.triggers ?? []).map(t => ({ on: t.on, when: JSON.stringify(t.if ?? {}), does: (t.do ?? []).map(d => d.type) })),
      teleport: entry.teleport ?? null, jump: jump ? selfTeleportOf(jump) : null });
  }
  return out;`;

/** Every key and value expected is in what was read. */
const holds = (read, wanted) => Object.entries(wanted).every(([k, v]) => JSON.stringify(read?.[k]) === JSON.stringify(v));

/** The sweep: a declared arrival near a creature (Pursuit) may have no distance of its own. Returns nothing: each feature is a check, a feature that cannot be read here is named and passed over. */
export async function sweep(ctx, gm) {
  const lost = [], skipped = [];
  let read = 0;
  for ( const [feature, places, rule] of FEATURES ) {
    const found = await gm(READ, { places, translatedBy: TRANSLATED_BY });
    for ( const [i, r] of found.entries() ) {
      const where = `${feature} (${places[i][0]})`;
      if ( r.skip ) { skipped.push(`${where}: ${r.skip}`); continue; }
      read++;
      const recognised = rule.teleport ? (!!r.jump && ((r.jump.distance > 0) || !!rule.teleport.destination) && holds(r.teleport, rule.teleport))
        : (r.triggers ?? []).some(t => (t.on === rule.on) && t.does.includes(rule.does) && rule.when.every(w => t.when.includes(`"${w}"`)));
      const french = r.translated && (rule.teleport || r.conditions.some(c => c.kept && (c.kept !== c.shown)));
      if ( !recognised || !french ) lost.push(where);
      ctx.expect(recognised && french, `${where} — ${r.missing ? "not in its compendium" : `« ${r.name} »${french ? "" : ", NOT TRANSLATED"}: ${rule.teleport
        ? `${JSON.stringify(r.teleport)}, ${r.jump?.distance ? `up to ${r.jump.distance} ${r.jump.units}` : "no distance of its own"}` : r.triggers.map(t => `${t.on} ${t.when} → ${t.does}`).join("; ") || "no rule"}`}`);
    }
  }
  for ( const s of skipped ) ctx.log(`passed over: ${s}`);
  ctx.log(`sweep: ${read} translated sheets read for ${FEATURES.length} features, ${skipped.length} passed over; not recognised: ${lost.join("; ") || "none"}`);
}

export default {
  name: "§889 — on a French sheet, a monster's Advantage by its condition and a teleport that quotes its target",
  scene: "Arène des refus",

  async run(ctx) {
    const k = await setUp(ctx, ["Mage des refus", "Mannequin des refus"], { settings: { reactionPrompts: "off" } });
    if ( !k ) return;
    const [mage, dummy] = k.tokens;
    if ( (await k.gm(`return game.i18n.lang;`)) !== "fr" ) { ctx.log("French client required (LANGUE=fr): not applicable"); return; }
    await sweep(ctx, k.gm);
    const home = await ctx.position(mage), g = k.grid;
    const actors = [];
    ctx.restore(() => k.gm(`const gone = args.actors.filter(id => game.actors.has(id)); if ( gone.length ) await Actor.deleteDocuments(gone); return true;`, { actors }));
    const bring = async (id, identifier, cols, rows) => {
      const c = await k.gm(`const pack = game.packs.get(args.pack);
        if ( !pack?.index.has(args.id) ) return null;
        const actor = await game.actors.importFromCompendium(pack, args.id, {}, { renderSheet: false });
        const data = await actor.getTokenDocument({ x: args.x, y: args.y, hidden: false });
        const [token] = await canvas.scene.createEmbeddedDocuments("Token", [data.toObject()]);
        const { contentOf, identifierOf } = await import("/modules/dnd5e-combat/scripts/adapter/content/content.mjs");
        const item = token.actor.items.find(i => identifierOf(i).id === args.identifier);
        const activity = item?.system.activities.contents[0];
        const entry = item ? contentOf(item).entry : null;
        return { actor: actor.id, id: token.id, name: token.name, actorId: token.actorId, item: item?.id ?? null, itemName: item?.name ?? null,
          condition: activity?.activation?.condition ?? "", special: activity?.target?.affects?.special ?? "",
          teleport: entry?.teleport ?? null, moments: (entry?.triggers ?? []).map(t => t.on) };`,
      { pack: MM, id, identifier, x: home.x + (cols * g), y: home.y + (rows * g) });
      if ( c?.actor ) actors.push(c.actor);
      return c;
    };

    const shark = await bring("mmHunterShark000", "bite", 8, -4);
    if ( !shark ) { ctx.log("Monster Manual missing: not applicable"); return; }
    ctx.expect(/Avantage/i.test(shark.condition), `${shark.name}, « ${shark.itemName} »: the sheet is translated (« ${shark.condition} »)`);
    ctx.expect(shark.moments.includes("preAttackRoll"), `its Advantage is read all the same (${shark.moments.join(", ") || "nothing"})`);
    // The Mannequin in contact, east of the shark (a Large creature).
    await k.put(dummy, home.x + (10 * g), home.y - (4 * g));
    await k.fight([shark, dummy]);
    const max = await k.gm(`const hp = canvas.scene.tokens.get(args.id).actor.system.attributes.hp; return hp.effectiveMax ?? hp.max;`, { id: dummy.id });
    const bite = async hp => {
      await ctx.setHp(dummy, hp);
      await pause(600);
      const known = await k.gm(`return game.messages.contents.map(m => m.id);`);
      const u = await k.use(shark, shark.item, null, [dummy], {}, { wait: 1200 });
      return k.gm(`const m = game.messages.contents.filter(m => !args.known.includes(m.id)).reverse().find(m => (m.type === "attack") && (m.speaker.token === args.id));
        return { made: !!m?.rolls?.[0], advantage: m?.rolls?.[0]?.hasAdvantage ?? null, formula: m?.rolls?.[0]?.formula ?? null, error: args.error };`, { known, id: shark.id, error: u.error ?? null });
    };
    const unhurt = await bite(max);
    ctx.expect(unhurt.made && (unhurt.advantage === false), `a target at full Hit Points: a plain roll (${JSON.stringify(unhurt)})`);
    const hurt = await bite(max - 1);
    ctx.expect(hurt.made && (hurt.advantage === true), `a target that lost 1 Hit Point: Advantage (${JSON.stringify(hurt)})`);
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;

    await k.gm(`await canvas.scene.deleteEmbeddedDocuments("Token", [args.id]); return true;`, { id: shark.id });
    const worg = await bring("mmDireWorg000000", "warp-step", 8, -4);
    ctx.expect(/rayon/i.test(worg.special), `${worg.name}, « ${worg.itemName} »: the sheet is translated (« ${worg.special} »)`);
    ctx.expect(worg.teleport?.passengers?.count === 1, `it is a teleport that takes one creature along (${JSON.stringify(worg.teleport)})`);
    const from = await ctx.position(worg);
    const go = { x: from.x - (3 * g), y: from.y };
    const near = await ctx.engine("teleport", { tokenId: worg.id, itemId: worg.item, ...go }).catch(err => ({ error: err.message }));
    await pause(1500);
    const at = await ctx.position(worg);
    ctx.expect(near?.accepted && (at.x === go.x) && (at.y === go.y), `3 squares (15 ft): it teleports (${near?.error ?? `${(at.x - from.x) / g} square(s)`})`);
    // The Core counts between the nearest squares of the two spaces: a creature w squares wide, moved by n, goes n - w + 1 squares far.
    const beyond = 6 + (await k.gm(`return canvas.scene.tokens.get(args.id).width;`, { id: worg.id }));
    const far = await ctx.engine("teleport", { tokenId: worg.id, itemId: worg.item, x: at.x + (beyond * g), y: at.y }).catch(err => ({ error: err.message }));
    await pause(1000);
    const still = await ctx.position(worg);
    ctx.expect(!far?.error && !far?.accepted && (still.x === at.x), `${beyond} squares (35 ft between the two spaces, range 30 ft): refused, it stays (${far?.error ?? JSON.stringify(far?.accepted ?? null)})`);
    await k.noErrors();
  }
};
