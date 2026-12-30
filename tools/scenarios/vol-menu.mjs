/**
 * §238: "Take off" / "Land" in the menu of one's own token, according to the speeds on its sheet — `dnd-6` Fighter (Bramo
 * in `ravenloft`), on Restored Keep (levels and Surfaces).
 *  1. Without a Fly Speed: the menu offers nothing for flight.
 *  2. Fly Speed lent (effect "fly (scénario)"): "Take off" — takes off at 5 ft, fly mode, no speed granted by the engine.
 *  3. In flight: "Land" — returns to the ground, walk mode.
 *  4. Flying higher (elevation field): "Land" brings it back to its ground, in its starting level.
 *  5. In combat: taking off costs 5 ft of the turn's movement.
 * Resets the mode, the elevation and removes the effect; the runner's safety net handles the rest.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  scene: "keep",
  name: "vol au menu — s'envoler et atterrir selon la Vitesse de vol",

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    const name = ["Guerrier", "Bramo"].find(n => tokens.some(t => t.name === n));
    if ( !name ) { ctx.log("Guerrier or Bramo absent: not applicable"); return; }
    const pc = await ctx.token(name);
    const read = async () => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: pc.id });
      return { mode: data.movementAction ?? null, elevation: data.elevation ?? 0, level: data.level ?? null, data };
    };
    const waitFor = async test => {
      for ( let i = 0; i < 24; i++ ) { const s = await read(); if ( test(s) ) return s; await pause(250); }
      return read();
    };
    const flight = (run=false) => ctx.engine("flight", { tokenId: pc.id, run });
    const start = await read();
    const ground = start.elevation;
    const target = start.data.actorLink ? { documentType: "Actor", id: start.data.actorId }
      : { uuid: `Scene.${sceneId}.Token.${pc.id}.Actor.${start.data.actorId}` };
    ctx.restore(async () => {
      await ctx.removeEffectsNamed(pc, /\(scénario\)/);
      await ctx.call("update-scene-object", { type: "Token", objectId: pc.id, data: { movementAction: start.mode ?? "walk" } }).catch(() => {});
      await ctx.call("move-token", { tokenId: pc.id, elevation: ground }).catch(() => {});
    });

    // The mode never chosen (`null` in the source: the core's default mode), like a token just placed — the case of the Air
    // Summon Beast, the user's first feedback (the menu stayed empty).
    await ctx.call("update-scene-object", { type: "Token", objectId: pc.id, data: { movementAction: null } }).catch(() => {});
    await pause(300);

    // 1. Without flight: nothing.
    let f = await flight();
    if ( f.fly > 0 ) ctx.log(`${pc.name} already has a fly Speed (${f.fly}): step 1 skipped`);
    else ctx.expect(!f.choice && !f.entries.length, `without a fly Speed, nothing in the menu (${f.entries.join(", ") || "nothing"})`);

    // 2. With flight: taking off.
    await ctx.call("upsert-embedded-effect", { ...target, effectData: { name: "fly (scénario)", img: "icons/svg/wing.svg",
      system: { changes: [{ key: "system.attributes.movement.fly", value: 30, type: "upgrade", phase: "initial" }] } } });
    await pause(400);
    f = await flight();
    ctx.expect(f.choice === "takeOff" && f.entries.length === 1, `fly Speed ${f.fly}: the menu offers « ${f.entries.join(", ") || "nothing"} »`);
    f = await flight(true);
    let s = await waitFor(s => (s.mode === "fly") && (s.elevation === ground + 5));
    ctx.expect(f.done && (s.mode === "fly") && (s.elevation === ground + 5), `takes off: mode ${s.mode}, elevation ${s.elevation} (expected ${ground + 5})`);
    const granted = (s.data.delta?.effects ?? []).concat((await ctx.call("get-actor", { actorId: start.data.actorId })).effects ?? [])
      .filter(e => e.flags?.["dnd5e-combat"]?.grantedSpeed).length;
    ctx.expect(granted === 0, `no speed granted by the engine (${granted})`);

    // 3. Landing.
    f = await flight();
    ctx.expect(f.choice === "land", `in flight, the menu offers « ${f.entries.join(", ") || "nothing"} »`);
    f = await flight(true);
    s = await waitFor(s => (s.mode === "walk") && (s.elevation === ground));
    ctx.expect(f.done && (s.mode === "walk") && (s.elevation === ground), `lands: mode ${s.mode}, elevation ${s.elevation}`);
    f = await flight();
    ctx.expect(f.choice === "takeOff", `on the ground, « ${f.entries.join(", ") || "nothing"} » again`);

    // 4. Higher, then landing: its ground, its level.
    await ctx.call("update-scene-object", { type: "Token", objectId: pc.id, data: { elevation: ground + 10 } }).catch(() => {});
    s = await waitFor(s => s.elevation === ground + 10);
    ctx.expect(s.mode === "fly", `climbed to ${s.elevation}: mode ${s.mode}`);
    f = await flight(true);
    s = await waitFor(s => (s.mode === "walk") && (s.elevation === ground));
    ctx.expect(f.done && (s.elevation === ground) && (s.level === start.level), `lands from ${ground + 10}: elevation ${s.elevation}, level ${s.level}`);

    // 4 bis. "Climbing and falling" switch off (§224, the `dnd-6` case): the menu still offers flight.
    const climbBefore = await ctx.engine("setting", { key: "climbSystem", value: false });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: climbBefore?.before ?? true }));
    await pause(800);
    f = await flight();
    ctx.expect(f.choice === "takeOff", `switch turned off: « ${f.entries.join(", ") || "nothing"} »`);
    f = await flight(true);
    s = await waitFor(s => (s.mode === "fly") && (s.elevation === ground + 5));
    ctx.expect(f.done && (s.mode === "fly") && (s.elevation === ground + 5), `turned off, takes off: mode ${s.mode}, elevation ${s.elevation}`);
    f = await flight(true);
    s = await waitFor(s => (s.mode === "walk") && (s.elevation === ground));
    ctx.expect(f.done && (s.mode === "walk") && (s.elevation === ground), `turned off, lands: mode ${s.mode}, elevation ${s.elevation}`);
    await ctx.engine("setting", { key: "climbSystem", value: true });
    await pause(800);

    // 5. In combat: taking off has a cost.
    const zombi = tokens.find(t => (t.name === "Zombi") && !t.hidden);
    await ctx.startCombat(zombi ? [pc, zombi] : [pc]);
    await pause(800);
    const m0 = await ctx.engine("movement", { tokenId: pc.id });
    f = await flight(true);
    s = await waitFor(s => s.elevation === ground + 5);
    const m1 = await ctx.engine("movement", { tokenId: pc.id });
    ctx.expect(f.done && (s.elevation === ground + 5), `in combat, takes off: elevation ${s.elevation}`);
    ctx.expect((m1.combat?.spent ?? 0) - (m0.combat?.spent ?? 0) >= 5 - 1e-6,
      `movement of the turn: ${m0.combat?.spent} → ${m1.combat?.spent} ${m1.combat?.units ?? ""}`);
    f = await flight(true);
    s = await waitFor(s => s.elevation === ground);
    ctx.expect(f.done && (s.elevation === ground) && (s.mode === "walk"), `in combat, lands: elevation ${s.elevation}, mode ${s.mode}`);
  }
};
