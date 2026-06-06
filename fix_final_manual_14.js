const fs = require('fs');

let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

const t2 = `        const fetchSources = async () => {
            if (directStreamData) {
                console.log("[PlayerComponent] Short-circuiting fetchSources with directStreamData");
                setPlayerMode('zoro');
                setZoroVideoUrl('');
                setM3u8Url(null);
                setZoroSubtitles([]);
                setBeruData(directStreamData);
                setLoading(false);
                setIsBuffering(false);
                useNowPlaying.setState({ nowPlaying: { download: null, skiptimes: [], epId: resolvedEpId, provider: directStreamData.provider, epNum: epNum, subtype: currentSubdub } });
                return;
            }`;

const r2 = `        const fetchSources = async () => {
            if (isInstant) {
                console.log("[PlayerComponent] Fetching Instant Source");
                setLoading(true);
                try {
                    const res = await fetch(\`/api/anime/instant?id=\${id}&ep=\${epNum}\`);
                    const json = await res.json();
                    if (json && json.url) {
                        setPlayerMode('zoro');
                        setBeruData({ available: true, allSources: [{streamUrl: json.url, type: json.type}], downloads: [] });
                        useNowPlaying.setState({ nowPlaying: { download: null, skiptimes: [], epId: resolvedEpId, provider: json.provider, epNum: epNum, subtype: 'sub' } });
                        setLoading(false);
                        return;
                    }
                } catch(e) {}
            }
            if (directStreamData) {
                console.log("[PlayerComponent] Short-circuiting fetchSources with directStreamData");
                setPlayerMode('zoro');
                setZoroVideoUrl('');
                setM3u8Url(null);
                setZoroSubtitles([]);
                setBeruData(directStreamData);
                setLoading(false);
                setIsBuffering(false);
                useNowPlaying.setState({ nowPlaying: { download: null, skiptimes: [], epId: resolvedEpId, provider: directStreamData.provider, epNum: epNum, subtype: currentSubdub } });
                return;
            }`;

playerCode = playerCode.replace(t2, r2);

// Let's also remove `isAniflixServer, false, isAnimePaheServer, serverName` remaining issue
const t3 = `        isAniflixServer, serverName,
        currentSubdub,
        isPlayerReady,
        playerMode,
    ]);`;

const r3 = `        isAniflixServer, serverName,
        currentSubdub,
        isPlayerReady,
        playerMode,
    ]);`;

playerCode = playerCode.replace(t3, r3);

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);
