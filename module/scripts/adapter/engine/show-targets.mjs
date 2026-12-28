/**
 * Montrer à un joueur les cibles d'une action (requête au client du joueur : ses cibles posées comme celles du moteur).
 * Extrait d'adapter/rolls/saves.mjs.
 */

import { MODULE_ID } from "../../constants.mjs";
import { fromTrusted } from "../../core/engine/requests.mjs";

/* -------------------------------------------- */
/*  §125 : the targets an action holds          */
/* -------------------------------------------- */

/**
 * §125: the targets an action launched by the engine takes along (`{ activity, ids }`), until its resolution settles. Another activity
 * launched meanwhile on exactly these targets has inherited them (ui/pointer.mjs asks for a target again).
 */
let held = null;
/** The engine is setting targets itself: true only while `asEngine` runs (Foundry calls `targetToken` inside `setTargets`). */
let engineSets = false;
const targetIds = () => Array.from(game.user.targets).map(t => t.document.uuid).sort();

export function noteInFlight(activity) {
  const ids = targetIds();
  held = ids.length ? { activity: activity?.uuid ?? null, ids } : null;
}

export function forgetInFlight() {
  held = null;
}

export function leftoverTargets(activity) {
  if ( !held || !game.user.targets.size || (held.activity === (activity?.uuid ?? null)) ) return false;
  const ids = targetIds();
  return (ids.length === held.ids.length) && ids.every((id, i) => id === held.ids[i]);
}

/**
 * `targetToken`: a target set after the launch was not inherited from it, so the hold is forgotten — an action that never settles (Help, an
 * attack given up in the legality window) would keep it for good. The launch sets its own targets BEFORE `noteInFlight`.
 */
export function onTargetSet(user, token, targeted) {
  if ( targeted && user?.isSelf && !engineSets ) held = null;
}

/** Runs `set` (synchronous: it sets targets), without `onTargetSet` taking it for a gesture of the user. */
export function asEngine(set) {
  const outer = engineSets;
  engineSets = true;
  try { return set(); } finally { engineSets = outer; }
}

/** Notes the user's targets and what is held; the function returned puts both back, whatever set other targets meanwhile (a reaction). */
export function keepTargets() {
  const kept = held;
  const ids = Array.from(game.user.targets).map(t => t.id);
  return () => {
    asEngine(() => canvas.tokens?.setTargets(ids));
    held = kept;
  };
}

/* -------------------------------------------- */

export const TARGETS_QUERY = `${MODULE_ID}.setTargets`;

/** Côté de celui qui a lancé le sort : ses cibles deviennent celles que la zone recouvre. */
export function handleTargetsQuery({ tokens }, { user=null }={}) {
  // §472 : seul le MJ envoie cette requête dans le jeu ; d'un joueur, elle tombe (refus de sécurité, non forçable).
  if ( !fromTrusted(user) ) { console.warn(`${MODULE_ID} | showTargets query from ${user.name} refused: only a GM sends it`); return false; }
  asEngine(() => {
    for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false });
    for ( const uuid of tokens ) fromUuidSync(uuid)?.object?.setTarget(true, { releaseOthers: false });
  });
  return true;
}

/**
 * Montre à l'auteur d'une action qui sa zone a pris : les tokens sont désignés comme cibles chez
 * lui. Purement visuel — la résolution ne dépend pas des cibles de l'interface — donc jamais bloquant.
 */
export async function showTargetsTo(user, tokenUuids) {
  try {
    if ( !user || user.isSelf ) handleTargetsQuery({ tokens: tokenUuids });
    else if ( user.active ) await user.query(TARGETS_QUERY, { tokens: tokenUuids }, { timeout: 5000 });
  } catch(err) {
    console.warn(`${MODULE_ID} | targets not shown for ${user?.name}`, err);
  }
}
