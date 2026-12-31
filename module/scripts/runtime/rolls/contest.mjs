/**
 * §72: the contest (content key `contest`: `{ activity?, skill, against, effect, exclusive? }`) — Insightful Fighting:
 * "a Wisdom (Insight) check against a creature it can see, contested by the target's Charisma (Deception) check; on a
 * success…". At `dnd5e.postUseActivity`, on the author's client: their roll, then the target's (on their player's if
 * connected, otherwise here), the outcome announced in chat; on a win, the activity's `effect` is placed on the target
 * (`exclusive`: those placed elsewhere by the same item drop). What the effect gives (Advantage, Disadvantage) is declared
 * separately (`triggers`, `preAttackRoll`). A player who wins against a creature that is not theirs may not write on it: the active GM
 * places the effect (`CONTEST_WIN_QUERY`). ROL-190: each side is judged on the total kept once what is offered after its die is answered.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contestOf, rollContestSkill, playerOwnerOf, applyContestWin, mayApplyWin, announceContest } from "../../adapter/rolls/contest.mjs";
import { checkCards } from "../../adapter/rolls/settled-check.mjs";
import { answerWaitMs } from "../../adapter/table/dialogs.mjs";
import { queryPlayer, waitLabel } from "../../adapter/table/player-wait.mjs";
import { contestOutcome, checkOutcome } from "../../core/rolls/contest.mjs";
import { actsFor, needsCheck } from "../../core/engine/requests.mjs";
import { route } from "../router.mjs";
import { log, loc, logQuiet, rolledAndShown, viaActiveGM } from "../shared.mjs";

export const CONTEST_QUERY = `${MODULE_ID}.contest`;
export const CONTEST_WIN_QUERY = `${MODULE_ID}.contestWin`;

/** The target's roll: on their player's client if connected (request), otherwise on this client. A player gone after their die: it counts. */
async function targetRoll(actor, skills, item) {
  const player = playerOwnerOf(actor);
  if ( player && (player !== game.user) ) {
    const cards = checkCards(actor, null, skills);
    const answer = await queryPlayer(player, CONTEST_QUERY, { actor: actor.uuid, skills },
      { timeout: answerWaitMs(), actor, label: waitLabel("Opposition", { item: item.name }) }).catch(logQuiet);
    if ( answer ) return answer;
    const card = cards.card();
    if ( card ) return { skill: card.system.skill, total: card.rolls[0].total };
  }
  return rollContestSkill(actor, skills, rolledAndShown);
}

/**
 * Active GM: the effect of a contest won on a player's page. Everything is read again from the two cards: the use (`usage`: the activity,
 * its rule) and the contest (`card`: the target, the outcome). Returns the number of effects applied.
 */
async function handleContestWin({ usage, card }, { user=null }={}) {
  const [used, contest] = [game.messages.get(usage ?? ""), game.messages.get(card ?? "")];
  const activity = used?.getAssociatedActivity?.() ?? null;
  const rule = contestOf(activity);
  const { outcome, item, target: uuid } = contest?.flags?.[MODULE_ID]?.contest ?? {};
  const target = await fromUuid(uuid ?? "");
  // §472: from a player, only with their own activity, and a contest they won with that item (safety refusal, not forceable).
  const theirs = !needsCheck(user) || (actsFor(user, activity?.actor) && [used, contest].every(m => m?.author?.id === user.id));
  if ( !rule || !target?.actor || !theirs || (outcome !== "win") || (item !== activity.item.uuid) ) {
    console.warn(`${MODULE_ID} | contestWin query from ${user?.name} refused: no contest won with ${activity?.item?.name ?? usage}`);
    return 0;
  }
  return applyContestWin(used, activity, target, rule);
}

async function onPostUse(activity, usageConfig, results) {
  const rule = contestOf(activity);
  if ( !rule || !results?.message ) return;
  const actor = activity.actor;
  const target = (results.message.system?.targets ?? []).map(t => fromUuidSync(t.token ?? "", { strict: false })).find(Boolean)
    ?? [...game.user.targets][0]?.document ?? null;
  if ( !actor || !target?.actor ) return ui.notifications.info(loc("Opposition.SansCible", { item: activity.item.name }));
  const mine = await rollContestSkill(actor, [rule.skill], rolledAndShown);
  // `dc`: a check against a fixed DC, without a roll from the target (Chain, Rope).
  const fixed = Number.isFinite(rule.dc);
  const theirs = fixed ? { skill: null, total: rule.dc, fixed: true } : await targetRoll(target.actor, rule.against, activity.item);
  if ( !mine || !theirs ) return;
  const outcome = fixed ? checkOutcome(mine.total, rule.dc) : contestOutcome(mine.total, theirs.total);
  const versus = fixed ? `DC ${rule.dc}` : `${target.name} ${theirs.skill} ${theirs.total}`;
  log(`${activity.item.name}: ${actor.name} ${mine.skill} ${mine.total} vs ${versus} → ${outcome}`);
  const card = await announceContest({ actor, target, mine, theirs, outcome, item: activity.item });
  if ( outcome !== "win" ) return;
  const n = mayApplyWin(activity, target, rule) ? await applyContestWin(results.message, activity, target, rule)
    : await viaActiveGM(CONTEST_WIN_QUERY, handleContestWin, { usage: results.message.id, card: card.id },
      { noGm: "Opposition.SansMJ", fallback: 0, label: "contest won: effect not placed" });
  if ( n ) log(`${activity.item.name}: effect applied to ${target.name}`);
}

export function registerContest() {
  CONFIG.queries[CONTEST_QUERY] = async ({ actor: uuid, skills }) => rollContestSkill(await fromUuid(uuid), skills, rolledAndShown);
  CONFIG.queries[CONTEST_WIN_QUERY] = handleContestWin;
  route("dnd5e.postUseActivity", onPostUse, { label: "contest not played" });
}
