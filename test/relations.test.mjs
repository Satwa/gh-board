import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relationChanges } from '../src/relations.mjs';

test('link adds only missing relations and refuses a self-link', () => {
  assert.deepEqual(relationChanges('link', 5, [3, 4, 5, 3], [4]), {
    changes: [3],
    notes: ['#5 was already blocked by #4', "#5 can't block itself"],
  });
});

test('unlink removes only existing relations', () => {
  assert.deepEqual(relationChanges('unlink', 5, [4, 999], [4]), { changes: [4], notes: ['#5 was not blocked by #999'] });
});
