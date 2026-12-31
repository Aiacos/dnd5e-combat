/**
 * Shared by the scenarios of Fly, Gaseous Form and Fount of Moonlight (tools/scenarios/fly-spell.mjs, gaseous-form-flight.mjs,
 * fount-of-moonlight-light.mjs): page code that casts, reads and ends a spell on the GM's client (`run-script`) or a player's
 * (`ctx.asPlayer`), and the staging put back afterwards.
 */
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
export const FLY = `${SPELLS}phbsplFly0000000`;
export const GASEOUS_FORM = `${SPELLS}phbsplGaseousFor`;
export const FOUNT = `${SPELLS}phbsplFountofMoo`;
export const FLY_2014 = "Compendium.dnd5e.spells.Item.yfbK8gZqESlaoY5t";
export const GASEOUS_FORM_2014 = "Compendium.dnd5e.spells.Item.2IWiZAJtOGDoKjiz";

/** A token as this client sees it (body of a script; `args.t`). */
export const READ = `
  if ( args.scene && (canvas.scene?.id !== args.scene) ) { await game.scenes.get(args.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
  const doc = canvas.tokens.get(args.t)?.document;
  if ( !doc ) return { error: "no token" };
  const a = doc.actor, m = a.system.attributes.movement;
  return { user: game.user.name, mode: doc._source.movementAction, elevation: doc._source.elevation, x: doc._source.x, y: doc._source.y,
    walk: m.speeds.walk, fly: m.speeds.fly, hover: !!m.hover, bright: doc.light.bright, dim: doc.light.dim,
    source: canvas.tokens.get(args.t).light?.active ?? false, hp: a.system.attributes.hp.value, statuses: [...a.statuses].sort(),
    effects: a.effects.filter(e => e.active).map(e => e.name).sort(), concentrating: a.concentration.effects.size };`;

/** Starts the use (body of a script): the connector gives a command 10 s, so what follows the use is waited for by `castSpell`. */
const CAST = `
  if ( args.scene && (canvas.scene?.id !== args.scene) ) { await game.scenes.get(args.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
  const doc = canvas.tokens.get(args.t)?.document;
  if ( !doc?.isOwner ) return { error: "no token, or not its owner" };
  for ( let i = 0; (i < 16) && !doc.actor.items.get(args.item); i++ ) await new Promise(r => setTimeout(r, 250));
  const item = doc.actor.items.get(args.item);
  if ( !item ) return { error: "no item" };
  canvas.tokens.get(args.t).control({ releaseOthers: true });
  canvas.tokens.setTargets(args.on ?? []);
  const activity = args.activity ? item.system.activities.get(args.activity) : item.system.activities.contents[0];
  const used = activity.use({ "dnd5e-combat": { confirmed: true, autoReact: "none" } }, { configure: false });
  return Promise.race([used.then(r => ({ ok: !!r }), err => ({ error: err.message })), new Promise(r => setTimeout(() => r({ slow: true }), 1500))]);`;

/**
 * Casts an item of the token on targets, as the caster's client does. `args`: `t`, `item`, `on` (token ids), `scene`, `activity` (an id,
 * or the first), `wait` (ms, once landed). The effect lands a few seconds after the use: waited for on every target, 15 s at most
 * (`landed`: false, none came — a save made).
 */
export async function castSpell(ctx, who, { wait=2000, ...args }) {
  const effects = () => gm(ctx, `return args.on.map(id => canvas.tokens.get(id).actor.effects.filter(e => e.active && !["concentrating", "climbing", "falling", "prone"].some(s => e.statuses.has(s))).map(e => e.id));`, { on: args.on });
  const before = await effects();
  const used = await on(ctx, who, CAST, args);
  const from = Date.now();
  let landed = false;
  while ( !landed && !used?.error && (Date.now() - from < 15000) ) {
    await pause(300);
    landed = (await effects()).every((ids, i) => ids.some(id => !before[i].includes(id)));
  }
  await pause(wait);
  await on(ctx, who, `canvas.tokens.setTargets([]); return true;`);
  return { ...used, landed, after: Date.now() - from - wait };
}

/**
 * Below « Assisted » the engine places no effect (core/engine/levels.mjs): the caster applies it from the chat card, as here with dnd5e's
 * own tray (body of a script; `args.t`, `args.item`: the caster casts on itself). Returns the effects placed.
 */
const APPLY = `const a = canvas.tokens.get(args.t).actor, item = a.items.get(args.item);
  const message = game.messages.contents.findLast(m => m.getAssociatedItem?.()?.uuid === item.uuid);
  if ( !message ) return { error: "no card" };
  const tray = document.createElement("effect-application"); tray.chatMessage = message;
  const done = [];
  for ( const e of item.system.activities.contents[0].applicableEffects ?? [] ) { const effect = await e.getEffect(); await tray._applyEffectToActor(effect, a); done.push(effect.name); }
  await new Promise(r => setTimeout(r, 2000));
  return { done };`;

