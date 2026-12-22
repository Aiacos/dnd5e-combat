/**
 * Issue #463: Polymorph after its save (content `transformsOnFail`). dnd5e leaves the transformation to a second activity that nobody
 * reached. The save failed (or accepted), the caster's player chooses the form in dnd5e's list (the GM for a caster without a connected
 * player), and the active GM transforms the target; the form lasts as long as the effect placed on it.
 */
import { MODULE_ID } from "../../constants.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { fromTrusted } from "../../core/engine/requests.mjs";
import { isReplayUsage } from "../../core/effects/endings.mjs";
import { polymorphedTargets } from "../../core/spells/polymorph.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { rollerFor } from "../../adapter/spells/concentration.mjs";
import { concentrationOn } from "../../adapter/summons/summons.mjs";
import { whileAwaiting } from "../../adapter/table/awaiting.mjs";
import { queryPlayer, waitLabel } from "../../adapter/table/player-wait.mjs";
import { browseForms, holdsForm, noteDueForm, polymorphLimits, polymorphToken, readForm, stillShaped, takeTrueForm, transformActivityOf
} from "../../adapter/spells/polymorph.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log, loc, locEsc, notice, say } from "../shared.mjs";
import { askAnyway } from "../turn/turn.mjs";

export const FORM_QUERY = `${MODULE_ID}.polymorphForm`;
/** Reading a list of creatures takes time: the question has no countdown, only this bound. */
export const FORM_TIMEOUT = 600000;

/** The spells (item uuid) whose list is open on this client. */
export const choosingHere = new Set();

/**
 * On the client that chooses: dnd5e's list, opened again after a form refused and not forced. Closed: null.
 * @param {{caster: string, activity: string, target: string, limits: {maxCr: number, types: string[]}}} payload
 * @returns {Promise<{uuid: string, forced: boolean}|null>}
 */
async function chooseForm({ caster: casterUuid, activity: activityUuid, target, limits }, { user=null }={}) {
  if ( !fromTrusted(user) ) return null;   // only the GM asks
  const caster = await fromUuid(casterUuid);
  const item = (await fromUuid(activityUuid))?.item;
  if ( !caster || !item ) return null;
  ui.notifications.info(loc("Metamorphose.Choisir", { item: item.name, name: target, max: limits.maxCr }));
  choosingHere.add(item.uuid);
  return whileAwaiting(caster, "choice", async () => {
    for ( ;; ) {
      const uuid = await browseForms(limits);
      if ( !uuid ) return null;
      const form = await readForm(uuid, limits);
      if ( !form ) continue;
      if ( !form.refusal ) return { uuid, forced: false };
      const reason = locEsc(`Metamorphose.Refus.${form.refusal}`, { form: form.source.name, name: target, max: limits.maxCr });
      if ( await askAnyway(`${item.name} — ${caster.name}`, [reason], { actor: caster, item, targets: [target] }) ) return { uuid, forced: true };
    }
  }).finally(() => choosingHere.delete(item.uuid));
}

/** The caster's player chooses, or the GM: no connected player, or one who left without answering. */
async function askForm(caster, payload) {
  const userId = rollerFor(caster);
  if ( !userId || (userId === game.user.id) ) return chooseForm(payload);
  try {
    return await queryPlayer(game.users.get(userId), FORM_QUERY, payload,
      { timeout: FORM_TIMEOUT, actor: caster, label: waitLabel("Choix", { item: fromUuidSync(payload.activity)?.item?.name ?? "" }) });
  } catch(err) {
    log(`${caster.name}: no form chosen by the player (${err.message}), the GM is asked`);
    return chooseForm(payload);
  }
}

const seen = new Set();
/** On the active GM: the tokens whose form is being asked, one list at a time for each. */
const asked = new Set();

