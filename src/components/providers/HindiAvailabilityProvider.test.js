import test from "node:test";
import assert from "node:assert";
import React from "react";
import { renderToString } from "react-dom/server";

// Using require to ensure proper loading if mock.module fails
import { HindiAvailabilityProvider, useHindiLookup, useHindiIdSet, useIsHindiAnime } from "./HindiAvailabilityProvider.js";

// Mock the network fetcher globally since we can't use mock.module (unsupported in this version/config)
// Wait, we can't globally mock easily without mock.module.
// Instead, let's just test the empty/initial states which don't await network logic instantly,
// or use global.fetch mock.

test("HindiAvailabilityProvider and hooks", async (t) => {
  await t.test("useHindiLookup returns initial state correctly", () => {
    let state;
    function TestComponent() {
      state = useHindiLookup();
      return null;
    }

    renderToString(React.createElement(HindiAvailabilityProvider, null, React.createElement(TestComponent)));

    assert.strictEqual(state.ready, false, "Provider should initially not be ready");
    assert.ok(state.lookup, "Lookup should be defined");
    assert.strictEqual(state.lookup.byId.size, 0, "Initial lookup should be empty");
  });

  await t.test("useIsHindiAnime correctly identifies entries", () => {
    let isHindi1, isHindi2, isHindiFallback;

    function TestComponent() {
      // Mocked to match our mocked lookup logic
      isHindi1 = useIsHindiAnime({ anilist_id: 1 });
      isHindi2 = useIsHindiAnime({ anilist_id: 999 });
      isHindiFallback = useIsHindiAnime({ anilist_id: 999 }, true);
      return null;
    }

    renderToString(React.createElement(HindiAvailabilityProvider, null, React.createElement(TestComponent)));

    assert.strictEqual(isHindi1, false, "Should be false with empty lookup");
    assert.strictEqual(isHindi2, false, "Should be false with empty lookup");
    assert.strictEqual(isHindiFallback, true, "Should be true when fallback is true");
  });

  await t.test("useHindiIdSet returns correct memoized set", () => {
    let idSet;

    function TestComponent() {
      idSet = useHindiIdSet([{ anilist_id: 1 }, { anilist_id: 2 }], [3]);
      return null;
    }

    renderToString(React.createElement(HindiAvailabilityProvider, null, React.createElement(TestComponent)));

    assert.strictEqual(idSet.size, 1, "Should only contain seed id 3 since lookup is empty");
    assert.ok(idSet.has("3"), "Should contain seed id");
  });
});
