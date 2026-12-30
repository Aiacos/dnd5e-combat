/**
 * ROL-190 (Core#512, last part): a contest (content key `contest`) waits for the Heroic Inspiration window on each side, and is judged on the
 * dice that are kept. « Arène de test »; the player « claude player » owns the Magicien. A test item opposes Insight to Deception; the
 * window stays open for 2 s unless said otherwise.
 *  1. THE TARGET'S SIDE — the GM uses the Bandit's item on the Magicien, whose Deception is rolled on the player's page: a. a 2 rerolled
 *     into a 20; b. the 2 is kept; c. nobody answers (window of 5 s): the 2 is kept, at the end; d. the player thinks for 33 s, longer than
 *     the former wait of 30 s (window of 40 s): their new roll still counts; e. the player leaves with the window open: their die counts, the
 *     GM's page does not roll a second one.
 *  2. THE AUTHOR'S SIDE — the Magicien's item on the Bandit: a. used by the player, a 2 rerolled into a 20; b. used by the GM, the question
 *     goes to the player's page; c. the Chain (Athletics against DC 13, no roll from the target), used by the GM: a 2 rerolled into a 20
 *     binds the Bandit. (Used by the player, the verdict is right but the Bandit is not bound: another defect, not this scenario's subject.)
 * Put back: the items, the content, the effects, Inspiration, settings.
 */
import { heroicStage, pause, show } from "../lib/heroic-watch.mjs";

const CORE = "dnd5e-combat";
const CONTEST_ID = "test-late-contest";
const ACTIVITY = "tstLateContest00";
const EFFECT = "tstLateContestE0";
const CHAIN = "Compendium.dnd5e.equipment24.Item.phbagChain000000";
const CHAIN_ACTIVITY = "nkqvEiPdXCyiJ9ub";

/** On the player's page: the item used on the target, not awaited. */
const USE = `canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true });
  game.actors.get(args.actor).items.get(args.item).system.activities.get(args.activity)
    .use({ "${CORE}": { confirmed: true, autoReact: "none" } }, { configure: false }, {}).catch(e => console.error(e));
  return true;`;

