/**
 * What an effect changes, in words, with dnd5e's own labels: "Damage Resistances: Fire", "Armor Class: +1". Used by the world diagnostic to
 * say what a repair would add before the GM ticks it (§885).
 */
const TRAITS = /^system\.traits\.(dr|di|dv|ci|languages)\.value$/;

/** One change as text. An unknown key is shown as it is stored: never a silent omission. */
export function changeText(change, { item=false }={}) {
  const key = String(change?.key ?? ""), value = String(change?.value ?? "");
  const label = dnd5e.utils.getHumanReadableAttributeLabel(key, item ? { item: true } : {}) || key;
  const trait = key.match(TRAITS)?.[1];
  const shown = trait ? (dnd5e.documents.Trait.keyLabel(value, { trait }) ?? value) : value;
  return shown ? `${label}: ${shown}` : label;
}

/** The changes of an effect as one text, `most` at the most, then "…". */
export function changesText(effect, { most=6 }={}) {
  const changes = (effect?.system?.changes ?? effect?.changes ?? []).filter(c => c?.key);
  const texts = [...new Set(changes.map(c => changeText(c, { item: effect.type === "enchantment" })))];
  return texts.slice(0, most).join(", ") + ((texts.length > most) ? ", …" : "");
}
