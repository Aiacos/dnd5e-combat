#!/usr/bin/env node
/**
 * Scénarios d'intégration rejouables sans main humaine (SPEC §13, S5) : le moteur tourne dans
 * le client du MJ, piloté par le connecteur MCP (tools/lib/connector.mjs), et chaque scénario
 * vérifie la COHÉRENCE de ce qui s'est passé — pas des valeurs de dés : touché ⇔ jet ≥ CA, PV
 * retirés = dégâts appliqués, sauvegarde réussie ⇔ jet ≥ DD, zone retirée…
 *
 *   node tools/scenario.mjs                 tous les scénarios de tools/scenarios/
 *   node tools/scenario.mjs attaque zone    ceux-là seulement (nom de fichier sans extension)
 *   node tools/scenario.mjs <dossier|fichier.mjs>   des scénarios gardés ailleurs (le dépôt d'un autre module), mêlables aux noms
 *   node tools/scenario.mjs --grep zone      ceux dont le nom, le titre ou l'en-tête contient ce mot (sans accents ; répétable : l'un OU l'autre)
 *   node tools/scenario.mjs --section 239    ceux qui citent ce § du journal (§239 et §239.x ; répétable)
 *   node tools/scenario.mjs --scene escalade ceux de cette scène (« arene » : l'Arène de test, aucune scène déclarée)
 *   node tools/scenario.mjs --list [filtres] la sélection, sans rien jouer ni toucher au connecteur
 * Les filtres se combinent (mot ET § ET scène) et choisissent dans la passe complète : un scénario interactif ou de diagnostic
 * reste sauté, comme sans filtre. Liste complète : docs/reference/SCENARIOS.md.
 *
 * Un scénario marqué `interactive: true` (il attend un clic du MJ) ou `audit: true` (un diagnostic qui relève, sans vérifier) ne se
 * joue que nommé. `scene` : "keep" (Restored Keep), un nom de scène (« metres », « Redbrand Hideout [30x20] » : la scène de ce
 * nom, le scénario sauté si elle manque), ou rien (l'arène de test).
 *
 * Un scénario marqué `players: true` a besoin d'un vrai client joueur : le banc de test (`Dev Foundry/banc-de-test`) en ouvre un
 * (« claude player », Chrome à part) pour ce scénario seul, le lui prête comme `ctx.asPlayer(code, args)` — `code` est le corps
 * d'une fonction async exécutée dans la page du joueur, qui rend un résultat JSON — puis le ferme. Le lanceur le trouve par la
 * variable BANC_JOUEUR (le pilote du banc, `lib/joueur.mjs`) ; sans elle (le Foundry de l'utilisateur), le scénario est non
 * applicable. Jamais pour toute la passe : les autres scénarios supposent qu'aucun joueur n'est connecté.
 *
 * Prérequis : serveur du connecteur lancé, monde de test ouvert chez le MJ (réglage « Outils de
 * test » activé), scène affichée avec les tokens que le scénario nomme, et **F5 du client du MJ
 * après tout changement du moteur** (c'est lui qui l'exécute). Un scénario remet en état ce qu'il
 * a touché (PV, zones, combat), même s'il échoue. Code de sortie 1 si une vérification manque.
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { connect } from "./lib/connector.mjs";
import { matches, scenarioMeta } from "./lib/scenario-meta.mjs";
import { ARENA, ARENE_ABJURATION, ARENE_FRAPPES, ARENE_INVOCATIONS, ARENE_PRIX, ARENE_REFUS, ARENE_SORTS, ARENE_VISION, RESTORED_KEEP } from "./lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const TERMINAL = new Set(["done", "missed", "undone"]);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Une fonction de test courte du moteur (réponse dans les 8 s). */
async function callEngine(mcp, fn, args={}) {
  const r = await mcp.call("call-module-api", { moduleId: MODULE_ID, fn, args, waitMs: 8000 });
  if ( !r.settled ) throw new Error(`${fn} : pas de réponse en 8 s`);
  return r.result;
}

/** Une fiche de créature : Monster Manual 2024 (premium) et SRD 2024 de dnd5e portent les mêmes identifiants (`mmWolf0000000000`). */
const MM = id => `Compendium.dnd-monster-manual.actors.Actor.${id}`;
const SRD = id => `Compendium.dnd5e.actors24.Actor.${id}`;

/**
 * `ctx.cast` (exécuté chez le MJ par `run-script`, réglage « Outils de test ») : la première fiche trouvée, importée sous le nom voulu,
 * son token non lié posé sur la première case libre en anneaux autour de `near` (ou du centre des tokens), au niveau de `near`.
 */
const CAST_SCRIPT = `
const { uuids, name, near, disposition } = args;
let src = null, from = null;
for ( const u of uuids ) { const d = await fromUuid(u).catch(() => null); if ( d ) { src = d; from = u; break; } }
if ( !src ) return { error: "fiche absente" };
const data = game.actors.fromCompendium(src);
data.name = name;
data.prototypeToken = { ...(data.prototypeToken ?? {}), name, actorLink: false, ...((disposition === null) || (disposition === undefined) ? {} : { disposition }) };
const actor = await Actor.implementation.create(data);
const scene = canvas.scene;
const g = scene.grid.size;
const w = Math.max(1, Math.round(actor.prototypeToken.width ?? 1)), h = Math.max(1, Math.round(actor.prototypeToken.height ?? 1));
const toks = scene.tokens.contents;
const busy = (x, y) => toks.some(t => (x < t.x + t.width * g) && (x + w * g > t.x) && (y < t.y + t.height * g) && (y + h * g > t.y));
const rect = scene.dimensions.sceneRect;
const inside = (x, y) => (x >= rect.x) && (y >= rect.y) && (x + w * g <= rect.x + rect.width) && (y + h * g <= rect.y + rect.height);
const anchor = near ?? (toks.length ? { x: toks.reduce((s, t) => s + t.x, 0) / toks.length, y: toks.reduce((s, t) => s + t.y, 0) / toks.length } : { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
const ax = rect.x + Math.round((anchor.x - rect.x) / g) * g, ay = rect.y + Math.round((anchor.y - rect.y) / g) * g;
let at = null;
for ( let r = 1; (r < 40) && !at; r++ ) {
  for ( let dx = -r; (dx <= r) && !at; dx++ ) for ( let dy = -r; (dy <= r) && !at; dy++ ) {
    if ( Math.max(Math.abs(dx), Math.abs(dy)) !== r ) continue;
    const x = ax + dx * g, y = ay + dy * g;
    if ( inside(x, y) && !busy(x, y) ) at = { x, y };
  }
}
if ( !at ) { await actor.delete(); return { error: "aucune case libre" }; }
const nearTok = near ? toks.find(t => (t.x === near.x) && (t.y === near.y)) : null;
const td = await actor.getTokenDocument({ ...at, name, actorLink: false, ...(nearTok?.level ? { level: nearTok.level } : {}) });
const [tok] = await scene.createEmbeddedDocuments("Token", [td.toObject()]);
return { tokenId: tok.id, actorId: actor.id, createdActor: true, from };
`;
/** Remise en état de `ctx.cast` / `ctx.ensureActor` : le token (ou tous ceux de l'acteur), puis l'acteur importé. */
const UNCAST_SCRIPT = `
const { tokenId, actorId, createdActor, allTokens } = args;
for ( const s of game.scenes ) {
  const ids = s.tokens.filter(t => (t.id === tokenId) || (allTokens && (t.actorId === actorId))).map(t => t.id);
  if ( ids.length ) await s.deleteEmbeddedDocuments("Token", ids);
}
if ( createdActor ) await game.actors.get(actorId)?.delete();
return true;
`;
/** `ctx.ensureActor` : l'acteur du monde sous l'id de sa fiche, importé (keepId) s'il manque. */
const ACTOR_SCRIPT = `
if ( game.actors.get(args.id) ) return { actorId: args.id, created: false };
for ( const u of args.uuids ) {
  const d = await fromUuid(u).catch(() => null);
  if ( !d ) continue;
  const a = await Actor.implementation.create(game.actors.fromCompendium(d, { keepId: true }), { keepId: true });
  return { actorId: a.id, created: true, from: u };
}
return {};
`;

