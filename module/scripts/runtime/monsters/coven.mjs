/**
 * Cercles (SPEC §19.5) : PV partagés et seconde phase, sur le MJ actif. La lecture et l'écriture sont dans adapter/monsters/coven.mjs,
 * le report des PV dans core/monsters/coven.mjs.
 */

import { sharedHpItemOf, shareHp, isSharedWrite, transformsAtZero, enterSecondPhase, covenMembers, standsAtZero, standAtOne,
  purgeEffects, formChangeOf, changeForm, formRevertOf, revertToOrigin, expiredFormTokens, markReminded } from "../../adapter/monsters/coven.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { actsFor } from "../../core/engine/requests.mjs";
import { log, sleep, say, locEsc, notice, viaActiveGM } from "../shared.mjs";
import { burstAtZero } from "./emanations.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { AFTER_ZERO_HP_MS } from "../../adapter/health/death.mjs";

/** Une file pour tous les cercles : deux écarts reportés l'un après l'autre ne s'écrasent pas. */
const QUEUE = "coven";

/** Les créatures dont la seconde phase est en cours : un seul passage par créature. */
const shifting = new Set();

/** Un membre a perdu ou regagné des PV (dégâts, soins, barre du token) : les autres suivent. */
function onHpChanged(actor, changes, changed) {
  if ( !changes?.hp || isSharedWrite(changed) || !sharedHpItemOf(actor) ) return;
  const members = covenMembers(actor);   // maintenant : à 0 PV, la seconde phase va rendre ce token à une autre forme
  return enqueue(QUEUE, async () => {
    const done = await shareHp(actor, changes.hp, members);
    for ( const d of done ) log(`coven: ${d.name} follows ${actor.name} (${changes.hp > 0 ? "+" : ""}${changes.hp} HP: ${d.before} → ${d.after})`);
  });
}

/** Un acteur vient de tomber à 0 PV : s'il a une seconde phase, il change de forme au lieu de tomber (§17.1 laisse faire). */
function onZero(actor) {
  if ( !actor || shifting.has(actor.uuid) || !(transformsAtZero(actor) || standsAtZero(actor)) ) return;
  shifting.add(actor.uuid);
  return enqueue(QUEUE, async () => {
    try {
      // dnd5e pose Mort sur le client qui a écrit les PV (`updateDowned`) : on lui laisse le temps, la phase le retire.
      await sleep(AFTER_ZERO_HP_MS);
      if ( (actor.system?.attributes?.hp?.value ?? 1) > 0 ) return;
      // §19.6 : le dernier carré passe avant tout — il ne tombe pas.
      const stood = await standAtOne(actor);
      if ( stood ) return log(`${stood}: ${actor.name} stays up at 1 HP`);
      await burstAtZero(actor);   // §19.6 : explosion à 0 PV, avant la bascule
      const done = await enterSecondPhase(actor);
      if ( done ) log(`second phase: ${done.from} → ${done.to}`);
    } finally { shifting.delete(actor.uuid); }
  });
}

/** §19.6 : l'activité d'un dernier rempart vient d'être utilisée (réaction à 50 PV ou moins) : tout ce qui l'affectait prend fin. */
async function onLastStandUsed(activity) {
  const actor = activity?.actor;
  if ( !actor || !contentOf(activity.item).entry?.lastStand ) return;
  const n = await purgeEffects(actor);
  log(`${activity.item.name}: ${n} effect(s) removed from ${actor.name}`);
  await say({ actor }, locEsc("EffetsPurges", { item: activity.item.name, name: actor.name }));
}

