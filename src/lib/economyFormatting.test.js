import test from 'node:test';
import assert from 'node:assert';
import { formatWatchMinutes } from './economyFormatting.js';

test('formatWatchMinutes', async (t) => {
  await t.test('should return "0m" for null or undefined', () => {
    assert.strictEqual(formatWatchMinutes(null), '0m');
    assert.strictEqual(formatWatchMinutes(undefined), '0m');
  });

  await t.test('should return "∞" for non-finite values and non-numbers', () => {
    assert.strictEqual(formatWatchMinutes(Infinity), '∞');
    assert.strictEqual(formatWatchMinutes(-Infinity), '∞');
    assert.strictEqual(formatWatchMinutes(NaN), '∞');
    assert.strictEqual(formatWatchMinutes('abc'), '∞');
    assert.strictEqual(formatWatchMinutes({}), '∞');
  });

  await t.test('should handle negative numbers by returning "0m"', () => {
    assert.strictEqual(formatWatchMinutes(-10), '0m');
    assert.strictEqual(formatWatchMinutes(-1.5), '0m');
  });

  await t.test('should format minutes less than 60', () => {
    assert.strictEqual(formatWatchMinutes(0), '0m');
    assert.strictEqual(formatWatchMinutes(30), '30m');
    assert.strictEqual(formatWatchMinutes(59), '59m');
  });

  await t.test('should format exactly 60 minutes as "1h"', () => {
    assert.strictEqual(formatWatchMinutes(60), '1h');
  });

  await t.test('should format minutes greater than 60 with remainder', () => {
    assert.strictEqual(formatWatchMinutes(65), '1h 5m');
    assert.strictEqual(formatWatchMinutes(90), '1h 30m');
    assert.strictEqual(formatWatchMinutes(125), '2h 5m');
  });

  await t.test('should format minutes greater than 60 without remainder', () => {
    assert.strictEqual(formatWatchMinutes(120), '2h');
    assert.strictEqual(formatWatchMinutes(180), '3h');
  });

  await t.test('should handle string representations of numbers', () => {
    assert.strictEqual(formatWatchMinutes('30'), '30m');
    assert.strictEqual(formatWatchMinutes('90'), '1h 30m');
  });

  await t.test('should handle decimal numbers by flooring them', () => {
    assert.strictEqual(formatWatchMinutes(30.5), '30m');
    assert.strictEqual(formatWatchMinutes(90.9), '1h 30m');
    assert.strictEqual(formatWatchMinutes(60.1), '1h');
    assert.strictEqual(formatWatchMinutes(60.9), '1h');
  });
});
