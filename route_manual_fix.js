const fs = require('fs');

// Fix api/anime/episodes/route.js missing comma/syntax
let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');

const target1 = `    const isDevelopment = process.env.NODE_ENV === 'development';

        },
      )
      : Promise.resolve(null);`;

const replacement1 = `    const isDevelopment = process.env.NODE_ENV === 'development';`;

routeCode = routeCode.replace(target1, replacement1);
fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);

// Fix PlayerComponent.js expression expected
let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

const target2 = `        const bestSub = allSources.find(s => s.isDub !== true && (s.streamUrl || s.embed)) || null;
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

const replacement2 = `        const bestSub = allSources.find(s => s.isDub !== true && (s.streamUrl || s.embed)) || null;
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
    };`;

playerCode = playerCode.replace(target2, replacement2);
fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);
