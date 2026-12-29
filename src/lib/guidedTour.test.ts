import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getGuidedTourSteps,
  getTourStateStorageKey,
  getTourStorageKey,
  parseSavedTourState,
} from './guidedTour';

test('getTourStorageKey scopes keys cleanly per user', () => {
  assert.equal(getTourStorageKey('abc123'), 'rastreapisos_tour_seen_v2:abc123');
  assert.equal(getTourStorageKey('  '), 'rastreapisos_tour_seen_v2:guest');
});

test('saved tour state key and parser handle valid, negative, and corrupt values', () => {
  assert.equal(
    getTourStateStorageKey('user42'),
    'rastreapisos_tour_state_v1:user42'
  );
  assert.equal(getTourStateStorageKey(''), 'rastreapisos_tour_state_v1:guest');
  assert.deepEqual(
    parseSavedTourState(JSON.stringify({ stepIndex: 2, minimized: true })),
    { stepIndex: 2, minimized: true }
  );
  assert.deepEqual(
    parseSavedTourState(JSON.stringify({ stepIndex: -4.7, minimized: false })),
    { stepIndex: 0, minimized: false }
  );
  assert.equal(parseSavedTourState('not-json'), null);
  assert.equal(parseSavedTourState('{"stepIndex":1}'), null);
  assert.equal(parseSavedTourState(null), null);
});

test('getGuidedTourSteps adapts selectors and content for freemium, premium, and verifier roles', () => {
  const freemium = getGuidedTourSteps({
    plan: 'freemium',
    canAccessVerifier: false,
    unlockCredits: 5,
  });
  assert.equal(freemium.length, 5);
  assert.equal(freemium[1].openMobileFilters, true);
  assert.equal(freemium[1].targetSelector, '[data-tour="filters-verification"]');
  assert.equal(freemium[4].ensureView, 'tienda');
  assert.match(freemium[4].title, /5 créditos/);
  assert.ok(!freemium.some((s) => s.id === 'verificador'));

  const premium = getGuidedTourSteps({
    plan: 'premium',
    canAccessVerifier: false,
    unlockCredits: 1,
  });
  assert.equal(premium.length, 5);
  assert.match(premium[3].summary, /Premium/);
  assert.match(premium[4].title, /1 crédito/);

  const verifier = getGuidedTourSteps({
    plan: 'premium',
    canAccessVerifier: true,
    unlockCredits: 0,
  });
  assert.equal(verifier.length, 6);
  assert.ok(verifier.some((s) => s.id === 'verificador'));
});
