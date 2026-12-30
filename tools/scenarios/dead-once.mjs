/**
 * HP: « Dead » is created once, whoever writes it (§711). At the third Death Saving Throw failure the engine had two writers — the client
 * that applied the damage or rolled the save, and the active GM's client — on top of dnd5e's own in combat: the second creation was
 * refused by the server, with an error in the console.
 *  Each moment is played on the Magicien (a character), out of combat, then in combat with dnd5e's « Auto-Apply Downed » off and on:
 *  - the third failure by damage at 0 HP, then by a rolled Death Saving Throw (rigged die);
 *  - damage again on a creature with three failures whose Dead was removed by hand: no counter changes, Dead comes back;
 *  - massive damage, from 1 HP then at 0 HP;
 *  - the same third failure from the player's client (damage, then roll);
 *  - an ordinary NPC (Zombi) brought to 0 HP.
 *  Every time: exactly one Dead effect, one « dead » card at most, no Stable left, no error on the GM's client nor on the player's.
 * Restored: HP, counters, statuses, dnd5e's setting, the player's console listener.
 */
const pause = ms => new Promise(r => setTimeout(r, ms));
const STATUSES = ["dead", "unconscious", "incapacitated", "prone", "stable", "bloodied"];

const PREPARE = `
  const actor = canvas.scene.tokens.get(args.id).actor;
  const ids = actor.effects.filter(e => args.statuses.some(s => e.statuses.has(s))).map(e => e.id);
  if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  const update = { "system.attributes.hp.value": args.hp, "system.attributes.hp.temp": 0 };
  if ( actor.system.attributes.death ) Object.assign(update, { "system.attributes.death.failure": args.failures, "system.attributes.death.success": 0 });
  await actor.update(update);
  await actor.unsetFlag("dnd5e-combat", "deathSaveTurns");   // several saves in one turn on purpose: each moment starts with none made (PR #517)
  await new Promise(r => setTimeout(r, 1500));   // the state at 0 HP is set (dnd5e's, then the engine's)
  if ( args.undead ) {
    const dead = actor.effects.filter(e => e.statuses.has("dead")).map(e => e.id);
    if ( dead.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", dead);
    await new Promise(r => setTimeout(r, 600));
  }
  return { inCombat: actor.inCombat, max: actor.system.attributes.hp.max, statuses: [...actor.statuses] };`;
const STATE = `
  const actor = canvas.scene.tokens.get(args.id).actor;
  return { dead: actor.effects.filter(e => e.statuses.has("dead")).length, statuses: [...actor.statuses].sort(), hp: actor.system.attributes.hp.value,
    death: { ...(actor.system.attributes.death ?? {}) }.failure ?? null,
    cards: game.messages.filter(m => !args.known.includes(m.id)).map(m => m.flags["dnd5e-combat"]?.death?.kind).filter(Boolean) };`;
const DAMAGE = `
  const actor = canvas.scene.tokens.get(args.id).actor;
  await actor.applyDamage([{ value: args.amount, type: "bludgeoning", properties: new Set() }]); return true;`;
const ROLL = `
  const actor = canvas.scene.tokens.get(args.id).actor; const face = CONFIG.Dice.randomUniform;
  CONFIG.Dice.randomUniform = () => 0.8;   // a low d20: the core maps 0…1 to 20…1
  try { const rolls = await actor.rollDeathSave({}, { configure: false }); return rolls?.[0]?.total ?? null; }
  finally { CONFIG.Dice.randomUniform = face; }`;
const LISTEN = `
  window.__dasDead = []; window.__dasDeadError ??= console.error;
  console.error = function(...a) { window.__dasDead.push(a.map(x => String(x?.message ?? x)).join(" ")); return window.__dasDeadError.apply(this, a); };
  return true;`;