/** Ce qu'un scénario reçoit. */
function makeContext(mcp) {
  const failures = [];
  let checks = 0;
  const restorations = [];
  let scene = null;
  const healed = new Set();   // tokens déjà remis à leurs PV max dans ce scénario (ctx.token)
  /** Heure des bornes rendues par `lastMessageId`, pour le cas où le message borne disparaît. */
  const stamps = new Map();

  const ctx = {
    call: (tool, args) => mcp.call(tool, args),
    log: (...args) => console.log("   ", ...args),
    /** Du code dans la page du client joueur (`players: true` seulement ; remplacé par le lanceur). */
    asPlayer: async () => { throw new Error("ctx.asPlayer : le scénario ne déclare pas players: true"); },
    /** §603: what the launcher does after a `players: true` scenario — the GM forgets a deleted scene an absent user viewed. */
    forgetDeletedViews: () => forgetDeletedViews(),

    /**
     * Une fonction de test du moteur (`api.mcp`, runtime/testing/testing.mjs) par `call-module-api` (connecteur ≥ 0.28.0). Une
     * fonction longue (déplacement animé) rend la main au bout de 8 s ; on la reprend par son `callId` jusqu'au résultat.
     * Au-delà de `timeoutMs`, on ferme les dialogues ouverts entre-temps (un « Change Level » du cœur met le déplacement en
     * pause) et on lève.
     */
    async engine(fn, args={}, { timeoutMs=60000 }={}) {
      const before = new Set((await callEngine(mcp, "windows")).map(w => w.id));
      const until = Date.now() + timeoutMs;
      // Un changement de niveau de la vue du MJ (escalier pris, la vue suit le token) redessine tout le canevas
      // (documents/scene.mjs:273-281) : le temps du dessin, les fonctions de test répondent « aucune scène affichée » ou
      // « non dessiné ». On attend que le canevas revienne (15 s au plus) plutôt que d'interrompre le scénario (vu dans `escaliers`).
      let r;
      for ( const redrawn = Date.now() + 15000; !r; ) {
        try { r = await mcp.call("call-module-api", { moduleId: MODULE_ID, fn, args, waitMs: 8000 }); }
        catch(err) {
          if ( !/aucune scène affichée|non dessiné|no scene displayed|not drawn/.test(err.message) || (Date.now() > redrawn) ) throw err;
          await new Promise(resolve => setTimeout(resolve, 300));
        }
      }
      while ( !r.settled ) {
        if ( Date.now() > until ) {
          const stuck = (await callEngine(mcp, "windows")).filter(w => !before.has(w.id));
          for ( const w of stuck ) await callEngine(mcp, "closeWindow", { id: w.id }).catch(() => {});
          // Le dialogue fermé, le déplacement reprend et se termine : on vide l'appel en attente.
          await mcp.call("call-module-api", { callId: r.callId, waitMs: 8000 }).catch(() => {});
          throw new Error(`${fn} : pas de réponse après ${timeoutMs} ms${stuck.length ? ` — fenêtre(s) fermée(s) : ${stuck.map(w => w.title ?? w.id).join(", ")}` : ""}`);
        }
        r = await mcp.call("call-module-api", { callId: r.callId, waitMs: 8000 });
      }
      return r.result;
    },

    /** Une vérification : consignée, jamais bloquante — on lit tout le scénario. */
    expect(condition, label) {
      console.log(`    ${condition ? "✓" : "✗"} ${label}`);
      checks++;
      if ( !condition ) failures.push(label);
      return !!condition;
    },
    get failures() { return failures; },
    /** Le nombre de vérifications jouées (`expect`) : 0 à la fin du scénario, il n'a rien vérifié (« non applicable »). */
    get checks() { return checks; },

    /**
     * 2026-11-14 : une créature de compendium sur la scène, le temps du scénario. `roles` : nom du token attendu → identifiant de la
     * fiche (16 caractères : cherchée dans le Monster Manual 2024 s'il est installé, sinon dans le SRD 2024 de dnd5e, `actors24`, aux
     * mêmes identifiants) ou uuid complet, ou liste d'uuids (le premier trouvé). Un token de ce nom déjà sur la scène est gardé tel
     * quel ; sinon l'acteur est importé dans le monde sous ce nom, son token (non lié) posé sur une case libre près de `near` (nom
     * d'un token de la scène, ou {x, y}) ou du centre des tokens, et les deux sont retirés à la remise en état. Rend nom → token
     * ({ id, actorId, name }) ou null si aucune fiche n'est trouvée : le scénario dit alors honnêtement « non applicable ».
     * Plusieurs scénarios écrits dans le monde `ravenloft` (Loup, Ours brun…) ne jouaient plus dans `dnd-6` sans cela.
     */
    async cast(roles, { near=null, disposition=null }={}) {
      const out = {};
      const present = new Set((await ctx.liveTokens()).map(t => t.name));
      for ( const [name, source] of Object.entries(roles) ) {
        if ( present.has(name) ) { out[name] = (await ctx.liveTokens()).find(t => t.name === name) ?? null; continue; }
        const uuids = [source].flat().flatMap(s => /^[A-Za-z0-9]{16}$/.test(s) ? [MM(s), SRD(s)] : [s]);
        const anchor = (typeof near === "string") ? (await ctx.liveTokens()).find(t => t.name === near) ?? null : near;
        const r = await mcp.call("run-script", { code: CAST_SCRIPT, args: { uuids, name, near: anchor ? { x: anchor.x, y: anchor.y } : null, disposition }, waitMs: 20000 });
        const res = r?.result;
        if ( !res?.tokenId ) { out[name] = null; console.log(`    · ${name} : aucune fiche parmi ${uuids.join(", ")}${res?.error ? ` (${res.error})` : ""}`); continue; }
        ctx.restore(() => mcp.call("run-script", { code: UNCAST_SCRIPT, args: res, waitMs: 10000 }).catch(() => {}));
        console.log(`    + ${name} posé pour le scénario (${res.from})`);
        out[name] = { id: res.tokenId, actorId: res.actorId, name };
        present.add(name);
      }
      scene = null;   // la liste de `ctx.scene()` est relue avec eux
      await sleep(800);   // le canevas du MJ dessine les nouveaux tokens
      return out;
    },

    /**
     * Un acteur du monde sous l'identifiant de sa fiche (`keepId`), pour un scénario qui le cherche par son id (le Dretch, le Familier de
     * vampire) : importé du Monster Manual ou du SRD 2024 s'il manque, retiré (avec ses tokens) à la remise en état. Rend l'id ou null.
     */
    async ensureActor(id) {
      const r = await mcp.call("run-script", { code: ACTOR_SCRIPT, args: { id, uuids: [MM(id), SRD(id)] }, waitMs: 20000 });
      const res = r?.result;
      if ( !res?.actorId ) return null;
      if ( res.created ) {
        ctx.restore(() => mcp.call("run-script", { code: UNCAST_SCRIPT, args: { actorId: res.actorId, createdActor: true, allTokens: true }, waitMs: 10000 }).catch(() => {}));
        console.log(`    + acteur ${id} importé pour le scénario (${res.from})`);
      }
      return res.actorId;
    },

    /** À défaire en fin de scénario, quoi qu'il arrive (du dernier au premier). */
    restore(fn) { restorations.push(fn); },
    async undoAll() {
      for ( const fn of restorations.reverse() ) {
        try { await fn(); }
        catch(err) { console.log(`    ! remise en état : ${err.message}`); }
      }
    },

    /* ---- la scène et ses tokens ---- */

    async scene() {
      if ( !scene ) {
        const { sceneId, objects } = await mcp.call("list-scene-objects", { types: ["Token"] });
        scene = { sceneId, tokens: objects.Token ?? [] };
      }
      return scene;
    },

    /**
     * Les tokens de la scène MAINTENANT — `scene()` garde la liste du début du scénario (vu le 2026-09-29 : des invocations créées
     * pendant un scénario n'étaient ni vues ni retirées par sa remise en état, et un « l'esprit est retiré » passait à tort).
     */
    async liveTokens() {
      const { objects } = await mcp.call("list-scene-objects", { types: ["Token"] });
      return objects.Token ?? [];
    },

    /** Le premier token visible de ce nom sur la scène affichée. */
    async token(name) {
      const { tokens } = await ctx.scene();
      // Plusieurs tokens du même nom (dans `dnd-6`, un second Zombi à l'étage de Restored Keep, élévation 20 : pris en premier, il
      // faisait échouer `attaque`, `empoignade`, `injonction`… par abri total) : celui du niveau où sont la plupart des tokens, au sol.
      const levels = new Map();
      for ( const t of tokens ) levels.set(t.level ?? null, (levels.get(t.level ?? null) ?? 0) + 1);
      const main = [...levels.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      const rank = t => (t.hidden ? 4 : 0) + (((t.level ?? null) === main) ? 0 : 2) + ((t.elevation ?? 0) ? 1 : 0);
      const found = tokens.filter(t => t.name === name).sort((a, b) => rank(a) - rank(b))[0];
      if ( !found ) throw new Error(`token « ${name} » absent de la scène (présents : ${[...new Set(tokens.map(t => t.name))].join(", ")})`);
      // Caché par le MJ (le moteur le tient hors jeu pour tous, adapter/vision/vision.mjs) : montré le temps du scénario qui le nomme, puis
      // recaché — vu le 2026-10-26, l'Arène désencombrée à la main faisait échouer trente scénarios (« attaquant non vu »).
      if ( found.hidden ) {
        await mcp.call("update-scene-object", { type: "Token", objectId: found.id, data: { hidden: false } });
        found.hidden = false;
        console.log(`    👁 ${found.name} montré le temps du scénario (caché par le MJ)`);
        restorations.unshift(async () => {
          await mcp.call("update-scene-object", { type: "Token", objectId: found.id, data: { hidden: true } });
          found.hidden = true;
        });
        await sleep(300);
      }
      // Blessé (PV sous le maximum calculé par dnd5e) : remis au maximum pour le scénario qui le nomme — le filet de sécurité remet ses
      // PV d'avant ensuite. Vu le 2026-10-26 : le Guerrier à 8/13 et le Clerc à 6 PV faisaient échouer les scénarios qui lisent les PV
      // du monde comme ceux d'un personnage indemne (Retour à la vie, Drain, Représailles infernales). Jamais baissés : des scénarios
      // comptent sur un Zombi ou un Bandit plus robuste que sa fiche.
      if ( !healed.has(found.id) ) {
        healed.add(found.id);
        const max = (await ctx.engine("stats", { tokenId: found.id }).catch(() => null))?.hp?.max;
        const now = Number.isFinite(max) ? await ctx.hp(found).catch(() => null) : null;
        if ( Number.isFinite(now) && (now > 0) && (now < max) ) {
          await ctx.setHp(found, max);
          console.log(`    ❤ ${found.name} remis à ${max} PV (${now} dans le monde) le temps du scénario`);
        }
      }
      return found;
    },

    /**
     * Pose la distribution d'un scénario (tools/lib/stages.mjs, SPEC §40.6) : chaque token nommé va à sa place, par
     * `move-token` (un déplacement « displace », sans murs ni budget), et retourne où il était à la fin — cette remise est
     * inscrite d'ici : appeler `stage` AVANT toute autre remise en état du scénario, elle passera donc en dernier (les remises
     * se jouent à rebours). Rend faux, sans rien bouger, sur une autre scène que celle de la distribution.
     * @param {{scene?: string, level?: string, tokens: Record<string, [number, number]>}} layout
     */
    async stage(layout) {
      const { sceneId } = await ctx.scene();
      if ( layout.scene && (sceneId !== layout.scene) ) return false;
      const moved = [];
      for ( const [name, [x, y]] of Object.entries(layout.tokens) ) {
        const t = await ctx.token(name).catch(() => null);
        if ( !t ) continue;
        const { data } = await mcp.call("get-scene-object", { type: "Token", objectId: t.id });
        const before = { x: data.x, y: data.y, elevation: data.elevation ?? 0, level: data.level ?? null };
        const changesLevel = !!layout.level && (before.level !== layout.level);
        if ( (before.x === x) && (before.y === y) && (before.elevation === 0) && !changesLevel ) continue;
        await mcp.call("move-token", { tokenId: t.id, x, y, elevation: 0, ...(changesLevel ? { levelId: layout.level } : {}) });
        await sleep(500);
        moved.push({ id: t.id, name, before, changesLevel });
      }
      if ( moved.length ) {
        console.log(`    ⇄ distribution posée : ${moved.map(m => m.name).join(", ")}`);
        restorations.push(async () => {
          for ( const m of moved ) {
            await mcp.call("move-token", { tokenId: m.id, x: m.before.x, y: m.before.y, elevation: m.before.elevation,
              ...((m.changesLevel && m.before.level) ? { levelId: m.before.level } : {}) }).catch(err => console.log(`    ! ${m.name} non remis : ${err.message}`));
            await sleep(400);
          }
        });
      }
      scene = null;   // la liste gardée portait les anciennes positions
      return true;
    },

    /** Les PV d'un token, lus sur le document (delta du token, ou acteur lié) — pas sur le moteur. */
    async hp(token) {
      const { data } = await mcp.call("get-scene-object", { type: "Token", objectId: token.id });
      const own = data.actorLink ? null : (data.delta?.system?.attributes?.hp?.value ?? null);
      if ( own !== null ) return own;
      // Acteur lié, ou token non lié dont le delta ne porte pas de PV : ceux de la fiche. Rendre `null` ici faisait réécrire
      // `null` au token à la remise en état — 0 PV, un Zombi « Mort » pour les scénarios suivants (§82).
      const actor = await mcp.call("get-actor", { actorId: data.actorId ?? token.actorId });
      return actor.system?.attributes?.hp?.value ?? actor.actor?.system?.attributes?.hp?.value ?? null;
    },

    async setHp(token, value) {
      if ( (value === null) || (value === undefined) ) throw new Error(`setHp(${token.name ?? token.id}) : PV inconnus, rien n'est écrit`);
      const { data } = await mcp.call("get-scene-object", { type: "Token", objectId: token.id });
      if ( data.actorLink ) await mcp.call("update-actor", { actorId: token.actorId, actorData: { "system.attributes.hp.value": value } });
      else await mcp.call("update-scene-object", { type: "Token", objectId: token.id, data: { "delta.system.attributes.hp.value": value } });
    },

    /** Rectangle en pixels d'un token, pour poser une zone dessus. */
    async box(token) {
      const { data } = await mcp.call("get-scene-object", { type: "Token", objectId: token.id });
      const grid = data.parent?.grid?.size ?? null;
      const size = grid ?? (await ctx.gridSize());
      return { x: data.x, y: data.y, width: data.width * size, height: data.height * size };
    },

    /**
     * Retire d'un token les effets qui portent cet état (effet posé par une activité : Agrippé de la Lutte…).
     * `set-status … active: false` ne retire que l'état posé par la bascule, pas ces effets-là.
     */
    async removeStatusEffects(token, status) {
      const { data } = await mcp.call("get-scene-object", { type: "Token", objectId: token.id });
      const scene = (await ctx.scene()).sceneId;
      const linked = !!data.actorLink;
      const effects = linked ? ((await mcp.call("get-actor", { actorId: data.actorId })).effects ?? []) : (data.delta?.effects ?? []);
      const target = linked ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${scene}.Token.${token.id}.Actor.${data.actorId}` };
      for ( const e of effects.filter(e => (e.statuses ?? []).includes(status)) ) {
        await mcp.call("remove-embedded-effect", { ...target, effectId: e._id }).catch(() => {});   // déjà expiré : rien à faire
      }
    },

    /** Retire d'un token les effets dont le nom correspond (effet posé par un sort, concentration). */
    async removeEffectsNamed(token, pattern) {
      const { data } = await mcp.call("get-scene-object", { type: "Token", objectId: token.id });
      const scene = (await ctx.scene()).sceneId;
      const linked = !!data.actorLink;
      const effects = linked ? ((await mcp.call("get-actor", { actorId: data.actorId })).effects ?? []) : (data.delta?.effects ?? []);
      const target = linked ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${scene}.Token.${token.id}.Actor.${data.actorId}` };
      for ( const e of effects.filter(e => pattern.test(e.name ?? "")) ) {
        await mcp.call("remove-embedded-effect", { ...target, effectId: e._id }).catch(() => {});
      }
    },

    /** Retire d'un token les effets posés par les items d'identifiants donnés (`effectsFrom`), quelle que soit la langue. */
    async removeEffectsFrom(token, ...identifiers) {
      const { data } = await mcp.call("get-scene-object", { type: "Token", objectId: token.id });
      const scene = (await ctx.scene()).sceneId;
      const target = data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${scene}.Token.${token.id}.Actor.${data.actorId}` };
      for ( const e of await ctx.effectsFrom(token, ...identifiers) ) {
        await mcp.call("remove-embedded-effect", { ...target, effectId: e.id }).catch(() => {});
      }
    },

    async gridSize() {
      const s = await mcp.call("get-scene", {});
      return s.grid?.size ?? s.scene?.grid?.size ?? 100;
    },

    /* ---- actions et résolutions ---- */

    /**
     * Utilise une activité, confirmée d'office pour le moteur (pas de dialogue de légalité).
     * L'item se désigne par `identifier` (identifiant dnd5e, `system.identifier`) ou par `itemId` — jamais
     * par son nom : les noms sont traduits à la volée par Babele (« Moonbeam » / « Rayon de lune »).
     */
    async use({ identifier, ...params }) {
      if ( identifier ) params.itemId = await ctx.itemId(params.tokenId, identifier);
      // Le drapeau du moteur se fusionne (confirmé d'office) ; sans autre consigne, aucune fenêtre de réaction ne
      // s'ouvre (`autoReact: "none"`) : un Mage hostile qui voit toute la salle contrerait chaque sort des scénarios.
      // `areaPlaced` : la zone est posée par le connecteur (`area`) — le moteur n'ouvre pas sa propre pose (§188).
      const ours = { confirmed: true, autoReact: "none", ...(params.area ? { areaPlaced: true } : {}), ...(params.usageConfig?.[MODULE_ID] ?? {}) };
      return mcp.call("use-activity", {
        configure: false,
        ...params,
        usageConfig: { ...(params.usageConfig ?? {}), [MODULE_ID]: ours }
      });
    },

    /**
     * §567: frees the creature's hands — its weapons (not natural ones) and shields are unequipped for the scenario and equipped again
     * at the end. A scenario that casts a spell weapon (Flame Blade, Produce Flame) does it, else the engine first asks what to put away.
     */
    async freeHands(token) {
      const code = `const actor = canvas.tokens.get(${JSON.stringify(token.id)})?.actor;
        const ids = actor.items.filter(i => i.system?.equipped && (((i.type === "weapon") && (i.system.type?.value !== "natural"))
          || ((i.type === "equipment") && (i.system.type?.value === "shield")))).map(i => i.id);
        if ( ids.length ) await actor.updateEmbeddedDocuments("Item", ids.map(_id => ({ _id, "system.equipped": false })));
        return ids;`;
      const ids = (await mcp.call("run-script", { code }))?.result ?? [];
      if ( ids.length ) ctx.restore(() => mcp.call("run-script", { code: `const actor = canvas.tokens.get(${JSON.stringify(token.id)})?.actor;
        const back = ${JSON.stringify(ids)}.filter(id => actor.items.get(id)).map(_id => ({ _id, "system.equipped": true }));
        if ( back.length ) await actor.updateEmbeddedDocuments("Item", back);` }));
      return ids;
    },

    /**
     * S'assure qu'un token porte l'item d'un compendium (par son uuid), pour un scénario qui a besoin d'un sort
     * que la fiche n'a pas ; ajouté pour le scénario, retiré à la fin. Rend l'id de l'item sur la fiche.
     */
    async ensureItem(token, uuid, { system={}, byUuid=false, ready=false }={}) {
      const { data } = await mcp.call("get-compendium-entry", { uuid });
      Object.assign(data.system ??= {}, system);   // retouches (ex. { method: "atwill" } : un sort sans emplacement)
      // §410 : un sort prêté est prêt à lancer — préparé (le moteur refuse désormais un sort non préparé, fenêtre « Utiliser quand même »).
      if ( (data.type === "spell") && !("prepared" in system) ) data.system.prepared = 1;
      const identifier = data.system?.identifier;
      // §393 : `byUuid` reconnaît l'objet prêté par son uuid d'origine, pas par son identifiant — la Hache des seigneurs nains du DMG
      // et celle du SRD 2024 ont le même identifiant, et la seconde réutilisait la première (charge déjà dépensée).
      const match = byUuid ? { path: "flags.dnd5e-combat.lentFrom", value: uuid } : { path: "system.identifier", value: identifier };
      if ( byUuid ) foundry_set(data, "flags.dnd5e-combat.lentFrom", uuid);
      // §393 : `ready` prête un objet magique prêt à servir — équipé, harmonisé s'il le demande (dnd5e refuse sinon ses activités).
      if ( ready && PHYSICAL.has(data.type) ) {
        data.system.equipped = true;
        if ( data.system.attunement ) data.system.attuned = true;
      }
      const { data: tok } = await mcp.call("get-scene-object", { type: "Token", objectId: token.id });
      const items = (await mcp.call("get-actor", { actorId: tok.actorId })).items ?? [];
      const existing = items.find(i => foundry_get(i, match.path) === match.value);
      if ( existing ) {
        // §410 : un sort déjà sur la fiche mais non préparé est préparé le temps du scénario (le moteur refuse un sort non préparé).
        if ( (existing.type === "spell") && !existing.system?.prepared && !("prepared" in system) ) {
          await mcp.call("upsert-actor-item", { actorId: tok.actorId, itemData: { "system.prepared": 1 }, match: { path: "_id", value: existing._id } });
          ctx.restore(() => mcp.call("upsert-actor-item", { actorId: tok.actorId, itemData: { "system.prepared": existing.system?.prepared ?? 0 },
            match: { path: "_id", value: existing._id } }).catch(() => {}));
        }
        return existing._id;
      }
      const { _id, folder, ownership, _stats, ...itemData } = data;
      const r = await mcp.call("upsert-actor-item", { actorId: tok.actorId, itemData, match });
      const id = r.itemId ?? r.id ?? r.item?._id ?? (await ctx.itemId(token.id, identifier));
      ctx.restore(() => mcp.call("remove-embedded-item", { documentType: "Actor", id: tok.actorId, itemId: id }).catch(() => {}));
      return id;
    },

    /**
     * §393 : remet à zéro les charges d'un item d'un token — celles de l'item et celles de chacune de ses activités —, pour qu'un
     * balayage qui le relance par plusieurs chemins (barre, fiche…) ne bute pas sur « plus de charge » au deuxième.
     */
    async refill(token, itemId) {
      const { data: tok } = await mcp.call("get-scene-object", { type: "Token", objectId: token.id });
      const item = ((await mcp.call("get-actor", { actorId: tok.actorId })).items ?? []).find(i => i._id === itemId);
      if ( !item ) return false;
      const itemData = { "system.uses.spent": 0 };
      for ( const id of Object.keys(item.system?.activities ?? {}) ) itemData[`system.activities.${id}.uses.spent`] = 0;
      await mcp.call("upsert-actor-item", { actorId: tok.actorId, itemData, match: { path: "_id", value: itemId } });
      return true;
    },

    /** Position (coin haut-gauche, pixels) et élévation d'un token, lues sur le document. */
    async position(token) {
      const { data } = await mcp.call("get-scene-object", { type: "Token", objectId: token.id });
      return { x: data.x, y: data.y, elevation: data.elevation ?? 0 };
    },

    /** Les effets actifs d'un token (acteur lié ou delta). */
    async effects(token) {
      const { data } = await mcp.call("get-scene-object", { type: "Token", objectId: token.id });
      if ( data.actorLink ) return (await mcp.call("get-actor", { actorId: data.actorId })).effects ?? [];
      return data.delta?.effects ?? [];
    },

    /**
     * Les effets d'un token posés par un item d'identifiant dnd5e donné (le sort, la capacité, l'objet d'origine), quelle que
     * soit la langue du client du MJ : le nom d'un effet suit la traduction (« Warded » / « Protégé »), son origine non.
     * Rend `[{ id, effect, identifier, statuses, disabled }]` ; plusieurs identifiants possibles.
     */
    async effectsFrom(token, ...identifiers) {
      const all = await this.engine("effectOrigins", { tokenId: token.id ?? token });
      return (all ?? []).filter(e => identifiers.includes(e.identifier));
    },

    /** L'id de l'item d'un token par son identifiant dnd5e, stable quelle que soit la langue. */
    async itemId(tokenId, identifier) {
      const { data } = await mcp.call("get-scene-object", { type: "Token", objectId: tokenId });
      const items = (await mcp.call("get-actor", { actorId: data.actorId })).items ?? [];
      const found = items.find(i => i.system?.identifier === identifier);
      if ( !found ) throw new Error(`item « ${identifier} » absent de ${data.name} (identifiants : ${items.map(i => i.system?.identifier).filter(Boolean).join(", ")})`);
      return found._id;
    },

    /** La résolution portée par un message, telle que le moteur l'a écrite. */
    async resolution(messageId) {
      const { messages } = await mcp.call("list-chat-messages", { limit: 60, flagScope: MODULE_ID });
      const m = (messages ?? []).find(x => x.id === messageId);
      return m ? (m.flags?.[MODULE_ID]?.resolution ?? m.flags?.resolution ?? null) : null;
    },

    /** Attend qu'une résolution soit tranchée (done / missed / undone). */
    async settle(messageId, { timeoutMs=30000 }={}) {
      const until = Date.now() + timeoutMs;
      let last = null;
      while ( Date.now() < until ) {
        last = await ctx.resolution(messageId);
        if ( last && TERMINAL.has(last.step) ) return last;
        await sleep(500);
      }
      throw new Error(`résolution ${messageId} non tranchée après ${timeoutMs} ms (étape : ${last?.step ?? "aucune"})`);
    },

    /** Les messages créés depuis un message donné, flags du moteur compris. */
    async messagesSince(messageId) {
      // Journal vide au moment de la borne (`lastMessageId` → null) : tout ce qui existe est postérieur.
      try {
        const { messages } = await mcp.call("list-chat-messages", { limit: 100, ...(messageId ? { sinceId: messageId } : {}), flagScope: MODULE_ID });
        return messages ?? [];
      } catch(err) {
        // La borne a été supprimée entre-temps (carte retirée par le moteur, journal vidé) : on se rabat sur son heure.
        const since = stamps.get(messageId);
        if ( !/introuvable|not found/i.test(err.message) || (since === undefined) ) throw err;
        const { messages } = await mcp.call("list-chat-messages", { limit: 100, flagScope: MODULE_ID });
        return (messages ?? []).filter(m => (m.timestamp ?? 0) > since);
      }
    },

    /** Le dernier message du chat (pour borner « depuis »). */
    async lastMessageId() {
      const { messages } = await mcp.call("list-chat-messages", { limit: 1 });
      const last = messages?.at(-1) ?? null;
      if ( last ) stamps.set(last.id, last.timestamp ?? 0);
      return last?.id ?? null;
    },

    /** Erreurs de la console du MJ depuis le dernier appel (tampon vidé). Le journal du moteur est suivi (`watch`). */
    async clientErrors() {
      const r = await mcp.call("get-client-errors", { levels: ["error", "uncaught", "unhandledrejection"], watch: [MODULE_ID, ...(process.env.SCENARIO_WATCH ?? "").split(",").filter(Boolean)], clear: true, limit: 50 });
      // « id … does not exist in the EmbeddedCollection » : BLFX écrit sur un effet après son animation (Bouclier de feu :
      // `effect.setFlag(…, "blfxCustom")`, macros/spell/customSpells4.js:709 → utils/light.js:158), parfois après que le
      // scénario ou le moteur l'a retiré — la course déjà vue avec ses régions (SPEC §14.2). Pas le moteur (2026-09-25).
      // « "auraeffects.aura" is not a valid type » : monde `ravenloft`, items de PJ faits pour le module Aura Effects, absent
      // (Passage sans trace d'Alara, Voile spirituel de Kaalisti) ; relevé à chaque préparation de la fiche. Pas le moteur.
      // « Cannot set properties of null (setting 'hidden') » à #postNotification : notification de chat du cœur (panneau de chat
      // replié), dont le message est supprimé pendant son animation d'entrée (foundry.mjs, ChatLog, `#postNotification` relit
      // l'élément par son id). Vu le 2026-09-26 dans `defenses`, chat replié. Pas le moteur.
      // BG3 HUD 0.6.0 sans token sélectionné (`this.actor` null) : `getSelectedPassives` (DnD5ePassivesContainer.js:63) et le
      // bouton « Fin du tour » (DnD5eActionButtonsContainer.js:40) se rafraîchissent à un changement de combat ou de niveau.
      // Vu le 2026-09-27 dans `escaliers` (le changement de niveau du cœur désélectionne le token). Pas le moteur.
      // Même cause, confirmée le 2026-09-27 par la pile : « Cannot read properties of null (reading 'system') » à
      // `DnD5eInfoContainer.renderAbilitiesHeader` (DnD5eInfoContainer.js:100), par `PortraitContainer.swapTokenContext` ←
      // `BG3Hotbar._softTokenSwapRefresh` ← `UpdateCoordinator._onUpdateToken` (bg3-hud-core 0.6.0), au changement de niveau.
      // §435 (décision de l'utilisateur, 2026-11-13) : « Invalid Asset blfx02.… » de Sequencer — une image d'un pack BLFX absent
      // (Contact avec les plans demande le pack 02), comme un son BLFX absent ci-dessous : pas le moteur.
      // Un son de module tiers qui ne se charge pas (BLFX : « Failed to load audio element "modules/blfx-assets-pack01/…" »), vu le
      // 2026-09-28 au rejeu de `druide` (téléportation de la Foulée sélène). Pas le moteur. De même les sons du cœur (« sounds/dice.wav »,
      // par dizaines dans `malediction` à la passe complète du 2026-09-29) : l'audio du client, pas le moteur.
      // L'animation d'un token du cœur (foundry.mjs, `#animate` ← `#animateFrame`) interrompue par un changement de niveau :
      // « Cannot read properties of undefined (reading 'chain') », vu le 2026-09-28 dans `escaliers`. Pas le moteur.
      // Animations de Sequencer et de Boss Loot (BLFX) lancées sur un token ou un effet que le scénario déplace, retire ou dont il
      // retire l'effet aussitôt : « Cannot read/set properties of null (reading 'position' | 'rotation', setting 'volume') », la
      // pile DANS sequencer.js (`CanvasEffect._createFile`, `PersistentCanvasEffect._createSprite`) ou boss-loot-assets-premium
      // (`summonActorAnimation`, customSpells3.js). Vu le 2026-09-29 dans `repliques`, `riposte`, `sorts-clerc-druide`, `sorts-codes`,
      // leurs vérifications propres passant. Décidé par l'utilisateur : ignorées ici, les modules restent actifs. Seule une erreur
      // « propriété de null » dont la pile est dans ces modules : toute autre erreur reste comptée.
      // « Codec reclaimed due to inactivity » : Chromium reprend les décodeurs vidéo (WebCodecs) des animations en .webm quand la
      // fenêtre de Foundry reste en arrière-plan — par dizaines à la passe complète du 2026-10-01 (`sorts-lot-1`, `sorts-lot-2`,
      // `tours-de-magie`, `ravenloft-options`), l'utilisateur travaillant dans une autre fenêtre. Le navigateur, pas le moteur.
      // « Cannot read properties of null (reading 'off') » à PreciseText.destroy (pixi) : un texte du canevas détruit deux fois quand
      // la vue du MJ change de niveau (le canevas est redessiné) pendant qu'un AUTRE token est en marche — le suiveur, dans
      // `suivre` (2026-10-01, §41.3) ; jamais avec un seul token (`escaliers`, `escalier-direct`). La pile s'arrête à pixi : origine
      // non établie (règle ou étiquette d'un token animé), le suiveur arrive quand même. Pas une erreur du moteur.
      // « triggerItems is not iterable » : `_updateCombat` de boss-loot-assets-premium (hooks.js:779), au changement de tour d'un
      // combat dont un combattant vient de mourir — vu dans `crapaud` (ravenloft, 2026-10-01). Module tiers.
      // « Cannot read properties of null (reading 'querySelector') » à ChatLog5e.updateMessage (dnd5e) : le journal de discussion du MJ
      // jamais affiché depuis le F5 (barre latérale repliée), dnd5e y rafraîchit la carte d'origine d'un jet (`ui.chat.element` nul).
      // Vu à chaque lancer du balayage des sorts, le 2026-10-22. Le système, pas le moteur.
      // Même cause chez Dice So Nice (`ThrowPipeline._revealMessage`, « reading 'querySelector' ») : le journal de discussion du MJ
      // pas affiché, le module y cherche la carte du jet à révéler. Vu dans `audit-pj`, le 2026-10-29. Module tiers.
      // « setCombatVisibility » au hook `createCombat` (« reading 'querySelector' ») : l'horloge de Simple Timekeeping affichée chez
      // le MJ cherche un élément de l'interface absent. Environnement, sur décision de l'utilisateur (2026-10-28).
      // « reading 'position' » à `set y` puis `CanvasAnimation#animateFrame` : un texte flottant du cœur (`createScrollingText`) animé
      // sur un objet détruit par le redessin du canevas au changement de niveau — `suivre`, 2/2 et déjà sur 0.259.0 (passe de nuit du
      // 2026-10-28). Le cœur V14, pas le moteur ; ignorée sur décision de l'utilisateur (2026-10-29).
      // « reading 'position' » à `set position` ← `Token._refreshPosition`, sans module dans la pile : Sequencer 4.3.0, `copySprite`
      // d'un token à anneau dynamique (`CanvasEffect._createFile`) — il clone le token, le dessine, en tire une texture puis détruit
      // le clone, dont les drapeaux de rendu en attente rafraîchissent au tick suivant un mesh détruit. Établi par une sonde sur le
      // banc le 2026-11-15 (Image miroir de BLFX, `repliques`, au premier lancement après un chargement du client seulement ; le
      // token du canevas n'est pas touché). Module tiers, même famille que ci-dessus. Seule cette pile exacte est ignorée.
      // §389 : la même erreur de BLFX signalée par le cœur sous la forme « [Detected 1 package: boss-loot-assets-premium(…)] ».
      const thirdPartyAnimation = /Cannot (read|set) properties of null[\s\S]*(modules\/sequencer\/dist\/sequencer\.js|modules\/boss-loot-assets-premium\/|Detected 1 package: boss-loot-assets-premium)/;
      // 2026-11-25: two Foundry core canvas races, each seen once in a full pass and gone on the replay (`releve-sorts-3`,
      // `sorts-clerc-druide`, 2026-11-24): an animated sprite drawn after its texture was destroyed, and a token mesh refreshed while
      // its texture is not there (token removed by the scenario's clean-up). Only these exact core frames are ignored.
      const coreCanvasRace = /reading 'uvsFloat32'\)[\s\S]*AnimatedSpriteMesh\.calculateVertices|property 'width' of 'this\._texture' as it is null[\s\S]*Token\w*\._refreshMeshSizeAndScale/;
      return (r.entries ?? r.errors ?? r ?? []).filter?.(e => !thirdPartyAnimation.test(e.message ?? e.text ?? ""))
        .filter?.(e => !coreCanvasRace.test(e.message ?? e.text ?? "")).filter?.(e => !/reading 'chain'\)[\s\S]*#animate|Failed to load audio element "(modules\/blfx-|sounds\/)|Codec reclaimed due to inactivity|Invalid Asset blfx\d+\.|triggerItems is not iterable|reading 'off'\)[\s\S]*PreciseText\.destroy|screen resolution|usable window dimensions|ResizeObserver loop|search for 'turn' in undefined|does not exist in the EmbeddedCollection|"auraeffects.aura" is not a valid type|Cannot set properties of null \(setting 'hidden'\)|bg3-hud-dnd5e\/scripts\/components\/containers\/DnD5e(Passives|ActionButtons|Info)Container|ChatLog5e\.updateMessage|reading 'querySelector'\)[\s\S]*ThrowPipeline\._revealMessage|setCombatVisibility[\s\S]*reading 'querySelector'|reading 'position'\)[\s\S]*set y[\s\S]*#animateFrame|reading 'position'\)[\s\S]*at set position[\s\S]*Token\w*\._refreshPosition|DAS debug probe/i.test(e.message ?? e.text ?? "")) ?? [];
    },

    /** Le journal du moteur (lignes `dnd5e-combat |`) depuis le dernier vidage : imprimé quand un scénario échoue. */
    async engineLog() {
      const r = await mcp.call("get-client-errors", { levels: ["log", "warn"], limit: 200 });
      return (r.entries ?? r.errors ?? []).map(e => String(e.message ?? e.text ?? "")).filter(m => /dnd5e-combat/.test(m) && !/budget|cibles relâchées|visée|dés 3D|targets released|targeting|3D dice/.test(m));
    },

    /* ---- combat ---- */

    async startCombat(tokens) {
      // Au début du combat, le moteur pose ses actions de base sur les personnages des joueurs (§15.2) :
      // on retire à la fin celles qu'il aura posées pendant le scénario.
      const engineItems = async actorId => ((await mcp.call("get-actor", { actorId })).items ?? [])
        .filter(i => i.flags?.[MODULE_ID]?.basicAction).map(i => i._id);
      const actorIds = [...new Set(tokens.map(t => t.actorId).filter(Boolean))];
      const before = new Map();
      for ( const id of actorIds ) before.set(id, new Set(await engineItems(id)));
      ctx.restore(async () => {
        for ( const id of actorIds ) {
          for ( const itemId of await engineItems(id) ) {
            if ( !before.get(id).has(itemId) ) await mcp.call("remove-embedded-item", { documentType: "Actor", id, itemId });
          }
        }
      });
      const r = await mcp.call("start-combat", { tokenIds: tokens.map(t => t.id), rollInitiative: false });
      // Toujours CE combat-là, par son id : sans id, le connecteur agit sur le combat ACTIF — celui d'une partie
      // en cours si le MJ joue en même temps (vu le 2026-09-23 : un combat de l'utilisateur supprimé).
      ctx.ownCombat = r?.id ?? null;
      ctx.restore(() => (ctx.ownCombat ? mcp.call("end-combat", { combatId: ctx.ownCombat }) : null)?.catch?.(() => {}));
      return r;
    },
    ownCombat: null,
    nextTurn: () => mcp.call("next-turn", ctx.ownCombat ? { combatId: ctx.ownCombat } : {}),
    combat: () => mcp.call("get-combat", ctx.ownCombat ? { combatId: ctx.ownCombat } : {})
  };
  return ctx;
}

