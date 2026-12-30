import test from 'node:test';
import assert from 'node:assert/strict';
import { extractComments } from '../src/index.mjs';

test('exports extractComments function', () => {
  assert.equal(typeof extractComments, 'function');
  assert.deepEqual(extractComments(''), []);
});
