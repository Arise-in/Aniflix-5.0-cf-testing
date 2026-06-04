import test from "node:test";
import assert from "node:assert";
import {
  normalizeSkipWindow,
  serializeSkipWindows,
  getActiveSkipWindow,
  getSkipWindowKey,
  getSkipLabel,
  getSkipKind,
  getSkipSegments,
  getSkipStateKey,
} from "./playerSkipUtils.js";

test("normalizeSkipWindow", async (t) => {
  await t.test("should parse valid string timestamps", () => {
    assert.deepStrictEqual(normalizeSkipWindow({ text: "Intro", startTime: "10.5", endTime: "90" }), {
      text: "Intro",
      startTime: 10.5,
      endTime: 90,
    });
  });

  await t.test("should return null for invalid times", () => {
    assert.strictEqual(normalizeSkipWindow({ text: "Intro", startTime: "abc", endTime: 90 }), null);
    assert.strictEqual(normalizeSkipWindow({ text: "Intro", startTime: 10, endTime: null }), null);
  });

  await t.test("should return null when endTime <= startTime", () => {
    assert.strictEqual(normalizeSkipWindow({ text: "Intro", startTime: 100, endTime: 90 }), null);
    assert.strictEqual(normalizeSkipWindow({ text: "Intro", startTime: 100, endTime: 100 }), null);
  });

  await t.test("should trim text and handle missing text", () => {
    assert.deepStrictEqual(normalizeSkipWindow({ text: "  Opening  ", startTime: 10, endTime: 90 }), {
      text: "Opening",
      startTime: 10,
      endTime: 90,
    });
    assert.deepStrictEqual(normalizeSkipWindow({ startTime: 10, endTime: 90 }), {
      text: "",
      startTime: 10,
      endTime: 90,
    });
  });
});

test("serializeSkipWindows", async (t) => {
  await t.test("should filter out invalid skip windows", () => {
    const input = [
      { text: "Intro", startTime: 10, endTime: 90 },
      { text: "Invalid", startTime: 100, endTime: 90 },
      { text: "Outro", startTime: 200, endTime: 250 },
      null,
    ];
    assert.deepStrictEqual(serializeSkipWindows(input), [
      { text: "Intro", startTime: 10, endTime: 90 },
      { text: "Outro", startTime: 200, endTime: 250 },
    ]);
  });

  await t.test("should handle empty or undefined input", () => {
    assert.deepStrictEqual(serializeSkipWindows([]), []);
    assert.deepStrictEqual(serializeSkipWindows(), []);
  });
});

test("getActiveSkipWindow", async (t) => {
  const skiptimes = [
    { text: "Intro", startTime: 10, endTime: 90 },
    { text: "Outro", startTime: 200, endTime: 250 },
  ];

  await t.test("should return active window", () => {
    assert.deepStrictEqual(getActiveSkipWindow(skiptimes, 50), { text: "Intro", startTime: 10, endTime: 90 });
    assert.deepStrictEqual(getActiveSkipWindow(skiptimes, 220), { text: "Outro", startTime: 200, endTime: 250 });
  });

  await t.test("should return null when outside windows", () => {
    assert.strictEqual(getActiveSkipWindow(skiptimes, 5), null);
    assert.strictEqual(getActiveSkipWindow(skiptimes, 150), null);
  });

  await t.test("should return null for invalid currentTime", () => {
    assert.strictEqual(getActiveSkipWindow(skiptimes, "abc"), null);
    assert.strictEqual(getActiveSkipWindow(skiptimes, null), null);
  });
});

test("getSkipWindowKey", async (t) => {
  await t.test("should generate correct key", () => {
    assert.strictEqual(getSkipWindowKey({ text: "Intro", startTime: 10, endTime: 90 }), "Intro:10:90");
    assert.strictEqual(getSkipWindowKey({ startTime: 10, endTime: 90 }), ":10:90");
  });

  await t.test("should return null for invalid skip window", () => {
    assert.strictEqual(getSkipWindowKey({ startTime: 100, endTime: 90 }), null);
  });
});