/* -------------------------------------------- */

const dir = join(import.meta.dirname, "scenarios");
// Un argument qui est un chemin (fichier .mjs ou dossier) désigne des scénarios d'ailleurs — ceux qu'un autre module garde dans son
// propre dépôt (`node tools/scenario.mjs ../autre-module/tools/scenarios`, ou un fichier). Les autres sont des noms de tools/scenarios/.
const argv = process.argv.slice(2);
// Options : `--list`, et les filtres `--grep <mot>`, `--section <§>`, `--scene <nom>` (répétables) ; le reste, des noms ou des chemins.
const filters = { words: [], sections: [], scenes: [] };
const OPTIONS = { "--grep": "words", "-g": "words", "--section": "sections", "--scene": "scenes" };
const listOnly = argv.includes("--list");
const args = [];
for ( let i = 0; i < argv.length; i++ ) {
  if ( argv[i] === "--list" ) continue;
  if ( OPTIONS[argv[i]] ) {
    if ( argv[i + 1] === undefined ) { console.error(`${argv[i]} attend une valeur`); process.exit(2); }
    filters[OPTIONS[argv[i]]].push(argv[++i].replace(/^§/, ""));
  }
  else if ( argv[i].startsWith("--") ) { console.error(`option inconnue : ${argv[i]} (--list, --grep, --section, --scene)`); process.exit(2); }
  else args.push(argv[i]);
}
const filtered = filters.words.length || filters.sections.length || filters.scenes.length;
const external = args.filter(a => existsSync(a) && (statSync(a).isDirectory() || a.endsWith(".mjs"))).map(a => resolve(a));
const wanted = args.filter(a => !external.includes(resolve(a)));
const listed = d => readdirSync(d).filter(f => f.endsWith(".mjs")).sort().map(f => join(d, f));
const files = [
  ...(external.length && !wanted.length ? [] : listed(dir).filter(f => !wanted.length || wanted.includes(basename(f, ".mjs")))),
  ...external.flatMap(p => statSync(p).isDirectory() ? listed(p) : [p])
];
if ( filtered || listOnly ) {
  const kept = files.map(file => ({ file, id: basename(file, ".mjs"), meta: scenarioMeta(readFileSync(file, "utf8")) }))
    .filter(entry => !filtered || matches(entry.id, entry.meta, filters));
  files.length = 0;
  files.push(...kept.map(entry => entry.file));
  if ( listOnly ) {
    for ( const { id, meta } of kept ) console.log(`${id.padEnd(34)} ${(meta.scene || "·").padEnd(24)} ${meta.refs.slice(0, 3).join(" ").padEnd(14)} ${meta.summary.slice(0, 110)}`);
    console.log(`
${kept.length} scénario(s)${filtered ? " retenu(s) par les filtres" : ""}`);
    process.exit(0);
  }
  if ( filtered ) console.log(`Filtres : ${kept.length} scénario(s) — ${kept.map(entry => entry.id).join(", ")}`);
}
if ( !files.length ) {
  console.error(`aucun scénario ${argv.join(" ")} dans ${dir}`);
  process.exit(2);
}

