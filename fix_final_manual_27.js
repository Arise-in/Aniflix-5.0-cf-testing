const fs = require('fs');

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

    // ─────────────────────────────────────────────────────────────────────────────`;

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
        };
}

    // ─────────────────────────────────────────────────────────────────────────────`;

playerCode = playerCode.replace(t2, r2);

const t_deps = `        setAniflixEmbedUrl(null);
        setAniflixServerName(null);
    }, [
        clearManualHindiServer,
        id,
        isExplicitNonHindiRoute
    ]);`;

const r_deps = `        setAniflixEmbedUrl(null);
        setAniflixServerName(null);
    }, [
        clearManualHindiServer,
        id,
        isExplicitNonHindiRoute,
    ]);`;

playerCode = playerCode.replace(t_deps, r_deps);

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);
