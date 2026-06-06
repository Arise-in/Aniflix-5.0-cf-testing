const fs = require('fs');

let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

const target1 = `    return {
        available: json?.available === true || allSources.length > 0 || fallbackDownloads.length > 0,
        link: json?.link || null, embed: json?.embed || best?.embed || null,
        downloadUrl: json?.downloadUrl || best?.download || fallbackDownloads[0]?.download || null,
        resolution: json?.resolution || best?.resolution || '720',
        isDub: json?.isDub === true || best?.isDub === true,
        ids: json?.ids || null, animeTitle: json?.animeTitle || null,
        allSources, downloads: fallbackDownloads,
    };`;

const replacement1 = `    return {
        available: json?.available === true || allSources.length > 0 || fallbackDownloads.length > 0,
        link: json?.link || null, embed: json?.embed || best?.embed || null,
        downloadUrl: json?.downloadUrl || best?.download || fallbackDownloads[0]?.download || null,
        resolution: json?.resolution || best?.resolution || '720',
        isDub: json?.isDub === true || best?.isDub === true,
        ids: json?.ids || null, animeTitle: json?.animeTitle || null,
        allSources, downloads: fallbackDownloads,
    };
}`; // Needs the closing bracket

playerCode = playerCode.replace(target1, replacement1);

// We saw the bracket fix didn't go through properly because it replaced it and didn't close it, causing a cascading brace error. Let's make sure the brace balance is correct.
const target2 = `    return {
        available: true, checkedAt: Date.now(),
        link: normalized.link || null, embed: normalized.embed || null,
        downloadUrl: normalized.downloadUrl || null, resolution: normalized.resolution || '720',
        isDub: normalized.isDub === true,
        allSources: normalized.allSources || [],
        downloads: normalized.downloads || [],
        ids: normalized.ids || null,
    };
}`;
const replacement2 = `    return {
        available: true, checkedAt: Date.now(),
        link: normalized.link || null, embed: normalized.embed || null,
        downloadUrl: normalized.downloadUrl || null, resolution: normalized.resolution || '720',
        isDub: normalized.isDub === true,
        allSources: normalized.allSources || [],
        downloads: normalized.downloads || [],
        ids: normalized.ids || null,
    };
}`;

playerCode = playerCode.replace(target2, replacement2);

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);
