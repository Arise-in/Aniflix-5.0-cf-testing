import test from "node:test";
import assert from "node:assert";
import { renderHook, act } from "@testing-library/react";
import { usePrefersReducedMotion } from "./dotmatrix-hooks.js";
import { JSDOM } from "jsdom";

test("usePrefersReducedMotion", async (t) => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  global.window = dom.window;
  global.document = dom.window.document;

  let mediaQueryChangeListeners = [];
  let currentMatches = false;

  global.window.matchMedia = (query) => {
    const q = {
      get matches() {
        return currentMatches;
      },
      addEventListener: (event, listener) => {
        if (event === "change") {
          mediaQueryChangeListeners.push(listener);
        }
      },
      removeEventListener: (event, listener) => {
        if (event === "change") {
          mediaQueryChangeListeners = mediaQueryChangeListeners.filter(
            (l) => l !== listener,
          );
        }
      },
    };
    return q;
  };

  await t.test("initial false state", () => {
    currentMatches = false;
    const { result } = renderHook(() => usePrefersReducedMotion());
    assert.strictEqual(result.current, false);
  });

  await t.test("initial true state", () => {
    currentMatches = true;
    const { result } = renderHook(() => usePrefersReducedMotion());
    assert.strictEqual(result.current, true);
  });

  await t.test("update on change", () => {
    currentMatches = false;
    const { result } = renderHook(() => usePrefersReducedMotion());
    assert.strictEqual(result.current, false);

    act(() => {
      currentMatches = true;
      mediaQueryChangeListeners.forEach((listener) =>
        listener({ matches: true }),
      );
    });

    assert.strictEqual(result.current, true);
  });

  await t.test("remove listener on unmount", () => {
    mediaQueryChangeListeners = [];
    currentMatches = false;
    const { result, unmount } = renderHook(() => usePrefersReducedMotion());
    assert.strictEqual(mediaQueryChangeListeners.length, 1);
    unmount();
    assert.strictEqual(mediaQueryChangeListeners.length, 0);
  });

  // cleanup
  delete global.window;
  delete global.document;
});
