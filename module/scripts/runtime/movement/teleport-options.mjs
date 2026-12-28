/**
 * §92 : ce qu'un trait ajoute à une téléportation de soi (clé `afterTeleport: { spells, options }`) — la Foulée des fées du
 * Protecteur Archifée : « chaque fois que vous lancez [Foulée brumeuse], vous pouvez choisir l'un des effets supplémentaires » ;
 * l'Échappatoire brumeuse en ajoute deux. La téléportation faite (runtime/engine/actions.mjs, `teleportSelf`), sur le client de celui qui
 * se téléporte : la question (« Aucun » d'abord), puis l'activité choisie, utilisée — sur la créature elle-même, ou (`around`) sur
 * les créatures à 1,50 m de la case quittée (`"left"`) ou de la case d'arrivée (`"arrival"`), elle exceptée.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf, identifierOf } from "../../adapter/content/content.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { distanceBetween } from "../../adapter/turn/turn.mjs";
import { loc, log, logQuiet } from "../shared.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { levelHidden } from "../../adapter/engine/level-gate.mjs";

/** Les options que les traits de l'acteur ajoutent à cette téléportation. */
function optionsFor(actor, spell) {
  const out = [];
  for ( const item of actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.afterTeleport;
    if ( !rule?.spells?.includes(spell) ) continue;
    for ( const option of rule.options ?? [] ) {
      // F8-A: the activity may sit on another item of the actor (`item`: its identifier — Aura of Malevolence's damage is on Bloodthirst).
      const holder = option.item ? actor.items.find(i => identifierOf(i).id === option.item) : item;
      const activity = holder?.system.activities?.get(option.activity);
      // §438 : une option d'un niveau que l'acteur n'a pas (Manuel 3.0.0 : Échappatoire brumeuse, niveau 6 des Pas féeriques) : non.
      if ( activity && !levelHidden(activity) ) out.push({ ...option, activity, item: holder });
    }
  }
  return out;
}

/** Les créatures à 1,50 m d'une case (le token y étant posé par hypothèse), lui excepté. */
function around(token, at) {
  const scene = token.parent;
  let reach = lengthIn(5, "ft", scene.grid.units);
  return scene.tokens.filter(t => t.actor && !isObjectToken(t) && (t !== token) && (distanceBetween(t, token, { posB: at }).value <= (reach + 1e-6)));
}

/**
 * @param {Activity} activity   L'activité qui a téléporté (le sort).
 * @param {TokenDocument} token
 * @param {{x: number, y: number, elevation: number, level?: string}} from  La case quittée.
 */
export async function afterTeleportOptions(activity, token, from) {
  const actor = token?.actor;
  const spell = identifierOf(activity?.item).id;
  const options = optionsFor(actor, spell);
  if ( !options.length ) return;
  const label = o => (o.around ? loc(o.around === "left" ? "Foulee.Depart" : "Foulee.Arrivee", { name: o.activity.name }) : o.activity.name);
  const answer = await askChoice(actor, {
    actor: actor.uuid, item: options[0].item.name, prompt: loc("Foulee.Question", { spell: activity.item.name }),
    options: [{ id: "none", label: loc("Foulee.Aucun") }, ...options.map((o, i) => ({ id: String(i), label: label(o) }))]
  });
  const chosen = options[Number(answer?.id)];
  if ( !chosen ) return;
  const here = { x: token._source.x, y: token._source.y, elevation: token._source.elevation ?? 0, level: token._source.level ?? null };
  // F8-A: `pick` — the Core's own list of creatures (pickTargets, ui/pick-targets.mjs) is asked: nothing is designated here.
  if ( chosen.pick ) {
    log(`${chosen.item.name}: ${chosen.activity.name}, the creatures are picked from the list`);
    return void await chosen.activity.use({ [MODULE_ID]: { confirmed: true } }, { configure: false }).catch(logQuiet);
  }
  const targets = chosen.around ? around(token, chosen.around === "left" ? from : here) : [token];
  canvas.tokens.setTargets(targets.map(t => t.id));
  log(`${chosen.item.name}: ${chosen.activity.name}${chosen.around ? ` on ${targets.map(t => t.name).join(", ") || "nobody"}` : ""}`);
  if ( chosen.around && !targets.length ) return;
  // §438 : les créatures sont déjà désignées (`around`) — pas de gabarit à poser (la Foulée narquoise et la Foulée effroyable du Manuel
  // 3.0.0 portent un rayon de 1,50 m : dnd5e attendait un clic sur le canevas).
  // Les cibles du message (`givenTargets`, §104) : le moteur n'attend pas de zone.
  await chosen.activity.use({ [MODULE_ID]: { confirmed: true }, ...(chosen.around ? { create: { measuredTemplate: false } } : {}) }, { configure: false },
    chosen.around ? { data: { flags: { [MODULE_ID]: { givenTargets: true } } } } : {})
    .catch(err => console.error(`${MODULE_ID} | teleport option`, err));
}