let mcp;
try { mcp = await connect(); }
catch(err) { console.error(err.message); process.exit(2); }

// Le pilote du client joueur du banc (`players: true`) : `ouvrir()`, `evaluer(code, args)`, `fermer()`. Absent hors du banc.
const playerDriver = process.env.BANC_JOUEUR
  ? await import(pathToFileURL(process.env.BANC_JOUEUR).href).catch(err => { console.log(`⚠ client joueur du banc indisponible : ${err.message}`); return null; })
  : null;

/** Après la fermeture du client joueur : le MJ ne voit plus aucun joueur connecté (10 s au plus), comme les scénarios suivants le supposent. */
async function playerGone() {
  for ( let i = 0; i < 20; i++ ) {
    const players = await callEngine(mcp, "status").then(r => r?.players).catch(() => null);
    if ( players === 0 ) return true;
    await sleep(500);
  }
  console.log("    ⚠ un joueur paraît encore connecté après la fermeture du client joueur");
  return false;
}

/**
 * §603: after a `players: true` scenario, the GM client still holds the scene the player client last viewed (`User#viewedScene`, set
 * from the player's activity, foundry.mjs:47379 in V14 371): a disconnecting client sends no new scene, and the core keeps the
 * id even when that scene is deleted. The scenarios delete their temporary scene after the player client is closed, so the GM
 * kept the id of a scene that no longer exists — and Simple Timekeeping's `viewedScenes` (`game.scenes.get(id)` without a check,
 * then `scene.getFlag`) threw on every later world time change (« bound onUpdateWorldTime … reading 'getFlag' », passes of
 * 2026-12-02 and 2026-12-03). The id is dropped, as a fresh GM client would have it (the server gives an inactive user no scene).
 * @returns {Promise<string[]>}  the names of the users whose stale scene was dropped
 */
