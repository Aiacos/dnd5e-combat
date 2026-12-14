/**
 * What the GM's console says during a scenario that is not the engine's doing: the scenario runner (`ctx.clientErrors`,
 * tools/scenario.mjs) leaves these entries out. Pure: the text of an entry, stack included. Each pattern names its cause; a pattern
 * only covers the exact message or frames that were traced — any other error still fails the scenario.
 */

/**
 * Sequencer and Boss Loot (BLFX) animations played on a token or an effect the scenario moves or removes at once: « property of null »
 * with the stack INSIDE these modules, or reported by the core as « [Detected 1 package: boss-loot-assets-premium(…)] » (§389). User's
 * decision of 2026-09-29: ignored, the modules stay on.
 */
const THIRD_PARTY_ANIMATION = /Cannot (read|set) properties of null[\s\S]*(modules\/sequencer\/dist\/sequencer\.js|modules\/boss-loot-assets-premium\/|Detected 1 package: boss-loot-assets-premium)/;

/**
 * Two core canvas races, each seen once in a full pass and gone on the replay (2026-11-24): an animated sprite drawn after its texture
 * was destroyed, and a token mesh refreshed while its texture is not there. Only these exact core frames.
 */
const CORE_CANVAS_RACE = /reading 'uvsFloat32'\)[\s\S]*AnimatedSpriteMesh\.calculateVertices|property 'width' of 'this\._texture' as it is null[\s\S]*Token\w*\._refreshMeshSizeAndScale/;

/**
 * Chromium's rejection of `video.play()` when the video is paused before it started. Traced on the bench on 2026-12-14
 * (`invocations-duree`, `summons-spec-player`): started by `Token5e._draw` and paused by `Token5e._clear` (Foundry core redraws a token
 * whose image is a video), or started and destroyed by a Sequencer effect. The entry carries no stack, so the message is matched whole:
 * « interrupted by a new load request », or the same words inside a longer error, still count.
 */
const PLAY_INTERRUPTED = /^(?:Uncaught \(in promise\) )?(?:AbortError: )?The play\(\) request was interrupted by a call to pause\(\)\.(?: https:\/\/goo\.gl\/LdLk22)?\s*$/;

const OTHERS = [
  /reading 'chain'\)[\s\S]*#animate/i,   // a core token animation cut by a change of level (`escaliers`, 2026-09-28)
  /Failed to load audio element "(modules\/blfx-|sounds\/)/i,   // a missing BLFX sound, or the client's own audio
  /Codec reclaimed due to inactivity/i,   // Chromium takes back the video decoders of a window in the background (2026-10-01)
  /Invalid Asset blfx\d+\./i,   // §435: an image of a BLFX pack that is not installed (user's decision, 2026-11-13)
  /triggerItems is not iterable/i,   // boss-loot-assets-premium, `_updateCombat` when a combatant has just died (2026-10-01)
  /reading 'off'\)[\s\S]*PreciseText\.destroy/i,   // pixi: a canvas text destroyed twice when the GM's view changes level (`suivre`)
  /screen resolution|usable window dimensions/i,   // the bench's window size
  /ResizeObserver loop/i,
  /search for 'turn' in undefined/i,
  /does not exist in the EmbeddedCollection/i,   // BLFX writes on an effect after its animation, once it was removed (SPEC §14.2)
  /"auraeffects.aura" is not a valid type/i,   // items of the `ravenloft` world made for a module that is absent
  /Cannot set properties of null \(setting 'hidden'\)/i,   // core ChatLog `#postNotification`: the message is gone during its animation
  /bg3-hud-dnd5e\/scripts\/components\/containers\/DnD5e(Passives|ActionButtons|Info)Container/i,   // BG3 HUD with no token selected
  /ChatLog5e\.updateMessage/i,   // dnd5e: the GM's chat log never rendered since the reload (2026-10-22)
  /reading 'querySelector'\)[\s\S]*ThrowPipeline\._revealMessage/i,   // the same in Dice So Nice (2026-10-29)
  /setCombatVisibility[\s\S]*reading 'querySelector'/i,   // Simple Timekeeping's clock (user's decision, 2026-10-28)
  /reading 'position'\)[\s\S]*set y[\s\S]*#animateFrame/i,   // core scrolling text on an object destroyed by a level change (2026-10-29)
  /reading 'position'\)[\s\S]*at set position[\s\S]*Token\w*\._refreshPosition/i,   // Sequencer `copySprite` of a ringed token (2026-11-15)
  /DAS debug probe/i   // thrown on purpose by the debugger's scenario
];

/** @param {string} text  An entry of the GM's console. @returns {boolean}  True when it is known noise. */
export function isConsoleNoise(text) {
  const t = String(text ?? "");
  return THIRD_PARTY_ANIMATION.test(t) || CORE_CANVAS_RACE.test(t) || PLAY_INTERRUPTED.test(t.trim()) || OTHERS.some(p => p.test(t));
}

/** The entries that count, out of what `get-client-errors` returned. */
export const withoutNoise = entries => (Array.isArray(entries) ? entries.filter(e => !isConsoleNoise(e.message ?? e.text)) : []);
