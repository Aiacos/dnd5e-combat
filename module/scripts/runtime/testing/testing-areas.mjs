/**
 * Fonctions de test (api.mcp) : zones et murs posés, côtés d'un mur, invocations à un point, tempête, régions. Extrait de
 * runtime/testing/testing.mjs.
 */

import { boltAim, setBoltAim, strike } from "../spells/storm.mjs";
import { cloudOf, cloudCircle } from "../../adapter/spells/storm.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { currentTeleport } from "../engine/actions.mjs";
import { flipWallSide } from "../areas/wall-side.mjs";
import { sideRegionOf } from "../../adapter/areas/wall-side.mjs";
import { sleep } from "../shared.mjs";
import { gmOnly, viewedToken } from "./testing-shared.mjs";
import { move } from "./testing-moves.mjs";
import { rangedAreaOf, rangedPlacementProblem, aimedAreaOf, aimedShapeData, aimedRegionData } from "../../adapter/areas/self-area.mjs";
import { coneTiltToward, CONE_FLAG } from "../../adapter/movement/space.mjs";
import { coneDrawAngle } from "../../core/movement/space.mjs";
import { chainOutliers } from "../../adapter/spells/chain.mjs";
import { damageTypeChoices } from "../../adapter/engine/messages.mjs";

/**
 * §162 : un mur posé par points, comme la visée de l'interface le ferait après les clics (ui/pointer.mjs, `aimWall`) : l'activité est
 * utilisée avec les points (`aimed: { type: "wall", points }`), la région et ses murs suivent `postUseActivity`. Rend l'id de la région.
 */
export async function wall({ tokenId, itemId, activityId=null, points }) {
  gmOnly();
  const token = canvas.scene?.tokens.get(tokenId);
  const item = token?.actor?.items.get(itemId);
  const activity = activityId ? item?.system.activities.get(activityId) : item?.system.activities.find(a => a.target?.template?.type === "wall");
  if ( !activity ) throw new Error("wall activity not found");
  const before = new Set(canvas.scene.regions.map(r => r.id));
  await activity.use({ consume: false, create: { measuredTemplate: false },
    [MODULE_ID]: { confirmed: true, autoReact: "none", aimed: { type: "wall", points } } }, { configure: false });
  for ( let i = 0; i < 40; i++ ) {
    const region = canvas.scene.regions.find(r => !before.has(r.id));
    if ( region ) return { regionId: region.id, shapes: region.shapes.map(s => s.type) };
    await sleep(100);
  }
  return { regionId: null };
}

/**
 * §169 : l'état d'un mur à face brûlante — son côté, sa face brûlante (id, formes), ses murs du cœur ; `flip: true` la retourne d'abord
 * (comme l'entrée du menu du lanceur).
 */
export async function wallSide({ regionId, flip=false }) {
  gmOnly();
  const region = canvas.scene?.regions.get(regionId);
  if ( !region ) throw new Error(`region ${regionId} not found`);
  if ( flip ) await flipWallSide(region);
  const burning = sideRegionOf(region);
  return {
    side: region.getFlag(MODULE_ID, "wallSide")?.side ?? null,
    shapes: region.shapes.map(s => s.toObject()),
    burning: burning ? { id: burning.id, shapes: burning.shapes.map(s => s.toObject()), area: burning.getFlag(MODULE_ID, "area") } : null,
    walls: canvas.scene.walls.filter(w => w.getFlag(MODULE_ID, "zone") === region.id).map(w => ({ c: w.c, move: w.move, sight: w.sight })),
    // §170 : ses lumières ; et les sons qu'un module voisin y aurait posés (`flags.*.wall`).
    lights: canvas.scene.lights.filter(l => l.getFlag(MODULE_ID, "region") === region.id).map(l => ({ x: l.x, y: l.y, bright: l.config.bright, dim: l.config.dim })),
    sounds: canvas.scene.sounds.filter(s => Object.values(s.flags ?? {}).some(f => f?.wall === region.id)).length,
    // §172 : ses comportements (terrain difficile, coût de déplacement).
    behaviors: region.behaviors.map(b => ({ type: b.type, system: b.system?.toObject?.() ?? null }))
  };
}

