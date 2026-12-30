/**
 * ROL-190 (Core#512), NOT FIXED YET: a contest (content key `contest`) judges each side on the first die, before the Heroic Inspiration
 * window is answered. Fails on the current code; to move to `tools/scenarios/` with the fix (runtime/rolls/contest.mjs and
 * adapter/rolls/contest.mjs).
 * « Arène de test »; the player « claude player » owns the Magicien. A test item with a contest: Insight against Deception.
 *  1. THE TARGET'S SIDE — the Bandit (GM) against the Magicien: their Deception is rolled on the player's page, a 2 rerolled into a 20:
 *     the card must come after the answer, with the new total.
 *  2. THE AUTHOR'S SIDE — the Magicien, played by the player, against the Bandit: their Insight, same thing.
 * Put back: the items, the content, the effects, Inspiration, settings.
 */
import { heroicStage, pause, show } from "../../lib/heroic-watch.mjs";

const CORE = "dnd5e-combat";
const CONTEST_ID = "test-late-contest";
const ACTIVITY = "tstLateContest00";
const EFFECT = "tstLateContestE0";

export default {
  name: "Heroic Inspiration before the verdict: a contest, on the target's side and on the author's",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Bandit required: not applicable"); return; }
    const [mage, bandit] = await Promise.all(["Magicien", "Bandit"].map(n => ctx.token(n)));
    const { gm, player, inspired, inspire, play, part } = await heroicStage(ctx);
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
    ctx.restore(() => Promise.all([mage, bandit].map(t => ctx.removeEffectsNamed(t, /Test: late contest/).catch(() => {}))));
    const contest = async (label, { side, judges, start }) => {
      await inspire(mage.actorId, true);
      const since = await ctx.lastMessageId();
      const r = await play({ pattern: "Test: late contest: .* vs ", faces: [2, 20], answer: "pick1", rolls: player, judges, start });
      ctx.log(`${label}: ${show(r)}`);
      ctx.expect(!!r.window, `${label}: the Heroic Inspiration window opens on the player's page`);
      ctx.expect(!!r.lines[0] && (r.lines[0].at >= r.answered), `${label}: the contest is judged after the answer (${r.lines[0] ? r.lines[0].at - r.answered : "?"} ms)`);
      const card = (await ctx.messagesSince(since)).find(m => m.flags?.[CORE]?.contest)?.flags[CORE].contest ?? null;
      ctx.expect(card?.[side] >= 15, `${label}: the card shows the new total (${show(card)})`);
      await pause(1000);
    };
    const [onBandit, onMage] = [await lend(bandit), await lend(mage)];
    await part("1. contest, the target's side", l => contest(l, { side: "theirs", judges: gm,
      start: () => ctx.use({ tokenId: bandit.id, itemId: onBandit, targetTokenIds: [mage.id] }) }));
    await part("2. contest, the author's side", l => contest(l, { side: "mine", judges: player,
      start: () => player(`canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true });
        game.actors.get(args.actor).items.get(args.item).system.activities.get("${ACTIVITY}").use({ "${CORE}": { confirmed: true, autoReact: "none" } }, { configure: false }, {}).catch(e => console.error(e));
        return true;`, { actor: mage.actorId, item: onMage, target: bandit.id }) }));
    ctx.restorePlayer(`canvas.tokens.get(args.target)?.setTarget(false, { releaseOthers: true }); return true;`, { target: bandit.id });
  }
};
