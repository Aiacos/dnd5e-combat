/**
 * DAS · Animations with BLFX 3.6.3 and its assets pack 02 (1.0.4), proven through Sequencer (`darsh-animations` api.startRecording /
 * stopRecording: the files Sequencer really created). Default arena, Magicien casts, Zombi is the target; spells lent from the Player's
 * Handbook, at will.
 *  1. Sync (forced, BLFX's « Custom Auto-Rec Updates » on for the scenario): Summon Celestial, Summon Dragon, Conjure Elemental,
 *     Animate Objects and Commune are yielded to BLFX — none of our entries left under their names — while the portal and
 *     transmutation spells are sent.
 *  2. The five yielded spells play BLFX's own animation exactly once and nothing of our former entries: Commune by a real use, the
 *     four summons through dnd5e's `dnd5e.postSummon` hook on a temporary token (what dnd5e emits once the creature is placed).
 *  3. Two portal spells (Plane Shift, Tree Stride) and two transmutation spells (Awaken; Telekinesis twice, the repeat without the
 *     cast swirl): the pack 02 portal / circle, once each.
 *  4. A force trap (`darsh-loot.trapFired`): the pack 02 shockwave instead of the plain impact.
 *  5. Nothing of ours or BLFX's is left on the scene afterwards (BLFX's Commune clock lasts its own 60 s).
 * Screenshots (read-only) with `DAS_CAPTURE_DIR`: portal, transmutation circle, Animate Objects, through the bench GM Chrome's port.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const BLFX = "boss-loot-assets-premium";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const PORTAL = "blfx02.area.circle.portal.teleportation.01.internal_loop.color01";
const SIGIL = "blfx02.area.circle.sigil.school.custom.transmutation.01.internal_loop.color01";
const SWIRL = "blfx.spell.cast.swirl1.magic1.light_wheels.1.color1";

/** Per yielded spell: a file only BLFX's own macro plays, and one only our former entry played. */
const YIELDED = {
  "summon-celestial": { uuid: "phbsplSummonCele", blfx: "blfx.spell.template.circle.emanating.aura8.loop.light_rays2.color1", ours: "blfx.spell.cast.impact.holy_light2.color1" },
  "summon-dragon": { uuid: "phbsplSummonDrag", blfx: "blfx.spell.cast.counterspell1.color1", ours: "blfx.spell.impact.thunderous_smite.1.color1" },
  // BLFX's conjuration circle, whatever the element: one run of its macro plays it twice, under the caster and under the elemental.
  "conjure-elemental": { uuid: "phbsplConjureEle", blfx: "blfx.spell.template.circle.school.conjuration1.loop.color1", ours: SWIRL, times: 2 },
  "animate-objects": { uuid: "phbsplAnimateObj", blfx: "blfx.spell.cast.swirl1.magic1.light_wheels.2.color1", ours: SWIRL },
  "commune": { uuid: "phbsplCommune000", blfx: "blfx02.manifestation.channeling.celestial.arcane_symbol.02.internal_loop.color01", ours: "blfx.spell.cast.divination.1.color1" }
};