/**
 * Une invocation posée à une case fixe, pour un scénario. L'activité est utilisée sans invoquer (`create.summons: false` :
 * carte, concentration, budget comme en jeu), puis `placeSummons` est appelé avec le premier profil (ou `profile`) ; le
 * placement interactif de dnd5e (`getPlacement`, un clic sur le canevas, dnd5e 6.0.3 dnd5e.mjs:40825-40843, appelé par
 * `placeSummons` :40494) est remplacé par la position donnée, sur CETTE instance d'activité et le temps de l'appel.
 * Outil de test seulement : le moteur, lui, laisse le placement au système.
 */
/** O8f (§349) : la disposition d'un token et les joueurs (non MJ, ou « default ») qui ont au moins un droit sur son acteur du monde. */
export function owners({ tokenId }) {
  const token = canvas.scene?.tokens.get(tokenId);
  if ( !token ) throw new Error("token not found");
  const actor = (token.actorLink === false) ? (token.baseActor ?? game.actors.get(token.actorId)) : token.actor;
  const players = Object.entries(actor?.ownership ?? {}).filter(([id, level]) => (level >= 1) && ((id === "default") || !game.users.get(id)?.isGM))
    .map(([id]) => (id === "default") ? id : (game.users.get(id)?.name ?? id));
  return { disposition: token.disposition, players, gmOwned: Object.entries(actor?.ownership ?? {}).some(([id, level]) => (level >= 3) && game.users.get(id)?.isGM) };
}

/**
 * MJ : utilise l'activité d'invocation de l'item (`activityId`, sinon la première) sans rien consommer, puis pose les créatures du
 * profil (`profile`, sinon le premier) à la case `x`, `y` → `{ messageId, tokens: [{ id, name, actorId }] }`. `actorUuid` : la créature
 * d'une invocation « par FP » (§107). `level` (Arcana bench C2): a spell cast with a higher slot — the usage names that slot and the
 * creatures are placed from a clone of the spell scaled to it, as dnd5e's `Activity#use` does (`flags.dnd5e.scaling`), so they carry
 * that level in `flags.dnd5e.summon.level`.
 */
export async function summonAt({ tokenId, itemId, activityId=null, profile=null, actorUuid=null, level=null, x, y }) {
  gmOnly();
  const token = canvas.scene?.tokens.get(tokenId);
  const item = token?.actor?.items.get(itemId);
  const base = activityId ? item?.system.activities.get(activityId) : item?.system.activities.find(a => a.type === "summon");
  if ( !base || (base.type !== "summon") ) throw new Error("summon activity not found");
  const scaling = ((item.type === "spell") && (Number(level) > item.system.level)) ? Number(level) - item.system.level : 0;
  const activity = scaling ? item.clone({ "flags.dnd5e.scaling": scaling }, { keepId: true }).system.activities.get(base.id) : base;
  // §84 : sans rien consommer, comme `use` par défaut — un lanceur sans emplacement ouvrait « Plus de charge » chez le MJ (§77).
  // O8f (§349) : une activité « rider » (Parchemin d'invocation de titan : elle n'apparaît qu'avec l'enchantement qui nomme le titan) ne
  // s'utilise pas telle quelle — seule la pose est faite.
  const used = activity.isHidden ? null : await base.use({ consume: false, create: { summons: false }, ...(scaling ? { spell: { slot: `spell${level}` } } : {}),
    [MODULE_ID]: { confirmed: true, autoReact: "none", placeSummons: false } },
    { configure: false });
  activity.getPlacement = async () => [{ x, y, elevation: token.elevation ?? 0, rotation: 0 }];
  // §107 : une invocation « par FP » (Appel de familier) demande la créature au joueur (summon.mjs, `queryActor`) — fournie ici.
  if ( actorUuid ) activity.queryActor = async () => actorUuid;
  try {
    const created = await activity.placeSummons({ profile: profile ?? activity.profiles[0]?._id });
    return { messageId: used?.message?.id ?? null, tokens: (created ?? []).map(t => ({ id: t.id, name: t.name, actorId: t.actorId })) };
  } finally {
    delete activity.getPlacement;
    delete activity.queryActor;
  }
}

/** La visée d'une téléportation en cours sur ce client : celle du moteur, et la planification du cœur (`_movementPlanningContext`). */
export function planning() {
  const ctx = canvas.tokens?._movementPlanningContext ?? null;
  return { teleporting: currentTeleport()?.token?.name ?? null, planning: ctx?.object?.name ?? null,
    controlled: canvas.tokens?.controlled.map(t => t.name) ?? [] };
}

