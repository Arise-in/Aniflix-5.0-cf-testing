import test from 'node:test';
import assert from 'node:assert';
import { formatTimeStamp, NotificationTime } from './TimeFunctions.js';

test('formatTimeStamp', async (t) => {
  await t.test('formats Unix epoch (0)', () => {
    const expected = new Date(0).toLocaleDateString('en-us', { day: 'numeric', month: 'short', year: 'numeric' });
    assert.strictEqual(formatTimeStamp(0), expected);
  });

  await t.test('formats a recent date', () => {
    const timestamp = 1700000000;
    const expected = new Date(timestamp * 1000).toLocaleDateString('en-us', { day: 'numeric', month: 'short', year: 'numeric' });
    assert.strictEqual(formatTimeStamp(timestamp), expected);
  });

  await t.test('handles invalid inputs', () => {
    // In Node.js v22 (used in this environment), toLocaleDateString returns "Invalid Date" for NaN
    assert.strictEqual(formatTimeStamp(NaN), 'Invalid Date');
    assert.strictEqual(formatTimeStamp('invalid'), 'Invalid Date');
  });
});

test('NotificationTime', async (t) => {
  const originalDateNow = Date.now;
  const mockNow = 1700000000; // Nov 14, 2023 22:13:20 UTC

  // We mock Date.now() globally for the tests
  global.Date.now = () => mockNow * 1000;

  await t.test('formats seconds ago', () => {
    assert.strictEqual(NotificationTime(mockNow - 30), '30 sec ago');
    assert.strictEqual(NotificationTime(mockNow - 1), '1 sec ago');
  });

  await t.test('formats minutes ago', () => {
    assert.strictEqual(NotificationTime(mockNow - 120), '2 mins ago');
    assert.strictEqual(NotificationTime(mockNow - 60), '1 min ago');
  });

  await t.test('formats hours ago', () => {
    assert.strictEqual(NotificationTime(mockNow - 7200), '2 hrs ago');
    assert.strictEqual(NotificationTime(mockNow - 3600), '1 hr ago');
  });

  await t.test('formats days ago', () => {
    assert.strictEqual(NotificationTime(mockNow - 172800), '2 days ago');
    assert.strictEqual(NotificationTime(mockNow - 86400), '1 day ago');
  });

  await t.test('formats weeks ago', () => {
    assert.strictEqual(NotificationTime(mockNow - 1209600), '2 weeks ago');
    assert.strictEqual(NotificationTime(mockNow - 604800), '1 week ago');
  });

  await t.test('formats months ago', () => {
    assert.strictEqual(NotificationTime(mockNow - 5184000), '2 months ago');
    assert.strictEqual(NotificationTime(mockNow - 2592000), '1 month ago');
  });

  await t.test('formats years ago', () => {
    assert.strictEqual(NotificationTime(mockNow - 63072000), '2 years ago');
    assert.strictEqual(NotificationTime(mockNow - 31536000), '1 year ago');
  });

  // Restore original Date.now
  global.Date.now = originalDateNow;
});
