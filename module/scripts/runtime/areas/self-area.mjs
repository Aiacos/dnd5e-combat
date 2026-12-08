/**
 * Une zone « sur soi » se pose d'office sur le lanceur (SPEC §47), sans fenêtre ni clic.
 *
 *  - `dnd5e.preUseActivity` : dnd5e prévoit la pose (`create.measuredTemplate`, documents/activity/mixin.mjs:451), et cette
 *    seule case suffit à ouvrir sa fenêtre d'utilisation (`_requiresConfigurationDialog`, mixin.mjs:688-694 : « Placer le
 *    gabarit »). On la décoche et on la masque (`display.create`, applications/activity/activity-usage-dialog.mjs:329) : la
 *    fenêtre ne s'ouvre plus que s'il y a autre chose à y choisir (emplacement, concentration…).
 *  - `dnd5e.postUseActivity` : l'utilisation faite, la région est créée par le moteur (adapter/areas/self-area.mjs), là où dnd5e
 *    l'aurait posée dans `_finalizeUsage` (mixin.mjs:832) — après la carte, comme lui.
 *  - `dnd5e.preCreateMeasuredTemplate` (Hooks.call, canvas/template-placement.mjs:115) : le bouton « Placer la zone » de la
 *    carte passe encore par la pose interactive ; on la refuse et l'on crée la région nous-mêmes.
 * Ces hooks sont synchrones : la création part en arrière-plan — dnd5e ne lit rien de la zone après (`results.templates`), la
 * résolution suit `createRegion`.
 *
 * Sur le client de celui qui utilise l'activité, joueur compris.
 *
 * §59 : un cône ou une ligne de portée personnelle se vise autour du lanceur (la visée est dans ui/pointer.mjs, avant la
 * légalité) ; le clic relance l'utilisation par `castAimed`, la forme visée dans `usageConfig["dnd5e-combat"].aimed`, sans la
 * case « Placer le gabarit » ; la région est créée ici à `dnd5e.postUseActivity`, comme la zone sur soi.
 */

import { MODULE_ID } from "../../constants.mjs";
import { selfAreaOf, placeSelfArea, aimedAreaOf, placeAimedArea, wallAreaOf, placeWallArea, teleportAreaOf, placeArrivalArea } from "../../adapter/areas/self-area.mjs";
import { carriedLightOf } from "../../adapter/vision/carried-lights.mjs";
import { suppliesTemplate, withTemplate } from "../../adapter/areas/template.mjs";
import { summonZoneCarrier } from "../../adapter/summons/summon-source.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";
import { relaunchUse } from "../engine/relaunch.mjs";

function place(activity, area) {
  placeSelfArea(activity, area).then(created => {
    if ( created?.length ) log(`${activity.item?.name ?? activity.name}: area placed on ${area.token.name} (${area.shape})`);
  }, err => {
    console.error(`${MODULE_ID} | self area not placed`, err);
    ui.notifications.warn("DND5ECOMBAT.ZoneSurSoiNonPosee", { localize: true });
  });
}

function onPreUse(activity, usageConfig, dialogConfig, messageConfig) {
  // Arcana lot 9 (6b): an area from a summon that takes its Reaction (`summonZone.reaction`) — noted on the card; the budget is written
  // with the usage (runtime/turn/turn.mjs).
  const fromSummon = summonZoneCarrier(activity);
  if ( fromSummon?.rule.reaction && fromSummon.token && messageConfig ) {
    foundry.utils.setProperty(messageConfig, `data.flags.${MODULE_ID}.summonReaction`, fromSummon.token.uuid);
  }
  // §463 : la zone d'une téléportation « à l'arrivée » ne se pose pas à l'utilisation : après le saut (runtime/movement/teleport.mjs,
  // `afterTeleport`), autour de la créature arrivée.
  if ( teleportAreaOf(activity) === "arrival" ) {
    usageConfig.create = { ...(usageConfig.create ?? {}), measuredTemplate: false };
    if ( dialogConfig ) {
      dialogConfig.options ??= {};
      dialogConfig.options.display = foundry.utils.mergeObject(dialogConfig.options.display ?? {}, { create: false }, { inplace: false });
    }
    return;
  }
  // §86 : un gabarit fourni par le contenu — dnd5e n'a rien prévu de poser (pas de type de zone dans la donnée).
  const supplied = suppliesTemplate(activity);
  // §91 : fourni, et pas sur soi (portée de contact ou à distance : Interdiction) — posé à la souris après l'utilisation, comme dnd5e
  // le ferait ; sauf si l'appelant a lui-même renoncé à la pose (`measuredTemplate: false` : outils de test, qui posent la zone).
  if ( supplied && !selfAreaOf(activity) ) {
    if ( usageConfig?.create?.measuredTemplate !== false ) (usageConfig[MODULE_ID] ??= {}).pointZone = true;
    return;
  }
  // §438 : une activité dont la zone porte des comportements de dnd5e (`behaviors` : l'aura de l'effet, la Vitesse divisée par deux)
  // n'a d'effet que par sa zone ; le Manuel 3.0.0 en laisse certaines à `target.prompt: false` (Aura de pureté, Aura de vie), que dnd5e
  // ne poserait pas (dnd5e.mjs:19142, `measuredTemplate ??= type && prompt`) : sur soi, l'émanation est posée quand même — sauf zone
  // déjà fournie par l'appelant (`areaPlaced` : outils de test).
  const behavioral = (activity?.target?.prompt === false) && (activity?.applicableBehaviors?.length > 0)
    && !usageConfig?.[MODULE_ID]?.areaPlaced;
  if ( ((usageConfig?.create?.measuredTemplate !== true) && !supplied && !behavioral) || !selfAreaOf(activity) ) return;
  usageConfig.create = { ...(usageConfig.create ?? {}), measuredTemplate: false };
  (usageConfig[MODULE_ID] ??= {}).selfArea = true;
  if ( dialogConfig ) {
    dialogConfig.options ??= {};
    dialogConfig.options.display = foundry.utils.mergeObject(dialogConfig.options.display ?? {}, { create: false }, { inplace: false });
  }
}