/** §70 : le clic de la visée de l'éclair (un point de la scène) : la pose du cœur est fermée, l'éclair posé au point. */
export async function stormStrike({ x, y }) {
  const aim = boltAim();
  if ( !aim ) return { struck: false };
  setBoltAim(null);
  canvas.regions._cancelPlacement?.();
  const region = await strike(aim.activity, aim.cloud, { x, y });
  return { struck: !!region, regionId: region?.id ?? null };
}

/**
 * §70 : valide la pose de région en cours (`RegionLayer#placeRegion` : celle de dnd5e pour la zone d'un sort, ou la visée de
 * l'éclair) au point (x, y) de la scène, comme un clic : la forme y est centrée, puis la fin de `#nextPlacement` est rejouée
 * (client/canvas/layers/regions.mjs:1146-1191 : création si `create`, sinon le document rendu). Une seule forme.
 */
export async function placeRegionAt({ x, y }) {
  const ctx = canvas.regions._placementContext;
  if ( !ctx ) return { placed: false };
  const { preview, resolve, create, createOptions, preCommit, destroyPreview, preConfirm, regionIndex, regionCount } = ctx;
  const document = preview.document;
  const shape = document.shapes[0]?.toObject?.() ?? null;
  if ( !shape ) return { placed: false };
  const center = shapeCenterOf(shape);
  const moved = (shape.type === "polygon")
    ? { ...shape, points: shape.points.map((v, i) => v + ((i % 2) ? (y - center.y) : (x - center.x))) }
    : (shape.type === "rectangle") ? { ...shape, x: x - (shape.width / 2), y: y - (shape.height / 2) } : { ...shape, x, y };
  document.updateSource({ shapes: [moved] });
  // Comme `#confirmPlacement` : le rappel du demandeur (dnd5e y relève la forme posée, template-placement.mjs:36).
  if ( preConfirm && (preConfirm({ event: null, document, regionIndex, regionCount, shape: ctx.shape, shapeIndex: 0, shapeCount: 1 }) === false) ) return { placed: false };
  // `_cancelPlacement` détruit l'aperçu (son document est celui qu'on rend) : on lui en laisse un factice, et on finit comme le cœur.
  ctx.resolve = () => {};
  ctx.preview = { destroyed: true };
  canvas.regions._cancelPlacement();
  let region = null;
  if ( !preCommit || ((await preCommit(Object.freeze([document]))) !== false) ) {
    if ( create ) region = await CONFIG.Region.documentClass.create(document.toObject(), { controlObject: true, ...(createOptions ?? {}), parent: document.parent });
    else {
      region = document;
      if ( destroyPreview ) { region._object = null; region._destroyed = false; }
    }
  }
  resolve(region);
  if ( (!region || destroyPreview) && !preview.destroyed ) preview.destroy({ children: true });
  return { placed: true, regionId: create ? region?.id ?? null : null, shape: moved.type };
}

const shapeCenterOf = shape => (Array.isArray(shape.points)
  ? { x: shape.points.filter((_, i) => !(i % 2)).reduce((a, b) => a + b, 0) / (shape.points.length / 2),
      y: shape.points.filter((_, i) => i % 2).reduce((a, b) => a + b, 0) / (shape.points.length / 2) }
  : (shape.type === "rectangle") ? { x: shape.x + (shape.width / 2), y: shape.y + (shape.height / 2) } : { x: shape.x, y: shape.y });

/**
 * Issue #380 step 5 (AOE-V11 to AOE-V13): casts a caster's Cone of range Self toward the point (x, y) — a token there by its middle,
 * else the ground there (or `elevation`, a ground given here: a pit the scene does not model) — as the mouse will in step 6. The Cone
 * tilts toward that height, held at 60°; its drawing is widened (`coneDrawAngle`), its tilt and true opening kept in a region flag.
 * The activity is used with no placement, then its region is created as the engine's aim creates it.
 * @returns {Promise<{message: string|null, regionId: string|null, tilt: number, held: boolean, aimed: number, drawAngle: number}>}
 */