export default {
  name: "Dead set once — third failure by damage or by roll, massive damage, NPC, in and out of combat, from the GM and from the player (§711)",
  players: true,

  async run(ctx) {
    await ctx.closeWindowsAfter();
    const mage = await ctx.token("Magicien");
    const zombie = await ctx.token("Zombi");
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const ready = (token, hp, failures, undead=false) => gm(PREPARE, { id: token.id, hp, failures, undead, statuses: STATUSES });
    const before = await gm(`return args.ids.map(id => canvas.scene.tokens.get(id).actor).map(a => ({ hp: a.system.attributes.hp.value,
      failures: a.system.attributes.death?.failure ?? 0 }));`, { ids: [mage.id, zombie.id] });
    const mode = await gm(`return game.settings.get("dnd5e", "autoApplyDowned");`).catch(() => null);
    const setMode = value => gm(`await game.settings.set("dnd5e", "autoApplyDowned", args.value); return dnd5e.settings.autoApplyDowned;`, { value });
    ctx.log(`dnd5e « Auto-Apply Downed »: ${mode}`);
    ctx.restore(async () => {
      await ready(mage, before[0].hp, before[0].failures);
      await ready(zombie, before[1].hp, 0);
      if ( mode !== null ) await setMode(mode);
    });
    const who = await ctx.asPlayer(`const a = canvas.scene?.tokens.get(args.id)?.actor; return { gm: game.user.isGM, owner: !!a?.isOwner };`, { id: mage.id });
    if ( !ctx.expect(who?.owner && !who.gm, `a player's client owning the Magicien (${JSON.stringify(who)})`) ) return;
    ctx.restorePlayer(`if ( window.__dasDeadError ) { console.error = window.__dasDeadError; delete window.__dasDeadError; } return true;`);
    await ctx.asPlayer(LISTEN);
    await ctx.clientErrors();

    /** Plays `act` on `token` prepared at `hp` / `failures`, then counts. */
    const moment = async (label, token, { hp=0, failures=2, undead=false }, act) => {
      const start = await ready(token, hp, failures, undead);
      if ( !ctx.expect(!start.statuses.includes("dead"), `${label}: not dead before (${start.statuses.join(", ")})`) ) return;
      await ctx.clientErrors();
      await ctx.asPlayer("window.__dasDead = []; return true;");
      const known = await gm("return game.messages.map(m => m.id);");
      await act(start);
      await pause(1800);
      const s = await gm(STATE, { id: token.id, known });
      ctx.log(`${label}: ${JSON.stringify(s)}`);
      ctx.expect(s.dead === 1, `${label}: exactly one Dead effect (${s.dead})`);
      ctx.expect(!s.statuses.includes("stable"), `${label}: not Stable`);
      ctx.expect(s.cards.length <= 1, `${label}: one card at most (${s.cards.join(", ") || "none"})`);
      const errors = [...(await ctx.clientErrors()).map(e => `GM: ${e.message ?? e.text}`), ...(await ctx.asPlayer("return window.__dasDead;")).map(e => `player: ${e}`)]
        .filter(e => !/play\(\) request was interrupted/.test(e));
      ctx.expect(!errors.length, `${label}: no error on either client (${errors.map(e => e.slice(0, 120)).join(" | ") || "none"})`);
    };
    const all = async place => {
      const hit = amount => () => gm(DAMAGE, { id: mage.id, amount });
      await moment(`${place}, damage`, mage, {}, hit(1));
      await moment(`${place}, roll`, mage, {}, () => gm(ROLL, { id: mage.id }));
      await moment(`${place}, three failures already`, mage, { failures: 3, undead: true }, hit(1));
      await moment(`${place}, massive from 1 HP`, mage, { hp: 1, failures: 0 }, s => hit((s.max + 1) * 4)());
      await moment(`${place}, massive at 0 HP`, mage, { failures: 0 }, s => hit(s.max * 4)());
      await moment(`${place}, player's damage`, mage, {}, () => ctx.asPlayer(DAMAGE, { id: mage.id, amount: 1 }));
      await moment(`${place}, player's roll`, mage, {}, () => ctx.asPlayer(ROLL, { id: mage.id }));
      await moment(`${place}, NPC`, zombie, { hp: 1, failures: 0 }, () => gm(DAMAGE, { id: zombie.id, amount: 500 }));
    };

    await all("out of combat");
    await ready(mage, before[0].hp, 0);
    await ready(zombie, before[1].hp, 0);
    await ctx.startCombat([mage, zombie]);
    for ( const value of ["none", "all"] ) {
      ctx.expect((await setMode(value)) === value, `dnd5e « Auto-Apply Downed »: ${value}`);
      await all(`in combat (${value})`);
    }
  }
};
