1. **Remove AnimePahe Files**:
   - `rm -f src/utils/animePaheFetcher.js src/utils/extractors/servers/Reanime.ts src/app/api/animepahe/prefetch/route.js src/lib/pahe/index.js`
   - Verify deletions with `ls -la src/utils/extractors/servers/Reanime.ts`.

2. **Clean up Route Files AST/Lines**:
   - Use `sed` to delete the `if (englishProviderId) {` block up to `servers.eng.push` inside `src/app/api/anime/episodes/route.js`. Use `sed` to remove `const beruEntries = beruByNumber.get(num) || [];` through the `protectedAnimePaheLinks` block.
   - Use `sed` to remove `import { fetchPaheEpisodeDataByLink, parsePaheEpisodeLink } from "@/lib/pahe";` and `inferAnimePaheIsDub` from `src/app/api/anime/sources/route.js`.
   - Verify with `grep "animepahe" src/app/api/anime/episodes/route.js`.

3. **Clean up Configs**:
   - Write a Node.js script using Babel or basic string `replace` to strip the `Reanime` and `AnimePahe` server entries from the `servers.push` array inside `getServers` in `src/utils/serverConfig.js`.
   - Verify: `cat src/utils/serverConfig.js`.

4. **Enhance Extractor Retries**:
   - Write a Node.js script to read `src/utils/extractors/servers/Vmoly.ts` and modify the `htmlRes = await fetch` to wrap in a `while(retry < 3)` exponential backoff. Do the same for `Igris.ts` at the `pbRes = await fetch` block.
   - Verify: `cat src/utils/extractors/servers/Vmoly.ts`.

5. **Instant Watch Page & API**:
   - `mkdir -p src/app/anime/watch/instant`
   - Use `cat << 'EOF'` to write `src/app/anime/watch/instant/page.js` returning `<PlayerComponent isInstant={true} id={searchParams.id} epNum={searchParams.ep} directStreamData={[]} />`.
   - Use `cat << 'EOF'` to write `src/app/api/anime/instant/route.js` accepting `id` and `ep`, looping through `PROVIDERS`, mapping `fetchMiruroSources`, and returning `{ url: '...', type: 'hls' }`.
   - Verify: `ls -la src/app/anime/watch/instant/page.js`.

6. **Test flow**:
    - `yarn test` and complete pre-commit steps to ensure proper testing, verification, review, and reflection are done.
