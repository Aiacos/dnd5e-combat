/**
 * Lumière et ténèbres des sorts (SPEC §16.31, clé `light` de core/content/content.mjs). dnd5e 6 et le PHB 2.2.0 ne donnent aucune
 * source de lumière à ces sorts (Ténèbres et Lumière du jour : activité utilitaire à sphère ; Poussière d'étoile et Lueurs
 * féeriques : effet sans changement) ; le cœur V14 sait pourtant tout faire — lumière ambiante, source de ténèbres
 * (`config.negative`), et changements `token.light.*` portés par un effet actif (client/documents/actor.mjs:248).
 * Ici : les calculs, sans Foundry.
 *
 * Rayons dans la convention de Foundry : `bright` = rayon de la lumière vive, `dim` = rayon EXTÉRIEUR de la lumière
 * faible (Lumière du jour : vive sur 18 m et faible sur 18 m de plus → bright 60, dim 120).
 */

/** Les modes de `light.on`. */
export const LIGHT_ON = Object.freeze(["area", "effect", "summon", "wall", "caster"]);

/**
 * Les rayons de la source d'une zone : ceux de la règle, sinon (ténèbres) le rayon de la zone elle-même.
 * @param {{bright?: number, dim?: number, darkness?: boolean}} rule   Rayons déjà dans l'unité de la grille.
 * @param {number} areaRadius                                         Rayon de la zone, unité de la grille.
 * @returns {{bright: number, dim: number, negative: boolean}}
 */
export function areaLightRadii(rule, areaRadius) {
  if ( rule.darkness ) return { bright: areaRadius, dim: areaRadius, negative: true };
  const bright = rule.bright ?? 0;
  return { bright, dim: Math.max(rule.dim ?? bright, bright), negative: false };
}

/**
 * Les changements d'effet actif qui font briller le porteur (`token.light.*`, appliqués par le cœur V14). `upgrade` : une
 * lumière plus forte déjà portée (torche, autre sort) n'est pas diminuée.
 * @param {{bright?: number, dim?: number, color?: string|null, animation?: object|null}} light  Rayons, unité de la grille.
 */
export function tokenLightChanges({ bright=0, dim=0, color=null, animation=null, alpha=null, angle=null }) {
  const changes = [];
  const push = (key, value, type) => changes.push({ key: `token.light.${key}`, type, value: String(value), phase: "initial" });
  if ( bright > 0 ) push("bright", bright, "upgrade");
  push("dim", Math.max(dim, bright), "upgrade");
  if ( color ) push("color", color, "override");
  if ( Number.isFinite(alpha) ) push("alpha", alpha, "override");
  // §52 : un cône (lanterne sourde), orienté comme le token.
  if ( Number.isFinite(angle) && (angle > 0) && (angle < 360) ) push("angle", angle, "override");
  if ( animation?.type ) {
    push("animation.type", animation.type, "override");
    if ( Number.isFinite(animation.speed) ) push("animation.speed", animation.speed, "override");
    if ( Number.isFinite(animation.intensity) ) push("animation.intensity", animation.intensity, "override");
  }
  return changes;
}

/* -------------------------------------------- */
/*  An item's own light effect                  */
/* -------------------------------------------- */

const LIGHT_KEY = "token.light.";
const RADII = [`${LIGHT_KEY}bright`, `${LIGHT_KEY}dim`];

/** Do these effect changes alter the light of the bearer's token? */
export const changesLight = changes => (changes ?? []).some(c => c.key?.startsWith(LIGHT_KEY));

/**
 * The changes DAS puts on its light effect when the item carries the GM's own light effect (`own`): the GM's, not DAS's.
 *  - an overriding radius becomes an "upgrade", as in `tokenLightChanges`: alone it gives the same light, and next to a brighter source
 *    on the same token the brighter radii count;
 *  - an effect with no radius (a colour, an animation) takes the radii and the cone of DAS's light (`fallback`): lit, it must shine;
 *  - `radii`: radii that replace all others for now (a lantern's lowered hood), the look staying the GM's;
 *  - `applied`: the item's effect already applies to its bearer by itself; only what can be applied twice without harm is repeated.
 * @param {Array<{key: string, type: string, value: string}>} own       Changes of the item's effect.
 * @param {Array<object>} fallback                                      DAS's light (`tokenLightChanges`).
 * @param {{radii?: object[]|null, applied?: boolean}} [options]
 */
