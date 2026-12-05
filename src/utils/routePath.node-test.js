import assert from 'node:assert/strict';
import test from 'node:test';

import matchesRoutePath from './routePath.js';

test('login route requires an exact match', () => {
  assert.equal(matchesRoutePath('/login', '/login'), true);
  assert.equal(matchesRoutePath('/reports/login-history', '/login'), false);
  assert.equal(matchesRoutePath('/login/help', '/login'), false);
});

test('permission route matches only its real subtree', () => {
  assert.equal(matchesRoutePath('/permission', '/permission', true), true);
  assert.equal(matchesRoutePath('/permission/reset-password', '/permission', true), true);
  assert.equal(matchesRoutePath('/reports/permission/audit', '/permission', true), false);
  assert.equal(matchesRoutePath('/permission-settings', '/permission', true), false);
});
