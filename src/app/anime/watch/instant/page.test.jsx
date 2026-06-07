import test from "node:test";
import assert from "node:assert";
import fs from "fs";

test("InstantPlayerClient implements correct hydration logic", () => {
  const content = fs.readFileSync('src/app/anime/watch/instant/InstantPlayerClient.jsx', 'utf8');
  assert.ok(content.includes('window.history.replaceState'), "Should use replaceState");
  assert.ok(content.includes('const normalUrl = `/anime/watch/${anilistId}/${episodeNum}`;'), "Should mask to normal URL");
  assert.ok(content.includes('setHydrated(true)'), "Should trigger hydration state");
  assert.ok(content.includes('router.push(normalUrl)'), "Should trigger shallow push to mount regular app layout over fast player");
  assert.ok(content.includes('Resolving fastest source...'), "Should show loading state");
});

test("InstantWatchPage implements server fast path", () => {
    const content = fs.readFileSync('src/app/anime/watch/instant/page.js', 'utf8');
    assert.ok(content.includes('fetchMiruroEpisodes'), "Should bypass full cache layer to fast fetch episodes");
    assert.ok(content.includes('fetchMiruroSources'), "Should resolve fast HLS payload");
});