export function ownLightChanges(own, fallback, { radii=null, applied=false }={}) {
  const isRadius = c => RADII.includes(c.key);
  const kept = own.filter(c => !(radii && isRadius(c)) && (!applied || (changesLight([c]) && !["add", "subtract", "multiply"].includes(c.type))))
    .map(c => (isRadius(c) && (c.type === "override")) ? { ...c, type: "upgrade" } : c);
  if ( radii ) return [...radii.filter(isRadius), ...kept];
  if ( own.some(isRadius) ) return kept;
  return [...fallback.filter(c => isRadius(c) || (c.key === `${LIGHT_KEY}angle`)), ...kept];
}

/** These light changes in another colour, the one picked at the cast (none picked: unchanged). */
export function recolored(changes, color) {
  if ( !color ) return changes;
  const key = `${LIGHT_KEY}color`;
  return [...changes.filter(c => c.key !== key), { key, type: "override", value: color, phase: "initial" }];
}

/**
 * The light of an object that sheds nothing else, from effect changes: `{ bright: "10", "animation.type": "pulse" }` (paths in the
 * token's light; the token document casts the values). A radius that is not a plain number is left out.
 */
export function lightFromChanges(changes) {
  const light = {};
  for ( const { key, value } of changes ) {
    if ( !key?.startsWith(LIGHT_KEY) || (RADII.includes(key) && !Number.isFinite(Number(value))) ) continue;
    light[key.slice(LIGHT_KEY.length)] = value;
  }
  return light;
}

/**
 * Les ténèbres que dissipe une lumière (Lumière du jour : « si une partie de la zone recouvre des Ténèbres créées par un sort
 * de niveau 3 ou inférieur, ce sort est dissipé »). Deux sphères se recouvrent quand leurs centres sont plus proches que la
 * somme des rayons.
 * @param {{x: number, y: number, radius: number}} light
 * @param {number} maxLevel
 * @param {Array<{id: string, x: number, y: number, radius: number, level: number|null}>} darkness
 * @returns {string[]}  Les ids dissipés.
 */
export function dispelledBy(light, maxLevel, darkness) {
  return darkness.filter(d => {
    if ( Number.isFinite(d.level) && (d.level > maxLevel) ) return false;
    return Math.hypot(d.x - light.x, d.y - light.y) < (d.radius + light.radius);
  }).map(d => d.id);
}

/**
 * Une source de ténèbres de la scène compte-t-elle comme des ténèbres pour les règles ? Oui pour celle qu'un MJ a posée à la main
 * (ou qu'un token émet) : le cœur l'oppose déjà à la vision dans le noir, et ses bords arrêtent tous ses modes de détection — la
 * vision aveugle et la vision véritable, que des ténèbres n'arrêtent pas, doivent donc être jugées par le moteur. Pas pour la
 * lumière d'une zone du moteur (`engineZone`) : sa région la représente déjà, et sait qui l'a lancée. Ni pour une source d'un autre
 * niveau de la scène que celui de l'observateur (`onLevel: false`) : le test du cœur (`PointDarknessSource#testPoint`) ignore
 * l'élévation — une lumière de ténèbres du rez-de-chaussée couvrirait sinon deux tokens de l'étage.
 * @param {{active: boolean, preview?: boolean, engineZone?: boolean, onLevel?: boolean}} source
 */
export function isPlainDarkness({ active, preview=false, engineZone=false, onLevel=true }) {
  return !!active && !preview && !engineZone && (onLevel !== false);
}

/**
 * Un disque peut-il toucher un segment ? Pour écarter, avant d'échantillonner le trait de vue, une source dont le cercle en est
 * loin. `margin` : la tolérance (le cœur teste un point à ±1 px, et le polygone d'une source ne déborde jamais de son rayon).
 * Sans rayon connu : oui (on échantillonne).
 * @param {{x: number, y: number, radius?: number}} disc
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {number} [margin]
 */
export function discNearSegment(disc, from, to, margin=2) {
  if ( !Number.isFinite(disc?.radius) || !Number.isFinite(disc?.x) || !Number.isFinite(disc?.y) ) return true;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length2 = (dx * dx) + (dy * dy);
  const t = length2 ? Math.max(0, Math.min(1, (((disc.x - from.x) * dx) + ((disc.y - from.y) * dy)) / length2)) : 0;
  return Math.hypot(disc.x - (from.x + (dx * t)), disc.y - (from.y + (dy * t))) <= (disc.radius + margin);
}

