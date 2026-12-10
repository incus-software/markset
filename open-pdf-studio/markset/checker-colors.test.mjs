import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CHECKERS, activeChecker, applyChecker } from './checker-colors.js';

test('off, missing or unknown: markups keep their colors', () => {
  for (const prefs of [{}, { checkerRole: 'off' }, { checkerRole: 'nobody' }, null]) {
    const a = { type: 'cloud', color: '#123456', strokeColor: '#123456' };
    assert.equal(applyChecker(a, prefs), false);
    assert.equal(a.color, '#123456');
  }
  assert.equal(activeChecker({ checkerRole: 'off' }), null);
});

test('a drawn markup takes the checker color and is named for the checker', () => {
  const a = { type: 'cloud', color: '#000000', strokeColor: '#000000', fillColor: '#ffffff', subject: '' };
  assert.equal(applyChecker(a, { checkerRole: 'check1' }), true);
  assert.deepEqual([a.color, a.strokeColor, a.fillColor, a.subject], ['#008000', '#008000', '#ffffff', 'Check 1']);
  const t = { type: 'textbox', textColor: '#000000', subject: 'RFI 12' };
  applyChecker(t, { checkerRole: 'backcheck' });
  assert.deepEqual([t.textColor, t.subject], ['#ff00ff', 'RFI 12']);
});

test('Approved highlights yellow and marks red', () => {
  const h = { type: 'textHighlight', color: '#00ff00' };
  applyChecker(h, { checkerRole: 'approved' });
  assert.equal(h.color, '#ffff00');
  assert.equal(h.fillColor, '#ffff00');
  const l = { type: 'line' };
  applyChecker(l, { checkerRole: 'approved' });
  assert.equal(l.strokeColor, '#ff0000');
});

test('stamps, symbols, images and links keep their own look', () => {
  for (const a of [{ type: 'stamp' }, { type: 'image' }, { type: 'link' }, { type: 'stamp', symbolId: 'x' }, { type: 'cloud', symbolId: 'x' }]) {
    assert.equal(applyChecker(a, { checkerRole: 'check2' }), false);
  }
  assert.equal(CHECKERS[0].id, 'off');
});

test('recordAdd colors drawn markups only, not pasted or plugin-made ones', () => {
  const undo = fs.readFileSync(new URL('../js/core/undo-manager.js', import.meta.url), 'utf8');
  assert.match(undo, /if \(annotation && !options\?\.copy && !options\?\.fromPlugin\) \{\s*try \{ applyChecker\(annotation, state\.preferences\);/);
  const batch = fs.readFileSync(new URL('../js/plugins/annotation-batch.js', import.meta.url), 'utf8');
  assert.match(batch, /host\.recordAdd\(operation\.annotation, \{ fromPlugin: true \}\)/);
  const tab = fs.readFileSync(new URL('../js/solid/components/ribbon/CommentTab.jsx', import.meta.url), 'utf8');
  assert.match(tab, /id="checker-role"/);
});
