import test from 'node:test';
import assert from 'node:assert';
import { calculateLocalStats } from './statsCalculator.js';

test('calculateLocalStats', async (t) => {
  const originalWindow = global.window;
  const originalLocalStorage = global.localStorage;
  const originalConsoleError = console.error;

  t.afterEach(() => {
    if (originalWindow === undefined) {
      delete global.window;
    } else {
      global.window = originalWindow;
    }

    if (originalLocalStorage === undefined) {
      delete global.localStorage;
    } else {
      global.localStorage = originalLocalStorage;
    }

    console.error = originalConsoleError;
  });

  await t.test('returns zeros when window is undefined (SSR)', () => {
    delete global.window;

    const stats = calculateLocalStats();
    assert.deepStrictEqual(stats, {
      totalWatchTimeSeconds: 0,
      episodesWatched: 0,
      completedCount: 0
    });
  });

  await t.test('returns zeros when no data in localStorage', () => {
    global.window = {}; // mock window to bypass SSR check
    global.localStorage = {
      getItem: () => null
    };

    const stats = calculateLocalStats();
    assert.deepStrictEqual(stats, {
      totalWatchTimeSeconds: 0,
      episodesWatched: 0,
      completedCount: 0
    });
  });

  await t.test('handles invalid JSON and logs error', () => {
    global.window = {};
    global.localStorage = {
      getItem: () => '{ invalid_json }'
    };

    let errorLogged = false;
    console.error = () => { errorLogged = true; };

    const stats = calculateLocalStats();
    assert.deepStrictEqual(stats, {
      totalWatchTimeSeconds: 0,
      episodesWatched: 0,
      completedCount: 0
    });
    assert.strictEqual(errorLogged, true);
  });

  await t.test('calculates stats correctly with valid data', () => {
    global.window = {};

    const mockData = {
      "ep1": { timeWatched: 15, aniId: "anime1", id: "ep1" }, // > 10s, anime1
      "ep2": { timeWatched: 5, duration: 20, aniId: "anime1" }, // not > 10s, not > 0.8 (0.25)
      "ep3": { timeWatched: 18, duration: 20, aniId: "anime2" }, // > 0.8 fraction (0.9), anime2
      "ep4": { timeWatched: 5 }, // not > 10, no duration, no anime id
      "ep5": { timeWatched: 0, aniId: "anime3" }, // exactly 0
      "ep6": null, // invalid episode object
      "ep7": "not an object"
    };

    global.localStorage = {
      getItem: (key) => {
        if (key === 'vidstack_settings') {
          return JSON.stringify(mockData);
        }
        return null;
      }
    };

    const stats = calculateLocalStats();

    assert.deepStrictEqual(stats, {
      totalWatchTimeSeconds: 43, // 15 + 5 + 18 + 5 + 0
      episodesWatched: 2, // ep1 (15 > 10) and ep3 (18 > 10)
      completedCount: 3 // anime1, anime2, anime3
    });
  });

  await t.test('uses id as fallback for aniId in grouping', () => {
    global.window = {};
    const mockData = {
      "ep1": { timeWatched: 20, id: "animeX" }, // animeX
      "ep2": { timeWatched: 20, aniId: "animeY", id: "animeX" } // animeY takes precedence over animeX
    };

    global.localStorage = {
      getItem: () => JSON.stringify(mockData)
    };

    const stats = calculateLocalStats();
    assert.strictEqual(stats.completedCount, 2); // animeX and animeY
  });
});