/**
 * Les sens qui percent une zone qui bloque la vue. Brume (`obscures`) : ceux qui ne voient pas (vision aveugle, et les modes du cœur sans
 * murs : `CORE_JUDGED`). Ténèbres magiques : ceux-là, plus la vision véritable (`seeAll` de dnd5e) et la Vision du diable — la vision
 * dans le noir, elle, n'y voit rien (PHB 2024, Ténèbres).
 * La Vision du diable se juge à part (portée, adapter/vision/vision.mjs).
 * @param {{fog: boolean, darkness: boolean}} blocked
 */
export function sensesThrough({ fog, darkness }) {
  if ( fog ) return ["blindsight", ...CORE_JUDGED];
  if ( darkness ) return ["blindsight", ...CORE_JUDGED, "seeAll", DEVILS_SIGHT_MODE];
  return null;
}

/**
 * Les modes de détection du cœur sans murs ni lumière (`walls: false`, client/config.mjs:1312-1337) : la perception des vibrations, et
 * les modes génériques « Sense All » / « Sense Invisibility » qu'un MJ coche à la main. Ils percent brume et ténèbres, et le test du cœur
 * les juge tels quels (ni bords de ténèbres ni aveuglement : `DetectionMode#_canDetect`, detection-mode.mjs). Issue #42 : les deux
 * derniers étaient perçus à l'écran à travers des Ténèbres, mais pas par les règles.
 */
export const CORE_JUDGED = Object.freeze(["feelTremor", "senseAll", "senseInvisibility"]);

/**
 * Les modes qui localisent sans voir. La perception des vibrations donne la position d'une créature au contact de la même
 * surface, mais n'est pas une vue (PHB 2024, glossaire) : la cible reste « non vue » — Désavantage pour l'attaquer, Avantage pour
 * elle, et ce qui exige de voir sa cible ne la prend pas. Sa position, elle, est connue.
 */
export const LOCATING = Object.freeze(["feelTremor"]);

/** Ce mode de détection compte-t-il comme une vue ? */
export const countsAsSight = id => !LOCATING.includes(id);

/**
 * Portée de la Vision du diable (« dans un rayon de 36 m »), en pieds. `mode` : l'id du mode de détection que le moteur enregistre
 * (issue #42, ui/perception.mjs) et donne en mémoire aux tokens dont l'acteur a l'invocation.
 */
export const DEVILS_SIGHT_MODE = "devilsSight";
export const DEVILS_SIGHT = Object.freeze({ identifier: "devils-sight", range: 120, units: "ft", mode: DEVILS_SIGHT_MODE });

/**
 * Les modes de détection que le moteur connaît et juge pour « voit-il ? » : la vue de base, la perception de la lumière et « See
 * Invisibility » du cœur (un mode de vue, avec murs, qu'un MJ coche à la main : il fait voir une cible Invisible), la vision
 * véritable et la vision aveugle de dnd5e, la Vision du diable du moteur, et les modes sans murs du cœur (`CORE_JUDGED`).
 * Un mode inscrit par un autre module — une « ouïe » à portée, un sens maison — n'en est pas : le moteur ne sait pas s'il fait
 * voir ou s'il ne fait que localiser, et le compter rendait « vue » une créature Invisible seulement entendue (issue #104).
 */
export const JUDGED_MODES = Object.freeze(["basicSight", "lightPerception", "seeInvisibility", "seeAll", "blindsight",
  DEVILS_SIGHT_MODE, ...CORE_JUDGED]);

/** Ces modes d'un token, sans ceux que le moteur ne juge pas (`JUDGED_MODES`). Même forme : `{ id: mode }`. */
export function judgedModes(modes) {
  return Object.fromEntries(Object.entries(modes ?? {}).filter(([id]) => JUDGED_MODES.includes(id)));
}

/**
 * Issue #42, suite (0.281.1) : le filtre d'une créature vue par la Vision du diable (ui/perception.mjs) : token teinté de rouge, liseré rouge
 * sombre. Un mode spécial SANS filtre n'est dessiné que sous le voile de vision du cœur : dans des Ténèbres vues de l'extérieur,
 * le token « visible » restait une silhouette noire. Avec un filtre, le cœur le redessine au-dessus du voile (placeables/token.mjs,
 * `detectionFilterMesh`).
 */