export default {
  name: "Heroic Inspiration before the verdict: a contest, on the target's side and on the author's",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Bandit required: not applicable"); return; }
    const [mage, bandit] = await Promise.all(["Magicien", "Bandit"].map(n => ctx.token(n)));
    const { gm, player, set, inspired, inspire, play, expectVerdict, part } = await heroicStage(ctx);
    const was = await inspired(mage.actorId);
    ctx.restore(() => inspire(mage.actorId, was));
    const { before } = await ctx.engine("overrideContent", { identifier: CONTEST_ID, entry: { contest: { skill: "ins", against: ["dec"], effect: EFFECT } } });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: CONTEST_ID, entry: before }).catch(() => {}));
    const itemData = { name: "Test: late contest", type: "feat", img: "icons/svg/upgrade.svg",
      effects: [{ _id: EFFECT, name: "Test: late contest won", img: "icons/svg/upgrade.svg", transfer: false }],
      system: { identifier: CONTEST_ID, activities: { [ACTIVITY]: { _id: ACTIVITY, type: "utility", name: "Contest",
        activation: { type: "action", value: 1 }, effects: [{ _id: EFFECT }], target: { affects: { type: "creature", count: "1" } } } } } };
    const lend = async token => {
      const id = await gm(`const [i] = await canvas.scene.tokens.get(args.token).actor.createEmbeddedDocuments("Item", [args.data], { keepEmbeddedIds: true }); return i.id;`, { token: token.id, data: itemData });
      ctx.restore(() => gm(`await canvas.scene.tokens.get(args.token).actor.items.get(args.id)?.delete(); return true;`, { token: token.id, id }));
      return id;
    };
    const clean = async () => {
      for ( const t of [mage, bandit] ) await ctx.removeEffectsNamed(t, /^(Test: late contest won|Bound)$/).catch(() => {});
      await ctx.removeStatusEffects(bandit, "restrained");
    };
    ctx.restore(clean);
    ctx.restorePlayer(`canvas.tokens.get(args.target)?.setTarget(false, { releaseOthers: true }); return true;`, { target: bandit.id });

    /** `side`: whose total is read on the card; `high`: whether the die that is kept is the 20. */
    const contest = async (label, { side, high, faces=[2, 20], answer="pick1", seconds=20, hold, leave=false, rolls=player, judges=gm, pattern="Test: late contest: .* vs ", start }) => {
      await set("combatWindowSeconds", seconds);
      await inspire(mage.actorId, true);
      const known = await gm(`return [...game.messages.keys()];`);
      const r = await play({ pattern, faces, answer, leave, ...(hold ? { hold } : {}), rolls, judges, start, ms: 90000 });
      if ( leave ) await player(`game.socket.connect(); await new Promise(r => setTimeout(r, 4000));
        for ( const app of foundry.applications.instances.values() ) if ( app.element?.classList.contains("dnd5e-combat-heroic") ) await app.close(); return game.socket.connected;`);
      const { card, checks } = await gm(`const added = game.messages.contents.filter(m => !args.known.includes(m.id));
        return { card: added.find(m => m.flags["${CORE}"]?.contest)?.flags["${CORE}"].contest ?? null,
          checks: added.filter(m => (m.speaker.actor === args.actor) && m.system?.skill && m.rolls.length).map(m => [m.system.skill, m.rolls[0].total]) };`, { known, actor: mage.actorId });
      expectVerdict(label, r, { verdict: / → (win|lose|tie)$/, unanswered: (answer || leave) ? null : seconds });
      ctx.expect(!!card && ((card[side] >= 15) === high), `${label}: the card shows the die that is kept (${show(card)})`);
      ctx.expect(checks.length === 1, `${label}: the Magicien's check is rolled once (${show(checks)})`);
      await pause(800);
      return card;
    };
    const [onBandit, onMage] = [await lend(bandit), await lend(mage)];
    const target = { side: "theirs", start: () => ctx.use({ tokenId: bandit.id, itemId: onBandit, targetTokenIds: [mage.id] }) };
    await part("1a. the target's side, 2 rerolled into 20", l => contest(l, { ...target, high: true }));
    await part("1b. the target's side, 2 kept", l => contest(l, { ...target, faces: [2], answer: "pick0", high: false }));
    await part("1c. the target's side, nobody answers", l => contest(l, { ...target, faces: [2], answer: null, seconds: 5, high: false }));
    await part("1d. the target's side, answered after 33 s", l => contest(l, { ...target, seconds: 40, hold: 33000, high: true }));
    await part("1e. the target's side, the player leaves with the window open", l => contest(l, { ...target, faces: [20], leave: true, high: true }));

    const author = { side: "mine", high: true };
    await part("2a. the author's side, used by the player", l => contest(l, { ...author, judges: player,
      start: () => player(USE, { actor: mage.actorId, item: onMage, activity: ACTIVITY, target: bandit.id }) }));
    await part("2b. the author's side, used by the GM", l => contest(l, { ...author, rolls: gm, start: () => ctx.use({ tokenId: mage.id, itemId: onMage, targetTokenIds: [bandit.id] }) }));
    await part("2c. the Chain, 2 rerolled into 20", async label => {
      await clean();
      const chain = await ctx.ensureItem(mage, CHAIN, { byUuid: true });
      const card = await contest(label, { ...author, rolls: gm, pattern: " ath -?\\d+ vs DC 13 ",
        start: () => ctx.use({ tokenId: mage.id, itemId: chain, activityId: CHAIN_ACTIVITY, targetTokenIds: [bandit.id] }) });
      await pause(1000);
      ctx.expect((card?.outcome === "win") && (await ctx.effects(bandit)).some(e => e.name === "Bound"), `${label}: the Bandit is bound (${card?.outcome})`);
    });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
