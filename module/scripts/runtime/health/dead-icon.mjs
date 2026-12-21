/**
 * Dead creatures' skull (DAM-155, DAM-156): world setting `deadIcon`, big (Foundry's overlay, default) / small (a status icon) / none.
 * Four writers put the Dead effect on a token with the overlay flag (this module's `setDeathStatus`, dnd5e's automatic death, Foundry's
 * « defeated » toggle in the combat tracker, Combat UI's strip), so the choice is applied where the effect is created
 * (`preCreateActiveEffect`) whoever creates it. All of them CREATE the effect (checked in Foundry's `toggleStatusEffect`: an existing
 * effect is removed or left, never updated to overlay). Changing the setting puts the dead already in the world back on the new choice,
 * from the active GM (world actors and unlinked tokens' actors).
 */
import { MODULE_ID } from "../../constants.mjs";
import { DEAD_ICON_MODES, DEAD_ICON_DEFAULT, deadIconFields, deadIconUpdate } from "../../core/health/dead-icon.mjs";
import { route } from "../router.mjs";
import { isExecutor, log } from "../shared.mjs";

export const DEAD_ICON = "deadIcon";

const SHOW = () => CONST.ACTIVE_EFFECT_SHOW_ICON;
const mode = () => game.settings.get(MODULE_ID, DEAD_ICON);
const isDeadEffect = effect => (effect?.statuses?.has?.("dead") ?? false);

/** Runs after the status-icon rule (runtime/effects/icons.mjs, which sets "always"), so "none" has the last word. */
function onPreCreate(effect) {
  if ( !isDeadEffect(effect) ) return;
  const want = deadIconFields(mode());
  if ( want.overlay ) return;   // big: whatever the writer chose (Foundry's own behaviour)
  const changes = { "flags.core.overlay": false };
  if ( want.hidden ) changes.showIcon = SHOW().NEVER;
  effect.updateSource(changes);
}

/** The dead effects of the world's actors and of the unlinked tokens' actors, put back on the current choice. */
async function reapply() {
  if ( !isExecutor() ) return;
  const current = mode();
  let count = 0;
  const fix = async actor => {
    const updates = [];
    for ( const effect of actor?.effects ?? [] ) {
      if ( !isDeadEffect(effect) ) continue;
      const update = deadIconUpdate(current, { overlay: !!effect.getFlag("core", "overlay"), showIcon: effect.showIcon }, SHOW());
      if ( update ) updates.push({ _id: effect.id, ...update });
    }
    if ( !updates.length ) return;
    await actor.updateEmbeddedDocuments("ActiveEffect", updates);
    count += updates.length;
  };
  for ( const actor of game.actors ) await fix(actor);
  for ( const scene of game.scenes ) {
    for ( const token of scene.tokens ) if ( !token.actorLink ) await fix(token.actor);
  }
  if ( count ) log(`dead icon: ${count} dead effect(s) put back on « ${current} »`);
}

export function registerDeadIcon() {
  game.settings.register(MODULE_ID, DEAD_ICON, {
    name: `DND5ECOMBAT.Reglage.${DEAD_ICON}.Nom`, hint: `DND5ECOMBAT.Reglage.${DEAD_ICON}.Aide`, scope: "world", config: true, type: String,
    choices: Object.fromEntries(DEAD_ICON_MODES.map(m => [m, `DND5ECOMBAT.Reglage.${DEAD_ICON}.${m}`])), default: DEAD_ICON_DEFAULT,
    onChange: () => reapply().catch(err => log("dead icon: re-applying failed", err))
  });
  route("preCreateActiveEffect", onPreCreate, { label: "dead creatures' skull" });
}