/**
 * §59 : intention « lancer vers cette direction » — la forme visée (ui/pointer.mjs) ; l'utilisation repart sans la case
 * « Placer le gabarit » et sans fenêtre (le niveau a été choisi avant la visée), la zone est posée à `postUseActivity`.
 * @param {Activity} activity
 * @param {[object, object, object]} usage  Configurations d'utilisation, de dialogue et de message reçues.
 * @param {object} shapeData                La forme visée (`aimedShapeData`).
 * @returns {Promise<boolean>}  true si l'activité a été lancée.
 */
export async function castAimed(activity, [config, dialog, message]=[], shapeData) {
  const use = { ...(config ?? {}), create: { ...(config?.create ?? {}), measuredTemplate: false },
    [MODULE_ID]: { ...(config?.[MODULE_ID] ?? {}), aimed: shapeData } };
  return !!(await relaunchUse(activity, use, { ...(dialog ?? {}), configure: false }, message));
}

/**
 * §59 : intention « poser la zone visée » sans relancer l'activité (bouton « Placer la zone » de la carte).
 * @param {Activity} activity
 * @param {object} shapeData
 */
export function placeAimed(activity, shapeData) {
  const area = aimedAreaOf(activity);
  if ( area ) placeAimedShape(activity, area, shapeData);
}

function placeAimedShape(activity, area, shapeData) {
  placeAimedArea(activity, area, shapeData).then(created => {
    if ( created?.length ) log(`${activity.item?.name ?? activity.name}: ${area.shape} aimed from ${area.token.name} (${Math.round(shapeData.rotation)}°)`);
  }, err => {
    console.error(`${MODULE_ID} | aimed area not placed`, err);
    ui.notifications.warn("DND5ECOMBAT.ZoneSurSoiNonPosee", { localize: true });
  });
}

/** §162 : pose le mur dessiné (points) — intention de la visée par points (ui/pointer.mjs). */
export function placeWall(activity, points) {
  const area = wallAreaOf(activity);
  if ( !area ) return Promise.resolve(null);
  return placeWallArea(activity, area, points).then(created => {
    if ( created?.length ) log(`${activity.item?.name ?? activity.name}: wall placed through ${points.length} points`);
    return created;
  }, err => {
    console.error(`${MODULE_ID} | wall not placed`, err);
    return null;
  });
}

function onPostUse(activity, usageConfig, results) {
  const aimed = usageConfig?.[MODULE_ID]?.aimed;
  // §162 : un mur visé par points.
  if ( aimed?.type === "wall" ) {
    if ( results ) placeWall(activity, aimed.points ?? []);
    return;
  }
  if ( aimed ) {
    const area = results ? aimedAreaOf(activity) : null;
    if ( area ) placeAimedShape(activity, area, aimed);
    return;
  }
  if ( usageConfig?.[MODULE_ID]?.pointZone && results ) {
    dnd5e.canvas.TemplatePlacement.fromActivity(withTemplate(activity)).catch(err => console.error(`${MODULE_ID} | provided area not placed`, err));
    return;
  }
  if ( !usageConfig?.[MODULE_ID]?.selfArea ) return;
  const area = selfAreaOf(activity);
  if ( area ) place(activity, area);
}

function onPreTemplate(activity) {
  // §254 : une source de lumière portée n'a pas de zone — sa lumière est sur le token (§121). Le bouton « Placer le gabarit » de sa carte
  // ferait poser à dnd5e une émanation rattachée au porteur.
  if ( carriedLightOf(activity?.item) ) return false;
  // §463 : le bouton « Placer la zone » d'une téléportation à zone d'arrivée (visée coupée, saut fait à la main) : autour du token, là où
  // il est.
  if ( teleportAreaOf(activity) === "arrival" ) {
    const token = activity.getUsageToken?.() ?? null;
    if ( token ) placeArrivalArea(activity, token).catch(err => console.error(`${MODULE_ID} | arrival area not placed`, err));
    return false;
  }
  const area = selfAreaOf(activity);
  if ( !area ) return;
  place(activity, area);
  return false;
}

export function registerSelfAreas() {
  route("dnd5e.preUseActivity", onPreUse, { cancellable: true, label: "self area: without the \"Place Template\" box" });
  route("dnd5e.postUseActivity", onPostUse, { label: "self area: automatic placement" });
  route("dnd5e.preCreateMeasuredTemplate", onPreTemplate, { cancellable: true, label: "self area: automatic placement (canvas)" });
}
