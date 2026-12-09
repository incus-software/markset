// Markset: a palette symbol's own default color. "Set as Default" on a placed
// palette symbol (a stamp with a symbolId) saves its color, and new copies of
// that symbol are placed in it (markset/library/index.js marksetSymbolSvg) and
// shown in it on their palette tile. Stamps have no style type
// (core/stijl-mapping.js), so upstream's Set as Default did nothing for them.
// Kept per symbol id in preferences.symbolDefaultColors. Pure (callers pass
// the preferences), so it is node-testable.
import { recolorSvg, svgDominantColor } from '../js/annotations/svg-stroke-color.js';

const HEX = /^#[0-9a-f]{6}$/i;

/** The saved default color of a palette symbol, or null. */
export function symbolDefaultColor(symbolId, prefs) {
  const c = symbolId ? prefs?.symbolDefaultColors?.[symbolId] : null;
  return typeof c === 'string' && HEX.test(c) ? c.toLowerCase() : null;
}

/** The symbol's SVG in its saved default color, or the SVG as it is. */
export function withSymbolDefaultColor(symbol, svg, prefs) {
  const own = symbolDefaultColor(symbol?.id, prefs);
  return own ? recolorSvg(svg, own) : svg;
}

/**
 * Save a placed palette symbol's color as that symbol's default. Returns the
 * color, or null when the markup is not a palette symbol (the caller then
 * goes on with the ordinary style defaults).
 */
export function setSymbolDefaultFromStamp(ann, prefs) {
  if (ann?.type !== 'stamp' || !ann.symbolId || ann.dynamicStamp) return null;
  const raw = ann.color || svgDominantColor(ann.stampSvg);
  const color = typeof raw === 'string' && HEX.test(raw) ? raw.toLowerCase() : null;
  if (!color) return null;
  prefs.symbolDefaultColors = { ...(prefs.symbolDefaultColors || {}), [ann.symbolId]: color };
  return color;
}