async function forgetDeletedViews() {
  const r = await mcp.call("run-script", { code: `const out = [];
    for ( const u of game.users ) {
      if ( u.active || !u.viewedScene || game.scenes.has(u.viewedScene) ) continue;
      u.viewedScene = null;
      out.push(u.name);
    }
    return out;` }).catch(() => null);
  return Array.isArray(r?.result) ? r.result : [];
}

/** Message et début de pile d'une erreur du client, pour situer le fautif (moteur, système, autre module). */
const describeError = e => (e.message ?? e.text ?? "")
  + (e.stack ? "\n        " + String(e.stack).split("\n").filter(l => /\bat\b/.test(l)).slice(0, 12).join("\n        ") : "");

// Un combat déjà là : une partie en cours. Les scénarios créent le leur et n'agissent que sur lui (par son id).
{
  const existing = await mcp.call("get-combat", {}).catch(() => null);
  const combats = existing?.combats ?? (existing?.id ? [existing] : []);
  if ( combats.length ) console.log(`⚠ ${combats.length} combat(s) déjà dans le monde : les scénarios n'y touchent pas, ils créent et terminent le leur.`);
}

/**
 * Filet de sécurité entre deux scénarios (ajouté le 2026-09-23, après un Magicien laissé au contact du Zombi,
 * à 0 PV, par une suite de scénarios) : on relève chaque token de la scène — position, PV, effets — avant
 * le scénario, et on remet après sa propre remise en état ce qui a bougé ; les effets apparus sont retirés.
 * Les items aussi (2026-09-26) : un item prêté à un token NON LIÉ va sur l'acteur de base, mais dès que le moteur ou dnd5e
 * le modifie par le token (utilisations, flags), V14 en recopie une version dans le delta du token — retirer l'item de
 * l'acteur de base la laisse en place. 43 items prêtés s'étaient accumulés ainsi sur le Loup de `ravenloft`.
 * Les items **disparus** aussi (2026-10-01) : un module voisin qui fait quitter la main à une arme lancée (Darsh Loot : plantée
 * dans la cible ou tombée en tas) retirait leurs armes aux personnages de `dnd-6` — la Javeline du Guerrier, une Dague du
 * Magicien à la passe complète de ce jour-là. Un item de l'acteur qui a disparu est rendu sous son identifiant
 * (`api.mcp.restoreItem`), une quantité changée est remise, et une région ou une tuile née pendant le scénario et restée là
 * (un tas au sol) est retirée.
 */
