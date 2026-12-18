/**
 * §714 (#358, step 3a): what the two `pousser-jusqu-a*` scenarios share. A push "up to" a distance opens ONE question for whoever
 * plays the author ("How far do you move <name>?": the longest distance first, then each square, then "Don't move it"); this
 * watches the open windows while a scenario plays an action, answers each question with the button an answer matches (or leaves
 * it to the timer), and records what each window offered.
 */
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const QUESTION = /How far do you move|De combien déplacer/i;
const SAVAGE = /Savage Attacker|Sauvagerie martiale/i;
const text = d => `${d.title ?? ""} ${d.content ?? d.text ?? ""}`;

/**
 * @param {object} ctx  The scenario's context (tools/scenario.mjs).
 * @returns {{ watching: Function, squares: Function }}
 */
export function pushQuestions(ctx) {
  /**
   * Plays `run` while the distance questions that open are answered, in the order they open: `answers[i]` is a RegExp tested against
   * the button labels, or null to let that window run out. Questions beyond the list are left to the timer. The Savage Attacker
   * window of a Fighter, which opens first, is confirmed as it stands (it is not an answer).
   * @returns {Promise<{ seen: Array<{ labels: string[], answered: string|null }>, result: any }>}
   */
  async function watching(answers, run) {
    const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    const seen = [];
    let done = false;
    const watch = (async () => {
      while ( !done ) {
        const w = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 1000, details: true }).catch(() => null);
        for ( const d of w?.windows ?? [] ) {
          known.push(d.id);
          if ( SAVAGE.test(text(d)) ) {
            const ok = (d.buttons ?? []).find(x => /Confirm|Frapper|Valider/i.test(x.label ?? ""));
            await ctx.call("answer-dialog", { id: d.id, button: ok?.action ?? ok?.label }).catch(() => {});
            continue;
          }
          if ( !QUESTION.test(text(d)) ) continue;
          const labels = (d.buttons ?? []).map(b => b.label);
          const wanted = answers[seen.length] ?? null;
          const button = wanted ? (d.buttons ?? []).find(b => wanted.test(b.label ?? "")) : null;
          seen.push({ labels, answered: button?.label ?? null });
          if ( button ) await ctx.call("answer-dialog", { id: d.id, button: button.action ?? button.label }).catch(() => {});
        }
      }
    })();
    let result;
    try { result = await run(); }
    finally { done = true; await watch; }
    return { seen, result };
  }

  /** Whole squares between a token's top-left corner and a point. */
  async function squares(token, from) {
    const grid = await ctx.gridSize();
    const at = await ctx.position(token);
    return Math.round(Math.hypot(at.x - from.x, at.y - from.y) / grid);
  }

  return { watching, squares };
}

/**
 * §715 (#358, step 3b): the bench's pre-generated characters have no player owner, so the Core reads them as creatures the GM plays
 * and (setting `npcChoices` at its default) answers an "up to" distance itself, with no window. A scenario that checks the question
 * itself asks the GM for it, as a table with the player away would. Restored at the end; a Core without the setting is left alone.
 */
export async function askTheGm(ctx) {
  const s = await ctx.engine("setting", { key: "npcChoices", value: "ask" }).catch(() => null);
  if ( s ) ctx.restore(() => ctx.engine("setting", { key: "npcChoices", value: s.before }).catch(() => {}));
}