/** Casts on oneself below « Full », the effect on the creature whatever the level. @returns {Promise<boolean>} Is it there? */
export async function castBelowFull(ctx, who, level, { t, item, scene }) {
  const cast = await castSpell(ctx, who, { t, item, on: [t], scene });
  if ( level !== "essentials" ) return !!cast.landed;
  const applied = await on(ctx, who, APPLY, { t, item });
  return !cast.landed && (applied?.done?.length > 0);
}

/** Ends the concentration of a token's creature, as its owner does (body of a script; `args.t`). */
export const END = `const a = canvas.tokens.get(args.t).actor;
  for ( const e of [...a.concentration.effects] ) await a.endConcentration(e);
  await new Promise(r => setTimeout(r, args.wait ?? 2500));
  return a.concentration.effects.size;`;

/** The GM's client runs `code`. */
export const gm = async (ctx, code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 9500 }))?.result;

/** `code` on the client of `who` ("GM" or "player"). */
export const on = (ctx, who, code, args={}) => (who === "player") ? ctx.asPlayer(code, args) : gm(ctx, code, args);

/**
 * Opens the use window of a spell and closes it: the use given up before anything is applied. The spell is cast with slots for the time of
 * the script (a spell cast at will opens no window), its level and the next both available.
 */
export const GIVE_UP = `
  if ( args.scene && (canvas.scene?.id !== args.scene) ) { await game.scenes.get(args.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
  const doc = canvas.tokens.get(args.t).document, actor = doc.actor, item = actor.items.get(args.item);
  const levels = [item.system.level, item.system.level + 1], method = item._source.system.method;
  const was = Object.fromEntries(levels.map(l => [l, { value: actor._source.system.spells["spell" + l].value, override: actor._source.system.spells["spell" + l].override }]));
  await actor.update(Object.fromEntries(levels.flatMap(l => [["system.spells.spell" + l + ".override", 2], ["system.spells.spell" + l + ".value", 2]])));
  await item.update({ "system.method": "spell" });
  const slots = () => JSON.stringify(Object.fromEntries(Object.entries(actor.system.spells).map(([k, s]) => [k, s.value])));
  const before = slots();
  canvas.tokens.setTargets(args.on ?? []);
  const used = item.system.activities.contents[0].use({}, { configure: true }).then(r => r ?? null, err => ({ error: err.message }));
  const Dialog = dnd5e.applications.activity.ActivityUsageDialog;
  let window = null;
  for ( let i = 0; (i < 25) && !window; i++ ) { await new Promise(r => setTimeout(r, 150)); window = [...foundry.applications.instances.values()].find(a => (a instanceof Dialog) && a.rendered); }
  await window?.close();
  await Promise.race([used, new Promise(r => setTimeout(r, 1500))]);
  await new Promise(r => setTimeout(r, 1500));
  canvas.tokens.setTargets([]);
  const spent = before !== slots();
  await item.update({ "system.method": method });
  await actor.update(Object.fromEntries(levels.flatMap(l => [["system.spells.spell" + l + ".override", was[l].override ?? null], ["system.spells.spell" + l + ".value", was[l].value]])));
  return { asked: !!window, spent };`;

/** The effects of an item on a token, by its identifier: `args.do` is "delete", "disable" or "enable" (body of a script). */
export const EFFECT = `const a = canvas.tokens.get(args.t).actor;
  const { originItemOf } = await import("/modules/dnd5e-combat/scripts/adapter/engine/facts.mjs");
  const mine = a.effects.filter(e => !e.statuses.has("concentrating") && (originItemOf(e)?.system?.identifier === args.identifier));
  for ( const e of mine ) await ((args.do === "delete") ? e.delete() : e.update({ disabled: args.do === "disable" }));
  await new Promise(r => setTimeout(r, args.wait ?? 2500));
  return mine.length;`;

const RESET = `const doc = canvas.tokens.get(args.t).document, a = doc.actor;
  for ( const e of [...a.concentration.effects] ) if ( a.effects.has(e.id) ) await a.endConcentration(e).catch(() => {});
  await new Promise(r => setTimeout(r, 700));
  const extra = a.effects.filter(e => !args.effects.includes(e.id)).map(e => e.id);
  if ( extra.length ) await a.deleteEmbeddedDocuments("ActiveEffect", extra).catch(() => {});
  await new Promise(r => setTimeout(r, 500));
  await doc.move([{ x: args.x, y: args.y, elevation: args.elevation, action: "displace" }], { animate: false, "dnd5e-combat": { cleared: true, altitude: true }, constrainOptions: { ignoreWalls: true } });
  await doc.update({ movementAction: args.mode }, { "dnd5e-combat": { altitude: true } });
  await new Promise(r => setTimeout(r, 400));
  await a._falling;
  for ( const s of ["prone", "falling"] ) if ( a.statuses.has(s) ) await a.toggleStatusEffect(s, { active: false });
  await a.update({ "system.attributes.hp.value": args.hp });
  return { mode: doc._source.movementAction, elevation: doc._source.elevation, statuses: [...a.statuses] };`;

