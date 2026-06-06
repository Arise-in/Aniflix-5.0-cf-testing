const fs = require('fs');

let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');

const zoroMap = `    const zoroByNumber = new Map();
    for (const ep of zoroEpisodes || []) {
      const num = Number.parseInt(ep?.number, 10);
      if (!Number.isFinite(num)) continue;
      zoroByNumber.set(num, ep);
    }

          : null;`;

const zoroFixed = `    const zoroByNumber = new Map();
    for (const ep of zoroEpisodes || []) {
      const num = Number.parseInt(ep?.number, 10);
      if (!Number.isFinite(num)) continue;
      zoroByNumber.set(num, ep);
    }`;

routeCode = routeCode.replace(zoroMap, zoroFixed);

fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);


let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

const pTarget1 = `        const bestSub = allSources.find(s => s.isDub !== true && (s.streamUrl || s.embed)) || null;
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

    // ─────────────────────────────────────────────────────────────────────────────`;

const pReplacement1 = `        const bestSub = allSources.find(s => s.isDub !== true && (s.streamUrl || s.embed)) || null;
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
}

    // ─────────────────────────────────────────────────────────────────────────────`;

playerCode = playerCode.replace(pTarget1, pReplacement1);


const depsTarget1 = `        setAniflixServerName(null);
    }, [
        clearManualHindiServer,
        id,
        isExplicitNonHindiRoute
    ]);`;
const depsRep1 = `        setAniflixServerName(null);
    }, [
        clearManualHindiServer,
        id,
        isExplicitNonHindiRoute,
    ]);`;
playerCode = playerCode.replace(depsTarget1, depsRep1);


const depsTarget2 = `    }, [
        clearManualHindiServer,
        id,
        false,
    ]);`;
const depsRep2 = `    }, [
        clearManualHindiServer,
        id,
    ]);`;
playerCode = playerCode.replace(depsTarget2, depsRep2);


fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);
