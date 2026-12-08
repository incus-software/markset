// Markset: the status bar fits a 1024 px window. Upstream's 2026.49.2 sync
// added 100%, Fit Page and Fit Width beside the view buttons; Markset's own
// Fit Page and Fit Width after the zoom box were then duplicates, and the
// left items wrapped onto a clipped second line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bar = readFileSync(new URL('../js/solid/components/StatusBar.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('./readability.css', import.meta.url), 'utf8');
const count = (s) => bar.split(s).length - 1;

test('Fit Page and Fit Width appear once each in the status bar', () => {
  assert.equal(count('id="status-zoom-fit-page"'), 1);
  assert.equal(count('id="status-zoom-fit-width"'), 1);
  assert.equal(count('id="status-fit-page"'), 0, 'the old Markset pair is gone');
  assert.equal(count('id="status-fit-width"'), 0, 'the old Markset pair is gone');
});

test('left and right status items stay on one line', () => {
  assert.match(css, /\.status-bar-left \.status-item,\s*\.status-bar-right \.status-item \{\s*white-space: nowrap;\s*flex-shrink: 0;\s*\}/);
});

test('a long tool name is cut short with its full name as the tooltip', () => {
  assert.ok(bar.includes('<span class="status-item-value status-tool-name" title={toolName()}>{toolName()}</span>'));
  assert.match(css, /\.status-tool-name \{\s*max-width: 120px;\s*overflow: hidden;\s*text-overflow: ellipsis;\s*\}/);
});