export async function aimCone({ tokenId, itemId, x, y, elevation=null }) {
  gmOnly();
  const token = canvas.scene?.tokens.get(tokenId);
  const activity = token?.actor?.items.get(itemId)?.system.activities.find(a => a.target?.template?.type === "cone");
  const area = activity ? aimedAreaOf(activity) : null;
  if ( area?.shape !== "cone" ) throw new Error("no Cone of range Self to aim");
  const shape = aimedShapeData(activity, area, { x, y });
  const { tilt, held, aimed } = coneTiltToward(token, shape, { x, y }, elevation);
  const drawAngle = coneDrawAngle(shape.angle, tilt);
  const results = await activity.use({ consume: false, create: { measuredTemplate: false }, subsequentActions: false,
    [MODULE_ID]: { confirmed: true, autoReact: "none", areaPlaced: true } }, { configure: false }, {});
  const data = aimedRegionData(activity, area, { ...shape, angle: drawAngle });
  if ( tilt ) foundry.utils.setProperty(data, `flags.${MODULE_ID}.${CONE_FLAG}`, { tilt, angle: shape.angle });
  const [region] = await canvas.scene.createEmbeddedDocuments("Region", [data]);
  return { message: results?.message?.id ?? null, regionId: region?.id ?? null, tilt, held, aimed, drawAngle };
}

/** §70 : l'orage d'un item sur la scène (nuage, « déjà là », visée en cours). */
export function storm({ tokenId, itemId }) {
  const item = viewedToken({ tokenId }).actor?.items.get(itemId);
  const cloud = cloudOf(item);
  return { cloud: cloud ? { id: cloud.id, stormy: !!cloud.getFlag(MODULE_ID, "stormy"), behaviors: cloud.behaviors.map(b => b.type),
    visibility: cloud.visibility, circle: cloudCircle(cloud) } : null, aiming: !!boltAim() };
}

/**
 * §286 : ce que la pose refuserait pour ces formes de l'activité de zone de l'item (`far`, `hidden`, `apart` — cubes non contigus),
 * ou null ; sans ouvrir la pose de dnd5e. `shapes` : formes de région en pixels (`circle` { x, y, radius }, `rectangle` { x, y,
 * width, height }).
 */
export function rangedPlacement({ tokenId, itemId, shapes }) {
  gmOnly();
  const token = viewedToken({ tokenId });
  const item = (token.document ?? token).actor?.items.get(itemId);
  const activity = item?.system.activities.find(a => a.target?.template?.type);
  if ( !activity ) throw new Error("area activity not found");
  const area = rangedAreaOf(activity);
  return { area: area ? { count: area.count, contiguous: area.contiguous, range: area.range } : null, problem: area ? rangedPlacementProblem(area, shapes) : null };
}

/** §286 : Chaîne d'éclairs — les cibles (après la première) trop loin de la première, par nom. */
export function chainCheck({ tokenId, itemId, targetIds }) {
  gmOnly();
  const token = viewedToken({ tokenId });
  const item = (token.document ?? token).actor?.items.get(itemId);
  const activity = item?.system.activities.contents[0];
  if ( !activity ) throw new Error("activity not found");
  const targets = targetIds.map(id => canvas.scene.tokens.get(id)).filter(t => t);
  return { outliers: chainOutliers(activity, targets).map(t => t.name) };
}

/** §287 : la lumière du token telle que la rendent ses effets (`token.light.*` appliqués par le cœur), pas celle de sa source. */
export function tokenLight({ tokenId }) {
  gmOnly();
  const token = viewedToken({ tokenId });
  const light = (token.document ?? token).light ?? {};
  return { bright: Number(light.bright) || 0, dim: Number(light.dim) || 0, color: light.color ? String(light.color) : null };
}

/** §288 : les types de dégâts au choix de l'attaque d'un item (Coup au but : celui de l'arme ou radiant), tels que le jet les proposera. */
export function damageTypes({ tokenId, itemId }) {
  gmOnly();
  const token = viewedToken({ tokenId });
  const item = (token.document ?? token).actor?.items.get(itemId);
  const activity = item?.system.activities.find(a => a.type === "attack");
  if ( !activity ) throw new Error("attack activity not found");
  return { name: item.name, base: Array.from(item.system.damage?.base?.types ?? []), choices: damageTypeChoices(activity) };
}

/**
 * §383 (issue #38) : lancer une invocation comme la barre d'actions de DAS · Combat UI (`activity.use({ spell: { slot } },
 * { configure: false })`, sans `confirmed` : la fenêtre « Choisir la forme » du moteur doit s'ouvrir), sans rien consommer. La pose
 * qui suivra est notée et faite à la case donnée (le placement interactif de dnd5e, `getPlacement`, est remplacé sur l'instance
 * d'activité que `dnd5e.preSummon` reçoit — la copie mise à l'échelle). Ne fait pas attendre la fenêtre : rend tout de suite.
 * `sheet: true` : comme depuis la fiche (voir plus bas).
 */
