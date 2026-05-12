import test from "node:test";
import assert from "node:assert";
import { isAuthorizedRequest } from "./apiSecurity.js";

test("isAuthorizedRequest", async (t) => {
  const originalEnv = { ...process.env };

  t.afterEach(() => {
    process.env = { ...originalEnv };
  });

  const createMockReq = (headers) => ({
    headers: {
      get: (key) => headers[key.toLowerCase()] || null,
    },
  });

  await t.test("allows request with valid secret via x-aniflix-secret", () => {
    process.env.ANIME_EPISODE_API_SECRET = "supersecret";
    const req = createMockReq({ "x-aniflix-secret": "supersecret" });
    assert.strictEqual(isAuthorizedRequest(req), true);
  });

  await t.test(
    "allows request with valid secret via EPISODE_API_SECRET",
    () => {
      delete process.env.ANIME_EPISODE_API_SECRET;
      process.env.EPISODE_API_SECRET = "supersecret2";
      const req = createMockReq({ "x-aniflix-secret": "supersecret2" });
      assert.strictEqual(isAuthorizedRequest(req), true);
    },
  );

  await t.test("rejects request with invalid secret", () => {
    process.env.ANIME_EPISODE_API_SECRET = "supersecret";
    const req = createMockReq({
      "x-aniflix-secret": "wrongsecret",
      host: "unknown.com",
    });
    assert.strictEqual(isAuthorizedRequest(req), false);
  });

  await t.test("allows loopback host in non-production", () => {
    process.env.NODE_ENV = "development";
    const req = createMockReq({ host: "localhost:3000" });
    assert.strictEqual(isAuthorizedRequest(req), true);
  });

  await t.test(
    "rejects loopback host in production without valid origin/referer",
    () => {
      process.env.NODE_ENV = "production";
      const req = createMockReq({ host: "localhost:3000" });
      assert.strictEqual(isAuthorizedRequest(req), false);
    },
  );

  await t.test("allows request with valid sec-fetch-site same-origin", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://example.com";
    const req = createMockReq({
      host: "example.com",
      "sec-fetch-site": "same-origin",
    });
    assert.strictEqual(isAuthorizedRequest(req), true);
  });

  await t.test("allows request with valid sec-fetch-site same-site", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://example.com";
    const req = createMockReq({
      host: "example.com",
      "sec-fetch-site": "same-site",
    });
    assert.strictEqual(isAuthorizedRequest(req), true);
  });

  await t.test("rejects request with invalid sec-fetch-site", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://example.com";
    const req = createMockReq({
      host: "example.com",
      "sec-fetch-site": "cross-site",
    });
    assert.strictEqual(isAuthorizedRequest(req), false);
  });

  await t.test("allows request with allowed origin", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://example.com";
    const req = createMockReq({
      host: "api.example.com",
      origin: "https://example.com",
    });
    assert.strictEqual(isAuthorizedRequest(req), true);
  });

  await t.test("allows request with allowed referer", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://example.com";
    const req = createMockReq({
      host: "api.example.com",
      referer: "https://example.com/some/path",
    });
    assert.strictEqual(isAuthorizedRequest(req), true);
  });

  await t.test("rejects request with disallowed origin and referer", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://example.com";
    const req = createMockReq({
      host: "api.example.com",
      origin: "https://malicious.com",
      referer: "https://malicious.com/bad/path",
    });
    assert.strictEqual(isAuthorizedRequest(req), false);
  });
});
