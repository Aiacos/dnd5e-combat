# Hooks

> Généré par `npm run reference` (`tools/reference.mjs`) : ne pas modifier à la main. `npm test` échoue si cette page n'est plus à jour.

## Hooks émis par le moteur

55 hooks `dnd5e-combat.*`, relevés sur chaque `Hooks.call` / `Hooks.callAll` du code. **Annulable** : émis par
`Hooks.call` — un écouteur qui rend `false` arrête la suite. La description est le commentaire placé juste avant la constante
qui nomme le hook, sinon juste avant la ligne d'émission (la première qui en a un) ; les § renvoient au journal.

| Hook | Annulable | Arguments | Émis dans | § | Description |
|---|---|---|---|---|---|
| `dnd5e-combat.ammunition` |  | `item, ammoState(item)?.current ?? null` | `adapter/attack/ammo.mjs` | §274 | §274: on every client, when a weapon's retained ammunition changes (DAS, or the dnd5e window after the roll): `(item, ammoId)`, the id of the ammunition the next roll will fire, or null. Read-only. |
| `dnd5e-combat.awaiting` |  | `awaitingList()` | `adapter/table/awaiting.mjs` | §381 | §381: on each client, on each change of the list of waits it knows (a reaction, choice or roll window opened or closed somewhere, a wait forgotten): `(entries)`, the waits in progress, oldest first — `{ id, userId, user… |
| `dnd5e-combat.awaitingSettings` |  |  | `runtime/table/awaiting.mjs` |  | A display setting changed, on this client (the drawing is redone). |
| `dnd5e-combat.beforeSearch` |  | `{ actor, token: searcher, waits }` | `runtime/vision/search.mjs` |  | On the searcher's client, once the Search action is used and before its Perception roll (in or out of combat): `({ actor, token, waits })` — `token` the searcher's TokenDocument. A neighbour whose search takes time push… |
| `dnd5e-combat.claimClick` | oui | `hover ? pressOf(event) : event, { hover }` | `ui/click-claim.mjs` | §39.3 | §39.3: on this client, for a left press on the board before the engine handles it — and, with `{ hover: true }`, for the press a mouse move would lead to, before the engine previews its own click: `(event, { hover })`.… |
| `dnd5e-combat.climbSystem` |  | `!!on` | `runtime/movement/climb-system.mjs` | §224 | §224: on each client, when the GM toggles the climbing and falling switch (world setting `climbSystem`): `(enabled)`, boolean. Read-only. |
| `dnd5e-combat.combatEnded` |  | `{ combat, scene, round: combat.round ?? 0, combatants, defeated }` | `runtime/turn/combat-outcome.mjs` | §555 | §555: on the active GM, when a combat that was played (begun) is deleted: `({ combat, scene, round, combatants, defeated })` — `combatants` `[{ combatant, token, actor, defeated }]` (initiative events left out), `defeat… |
| `dnd5e-combat.conesChanged` |  |  | `runtime/vision/vision.mjs` | §182 | §182: on every client, when the setting for vision cones out of combat (GM creatures) or the one for their angles by creature type changes: `dnd5e-combat.conesChanged`, no argument — the displayed cones are redrawn. |
| `dnd5e-combat.creatureDefeated` |  | `{ token, actor: token.actor, combat: combatOf(token), cause }` | `runtime/turn/combat-outcome.mjs` | §555 | §555: on the active GM, when a creature becomes defeated — the `dead` status (Foundry's DEFEATED) placed on it, or the tracker's « defeated » ticked: `({ token, actor, combat, cause })` — `token` the TokenDocument, `com… |
| `dnd5e-combat.debug` |  | `debugApi` | `runtime/support/debug.mjs` | §380 | §380: on each client, at Foundry's `setup` (even with the engine on standby): `(debugApi)`, the debugger — a neighbor declares itself there (`register`) and adds its gestures to the trail (`trail`). |
| `dnd5e-combat.debugProbe` |  | `{ message }` | `runtime/testing/testing-debug.mjs` |  | A probe for scenarios: a router registrant that fails on purpose (message "DAS debug probe …"). |
| `dnd5e-combat.doorMenu` |  | `entries, context` | `ui/menu-entries-place.mjs` | §247 | §247: on the client that builds a door's menu (right click, `api.ui.doorMenu`), hook `dnd5e-combat.doorMenu`: `(entries, { token, wall })` — `token` is null for the GM with no token in hand (#470); `wall` the WallDocume… |
| `dnd5e-combat.doorUnlocked` |  | `{ door: wall, token, method }` | `runtime/movement/doors.mjs` | §244 | §244: on the active GM's side, when a locked door has just been opened by a successful attempt: `({ door, token, method })` — `door` the WallDocument, `token` the TokenDocument, `method` "pick", "force" or "key". Read-o… |
| `dnd5e-combat.dropItems` |  | `takers, { token, items }` | `adapter/spells/orders.mjs` | §40.3 | §40.3: on the active GM's client, when a creature drops what it holds ("Drop" order, familiar that leaves into its pocket): `(takers, { token, items })`. A module that puts the objects on the ground pushes into `takers`… |
| `dnd5e-combat.etherealPlane` |  | `{ enabled: etherealPlaneOn() }` | `runtime/vision/ethereal.mjs` | §225 | §225: on each client, when the GM turns Ethereal Plane automation on or off (world setting): `({ enabled })`. Read-only. |
| `dnd5e-combat.etherealView` | oui | `{ active: on }` | `ui/ethereal.mjs` | §225 | §225: on this client, at each recomputation of its view (control of a token, Ethereal condition applied or removed): `({ active })` — is its point of view in the Ethereal? Cancellable: `false` and the engine does not gr… |
| `dnd5e-combat.eventTurn` |  | `{ combat, combatant, key: event?.key ?? null, data: event?.data ?? {} }` | `runtime/turn/combat-events.mjs` | §250 | §250: on the active GM, when the turn of an Initiative event comes (`api.combat.addEvent`): `({ combat, combatant, key, data })` — for the module that placed it to act, then pass the turn. Once per turn. |
| `dnd5e-combat.factionsChanged` |  | `{ scene }` | `runtime/table/factions.mjs` | §181 | §181: on this client, after each reload of the factions table (load, displayed scene, settings, grudges of the displayed scene; and from the caller of `assign` / `stance`): `({ scene })`. Auras recalculate; read-only. |
| `dnd5e-combat.feedback` | oui | `{ token: uuid, action, outcome, kind, text: noticeText(text, loc), sound: src }` | `runtime/shared.mjs` | §252 | §252: on the acting client, for an action seen by the whole table, just before playing its sound: `({ token, action, outcome, kind, text, sound })`. Cancellable: `false` prevents the sound only (the floating text alread… |
| `dnd5e-combat.forced` | oui | `{ actor, item, reasons, targets, user: game.user }` | `runtime/engine/forced.mjs` | §408 | §408: on the client of whoever overrides an engine refusal, before any warning: `({ actor, item, reasons, targets, user })`. Cancellable: `false` and the engine warns nobody (no floating text, no alert to the GM). |
| `dnd5e-combat.gmAlert` | oui | `{ text, item: itemName, actor: actorDoc }` | `runtime/table/gm-alert.mjs` | §364 | §364: on the active GM, before posting a GM alert (and only if the `gmAlerts` setting is on): `({ text, item, actor })` — `item` the item's name, `actor` the actor or null. Cancelable: `false` and neither card nor banne… |
| `dnd5e-combat.gmQueue` |  | `now` | `runtime/table/gm-queue.mjs` | §421 | §421: on a GM, when a line of their queue arrives, leaves or gets its label: `(queue)`, `{ mine, players, blocked, count }` — what the engine asks of them, the players awaited, the actions whose author left. A line: `{… |
| `dnd5e-combat.groundMenu` |  | `entries, context` | `ui/menu-entries-place.mjs` | §243 | §243: `(entries, { token, point })`, a square's menu (right-click, `api.ui.groundMenu`): push `{ icon, label, run(event), group? }`. Placed before the engine's entries; a listener only pushes (the hook fires several tim… |
| `dnd5e-combat.groupRoll` |  | `{ ...shown, final, cancelled }` | `runtime/rolls/group-roll.mjs` | §242 | §242: on each client, at each change of a requested-rolls card: the card's point (DC removed for a player when it is hidden), with `final` (true once, when everyone has rolled or it is cancelled) and `cancelled`. Read-o… |
| `dnd5e-combat.groupRollPrompt` |  | `prompt` | `runtime/rolls/group-roll.mjs` | §242 | §242: on the player who must roll, before opening the roll window: `(prompt)` (fields described above). An interface that takes the request puts the promise of its outcome in `prompt.result`; with no taker, dnd5e's wind… |
| `dnd5e-combat.hit` |  | `decision` | `adapter/attack/criticals.mjs` | §207 | §207: on the attacker's client, on a critical hit, before the damage: `(decision)`, `{ actor, activity, target, mode }`. A listener may change `decision.mode`: "standard" (doubled dice), "choice", "table" or "plain" (no… |
| `dnd5e-combat.hpChange` |  | `{ actor, kind: hp.kind, value: hp.value, source, byGM, silent }` | `ui/feedback.mjs` |  | On every client, a short moment after each hit point change (the time to learn how it came): `({ actor, kind, value, source, byGM, silent })` — `kind` "damage", "healing" or "temp", `value` the signed change, `source` "… |
| `dnd5e-combat.hpCost` |  | `{ actor, item, activity, total: roll.total, applied: before - after }` | `runtime/health/hp-cost.mjs` |  | Public hook, on the executor, once the cost is paid: `({ actor, item, activity, total, applied })`. |
| `dnd5e-combat.localPrompts` |  | `localPrompts()` | `adapter/table/dialogs.mjs` | §422 | §422: on this client, when an engine window opens or closes there: `(prompts)`, `[{ id, awaitingId, actor, title, text, buttons: [{ action, label, icon }], since }]`. Local: nothing is broadcast (a window's text does no… |
| `dnd5e-combat.lockAttempt` |  | `{ door: wall, token, ...attemptReport(method, outcome, total) }` | `runtime/movement/doors.mjs` | §247 | §247: on the active GM's side, after each attempt judged on a lock (pick, force, key): `({ door, token, method, outcome, total })`, `outcome` "success", "failure" or "gm" (no DC: the GM decides). Read-only. |
| `dnd5e-combat.masteryRest` |  | `actor` | `runtime/attack/mastery-choices.mjs` | §222 | §222: on each client that owns the actor, after a Long Rest that lets them change weapon mastery properties: `(actor)`. Read-only. |
| `dnd5e-combat.miss` |  | `decision` | `adapter/attack/criticals.mjs` |  | Core#26: on the active GM, on a natural 1 attack roll, after the verdict: `(decision)`, `{ actor, activity, target, mode }`. A listener may change `decision.mode`: "off" (plain miss), "choice", "table" or "plain" (no ta… |
| `dnd5e-combat.noise` |  | `{ token, point: doorPoint(wall), scene: wall.parent, cause: "forceDoor", wall }` | `runtime/movement/doors.mjs` | §244 | §244: on the active GM's side, a noise to report to modules that make creatures hear: `({ token, point, scene, cause, wall })` — today only `cause: "forceDoor"`, emitted on each attempt to force a door, before judging i… |
| `dnd5e-combat.notice` |  | `{ token: uuid, text: noticeText(text, loc), kind }`<br>`{ token, text: noticeText(text, loc), kind }` | `runtime/shared.mjs` | §252 | §252: on each client that must show an engine notice above a token (refusal, prompt, return of an action): `({ token, text, kind })` — `token` a uuid, `text` already translated. The engine's interface writes it as float… |
| `dnd5e-combat.playerWaits` |  | `playerWaits()` | `adapter/table/player-wait.mjs` | §290 | §290: on the client that asks a player a question (usually the active GM), when a wait starts or ends: `(waits)`, `[{ id, userId, userName, actor, actorName, img, label, since }]`. Read-only; the same list: `api.waits.l… |
| `dnd5e-combat.pointTargets` |  | `found, { token, point: { x: point.x, y: point.y } }` | `ui/menu-declared.mjs` |  | Spec MNU-130: `(targets, { token, point })`, what lies under the pointer besides tokens and doors, on the client that opens the context menu on a token or a door; `token` is null for the GM with no token in hand (#470).… |
| `dnd5e-combat.refreshAuras` |  |  | `runtime/areas/auras.mjs`, `runtime/areas/chosen-resistance.mjs`, `runtime/table/vanilla.mjs` |  | On each client, when the `aurasOnlyInCombat` setting changes (no argument): the auras are recomputed. A neighbor may emit it for the same effect. |
| `dnd5e-combat.registerContent` |  | `(source, table, options) => registerExternal(source, table, options)` | `runtime/content/content.mjs` |  | The hook through which the engine asks other modules for their content (at `setup`). |
| `dnd5e-combat.registerStatuses` |  | `(source, definitions) => registerStatuses(source, definitions)` | `runtime/effects/statuses.mjs` |  | The hook by which the engine asks other modules for their statuses (at its `init`). |
| `dnd5e-combat.resolution` |  | `resolution, event` | `runtime/engine/engine.mjs` | §5.6 | SPEC §5.6: at each step of a resolution (verdict, saves, damage, effects…), on the client that runs it (the active GM): `(resolution, event)` — the state of the resolution and what advanced it. Read-only output for anim… |
| `dnd5e-combat.searched` |  | `{ actor, token: searcher, roll, total: roll.total, found, alsoFound, die: die && { ...die…` | `runtime/vision/search.mjs` |  | Core#327: on the searcher's client, after the Perception roll of the Search action (in or out of combat) and its verdicts: `({ actor, token, roll, total, found, alsoFound, die })` — `die`: what the player chose to add t… |
| `dnd5e-combat.sneak` |  | `tokensOf(actor)[0] ?? null, false`<br>`tokensOf(actor)[0] ?? null, true`<br>`t, true` | `runtime/vision/hide.mjs` | §183 | §183: on the client that changes a creature's hidden state: `(token, hidden)` — its first token (TokenDocument, or null) and the new state. Read-only. |
| `dnd5e-combat.spellWeapon` |  | `{ ...weapon, effect, active }` | `runtime/spells/spell-weapons.mjs` | §554 §567 | Hook `dnd5e-combat.spellWeapon`. §554: on every client, when a spell weapon appears (its trace is placed) or goes (concentration lost, duration over, ended by hand, cast again): `({ actor, item, activity, effect, active… |
| `dnd5e-combat.stackBadge` |  | `found, { token: token.document }` | `ui/stack-badge.mjs` |  | Spec STK-100: `(badges, { token })`, on the client that draws the chip of an object (a trap token…) in the dynamic stack; `token`: its TokenDocument. Push ONE `{ img, label }`: the image of the state shown on the chip,… |
| `dnd5e-combat.stealthNoticed` |  | `obs, target, { level: "suspicious", point, reason: "failed" }`<br>`obs, target, { level: "spotted", point, reason }` | `runtime/vision/stealth.mjs` | §184 | §184: on the active GM, `bg3` rules, when an enemy notices a hidden token: `(observer, target, { level, point, reason })` — TokenDocuments; `level` "suspicious" (a doubt) or "spotted"; `reason` "failed", "bright"… Read-… |
| `dnd5e-combat.successAtCost` |  | `{ actor, kind, accepted, cost: price, by: decidedBy }` | `runtime/rolls/success-at-cost.mjs` |  | Issue #32: on the active GM, after each answer to an offered success: `({ actor, kind, accepted, cost, by })` — `kind` "attack", "save" or "check", `cost` the cost described, `by` "player" (the player answered) or "gm"… |
| `dnd5e-combat.successAtCostCandidate` |  | `{ ...publicOf(c), closed: true }`<br>`publicOf(c)` | `runtime/rolls/success-at-cost.mjs` |  | Issue #32: on the active GM, for its interface, when an opportunity (a roll narrowly missed, during the pause) opens, is taken by the GM (`claimed`) or closes (`closed: true`): `({ id, token, actor, name, what, total, n… |
| `dnd5e-combat.summonOnTargets` |  | `takers, { activity, caster, targets }` | `runtime/summons/summon-handover.mjs` | §118 | §118: on the client that casts a summon with designated targets: `(takers, { activity, caster, targets })`. A module that transforms the targets pushes into `takers` an `async ({ profile }) => boolean`; dnd5e's placemen… |
| `dnd5e-combat.targeting` |  | `state` | `ui/pointer.mjs` | §118 | §118: on this client only, at each change of the aiming it is waiting for: `(state)`, that of `api.ui.targeting()`, null on close. |
| `dnd5e-combat.theater` |  | `!!on` | `runtime/table/theater.mjs` | §220 | §220: on each client, when the GM turns Theater of the Mind on or off (world setting `theaterOfMind`): `(active)`, boolean — on, the engine no longer automates anything. Read-only. |
| `dnd5e-combat.themeChanged` |  | `theme` | `ui/theme.mjs` |  | On every client, when the theme this user sees changes (their choice, the table's, or Foundry's light / dark setting under « dnd5e auto »): `({ id, scheme, interfaceScheme })`, as `api.ui.theme()` gives it. Themed windo… |
| `dnd5e-combat.tokenMenu` |  | `entries, { token, target, aggressive }` | `ui/menu-neighbours.mjs` | §39.4 | §39.4: on the client that builds another token's menu (right click, `api.ui.tokenMenu`): `(entries, { token, target, aggressive })` — `token` is null for the GM with no token selected (#470), `aggressive` then false; pu… |
| `dnd5e-combat.usage` |  | `event` | `runtime/engine/lifecycle.mjs` | §636 | §636: on the client that uses an activity, when the use begins and when it ends: `({ id, phase: "begin"\|"end", reason, kind, activity, item, actor, token, user })` — `reason` (end only) `used` / `cancelled` / `wasted` /… |
| `dnd5e-combat.useIssues` |  | `{ activity, actor: activity?.actor ?? null, basicAction: basicActionOf(activity?.item), i…` | `runtime/turn/neighbour-issues.mjs` |  | Core#327: on the client that checks a use (legality window, interface buttons), before the use: `({ activity, actor, basicAction, inCombat, reasons })`. A listener pushes translated strings into `reasons`; each becomes… |
| `dnd5e-combat.withoutDasList` |  | `withoutDasList()` | `runtime/table/vanilla.mjs` |  | The hook every client gets when the list changes: `(identifiers: string[])`. |

## Moments

Chaque moment de `core/engine/triggers.mjs` (`MOMENTS`) est publié par `announce()` en `dnd5e-combat.<moment>` (`Hooks.callAll`, avec le
contexte du moment) et sert de clé `on` aux déclarations de contenu.

| Moment | Sens |
|---|---|
| `isHit` | an attack just hit the creature (Shield: before damage; riposte, B9: on application) |
| `isDamaged` | the creature just took damage (Hellish Rebuke; via an effect: Sleep ending, Dominate replaying its save) |
| `leavesReach` | a hostile creature leaves reach (Opportunity Attack) |
| `enemyDisengages` | a hostile creature just took the Disengage action (Sentinel: reaction window; it is the source) |
| `enter` | a creature enters the area, or the area moves onto it |
| `turnStart` | the creature starts its turn in the area |
| `turnEnd` | the creature ends its turn in the area |
| `moves` | the creature moves within the area (per square traveled: Spike Growth; not on placement) |
| `preDamageRoll` | the actor is about to roll an activity's damage (bonus damage: Hex) |
| `hit` | an attack from the item just hit the target (on application: push, condition) |
| `failedSave` | the target just failed the item's saving throw (on application: push, condition) |
| `savedSave` | the target just succeeded on the item's saving throw (on application: temporary immunity mark) |
| `startOfTurn` | the creature starts its turn (declaration carried by an effect) |
| `endOfTurn` | the creature ends its turn (declaration carried by an effect) |
| `originTurnStart` | the creature that placed the effect starts its turn (declaration carried by the effect: its bearer takes damage) |
| `movesWillingly` | the bearer of the effect has moved willingly the declaration's distance in all while carrying it (declaration carried by the effect: damage, then remove) |
| `preAttackRoll` | the actor is about to make an attack roll against the target (advantage, disadvantage) |
| `castsSpell` | a hostile creature casts a spell within range and in sight (Counterspell: reaction window) |
| `isMissed` | an attack just missed the creature (Riposte, Disarming Attack: reaction window) |
| `enemyTurnEnd` | a hostile creature ends its turn (reaction window; it is the source) |
| `creatureStartsTurn` | another creature starts its turn (Boon of Terror: reaction window; it is the source) |
| `isTargeted` | a hostile creature is about to use an activity without attack roll that targets the creature (Shield against Magic Missile: reaction window) |
| `isAttacked` | a creature is about to attack the bearer (Sanctuary: the attacker's saving throw, via an effect; §34: the target's reaction window, before the roll — Shadowy Dodge) |
| `enemyAttacks` | a hostile creature is about to make an attack roll (Warding Flare: reaction window, before the roll) |
| `allyAttacks` | an allied creature is about to make an attack roll against an enemy (Cosmic Omen, Weal: reaction window, before the roll) |
| `attacks` | the creature is about to make an attack roll (Trip: its own window before the roll, Advantage paid with a use) |
| `allySaves` | an allied creature is about to make a saving throw the engine requests (Prescient Intervention: reaction window, before the roll) |
| `enemySaves` | a hostile creature is about to make a saving throw the engine requests (Prescient Intervention: reaction window, before the roll) |
| `gainsCondition` | the creature just gained a condition (reflexive shape-change: reaction window) |
| `allyIsHit` | another creature was just hit (Sentinel at Death's Door: reaction window, before damage) |
| `allyIsDamaged` | another creature is about to take damage (Projected Ward: reaction window, before application) |
| `enemyAttacked` | a hostile creature just made an attack roll, hit or miss, against anyone (Soul of Vengeance: reaction window; it is the source) |
| `falls` | the creature is about to take falling damage (Slow Fall: reaction window, before application) |
| `allyFalls` | another creature is about to take falling damage (Feather Fall: reaction window, before application) |
| `savesAgainst` | the creature just succeeded on a saving throw against a hostile creature's activity (Mage's Retaliation: reaction window; it is the source) |
| `inArea` | the creature, caught in another creature's area activity, is about to take its damage (Insect Shield: reaction window, before application; the author is the source) |
| `attackHits` | the creature's own attack just hit (Spell Duelist's Trophy: window for the attacker; the creature hit is the source) |
| `attackMisses` | the creature's own attack just missed (Curving Shot: window for the attacker; the creature missed is the source) |
| `dealsDamage` | the creature just dealt damage with an activity the engine resolved (Blood Amulet: window for the author; the creature damaged is the source) |
| `becomesBloodied` | the creature's Hit Points just fell to half its maximum or less without dropping to 0, any cause (Harvest Undead: reaction window) |
| `seesBloodied` | a hostile creature the creature can see took damage and is Bloodied after it, not killed outright, at every wound (Bloodthirst: reaction window; it is the source) |
| `seesDrop` | another creature the creature can see just dropped to 0 Hit Points, any cause (Death's Master: reaction window; it is the source) |
| `dropsNear` | another creature just dropped to 0 Hit Points, any cause, seen or not (Boon of the Soul Drinker: reaction window; it is the source) |
| `helpsCheck` | the creature just gave the Help action to an ally's ability check (Arcane Safeguard: window for the helper; the ally is the source) |
| `takesDamage` | the creature itself is about to take damage, before application (Heat Tolerant: reaction window for itself; via an effect too) |
| `frightens` | the creature just made another Frightened (Inspired by Fear: reaction window) |
| `failsAgainst` | the creature just failed a saving throw an activity requests (Mythal Ward: reaction window; the author is the source) |

## Hooks d'autres espaces émis par le moteur

| Hook | Annulable | Émis dans |
|---|---|---|
| `dnd5e.createMeasuredTemplate` | oui | `adapter/areas/self-area.mjs`, `adapter/spells/storm.mjs`, `runtime/areas/placed-first.mjs` |
| `dnd5e.determineOccupiedGridSpaceBlocking` |  | `adapter/movement/path-world.mjs` |
| `dnd5e.determineOccupiedGridSpaceDifficult` |  | `adapter/movement/path-world.mjs` |
| `dnd5e.postCreateMeasuredTemplate` |  | `adapter/areas/self-area.mjs`, `adapter/spells/storm.mjs`, `runtime/areas/placed-first.mjs`, `runtime/movement/space.mjs`, `ui/pointer.mjs` |
| `dnd5e.teleport` | oui | `runtime/movement/teleport.mjs` |

## Hooks écoutés, dans l'ordre d'appel

189 hooks, relevés par `api.routes()` sur le module chargé au niveau d'automatisation « full ». Un seul écouteur par hook
(`runtime/router.mjs`) appelle les inscrits dans cet ordre, qui est celui des `register…()` de `dnd5e-combat.mjs`. **MJ** : l'inscrit
ne s'exécute que chez le MJ actif. **stop** : il peut annuler le hook en rendant `false`.

### `canvasPan`

1. area heights: numbers shown or hidden by the zoom

### `canvasReady`

1. debug: scene
2. factions: table refreshed
3. stealth: detection not scheduled
4. dead movements stopped
5. vision: sources destroyed
6. regions: polygons not prepared
7. auras: recalculation requested
8. granted speed not synced _(MJ)_
9. effect origins not loaded
10. awaiting: hourglass not redrawn with the canvas
11. ethereal: view not updated
12. sneak: cones redrawn
13. area heights: labels redrawn

### `canvasTearDown`

1. use lifecycle: open uses not closed
2. mouse: reset
3. dynamic stack: not folded
4. vision: sources destroyed
5. success at a cost: not cleared
6. awaiting: hourglass not cleared with the canvas
7. timers: not cleared with the canvas
8. perception: hearing mark not drawn
9. perception: hearing mark not drawn
10. ethereal: gray filter removed
11. combat launch: frames kept across scenes
12. sneak: layer removed
13. area heights: layer removed

### `clientSettingChanged`

1. interface theme: follow Foundry's light / dark setting
2. imposed settings: a value written anyway goes aside
3. settings: values kept in memory

### `closeApplicationV2`

1. aim pile: the banner's line not refreshed

### `closeRollConfigurationDialog`

1. roll window closed: use not erased

### `combatRound`

1. piloted object: turn skipped (round)

### `combatStart`

1. stealth: detection not scheduled
2. piloted object: turn skipped (start)
3. mount: controlled mount initiative not set _(MJ)_
4. initiative event not announced _(MJ)_
5. budget: combat reset _(MJ)_
6. auras: recalculation requested
7. weapon mastery: Long Rest change not closed _(MJ)_
8. basic actions added _(MJ)_

### `combatTurn`

1. piloted object: turn skipped

### `combatTurnChange`

1. piloted object: turn not skipped _(MJ)_
2. summoned object: end of turn within range _(MJ)_
3. summoned object: start of turn within range _(MJ)_
4. Death Saving Throw not requested _(MJ)_
5. initiative event not announced _(MJ)_
6. defeated NPC: turn not skipped _(MJ)_
7. targets released at end of turn
8. start-of-turn activity offered
9. budget: turn reset _(MJ)_
10. "enemy's end of turn" window not opened _(MJ)_
11. creature's turn: triggers interrupted _(MJ)_
12. area: trigger interrupted _(MJ)_
13. area until the end of the next turn: not removed _(MJ)_
14. lingering terrain not removed _(MJ)_
15. cursed weapon: wrath not ended _(MJ)_
16. monster emanation _(MJ)_
17. regeneration at start of turn _(MJ)_
18. "creature starts its turn" window not opened _(MJ)_
19. turns in a row: note not removed _(MJ)_
20. legendary actions: wait not cleared (combatant removed)
21. legendary actions: wait not cleared (previous turn) _(MJ)_
22. turn ended in another creature's space: Prone not judged _(MJ)_
23. weapon mastery: mark not removed _(MJ)_
24. Heroic Warrior: inspiration not given _(MJ)_
25. feat turn start _(MJ)_
26. spell effect end not played _(MJ)_
27. effect end by distance at turn end: not judged _(MJ)_
28. study to escape: not offered _(MJ)_
29. Rage: end not evaluated _(MJ)_
30. swallow: turn not handled _(MJ)_
31. climbing: check not asked _(MJ)_
32. Ready: held spell not lost at turn start _(MJ)_
33. burning: start-of-turn fire damage not dealt _(MJ)_
34. improvised weapon: not removed at end of turn _(MJ)_
35. Blink: d6 not rolled _(MJ)_
36. flammable: not burnt out _(MJ)_
37. help: ends on the helper's turn _(MJ)_
38. Stealth Attack: cover not judged _(MJ)_
39. antimagic: cone not ended _(MJ)_
40. Compulsion: direction not played _(MJ)_
41. imposed command: not carried out _(MJ)_
42. control spells: turn behaviour not played _(MJ)_
43. involuntary change: not played _(MJ)_

### `controlToken`

1. path preview cleared
2. ethereal: view not updated
3. sneak: cones redrawn

### `createActiveEffect`

1. stealth: detection not scheduled
2. spell weapon: neighbours not told
3. summon: ends on Incapacitated _(MJ)_
4. summon: not removed with its dead caster _(MJ)_
5. follow: a follower that falls stops following
6. mount: fall on a condition not checked _(MJ)_
7. creatureDefeated not announced _(MJ)_
8. True Strike: attack not offered
9. cover preview: not refreshed after a cover status
10. hover: a neighbour's claim asked again
11. menu HUD column: not repainted
12. premium data: item not fixed when an effect is added _(MJ)_
13. "suffers a condition" window not opened _(MJ)_
14. lose one reaction: budget not reduced _(MJ)_
15. Dodge not ended (Incapacitated or Speed 0) _(MJ)_
16. Warding Bond: foreign damage sharing not disarmed _(MJ)_
17. vision: sources to rebuild
18. vision: declared senses to read again
19. area: carried effects not realigned with the area's reach _(MJ)_
20. area: not tied to its caster's mark _(MJ)_
21. area: carried effects not kept in step _(MJ)_
22. banishment: target not removed from the scene _(MJ)_
23. auras: recalculation requested
24. emanation on death _(MJ)_
25. regeneration: automatic Dead removed _(MJ)_
26. Quivering Palm: one creature at a time _(MJ)_
27. feat effect not synced _(MJ)_
28. effect that gives Hit Dice after a spell: the caster's modifier not kept _(MJ)_
29. "I frightened a creature" window not opened _(MJ)_
30. effect end when Incapacitated: not played _(MJ)_
31. features held by Rage not synced _(MJ)_
32. Rage: end on condition not evaluated _(MJ)_
33. swallow: effect not tracked _(MJ)_
34. grapple: does it still hold? _(MJ)_
35. grapple: grappler's mark _(MJ)_
36. grapple: only one creature at a time not enforced _(MJ)_
37. Prone: crawl mode not set or not removed _(MJ)_
38. climbing: fall not triggered _(MJ)_
39. fall: not triggered automatically _(MJ)_
40. burning: flammable zone not ignited on catching fire _(MJ)_
41. effect origins not loaded
42. chosen origin of an effect: not asked _(MJ)_
43. Exhaustion: level not raised by an item effect _(MJ)_
44. Blink: permanent Ethereal not removed _(MJ)_
45. Levitate: not lifted _(MJ)_
46. flying spell: not taken off _(MJ)_
47. passive perception _(MJ)_
48. hearing: ranges to read again
49. enchanted weapon: light not updated _(MJ)_
50. invisibility: not suspended _(MJ)_
51. Wild Shape: end if Incapacitated _(MJ)_
52. floating texts: effect
53. perception: Devil's Sight or blind hearing not granted after an update
54. perception: hearing mark not drawn
55. perception: display not refreshed
56. ethereal: view not updated
57. ethereal: movement action not switched _(MJ)_
58. sneak: cones redrawn

### `createActor`

1. translation on creation: creature left in the original language _(MJ)_
2. premium data: creature items not fixed on creation _(MJ)_
3. basic actions added _(MJ)_

### `createAmbientLight`

1. stealth: detection not scheduled
2. vision: sources to rebuild
3. perception: Devil's Sight or blind hearing not granted after an update

### `createAmbientSound`

1. perception: Devil's Sight or blind hearing not granted after an update

### `createChatMessage`

1. resolution interrupted _(MJ)_
2. concentration: processing interrupted _(MJ)_
3. pool: recharge not written _(MJ)_
4. targets released
5. Flurry of Blows: targeting not opened
6. budget: spending not recorded _(MJ)_
7. Dispel Magic: nothing dispelled _(MJ)_
8. trace or mark not handled _(MJ)_
9. manual roll mode: GM not told _(MJ)_
10. caster effects not placed _(MJ)_
11. granted activity not given _(MJ)_
12. backfire: explosion chance not rolled _(MJ)_
13. spent enchantment not removed _(MJ)_
14. weapon mastery: mark not used up _(MJ)_
15. maneuver: Bait and Switch or Commander's Strike not played _(MJ)_
16. Heroic Inspiration not given by the activity _(MJ)_
17. Heroic Inspiration not offered on Initiative _(MJ)_
18. Initiative d20 not rerolled _(MJ)_
19. after casting one's own spell: nothing offered _(MJ)_
20. cast option: uses, effects or mark not applied _(MJ)_
21. after the use of an item: nothing offered _(MJ)_
22. effect end when the caster targets another creature: not judged _(MJ)_
23. Rage: upkeep not recorded _(MJ)_
24. swallow / engulf: action not tracked _(MJ)_
25. GM queue: not refreshed (new message)
26. fall damage not applied _(MJ)_
27. Ready: "attacks / casts a spell" trigger not checked _(MJ)_
28. effect ending on the caster's action not removed _(MJ)_
29. help _(MJ)_
30. group roll: result not processed
31. group roll: Luck Point not given back _(MJ)_
32. tether: not recorded _(MJ)_
33. single card: roll not folded
34. GM alert: not posted _(MJ)_
35. HP cost: not paid _(MJ)_
36. GM alert: banner not shown
37. chat log purge _(MJ)_
38. visual feedback: effect ending
39. group roll: tracker not opened

### `createCombat`

1. combat launch: window not following the tracker

### `createCombatant`

1. menu HUD column: not repainted
2. feat effect not synced _(MJ)_
3. Family First not offered _(MJ)_
4. basic actions added _(MJ)_
5. combat launch: window not following the tracker

### `createDrawing`

1. perception: Devil's Sight or blind hearing not granted after an update

### `createItem`

1. hover: a neighbour's claim asked again
2. translation on creation: item left in the original language _(MJ)_
3. premium data: item not fixed on creation _(MJ)_
4. vision: declared senses to read again
5. auras: recalculation requested
6. Elemental Adept: type not asked _(MJ)_
7. feat effect not synced _(MJ)_
8. features held by Rage not synced _(MJ)_
9. armor training: shield AC not updated _(MJ)_
10. granted speed not synced _(MJ)_
11. hearing: ranges to read again
12. perception: Devil's Sight or blind hearing not granted after an update
13. perception: hearing mark not drawn

### `createNote`

1. perception: Devil's Sight or blind hearing not granted after an update

### `createRegion`

1. area resolution interrupted _(MJ)_
2. regions: polygons not prepared
3. area: duration not recorded _(MJ)_
4. area: carried effects not applied _(MJ)_
5. area: difficult terrain not applied _(MJ)_
6. area until the end of the next turn: turn not recorded _(MJ)_
7. area: walls not raised _(MJ)_
8. wall: burning side not chosen _(MJ)_
9. zone light not placed _(MJ)_
10. vision: sources to rebuild
11. antimagic: region behavior not added _(MJ)_
12. perception: Devil's Sight or blind hearing not granted after an update
13. perception: display not refreshed
14. wall: ring side not asked
15. area heights: labels redrawn

### `createSequencerEffect`

1. animations: start (Sequencer)

### `createSetting`

1. settings: values kept in memory

### `createTile`

1. perception: Devil's Sight or blind hearing not granted after an update

### `createToken`

1. summon: creature not attached _(MJ)_
2. piloted object: command on cast _(MJ)_
3. premium data: token items not fixed on creation _(MJ)_
4. summon: duration not recorded _(MJ)_
5. summon: previous one not replaced _(MJ)_
6. area: carried effects not kept in step _(MJ)_
7. auras: recalculation requested
8. feat effect not synced _(MJ)_
9. basic actions added _(MJ)_
10. familiar: pocket not emptied _(MJ)_
11. effect origins not loaded
12. light object not handled _(MJ)_
13. summoned object: placed out of range _(MJ)_
14. perception: Devil's Sight or blind hearing not granted after an update
15. sneak: cones redrawn

### `createWall`

1. vision: sources to rebuild
2. perception: Devil's Sight or blind hearing not granted after an update

### `deleteActiveEffect`

1. stealth: detection not scheduled
2. stealth: detection not scheduled
3. concentration: areas not removed _(MJ)_
4. spell weapon: neighbours not told
5. spell weapon: favorite not removed _(MJ)_
6. spell weapon: object put away not brought back _(MJ)_
7. creatureDefeated: return not noted _(MJ)_
8. cover preview: not refreshed after a cover status
9. hover: a neighbour's claim asked again
10. menu HUD column: not repainted
11. Dodge not ended (Incapacitated or Speed 0) _(MJ)_
12. vision: sources to rebuild
13. vision: declared senses to read again
14. area: not removed with its caster's mark _(MJ)_
15. area: carried effects not kept in step _(MJ)_
16. banishment: target not returned _(MJ)_
17. Polymorph: true form not taken back _(MJ)_
18. granted activity not removed _(MJ)_
19. auras: recalculation requested
20. feat effect not synced _(MJ)_
21. effect end: next effect not applied _(MJ)_
22. effect end with another effect: not played _(MJ)_
23. features held by Rage not synced _(MJ)_
24. swallow: the swallowed creature doesn't leave _(MJ)_
25. grapple: does it still hold? _(MJ)_
26. grapple: grappler's mark _(MJ)_
27. Prone: crawl mode not set or not removed _(MJ)_
28. climbing: fall not triggered _(MJ)_
29. fall: not triggered automatically _(MJ)_
30. Ready: broken concentration not noted _(MJ)_
31. temporary Exhaustion not taken back _(MJ)_
32. Levitate: not brought down _(MJ)_
33. flying spell: not brought down _(MJ)_
34. passive perception _(MJ)_
35. hearing: ranges to read again
36. enchanted weapon: light not updated _(MJ)_
37. invisibility: not restored _(MJ)_
38. light source: remaining time not kept _(MJ)_
39. tether: not forgotten _(MJ)_
40. floating texts: effect
41. perception: Devil's Sight or blind hearing not granted after an update
42. perception: hearing mark not drawn
43. perception: display not refreshed
44. ethereal: view not updated
45. ethereal: movement action not switched _(MJ)_
46. sneak: cones redrawn

### `deleteAmbientLight`

1. stealth: detection not scheduled
2. vision: sources to rebuild
3. perception: Devil's Sight or blind hearing not granted after an update

### `deleteAmbientSound`

1. perception: Devil's Sight or blind hearing not granted after an update

### `deleteChatMessage`

1. budget: spending refunded on cancel _(MJ)_
2. use given up: trace not removed _(MJ)_
3. GM queue: not refreshed (message deleted)
4. group roll: cancellation not announced
5. single card: dice blocks kept
6. visual feedback: forget
7. group roll: tracker not refreshed

### `deleteCombat`

1. stealth: detection not scheduled
2. deleteCombat
3. combatEnded not announced _(MJ)_
4. menu HUD column: not repainted
5. vision: declared senses to read again
6. turn statuses not synchronized _(MJ)_
7. lingering terrain not removed with the combat _(MJ)_
8. auras: recalculation requested
9. turns in a row: note not removed (combat ended) _(MJ)_
10. legendary actions: wait not cleared (combat ended)
11. critical marks not removed _(MJ)_
12. feat effect not synced _(MJ)_
13. base actions: not taken back at the end of the combat _(MJ)_
14. improvised weapon: not removed with the combat _(MJ)_
15. flammable: fire not put out with the combat _(MJ)_
16. help: end of combat _(MJ)_
17. combat launch: music not restored _(MJ)_
18. combat launch: window not following the tracker
19. sneak: cones redrawn

### `deleteCombatant`

1. combatant deleted: still waited for
2. menu HUD column: not repainted
3. turn statuses not synchronized _(MJ)_
4. turns in a row: note not removed (combatant removed) _(MJ)_
5. base actions: not taken back from a token taken out of the combat _(MJ)_
6. combat launch: window not following the tracker

### `deleteDrawing`

1. perception: Devil's Sight or blind hearing not granted after an update

### `deleteItem`

1. hover: a neighbour's claim asked again
2. effect left by a removed item not applied _(MJ)_
3. vision: declared senses to read again
4. auras: recalculation requested
5. feat effect not synced _(MJ)_
6. features held by Rage not synced _(MJ)_
7. armor training: shield AC not updated _(MJ)_
8. granted speed not synced _(MJ)_
9. hearing: ranges to read again
10. light source: not extinguished _(MJ)_
11. perception: Devil's Sight or blind hearing not granted after an update
12. perception: hearing mark not drawn

### `deleteNote`

1. perception: Devil's Sight or blind hearing not granted after an update

### `deleteRegion`

1. area: ended without its activity (zoneEnd) _(MJ)_
2. area: bound effects not removed _(MJ)_
3. area: its caster's mark not removed _(MJ)_
4. area: carried effects not kept in step _(MJ)_
5. area: walls not removed _(MJ)_
6. wall: burning side not removed _(MJ)_
7. Reverse Gravity: fall not applied _(MJ)_
8. ground item: tile not removed _(MJ)_
9. flammable: light or held creatures left behind _(MJ)_
10. zone light not extinguished _(MJ)_
11. vision: sources to rebuild
12. perception: Devil's Sight or blind hearing not granted after an update
13. perception: display not refreshed
14. area heights: labels redrawn

### `deleteSetting`

1. settings: values kept in memory
2. settings window: onChange of a removed setting value

### `deleteTile`

1. perception: Devil's Sight or blind hearing not granted after an update

### `deleteToken`

1. piloted object: spell not ended _(MJ)_
2. follow: the leader is gone
3. mount: bond not cleared _(MJ)_
4. creatureDefeated: removed token not forgotten _(MJ)_
5. dynamic stack: not folded
6. area: carried effects not kept in step _(MJ)_
7. auras: recalculation requested
8. grapple: does it still hold? _(MJ)_
9. summoned object: caster on another scene, not told _(MJ)_
10. summoned object: caster gone, not removed _(MJ)_
11. perception: Devil's Sight or blind hearing not granted after an update
12. sneak: cones redrawn

### `deleteWall`

1. dynamic stack: not folded
2. vision: sources to rebuild
3. perception: Devil's Sight or blind hearing not granted after an update

### `destroyToken`

1. perception: hearing mark not drawn
2. ethereal: kept light forgotten

### `diceSoNiceRollStart`

1. search: 3D dice not hidden from a player

### `dnd5e-combat.awaiting`

1. GM queue: not refreshed (awaiting)
2. awaiting: hourglass not drawn

### `dnd5e-combat.awaitingSettings`

1. awaiting: hourglass not refreshed after a setting change

### `dnd5e-combat.conesChanged`

1. sneak: cones redrawn

### `dnd5e-combat.debugProbe`

1. debug: probe (deliberate failure)

### `dnd5e-combat.etherealPlane`

1. ethereal: view not updated

### `dnd5e-combat.factionsChanged`

1. area: carried effects not realigned with the factions _(MJ)_
2. auras: recalculation requested
3. factions: window refresh

### `dnd5e-combat.gmQueue`

1. GM queue: panel not refreshed

### `dnd5e-combat.localPrompts`

1. GM queue: not refreshed (windows of this client)

### `dnd5e-combat.masteryRest`

1. weapon mastery window not opened after a Long Rest

### `dnd5e-combat.notice`

1. visual feedback: engine notice

### `dnd5e-combat.playerWaits`

1. GM queue: not refreshed (waits)

### `dnd5e-combat.refreshAuras`

1. auras: recalculation requested

### `dnd5e-combat.resolution`

1. debug: resolution
2. factions: grudge not recorded _(MJ)_
3. summoned object: damage cap not counted _(MJ)_
4. Dissonant Whispers: flight not played _(MJ)_
5. Polymorph: target not transformed _(MJ)_
6. burst: explosion not played _(MJ)_
7. coatings: enchantment spent by a hit _(MJ)_
8. felled enemy: blessing not played _(MJ)_
9. weapon feeding its wielder: temporary Hit Points not given _(MJ)_
10. backfire: explosion chance not rolled _(MJ)_
11. spent enchantment not removed _(MJ)_
12. emanation: immunity after saving throw _(MJ)_
13. Boon of Terror: flight not played _(MJ)_
14. legendary actions: resolution not followed
15. drain on save or on hit: effect not applied _(MJ)_
16. curse: early end not offered _(MJ)_
17. weapon mastery not played _(MJ)_
18. Cunning Strikes not played _(MJ)_
19. Superior Hunter's Prey: extra damage not offered _(MJ)_
20. critical mark not placed _(MJ)_
21. Potent Spellcasting: Temporary Hit Points not offered _(MJ)_
22. Quivering Palm: vibrations not ended _(MJ)_
23. Monk: Stunning Strike or Open Hand Technique not offered _(MJ)_
24. smite: saving throw not played _(MJ)_
25. hit follow-up not offered _(MJ)_
26. maneuver: promised die not cleared _(MJ)_
27. Wails from the Grave not offered _(MJ)_
28. failed save against my spell: feature not used _(MJ)_
29. ammunition rule not played _(MJ)_
30. attack enchantment not removed _(MJ)_
31. concentration end when nobody is affected: not played _(MJ)_
32. Brutal Strike: effects not applied _(MJ)_
33. swallow: the frog doesn't spit out _(MJ)_
34. effect ending on damage dealt not removed _(MJ)_
35. Skulker: hiding not kept _(MJ)_
36. imposed command: effect not placed _(MJ)_
37. control spells: dropped items not handled _(MJ)_

### `dnd5e-combat.sneak`

1. stealth: detection not scheduled
2. sneak: cones redrawn

### `dnd5e-combat.successAtCostCandidate`

1. success at a cost: GM pill

### `dnd5e-combat.targeting`

1. aim pile: not refreshed

### `dnd5e-combat.theater`

1. theatre of the mind: path preview cleared

### `dnd5e-combat.themeChanged`

1. timers: the theme's accent

### `dnd5e-combat.tokenMenu`

1. base actions: token menu entry

### `dnd5e-combat.usage`

1. use lock: not given back after a use given up (#418)
2. legendary actions: use not followed

### `dnd5e-combat.useIssues`

1. Dodge taken while Incapacitated or at Speed 0: not refused

### `dnd5e-combat.withoutDasList`

1. without DAS mark: open sheets not refreshed

### `dnd5e.applyDamage`

1. pool: spending not written
2. 0 HP: death or failure not applied
3. regeneration: stop not recorded
4. trait answering a damage type: effect not applied
5. drain: Hit Point maximum not reduced
6. bite: empowerment not offered
7. life steal: HP not regained
8. rise: damage not recorded
9. effect end on magical healing: not played
10. swallow: damage from inside not counted _(MJ)_
11. oil: not ignited
12. flammable: not ignited by fire damage

### `dnd5e.calculateDamage`

1. damage taken: parts not noted
2. regeneration: damage types not read
3. Undead Fortitude: damage types not read
4. trait answering a damage type: types not read
5. drain: drained portion not read
6. bite: amount not read
7. life steal: amount not read
8. oil: fire damage not noted
9. flammable: fire damage not noted
10. floating texts: damage by type

### `dnd5e.createMeasuredTemplate`

1. ranged area: within range, clear path _(stop)_
2. area: elevation slice not set _(stop)_
3. area placed first: place not kept _(stop)_

### `dnd5e.createScrollFromSpell`

1. scroll: contained spell

### `dnd5e.damageActor`

1. coven: HP not shared _(MJ)_
2. damage taken: bearer's effects not handled _(MJ)_
3. cursed weapon: wrath save not rolled _(MJ)_
4. floating texts: hit points

### `dnd5e.determineOccupiedGridSpaceBlocking`

1. space sharing: passage refused
2. objects: never block

### `dnd5e.determineOccupiedGridSpaceDifficult`

1. objects: no difficult terrain
2. the dead: no difficult terrain

### `dnd5e.getItemContextOptions`

1. light source: no menu entry
2. standing mastery: no menu entry
3. correction / without DAS: no menu entry
4. without DAS list: no menu entry

### `dnd5e.healActor`

1. coven: healing not shared _(MJ)_
2. floating texts: hit points

### `dnd5e.postActivityConsumption`

1. former concentration: not kept
2. HP cost: paid before the use is applied

### `dnd5e.postAttackRollConfiguration`

1. attack roll range _(stop)_
2. effect end on a two-handed attack: not played

### `dnd5e.postBuildDamageRollConfig`

1. once per cast: rule bonus not limited

### `dnd5e.postConcentrationRollConfiguration`

1. Mage Slayer: answered window not forgotten

### `dnd5e.postDamageRollConfiguration`

1. critical hit: extra dice apart for the critical targets (#269) _(stop)_
2. once per cast: bonus not marked _(stop)_
3. Elemental Adept: 1s not counted as 2s _(stop)_

### `dnd5e.postDeathSaveRollConfiguration`

1. Death Saving Throw: one per turn _(stop)_

### `dnd5e.postRollConfiguration`

1. Lucky chosen in the roll window: Luck Point not spent
2. group roll: dice leaving not seen

### `dnd5e.postSummon`

1. summon: the caster's players not made owners
2. summon effects not moved to the caster
3. summoned creature: feature not applied on arrival

### `dnd5e.postUseActivity`

1. debug: use
2. pool: creation not offered
3. shape change not played _(MJ)_
4. last stand: effects not removed _(MJ)_
5. straight-line dash: movement
6. command: companion not commanded
7. use lifecycle: end not published
8. teleportation: targeting not opened
9. metamagic not held
10. free cast not held
11. healing potion: maximum healing not noted
12. use lock: not given back after the card (#418)
13. summon command not recorded
14. "once per turn" limit not recorded
15. legendary action not spent
16. summon on targets: neighbour summons
17. contest not played
18. self area: automatic placement
19. area placed first: regions not created
20. former concentration: the card not seen
21. summon given up: use not erased
22. coating: weapon not coated
23. turns in a row: number not rolled
24. damage by count: number not noted
25. use mark: effect not put
26. Boon of Spell Recall
27. Use Magic Device: charges
28. maneuver: promised die or AC not applied
29. Exhaustion not lowered on use
30. spell ended by a special function: not ended
31. typed Resistance used by hand: not asked
32. escape
33. jump: Step of the Wind doubling not noted
34. Ready: readied action not chosen
35. improvised weapon: not requested
36. effect ending on spell or damage not removed
37. potion: conditions not removed
38. healer's kit: stabilization
39. hide
40. search
41. light object: the caster does not shed light
42. caster light: not lit
43. light source: not lit
44. Wild Shape: transformation not done
45. enchantment: weapon not enchanted
46. HP cost: a use whose end nobody tells is not followed
47. summon permissions / data: caster not told
48. ethereal: Ethereal Jaunt / Stride not applied
49. Arcane Vigor: Hit Point Dice not spent
50. restoration: condition not removed
51. tinderbox: nothing lit

### `dnd5e.preActivityConsumption`

1. Exhaustion consumption not left out _(stop)_
2. spell without Concentration at a higher level _(stop)_

### `dnd5e.preApplyDamage`

1. pool: damage not absorbed
2. 0 HP: failures not counted
3. damage taken: source not recorded
4. healing blocked
5. floating texts: damage by type

### `dnd5e.preApplyEnchantment`

1. pact weapon: enchantment not rewritten
2. self enchantment: profile not switched on _(stop)_

### `dnd5e.preBeginConcentrating`

1. without DAS: concentration not marked

### `dnd5e.preCalculateDamage`

1. damage absorption
2. Boon of Bountiful Health: Temporary Hit Points raised _(stop)_

### `dnd5e.preCombatRecovery`

1. initiative event: no combat recovery _(stop)_

### `dnd5e.preConfigureInitiative`

1. Frightened: disadvantage on Initiative
2. Family First Advantage not applied
3. surprise: initiative Disadvantage
4. hidden: initiative Advantage

### `dnd5e.preCreateMeasuredTemplate`

1. straight-line dash: no area _(stop)_
2. cone or line: targeting around the caster (map) _(stop)_
3. self area: automatic placement (canvas) _(stop)_
4. area placed first: placement not noted
5. aim label: dnd5e's placement

### `dnd5e.preDisplayCardV2`

1. antimagic: forcing from the sheet not offered _(stop)_
2. weapon mastery window not opened _(stop)_

### `dnd5e.preEndConcentration`

1. former concentration: ended too early _(stop)_

### `dnd5e.preRollAbilityCheckV2`

1. inline check: check link _(stop)_
2. declared Disadvantage on ability checks
3. Frightened: disadvantage on checks
4. Indomitable Might _(stop)_
5. armor training: ability check Disadvantage

### `dnd5e.preRollAttackV2`

1. attack roll without dialog _(stop)_
2. Pole Strike: the weapon's ability, bonus and mastery not used _(stop)_
3. attack mode preselected _(stop)_
4. ammunition chosen _(stop)_
5. condition advantage and disadvantage _(stop)_
6. advantage and disadvantage given per target _(stop)_
7. standing mastery not applied _(stop)_
8. Martial Arts: Dexterity with a Monk weapon (attack) _(stop)_
9. weapon ability: the offered ability not used _(stop)_

### `dnd5e.preRollConcentrationV2`

1. Mage Slayer: concentration _(stop)_

### `dnd5e.preRollDamageV2`

1. healing dice at their maximum _(stop)_
2. damage and healing without dialog _(stop)_
3. healing potion: dice not at their maximum _(stop)_
4. Pole Strike: the weapon's bonus not added to the damage _(stop)_
5. critical hit: noted on the damage card _(stop)_
6. riposte: superiority die _(stop)_
7. trigger bonus damage _(stop)_
8. once per cast: damage roll not tied to its cast _(stop)_
9. damage: dice multiplied (area), type chosen _(stop)_
10. storm: extra die not added _(stop)_
11. coating: poison damage not added _(stop)_
12. damage by count: formula not set _(stop)_
13. Cleave: modifier _(stop)_
14. Sneak Attack _(stop)_
15. Fighter fighting styles _(stop)_
16. origin feats (damage) _(stop)_
17. Martial Arts: Dexterity with a Monk weapon (damage) _(stop)_
18. smite _(stop)_
19. maneuver: promised die _(stop)_
20. weapon damage not added to the shot _(stop)_
21. Toll the Dead: target's dice _(stop)_
22. off hand: Two-Weapon Fighting _(stop)_

### `dnd5e.preRollDeathSaveV2`

1. Death Saving Throw: one per turn _(stop)_
2. Survivor: death saves _(stop)_

### `dnd5e.preRollHitDieV2`

1. Boon of Bountiful Health: Hit Die at its maximum _(stop)_

### `dnd5e.preRollSavingThrowV2`

1. inline check: save link _(stop)_
2. declared Disadvantage on saving throws
3. Indomitable Might _(stop)_
4. armor training: saving throw Disadvantage
5. effects present at the start of a saving throw not read

### `dnd5e.preRollSkillV2`

1. inline check: skill link _(stop)_

### `dnd5e.preRollToolCheckV2`

1. inline check: tool link _(stop)_

### `dnd5e.preRollV2`

1. group roll: forced mode not applied

### `dnd5e.preSummon`

1. summon on targets: handed to a neighbouring module _(stop)_
2. summon by challenge rating: its choice not followed

### `dnd5e.preSummonToken`

1. without DAS: summon not marked
2. summon: a former cast's marks kept
3. summon: its item not kept
4. summon: not marked as having no body
5. summon: not placed in flight

### `dnd5e.preTeleport`

1. teleportation: planning held back at walls

### `dnd5e.preUseActivity`

1. without DAS: usage not marked
2. correction: quiet zone not marked
3. use lifecycle: begin not published
4. recast of a lasting spell _(stop)_
5. Polymorph: form asked again _(stop)_
6. teleportation: aim before the jump not set aside
7. targeting: target expected _(stop)_
8. projectiles: one per target, the rest chained _(stop)_
9. use without dialog _(stop)_
10. area placed first: use not suspended _(stop)_
11. metamagic: spell not modified _(stop)_
12. at-will spell: slot not lifted _(stop)_
13. free cast: spell not modified _(stop)_
14. cast option: spell not modified _(stop)_
15. healing potion: Bonus Action or action not chosen _(stop)_
16. worn form lock: attempt not punished
17. Pole Strike: weapon not chosen _(stop)_
18. hitInstead: damage or sibling activity not chosen _(stop)_
19. use lock: second use not held (#418) _(stop)_
20. use legality _(stop)_
21. gates: Sanctuary, Counterspell, pre-attack reactions, Portent _(stop)_
22. summon on targets: neighbours asked
23. Ritual: cast without a spell slot _(stop)_
24. self area: without the "Place Template" box _(stop)_
25. Sneak Attack: item activity not redirected _(stop)_
26. Use Magic Device: charges not noted _(stop)_
27. chosen Resistance not asked _(stop)_
28. Reckless Attack: prompt _(stop)_
29. swallow: Bite not refused _(stop)_
30. potion: concentration not removed
31. ground item: area placed on use, copy kept
32. light object: placed on cast _(stop)_
33. light source: dnd5e consumption not skipped

### `dnd5e.preUseLinkedSpell`

1. potion: casting not noted

### `dnd5e.renderChatMessage`

1. single card: render
2. verdict on the chat card
3. chat log follows: card drawn
4. group roll: card
5. success at a cost: card
6. correction: undo button not shown
7. without DAS mark: use card not marked

### `dnd5e.restCompleted`

1. summon: not dismissed at a Long Rest
2. Portent not rolled on Long Rest
3. Arcane Recovery not offered
4. uses not regained on a Short Rest
5. effect not faded on a Long Rest
6. weapon mastery: Long Rest change not offered

### `dnd5e.revertOriginalForm`

1. Polymorph: return not noted

### `dnd5e.rollAbilityCheck`

1. paid Advantage: use not spent
2. empowerment not consumed
3. Heroic Inspiration not offered on a check
4. check die not offered
5. natural 1: check not read

### `dnd5e.rollAttack`

1. former concentration: not ended at the attack roll
2. attack rolled: use not noted as applied
3. empowerment not consumed
4. natural 1: attack not read

### `dnd5e.rollAttackV2`

1. riposte: die not dropped after a miss
2. vanishing weapon spent by a throw
3. effect ending on attack roll not removed
4. hide: ends on attack roll

### `dnd5e.rollDamage`

1. former concentration: not ended at the damage roll
2. damage rolled: use not noted as applied

### `dnd5e.rollDeathSave`

1. natural 1: death saving throw not read

### `dnd5e.rollDeathSaveV2`

1. Death Saving Throw: Stable or Dead not applied _(stop)_

### `dnd5e.rollSavingThrow`

1. natural 1: saving throw not read
2. effect ending on saving throw not removed

### `dnd5e.rollSkill`

1. paid Advantage: use not spent
2. empowerment not consumed
3. Heroic Inspiration not offered on a check
4. check die not offered
5. natural 1: check not read

### `dnd5e.rollToolCheck`

1. paid Advantage: use not spent
2. empowerment not consumed
3. Heroic Inspiration not offered on a check
4. check die not offered
5. natural 1: check not read

### `dnd5e.summonToken`

1. summon: another token's marks kept
2. familiar: vision not enabled
3. light object: color not applied

### `dnd5e.teleport`

1. teleport: destination _(stop)_

### `dnd5e.transformActorV2`

1. premium data: reaches of a form not fixed

### `dropCanvasData`

1. factions: token drop _(stop)_

### `endedSequencerEffect`

1. animations: end (Sequencer)

### `getSceneControlButtons`

1. theatre of the mind: tool
2. climbing switch: tool
3. group roll: tool
4. GM queue: tool
5. combat launch: tool
6. factions: tool

### `getUserContextOptions`

1. connection test: player list menu entry missing

### `hoverToken`

1. perception: hearing mark not drawn

### `i18nInit`

1. statuses: dnd5e's list is built

### `initializePointVisionSourceShaders`

1. perception: colour core of a shorter Truesight not drawn

### `initializeVisionSources`

1. perception: Devil's Sight or blind hearing not granted
2. perception: hearing mark not drawn

### `moveToken`

1. piloted object: command not paid _(MJ)_
2. summoned object: arriving within range _(MJ)_
3. Gust of Wind: extra cost not counted _(MJ)_
4. follow: the leader's path
5. mount: rider and mount don't move together _(MJ)_
6. willing move of an effect's bearer not handled _(MJ)_
7. area: bound effects not removed _(MJ)_
8. area: trigger interrupted _(MJ)_
9. area: carried effects not realigned _(MJ)_
10. area: carried effects not kept in step _(MJ)_
11. teleport passengers: the place left not kept _(MJ)_
12. auras: recalculation requested
13. effect end by distance: not judged _(MJ)_
14. swallow: the swallowed creatures don't follow _(MJ)_
15. grapple: the victim follows the grappler _(MJ)_
16. summoned object: range not checked _(MJ)_
17. tether: break not judged _(MJ)_

### `pauseGame`

1. pause: walks stopped
2. menu HUD column: not repainted
3. combat launch: pause message not shown

### `preCreateActiveEffect`

1. climbing switch: Falling status _(stop)_
2. status icon always visible
3. dead creatures' skull
4. area: carried effect not checked against whom the area spares _(stop)_
5. spell effect end not recorded _(stop)_
6. weapon ability: enchantment not rewritten
7. flying spell: not noted on its effect
8. potion: effect not completed
9. invisibility: not suspended
10. light effect not completed
11. effect: stale start not reset
12. effect: consumable origin not kept
13. effect: end on rest or next turn not applied
14. antimagic: applied effect not marked magical
15. size: change not added
16. Flying condition: Fly Speed not added

### `preCreateCombatant`

1. combat: an object is not a combatant _(stop)_
2. combat launch: Hidden creature not masked in the tracker

### `preCreateItem`

1. content: flags on creation _(stop)_
2. potion: cast spell not marked
3. antimagic: item effects not marked magical
4. Flying condition: Fly Speed not added to an item's effect

### `preCreateMeasuredTemplate`

1. without DAS: template not marked

### `preCreateRegion`

1. without DAS: region not marked
2. area: visibility setting not applied

### `preCreateToken`

1. factions: disposition from faction

### `preDeleteCombatant`

1. combatant being deleted: not noted

### `preDeleteToken`

1. token being deleted: its combatant not noted

### `preMoveToken`

1. hidden: half speed
2. movement: mode elevation _(stop)_
3. movement: cap and opportunity attacks _(stop)_
4. ceiling: staying under it _(stop)_

### `preRenderApplicationV2`

1. interface theme: classes of a themed window

### `preUpdateActiveEffect`

1. status icon always visible
2. worn form lock: form effect not refused _(stop)_
3. True Strike: enchantment expired too early _(stop)_
4. item effect template: expired by V14 _(stop)_
5. Flying condition: Fly Speed not added to an edited effect

### `preUpdateActor`

1. weapon mastery choice not checked _(stop)_
2. Exhaustion lock not applied _(stop)_

### `preUpdateCombat`

1. turns in a row: tracker not held _(stop)_
2. legendary actions: turn not held _(stop)_

### `preUpdateCombatant`

1. first Initiative not recorded

### `preUpdateItem`

1. content: flags on update _(stop)_

### `preUpdateRegion`

1. storm: cloud made visible

### `preUpdateToken`

1. movement mode: elevation _(stop)_

### `preUpdateWall`

1. door out of reach _(stop)_

### `ready`

1. welcome screen
2. debug: relay
3. interface theme: first paint
4. automation level: defaults by level (late settings)
5. imposed settings: retired settings moved to the automatic roll table
6. imposed settings: applied on this client
7. theatre of the mind: reminder
8. content: audit
9. scroll: spell index
10. factions: table refreshed
11. status icons: existing effects _(MJ)_
12. resuming pending resolutions _(MJ)_
13. DDB Importer: Arcane Ward automation not turned off _(MJ)_
14. movement modes: Better Levels setting
15. mount: riders of an older world not drawn above their mounts _(MJ)_
16. mouse: listeners not attached
17. aim pile: listeners not attached
18. dynamic stack: listener not attached
19. dynamic stack: objects' listeners not attached
20. actor menu: former Shift box not carried over
21. real-time clock: not started
22. vision: API check
23. space: API check
24. weapon index not read
25. Sneak Attack default for existing worlds _(MJ)_
26. Elemental Adept: type not asked _(MJ)_
27. feat effect not synced _(MJ)_
28. basic actions added _(MJ)_
29. awaiting: not synchronised
30. familiar: vision not enabled _(MJ)_
31. climbing: out-of-combat checks
32. armor training: shield AC not updated _(MJ)_
33. granted speed not synced _(MJ)_
34. group roll: Luck Point not given back _(MJ)_
35. combat launch: pause message not shown
36. combat launch: pending launch not cleared
37. single card
38. light chat log
39. chat log follows
40. summon permissions: GM alert
41. chat log purge on load _(MJ)_
42. floating texts: system texts muted
43. debug report: errors raised during loading not shown
44. settings window: late settings taken from Foundry's list

### `refreshToken`

1. perception: hearing mark not drawn
2. ethereal: ghost not drawn
3. combat launch: frame not following its token
4. sneak: cones redrawn

### `renderActivityChoiceDialog`

1. activity choice answered

### `renderBaseActorSheet`

1. without DAS mark: sheet rows not marked
2. automation badges
3. spell weapon: favorite icon
4. weapon mastery badges

### `renderChatLog`

1. chat log follows: log drawn

### `renderCombatTracker`

1. budget in the tracker

### `renderCompendiumBrowser`

1. summon by challenge rating: its browser not seen

### `renderD20RollConfigurationDialog`

1. Lucky not offered in the roll window

### `renderItemSheet5e`

1. without DAS mark: item sheet not marked

### `renderSceneConfig`

1. scene configuration: global illumination bright light

### `renderSceneControls`

1. GM queue: count on the tool

### `renderSettings`

1. debug report: sidebar badge not updated
2. settings window: DAS button not added to the sidebar

### `renderSkillToolRollConfigurationDialog`

1. check aids not offered

### `renderTokenHUD`

1. token HUD: combat button on an object
2. factions: token HUD

### `renderWallConfig`

1. door lock: wall configuration section
2. wall grate: wall configuration section

### `setup`

1. debug: neighbours
2. automation level: defaults by level
3. theatre of the mind: state not read
4. climbing switch: state not read
5. content: other modules' tables
6. perception: detection modes not installed
7. ethereal switch: state not read
8. settings window: settings taken from Foundry's list

### `sightRefresh`

1. perception: Devil's Sight or blind hearing not granted again
2. perception: hearing mark not drawn
3. sneak: cones redrawn
4. area heights: labels redrawn

### `stopToken`

1. area: trigger interrupted _(MJ)_

### `targetToken`

1. hold on the last action's targets not forgotten
2. menu HUD column: not repainted

### `updateActiveEffect`

1. concentration disabled: not ended _(MJ)_
2. spell weapon: expired trace not removed _(MJ)_
3. summon: ends on Incapacitated _(MJ)_
4. follow: a follower that falls stops following
5. hover: a neighbour's claim asked again
6. menu HUD column: not repainted
7. Dodge not ended (Incapacitated or Speed 0) _(MJ)_
8. Warding Bond: foreign damage sharing not disarmed _(MJ)_
9. vision: sources to rebuild
10. vision: declared senses to read again
11. feat effect not synced _(MJ)_
12. features held by Rage not synced _(MJ)_
13. grapple: does it still hold? _(MJ)_
14. grapple: grappler's mark _(MJ)_
15. Prone: crawl mode not set or not removed _(MJ)_
16. climbing: fall not triggered _(MJ)_
17. fall: not triggered automatically _(MJ)_
18. flying spell: effect switched on or off, token not followed _(MJ)_
19. hearing: ranges to read again
20. enchanted weapon: light not updated _(MJ)_
21. invisibility: not restored _(MJ)_
22. light source: not burnt out _(MJ)_
23. floating texts: effect
24. perception: Devil's Sight or blind hearing not granted after an update
25. perception: hearing mark not drawn
26. perception: display not refreshed
27. ethereal: view not updated
28. ethereal: movement action not switched _(MJ)_
29. sneak: cones redrawn

### `updateActor`

1. prototype token: another token's marks kept
2. piloted object: spell ends at 0 HP _(MJ)_
3. Dead / Unconscious / Stable not applied or not removed _(MJ)_
4. second phase not played _(MJ)_
5. follow: a follower that dies stops following
6. mount: fall at 0 HP not checked _(MJ)_
7. hover: a neighbour's claim asked again
8. menu HUD column: not repainted
9. Dodge not ended (Incapacitated or Speed 0) _(MJ)_
10. vision: sources to rebuild
11. auras: recalculation requested
12. Undead Fortitude: saving throw not rolled _(MJ)_
13. feat effect not synced _(MJ)_
14. rise at 0 Hit Points not played _(MJ)_
15. Bloodied / drop to 0 windows not opened _(MJ)_
16. effect end at 0 HP: not played _(MJ)_
17. seesBloodied window not opened _(MJ)_
18. Relentless Rage not played _(MJ)_
19. knocked out: not woken up _(MJ)_
20. armor training: shield AC not updated _(MJ)_
21. granted speed not synced _(MJ)_
22. hearing: ranges to read again
23. Wild Shape: end at 0 Hit Points _(MJ)_
24. floating texts: hit points changed by the engine
25. perception: Devil's Sight or blind hearing not granted after an update
26. weapon mastery window not refreshed
27. sneak: cones redrawn

### `updateAmbientLight`

1. stealth: detection not scheduled
2. vision: sources to rebuild
3. perception: Devil's Sight or blind hearing not granted after an update

### `updateAmbientSound`

1. perception: Devil's Sight or blind hearing not granted after an update

### `updateChatMessage`

1. chained damage roll
2. targets released
3. chained projectiles
4. targets chosen after the jump: not resolved _(MJ)_
5. GM queue: not refreshed (message changed)
6. group roll: Luck Point not given back _(MJ)_
7. group roll: progress not announced
8. HP cost: not paid _(MJ)_
9. visual feedback above tokens
10. success at a cost: card refresh
11. group roll: tracker not refreshed

### `updateCombat`

1. debug: turn
2. vision: declared senses to read again
3. turns in a row: turn not started
4. legendary actions: wait not cleared
5. use mark: spent mark not removed _(MJ)_
6. feat effect not synced _(MJ)_
7. second turn not removed _(MJ)_
8. chosen Resistance not offered at the start of the turn _(MJ)_
9. sneak: cones redrawn

### `updateCombatant`

1. mount: controlled mount initiative not set _(MJ)_
2. creatureDefeated (tracker) not announced _(MJ)_
3. turn statuses not synchronized _(MJ)_
4. feat effect not synced _(MJ)_
5. Initiative die not offered _(MJ)_
6. Family First mark not cleared _(MJ)_
7. Hit Dice not offered after a readied spell _(MJ)_
8. surprise: Surprised not removed _(MJ)_
9. combat launch: initiative not followed _(MJ)_
10. tracker: budget
11. combat launch: window not following the tracker

### `updateCompendium`

1. effect applier: index not refreshed after a compendium change

### `updateDrawing`

1. perception: Devil's Sight or blind hearing not granted after an update

### `updateItem`

1. hover: a neighbour's claim asked again
2. ammunition choice announced
3. premium data: item not fixed when its effects change _(MJ)_
4. effect of a completed item not applied _(MJ)_
5. vision: declared senses to read again
6. auras: recalculation requested
7. feat effect not synced _(MJ)_
8. effect end on armor: not played _(MJ)_
9. effect end when the item's uses ran out: not played _(MJ)_
10. effect end on a Shield: not played _(MJ)_
11. armor training: shield AC not updated _(MJ)_
12. granted speed not synced _(MJ)_
13. hearing: ranges to read again
14. light source: worn light not put out _(MJ)_
15. perception: Devil's Sight or blind hearing not granted after an update
16. perception: hearing mark not drawn

### `updateNote`

1. perception: Devil's Sight or blind hearing not granted after an update

### `updateRegion`

1. regions: polygons not prepared
2. area: trigger interrupted _(MJ)_
3. area: carried effects not kept in step _(MJ)_
4. area: walls not moved _(MJ)_
5. wall: burning side not placed _(MJ)_
6. zone light not moved _(MJ)_
7. vision: sources to rebuild
8. perception: Devil's Sight or blind hearing not granted after an update
9. perception: display not refreshed
10. area heights: labels redrawn

### `updateScene`

1. factions: table refreshed
2. vision: sources to rebuild

### `updateSetting`

1. settings: values kept in memory
2. light chat log: setting changed

### `updateTile`

1. perception: Devil's Sight or blind hearing not granted after an update

### `updateToken`

1. stealth: detection not scheduled
2. Dead / Unconscious not applied (unlinked token) _(MJ)_
3. second phase not played (unlinked token) _(MJ)_
4. follow: the leader moved
5. mount: rider not drawn above its mount _(MJ)_
6. cover preview: not refreshed after a move
7. dynamic stack: not folded
8. menu HUD column: not repainted
9. area: carried effects not realigned with a changed side _(MJ)_
10. protection emanation: not ended on contact _(MJ)_
11. auras: recalculation requested
12. Undead Fortitude: saving throw not rolled (unlinked token) _(MJ)_
13. feat effect not synced _(MJ)_
14. rise at 0 Hit Points not played (unlinked token) _(MJ)_
15. Relentless Rage not played (unlinked token) _(MJ)_
16. grapple: does it still hold? _(MJ)_
17. climbing: status, flip or landing not applied _(MJ)_
18. burning: flammable zone not ignited by a burning creature _(MJ)_
19. combat launch: seen creature not shown _(MJ)_
20. passive perception _(MJ)_
21. tracker: movement
22. perception: Devil's Sight or blind hearing not granted after an update
23. perception: Devil's Sight or blind hearing not granted after an update
24. sneak: cones redrawn
25. area heights: labels redrawn

### `updateWall`

1. dynamic stack: not folded
2. vision: sources to rebuild
3. perception: Devil's Sight or blind hearing not granted after an update

### `updateWorldTime`

1. shape change: return at end of duration not played _(MJ)_
2. vision: declared senses to read again
3. area: duration elapsed, not removed _(MJ)_
4. use mark: spent mark not removed _(MJ)_
5. Wild Shape: end of duration _(MJ)_

### `userConnected`

1. debug: relay
2. legendary actions: turn not passed when the GM left
3. awaiting: a disconnected user's prompts not cleared
4. GM queue: a roll due by a player who left
