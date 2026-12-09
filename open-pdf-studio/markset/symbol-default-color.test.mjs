// Markset: Set as Default on a placed palette symbol saves its color per symbol.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { symbolDefaultColor, withSymbolDefaultColor, setSymbolDefaultFromStamp } from './symbol-default-color.js';

const svg = '<svg viewBox="0 0 10 10"><path stroke="#000000" d="M0 0L10 10"/></svg>';

test('saves the color of a placed palette symbol, per symbol id', () => {
  const prefs = {};
  assert.equal(setSymbolDefaultFromStamp({ type: 'stamp', symbolId: 'lib-a', color: '#0066CC', stampSvg: svg }, prefs), '#0066cc');
  assert.deepEqual(prefs.symbolDefaultColors, { 'lib-a': '#0066cc' });
  assert.equal(symbolDefaultColor('lib-a', prefs), '#0066cc');
  assert.equal(symbolDefaultColor('lib-b', prefs), null);
});

test('leaves other markups to the ordinary style defaults', () => {
  const prefs = {};
  assert.equal(setSymbolDefaultFromStamp({ type: 'box', color: '#ff0000' }, prefs), null);
  assert.equal(setSymbolDefaultFromStamp({ type: 'stamp', color: '#ff0000' }, prefs), null); // not from the palette
  assert.equal(setSymbolDefaultFromStamp({ type: 'stamp', symbolId: 'x', color: '#ff0000', dynamicStamp: {} }, prefs), null);
  assert.equal(prefs.symbolDefaultColors, undefined);
});

test('new copies and the palette tile use the saved color', () => {
  const prefs = { symbolDefaultColors: { 'lib-a': '#0066cc' } };
  assert.match(withSymbolDefaultColor({ id: 'lib-a' }, svg, prefs), /#0066cc/i);
  assert.equal(withSymbolDefaultColor({ id: 'lib-b' }, svg, prefs), svg);
  assert.equal(withSymbolDefaultColor({ id: 'lib-a' }, svg, { symbolDefaultColors: { 'lib-a': 'url(x)' } }), svg);
});

test('wired into Set as Default, placement and the palette', () => {
  assert.match(readFileSync(new URL('../js/core/preferences.js', import.meta.url), 'utf8'), /setSymbolDefaultFromStamp\(annotation/);
  assert.match(readFileSync(new URL('./library/index.js', import.meta.url), 'utf8'), /withSymbolDefaultColor\(symbol, svg, state\.preferences\)/);
  assert.match(readFileSync(new URL('../js/solid/components/SymbolPalette.jsx', import.meta.url), 'utf8'), /withSymbolDefaultColor\(props\.sym/);
});
