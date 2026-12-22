/**
 * Issue #463, steps 2 and 3: Polymorph transforms the target after a failed save, and gives the true form back (`players: true`,
 * « Arène des sorts », in a combat). The saves are forced (1 or 20); the forms are picked in dnd5e's own list.
 *  1. a linked NPC (CR 2) fails: the GM gets the list, held to Beasts of CR 2 at most; Dire Wolf: image, size, Temporary Hit Points, place
 *     in the combat; Concentration broken: true form, Hit Points lost under the form kept, temporary sheet gone;
 *  2. contrary: the save succeeds, no list, no form;
 *  3. the list closed: nothing changes, the Concentration holds, the chat says so;
 *  4. a summoned creature without a Challenge Rating: refused with the reason, the list comes back; then forced;
 *  5. a character (level 1, no CR): the limit is its level; spell ended by the effect removed by hand;
 *  6. an unlinked NPC that concentrates itself: its own Concentration holds through the form and the return, with what it sustains;
 *  7. a creature already in another form: no list, nothing changed;
 *  8. the caster on itself: its Concentration lives in the form; broken there, true form and no Concentration left;
 *  9. dnd5e's « Restore », then the spell ends: one return only, no error;
 * 10. the duration runs out (world time);
 * 11. the caster belongs to a player: the list opens at the player's client, not at the GM's.
 * Puts back: ownership, forms, effects, Hit Points, combat, world time, lent spells, the unlinked token.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const WOLF = "Compendium.dnd-monster-manual.actors.Actor.mmDireWolf000000";
const PLAYER = "claude player";
const pause = ms => new Promise(r => setTimeout(r, ms));

const BROWSER = `const b = [...foundry.applications.instances.values()].find(a => a.rendered && a.constructor.name === "CompendiumBrowser");`;
/** dnd5e's list on the client that runs this: its locked filters; `pick`: a uuid chosen, or "" to close it. */
const LIST = `${BROWSER} if ( !b ) return null;
  const f = b.options.filters?.locked?.additional ?? {};
  if ( args.pick !== null ) { if ( args.pick ) b.selected.add(args.pick); await b.close(); }
  return { max: f.cr?.max, types: Object.keys(f.type ?? {}) };`;

