import test from 'node:test';
import assert from 'node:assert';
import { renderHook, act } from '@testing-library/react-hooks';
import { usePrefersReducedMotion } from './dotmatrix-hooks.js';

test('usePrefersReducedMotion', async (t) => {
  let listeners = [];
  let currentMatches = false;

  const originalWindow = global.window;

  t.beforeEach(() => {
    listeners = [];
    currentMatches = false;

    global.window = {
      matchMedia: (query) => {
        assert.strictEqual(query, '(prefers-reduced-motion: reduce)');
        return {
          get matches() { return currentMatches; },
          addEventListener: (event, callback) => {
            if (event === 'change') {
              listeners.push(callback);
            }
          },
          removeEventListener: (event, callback) => {
            if (event === 'change') {
              listeners = listeners.filter(l => l !== callback);
            }
          }
        };
      }
    };
  });

  t.afterEach(() => {
    global.window = originalWindow;
  });

  await t.test('returns false initially if media query does not match', () => {
    currentMatches = false;
    const { result } = renderHook(() => usePrefersReducedMotion());
    assert.strictEqual(result.current, false);
  });

  await t.test('returns true initially if media query matches', () => {
    currentMatches = true;
    const { result } = renderHook(() => usePrefersReducedMotion());
    assert.strictEqual(result.current, true);
  });

  await t.test('updates value when media query changes', () => {
    currentMatches = false;
    const { result } = renderHook(() => usePrefersReducedMotion());
    assert.strictEqual(result.current, false);

    act(() => {
      currentMatches = true;
      listeners.forEach(listener => listener());
    });

    assert.strictEqual(result.current, true);

    act(() => {
      currentMatches = false;
      listeners.forEach(listener => listener());
    });

    assert.strictEqual(result.current, false);
  });

  await t.test('removes event listener on unmount', () => {
    const { unmount } = renderHook(() => usePrefersReducedMotion());
    assert.strictEqual(listeners.length, 1);

    unmount();

    assert.strictEqual(listeners.length, 0);
  });
});
