/**
 * Review of #478 (Ravenloft options and creatures), what is offered, GM's side and a player's side (« claude player », opened by the
 * bench: `players: true`). Temporary scene; the Cleric is a character built for the run (17 levels) and belongs to the player.
 *  1. Divine Reaper: a hostile creature drops 30 feet away: the offer opens at the player, the cleric regains 34, the use is spent, no
 *     Reaction is taken; the next drop: no offer (no use left); an ally's drop: none either;
 *  2. Harkon bites the player's cleric: the failed save curses it, and the player's client sees the curse;
 *  3. Transfer Harm: the GM's window halves the hit; the podling's part is left to the GM (to-fix/ravenloft-features-open);
 *  4. sunlight: the Nosferatu takes its radiant damage at the start of its turn, on a sunlit scene only;
 *  5. Protective Swarm and Trapped Ground: a creature that walks in saves; Wayfarer Spirit goes with its Temporary Hit Points.
 */
import { openStage, has, said, pause, RHW, MM } from "../lib/creature-stage.mjs";
import { answerChoice, lend } from "../lib/arcana.mjs";

const PLAYER = "claude player";
const OPTION = id => `Compendium.dnd-ravenloft-horrors-within.options.Item.${id}`;
/** On the player's page: the engine window whose text matches, answered by the button that matches; null after `ms`. */
const ANSWER = `const re = new RegExp(args.re, "i"), button = new RegExp(args.button, "i");
  for ( const stop = Date.now() + args.ms; Date.now() < stop; await new Promise(r => setTimeout(r, 200)) ) {
    const w = [...foundry.applications.instances.values()].find(a => a.rendered && (a.element?.tagName === "DIALOG") && re.test(a.element.textContent));
    if ( !w ) continue;
    const buttons = [...w.element.querySelectorAll("button[data-action]")].map(b => ({ action: b.dataset.action, text: b.textContent.trim() }));
    const pick = buttons.find(b => button.test(b.text));
    const text = w.element.textContent.replace(/\\s+/g, " ").trim().slice(0, 300);
    if ( pick ) w.element.querySelector('button[data-action="' + pick.action + '"]').click();
    return { text, buttons: buttons.map(b => b.text), clicked: pick?.text ?? null };
  }
  return null;`;

