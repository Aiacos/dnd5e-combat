/**
 * #424 A2: the padlock of a settings row whose default depends on the automation level (study `tri-demandes/VERROU-REGLAGES-ETUDE.md`
 * §3.2). Open: nothing is stored, the row follows the level. Closed: a value is stored and kept whatever the level, even one equal to
 * the current default. The lock is against the level, never against players. Pure.
 */

/**
 * The padlock a row shows: null when its default does not depend on the level.
 * @param {{dependent: boolean, stored: boolean, pending: boolean, marked: boolean, kept: boolean}} row
 *   `pending`: a value waits for Save; `marked`: Save removes the stored value (the padlock opened, or the tab's « defaults »);
 *   `kept`: Save stores the value shown (the padlock closed, or the value changed).
 * @returns {"open"|"closed"|null}
 */
export function lockState({ dependent, stored, pending, marked, kept }) {
  if ( !dependent ) return null;
  if ( marked ) return "open";
  if ( kept || pending ) return "closed";
  return stored ? "closed" : "open";
}