async function onResolution(resolution) {
  if ( (resolution?.step !== STEPS.DONE) || seen.has(resolution.id) ) return;
  const used = fromUuidSync(resolution.activity ?? "", { strict: false });
  const item = used?.item;
  if ( (used?.type === "transform") || (contentOf(item).entry?.transformsOnFail !== true) ) return;
  const message = game.messages.get(resolution.carrier);
  if ( isReplayUsage(message?.flags?.[MODULE_ID]) ) return;
  const targets = polymorphedTargets(resolution);
  const activity = transformActivityOf(item);
  if ( !targets.length || !activity ) return;
  seen.add(resolution.id);
  const level = Number(message?.system?.level) || Number(item.system.level) || 0;
  for ( const target of targets ) await polymorphTarget(item, activity, await fromUuid(target.token), level);
}

/** Also asked again by `polymorph-again.mjs` when the list was closed. Active GM. */
export async function polymorphTarget(item, activity, token, level) {
  if ( !token || asked.has(token.uuid) ) return;
  asked.add(token.uuid);
  try { await giveForm(item, activity, token, level); }
  finally { asked.delete(token.uuid); }
}

async function giveForm(item, activity, token, level) {
  const caster = item.actor;
  if ( !token.actor ) return;
  // A form over another one: dnd5e would forget the first (a Druid's Wild Shape). Nothing is changed, the GM decides.
  const alreadyShaped = () => {
    if ( !token.actor?.isPolymorphed ) return false;
    log(`${item.name}: ${token.name} already has another form, nothing is changed`);
    say({ actor: caster }, locEsc("Metamorphose.DejaTransformee", { item: item.name, name: token.name }), null,
      { whisper: game.users.filter(u => u.isGM).map(u => u.id) });
    return true;
  };
  if ( alreadyShaped() ) return;
  const concentrated = !!concentrationOn(item);
  await noteDueForm(concentrationOn(item), token, { due: true, level });   // until a form is taken: the spell used again asks for it
  const limits = polymorphLimits(token.actor, activity);
  const answer = await askForm(caster, { caster: caster.uuid, activity: activity.uuid, target: token.name, limits });
  const form = answer?.uuid ? await readForm(answer.uuid, limits) : null;
  // The list may stay open for a while: the spell, the token and its form are read again.
  const concentration = concentrationOn(item);
  if ( (concentrated && !concentration) || !token.parent?.tokens.has(token.id) ) {
    log(`${item.name}: ended before a form was chosen for ${token.name}`);
    return;
  }
  if ( !form || (form.refusal && !answer.forced) ) {
    log(`${item.name}: no form chosen for ${token.name}`);
    await say({ actor: caster }, locEsc("Metamorphose.SansForme", { item: item.name, name: token.name }));
    return;
  }
  if ( alreadyShaped() ) return;
  const name = token.name;
  await noteDueForm(concentration, token, { due: false, level });   // before the form copies the Concentration (cast on oneself)
  const shaped = await polymorphToken(token, form.source, activity, { concentration, level });
  if ( !shaped ) return void (await noteDueForm(concentration, token, { due: true, level }));
  log(`${item.name}: ${name} takes the form of ${form.source.name}`);
  notice(token, form.source.name, "gain", { all: true, action: "polymorph", outcome: "success" });
}

/** The returns under way, ours or another's (dnd5e's « Restore », Moonbeam): one creature takes its true form back once. */
const returning = new WeakSet();

async function onEffectDeleted(effect) {
  const actor = effect.parent;
  if ( returning.has(actor) || !stillShaped(actor) ) return;
  const back = await takeTrueForm(actor);
  if ( !back ) return;
  log(`${back.name} takes its true form back (${effect.name} ended)`);
  const token = back.isToken ? back.token : back.getActiveTokens?.(false, true)?.[0];
  if ( token ) notice(token, { key: "Metamorphose.Retour" }, "ended", { all: true, action: "spellEnds", outcome: "success" });
}

export function registerPolymorph() {
  CONFIG.queries[FORM_QUERY] = chooseForm;   // on every client: the caster's player answers
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`polymorph:${resolution?.id}`, () => onResolution(resolution)),
    { executor: true, label: "Polymorph: target not transformed" });
  route("dnd5e.revertOriginalForm", actor => { returning.add(actor); }, { label: "Polymorph: return not noted" });
  route("deleteActiveEffect", effect => (holdsForm(effect) ? enqueue(`polymorph:${effect.parent.uuid}`, () => onEffectDeleted(effect)) : null),
    { executor: true, label: "Polymorph: true form not taken back" });
}