async function snapshotScene(mcp) {
  const { sceneId, objects } = await mcp.call("list-scene-objects", { types: ["Token", "Region", "Tile"] });
  const tokens = [];
  for ( const t of objects.Token ?? [] ) {
    if ( !t.actorId ) continue;
    const { data } = await mcp.call("get-scene-object", { type: "Token", objectId: t.id });
    const actor = await mcp.call("get-actor", { actorId: data.actorId });
    tokens.push({
      id: t.id, name: t.name, linked: !!data.actorLink, actorId: data.actorId,
      pos: { x: data.x, y: data.y, elevation: data.elevation ?? 0, level: data.level ?? null },
      hp: data.actorLink ? (actor?.system?.attributes?.hp?.value ?? null) : (data.delta?.system?.attributes?.hp?.value ?? null),
      // Le maximum que porte le delta d'un token non lié (null : celui de la fiche) — les scénarios qui « endurcissent » le Bandit
      // l'écrivent (300) ; non remis, il restait à 200 et faussait « indemne » dans les suivants (vu le 2026-10-26).
      hpMax: data.actorLink ? null : (data.delta?.system?.attributes?.hp?.max ?? null),
      effects: new Set((data.actorLink ? (actor?.effects ?? []) : (data.delta?.effects ?? [])).map(e => e._id)),
      // §84 : les emplacements de sort restants d'un acteur lié (les scénarios qui consomment vidaient ceux du Clerc).
      spells: data.actorLink ? Object.fromEntries(Object.entries(actor?.system?.spells ?? {}).map(([k, v]) => [k, v?.value ?? null])) : null,
      items: new Set((actor?.items ?? []).map(i => i._id)),
      // Les données des items de l'acteur, pour rendre celui qui disparaît et remettre une quantité.
      itemData: new Map((actor?.items ?? []).map(i => [i._id, i])),
      deltaItems: new Set((data.delta?.items ?? []).map(i => i._id))
    });
  }
  return { sceneId, tokens, regions: new Set((objects.Region ?? []).map(r => r.id)), tiles: new Set((objects.Tile ?? []).map(t => t.id)) };
}

/**
 * §319 : un token resté à 0 PV dans le monde (Mort, Inconscient) — le filet de sécurité remet les PV relevés avant chaque scénario, 0
 * compris, si bien qu'un token tombé hors du filet restait mort d'un scénario à l'autre (le Bandit de `dnd-6`, du 2026-10-30 au
 * 2026-11-01 : Sommeil et Hurlement le tenaient pour « non affecté », deux défauts ouverts à tort ; le Magicien à 0 PV : `empoignade`).
 * Signalé avec le scénario d'avant, puis relevé à son maximum, sans Mort ni Inconscient, AVANT le relevé du filet : c'est le monde
 * qui est réparé, pas seulement le scénario.
 */
async function standUpDowned(mcp, ctx, previousName) {
  const { objects } = await mcp.call("list-scene-objects", { types: ["Token"] }).catch(() => ({ objects: {} }));
  for ( const t of objects.Token ?? [] ) {
    if ( !t.actorId ) continue;
    if ( ARENE_INVOCATIONS.corpses.includes(t.name) ) continue;   // §393 : les cadavres de l'arène sont morts exprès
    const stats = await ctx.engine("stats", { tokenId: t.id }).catch(() => null);
    const max = stats?.hp?.max;
    if ( !Number.isFinite(max) || (max <= 0) || !(Number(stats.hp.value) <= 0) ) continue;
    await ctx.setHp(t, max).catch(() => {});
    for ( const status of ["dead", "unconscious"] ) await ctx.removeStatusEffects(t, status).catch(() => {});
    console.log(`    ⚠ ${t.name} était à 0 PV dans le monde${previousName ? ` (après « ${previousName} »)` : ""} : relevé à ${max} PV`);
  }
}

