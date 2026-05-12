import test from 'node:test';
import assert from 'node:assert';
import {
  formatWatchCountdown,
  formatUnlimitedCountdown,
  formatWatchMinutes,
  isUnlimitedActive,
} from './economyUtils.js';

test('formatWatchCountdown', async (t) => {
  await t.test('formats seconds less than a minute', () => {
    assert.strictEqual(formatWatchCountdown(0), '00m 00s');
    assert.strictEqual(formatWatchCountdown(45), '00m 45s');
    assert.strictEqual(formatWatchCountdown(59), '00m 59s');
  });

  await t.test('formats minutes and seconds', () => {
    assert.strictEqual(formatWatchCountdown(60), '01m 00s');
    assert.strictEqual(formatWatchCountdown(65), '01m 05s');
    assert.strictEqual(formatWatchCountdown(3599), '59m 59s');
  });

  await t.test('formats hours and minutes, truncating seconds', () => {
    assert.strictEqual(formatWatchCountdown(3600), '01h 00m');
    assert.strictEqual(formatWatchCountdown(3660), '01h 01m');
    assert.strictEqual(formatWatchCountdown(3665), '01h 01m'); // seconds ignored
    assert.strictEqual(formatWatchCountdown(7259), '02h 00m'); // seconds ignored
  });

  await t.test('handles edge cases and invalid inputs correctly', () => {
    assert.strictEqual(formatWatchCountdown(-10), '00m 00s'); // negative returns 0
    assert.strictEqual(formatWatchCountdown(null), '00m 00s');
    assert.strictEqual(formatWatchCountdown(undefined), '00m 00s');
    assert.strictEqual(formatWatchCountdown(NaN), '00m 00s');
    assert.strictEqual(formatWatchCountdown('120'), '02m 00s'); // parses string
    assert.strictEqual(formatWatchCountdown('invalid'), '00m 00s'); // unparseable string
  });
});

test('formatUnlimitedCountdown', async (t) => {
  const now = 1000000000000; // Reference timestamp

  await t.test('returns null for past or invalid dates', () => {
    assert.strictEqual(formatUnlimitedCountdown(now - 1000, now), null);
    assert.strictEqual(formatUnlimitedCountdown(null, now), null);
    assert.strictEqual(formatUnlimitedCountdown('invalid-date', now), null);
    assert.strictEqual(formatUnlimitedCountdown(now, now), null);
  });

  await t.test('formats seconds less than a minute', () => {
    assert.strictEqual(formatUnlimitedCountdown(now + 45000, now), '45s');
  });

  await t.test('formats minutes and seconds', () => {
    assert.strictEqual(formatUnlimitedCountdown(now + 65000, now), '1m 5s');
    assert.strictEqual(formatUnlimitedCountdown(now + 3599000, now), '59m 59s');
  });

  await t.test('formats hours and minutes, truncating seconds', () => {
    assert.strictEqual(formatUnlimitedCountdown(now + 3600000, now), '1h 0m');
    assert.strictEqual(formatUnlimitedCountdown(now + 3660000, now), '1h 1m');
    assert.strictEqual(formatUnlimitedCountdown(now + 3665000, now), '1h 1m'); // seconds ignored
  });

  await t.test('handles Date objects', () => {
    const futureDate = new Date(now + 65000);
    assert.strictEqual(formatUnlimitedCountdown(futureDate, now), '1m 5s');
  });
});

test('formatWatchMinutes', async (t) => {
  await t.test('formats minutes less than an hour', () => {
    assert.strictEqual(formatWatchMinutes(0), '0m');
    assert.strictEqual(formatWatchMinutes(45), '45m');
    assert.strictEqual(formatWatchMinutes(59), '59m');
  });

  await t.test('formats hours and minutes', () => {
    assert.strictEqual(formatWatchMinutes(60), '1h');
    assert.strictEqual(formatWatchMinutes(65), '1h 5m');
    assert.strictEqual(formatWatchMinutes(119), '1h 59m');
    assert.strictEqual(formatWatchMinutes(120), '2h');
  });

  await t.test('handles edge cases and invalid inputs correctly', () => {
    assert.strictEqual(formatWatchMinutes(-10), '0m'); // negative falls back to 0
    assert.strictEqual(formatWatchMinutes(null), '0m');
    assert.strictEqual(formatWatchMinutes(undefined), '0m');
    assert.strictEqual(formatWatchMinutes(Infinity), '∞');
    assert.strictEqual(formatWatchMinutes(-Infinity), '∞');
    assert.strictEqual(formatWatchMinutes(NaN), '∞');
    assert.strictEqual(formatWatchMinutes('120'), '2h'); // parses string
    assert.strictEqual(formatWatchMinutes('invalid'), '∞'); // string not a finite number falls back to infinite
  });
});

test('isUnlimitedActive', async (t) => {
  const now = 1000000000000;

  await t.test('returns true for future dates', () => {
    assert.strictEqual(isUnlimitedActive(now + 1000, now), true);
    assert.strictEqual(isUnlimitedActive(new Date(now + 1000), now), true);
  });

  await t.test('returns false for past dates or exactly now', () => {
    assert.strictEqual(isUnlimitedActive(now - 1000, now), false);
    assert.strictEqual(isUnlimitedActive(now, now), false);
    assert.strictEqual(isUnlimitedActive(new Date(now - 1000), now), false);
  });

  await t.test('returns false for invalid dates', () => {
    assert.strictEqual(isUnlimitedActive(null, now), false);
    assert.strictEqual(isUnlimitedActive(undefined, now), false);
    assert.strictEqual(isUnlimitedActive('invalid-date', now), false);
  });
});