/** §76 : une forme révélée à volonté (`changesForm`) — l'échange de token de la seconde phase, après l'utilisation. */
function onFormChange(activity) {
  const actor = activity?.actor;
  if ( !actor || !formChangeOf(activity) || shifting.has(actor.uuid) ) return;
  shifting.add(actor.uuid);
  return enqueue(QUEUE, async () => {
    try {
      const done = await changeForm(activity);
      if ( !done ) return;
      log(`shape change: ${done.from} → ${done.to}`);
      // §498 : le changement de forme vu et entendu de toute la table.
      notice(done.token, { key: "FormeRetour.Change", data: { name: done.to } }, "info", { all: true, action: "formChange", outcome: "success" });
    } finally { shifting.delete(actor.uuid); }
  });
}

/** §498 : la requête « reprendre sa forme d'origine » (menu du token, joueur propriétaire) vers le MJ actif. */
export const REVERT_FORM_QUERY = `${MODULE_ID}.revertShape`;

/** §498 : côté MJ actif — le token reprend sa forme d'origine (durée écoulée, ou à la demande de son propriétaire). */
function handleRevertShape({ token: tokenUuid, reason="asked" }={}, { user }={}) {
  const document = fromUuidSync(tokenUuid ?? "", { strict: false });
  if ( !document || !formRevertOf(document) || !actsFor(user, document) ) return false;
  const key = document.actor?.uuid ?? tokenUuid;
  if ( shifting.has(key) ) return false;
  shifting.add(key);
  return enqueue(QUEUE, async () => {
    try {
      if ( !formRevertOf(document) ) return false;
      const done = await revertToOrigin(document);
      if ( !done ) return false;
      log(`shape change ends (${reason}): ${done.from} → ${done.to}`);
      notice(document, { key: "FormeRetour.Avis", data: { name: done.to } }, "info", { all: true, action: "formRevert", outcome: "success" });
      return true;
    } finally { shifting.delete(key); }
  });
}

/** §498 : intention « reprendre sa forme » (menu du clic droit sur son propre token) — par le MJ actif. */
export function revertShape(token) {
  const document = token?.document ?? token;
  return viaActiveGM(REVERT_FORM_QUERY, handleRevertShape, { token: document?.uuid, reason: "asked" },
    { timeout: 20000, noGm: "FormeRetour.SansMJ", fallback: false, label: "shape change: return" });
}

/** §498 : le temps du monde a avancé (un round de combat, le temps qui passe) — les formes limitées arrivées à leur terme. */
async function onWorldTime(worldTime) {
  for ( const document of expiredFormTokens(worldTime) ) {
    const snap = formRevertOf(document);
    if ( snap.auto !== false ) { await handleRevertShape({ token: document.uuid, reason: "duration elapsed" }); continue; }
    // `auto: false` : le MJ décide — un rappel, une fois ; l'entrée « Reprendre sa forme » du menu reste.
    await markReminded(document);
    await say({ token: document }, locEsc("FormeRetour.Rappel", { name: document.name, item: snap.item ?? "" }),
      { formRevertDue: { token: document.uuid } }, { whisper: game.users.filter(u => u.isGM).map(u => u.id) });
  }
}

export function registerCoven() {
  route("dnd5e.postUseActivity", onFormChange, { executor: true, label: "shape change not played" });
  route("updateWorldTime", onWorldTime, { executor: true, label: "shape change: return at end of duration not played" });
  CONFIG.queries[REVERT_FORM_QUERY] = handleRevertShape;
  route("dnd5e.postUseActivity", onLastStandUsed, { executor: true, label: "last stand: effects not removed" });
  route("dnd5e.damageActor", onHpChanged, { executor: true, label: "coven: HP not shared" });
  route("dnd5e.healActor", onHpChanged, { executor: true, label: "coven: healing not shared" });
  route("updateActor", (actor, changed) => {
    if ( foundry.utils.getProperty(changed, "system.attributes.hp.value") === 0 ) return onZero(actor);
  }, { executor: true, label: "second phase not played" });
  route("updateToken", (token, changed) => {
    if ( foundry.utils.getProperty(changed, "delta.system.attributes.hp.value") === 0 ) return onZero(token.actor);
  }, { executor: true, label: "second phase not played (unlinked token)" });
}