export default {
  name: "issue 463 — Polymorph: the form chosen after a failed save, the true form at the end of the spell",
  scene: ARENE_SORTS.name,
  players: true,

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 30000, args, code }))?.result;
    const { sceneId } = await ctx.scene();
    const [caster, big, hero, undead] = [await ctx.token("Lanceur"), await ctx.token("Grande cible"), await ctx.token("Héros"), await ctx.token("Mort-vivant")];
    for ( const t of [caster, big, hero] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); }
    const polymorph = await ctx.ensureItem(caster, PHB + "phbsplPolymorph0", { system: { method: "atwill" } });
    const wolf = await script("const w = await fromUuid(args.w); return w ? { cr: w.system.details.cr, hp: w.system.attributes.hp.max } : null;", { w: WOLF });
    if ( !ctx.expect(!!wolf, "Dire Wolf found in the Monster Manual") ) return;
    const noCr = await script(`for ( const p of game.packs.filter(p => p.documentName === "Actor") ) {
        const i = [...await p.getIndex({ fields: ["system.details.cr", "system.details.type.value"] })].find(x => x.type === "npc" && x.system?.details?.type?.value === "beast" && (x.system.details.cr === null));
        if ( i ) return i.uuid; } return null;`);

    const state = id => script(`const t = canvas.scene.tokens.get(args.id); if ( !t?.actor ) return null; const a = t.actor;
      return { name: t.name, actor: a.id, shaped: !!a.isPolymorphed, width: t.width, img: t._source.texture.src.split("/").pop(), drawn: (t.texture.src ?? "").split("/").pop(), hp: a.system.attributes.hp.value, temp: a.system.attributes.hp.temp ?? 0,
        held: a.effects.filter(e => e.getFlag("dnd5e-combat", "polymorph")).map(e => e.getFlag("dnd5e", "dependentOn") ?? null), conc: [...a.concentration.effects].map(e => e.uuid),
        combat: !!game.combat?.combatants.find(c => c.tokenId === t.id && c.token) };`, { id });
    const until = async (read, test, ms=15000) => {
      let v = null;
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(400) ) { v = await read(); if ( test(v) ) break; }
      return v;
    };
    const atGM = (pick=null) => script(LIST, { pick });
    const atPlayer = (pick=null) => ctx.asPlayer(LIST, { pick });
    const sheets = () => script("return game.actors.filter(a => a.isPolymorphed).map(a => a.name);");
    const endConcentration = id => script("await canvas.scene.tokens.get(args.id).actor.endConcentration(); return true;", { id });
    const said = since => script(`return game.messages.contents.filter(m => m.timestamp >= args.since).map(m => m.content.replace(/<[^>]+>/g, "")).filter(t => /polymorph/i.test(t));`, { since });

    const clean = async () => {
      await script(`for ( const a of [...foundry.applications.instances.values()] ) if ( ["CompendiumBrowser", "DialogV2"].includes(a.constructor.name) ) await a.close();
        const c = canvas.scene.tokens.get(args.c); await c.actor.endConcentration(); await new Promise(r => setTimeout(r, 2500));
        for ( const t of [...canvas.scene.tokens] ) if ( t.actor?.isPolymorphed ) await t.actor.revertOriginalForm({ renderSheet: false });
        await c.actor.endConcentration(); return true;`, { c: caster.id });
    };
    ctx.restore(clean);
    /** Casts on the target with a forced save, and waits for its end. */
    const cast = async (targetId, face=1) => {
      await ctx.engine("rigD20", { face, count: 1 });
      const used = await ctx.use({ tokenId: caster.id, itemId: polymorph, activityType: "save", targetTokenIds: [targetId], consume: false });
      return used;
    };
    /** The « willing? » window at the GM's, when the target is not an enemy: refused, the save is rolled. */
    const unwilling = () => script(`const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.querySelector('button[data-action="pick1"]')); w?.element.querySelector('button[data-action="pick0"]').click(); return !!w;`);
    const list = side => until(async () => { const l = await side(); if ( !l ) await unwilling(); return l; }, v => !!v, 25000);
    const castFor = async (targetId, face, side=atGM) => {
      const using = cast(targetId, face);
      const l = await list(side);
      await using;
      return l;
    };

    await script(`await Combat.implementation.create({ scene: canvas.scene.id, active: true }).then(c => c.createEmbeddedDocuments("Combatant",
      args.ids.map(id => ({ tokenId: id, sceneId: canvas.scene.id, actorId: canvas.scene.tokens.get(id).actorId })))); return true;`, { ids: [caster.id, big.id, hero.id] });
    ctx.restore(() => script("for ( const c of [...game.combats] ) if ( c.scene?.id === canvas.scene.id ) await c.delete(); return true;"));

    // 1. A linked NPC.
    const before = await state(big.id);
    let l = await castFor(big.id, 1);
    if ( !ctx.expect((l?.max === 2) && (l.types.join() === "beast"), `1. the GM gets the list, Beasts of CR 2 at most (${JSON.stringify(l)})`) ) return;
    await atGM(WOLF);
    let s = await until(() => state(big.id), v => v?.held.length);
    ctx.expect(s?.shaped && /dire-wolf/i.test(s.img) && (s.temp === wolf.hp), `1. Dire Wolf: image and ${wolf.hp} Temporary Hit Points (${JSON.stringify(s)})`);
    await pause(2500);
    const drawn = await state(big.id);
    ctx.expect(/dire-wolf/i.test(drawn.drawn), `1. the wolf is what the scene shows once the token is animated (${drawn.drawn})`);
    ctx.expect(s.combat && (s.hp === before.hp), "1. its place in the combat and its Hit Points kept");
    ctx.expect(s.held.length === 1 && (s.held[0] === (await state(caster.id)).conc[0]), "1. one effect, tied to the caster's Concentration");
    await script(`await canvas.scene.tokens.get(args.id).actor.update({ "system.attributes.hp.value": args.hp }, { dnd5e: { concentrationCheck: false } }); return true;`, { id: big.id, hp: before.hp - 7 });
    await endConcentration(caster.id);
    await until(() => state(big.id), v => v && !v.shaped);
    await pause(2500);
    s = await state(big.id);
    ctx.expect(!s.shaped && (s.actor === before.actor) && (s.drawn === before.drawn) && (s.img === before.img) && (s.width === before.width), `1. Concentration broken: true form (${JSON.stringify(s)})`);
    ctx.expect((s.hp === before.hp - 7) && !(s.temp > 0) && s.combat, "1. Hit Points lost under the form kept, no Temporary Hit Points left, still in the combat");
    ctx.expect(!(await sheets()).length, "1. the temporary sheet is gone");

    // 2. A successful save.
    await clean();
    await cast(big.id, 20);
    l = await until(atGM, v => !!v, 6000);
    ctx.expect(!l && !(await state(big.id)).shaped, "2. a successful save: no list, no form");

    // 3. The list closed.
    await clean();
    let since = Date.now();
    await castFor(big.id, 1);
    await atGM("");
    await pause(2500);
    const lines = await said(since);
    ctx.expect(!(await state(big.id)).shaped && (await state(caster.id)).conc.length === 1, "3. the list closed: no form, the Concentration holds");
    ctx.expect(lines.some(t => /no form chosen/i.test(t)), `3. the chat says so (${lines.join(" | ").slice(0, 200)})`);

    // 4. No Challenge Rating.
    if ( !noCr ) ctx.log("4. no Beast without a Challenge Rating in the compendiums: not played");
    else {
      const refusal = action => script(`const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.querySelector('button[data-action="go"]'));
        if ( !w ) return null; const text = w.element.textContent.replace(/\\s+/g, " ").trim(); w.element.querySelector('button[data-action="' + args.action + '"]').click(); return text;`, { action });
      await clean();
      await castFor(big.id, 1);
      await atGM(noCr);
      const reason = await until(() => refusal("cancel"), v => !!v);
      ctx.expect(/Challenge Rating/i.test(reason ?? ""), `4. a creature without a Challenge Rating is refused (${reason})`);
      l = await until(atGM, v => !!v);
      ctx.expect(!!l && !(await state(big.id)).shaped, "4. the list comes back, nothing transformed");
      await atGM(noCr);
      await until(() => refusal("go"), v => !!v);
      s = await until(() => state(big.id), v => v?.shaped);
      ctx.expect(!!s?.shaped, "4. forced: the target is transformed");
    }

    // 5. A character, the effect removed by hand.
    await clean();
    l = await castFor(hero.id, 1);
    ctx.expect(l?.max === 1, `5. a level 1 character: CR 1 at most (${JSON.stringify(l)})`);
    await atGM(WOLF);
    s = await until(() => state(hero.id), v => v?.held.length);
    ctx.expect(!!s?.shaped, "5. the character is transformed");
    await script(`const a = canvas.scene.tokens.get(args.id).actor; await a.effects.find(e => e.getFlag("dnd5e-combat", "polymorph"))?.delete(); return true;`, { id: hero.id });
    s = await until(() => state(hero.id), v => v && !v.shaped);
    ctx.expect(s && !s.shaped && (s.actor === hero.actorId), "5. the effect removed by hand: true form");

    // 6. An unlinked NPC, itself concentrating.
    await clean();
    const loose = await script(`const t = canvas.scene.tokens.get(args.id).toObject(); delete t._id; t.actorLink = false; t.name = "Unlinked463"; t.x += 4 * canvas.grid.size;
      const [n] = await canvas.scene.createEmbeddedDocuments("Token", [t]); await n.actor.update({ "system.details.cr": 3 });
      const [e] = await n.actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Own concentration", img: "icons/svg/aura.svg", statuses: ["concentrating"], type: n.actor.effects.documentClass.TYPES?.includes("concentrating") ? "concentrating" : "base" }]);
      const [d] = await canvas.scene.tokens.get(args.big).actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Sustained463", img: "icons/svg/aura.svg", flags: { dnd5e: { dependentOn: e.uuid } } }]);
      return { id: n.id, conc: n.actor.concentration.effects.size, d: d.uuid };`, { id: undead.id, big: big.id });
    ctx.restore(() => script(`await canvas.scene.deleteEmbeddedDocuments("Token", canvas.scene.tokens.filter(t => /463/.test(t.name)).map(t => t.id));
      const a = canvas.scene.tokens.get(args.big).actor; await a.deleteEmbeddedDocuments("ActiveEffect", a.effects.filter(e => e.name === "Sustained463").map(e => e.id)); return true;`, { big: big.id }));
    if ( ctx.expect(loose?.conc === 1, `6. the unlinked NPC concentrates (${JSON.stringify(loose)})`) ) {
      l = await castFor(loose.id, 1);
      ctx.expect(l?.max === 3, `6. its own token's CR counts (${JSON.stringify(l)})`);
      await atGM(WOLF);
      s = await until(() => state(loose.id), v => v?.held.length);
      ctx.expect(s?.shaped && s.conc.length === 1, `6. transformed, its Concentration holds (${JSON.stringify(s)})`);
      await endConcentration(caster.id);
      const back = await until(() => script(`const t = canvas.scene.tokens.find(t => /Unlinked463/.test(t.name)); const d = await fromUuid(args.d);
        return t ? { id: t.id, name: t.name, shaped: !!t.actor.isPolymorphed, conc: [...t.actor.concentration.effects].map(e => e.uuid), sustained: d?.getFlag("dnd5e", "dependentOn") ?? null } : null;`, { d: loose.d }),
      v => v && !v.shaped && (v.sustained === v.conc[0]));
      ctx.expect(back && !back.shaped && back.name === "Unlinked463", `6. true form (${JSON.stringify(back)})`);
      ctx.expect(back?.conc.length === 1 && (back.sustained === back.conc[0]), "6. its Concentration goes on, what it sustains hangs on the new token");
    }

    // 7. Already in another form.
    await clean();
    await script("await canvas.scene.tokens.get(args.id).actor.transformInto(await fromUuid(args.w), undefined, { renderSheet: false }); return true;", { id: big.id, w: WOLF });
    since = Date.now();
    await cast(big.id, 1);
    l = await until(atGM, v => !!v, 6000);
    s = await state(big.id);
    ctx.expect(!l && s.shaped && !s.held.length, `7. already in another form: no list, nothing changed (${JSON.stringify(s)})`);
    ctx.expect((await said(since)).some(t => /already has another form/i.test(t)), "7. the GM is told");

    // 8. The caster on itself.
    await clean();
    l = await castFor(caster.id, 1);
    await atGM(WOLF);
    s = await until(() => state(caster.id), v => v?.held.length);
    ctx.expect(s?.shaped && s.conc.length === 1 && (s.held[0] === s.conc[0]), `8. on oneself: the Concentration lives in the form (${JSON.stringify(s)})`);
    await endConcentration(caster.id);
    s = await until(() => state(caster.id), v => v && !v.shaped);
    await pause(1500);
    s = await state(caster.id);
    ctx.expect(!s.shaped && (s.actor === caster.actorId) && !s.conc.length, `8. broken in the form: true form, no Concentration left (${JSON.stringify(s)})`);

    // 9. « Restore » and the end of the spell together.
    await clean();
    await castFor(big.id, 1);
    await atGM(WOLF);
    await until(() => state(big.id), v => v?.held.length);
    await script(`const a = canvas.scene.tokens.get(args.id).actor; const c = canvas.scene.tokens.get(args.c).actor;
      await Promise.all([a.revertOriginalForm({ renderSheet: false }), c.endConcentration()]); return true;`, { id: big.id, c: caster.id });
    await pause(2500);
    s = await state(big.id);
    ctx.expect(!s.shaped && (s.actor === before.actor) && !(await sheets()).length, "9. restored while the spell ends: one return, no sheet left");

    // 10. The duration.
    await clean();
    await castFor(big.id, 1);
    await atGM(WOLF);
    await until(() => state(big.id), v => v?.held.length);
    await script("for ( const c of [...game.combats] ) if ( c.scene?.id === canvas.scene.id ) await c.delete(); return true;");
    const time = await script("const t = game.time.worldTime; await game.time.advance(3700); return t;");
    ctx.restore(() => script("await game.time.advance(args.t - game.time.worldTime); return true;", { t: time }));
    s = await until(() => state(big.id), v => v && !v.shaped);
    ctx.expect(s && !s.shaped, `10. one hour later: true form (${JSON.stringify(s)})`);

    // 11. The caster's player chooses.
    await clean();
    const owner = await script("return { map: game.actors.get(args.a)._source.ownership, user: game.users.getName(args.name)?.id ?? null };", { a: caster.actorId, name: PLAYER });
    ctx.restore(() => script("await game.actors.get(args.a).update({ ownership: args.map }, { recursive: false, diff: false }); return true;", { a: caster.actorId, map: owner.map }));
    await script("await game.actors.get(args.a).update({ ownership: { ...args.map, [args.user]: 3 } }, { recursive: false, diff: false }); return true;", { a: caster.actorId, ...owner });
    const ready = await until(() => ctx.asPlayer(`const sc = game.scenes.get(args.scene); if ( canvas.scene?.id !== sc.id ) { await sc.view(); await new Promise(r => setTimeout(r, 4000)); }
      return !game.user.isGM && !!canvas.tokens.get(args.c)?.actor?.isOwner;`, { scene: sceneId, c: caster.id }), v => v === true);
    if ( !ctx.expect(ready === true, "11. a player's client owns the caster") ) return;
    l = await castFor(big.id, 1, atPlayer);
    ctx.expect(!!l && !(await atGM()), `11. the list opens at the player's client, not at the GM's (${JSON.stringify(l)})`);
    await atPlayer(WOLF);
    s = await until(() => state(big.id), v => v?.held.length);
    ctx.expect(s?.shaped && /dire-wolf/i.test(s.img), `11. the player's choice is applied by the GM (${JSON.stringify(s)})`);
    await endConcentration(caster.id);
    s = await until(() => state(big.id), v => v && !v.shaped);
    ctx.expect(s && !s.shaped, "11. true form at the end of the spell");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? `: ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 400)}` : ""}`);
  }
};
