// Markset: checker colors. Pick who you are checking as (Check 1, Check 2,
// Back-check or Approved) on the Annotation tab, and every markup you draw
// from then on takes that checker's color, whatever tool made it, so a set
// marked up in rounds shows who marked what. Off keeps each tool's own color.
//
// The idea comes from Seed43's QA colours (https://github.com/Seed-43/PDF43,
// Apache-2.0). This is Markset's own code: it hooks the app's add-annotation
// path (recordAdd in js/core/undo-manager.js) instead of watching for new ids.
//
// Pure: callers pass the preferences in, so node can test it.

export const CHECKERS = Object.freeze([
  { id: 'off', label: 'Off', color: null },
  { id: 'check1', label: 'Check 1', color: '#008000' },
  { id: 'check2', label: 'Check 2', color: '#ff8000' },
  { id: 'backcheck', label: 'Back-check', color: '#ff00ff' },
  // Approved: red marks, and a yellow highlight for "checked, agreed".
  { id: 'approved', label: 'Approved', color: '#ff0000', highlight: '#ffff00' },
]);

// Markups that carry their own look or are not review marks.
const KEEP = new Set(['stamp', 'image', 'signature', 'link', 'redaction', 'fileAttachment', 'sound', 'movie', 'watermark', 'textWatermark', 'textEdit']);

/** The checker chosen in the preferences, or null when off. */
export function activeChecker(prefs) {
  const c = CHECKERS.find((k) => k.id === prefs?.checkerRole);
  return c && c.color ? c : null;
}

/**
 * Put the checker's color on a markup the user just drew. Returns true when
 * it changed. The subject names the checker when the markup has none, so the
 * Markups list can sort and filter by it.
 */
export function applyChecker(ann, prefs) {
  const c = activeChecker(prefs);
  if (!c || !ann || typeof ann !== 'object' || KEEP.has(ann.type) || ann.symbolId || ann.dynamicStamp) return false;
  const isHighlight = ann.type === 'highlight' || ann.type === 'textHighlight';
  const color = isHighlight && c.highlight ? c.highlight : c.color;
  ann.color = color;
  ann.strokeColor = color;
  if (isHighlight) ann.fillColor = color;
  if ('textColor' in ann) ann.textColor = color;
  if (!ann.subject) ann.subject = c.label;
  return true;
}
