import test from 'node:test';
import assert from 'node:assert';
import { isUnlimitedActive } from './economyService.js';

test('isUnlimitedActive', async (t) => {
  const now = 1700000000000; // Mock current time for testing

  await t.test('returns false for null or undefined', () => {
    assert.strictEqual(isUnlimitedActive(null, now), false);
    assert.strictEqual(isUnlimitedActive(undefined, now), false);
  });

  await t.test('returns false for invalid date strings', () => {
    assert.strictEqual(isUnlimitedActive('not-a-date', now), false);
    assert.strictEqual(isUnlimitedActive('', now), false);
  });

  await t.test('handles Date objects', () => {
    const futureDate = new Date(now + 10000);
    const pastDate = new Date(now - 10000);
    assert.strictEqual(isUnlimitedActive(futureDate, now), true);
    assert.strictEqual(isUnlimitedActive(pastDate, now), false);
  });

  await t.test('handles epoch numbers (milliseconds)', () => {
    assert.strictEqual(isUnlimitedActive(now + 10000, now), true);
    assert.strictEqual(isUnlimitedActive(now - 10000, now), false);
  });

  await t.test('handles date strings', () => {
    const futureDateStr = new Date(now + 10000).toISOString();
    const pastDateStr = new Date(now - 10000).toISOString();
    assert.strictEqual(isUnlimitedActive(futureDateStr, now), true);
    assert.strictEqual(isUnlimitedActive(pastDateStr, now), false);
  });

  await t.test('handles Firebase Timestamp-like objects (toDate)', () => {
    const futureTimestamp = { toDate: () => new Date(now + 10000) };
    const pastTimestamp = { toDate: () => new Date(now - 10000) };
    const invalidTimestamp = { toDate: () => { throw new Error('Invalid'); } };

    assert.strictEqual(isUnlimitedActive(futureTimestamp, now), true);
    assert.strictEqual(isUnlimitedActive(pastTimestamp, now), false);
    assert.strictEqual(isUnlimitedActive(invalidTimestamp, now), false);
  });

  await t.test('handles Firebase Timestamp-like objects (seconds)', () => {
    const futureSeconds = { seconds: Math.floor((now + 10000) / 1000) };
    const pastSeconds = { seconds: Math.floor((now - 10000) / 1000) };

    assert.strictEqual(isUnlimitedActive(futureSeconds, now), true);
    assert.strictEqual(isUnlimitedActive(pastSeconds, now), false);
  });

  await t.test('uses Date.now() when now parameter is omitted', () => {
    const actualNow = Date.now();
    const futureDate = new Date(actualNow + 100000);
    const pastDate = new Date(actualNow - 100000);
    assert.strictEqual(isUnlimitedActive(futureDate), true);
    assert.strictEqual(isUnlimitedActive(pastDate), false);
  });
});