/** A PNG of a square around a token of the bench's GM page (Page.captureScreenshot with a clip: reads the page, changes nothing). */
async function capture(ctx, name, tokenId) {
  const dir = process.env.DAS_CAPTURE_DIR;
  if ( !dir ) return;
  try {
    const rect = (await ctx.call("run-script", { args: { tokenId }, code: `
      const t = canvas.tokens.get(args.tokenId);
      // Framed windows (the bench opens the settings window to set the level) would hide the canvas.
      for ( const app of [...foundry.applications.instances.values()] ) if ( app.hasFrame && app.rendered ) await app.close({ animate: false });
      for ( const app of Object.values(ui.windows) ) await app.close?.();
      await canvas.animatePan({ x: t.center.x, y: t.center.y, scale: 1, duration: 0 });
      await new Promise(r => setTimeout(r, 200));
      const p = canvas.clientCoordinatesFromCanvas(t.center);
      const half = Math.round(canvas.stage.scale.x * canvas.grid.size * 3);
      return { x: Math.max(0, Math.round(p.x - half)), y: Math.max(0, Math.round(p.y - half)), width: 2 * half, height: 2 * half };` }))?.result;
    const port = process.env.DAS_CAPTURE_CDP ?? { 31426: 9333, 31436: 9334, 31446: 9335 }[new URL(process.env.MCP_URL ?? "http://x").port];
    const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => (t.type === "page") && /\/game/.test(t.url));
    if ( !page ) return ctx.log(`capture ${name}: no game page on ${port}`);
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const data = await new Promise((resolve, reject) => {
      ws.onmessage = event => { const m = JSON.parse(event.data); if ( m.id === 1 ) (m.result ? resolve(m.result.data) : reject(new Error(JSON.stringify(m.error)))); };
      ws.send(JSON.stringify({ id: 1, method: "Page.captureScreenshot", params: { format: "png", clip: { ...rect, scale: 1 } } }));
    });
    ws.close();
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${name}.png`);
    writeFileSync(file, Buffer.from(data, "base64"));
    ctx.log(`capture: ${file}`);
  } catch(err) { ctx.log(`capture ${name}: ${err.message}`); }
}

export default {
  name: "DAS · Animations with BLFX 3.6.3: five spells yielded, portal and transmutation circle, force trap shockwave",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien or Zombi missing: not applicable"); return; }
    const script = (code, args={}, waitMs=15000) => ctx.call("run-script", { code, args, waitMs }).then(r => r?.result);
    const env = await script(`return { blfx: game.modules.get("${BLFX}")?.active ? game.modules.get("${BLFX}").version : null,
      pack02: game.modules.get("blfx-assets-pack02")?.active ? game.modules.get("blfx-assets-pack02").version : null,
      anim: game.modules.get("darsh-animations")?.active ? game.modules.get("darsh-animations").version : null,
      updates: game.settings.get("${BLFX}", "blfxCustomAutoRecUpdates"), autoRec: game.settings.get("${BLFX}", "blfxAutoRecognition"),
      sequencer: !!globalThis.Sequencer }`);
    ctx.log(`BLFX ${env.blfx}, pack 02 ${env.pack02}, darsh-animations ${env.anim}, Auto-Rec ${env.autoRec}, Custom Auto-Rec Updates ${env.updates}`);
    if ( !env.blfx || !env.anim || !env.sequencer ) { ctx.log("BLFX, Sequencer or darsh-animations inactive: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const sceneId = (await ctx.scene()).sceneId;
    const effectsBefore = new Set(((await ctx.call("get-actor", { actorId: mage.actorId })).effects ?? []).map(e => e._id ?? e.id));
    const zombiEffectsBefore = new Set(((await ctx.call("get-actor", { actorId: zombi.actorId })).effects ?? []).map(e => e._id ?? e.id));
    const temporary = [];
    // The temporary tokens of step 2b are copies of the Zombi: on `dnd5e.postSummon` the engine makes the caster's players owners of
    // their world actor (runtime/summons/summon-handover.mjs, §197), the Zombi's own. Kept, it is a player's creature for every later
    // scenario: no vision cone any more (`cones` failed after this one, passes of 2026-12-19 to 2026-12-26).
    const zombiOwnership = await script(`return { ...game.actors.get(args.id).ownership };`, { id: zombi.actorId });
    ctx.restore(() => script(`await game.actors.get(args.id).update({ ownership: args.ownership }, { diff: false, recursive: false });`,
      { id: zombi.actorId, ownership: zombiOwnership }).catch(err => ctx.log(`Zombi's owners not put back: ${err.message}`)));
    ctx.restore(async () => {
      for ( const id of temporary ) await ctx.call("delete-scene-object", { sceneId, type: "Token", objectId: id }).catch(() => {});
      for ( const [t, before] of [[mage, effectsBefore], [zombi, zombiEffectsBefore]] ) {
        for ( const e of ((await ctx.call("get-actor", { actorId: t.actorId })).effects ?? []).filter(x => !before.has(x._id ?? x.id)) ) {
          await ctx.call("remove-embedded-effect", { documentType: "Actor", id: t.actorId, effectId: e._id ?? e.id }).catch(() => {});
        }
      }
      await script(`game.user.updateTokenTargets([]);`).catch(() => {});
      if ( !env.updates ) await script(`await game.settings.set("${BLFX}", "blfxCustomAutoRecUpdates", false);`).catch(() => {});
    });
    // The screenshots need the canvas without the pause banner: unpaused for the scenario, put back after.
    const paused = await script(`const was = game.paused; if ( was ) await game.togglePause(false, { broadcast: true }); return was;`);
    ctx.restore(async () => { if ( paused ) await script(`await game.togglePause(true, { broadcast: true });`).catch(() => {}); });
    // Waits until the newest effect playing this file is about half through (its full loop, past the intro), then takes the screenshot.
    const atMidLoop = async (name, tokenId, file) => {
      await script(`for ( const stop = Date.now() + 9000; Date.now() < stop; await new Promise(r => setTimeout(r, 100)) ) {
          const e = Sequencer.EffectManager.getEffects().filter(x => x.data?.file === args.file).pop();
          const d = Number(e?.mediaDuration), t = Number(e?.mediaCurrentTime);
          if ( e && Number.isFinite(d) && (d > 0) && Number.isFinite(t) && (t >= d * 0.5) ) return t / d;
        } return null;`, { file }, 12000);
      await capture(ctx, name, tokenId);
    };
    // Sequencer effects already there (conditions, lights): only what appears after this is ours to judge.
    const baseline = await script(`return Sequencer.EffectManager.getEffects().map(e => e.id);`);
    if ( !env.updates ) await script(`await game.settings.set("${BLFX}", "blfxCustomAutoRecUpdates", true);`);

    // 1. Sync, forced: started in the page, polled (loading the compendiums takes longer than one call).
    await script(`globalThis.__dasBlfxSync = null; game.modules.get("darsh-animations").api.sync({ force: true })
      .then(r => globalThis.__dasBlfxSync = r, err => globalThis.__dasBlfxSync = { error: err.message });`);
    let report = null;
    for ( const stop = Date.now() + 90000; !report && (Date.now() < stop); ) { await pause(1500); report = await script(`return globalThis.__dasBlfxSync;`); }
    if ( !ctx.expect(report && !report.error && report.imported, `sync imported (${JSON.stringify(report ?? "no answer").slice(0, 300)})`) ) return;
    const yielded = Object.keys(YIELDED).filter(id => (report.yielded ?? []).some(y => y.startsWith(`${id}.`)));
    ctx.expect(yielded.length === 5, `yielded to BLFX: ${yielded.join(", ")} (${(report.yielded ?? []).join(", ")})`);
    const stored = await script(`
      const out = {};
      for ( const items of Object.values(game.settings.get("${BLFX}", "blfxCustomAutoRecognition") ?? {}) ) for ( const acts of Object.values(items ?? {}) )
        for ( const trig of Object.values(acts ?? {}) ) for ( const e of Object.values(trig ?? {}) ) {
          if ( !String(e?.note ?? "").startsWith("darsh-animations") ) continue;
          const id = String(e.note).split("· ").pop();
          out[id] = (out[id] ?? 0) + 1;
        }
      return out;`);
    const left = Object.keys(YIELDED).filter(id => stored[id]);
    ctx.expect(!left.length, `no entry of ours left for the yielded spells (${left.join(", ") || "none"})`);
    const sent = ["teleport", "plane-shift", "tree-stride", "telekinesis", "awaken", "time-stop"].filter(id => stored[id]);
    ctx.expect(sent.length === 6, `portal and transmutation entries sent to BLFX: ${sent.join(", ")}`);

    // A use, recorded: what Sequencer created during it.
    const recorded = async (run, waitMs=4000) => {
      await script(`game.modules.get("darsh-animations").api.startRecording();`);
      await run();
      await pause(waitMs);
      return script(`return game.modules.get("darsh-animations").api.stopRecording();`);
    };
    const count = (rec, name) => (rec?.effects ?? []).filter(f => String(f ?? "").includes(name)).length;
    const use = async (uuid, args={}) => {
      const itemId = await ctx.ensureItem(mage, PHB + uuid, { system: { method: "atwill" } });
      await ctx.call("get-client-errors", { clear: true }).catch(() => {});
      return ctx.use({ tokenId: mage.id, itemId, consume: false, ...args });
    };

    // 2a. Commune: a real use (afterItemUse).
    const commune = await recorded(() => use(YIELDED.commune.uuid), 3000);
    ctx.expect((count(commune, YIELDED.commune.blfx) === 1) && !count(commune, YIELDED.commune.ours),
      `commune: BLFX's own clock once (${count(commune, YIELDED.commune.blfx)}), ours ${count(commune, YIELDED.commune.ours)} — ${commune.effects.join(", ")}`);

    // 2b. The four summons: dnd5e's postSummon on a temporary token, as when the creature is placed.
    const at = await ctx.position(zombi);
    const grid = await ctx.gridSize();
    for ( const id of ["summon-celestial", "summon-dragon", "conjure-elemental", "animate-objects"] ) {
      const itemId = await ctx.ensureItem(mage, PHB + YIELDED[id].uuid, { system: { method: "atwill" } });
      const placed = await script(`
        const actor = canvas.tokens.get(args.from).actor;
        const data = (await actor.getTokenDocument({ x: args.x, y: args.y, actorLink: false })).toObject();
        const [doc] = await canvas.scene.createEmbeddedDocuments("Token", [{ ...data, name: "BLFX summon test" }]);
        return doc.id;`, { from: zombi.id, x: at.x + (2 * grid), y: at.y });
      temporary.push(placed);
      await pause(500);
      const rec = await recorded(async () => {
        await script(`
          const item = canvas.tokens.get(args.caster).actor.items.get(args.itemId);
          const activity = item.system.activities.find(a => a.type === "summon");
          const doc = canvas.scene.tokens.get(args.placed);
          Hooks.callAll("dnd5e.postSummon", activity, activity.profiles?.[0] ?? null, [doc], {});`, { caster: mage.id, itemId, placed });
        if ( id === "animate-objects" ) { await pause(3000); await capture(ctx, "animate-objects-blfx", placed); }
      }, id === "animate-objects" ? 3500 : 6000);
      ctx.expect((count(rec, YIELDED[id].blfx) === (YIELDED[id].times ?? 1)) && !count(rec, YIELDED[id].ours),
        `${id}: BLFX's own macro once (${count(rec, YIELDED[id].blfx)}), ours ${count(rec, YIELDED[id].ours)} — ${rec.effects.length} effect(s)`);
      await pause(2000);
      await ctx.call("delete-scene-object", { sceneId, type: "Token", objectId: placed }).catch(() => {});
      temporary.splice(temporary.indexOf(placed), 1);
    }

    // 3. Portal spells (on the caster) and transmutation spells (on the target).
    // Plane Shift does not move the token on the scene: the portal at departure only.
    const planeShift = await recorded(async () => { await use("phbsplPlaneShift"); await atMidLoop("portal-plane-shift", mage.id, PORTAL); }, 1500);
    ctx.expect(count(planeShift, PORTAL) === 1, `plane-shift: the portal once (${count(planeShift, PORTAL)}) — ${planeShift.effects.join(", ")}`);
    // Tree Stride, really cast, then the caster moved (dnd5e's placement click is not answered by the bench: a token update, as the
    // placement makes): the portal once at departure, once at arrival.
    const from = await ctx.position(mage);
    ctx.restore(() => script(`await canvas.scene.tokens.get(args.id).update({ x: args.x, y: args.y });`, { id: mage.id, ...from }).catch(() => {}));
    const departure = await recorded(() => use("phbsplTreeStride"), 3000);
    ctx.expect(count(departure, PORTAL) === 1, `tree-stride, departure: the portal once (${count(departure, PORTAL)}) — ${departure.effects.join(", ")}`);
    const arrival = await recorded(async () => {
      await script(`await canvas.scene.tokens.get(args.id).update({ x: args.x, y: args.y });`, { id: mage.id, x: from.x - (3 * grid), y: from.y });
      await atMidLoop("portal-arrival", mage.id, PORTAL);
    }, 1500);
    ctx.expect(count(arrival, PORTAL) === 1, `tree-stride, arrival: the portal once where the caster lands (${count(arrival, PORTAL)}) — ${arrival.effects.join(", ")}`);
    await script(`await canvas.scene.tokens.get(args.id).update({ x: args.x, y: args.y });`, { id: mage.id, ...from });
    await pause(1000);
    const awaken = await recorded(async () => {
      await use("phbsplAwaken0000", { targetTokenIds: [zombi.id] });
      await atMidLoop("transmutation-awaken", zombi.id, SIGIL);
    }, 1500);
    ctx.expect((count(awaken, SIGIL) === 1) && (count(awaken, SWIRL) === 1),
      `awaken: the circle on the target once (${count(awaken, SIGIL)}), the cast swirl once (${count(awaken, SWIRL)})`);
    for ( const round of [1, 2] ) {
      const rec = await recorded(() => use("phbsplTelekinesi", { targetTokenIds: [zombi.id] }), 5000);
      ctx.expect((count(rec, SIGIL) === 1) && !count(rec, SWIRL),
        `telekinesis, use ${round}: the circle once (${count(rec, SIGIL)}), no cast swirl (${count(rec, SWIRL)})`);
    }

    // 4. A force trap: the shockwave of pack 02 on the victim (the plain impact without it).
    const trap = await recorded(() => script(`
      const target = canvas.scene.tokens.get(args.target);
      Hooks.callAll("darsh-loot.trapFired", { actor: { id: "dasForceTrapTest" }, activity: { damage: { parts: [{ types: new Set(["force"]) }] } },
        targets: [target], region: null });`, { target: zombi.id }), 2500);
    const shock = count(trap, "blfx02.impact.shockwave.01.color01");
    ctx.expect(env.pack02 ? (shock === 1) : (count(trap, "blfx.spell.impact.damage.force.1.color1") === 1),
      `force trap: ${env.pack02 ? "the shockwave" : "the plain impact"} once (${trap.effects.join(", ")})`);

    // 5. Nothing left: every effect created by the scenario ends by itself (BLFX's Commune clock after its 60 s). The spells' own
    // effects (Telekinesis's Restrained, concentration) are removed first: BLFX's condition loops last as long as their status.
    // Unlinked tokens keep them in their delta: removed through the scenario helpers, which read the token.
    await ctx.removeEffectsFrom(zombi, "telekinesis", "awaken");
    await ctx.removeStatusEffects(zombi, "restrained");
    await ctx.removeEffectsFrom(mage, "telekinesis", "awaken", "plane-shift", "tree-stride", "commune");
    let leftover = [];
    for ( const stop = Date.now() + 75000; Date.now() < stop; ) {
      leftover = await script(`return Sequencer.EffectManager.getEffects().filter(e => !args.baseline.includes(e.id))
        .map(e => String(e.data?.file ?? e.data?.name ?? e.id));`, { baseline });
      if ( !leftover.length ) break;
      await pause(3000);
    }
    ctx.expect(!leftover.length, `nothing left on the scene (${leftover.join(", ") || "none"})`);
    const errors = (await ctx.call("get-client-errors", { levels: ["error", "uncaught", "unhandledrejection"] }).catch(() => ({ entries: [] }))).entries ?? [];
    const missing = errors.filter(e => /blfx02|could not find|not found in the database/i.test(String(e.text ?? e.message ?? "")));
    ctx.expect(!missing.length, `no missing-asset error in the console (${missing.map(e => String(e.text).slice(0, 100)).join(" | ") || "none"})`);
  }
};
