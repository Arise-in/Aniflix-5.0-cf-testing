import test from "node:test";
import assert from "node:assert";
import { isAnimePahePlayableUrl, getDirectUrl } from "./animePahe.js";

test("isAnimePahePlayableUrl", async (t) => {
  await t.test("should return false for empty or null urls", () => {
    assert.strictEqual(isAnimePahePlayableUrl(""), false);
    assert.strictEqual(isAnimePahePlayableUrl(null), false);
    assert.strictEqual(isAnimePahePlayableUrl(undefined), false);
  });

  await t.test("should return false for pahe.win domains", () => {
    assert.strictEqual(isAnimePahePlayableUrl("https://pahe.win/something"), false);
    assert.strictEqual(isAnimePahePlayableUrl("http://PAHE.WIN/play"), false);
  });

  await t.test("should return false for kwik routed domains", () => {
    assert.strictEqual(isAnimePahePlayableUrl("https://kwik.cx/e/abcde"), false);
    assert.strictEqual(isAnimePahePlayableUrl("http://kwik.cx/f/12345"), false);
  });

  await t.test("should return true for .m3u8 files", () => {
    assert.strictEqual(isAnimePahePlayableUrl("https://example.com/video.m3u8"), true);
    assert.strictEqual(isAnimePahePlayableUrl("https://example.com/video.m3u8?token=123"), true);
    assert.strictEqual(isAnimePahePlayableUrl("https://example.com/video.M3U8"), true);
  });

  await t.test("should return true for .mp4 files", () => {
    assert.strictEqual(isAnimePahePlayableUrl("https://example.com/video.mp4"), true);
    assert.strictEqual(isAnimePahePlayableUrl("https://example.com/video.mp4?token=123"), true);
    assert.strictEqual(isAnimePahePlayableUrl("https://example.com/video.MP4"), true);
  });

  await t.test("should return true for /mp4/ paths", () => {
    assert.strictEqual(isAnimePahePlayableUrl("https://example.com/mp4/video"), true);
  });

  await t.test("should return true for owocdn.top domains", () => {
    assert.strictEqual(isAnimePahePlayableUrl("https://owocdn.top/stream"), true);
  });

  await t.test("should return true for /api/player/frame paths", () => {
    assert.strictEqual(isAnimePahePlayableUrl("https://example.com/api/player/frame?id=123"), true);
    assert.strictEqual(isAnimePahePlayableUrl("https://example.com/api/player/frame"), true);
  });

  await t.test("should return false for unmatching urls", () => {
    assert.strictEqual(isAnimePahePlayableUrl("https://example.com/video.avi"), false);
    assert.strictEqual(isAnimePahePlayableUrl("https://example.com/api/player"), false);
    assert.strictEqual(isAnimePahePlayableUrl("https://example.com/some/path"), false);
  });
});

test("getDirectUrl", async (t) => {
  await t.test("should return null for empty entry", () => {
    assert.strictEqual(getDirectUrl(null), null);
    assert.strictEqual(getDirectUrl(undefined), null);
  });

  await t.test("should return playable url over non-playable url", () => {
    const entry = {
      embed: "https://kwik.cx/e/abcde",
      proxiedUrl: "https://example.com/video.m3u8",
      url: "https://pahe.win/something"
    };
    assert.strictEqual(getDirectUrl(entry), "https://example.com/video.m3u8");
  });

  await t.test("should fallback to first available property if no playable url", () => {
    const entry = {
      streamUrl: "https://example.com/video.avi",
      url: "https://pahe.win/something"
    };
    assert.strictEqual(getDirectUrl(entry), "https://example.com/video.avi");
  });
});
