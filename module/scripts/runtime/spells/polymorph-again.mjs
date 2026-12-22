/**
 * Issue #463: Polymorph used again while its form is still to be chosen (the list of creatures was closed, or is still open). dnd5e would cast it anew: a
 * second slot, a second save. The user is asked first: choose the form of the running spell, which costs nothing, or cast the spell
 * again, which goes on as usual. A form already taken is not asked again: the spell gives one form for its duration.
 * Registered BEFORE the pointer and the legality: neither a target nor an action is needed to choose the form.
 */
import { MODULE_ID } from "../../constants.mjs";
import { actsFor } from "../../core/engine/requests.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { handleChoiceQuery } from "../../adapter/engine/choices.mjs";
import { concentrationOn } from "../../adapter/summons/summons.mjs";
import { closeFormList, dueForms, raiseFormList, transformActivityOf } from "../../adapter/spells/polymorph.mjs";
import { relaunchUse } from "../engine/relaunch.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log, locEsc, loc, viaActiveGM } from "../shared.mjs";
import { FORM_TIMEOUT, choosingHere, polymorphTarget } from "./polymorph.mjs";

export const AGAIN_QUERY = `${MODULE_ID}.polymorphAgain`;

/** On the active GM: the forms still to be chosen for this spell are asked again. */
async function handleAgain({ item: uuid }={}, { user=null }={}) {
  const item = await fromUuid(uuid ?? "");
  const activity = transformActivityOf(item);
  if ( !activity || !item.actor || !actsFor(user, item.actor) ) return false;
  return enqueue(`polymorph:again:${item.uuid}`, async () => {
    const due = dueForms(concentrationOn(item));
    if ( !due ) return false;
    for ( const token of due.targets ) await polymorphTarget(item, activity, token, due.level);
    return true;
  });
}

/** The spells whose question or list is open on this client: a double click opens nothing more. */
const asking = new Set();

async function askAgain(activity, due, [usageConfig, dialogConfig, messageConfig]) {
  const { item } = activity;
  asking.add(item.uuid);
  let choice = null;
  try {
    choice = await handleChoiceQuery({ actor: item.actor.uuid, item: item.name, untimed: true,
      prompt: locEsc("Metamorphose.Encore.Question", { name: due.targets.map(t => t.name).join(", ") }),
      options: [{ id: "form", label: loc("Metamorphose.Encore.Forme"), icon: "fa-solid fa-paw" },
        { id: "cast", label: loc("Metamorphose.Encore.Lancer"), icon: "fa-solid fa-wand-magic-sparkles" }] });
    if ( choice?.id === "form" ) {
      log(`${item.name}: the form is asked again, nothing is spent`);
      await viaActiveGM(AGAIN_QUERY, handleAgain, { item: item.uuid },
        { timeout: FORM_TIMEOUT, noGm: "Metamorphose.Encore.SansMJ", fallback: false, label: "Polymorph: form not asked again" });
    }
  } finally { asking.delete(item.uuid); }
  if ( choice?.id !== "cast" ) return;
  await relaunchUse(activity, { ...usageConfig, [MODULE_ID]: { ...(usageConfig[MODULE_ID] ?? {}), castAgain: true } }, dialogConfig, messageConfig);
}

function onPreUseActivity(activity, usageConfig, dialogConfig, messageConfig) {
  const item = activity?.item;
  if ( !item || (activity.type === "transform") || usageConfig[MODULE_ID]?.castAgain ) return true;
  if ( contentOf(item).entry?.transformsOnFail !== true ) return true;
  const concentration = concentrationOn(item);
  if ( choosingHere.has(item.uuid) ) {
    if ( concentration ) {
      raiseFormList();
      return false;
    }
    closeFormList();   // the spell ended meanwhile: this is a new cast
  }
  if ( asking.has(item.uuid) ) return false;
  const due = dueForms(concentration);
  if ( !due ) return true;
  askAgain(activity, due, [usageConfig, dialogConfig, messageConfig])
    .catch(err => log(`${item.name}: the question about its form failed (${err.message})`));
  return false;
}

export function registerPolymorphAgain() {
  CONFIG.queries[AGAIN_QUERY] = handleAgain;
  route("dnd5e.preUseActivity", onPreUseActivity, { cancellable: true, label: "Polymorph: form asked again" });
}