/** Raises a token in place, without cost. */
export const raise = (ctx, token, elevation) => gm(ctx, `const d = canvas.tokens.get(args.t).document;
  await d.move([{ x: d._source.x, y: d._source.y, elevation: args.e, action: "displace" }], { animate: false, "dnd5e-combat": { cleared: true, altitude: true } });
  await new Promise(r => setTimeout(r, 500)); return d._source.elevation;`, { t: token.id, e: elevation });

/**
 * The Wizard (a player's character), the Warrior beside it and the Zombie, on the ground of the test arena, the height rules on. Returns
 * them with `reset()` (everyone back on the ground, no spell, full hit points) and `scene`; all put back at the end.
 */
export async function flightStage(ctx) {
  for ( const [key, value] of [["altitude", true], ["climbSystem", true], ["autoFall", "combat"]] ) {
    const was = await ctx.engine("setting", { key, value });
    ctx.restore(() => ctx.engine("setting", { key, value: was?.before ?? value }).catch(() => {}));
  }
  const { sceneId: scene } = await ctx.scene();
  const mage = await ctx.token("Magicien"), warrior = await ctx.token("Guerrier"), zombie = await ctx.token("Zombi");
  const homes = new Map();
  for ( const t of [mage, warrior, zombie] ) {
    homes.set(t.id, await gm(ctx, `const d = canvas.tokens.get(args.t).document; return { x: d._source.x, y: d._source.y, elevation: d._source.elevation ?? 0,
      mode: d._source.movementAction ?? "walk", hp: Math.max(d.actor.system.attributes.hp.value, 1), effects: d.actor.effects.map(e => e.id) };`, { t: t.id }));
  }
  const size = await ctx.gridSize();
  const start = homes.get(mage.id);
  const place = new Map(homes);
  place.set(warrior.id, { ...homes.get(warrior.id), x: start.x + size, y: start.y });
  const reset = async (where=place) => {
    await ctx.endCombat();
    for ( const [t, home] of where ) await gm(ctx, RESET, { t, ...home, mode: "walk" });
  };
  ctx.restore(async () => {
    await reset(homes);
    for ( const [t, { mode }] of homes ) await gm(ctx, `await canvas.tokens.get(args.t).document.update({ movementAction: args.mode }, { "dnd5e-combat": { altitude: true } }); return true;`, { t, mode });
  });
  await reset();
  const full = (await gm(ctx, `return game.settings.get("dnd5e-combat", "automationLevel");`)) ?? "full";
  return { mage, warrior, zombie, scene, size, reset, automatic: ["full", "cinematic"].includes(full), level: full, see: (who, token) => on(ctx, who, READ, { t: token.id, scene }) };
}

/** Leaves a second token of the creature 20 ft up on a scene nobody looks at, beside a region just created. Returns its reader. */
export async function forgotten(ctx, token) {
  const at = await gm(ctx, `const d = canvas.tokens.get(args.t).document, s = canvas.grid.size;
    const scene = await Scene.create({ name: "Forgotten scene (scenario)", width: 2000, height: 2000, navigation: false });
    const data = d.actor.prototypeToken.toObject();
    const [t] = await scene.createEmbeddedDocuments("Token", [{ ...data, actorId: d.actor.id, actorLink: true, x: 5 * s, y: 5 * s, elevation: 20, movementAction: "walk" }]);
    await scene.createEmbeddedDocuments("Region", [{ name: "region", shapes: [{ type: "rectangle", x: 0, y: 0, width: 2000, height: 2000 }] }]);
    return { scene: scene.id, t: t.id };`, { t: token.id });
  ctx.restore(() => gm(ctx, `await game.scenes.get(args.scene)?.delete(); return true;`, at));
  return () => gm(ctx, `const d = game.scenes.get(args.scene).tokens.get(args.t); return { mode: d._source.movementAction ?? "walk", elevation: d._source.elevation };`, at);
}

export const brief = s => s ? `${s.mode} at ${s.elevation} ft, fly ${s.fly}${s.hover ? " (hover)" : ""}, ${s.hp} HP${s.statuses?.length ? `, ${s.statuses.join("/")}` : ""}` : "nothing";
export const onGround = s => (s.mode === "walk") && (s.elevation === 0) && !s.fly && !s.statuses.includes("falling");