export const DEVILS_SIGHT_OUTLINE = Object.freeze({ outlineColor: Object.freeze([0.6, 0.08, 0.08, 1]), thickness: 2, knockout: false, wave: false,
  // Choix de l'utilisateur (2026-11-11) : un token net doit vouloir dire « vue normale » — la Vision du diable teinte aussi le token en rouge.
  tintColor: Object.freeze([1, 0.22, 0.18]), tintStrength: 0.65 });

/** La ligne du shader de contour du cœur (rendering/filters/outline-overlay.mjs) où la couleur du token est composée. */
const OUTLINE_TEXCOLOR = "vec4 texColor = mix(baseColor, wColor, k) * texAlpha;";

/**
 * Issue #42, suite : le shader de contour du cœur, avec la teinte rouge de la Vision du diable sur le token (luminance × teinte, mêlée à la
 * couleur d'origine selon `tintStrength` ; couleurs prémultipliées, l'alpha n'est pas touché). Null si la ligne attendue n'y est plus
 * (cœur changé) : l'appelant garde alors le contour seul.
 * @param {string} source  Le fragment shader de `OutlineOverlayFilter`.
 * @returns {string|null}
 */
export function tintOutlineShader(source) {
  if ( (typeof source !== "string") || !source.includes(OUTLINE_TEXCOLOR) || !source.includes("void main(void)") ) return null;
  return source
    .replace("void main(void)", `uniform vec3 tintColor;
    uniform float tintStrength;

    void main(void)`)
    .replace(OUTLINE_TEXCOLOR, `${OUTLINE_TEXCOLOR}
      float tintLum = dot(texColor.rgb, vec3(0.299, 0.587, 0.114));
      texColor.rgb = mix(texColor.rgb, tintLum * tintColor, tintStrength);`);
}

/**
 * Issue #42, suite : un token jugé visible par ce client, mais dessiné SOUS le voile de vision — affiché sans filtre de détection, hors de
 * sa propre vue, et hors de la zone que voit chaque source active (le polygone de vue). Ce que le joueur voit alors : rien, ou une
 * silhouette noire. Un défaut d'affichage (runtime/testing/testing-vision.mjs, état « veiled »).
 * @param {{visible: boolean, filtered: boolean, ownVision?: boolean, inSight: boolean}} state
 */
export function drawnUnderVeil({ visible, filtered, ownVision=false, inSight }) {
  return !!visible && !filtered && !ownVision && !inSight;
}

/** Issue #42 : le mode spécial de l'ouïe d'un observateur Aveuglé (ui/perception.mjs), donné en mémoire comme la Vision du diable. */
export const HEARING_MODE = "dasHearing";

/**
 * Le mode spécial des sens déclarés par du contenu (clé `sense` : détections, Perception divine), donné en mémoire aux tokens dont
 * l'acteur en a un (ui/perception.mjs) : la créature localisée se dessine avec un contour, comme celle qu'on entend.
 */
export const SENSE_MODE = "dasSense";

/**
 * §185: may this detection mode draw a creature Hidden from its observer (the engine's Hide effect, which no longer carries the
 * core's Invisible status)? Only a sense that locates without sight (Tremorsense, issue #107: its square is known), and the
 * declared-sense mode, which judges a Hidden creature itself (`drawsSensed`). Every sight — basic sight, light perception,
 * Blindsight, Truesight, Devil's Sight — and the blind observer's hearing do not: the rules (`canSee`) already say « not seen ».
 * @param {string} id  The detection mode's id.
 */
export function modeDrawsHidden(id) {
  return !countsAsSight(id) || (id === SENSE_MODE);
}

/** Le contour d'une créature localisée par un sens déclaré : violet pâle, ondulant (l'ouïe est bleu pâle). */
export const SENSE_OUTLINE = Object.freeze({ outlineColor: Object.freeze([0.78, 0.6, 1, 1]), knockout: true, wave: true });

