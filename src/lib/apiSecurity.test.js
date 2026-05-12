import test from 'node:test';
import assert from 'node:assert';
import { extractHost } from './apiSecurity.js';

test('apiSecurity.extractHost', async (t) => {
  await t.test('should extract host from a valid URL', () => {
    assert.strictEqual(extractHost('https://example.com/path'), 'example.com');
    assert.strictEqual(extractHost('http://sub.example.com'), 'sub.example.com');
  });

  await t.test('should return null for invalid URLs, triggering catch block', () => {
    // This string causes `new URL('not-a-url')` to throw, which is caught.
    assert.strictEqual(extractHost('not-a-url'), null);
    assert.strictEqual(extractHost('just-some-string'), null);
  });

  await t.test('should return null for empty or falsy values', () => {
    assert.strictEqual(extractHost(''), null);
    assert.strictEqual(extractHost(null), null);
    assert.strictEqual(extractHost(undefined), null);
  });
});