export default {
  name: "review 478 — Ravenloft: offers and saves, GM's side and player's side",
  players: true,

  async run(ctx) {
    const s = await openStage(ctx, {
      Cleric: { uuid: MM("mmBerserker00000"), at: [10, 10], disposition: 1 },
      Harkon: { uuid: RHW("rhwHarkonLukas00"), at: [11, 10] },
      Victim: { uuid: MM("mmBandit00000000"), at: [14, 10] },
      Friend: { uuid: MM("mmBandit00000000"), at: [10, 14], disposition: 1 },
      Plant: { uuid: RHW("rhwBodytakerPlan"), at: [24, 10] },
      Striker: { uuid: MM("mmBerserker00000"), at: [23, 10], disposition: 1 },
      Nosferatu: { uuid: RHW("rhwVampireNosfer"), at: [30, 24] },
      Strigoi: { uuid: RHW("rhwStrigoi000000"), at: [10, 26] },
      Ivan: { uuid: RHW("rhwIvanDilisnya0"), at: [22, 26] },
      Walker: { uuid: MM("mmBerserker00000"), at: [16, 26], disposition: 1 }
    });
    if ( !s ) return;
    const cleric = s.token("Cleric");
    // The stand-in gets seventeen levels of Cleric, the feature, and belongs to the player.
    const own = await s.gm(`const a = canvas.scene.tokens.get(args.t).actor, u = game.users.getName(args.user);
      if ( !u ) return null;
      const pack = game.packs.get("dnd-players-handbook.classes");
      const entry = (await pack.getIndex({ fields: ["system.identifier"] })).find(i => i.system?.identifier === "cleric");
      const data = game.items.fromCompendium(await pack.getDocument(entry._id));
      data.system.levels = 17; data.system.advancement = [];
      await a.createEmbeddedDocuments("Item", [data]);
      await game.actors.get(canvas.scene.tokens.get(args.t).actorId).update({ ownership: { [u.id]: 3 } });
      return { user: u.id, levels: a.getRollData().classes?.cleric?.levels ?? null };`, { t: cleric.id, user: PLAYER });
    if ( !ctx.expect(!!own, `the account « ${PLAYER} » exists`) ) return;
    ctx.log(`cleric levels in the roll data: ${own.levels}`);
    const reaper = (await lend(ctx, cleric, OPTION("rhwCSDivineRea8I"))).itemId;
    const wayfarer = (await lend(ctx, cleric, OPTION("rhwCSWayfarerSqp"))).itemId;
    const who = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
      for ( let i = 0; (i < 40) && !(canvas.tokens.get(args.t)?.actor?.isOwner && canvas.tokens.get(args.t).actor.items.get(args.i)); i++ ) await new Promise(r => setTimeout(r, 250));
      return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.t)?.actor?.isOwner };`, { scene: s.built.scene, t: cleric.id, i: reaper });
    if ( !ctx.expect(!who.gm && who.owner, `a player's client owning the cleric (${JSON.stringify(who)})`) ) return;
    const uses = () => s.gm(`return canvas.scene.tokens.get(args.t).actor.items.get(args.i).system.uses.spent;`, { t: cleric.id, i: reaper });
    const drop = name => s.gm(`await canvas.scene.tokens.get(args.t).actor.applyDamage([{ value: 500, type: "slashing" }]); return true;`, { t: s.token(name).id });
    const wound = (name, hp) => s.gm(`await canvas.scene.tokens.get(args.t).actor.update({ "system.attributes.hp.value": args.hp }); return true;`, { t: s.token(name).id, hp });
    let r;

    // 1. Divine Reaper.
    await s.clean("Cleric", 200);
    await wound("Cleric", 50);
    if ( await s.fight(["Harkon", "Cleric", "Victim", "Friend"]) ) {
      const REAP = "Keeper of Souls|Divine Reaper";
      const dropAndAnswer = async (name, ms=9000) => {
        const [seen] = await Promise.all([ctx.asPlayer(ANSWER, { re: REAP, button: "use|yes|keeper|reaper|^ok", ms }), pause(800).then(() => drop(name))]);
        const atGm = ((await ctx.call("list-dialogs", { dialogsOnly: true })).windows ?? []).map(w => w.title);
        await pause(3500);
        return { seen, atGm };
      };
      let a = await dropAndAnswer("Friend");
      ctx.expect(!a.seen, `Divine Reaper: an ally's drop offers nothing (${JSON.stringify(a)})`);
      a = await dropAndAnswer("Victim");
      r = await s.read("Cleric");
      ctx.expect(!!a.seen?.clicked, `Divine Reaper: the offer opens at the player (${JSON.stringify(a)})`);
      ctx.expect(r.hp === 84, `the cleric regains twice its level (50 -> ${r.hp})`);
      ctx.expect((await uses()) === 1, `the use is spent (${await uses()})`);
      const spent = await ctx.engine("budget", { tokenId: cleric.id }).catch(err => ({ error: err.message }));
      ctx.log(`budget of the cleric: ${JSON.stringify(spent)}`.slice(0, 500));
      ctx.expect(!/"reaction":(1|true)/.test(JSON.stringify(spent?.spent ?? {})), "no Reaction is taken");
      await s.clean("Victim", 11);
      await pause(1500);
      a = await dropAndAnswer("Victim");
      ctx.expect(!a.seen, `no use left: nothing is offered (${JSON.stringify(a)})`);
      ctx.expect((await s.read("Cleric")).hp === r.hp, "and nothing is healed");
    }
    await ctx.endCombat();

    // 2. A creature's bite on the player's character.
    await s.clean("Cleric", 400);
    await s.force("Cleric", -60);
    await s.use("Harkon", "bkbAP80CotZv5I6H", { activityId: "Oe62AyLV6BHr5mlF", targets: ["Cleric"], face: 19, wait: 6000 });
    r = await s.read("Cleric");
    ctx.expect((r.hp < 400) && has(r, "Uk8FgTtAoBHvlNUd"), `Harkon's bite: the player's character fails and is cursed (${said(r)})`);
    const seen = await ctx.asPlayer(`return [...(canvas.tokens.get(args.t)?.actor?.statuses ?? [])];`, { t: cleric.id });
    ctx.expect(seen?.includes("cursed"), `the player's client sees the curse (${JSON.stringify(seen)})`);

    // 3. Transfer Harm.
    const strike = async pick => {
      await s.clean("Plant", 300);
      const weapon = await s.gm(`return canvas.scene.tokens.get(args.t).actor.items.find(i => i.type === "weapon").id;`, { t: s.token("Striker").id });
      const [answer, res] = await Promise.all([answerChoice(ctx, /Transfer Harm/i, pick, { ms: 12000 }),
        s.use("Striker", weapon, { targets: ["Plant"], face: 19, config: { autoReact: null }, wait: 4000 })]);
      return { answer, lost: 300 - (await s.read("Plant")).hp, res };
    };
    const hit = await strike(buttons => (buttons.find(b => /transfer harm|use|react/i.test(b.label)) ?? buttons[0])?.action);
    ctx.log(`Transfer Harm: ${JSON.stringify(hit.answer)}; the plant lost ${hit.lost}; ${JSON.stringify(hit.res?.targets?.[0]?.damage ?? hit.res?.targets?.[0])}`.slice(0, 1200));
    ctx.expect(!!hit.answer, "Transfer Harm: the window opens at the GM");
    const rolled = await s.gm(`return game.messages.contents.findLast(m => m.rolls.some(r => r.constructor.name === "DamageRoll"))?.rolls.reduce((n, r) => n + r.total, 0) ?? null;`);
    ctx.expect(rolled && (hit.lost === Math.floor(rolled / 2)), `Transfer Harm: taken, the plant loses half (${hit.lost} of ${rolled})`);

    // 4. Sunlight.
    for ( const sun of [false, true] ) {
      await s.gm(`await canvas.scene.update({ environment: { globalLight: { enabled: args.sun, bright: args.sun } } }); return true;`, { sun });
      await pause(1500);
      await s.clean("Nosferatu");
      const before = (await s.read("Nosferatu")).hp;
      if ( await s.fight(["Striker", "Nosferatu"]) ) {
        await s.turnOf("Nosferatu");
        await pause(2500);
        r = await s.read("Nosferatu");
        ctx.expect((r.hp < before) === sun, `Nosferatu, ${sun ? "in the sun: hurt" : "in the dark: not hurt"} at the start of its turn (${before} -> ${r.hp})`);
      }
      await ctx.endCombat();
    }

    // 5. Zones and the borrowed speed.
    await s.force("Walker", -60);
    await s.clean("Walker", 400);
    if ( await s.fight(["Strigoi", "Walker"]) ) {
      await s.use("Strigoi", "yFf6sf5BtD1RlIxV", { type: "save", targets: [], area: { shape: "circle", ...s.centre(10.5, 26.5), radius: 250 }, wait: 3500 });
      const bearer = await s.read("Strigoi");
      ctx.expect(!has(bearer, "lrb1GKI9z8gIjg0n"), `Protective Swarm: the strigoi itself is spared (${said(bearer)})`);
      await s.turnOf("Walker");
      await s.walk("Walker", [12, 26]);
      r = await s.read("Walker");
      ctx.expect(has(r, "lrb1GKI9z8gIjg0n") || (r.hp < 400), `Protective Swarm: a creature that walks in saves (${said(r)})`);
    }
    await ctx.endCombat();
    await s.place("Walker", [16, 20]);
    await s.clean("Walker", 400);
    if ( await s.fight(["Ivan", "Walker"]) ) {
      await s.use("Ivan", "JANYGGSqiAeg6Ef8", { type: "save", targets: [], area: { shape: "rectangle", x: 1800, y: 1800, width: 400, height: 400 }, wait: 3000 });
      await s.turnOf("Walker");
      await s.walk("Walker", [19, 20]);
      r = await s.read("Walker");
      ctx.expect((r.hp < 400) || has(r, "jnRg9RRF9m2G2F3Z"), `Trapped Ground: a creature that walks in saves (${said(r)})`);
      await s.turnOf("Ivan");
      await s.turnOf("Walker");
      const left = await s.gm(`return canvas.scene.regions.filter(r => r.name.startsWith("Trapped Ground")).length;`);
      ctx.expect(!left, `Trapped Ground: gone at the end of Ivan's next turn (${left} area left)`);
    }
    await ctx.endCombat();
    await s.clean("Cleric");
    // The cleric is no bard and its die would roll nothing: the effect is laid by the engine, with its Temporary Hit Points.
    await s.gm(`const a = canvas.scene.tokens.get(args.t).actor;
      const { placeItemEffect } = await import("/modules/dnd5e-combat/scripts/adapter/effects/effects.mjs");
      await a.update({ "system.attributes.hp.temp": 7 });
      await placeItemEffect(a.items.get(args.i), "n1cJ8q0VgbbetTM7", a); return true;`, { t: cleric.id, i: wayfarer });
    await pause(1500);
    r = await s.read("Cleric");
    ctx.expect(has(r, "n1cJ8q0VgbbetTM7") && (r.temp > 0), `Wayfarer Spirit: placed with its Temporary Hit Points (${said(r)})`);
    await s.gm(`await canvas.scene.tokens.get(args.t).actor.update({ "system.attributes.hp.temp": 0 }); return true;`, { t: cleric.id });
    await pause(2000);
    r = await s.read("Cleric");
    ctx.expect(!has(r, "n1cJ8q0VgbbetTM7"), `Wayfarer Spirit: gone with them (${said(r)})`);
    await s.done();
  }
};
