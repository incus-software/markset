import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newLinks, summary } from './run.js';

const box = (x, y, w = 20) => ({ x, y, width: w, height: w });

test('a bubble under an existing link is skipped; the rest point near the partner', () => {
  const plan = { links: [
    { page: 1, box: box(100, 100), target: { page: 2, box: box(500, 400) } },
    { page: 1, box: box(300, 300), target: { page: 3, box: null } },
  ] };
  const r = newLinks(plan, new Map([[1, [{ x: 90, y: 90, width: 40, height: 40 }]]]));
  assert.equal(r.total, 2);
  assert.equal(r.skipped, 1);
  assert.deepEqual(r.links, [{ page: 1, rect: box(300, 300), target: { page: 3 } }]);
  const v = newLinks({ links: [plan.links[0]] }, new Map());
  assert.deepEqual(v.links[0].target, { page: 2, x: 440, y: 340 });
});

test('the summary says what happened', () => {
  assert.match(summary({ made: 0, skipped: 0, total: 0 }), /No section or detail bubbles/);
  assert.match(summary({ made: 0, skipped: 3, total: 3 }), /already has a link/);
  assert.match(summary({ made: 1, skipped: 2, total: 3 }), /^1 link added.*2 already had a link.*Undo/);
});