/**
 * Les modes de vision que le moteur enregistre pour le champ de vue d'un sens (ui/perception.mjs) : la carte se voit jusqu'à sa
 * portée, à sa façon — en couleur pour la vision véritable et la Vision du diable (« voit normalement »), sans couleur pour la
 * vision aveugle. Les réglages d'image de ces trois modes (contraste, saturation, luminosité, et pour la vision aveugle l'image
 * sans couleur qui demande un fond éclairé) sont ceux du module Vision 5e, `scripts/vision-modes/` ; ui/perception.mjs
 * (`fieldModes`) en fait les modes de vision. Leur notice :
 *
 * MIT License
 *
 * Copyright (c) 2023 dev7355608
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
export const FIELD_MODES = Object.freeze({
  seeAll: Object.freeze({ id: "dasTruesight", label: "DND5E.SenseTruesight", contrast: 0, saturation: 0, brightness: 1 }),
  blindsight: Object.freeze({ id: "dasBlindsight", label: "DND5E.SenseBlindsight", contrast: 0.3, saturation: -1, brightness: 0,
    grey: true }),
  devilsSight: Object.freeze({ id: "dasDevilsSight", label: "DND5ECOMBAT.Vision.DevilsSight", contrast: 0, saturation: 0,
    brightness: 1 })
});

/**
 * Le champ de vue d'un token d'après ses sens : celui de plus grande portée, entre la vision dans le noir (ce que dnd5e a déjà
 * projeté sur le token) et la vision véritable, la vision aveugle, la Vision du diable — à portée égale, dans cet ordre. null :
 * rien à changer (aucun de ces trois sens, ou la vision dans le noir porte plus loin). dnd5e projette la vision véritable comme
 * une vision dans le noir (sans couleur) et ne projette pas la vision aveugle : la carte restait noire pour qui « voit » pourtant
 * jusque-là.
 * @param {{darkvision?: number, seeAll?: number, blindsight?: number, devilsSight?: number}} ranges  Unité de la grille ; 0 ou
 *   absent : sans ce sens.
 * @returns {{sense: string, range: number, visionMode: string, contrast: number, saturation: number, brightness: number}|null}
 */
export function fieldOfView({ darkvision=0, seeAll=0, blindsight=0, devilsSight=0 }={}) {
  let best = null;
  for ( const [sense, range] of [["seeAll", seeAll], ["blindsight", blindsight], ["devilsSight", devilsSight]] ) {
    if ( (range > 0) && (range > (best?.range ?? 0)) ) best = { sense, range };
  }
  if ( !best || !(best.range >= (darkvision || 0)) ) return null;
  const { id, contrast, saturation, brightness } = FIELD_MODES[best.sense];
  return { ...best, visionMode: id, contrast, saturation, brightness };
}

/**
 * Issue #318: Truesight or Devil's Sight shorter than Darkvision. The token keeps dnd5e's `darkvision` vision mode for its whole
 * radius (`fieldOfView` returns null), and that mode draws everything in shades of grey — including the inner disc where the token
 * "sees normally". This is the share of the darkvision source's radius, from its centre, that stays in colour: the radius of the
 * longest colour sense over the radius of the vision source, both measured as the core measures a token's sight (range in pixels plus
 * the token's external radius, `Token#getLightRadius`). Blindsight is left out: its own field is drawn without colour too.
 * @param {object} ranges
 * @param {number} [ranges.sight]        The vision source's range (the darkvision range), grid units.
 * @param {number} [ranges.seeAll]       Truesight range, grid units; 0 or absent: none.
 * @param {number} [ranges.devilsSight]  Devil's Sight range, grid units; 0 or absent: none.
 * @param {number} [ranges.pixels=1]     Pixels per grid unit.
 * @param {number} [ranges.external=0]   The token's external radius, pixels.
 * @returns {number}  In ]0, 1[; 0: nothing to keep in colour.
 */
export function colourCore({ sight=0, seeAll=0, devilsSight=0, pixels=1, external=0 }={}) {
  const colour = Math.max(seeAll > 0 ? seeAll : 0, devilsSight > 0 ? devilsSight : 0);
  if ( !(colour > 0) || !Number.isFinite(sight) || !(sight > colour) || !(pixels > 0) ) return 0;
  const ext = external > 0 ? external : 0;
  return ((colour * pixels) + ext) / ((sight * pixels) + ext);
}

/** Issue #318: the uniform of the darkvision background shader that holds `colourCore`. */
export const COLOUR_CORE_UNIFORM = "colourCore";