test("getSkipLabel", async (t) => {
  await t.test("should identify intro", () => {
    assert.strictEqual(getSkipLabel({ text: "Opening", startTime: 10, endTime: 90 }), "Skip Intro");
    assert.strictEqual(getSkipLabel({ text: "Intro", startTime: 10, endTime: 90 }), "Skip Intro");
  });

  await t.test("should identify outro", () => {
    assert.strictEqual(getSkipLabel({ text: "Ending", startTime: 10, endTime: 90 }), "Skip Outro");
    assert.strictEqual(getSkipLabel({ text: "Outro", startTime: 10, endTime: 90 }), "Skip Outro");
  });

  await t.test("should fallback to generic skip text", () => {
    assert.strictEqual(getSkipLabel({ text: "Recap", startTime: 10, endTime: 90 }), "Skip Recap");
  });

  await t.test("should fallback to 'Skip' when no text", () => {
    assert.strictEqual(getSkipLabel({ startTime: 10, endTime: 90 }), "Skip");
  });
});

test("getSkipKind", async (t) => {
  await t.test("should map ending/outro to 'outro'", () => {
    assert.strictEqual(getSkipKind({ text: "Ending", startTime: 10, endTime: 90 }), "outro");
    assert.strictEqual(getSkipKind({ text: "outro", startTime: 10, endTime: 90 }), "outro");
  });

  await t.test("should map everything else to 'intro'", () => {
    assert.strictEqual(getSkipKind({ text: "Opening", startTime: 10, endTime: 90 }), "intro");
    assert.strictEqual(getSkipKind({ text: "Recap", startTime: 10, endTime: 90 }), "intro");
    assert.strictEqual(getSkipKind({ startTime: 10, endTime: 90 }), "intro");
  });
});

test("getSkipSegments", async (t) => {
  const skiptimes = [
    { text: "Intro", startTime: 10, endTime: 90 },
    { text: "Outro", startTime: 200, endTime: 250 },
  ];

  await t.test("should calculate correct percentages", () => {
    const duration = 500;
    const segments = getSkipSegments(skiptimes, duration);
    assert.strictEqual(segments.length, 2);

    assert.strictEqual(segments[0].left, 2); // 10 / 500 * 100
    assert.strictEqual(segments[0].width, 16); // 80 / 500 * 100
    assert.strictEqual(segments[0].key, "Intro:10:90");
    assert.strictEqual(segments[0].kind, "intro");

    assert.strictEqual(segments[1].left, 40); // 200 / 500 * 100
    assert.strictEqual(segments[1].width, 10); // 50 / 500 * 100
    assert.strictEqual(segments[1].key, "Outro:200:250");
    assert.strictEqual(segments[1].kind, "outro");
  });

  await t.test("should clamp segments to duration", () => {
    const duration = 100;
    const segments = getSkipSegments(skiptimes, duration);
    assert.strictEqual(segments.length, 1);

    assert.strictEqual(segments[0].left, 10); // 10 / 100 * 100
    assert.strictEqual(segments[0].width, 80); // 80 / 100 * 100

    // The second segment (200-250) is completely beyond the duration (100)
    // so it gets clamped to startTime:100, endTime:100.
    // And since endTime <= startTime, it returns null and gets filtered out.
  });

  await t.test("should return empty array for invalid duration", () => {
    assert.deepStrictEqual(getSkipSegments(skiptimes, 0), []);
    assert.deepStrictEqual(getSkipSegments(skiptimes, -100), []);
    assert.deepStrictEqual(getSkipSegments(skiptimes, "abc"), []);
  });
});

test("getSkipStateKey", async (t) => {
  const skiptimes = [
    { text: "Intro", startTime: 10, endTime: 90 },
    { text: "Outro", startTime: 200, endTime: 250 },
  ];

  await t.test("should concatenate title and skip windows", () => {
    assert.strictEqual(
      getSkipStateKey("My Anime", skiptimes),
      "My Anime|Intro:10:90|Outro:200:250"
    );
  });

  await t.test("should handle missing title", () => {
    assert.strictEqual(
      getSkipStateKey(null, skiptimes),
      "|Intro:10:90|Outro:200:250"
    );
  });

  await t.test("should handle empty skip windows", () => {
    assert.strictEqual(getSkipStateKey("My Anime", []), "My Anime|");
  });
});