async function restoreScene(mcp, snap) {
  const fixed = [];
  const seenActors = new Set();
  for ( const t of snap.tokens ) {
    const { data } = await mcp.call("get-scene-object", { type: "Token", objectId: t.id }).catch(() => ({}));
    if ( !data ) continue;
    const away = d => (d.x !== t.pos.x) || (d.y !== t.pos.y) || ((d.elevation ?? 0) !== t.pos.elevation) || ((d.level ?? null) !== t.pos.level);
    if ( away(data) ) {
      // Relu après coup, une nouvelle tentative : des tokens restaient ailleurs sans qu'on le voie (le Roublard et le Magicien,
      // relevés hors de leur case le 2026-09-28). Un échec se dit, pour qu'on sache quel scénario et quel token.
      let now = data;
      for ( let attempt = 0; (attempt < 2) && away(now); attempt++ ) {
        await mcp.call("move-token", { tokenId: t.id, x: t.pos.x, y: t.pos.y, elevation: t.pos.elevation, ...(t.pos.level ? { levelId: t.pos.level } : {}) }).catch(() => {});
        await new Promise(resolve => setTimeout(resolve, 600));
        now = (await mcp.call("get-scene-object", { type: "Token", objectId: t.id }).catch(() => ({}))).data ?? now;
      }
      fixed.push(away(now) ? `${t.name} NON replacé (${now.x} × ${now.y} au lieu de ${t.pos.x} × ${t.pos.y})` : `${t.name} replacé`);
    }
    if ( t.linked && seenActors.has(t.actorId) ) continue;
    seenActors.add(t.actorId);
    const actor = t.linked ? await mcp.call("get-actor", { actorId: t.actorId }) : null;
    const hp = t.linked ? actor?.system?.attributes?.hp?.value : data.delta?.system?.attributes?.hp?.value;
    if ( (t.hp !== null) && (hp !== t.hp) ) {
      if ( t.linked ) await mcp.call("update-actor", { actorId: t.actorId, actorData: { "system.attributes.hp.value": t.hp } });
      else await mcp.call("update-scene-object", { type: "Token", objectId: t.id, data: { "delta.system.attributes.hp.value": t.hp } });
      fixed.push(`${t.name} PV ${hp} → ${t.hp}`);
    } else if ( (t.hp === null) && !t.linked && (hp !== null) && (hp !== undefined) ) {
      // §82 : token non lié qui héritait des PV de sa fiche ; le scénario lui en a écrit dans son delta — on les retire.
      await mcp.call("update-scene-object", { type: "Token", objectId: t.id, data: { "delta.system.attributes.hp.-=value": null } });
      fixed.push(`${t.name} PV ${hp} → ceux de la fiche`);
    }
    const hpMax = t.linked ? null : (data.delta?.system?.attributes?.hp?.max ?? null);
    if ( !t.linked && (hpMax !== t.hpMax) ) {
      const change = (t.hpMax === null) ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": t.hpMax };
      await mcp.call("update-scene-object", { type: "Token", objectId: t.id, data: change });
      fixed.push(`${t.name} PV max ${hpMax} → ${t.hpMax ?? "ceux de la fiche"}`);
    }
    if ( t.spells && actor ) {
      const changed = Object.entries(t.spells).filter(([k, v]) => (v !== null) && ((actor.system?.spells?.[k]?.value ?? null) !== v));
      if ( changed.length ) {
        await mcp.call("update-actor", { actorId: t.actorId, actorData: Object.fromEntries(changed.map(([k, v]) => [`system.spells.${k}.value`, v])) });
        fixed.push(`${t.name} : emplacements ${changed.map(([k, v]) => `${k} → ${v}`).join(", ")}`);
      }
    }
    const effects = t.linked ? (actor?.effects ?? []) : (data.delta?.effects ?? []);
    const target = t.linked ? { documentType: "Actor", id: t.actorId } : { uuid: `Scene.${snap.sceneId}.Token.${t.id}.Actor.${t.actorId}` };
    // Les copies d'aura vont et viennent avec les positions (le moteur les recrée) : pas au filet.
    for ( const e of effects.filter(e => !t.effects.has(e._id) && !e.flags?.[MODULE_ID]?.aura) ) {
      await mcp.call("remove-embedded-effect", { ...target, effectId: e._id }).catch(() => {});
      fixed.push(`${t.name} : effet « ${e.name} » retiré`);
    }
    // Items apparus : sur l'acteur (lié, ou acteur de base d'un token non lié), puis dans le delta d'un token non lié.
    const base = actor ?? await mcp.call("get-actor", { actorId: t.actorId }).catch(() => null);
    for ( const i of (base?.items ?? []).filter(i => !t.items.has(i._id)) ) {
      await mcp.call("remove-embedded-item", { documentType: "Actor", id: t.actorId, itemId: i._id }).catch(() => {});
      fixed.push(`${t.name} : item « ${i.name} » retiré`);
    }
    // Items disparus de l'acteur, quantités changées (arme lancée qu'un module voisin fait quitter la main).
    const present = new Map((base?.items ?? []).map(i => [i._id, i]));
    for ( const [id, before] of t.itemData ?? [] ) {
      const now = present.get(id);
      if ( !now ) {
        const { folder, ownership, _stats, ...itemData } = before;
        const r = await mcp.call("call-module-api", { moduleId: MODULE_ID, fn: "restoreItem", args: { actorId: t.actorId, itemData }, waitMs: 8000 }).catch(err => ({ error: err.message }));
        fixed.push(r?.result?.restored ? `${t.name} : item « ${before.name} » rendu` : `${t.name} : item « ${before.name} » NON rendu (${r?.error ?? "sans réponse"})`);
      } else if ( (before.system?.quantity !== undefined) && (now.system?.quantity !== before.system.quantity) ) {
        await mcp.call("upsert-actor-item", { actorId: t.actorId, itemData: { "system.quantity": before.system.quantity }, match: { path: "_id", value: id } }).catch(() => {});
        fixed.push(`${t.name} : « ${before.name} » quantité ${now.system?.quantity} → ${before.system.quantity}`);
      }
    }
    if ( !t.linked ) {
      const baseIds = new Set((base?.items ?? []).map(i => i._id));
      for ( const i of (data.delta?.items ?? []).filter(i => !t.deltaItems.has(i._id) && !baseIds.has(i._id)) ) {
        await mcp.call("remove-embedded-item", { ...target, itemId: i._id }).catch(() => {});
        fixed.push(`${t.name} : item « ${i.name} » retiré du token`);
      }
    }
  }
  // Régions et tuiles nées pendant le scénario et restées là (le tas d'un module voisin) : la région d'abord, son coffre part
  // avec elle.
  if ( snap.regions && snap.tiles ) {
    for ( const [kind, known] of [["Region", snap.regions], ["Tile", snap.tiles]] ) {
      const { objects } = await mcp.call("list-scene-objects", { types: [kind] }).catch(() => ({ objects: {} }));
      for ( const o of (objects?.[kind] ?? []).filter(o => !known.has(o.id)) ) {
        await mcp.call("delete-scene-object", { type: kind, objectId: o.id }).catch(() => {});
        fixed.push(`${kind === "Region" ? "région" : "tuile"} « ${o.name ?? o.id} » retirée`);
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  if ( fixed.length ) console.log(`    ↺ filet de sécurité : ${fixed.join(" ; ")}`);
}

// §83 : la scène de chaque scénario. Dans un monde qui a l'arène de test (`dnd-6`), un scénario s'y joue, sauf `scene: "keep"`
// (étages, escaliers : Restored Keep) ; la scène active du départ est rétablie à la fin. Sans arène, la scène active, comme avant.
const scenes = await mcp.call("list-scenes", {}).catch(() => []);
const sceneList = Array.isArray(scenes) ? scenes : (scenes.scenes ?? []);
// `ARENE=0` : sans l'arène (la scène active), pour comparer.
const arenaScene = (process.env.ARENE === "0") ? null : (sceneList.find(s => s.name === ARENA.name) ?? null);
const keepScene = sceneList.find(s => s.id === RESTORED_KEEP.scene) ?? null;
/** La scène nommée d'un scénario (`scene` : un nom ou un id, autre que "keep"), ou null. */
const namedScene = name => sceneList.find(s => (s.name === name) || (s.id === name)) ?? null;
const activeAtStart = sceneList.find(s => s.active)?.id ?? null;
let activeNow = activeAtStart;

/** Active une scène et attend que le client du MJ l'affiche. */
async function useScene(id) {
  if ( !id ) return;
  // La scène AFFICHÉE chez le MJ, pas seulement l'active : le MJ peut regarder une autre scène que celle qui est active (vu le
  // 2026-10-22 : balayage joué contre l'Arène de test, affichée, alors que l'Arène des sorts était active).
  const viewed = (await mcp.call("list-scene-objects", { types: ["Token"] }).catch(() => ({}))).sceneId;
  if ( (activeNow === id) && (viewed === id) ) return;
  await mcp.call("activate-scene", { sceneId: id });
  if ( activeNow === id ) await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "viewScene", args: { sceneId: id }, waitMs: 8000 }).catch(() => null);
  for ( let i = 0; i < 30; i++ ) {
    await sleep(500);
    const { sceneId } = await mcp.call("list-scene-objects", { types: ["Token"] }).catch(() => ({}));
    if ( sceneId === id ) break;
  }
  await sleep(2500);   // le canevas du MJ se dessine (vision, régions) avant que le moteur y lise quoi que ce soit
  activeNow = id;
  console.log(`    ⇄ scène : ${sceneList.find(s => s.id === id)?.name ?? id}`);
}

/** Dans l'arène, chaque token de la distribution à sa place, au sol. L'Arène des sorts donne ses positions en cases. */
async function arrangeArena(layout=ARENA) {
  const { objects } = await mcp.call("list-scene-objects", { types: ["Token"] });
  for ( const t of objects.Token ?? [] ) {
    const cell = layout.tokens[t.name];
    const at = cell && layout.grid ? cell.map(c => c * layout.grid) : cell;
    if ( !at ) continue;
    const { data } = await mcp.call("get-scene-object", { type: "Token", objectId: t.id });
    if ( (data.x === at[0]) && (data.y === at[1]) && !(data.elevation ?? 0) ) continue;
    await mcp.call("move-token", { tokenId: t.id, x: at[0], y: at[1], elevation: 0 }).catch(err => console.log(`    ! ${t.name} non replacé : ${err.message}`));
    await sleep(300);
  }
}

let failed = 0;
// 2026-11-14 : les scénarios tenus sans AUCUNE vérification propre (`ctx.expect`, hors « aucune erreur dans la console ») — d'ordinaire
// un « non applicable » : un token, une scène, un module manque. Ils restent « ✓ scénario tenu » pour que le banc et la comparaison des
// passes les lisent comme avant, mais la ligne le dit (« rien vérifié … non applicable », que le banc liste à part) et le total les compte.
const empty = [];
let skipped = 0;
// L'état laissé par le scénario précédent, une fois remis en place : un token qui a bougé ENTRE deux scénarios (un déplacement
// retardé du moteur, après le filet de sécurité) est signalé en nommant ce scénario, et remis. Le Magicien et le Roublard se
// retrouvaient hors de leur case sans que le filet le voie (2026-09-28).
let previous = null;
// §182 : les scénarios supposent une vue à 360° hors combat ; les cônes de vision sont coupés le temps de la passe (le scénario
// `cones` les rallume lui-même), puis remis.
const cones = await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "setting", args: { key: "visionCones", value: false }, waitMs: 8000 })
  .then(r => r?.result?.before).catch(() => undefined);
// §274 : la fenêtre de choix de munition attendrait une réponse chez le MJ — coupée le temps de la passe (le scénario `munitions` la
// rallume lui-même).
const ammoPrompt = await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "setting", args: { key: "ammoPrompt", value: false }, waitMs: 8000 })
  .then(r => r?.result?.before).catch(() => undefined);
// §185 : de même, la Furtivité des règles 2024 (le scénario `furtivite-bg3` passe lui-même en BG3).
const stealthRules = await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "setting", args: { key: "stealthRules", value: "2024" }, waitMs: 8000 })
  .then(r => r?.result?.before).catch(() => undefined);
// §224 : les scénarios d'escalade, de saut, de chute et de vol supposent le système d'escalade et de chutes allumé ; le MJ peut l'avoir
// coupé à sa table (bouton de la barre des tokens) — vu le 2026-10-23 : 16 scénarios en défaut. Allumé le temps de la passe, puis remis.
const climbSystem = await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "setting", args: { key: "climbSystem", value: true }, waitMs: 8000 })
  .then(r => r?.result?.before).catch(() => undefined);
// 2026-10-26 : deux choix de table que les scénarios ne supposent pas — Attaque sournoise « demander » (`roublard` attend la question de
// Frappe malicieuse, pas celle du choix ; `roublard-choix` passe lui-même en « demander ») et des fenêtres de combat plus courtes que
// les 10 s par défaut (une réaction se fermait avant la réponse du scénario). Mis à leur défaut le temps de la passe, puis remis.
// §251 : l'horloge en temps réel du moteur, comme Simple Timekeeping plus bas, arrêtée le temps de la passe.
// §369 : la prise en tenaille (règle maison) donnerait un Avantage que les autres scénarios ne supposent pas : coupée le temps de la passe.
// §389 (issue #38) : l'état du moteur que tous les scénarios supposent — Théâtre de l'esprit coupé (activé, le moteur se tait : une
// fenêtre de choix du moteur ne s'ouvrait pas et le défaut a été cru dans le moteur), utilisation sans fenêtre par défaut. Mis le temps de
// la passe, remis ensuite ; ce qui était autrement est dit en tête de passe. Le niveau d'automatisation, lui, recharge le monde quand il
// change (`requiresReload`) : il n'est que signalé s'il n'est pas « Complet ».
/** §393 : les types d'item physiques (équipables, harmonisables) — un sort ou une capacité ne s'équipe pas. */
const PHYSICAL = new Set(["weapon", "equipment", "consumable", "tool", "loot", "container"]);
/** Lecture / écriture par chemin pointé sur des données simples (pas de `foundry.utils` hors de Foundry). */
const foundry_get = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);
function foundry_set(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for ( const k of keys.slice(0, -1) ) o = (o[k] ??= {});
  o[keys.at(-1)] = value;
}

const PINNED = { sneakAttackMode: "auto", combatWindowSeconds: 10, realTimeClock: false, flanking: "off",
  theaterOfMind: false, autoUsage: true, zoneChoice: "never", refusalMode: "level", reactionPrompts: "level", damageFlow: "level" };
