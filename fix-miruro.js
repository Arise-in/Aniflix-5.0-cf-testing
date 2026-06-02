const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, 'src', 'app', 'api', 'anime', 'episodes', 'route.js');
let code = fs.readFileSync(file, 'utf8');

// 1. Imports
if (!code.includes('flattenMiruroEpisodes')) {
  code = code.replace(
    'import { NextResponse } from "next/server";',
    'import { NextResponse } from "next/server";\nimport { fetchMiruroEpisodes, flattenMiruroEpisodes } from "@/lib/miruro";\nimport { getMiruroServerAlias } from "@/lib/serverAliases";'
  );
}

// 2. Timeout
if (!code.includes('MIRURO_FETCH_TIMEOUT')) {
  code = code.replace(
    'const ANIFLIX_FETCH_TIMEOUT = 2000;',
    'const ANIFLIX_FETCH_TIMEOUT = 2000;\nconst MIRURO_FETCH_TIMEOUT = 4500;'
  );
}

// 3. Cache Version Update
code = code.replace(/anime:bundle:v\d+:/g, 'anime:bundle:v24:');

// 4. Promise Creation
if (!code.includes('miruroPromise =')) {
  const target = 'const providerResults = await Promise.allSettled';
  const insert = `const miruroPromise = withTiming(
      "Miruro episode list",
      () => effectiveAnilistId ? fetchMiruroEpisodes(effectiveAnilistId).then(data => flattenMiruroEpisodes(data)).catch((err) => {
        console.error("[Miruro Route Error]", err);
        return [];
      }) : Promise.resolve([])
    );\n\n    `;
  code = code.replace(target, insert + target);
}

// 5. Promise Array Injection
if (!code.includes('miruroPromise,') && code.includes('jikanPromise')) {
  code = code.replace(
    /const providerResults = await Promise\.allSettled\(\[([\s\S]*?)jikanPromise,?\s*\]\);/,
    `const providerResults = await Promise.allSettled([$1jikanPromise,\n      miruroPromise,\n    ]);`
  );
}

// 6. Extract resolved episodes
if (!code.includes('const miruroEpisodes =')) {
  const target = `const jikanData = providerResults[7].status === 'fulfilled' ? providerResults[7].value : new Map();`;
  const insert = `\n    const miruroEpisodes = providerResults[8] && providerResults[8].status === 'fulfilled' ? providerResults[8].value : [];`;
  code = code.replace(target, target + insert);
}

// 7. Log summary
if (!code.includes('miruroEpisodes: miruroEpisodes?.length')) {
  const target = 'desidubEpisodes: desidubResult?.episodes?.length || 0,';
  const insert = '\n      miruroEpisodes: miruroEpisodes?.length || 0,';
  code = code.replace(target, target + insert);
}

// 8. Map grouped by number
if (!code.includes('miruroByNumber')) {
  const target = 'const bellionByNumber = new Map();';
  const insert = `const miruroByNumber = new Map();
    for (const ep of miruroEpisodes) {
      const epNum = Number(ep.number);
      if (!miruroByNumber.has(epNum)) miruroByNumber.set(epNum, []);
      miruroByNumber.get(epNum).push(ep);
    }\n\n    `;
  code = code.replace(target, insert + target);
}

// 9. Collect Episode Numbers
if (!code.includes('collectEpisodeNumbers(miruroEpisodes')) {
  const target = `collectEpisodeNumbers(desidubResult?.episodes || [], (e) => e?.episodeNumber).forEach((n) => numbers.add(n));`;
  const insert = `\n    collectEpisodeNumbers(miruroEpisodes, (e) => e?.number).forEach((n) => numbers.add(n));`;
  code = code.replace(target, target + insert);
}

// 10. Map to servers bucket
if (!code.includes('// Add miruro servers')) {
  const target = `const desidubEpisode = getDesiDubEpisodeByNumber(desidubResult, num);`;
  const insert = `// Add miruro servers
        const miruroEntries = miruroByNumber.get(num) || [];
        for (const miruroEntry of miruroEntries) {
          const category = String(miruroEntry.category || "sub").toLowerCase();
          const bucket = category.includes("dub") ? "eng" : "jap";
          const providerKey = String(miruroEntry.provider || "").trim();
          if (!providerKey || !miruroEntry.episodeId) continue;

          const sourceApi = \`/api/anime/sources?provider=miruro&miruroProvider=\${encodeURIComponent(providerKey)}&miruroEpisodeId=\${encodeURIComponent(miruroEntry.episodeId)}&category=\${encodeURIComponent(category)}&anilistId=\${encodeURIComponent(effectiveAnilistId)}\`;
          servers[bucket].push({
            server_name: getMiruroServerAlias(providerKey),
            server_alias: getMiruroServerAlias(providerKey),
            link: null,
            m3u8: false,
            stream_provider: "miruro",
            lazy: true,
            did: miruroEntry.episodeId,
            is_embed: miruroEntry.playbackMode === "embed",
            raw_link: sourceApi,
          });
        }\n\n        `;
  code = code.replace(target, insert + target);
}

fs.writeFileSync(file, code);
console.log('Done injecting Miruro logic successfully!');