let summonWatch = null;
/**
 * MJ : lance l'activité `type` (invocation par défaut) comme la barre de DAS · Combat UI, sans attendre la fenêtre ni consommer (sauf
 * `sheet: true`) → `{ started, profiles }` ; ce qui est posé se lit par `summonCaptured`.
 */
export function castFromBar({ tokenId, itemId, slot=null, x, y, sheet=false, type="summon", targetIds=null }) {
  gmOnly();
  const token = canvas.scene?.tokens.get(tokenId);
  const item = token?.actor?.items.get(itemId);
  // §391 : aussi une activité d'enchantement ou de transformation (`type`) ; le profil reçu par dnd5e est relevé à `postUseActivity`.
  const activity = item?.system.activities.find(a => a.type === type);
  if ( !activity ) throw new Error(`${type} activity not found`);
  if ( summonWatch ) {
    Hooks.off("dnd5e.preSummon", summonWatch.hook);
    if ( summonWatch.useHook ) Hooks.off("dnd5e.postUseActivity", summonWatch.useHook);
  }
  const watch = summonWatch = { item: item.id, summoned: null, tokens: null, used: null };
  watch.useHook = Hooks.on("dnd5e.postUseActivity", (a, usage) => {
    if ( (a.item?.id !== watch.item) || (a.type !== type) ) return;
    watch.used = { enchantmentProfile: usage?.enchantmentProfile ?? null, transformProfile: usage?.transform?.profile ?? null,
      level: a.item?.system?.level ?? null };
    Hooks.off("dnd5e.postUseActivity", watch.useHook);
  });
  watch.hook = Hooks.on("dnd5e.preSummon", (a, profile, options) => {
    if ( a.item?.id !== watch.item ) return;
    watch.summoned = { profile: profile?._id ?? null, name: profile?.name ?? null, uuid: profile?.uuid ?? null,
      creatureSize: options?.creatureSize ?? null, creatureType: options?.creatureType ?? null,
      count: (() => { try { return new Roll(String(profile?.count || "1"), a.getRollData()).evaluateSync().total; } catch(err) { return null; } })(),
      level: a.getRollData?.()?.item?.level ?? null };
    // Autant de cases que de créatures (`count` du profil au niveau lancé, §385), en ligne à partir de la case donnée.
    const n = Math.max(1, Number(watch.summoned.count) || 1);
    const step = canvas.grid?.size ?? 100;
    a.getPlacement = async () => Array.from({ length: n }, (_, i) => ({ x: x + (i * step), y, elevation: token.elevation ?? 0, rotation: 0 }));
    Hooks.off("dnd5e.preSummon", watch.hook);
  });
  watch.tokenHook = Hooks.on("dnd5e.postSummon", (a, profile, tokens) => {
    if ( a.item?.id !== watch.item ) return;
    watch.tokens = (tokens ?? []).map(t => ({ id: t.id, name: t.name, actorId: t.actorId }));
    Hooks.off("dnd5e.postSummon", watch.tokenHook);
  });
  // `sheet` : comme un clic dans la fiche (`activity.use()` ordinaire, fenêtre de dnd5e, consommation) — sans emplacement, le MJ reçoit
  // « Plus de charge » (§77), dont la relance saute la fenêtre de dnd5e.
  // §391 : les cibles désignées avant de lancer (Métamorphose suprême vise une créature ; sans elles, le moteur attend un clic).
  if ( Array.isArray(targetIds) ) {
    for ( const t of game.user.targets ) t.setTarget(false, { releaseOthers: false });
    for ( const id of targetIds ) canvas.tokens.get(id)?.setTarget(true, { releaseOthers: false });
  }
  (sheet ? activity.use() : activity.use({ consume: false, ...(slot ? { spell: { slot } } : {}) }, { configure: false }))
    .catch(err => console.error(`${MODULE_ID} | castFromBar`, err));
  const list = (type === "enchant") ? activity.availableEnchantments : activity.availableProfiles;
  return { started: true, profiles: Array.from(list ?? []).map(p => ({ id: p._id, name: p.name || p.effect?.name || "" })) };
}

/** §383 : ce que la dernière `castFromBar` a invoqué (profil reçu par dnd5e, tokens posés), ou null tant que rien n'est parti. */
export function summonCaptured() {
  return summonWatch ? { summoned: summonWatch.summoned, tokens: summonWatch.tokens, used: summonWatch.used } : null;
}
