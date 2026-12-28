/**
 * Issue #475 — the same path for another reaction attack than Riposte: Bloodthirst (Scion of the Three, `dnd-heroes-faerun`) taken as its
 * melee attack against a creature 15 feet away. « Arène des sorts »: the Lanceur stands for the Rogue, the Cible is Bloodied.
 *  - the out-of-reach warning cancelled: no attack, the Reaction kept, the item's use not spent;
 *  - « Attack anyway »: the attack is made, the Reaction spent, the GM told.
 * Restores: lent items, class level, positions, Hit Points, combat, settings.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, combatWith, watchWindows } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const ANYWAY = /attack anyway|attaquer quand/i;
const NAME = /^\s*(Bloodthirst|Soif de sang)\s*$/i;

export default {
  name: "issue 475 — Bloodthirst's attack out of reach: nothing spent on « Cancel »",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur"), foe = await ctx.token("Cible");
    const grid = await ctx.gridSize();
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    for ( const t of [lead, foe] ) {
      const h = { ...(await ctx.position(t)), hp: await ctx.hp(t) };
      ctx.restore(async () => { await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}); await ctx.setHp(t, h.hp).catch(() => {}); });
    }
    for ( const [key, value] of [["reactionPrompts", "ask"], ["refusalMode", "level"], ["forcedAlerts", true]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was.before }));
    }
    const home = await ctx.position(lead);
    await ctx.call("move-token", { tokenId: foe.id, x: home.x + (3 * grid), y: home.y, elevation: 0 });
    const item = (await lend(ctx, lead, HOF("hofSotBloodthirs"))).itemId;
    await lend(ctx, lead, "Compendium.dnd5e.equipment24.Item.phbwepLongsword0", { ready: true });
    const cls = await page(`const a = canvas.tokens.get(args.t).actor; const [c] = await a.createEmbeddedDocuments("Item", [{ name: "Rogue", type: "class", system: { identifier: "rogue", levels: 13 } }]); return c.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.c)?.delete(); return true;`, { t: lead.id, c: cls }));
    const max = await page(`return canvas.tokens.get(args.t).actor.system._source.attributes.hp.max;`, { t: foe.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": args.m }); return true;`, { t: foe.id, m: max }));
    await pause(1500);
    const fight = await combatWith(ctx, [[foe, 20], [lead, 15]]);
    if ( !ctx.expect(await fight.turnOf(foe), "combat: the Cible's turn") ) return;

    const bloodied = async warning => {
      await page(`const c = game.combats.contents.at(-1); const cb = c.combatants.find(x => x.tokenId === args.t);
        await cb.setFlag("dnd5e-combat", "turn", { ...(cb.getFlag("dnd5e-combat", "turn") ?? {}), reaction: 1 }); return true;`, { t: lead.id });
      await page(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": 40, "system.attributes.hp.value": 40 }); return true;`, { t: foe.id });
      await pause(800);
      const since = await ctx.lastMessageId();
      const watch = watchWindows(ctx, (w, buttons) => {
        if ( buttons.some(b => ANYWAY.test(b.label ?? "")) ) return warning;
        const attack = buttons.find(b => NAME.test(b.label ?? ""));
        if ( attack ) return attack.action;
        return buttons.find(b => /^pick0$/.test(b.action ?? ""))?.action
          ?? buttons.find(b => /^(None|Rien|Aucune|Confirm|Valider)/i.test(b.label ?? ""))?.action ?? null;
      });
      await page(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.value": 10 }); return true;`, { t: foe.id });
      await pause(12000);
      const windows = await watch.stop();
      const messages = await ctx.messagesSince(since);
      const attacks = messages.filter(m => (m.type === "attack") && (m.alias === lead.name)).length;
      const spent = await page(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.uses.spent;`, { t: lead.id, i: item });
      const out = { warnings: windows.filter(w => w.buttons.some(b => ANYWAY.test(b))).length, attacks, spent,
        reaction: (await fight.budgetOf(lead)).reaction, alerts: messages.map(m => m.flags?.["dnd5e-combat"]?.gmAlert?.text).filter(Boolean) };
      ctx.log(`${warning}: ${JSON.stringify({ ...out, windows: windows.map(w => [w.title, w.buttons, w.answered]) })}`);
      return out;
    };

    let r = await bloodied("cancel");
    ctx.expect(r.warnings === 1, `the out-of-reach warning opens (${r.warnings})`);
    ctx.expect(!r.attacks && (r.reaction === 1) && !r.spent, `cancelled: no attack, the Reaction and the use kept (${r.attacks} attack, reaction ${r.reaction}, ${r.spent} use)`);
    r = await bloodied("go");
    ctx.expect((r.warnings === 1) && (r.attacks === 1) && (r.reaction === 0) && (r.alerts.length === 1),
      `attack anyway: the attack, the Reaction, the GM told (${r.warnings} warning, ${r.attacks} attack, reaction ${r.reaction}, ${r.alerts.length} alert)`);
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
