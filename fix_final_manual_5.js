const fs = require('fs');

let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');

const t_bracket = `    const miruroByNumber = new Map();
    for (const ep of miruroEpisodes) {
      const epNum = Number(ep.number);
      if (!miruroByNumber.has(epNum)) miruroByNumber.set(epNum, []);
      miruroByNumber.get(epNum).push(ep);
    }


    const zoroByNumber = new Map();
    for (const ep of zoroEpisodes || []) {
      const num = Number.parseInt(ep?.number, 10);
      if (!Number.isFinite(num)) continue;
      zoroByNumber.set(num, ep);
    }

          : null;`;
const r_bracket = `    const miruroByNumber = new Map();
    for (const ep of miruroEpisodes) {
      const epNum = Number(ep.number);
      if (!miruroByNumber.has(epNum)) miruroByNumber.set(epNum, []);
      miruroByNumber.get(epNum).push(ep);
    }


    const zoroByNumber = new Map();
    for (const ep of zoroEpisodes || []) {
      const num = Number.parseInt(ep?.number, 10);
      if (!Number.isFinite(num)) continue;
      zoroByNumber.set(num, ep);
    }`;

routeCode = routeCode.replace(t_bracket, r_bracket);
fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);


let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

const t2 = `        const bestSub = allSources.find(s => s.isDub !== true && (s.streamUrl || s.embed)) || null;
        const bestDub = allSources.find(s => s.isDub === true && (s.streamUrl || s.embed)) || null;
        const best = bestSub || bestDub || null;
    return {
          available: json?.available === true || allSources.length > 0 || fallbackDownloads.length > 0,
          link: json?.link || null, embed: json?.embed || best?.embed || null,
          downloadUrl: json?.downloadUrl || best?.download || fallbackDownloads[0]?.download || null,
          resolution: json?.resolution || best?.resolution || '720',
          isDub: json?.isDub === true || best?.isDub === true,
          ids: json?.ids || null, animeTitle: json?.animeTitle || null,
          allSources, downloads: fallbackDownloads,
    };
    }`;

const r2 = `        const bestSub = allSources.find(s => s.isDub !== true && (s.streamUrl || s.embed)) || null;
        const bestDub = allSources.find(s => s.isDub === true && (s.streamUrl || s.embed)) || null;
        const best = bestSub || bestDub || null;
    return {
          available: json?.available === true || allSources.length > 0 || fallbackDownloads.length > 0,
          link: json?.link || null, embed: json?.embed || best?.embed || null,
          downloadUrl: json?.downloadUrl || best?.download || fallbackDownloads[0]?.download || null,
          resolution: json?.resolution || best?.resolution || '720',
          isDub: json?.isDub === true || best?.isDub === true,
          ids: json?.ids || null, animeTitle: json?.animeTitle || null,
          allSources, downloads: fallbackDownloads,
    };`; // Removed the second }

playerCode = playerCode.replace(t2, r2);
fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);