const pinned = {};
for ( const [key, value] of Object.entries(PINNED) ) {
  pinned[key] = await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "setting", args: { key, value }, waitMs: 8000 })
    .then(r => r?.result?.before).catch(() => undefined);
}
{
  const unusual = Object.entries(pinned).filter(([key, before]) => (before !== undefined) && (JSON.stringify(before) !== JSON.stringify(PINNED[key])))
    .map(([key, before]) => `${key} ${JSON.stringify(before)} → ${JSON.stringify(PINNED[key])}`);
  const client = await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "status", args: {}, waitMs: 8000 }).then(r => r?.result).catch(() => null);
  console.log(`Préconditions : client du MJ ${client?.lang ?? "?"}, ${client?.players ?? "?"} joueur(s) connecté(s)`
    + (unusual.length ? ` ; remis pour la passe : ${unusual.join(", ")}` : " ; réglages du moteur à leur valeur de passe"));
  if ( client?.players ) console.log("  ⚠ des joueurs sont connectés : un clic de leur part peut fermer une fenêtre attendue par un scénario");
  const level = await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "setting", args: { key: "automationLevel" }, waitMs: 8000 })
    .then(r => r?.result?.now).catch(() => null);
  if ( level === "cinematic" ) console.log("  ⚠ automation level « cinematic »: settings nobody has set read Cinematic's defaults (core/engine/level-defaults.mjs) and scenarios assume Full's; set the level to « full » for a pass");
  else if ( level && (level !== "full") ) console.log(`  ⚠ niveau d'automatisation « ${level} » : les scénarios supposent « full » (Complet) ; beaucoup échoueront`);
}
// Relevé des trous (2026-10-22) : une horloge qui avance le temps du monde hors combat (Simple Timekeeping de `dnd-6` : 600 s par
// intervalle) fait expirer en quelques secondes une concentration ou un effet d'une minute, que dnd5e supprime hors combat — 61 faux
// « non concentré » au premier balayage des sorts. Elle est arrêtée le temps de la passe (son réglage `paused`), puis remise.
const clock = await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "foreignSetting", args: { namespace: "simple-timekeeping", key: "paused", value: true }, waitMs: 8000 })
  .then(r => (r?.result?.absent ? undefined : r?.result?.before)).catch(() => undefined);
for ( const file of files ) {
  const { default: scenario } = await import(pathToFileURL(file).href);
  const named = wanted.length || external.includes(file);
  // Un scénario qui attend un clic du MJ (`interactive`), ou un diagnostic qui relève sans rien vérifier (`audit`), ne se joue que nommé.
  if ( (scenario.interactive || scenario.audit) && !named ) {
    console.log(`\n· ${scenario.name ?? basename(file)} : ${scenario.audit ? "diagnostic" : "interactif"}, sauté (le nommer pour le jouer)`);
    skipped++;
    continue;
  }
  console.log(`\n▶ ${scenario.name ?? basename(file)}`);
  // `scene: "<nom>"` (autre que "keep") : la scène de ce nom, où qu'elle soit (« metres », « Redbrand Hideout [30x20] ») ; absente,
  // le scénario n'est pas applicable.
  const own = (scenario.scene && (scenario.scene !== "keep")) ? namedScene(scenario.scene) : null;
  if ( scenario.scene && (scenario.scene !== "keep") && !own ) { console.log(`    scène « ${scenario.scene} » absente : non applicable`); skipped++; continue; }
  if ( scenario.players && !playerDriver ) { console.log("    client joueur absent (seul le banc de test en ouvre un) : non applicable"); skipped++; continue; }
  if ( own ) {
    if ( own.id !== activeNow ) previous = null;
    await useScene(own.id);
    // Les arènes dont les positions sont en cases : chaque token remis à sa place avant le scénario.
    const layout = [ARENE_SORTS, ARENE_PRIX, ARENE_INVOCATIONS, ARENE_VISION, ARENE_REFUS, ARENE_ABJURATION, ARENE_FRAPPES].find(l => l.name === own.name);
    if ( layout ) await arrangeArena(layout);
  }
  else if ( arenaScene ) {
    const target = (scenario.scene === "keep") ? keepScene : arenaScene;
    if ( target ) {
      if ( target.id !== activeNow ) previous = null;   // l'état laissé dans l'autre scène ne se compare pas
      await useScene(target.id);
      if ( target === arenaScene ) await arrangeArena();
    }
  }
  const ctx = makeContext(mcp);
  if ( scenario.players ) ctx.asPlayer = (code, args=null) => playerDriver.evaluer(code, args);
  let ownChecks = 0;
  if ( previous ) {
    const now = await snapshotScene(mcp).catch(() => null);
    const moved = (now?.tokens ?? []).filter(t => {
      const before = previous.snap.tokens.find(b => b.id === t.id);
      return before && ((before.pos.x !== t.pos.x) || (before.pos.y !== t.pos.y) || (before.pos.elevation !== t.pos.elevation) || (before.pos.level !== t.pos.level));
    });
    if ( moved.length ) {
      console.log(`    ⚠ entre « ${previous.name} » et ce scénario, des tokens ont bougé : ${moved.map(t => {
        const b = previous.snap.tokens.find(x => x.id === t.id).pos;
        return `${t.name} (${b.x} × ${b.y} → ${t.pos.x} × ${t.pos.y})`;
      }).join(", ")} — remis`);
      await restoreScene(mcp, previous.snap).catch(err => console.log(`    ! filet de sécurité : ${err.message}`));
    }
  }
  await standUpDowned(mcp, ctx, previous?.name ?? null);
  const snap = await snapshotScene(mcp);
  // Les effets et sons Sequencer d'avant le scénario : ceux qui naissent pendant (animations de BLFX, sons en boucle) sont terminés
  // après la remise en état.
  const seq0 = await ctx.engine("sequencer").catch(() => null);
  try {
    await ctx.clientErrors();   // vide le tampon
    if ( scenario.players ) {
      const t0 = Date.now();
      await playerDriver.ouvrir();
      // §603: the driver returns at `game.ready`; the player's canvas and sidebar are still being drawn. A scenario that acted at once
      // met a client that was not ready (lame-de-feu-joueur, pass of 2026-12-02: the first cast cancelled without a window while the
      // player's Sidebar and token tabs were still rendering). Wait for the canvas on the active scene, 30 s at most.
      const canvasReady = await playerDriver.evaluer(`for ( let i = 0; i < 200; i++ ) {
          if ( canvas?.ready && (canvas.scene?.id === (game.scenes.active?.id ?? canvas.scene?.id)) && ui.sidebar?.rendered ) return true;
          await new Promise(r => setTimeout(r, 150));
        }
        return false;`).catch(() => false);
      console.log(`    client joueur ouvert (${Math.round((Date.now() - t0) / 1000)} s${canvasReady ? "" : ", canevas pas prêt après 30 s"})`);
    }
    await scenario.run(ctx);
    ownChecks = ctx.checks;
    if ( ctx.failures.length ) for ( const line of await ctx.engineLog() ) console.log(`      · ${line.slice(0, 200)}`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(describeError).join(" | ").slice(0, 1500)}` : ""}`);
  } catch(err) {
    console.log(`    ✗ interrompu : ${err.message}`);
    ctx.failures.push(err.message);
  } finally {
    if ( scenario.players ) {
      await playerDriver.fermer().catch(err => console.log(`    ! client joueur : ${err.message}`));
      if ( await playerGone() ) console.log("    client joueur fermé");
    }
    await ctx.undoAll();
    if ( scenario.players ) {
      const forgotten = await forgetDeletedViews();
      if ( forgotten.length ) console.log(`    scène supprimée oubliée chez le MJ pour : ${forgotten.join(", ")}`);
    }
    await sleep(1500);   // les suppressions de la remise en état (auras, états) se propagent
    await restoreScene(mcp, snap).catch(err => console.log(`    ! filet de sécurité : ${err.message}`));
    if ( seq0?.available ) {
      const now = await ctx.engine("sequencer").catch(() => null);
      const effects = (now?.effects ?? []).filter(e => !seq0.effects.some(x => x.id === e.id)).map(e => e.id);
      const sounds = (now?.sounds ?? []).filter(s => !seq0.sounds.some(x => x.id === s.id)).map(s => s.id);
      if ( effects.length || sounds.length ) {
        await ctx.engine("sequencer", { end: { effects, sounds } }).catch(err => console.log(`    ! Sequencer : ${err.message}`));
        console.log(`    ↺ Sequencer : ${effects.length} effet(s), ${sounds.length} son(s) laissés par le scénario, terminés`);
      }
    }
    previous = { name: scenario.name ?? basename(file), snap };
  }
  if ( ctx.failures.length ) failed++;
  if ( !ctx.failures.length && !ownChecks ) empty.push(basename(file, ".mjs"));
  console.log(ctx.failures.length ? `  ✗ ${ctx.failures.length} vérification(s) en défaut`
    : ownChecks ? `  ✓ scénario tenu (${ownChecks} vérification${ownChecks > 1 ? "s" : ""})`
    : "  ✓ scénario tenu — rien vérifié (0 vérification jouée : non applicable)");
}
if ( activeAtStart && (activeNow !== activeAtStart) ) await useScene(activeAtStart);
if ( stealthRules !== undefined ) await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "setting", args: { key: "stealthRules", value: stealthRules }, waitMs: 8000 }).catch(() => null);
if ( cones !== undefined ) await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "setting", args: { key: "visionCones", value: cones }, waitMs: 8000 }).catch(() => null);
if ( ammoPrompt !== undefined ) await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "setting", args: { key: "ammoPrompt", value: ammoPrompt }, waitMs: 8000 }).catch(() => null);
for ( const [key, value] of Object.entries(pinned) ) {
  if ( value !== undefined ) await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "setting", args: { key, value }, waitMs: 8000 }).catch(() => null);
}
if ( climbSystem !== undefined ) await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "setting", args: { key: "climbSystem", value: climbSystem }, waitMs: 8000 }).catch(() => null);
if ( clock !== undefined ) await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "foreignSetting", args: { namespace: "simple-timekeeping", key: "paused", value: clock }, waitMs: 8000 }).catch(() => null);
console.log(`\n${files.length - skipped - failed}/${files.length - skipped} scénario(s) tenus${skipped ? ` (${skipped} interactif(s) ou diagnostic(s) sauté(s))` : ""}`
  + (empty.length ? ` ; dont ${empty.length} sans rien vérifié : ${empty.join(", ")}` : ""));
process.exitCode = failed ? 1 : 0;
await mcp.close();
