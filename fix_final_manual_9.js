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
        };
}

function normalizeDirectStreamPayload(json) {
    if (!json) return null;
    if (Array.isArray(json) && json.length > 0) return { available: true, allSources: json, downloads: [], isDub: false, checkedAt: Date.now() };`;

// We completely broke `normalizeDirectStreamPayload` out of the file with previous regexes, I will reinsert it.
playerCode = playerCode.replace(t2, r2);

const t_brace3 = `    return {
        available: true, checkedAt: Date.now(),
        link: normalized.link || null, embed: normalized.embed || null,
        downloadUrl: normalized.downloadUrl || null, resolution: normalized.resolution || '720',
        isDub: normalized.isDub === true,
        allSources: normalized.allSources || [],
        downloads: normalized.downloads || [],
        ids: normalized.ids || null,
    };
}`;
const r_brace3 = `    return {
        available: true, checkedAt: Date.now(),
        link: normalized.link || null, embed: normalized.embed || null,
        downloadUrl: normalized.downloadUrl || null, resolution: normalized.resolution || '720',
        isDub: normalized.isDub === true,
        allSources: normalized.allSources || [],
        downloads: normalized.downloads || [],
        ids: normalized.ids || null,
    };
}`;

playerCode = playerCode.replace(t_brace3, r_brace3);

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);
