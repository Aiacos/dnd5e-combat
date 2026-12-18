/**
 * Silver Dragon's Paralyzing Breath, the repeated save of the first stage left unanswered. The text asks for ONE save at the end of
 * the target's next turn; nobody answers it. Checked (each with its opposite):
 *  - over three rounds, a single card is open (no new one is asked at every end of the target's turn);
 *  - the first-stage effect lapses (3 rounds, marked expired); a late FAILURE then still places the second stage, a late SUCCESS leaves
 *    nothing, and the same card answered again places nothing more;
 *  - the effect removed by hand (the GM deleted it): a late failure places nothing;
 *  - a second breath replaces the first-stage effect: the open card follows the new effect, still one card, and its failure places
 *    the second stage.
 * Restores positions, hit points, effects, combat and the lent item. Shared play: tools/lib/two-stage-breath.mjs.
 */
import { ARENA, playTwoStageBreath } from "../lib/two-stage-breath.mjs";

export default {
  name: "souffle-sauvegarde-sans-reponse — an unanswered repeated save of a two-stage breath: one card, answered late (Spell Arena)",
  scene: ARENA,

  async run(ctx) {
    await playTwoStageBreath(ctx, {
      breath: "Compendium.dnd-monster-manual.actors.Actor.mmAdultSilverDra.Item.mmParalyzingBrea",
      first: "incapacitated", second: "paralyzed", firstEffect: "MML0hjuixzKZ61FT", secondEffect: "qHhQi1VSyVic0Z22", seconds: 60,
      only: true,
      async stageTwoCases() {},

      async moreParts(h) {
        const { ctx: c, cfg, statuses, carried, force, startFight, nextTurn, pause, part, script, actorOf } = h;
        // "Nobody answers": this page's saving throw of the Enemy is held back (the test's own wrapper, put back at the end), then played
        // later with the arguments the engine gave it, exactly as a roll that came late. The first save of each breath is not held.
        const hold = on => script(`const A = CONFIG.Actor.documentClass;
          if ( !globalThis.__hold ) { globalThis.__hold = { orig: A.prototype.rollSavingThrow, held: [], on: false, id: null };
            A.prototype.rollSavingThrow = function(...args) { const h = globalThis.__hold; if ( h.on && (this.id === h.id) ) { h.held.push(args); return Promise.resolve(); } return h.orig.apply(this, args); }; }
          globalThis.__hold.id = ${actorOf}.id; globalThis.__hold.on = ${on}; return true;`);
        const firstStage = () => script(`return ${actorOf}.effects.filter(e => e.statuses.has("${cfg.first}")).map(e => ({ uuid: e.uuid, from: e.origin }));`);
        const releaseOne = () => script(`const h = globalThis.__hold; const held = h.held.shift(); if ( !held ) return 0; const on = h.on; h.on = false; await h.orig.apply(${actorOf}, held); h.on = on; return 1;`);
        const release = () => script(`const h = globalThis.__hold; h.on = false; const out = h.held.splice(0);
          for ( const args of out ) await h.orig.apply(${actorOf}, args); return out.length;`);
        const unpatch = () => script(`const h = globalThis.__hold; if ( h ) { CONFIG.Actor.documentClass.prototype.rollSavingThrow = h.orig; delete globalThis.__hold; } return true;`);
        c.restore(unpatch);
        const breathe = async () => { await hold(false); const id = await h.breathe(); await hold(true); return id; };
        const cards = async since => (await h.messagesSince(since)).filter(m => (m.type === "usage") && m.flags?.["dnd5e-combat"]?.resave);
        const turns = async n => { for ( let i = 0; i < n; i++ ) { await nextTurn(); await pause(2500); } };
        /** Breath, then passes turns with the save left open until the first-stage effect has lapsed. Rends the first message id. */
        const toLapse = async () => {
          if ( !await startFight() ) return null;
          const since = await breathe();
          await turns(5);   // the Enemy's turn ends in rounds 1, 2 and 3
          const open = await cards(since);
          c.expect(open.length === 1, `over three rounds, one repeated save is open (${open.length}: ${JSON.stringify(open.map(m => [m.id, m.flags["dnd5e-combat"].resave.moment, m.flags["dnd5e-combat"].resave.answered ?? null, m.type]))})`);
          c.expect((await statuses()).includes(cfg.first), "the first stage is still on the Enemy while the save is open");
          for ( let i = 0; (i < 8) && !(await carried()).some(e => e.statuses.includes(cfg.first) && e.duration?.expired); i++ ) await turns(1);
          const lapsed = (await carried()).find(e => e.statuses.includes(cfg.first));
          c.expect(!!lapsed?.duration?.expired, `the first-stage effect has lapsed (${JSON.stringify(lapsed?.duration)})`);
          c.expect((await cards(since)).length === 1, "still one card after the lapse");
          return since;
        };
        const answer = async (since, bonus, label) => {
          await force(bonus);
          const [card] = await cards(since);
          if ( !c.expect(!!card, `${label}: the card is there`) ) return null;
          const played = await release();
          c.expect(played >= 1, `${label}: the held saving throw is rolled now (${played})`);
          await c.settle(card.id, { timeoutMs: 45000 }).catch(() => null);
          await pause(2500);
          return card;
        };

        await part("late failure after the lapse", async () => {
          const since = await toLapse();
          if ( !since ) return;
          const card = await answer(since, -40, "late failure");
          const now = await statuses();
          c.expect(now.includes(cfg.second) && !now.includes(cfg.first), `a late failure places ${cfg.second} (${now.join(", ") || "none"})`);
          const fx = (await carried()).filter(e => e.statuses.includes(cfg.second));
          c.expect(fx.length === 1, `one ${cfg.second} effect (${fx.length})`);
          // The same card answered again places nothing more.
          if ( card ) {
            await pause(1500);
            c.expect((await carried()).filter(e => e.statuses.includes(cfg.second)).length === 1, "nothing more is placed after the answer");
          }
        });

        await part("late success after the lapse", async () => {
          const since = await toLapse();
          if ( !since ) return;
          await answer(since, 40, "late success");
          const now = await statuses();
          c.expect(!now.includes(cfg.second) && !now.includes(cfg.first), `a late success leaves nothing (${now.join(", ") || "none"})`);
        });

        await part("effect removed by hand, late failure", async () => {
          const since = await toLapse();
          if ( !since ) return;
          await c.removeEffectsFrom(h.target, h.identifier());
          await pause(1000);
          c.expect(!(await statuses()).includes(cfg.first), "the GM removed the first-stage effect");
          await answer(since, -40, "late failure, effect gone");
          const now = await statuses();
          c.expect(!now.includes(cfg.second), `nothing is placed once the effect is gone (${now.join(", ") || "none"})`);
        });

        await part("two dragons breathe on the same target", async () => {
          const allyId = (await c.token("Allié")).actorId;
          const { data } = await c.call("get-compendium-entry", { uuid: cfg.breath });
          const { _id, folder, ownership, _stats, ...itemData } = data;
          ((itemData.flags ??= {}).dnd5e ??= {}).sourceId = cfg.breath;
          const lent = (await c.call("upsert-actor-item", { actorId: allyId, itemData, match: { path: "flags.dnd5e.sourceId", value: cfg.breath } })).id;
          c.restore(() => c.call("remove-embedded-item", { documentType: "Actor", id: allyId, itemId: lent }).catch(() => {}));
          if ( !await startFight() ) return;
          const ally = await c.token("Allié");
          const box = await c.box(h.target);
          const since = await breathe();
          await hold(false);
          await force(-40);
          const used = await c.use({ tokenId: ally.id, itemId: lent, activityType: "save", targetTokenIds: [h.target.id], consume: false, area: { shape: "rectangle", ...box } });
          await c.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
          await pause(1500);
          await hold(true);
          const two = await firstStage();
          c.expect(two.length === 2, `two first-stage effects, one per dragon (${two.length})`);
          await turns(2);   // the Enemy's turn ends: each effect asks its own save
          const open = (await cards(since)).sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
          c.expect(open.length === 2, `two cards are open, one per effect (${open.length})`);
          const named = open.map(m => m.flags["dnd5e-combat"].resave.effect);
          c.expect(new Set(named).size === 2 && two.every(e => named.includes(e.uuid)), `each card answers for its own effect (${JSON.stringify(named)})`);
          // The first card fails, the second succeeds.
          await force(-40);
          await releaseOne();
          await pause(2500);
          let now = await statuses();
          c.expect(now.includes(cfg.second), `the failed save gives ${cfg.second} (${now.join(", ") || "none"})`);
          c.expect((await firstStage()).length === 1, "the other dragon's first stage is still there");
          await force(40);
          await releaseOne();
          await pause(2500);
          const left = await firstStage();
          now = await statuses();
          c.expect(left.length === 0, `the succeeded save ends only its own first stage (${left.length} left)`);
          c.expect(now.includes(cfg.second), `${cfg.second} stays (${now.join(", ") || "none"})`);
        });

        await part("a second breath refreshes the effect", async () => {
          if ( !await startFight() ) return;
          const since = await breathe();
          await turns(2);   // the Enemy's turn ends: the card is asked; the Caster's turn begins (round 2)
          c.expect((await cards(since)).length === 1, "one card after the first end of turn");
          const before = await firstStage();
          const cardBefore = (await cards(since))[0]?.flags?.["dnd5e-combat"]?.resave?.effect;
          await breathe();
          const after = await firstStage();
          c.log(`REFRESH first-stage effects: before ${JSON.stringify(before.map(e => e.uuid))} after ${JSON.stringify(after.map(e => e.uuid))}; card before ${cardBefore}`);
          c.expect(after.length === 1, `a second breath leaves one first-stage effect (${after.length}), ${before[0]?.uuid === after[0]?.uuid ? "the same effect refreshed" : "replaced by a new one"}`);
          await turns(2);   // the Enemy's turn ends again
          const open = await cards(since);
          c.expect(open.length === 1, `still one card after the second breath (${open.length})`);
          const target = open[0]?.flags?.["dnd5e-combat"]?.resave?.effect;
          const now1 = await firstStage();
          c.log(`REFRESH card flag after: ${target}; current: ${JSON.stringify(now1.map(e => e.uuid))}`);
          c.expect(now1.some(e => e.uuid === target), "the card's flag names the first-stage effect now on the Enemy");
          const lives = target ? await script(`return !!fromUuidSync(${JSON.stringify(target)}, { strict: false });`) : false;
          c.expect(lives === true, "the open card answers for an effect the Enemy still carries");
          await answer(since, -40, "failure after the refresh");
          const now = await statuses();
          c.expect(now.includes(cfg.second) && !now.includes(cfg.first), `its failure places ${cfg.second} (${now.join(", ") || "none"})`);
        });
      }
    });
  }
};
