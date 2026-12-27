/**
 * La question « quel effet ? » posée à l'auteur d'une action aux effets exclusifs (SPEC §7, étape
 * `choice` ; Maléfice). Même circuit que les réactions (adapter/engine/reactions.mjs) : la requête
 * `user.query` du cœur de Foundry va au joueur connecté qui possède l'acteur, à défaut le MJ actif
 * répond lui-même. Une réponse est REQUISE : sans réponse du joueur, le MJ est consulté à son tour.
 */

import { MODULE_ID } from "../../constants.mjs";
import { needsCheck } from "../../core/engine/requests.mjs";
import { timedWait, inLine } from "../table/dialogs.mjs";
import { whileAwaiting } from "../table/awaiting.mjs";
import { queryPlayer, waitLabel } from "../table/player-wait.mjs";
import { rollerFor } from "../spells/concentration.mjs";

export const CHOICE_QUERY = `${MODULE_ID}.choice`;

/** Délai laissé au joueur ; au-delà, le MJ choisit. */
const CHOICE_TIMEOUT = 20000;   // au-delà du délai de la fenêtre (adapter/table/dialogs.mjs)

/** §137 : une question sans délai (un choix fait une fois, à l'arrivée d'un don) — la requête attend le joueur jusque-là. */
const UNTIMED_TIMEOUT = 600000;

/** Au-delà de ce nombre d'options, une liste déroulante plutôt qu'un bouton par option. */
const LIST_ABOVE = 6;

/**
 * Côté de celui qui choisit : une fenêtre, un bouton par option.
 * @param {{actor: string, item: string, prompt: string|null, options: Array<{id: string, label: string, icon?: string, class?: string, tooltip?: string, caption?: string}>, untimed?: boolean, seconds?: number}} payload
 *   `untimed` (§137) : pas de délai ni de compte à rebours ; fermée sans choisir, rien n'est choisi. `seconds` (§242) : un délai propre au
 *   lieu de celui des fenêtres de combat (un test demandé hors combat laisse au joueur le temps de lire). `front` (§282) : la fenêtre
 *   passe devant les autres (Inspiration héroïque, posée avant les autres questions d'après le jet). `heading` (HTML sûr), `icon`
 *   (icône du titre), `classes` : l'habillage d'une question qui doit se reconnaître d'un coup d'œil (§282). `tiles` (§572): one button
 *   per option whatever their number, never the dropdown — the Heroic Inspiration dice wrap onto several rows instead. `title`: the
 *   window's whole title, for a question that is about no item (a die added to a search).
 * @returns {Promise<{id: string}|null>}  null si la fenêtre est fermée sans choisir.
 */
export async function handleChoiceQuery({ actor: actorUuid, item, prompt, options, untimed=false, seconds=null, front=false, heading=null, icon=null, classes=[], tiles=false, title=null }, { user=null }={}) {
  // §472 : d'un joueur, pas d'en-tête ni d'habillage (réservés aux questions du moteur posées par le MJ) ; Foundry nettoie la fenêtre.
  if ( needsCheck(user) ) {
    heading = null;
    classes = [];
    title = null;
    if ( !Array.isArray(options) ) options = [];
  }
  const actor = await fromUuid(actorUuid);
  const question = `${heading ?? ""}<p>${prompt ?? game.i18n.localize("DND5ECOMBAT.ChoixEffet")}</p>`;
  // §113 : au-delà de quelques options (Assistance : 18 compétences), une liste déroulante — un bouton par option faisait une
  // fenêtre plus haute que l'écran.
  const many = !tiles && (options.length > LIST_ABOVE);
  const buttons = many
    ? [{ action: "list", label: game.i18n.localize("DND5ECOMBAT.ChoixValider"), icon: "fa-solid fa-check", default: true,
      callback: (event, button) => `pick${button.form?.elements?.pick?.value ?? 0}` }]
    : options.map((o, i) => ({ action: `pick${i}`, label: o.label, icon: o.icon ?? "fa-solid fa-hand-pointer", default: i === 0,
      // §282 : l'habillage d'une option (un dé à relancer) — classe, infobulle, et une légende sous l'étiquette (variable CSS, le cœur
      // n'écrit l'étiquette qu'en texte).
      ...(o.class ? { class: o.class } : {}), ...(o.tooltip ? { tooltip: o.tooltip } : {}),
      ...(o.caption ? { style: { "--caption": JSON.stringify(String(o.caption)) } } : {}) }));
  const list = many ? `<select name="pick" class="dnd5e-combat-choice-list" autofocus>${options
    .map((o, i) => ({ i, label: o.label, preselect: !!o.preselect })).sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang))
    .map(o => `<option value="${o.i}"${o.preselect ? " selected" : ""}>${foundry.utils.escapeHTML(String(o.label))}</option>`).join("")}</select>` : "";
  const config = {
    window: { title: title ?? game.i18n.format("DND5ECOMBAT.ChoixTitre", { item, name: actor?.name ?? "" }), ...(icon ? { icon } : {}) },
    classes: [...classes, "das-themed"],
    content: `${question}${list}`,
    buttons
  };
  // Sans réponse dans le délai : la première option. §137 : sans délai, la fenêtre attend.
  // §381 : la table voit qu'on attend ce choix (sablier au-dessus du token), jamais ce qu'il est.
  const picked = untimed ? await inLine(() => whileAwaiting(actor, "choice", () => foundry.applications.api.DialogV2.wait({ ...config, rejectClose: false })))
    : await timedWait(config, { fallback: "pick0", front, awaiting: { actor, kind: "choice" }, ...(Number(seconds) > 0 ? { seconds: Number(seconds) } : {}) });
  const option = options[Number(String(picked ?? "").replace("pick", ""))];
  return picked?.startsWith?.("pick") && option ? { id: option.id } : null;
}

/**
 * Sur le MJ actif : demande à l'auteur, puis au MJ si l'auteur ne répond pas. Sur le client de l'auteur lui-même (§90 : un test
 * qu'il vient de lancer), la question est posée ici.
 * @param {Actor} actor
 * @param {object} payload  Voir handleChoiceQuery.
 * @returns {Promise<{id: string}|null>}
 */
export async function askChoice(actor, payload) {
  const userId = rollerFor(actor);
  let answer = null;
  if ( userId === game.user.id ) return handleChoiceQuery(payload);
  if ( userId ) {
    const timeout = payload.untimed ? UNTIMED_TIMEOUT : (Number(payload.seconds) > 0 ? (Number(payload.seconds) + 15) * 1000 : CHOICE_TIMEOUT);
    try { answer = await queryPlayer(game.users.get(userId), CHOICE_QUERY, payload, { timeout, actor, label: waitLabel("Choix", { item: payload.item ?? "" }) }); }
    catch(err) { console.warn(`${MODULE_ID} | choice for ${actor.name}: no answer from the player`, err); }
    // §137 : une question sans délai reste au joueur — fermée sans choisir, le MJ n'est pas consulté à sa place.
    // A question that only the player may answer (§137), or that nobody answers in his place (`noGm`: the Help swap): no GM fallback.
    if ( payload.untimed || payload.noGm ) return answer;
  }
  return answer ?? handleChoiceQuery(payload);
}