/**
 * Issue #318: the saturation step of the core's lighting shaders (rendering/shaders/lighting/base-lighting.mjs, `SATURATION`), with the
 * colour core kept: no desaturation inside `colourCore` (`dist` runs from 0 at the source's centre to 1 at its radius), full beyond,
 * with a short fade. `colourCore` 0 gives the core's own step.
 */
export const COLOUR_CORE_SATURATION = `
    // Computing saturated color, the colour core excepted (issue #318)
    if ( saturation != 0.0 ) {
      vec3 grey = vec3(perceivedBrightness(changedColor));
      float grey_share = (${COLOUR_CORE_UNIFORM} > 0.0) ? smoothstep(${COLOUR_CORE_UNIFORM} * 0.92, ${COLOUR_CORE_UNIFORM}, dist) : 1.0;
      changedColor = mix(grey, changedColor, 1.0 + (saturation * grey_share));
    }`;

/**
 * Issue #42 : pose sur les modes de détection PRÉPARÉS d'un token (objet ordinaire, jamais la source) ceux que le moteur donne en mémoire —
 * la Vision du diable (portée, unité de la grille ; 0 = pas d'invocation : retirée) et l'ouïe d'un Aveuglé, posée en dernier (le cœur
 * essaie les modes spéciaux dans l'ordre : un vrai sens passe avant). Rend true si quelque chose manquait ou différait : la préparation
 * des données du token (`TokenDocument#reset`) les avait effacés, ou un effet `token.detectionModes.devilsSight.range` avait laissé un mode
 * sans `enabled` — la vue doit alors se refaire.
 * @param {Record<string, {enabled?: boolean, range?: number|null}>} modes
 * `sense` : l'acteur a un sens déclaré par du contenu — son mode, sans portée propre (chaque sens a la sienne), retiré sinon.
 * @param {{devilsSight?: number, sense?: boolean, hearing?: boolean}} wanted
 */
export function grantInMemoryModes(modes, { devilsSight=0, sense=false, hearing=false }={}) {
  let changed = false;
  const had = modes[DEVILS_SIGHT_MODE];
  if ( devilsSight > 0 ) {
    changed ||= (had?.enabled !== true) || (had.range !== devilsSight);
    modes[DEVILS_SIGHT_MODE] = { enabled: true, range: devilsSight };
  }
  else if ( had ) { changed = true; delete modes[DEVILS_SIGHT_MODE]; }
  if ( sense ) {
    changed ||= modes[SENSE_MODE]?.enabled !== true;
    modes[SENSE_MODE] = { enabled: true, range: Infinity };
  }
  else if ( modes[SENSE_MODE] ) { changed = true; delete modes[SENSE_MODE]; }
  if ( hearing ) {
    const keys = Object.keys(modes);
    changed ||= (modes[HEARING_MODE]?.enabled !== true) || (keys.at(-1) !== HEARING_MODE);
    delete modes[HEARING_MODE];
    modes[HEARING_MODE] = { enabled: true, range: Infinity };
  }
  return changed;
}

/**
 * Issue #42 : la Vision du diable voit-elle la cible ? « Vous voyez normalement dans les ténèbres, magiques ou non, jusqu'à 36 m » :
 * à portée, ligne de vue (murs, planchers — pas les bords des ténèbres), observateur non Aveuglé, cible ni Invisible (sauf révélée) ni
 * dans une brume (la Vision du diable perce les ténèbres, pas la brume).
 * @param {object} state
 * @param {number} state.distance   Distance observateur → cible, unité de la grille.
 * @param {number} state.range      Portée de la Vision du diable, même unité ; 0 : pas d'invocation.
 * @param {boolean} [state.lineOfSight]  Ligne de vue sans les bords des sources de ténèbres.
 * @param {boolean} [state.invisible]    Cible Invisible, non révélée à l'observateur.
 * @param {boolean} [state.blind]        Observateur Aveuglé.
 * @param {boolean} [state.fog]          Une brume coupe la vue entre les deux.
 */
export function devilsSightSees({ distance, range, lineOfSight=true, invisible=false, blind=false, fog=false }) {
  if ( !(range > 0) || !Number.isFinite(distance) || (distance > range) ) return false;
  return !!lineOfSight && !invisible && !blind && !fog;
}

