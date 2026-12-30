/**
 * Issue #476 — Spirit Guardians, Player's Handbook 3.0.0: who gets the halved Speed. The caster designates the creatures it leaves
 * unaffected; the engine spares the caster's allies for the replayed save, and the halved Speed, laid by dnd5e's own region behavior
 * (`dnd5e.applyActiveEffect`, from the utility activity « Cast Spell », `tevaatMC9LZxVPLS`), must follow the same judgement.
 * Scene « Arène des sorts »: the Lanceur casts through the engine as a click does (dnd5e lays the attached Emanation); at the cast the
 * Allié (friendly) and the Cible (hostile) stand within 15 ft, the Héros (friendly) is outside.
 *  1. the laid region's behaviors (type, dispositions, effects) and the tokens' dispositions;
 *  2. the Cible has the halved Speed;
 *  3. the Allié does not, its Speed is unchanged;
 *  4. the Lanceur does not either;
 *  5. here the caster is never asked whom to spare (setting `never`): every creature follows the default rule, by its side. The question, and
 *     an answer that outlives a change of side, are `spirit-guardians-choice` and `spirit-guardians-choice-settings` (step 2);
 *  6. the Héros walks in after the cast: no effect, Speed unchanged;
 *  7. the Lanceur walks towards the Cible and the Allié, both outside: the Emanation reaches both, only the Cible is slowed;
 *     The Allié made hostile inside is slowed at once; friendly again, it no longer is; the same by its faction (a relation made hostile,
 *     then a grudge on the scene, which leaves its disposition alone), the effect created once each time;
 *  8. the Cible, a hostile creature, casts it: the Allié (its enemy) is slowed, the Cible voisine (its own side) and itself are not;
 *  9. no spared creature had the effect even for a moment: every effect created is noted on the GM client.
 * Everything is read on the live documents of the GM client. Puts back: regions, effects, the lent spells, positions, Hit Points, settings, factions.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { watchWindows } from "../lib/faerun-f3.mjs";

const SPELL = "Compendium.dnd-players-handbook.spells.Item.phbsplSpiritGuar";
const CAST = "tevaatMC9LZxVPLS";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Spirit Guardians 3.0.0 — the halved Speed spares the caster and its allies (#476)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Allié", "Cible", "Héros", "Cible voisine"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const all = await Promise.all(names.map(n => ctx.token(n)));
    const [caster, ally, foe, late, foeAlly] = all;
    const grid = ARENE_SORTS.grid;
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 15000 }))?.result;

    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t),
      disposition: await script(`return canvas.scene.tokens.get(args.id).disposition;`, { id: t.id }) });
    const before = await script(`return { regions: canvas.scene.regions.map(r => r.id),
      effects: Object.fromEntries(args.ids.map(id => [id, canvas.scene.tokens.get(id).actor.effects.map(e => e.id)])) };`, { ids: all.map(t => t.id) });
    const lent = new Map();
    // Concentration first (its end removes the region and the effects dnd5e laid), then whatever is left.
    const clear = async () => {
      const wipe = only => script(`let n = 0;
        for ( const [id, kept] of Object.entries(args.effects) ) {
          const actor = canvas.scene.tokens.get(id)?.actor;
          const ids = actor?.effects.filter(e => !kept.includes(e.id) && (!args.only || e.statuses.has(args.only))).map(e => e.id) ?? [];
          if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
          n += ids.length;
        }
        return n;`, { effects: before.effects, only });
      await wipe("concentrating");
      await pause(1500);
      await script(`const ids = canvas.scene.regions.filter(r => !args.regions.includes(r.id)).map(r => r.id);
        if ( ids.length ) await canvas.scene.deleteEmbeddedDocuments("Region", ids); return ids.length;`, { regions: before.regions });
      await pause(1000);
      await wipe(null);
    };
    const move = async (t, x, y, elevation=0) => { await ctx.call("move-token", { tokenId: t.id, x, y, elevation }); await pause(1500); };
    const choice = await ctx.engine("setting", { key: "zoneChoice", value: "never" });
    const factions = await ctx.engine("factions", { op: "snapshot" });
    ctx.restore(async () => {
      await ctx.engine("factions", { op: "restore", value: factions.value, clear: true });
      await ctx.engine("factions", { op: "assign", tokenIds: [ally.id, caster.id], faction: null });
      await script(`if ( window.das476 ) { Hooks.off("createActiveEffect", window.das476.hook); delete window.das476; } return true;`);
      await clear();
      for ( const [actorId, itemId] of lent ) {
        await ctx.call("remove-embedded-item", { documentType: "Actor", id: actorId, itemId }).catch(err => ctx.log(`lent spell not removed: ${err.message}`));
      }
      await script(`await canvas.scene.tokens.get(args.id).update({ disposition: args.value }); return true;`, { id: ally.id, value: homes.get(ally.id).disposition });
      for ( const t of all ) {
        const { pos, hp } = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation }).catch(err => ctx.log(`${t.name} not put back: ${err.message}`));
        await ctx.setHp(t, hp);
      }
      await ctx.engine("setting", { key: "zoneChoice", value: choice?.before ?? "never" });
      await pause(800);
    });
    // 9. Every effect laid by a region behavior from now on, even one removed at once.
    await script(`const born = [];
      window.das476 = { born, hook: Hooks.on("createActiveEffect", e => {
        const from = String(e.system?.origin?.behavior ?? e.origin ?? "");
        if ( from.includes(".RegionBehavior.") ) born.push({ actor: e.parent?.uuid, region: from.split(".RegionBehavior.")[0].split(".").pop() });
      }) }; return true;`);

    /** Disposition, walking Speed, and the effects a token has gained since the start of the scenario. */
    const read = t => script(`const token = canvas.scene.tokens.get(args.id);
      return { actor: token.actor.uuid, disposition: token.disposition, walk: token.actor.system.attributes.movement.walk,
        gained: token.actor.effects.filter(e => !args.kept.includes(e.id)).map(e => ({ name: e.name, origin: e.origin ?? null,
          behavior: e.system?.origin?.behavior ?? null })) };`, { id: t.id, kept: before.effects[t.id] });
    const slowedBy = (state, region) => state.gained.filter(e => [e.origin, e.behavior].some(u => region?.behaviors.some(b => b.uuid === u))).length > 0;
    const start = new Map();
    /** Slowed: the area's effect and half the Speed. Spared: neither. */
    const expectSlowed = async (t, region, yes, what) => {
      const now = await read(t);
      const was = start.get(t.id).walk;
      ctx.log(`${t.name}: disposition ${now.disposition}, Speed ${was} → ${now.walk}, gained ${JSON.stringify(now.gained)}`);
      ctx.expect((slowedBy(now, region) === yes) && (now.walk === (yes ? was / 2 : was)), `${what} (effect ${slowedBy(now, region)}, Speed ${was} → ${now.walk})`);
    };
    const insideNow = region => script(`return Array.from(canvas.scene.regions.get(args.id)?.tokens ?? []).map(t => t.name);`, { id: region?.id ?? "" });
    /** Lends the spell, at will. */
    const lend = async who => {
      const { data } = await ctx.call("get-compendium-entry", { uuid: SPELL });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.system.method = "atwill";
      itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: SPELL } };
      lent.set(who.actorId, (await ctx.call("upsert-actor-item", { actorId: who.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: SPELL } })).id);
    };
    /** Casts as a click does, watching the windows; the engine's own are left on their default answer. */
    const cast = async who => {
      const watch = watchWindows(ctx, (record, buttons) => (buttons.some(b => b.action === "ok") ? "ok" : null));
      await pause(1000);   // the watch's first pass only notes the windows already open
      let used;
      try { used = await ctx.engine("use", { tokenId: who.id, itemId: lent.get(who.actorId), activityId: CAST }); await pause(5000); }
      finally { await watch.stop(); }
      const region = await script(`const r = canvas.scene.regions.get(args.id);
        if ( !r ) return null;
        return { id: r.id, inside: Array.from(r.tokens).map(t => t.name), area: r.flags["dnd5e-combat"]?.area ?? null,
          behaviors: r.behaviors.map(b => ({ uuid: b.uuid, type: b.type, disabled: b.disabled, dispositions: Array.from(b.system.dispositions ?? []),
            effects: Array.from(b.system.effects ?? []) })) };`, { id: used?.regions?.[0]?.id ?? "" });
      ctx.log(`${who.name} casts: region ${JSON.stringify(region)}; windows ${JSON.stringify(watch.seen)}`);
      return region;
    };

    // ---- Setting up: the Allié and the Cible 2 squares (10 ft) from the Lanceur, the others far away ----
    const c = homes.get(caster.id).pos;
    await move(ally, c.x, c.y + 2 * grid);
    await move(foe, c.x + 2 * grid, c.y);
    await move(late, c.x + 8 * grid, c.y + 2 * grid);
    await move(foeAlly, c.x + 16 * grid, c.y);
    await lend(caster);
    const activity = await script(`const a = canvas.scene.tokens.get(args.id).actor.items.get(args.item)?.system.activities.get(args.activity);
      return a ? { name: a.name, type: a.type, affects: a.target.affects.toObject?.() ?? { ...a.target.affects } } : null;`,
    { id: caster.id, item: lent.get(caster.actorId), activity: CAST });
    if ( !activity ) { ctx.log(`no activity ${CAST} (form before 3.0.0): not applicable`); return; }
    ctx.log(`activity: ${JSON.stringify(activity)}`);
    for ( const t of all ) start.set(t.id, await read(t));
    const side = t => start.get(t.id).disposition;

    // The Lanceur in a faction of its own, without any relation (the dispositions decide until point 7): the area notes its side at the cast.
    const { id: own } = await ctx.engine("factions", { op: "add", name: "Caster (test)" });
    await ctx.engine("factions", { op: "assign", tokenIds: [caster.id], faction: own });

    // ---- The Lanceur's cast ----
    const region = await cast(caster);
    // 1.
    ctx.expect(!!region?.behaviors.some(b => b.type === "dnd5e.applyActiveEffect"), `1. the region carries dnd5e's behavior (${region?.behaviors.map(b => `${b.type}, dispositions [${b.dispositions.join(", ")}]`).join(" ; ") || "none"})`);
    ctx.expect([ally, late].every(t => side(t) === side(caster)) && [foe, foeAlly].every(t => side(t) === -side(caster)),
      `1. dispositions: ${all.map(t => `${t.name} ${side(t)}`).join(", ")}`);
    ctx.expect(["Allié", "Cible"].every(n => region?.inside.includes(n)) && !region?.inside.includes("Héros"), `1. inside the region at the cast: ${region?.inside.join(", ")}`);
    // 2, 3, 4.
    await expectSlowed(foe, region, true, "2. the enemy is slowed");
    await expectSlowed(ally, region, false, "3. the ally is not slowed");
    await expectSlowed(caster, region, false, "4. the caster is not slowed");

    // 6. The ally who walks in later.
    await move(late, c.x + 2 * grid, c.y + 2 * grid);
    await pause(2500);
    const entered = await insideNow(region);
    ctx.expect(entered.includes("Héros"), `6. the Héros walked in (inside now: ${entered.join(", ")})`);
    await expectSlowed(late, region, false, "6. the ally who walks in is not slowed");

    // 7. The Cible and the Allié out of the area, then the Lanceur walks towards them.
    await move(foe, c.x + 6 * grid, c.y);
    await move(ally, c.x + 6 * grid, c.y + 2 * grid);
    await pause(2000);
    const left = await insideNow(region);
    ctx.expect(!left.includes("Cible") && !left.includes("Allié"), `7. before the move, both are outside (inside: ${left.join(", ")})`);
    await expectSlowed(foe, region, false, "7. out of the area, the enemy has its Speed back");
    await move(caster, c.x + 4 * grid, c.y);
    await pause(3000);
    const reached = await insideNow(region);
    ctx.expect(reached.includes("Cible") && reached.includes("Allié"), `7. the caster's move brings the Emanation onto both (inside: ${reached.join(", ")})`);
    await expectSlowed(foe, region, true, "7. the enemy reached by the Emanation is slowed");
    await expectSlowed(ally, region, false, "7. the ally reached by the Emanation is not");
    await expectSlowed(caster, region, false, "7. the caster still is not");

    const turn = async value => { await script(`await canvas.scene.tokens.get(args.id).update({ disposition: args.value }); return true;`, { id: ally.id, value }); await pause(2000); };
    await turn(-side(ally));
    await expectSlowed(ally, region, true, "7. the ally turned hostile inside is slowed");
    await turn(side(ally));
    await expectSlowed(ally, region, false, "7. friendly again, it no longer is");
    const turned = (await script(`return window.das476.born.filter(b => b.actor === args.actor).length;`, { actor: start.get(ally.id).actor }));
    ctx.expect(turned === 1, `7. the effect was created once on it, by the change of side (${turned})`);
    const forget = () => script(`const { born } = window.das476; born.splice(0, born.length, ...born.filter(b => b.actor !== args.actor)); return true;`, { actor: start.get(ally.id).actor });
    await forget();

    // The same by the factions: a relation made hostile, then a grudge noted on the scene (the disposition does not move).
    const { id: other } = await ctx.engine("factions", { op: "add", name: "Side change (test)" });
    await ctx.engine("factions", { op: "assign", tokenIds: [ally.id], faction: other });
    const relate = async relation => { await ctx.engine("factions", { op: "relation", a: other, b: own, relation }); await pause(2000); };
    const once = async what => {
      const n = await script(`return window.das476.born.filter(b => b.actor === args.actor).length;`, { actor: start.get(ally.id).actor });
      ctx.expect(n === 1, `7. the effect was created once, by ${what} (${n})`);
      await forget();
    };
    await relate("allied");
    await expectSlowed(ally, region, false, "7. in an allied faction, the ally is not slowed");
    await relate("hostile");
    await expectSlowed(ally, region, true, "7. its faction made hostile, it is slowed");
    await once("the relation");
    await relate("allied");
    await turn(side(ally));
    await expectSlowed(ally, region, false, "7. its faction allied again, it no longer is");
    const grudge = clear => script(`await game.modules.get("dnd5e-combat").api.factions.grudge(args.a, args.b, { clear: args.clear }); return true;`, { a: other, b: own, clear });
    await grudge(false); await pause(2000);
    ctx.expect((await read(ally)).disposition === side(ally), "7. the grudge leaves its disposition alone");
    await expectSlowed(ally, region, true, "7. a grudge between the two factions, it is slowed");
    await once("the grudge");
    await grudge(true); await pause(2000);
    await expectSlowed(ally, region, false, "7. the grudge lifted, it no longer is");
    await ctx.engine("factions", { op: "restore", value: factions.value, clear: true });
    await ctx.engine("factions", { op: "assign", tokenIds: [ally.id, caster.id], faction: null });
    await turn(side(ally));
    await forget();

    // 8. A hostile caster: the sides are read from the caster, not from the players.
    await clear();
    await move(caster, c.x, c.y);
    await move(late, c.x, c.y + 4 * grid);
    await move(foe, c.x + 8 * grid, c.y);
    await move(ally, c.x + 8 * grid, c.y + 2 * grid);
    await move(foeAlly, c.x + 10 * grid, c.y);
    await lend(foe);
    const hostile = await cast(foe);
    ctx.expect(["Allié", "Cible voisine"].every(n => hostile?.inside.includes(n)), `8. inside the hostile caster's region: ${hostile?.inside.join(", ")}`);
    await expectSlowed(ally, hostile, true, "8. the hostile caster's enemy is slowed");
    await expectSlowed(foeAlly, hostile, false, "8. the hostile caster's own side is not");
    await expectSlowed(foe, hostile, false, "8. the hostile caster is not");

    // 9.
    const born = await script(`return window.das476?.born ?? [];`);
    const wrong = [[region, [caster, ally, late]], [hostile, [foe, foeAlly]]]
      .flatMap(([r, spared]) => spared.filter(t => born.some(b => (b.region === r?.id) && (b.actor === start.get(t.id).actor))).map(t => t.name));
    ctx.expect((born.length >= 3) && !wrong.length, `9. no spared creature had the effect even for a moment (${born.length} effect(s) created; wrongly: ${wrong.join(", ") || "none"})`);
  }
};
