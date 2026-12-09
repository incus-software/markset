// Markset: Cloud Callout, a revision cloud that always gets a callout note.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the Annotate tab has a Cloud Callout button', () => {
  const tab = read('../js/solid/components/ribbon/CommentTab.jsx');
  assert.match(tab, /id="tool-cloud-callout"/);
  assert.match(tab, /onClick=\{startCloudCallout\}/);
});

test('the mode attaches a note whatever the checkbox says, and ends with any other tool', () => {
  assert.match(read('../js/tools/cloud-note-placement.js'), /cloudAttachNote \|\| ctx\.state\.cloudCalloutMode === true/);
  assert.match(read('../js/tools/manager.js'), /state\.cloudCalloutMode = false;/);
  const mod = read('./cloud-callout.js');
  assert.match(mod, /setTool\('cloud'\);[\s\S]*state\.cloudCalloutMode = true;/);
});