/** Les sens qui ne sont pas une vue : un observateur Aveuglé les garde (vision aveugle, et les modes du cœur sans murs). */
/**
 * Réglage `unconsciousSenses` : une créature Inconsciente est « inconsciente de ce qui l'entoure » (PHB 2024, glossaire) — avec le
 * réglage, elle ne voit ni n'entend plus rien. Sans lui (défaut), ses sens restent ceux d'une créature éveillée.
 * @param {{unconscious: boolean, rule: boolean}} state
 */
export function senseless({ unconscious=false, rule=false }={}) {
  return !!(unconscious && rule);
}

export const WORKS_BLIND = Object.freeze(["blindsight", ...CORE_JUDGED]);

/**
 * Issue #42 : un sens qui perce une zone qui bloque la vue (vision aveugle, vision véritable) atteint-il la cible ? Sa portée et la ligne
 * de vue (sans les bords des ténèbres) ; `range` null ou absent = illimité. Un observateur Aveuglé (`blind`) ne voit plus par un sens qui
 * est une vue (`sense` hors de `WORKS_BLIND` : la vision véritable) — la vision aveugle, elle, le reste.
 */
export function senseReaches({ distance, range=null, lineOfSight=true, sense=null, blind=false }) {
  if ( blind && !WORKS_BLIND.includes(sense) ) return false;
  if ( !lineOfSight || !Number.isFinite(distance) ) return false;
  return (range === null) || (range === Infinity) || (distance <= range);
}

/* -------------------------------------------- */
/*  Durée et combustible des sources portées    */
/* -------------------------------------------- */

const BURN_SECONDS = { second: 1, minute: 60, hour: 3600 };

/**
 * §121 : la durée d'une source portée (`carriedLight.burn`), en secondes : « une torche brûle 1 heure », « une flasque d'huile
 * brûle 6 heures dans une lampe ou une lanterne ». null : pas de durée.
 * @param {{value: number, units: "second"|"minute"|"hour"}|undefined} burn
 */
export function burnSeconds(burn) {
  const n = Number(burn?.value);
  return (Number.isFinite(n) && (n > 0) && BURN_SECONDS[burn.units]) ? n * BURN_SECONDS[burn.units] : null;
}

/**
 * §121 : ce que demande l'allumage. `stored` : le temps qui restait quand on l'a éteinte (indéfini : jamais allumée — une torche
 * neuve, une lampe remplie) ; `full` : une torche entière, une flasque entière ; `fuel` : la source brûle un combustible (lampe,
 * lanterne) ; `hasFuel` : le porteur en a une flasque.
 * @returns {{ok: true, left: number|null, refill: boolean}|{ok: false, reason: "noFuel"}}
 */
export function lightPlan({ stored, full, fuel=false, hasFuel=false }) {
  if ( !Number.isFinite(full) ) return { ok: true, left: null, refill: false };
  if ( (stored === undefined) || (stored === null) ) return { ok: true, left: full, refill: false };
  if ( stored > 0 ) return { ok: true, left: Math.min(stored, full), refill: false };
  if ( !fuel ) return { ok: true, left: full, refill: false };   // une torche consumée a laissé place à la suivante
  return hasFuel ? { ok: true, left: full, refill: true } : { ok: false, reason: "noFuel" };
}

/**
 * §121 : la source s'est consumée. Une torche, une bougie : l'unité brûlée disparaît (quantité − 1, l'item retiré à la dernière),
 * la suivante sera neuve ; une lampe, une lanterne : elle reste, vide (il faudra une flasque pour la rallumer).
 * @returns {{consume: boolean, stored: number|undefined}}
 */
export function burnoutPlan({ fuel=false }) {
  return fuel ? { consume: false, stored: 0 } : { consume: true, stored: undefined };
}

/** Le temps restant en heures et minutes (arrondi à la minute supérieure). */
export function burnParts(seconds) {
  const minutes = Math.max(0, Math.ceil((Number(seconds) || 0) / 60));
  return { h: Math.floor(minutes / 60), m: minutes % 60 };
}

/**
 * §121 : les mains qu'occupe ce que la créature tient — une arme équipée (deux si elle est « à deux mains »), un bouclier, une
 * source de lumière allumée. Une créature a deux mains.
 * @param {Array<{name: string, hands: number}>} held
 * @returns {{used: number, free: number}}
 */
export function handsOf(held) {
  const used = held.reduce((n, h) => n + Math.max(0, Number(h.hands) || 0), 0);
  return { used, free: Math.max(0, 2 - used) };
}
