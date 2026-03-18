const fs = require('fs');

try {
  let pc = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

  // Replace the buggy fallback block in PlayerComponent.js
  const fallbackRegex = /if \(\!isAniflixServer && \!isAnimePaheServer && \!hasZoroAvailable && availabilityReady\) \{[\s\S]*?return;\s*\}\s*\}\s*\}/;

  const newFallbackBlock = `if (!isAniflixServer && !isAnimePaheServer && !hasZoroAvailable && availabilityReady) {
                const manualHint = normalizeServerName(manualHindiServer);
                const preferredHindi =
                    (manualHint && serverAvailability[manualHint] === true && manualHint) ||
                    (routeServerHint && serverAvailability[routeServerHint] === true && routeServerHint) ||
                    hindiCandidates[0]?.name ||
                    null;

                // Only auto-fallback to Hindi if Hindi is preferred!
                if (prefersHindiRoute && hasHindiAvailable && preferredHindi) {
                    const hindiServer = getServers().find(
                        (srv) => srv.type === 'aniflix' && srv.name === preferredHindi,
                    );
                    if (hindiServer) {
                        setSelectedServer(hindiServer);
                        setManualHindiServer(preferredHindi);
                        setDubLanguage('hindi');
                        setCurrentSubdub('hindi');
                        return;
                    }
                }

                // Otherwise, fallback to AnimePahe if possible
                if (hasAnimePaheAvailable) {
                    const beruServer = getServers().find((srv) => srv.type === 'animepahe');
                    if (beruServer) {
                        setSelectedServer(beruServer);
                        setDubLanguage(typeParam === 'dub' ? 'english' : 'sub');
                        setCurrentSubdub(typeParam === 'dub' ? 'dub' : 'sub');
                        return;
                    }
                }
                
                // If neither match, just let it proceed to Zoro to show error
            }`;

  pc = pc.replace(fallbackRegex, newFallbackBlock);

  fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', pc);
  console.log('Patched PlayerComponent.js fallback logic.');


  // Also patch WatchInfoSection.js so it doesn't clear selectedServer when switching to Zoro
  let wc = fs.readFileSync('src/components/videoplayer/WatchInfoSection.js', 'utf8');

  // Fix handleServerSelect for Zoro
  const zoroServerSelectRegex = /if \(server\.type === "zoro"\) \{[\s\S]*?setSelectedServer\(null\);[\s\S]*?setWatchRoute\(\{[\s\S]*?server: null,[\s\S]*?\}\);[\s\S]*?return;\s*\}/;

  const newZoroServerSelect = `if (server.type === "zoro") {
      const nextLang = activeDubLang === "sub" ? "sub" : "english";
      const nextType = nextLang === "english" ? "dub" : "sub";
      setActiveDubLang(nextLang);
      setSubtype(nextType);
      setSelectedServer({ name: server.name, type: server.type });
      setDubLanguage(nextLang === "english" ? "english" : "sub");
      setWatchRoute({
        animeId,
        epNum: String(currentEpNum || 1),
        epId: currentEpId || null,
        type: nextType,
        server: server.name,
      });
      return;
    }`;

  wc = wc.replace(zoroServerSelectRegex, newZoroServerSelect);

  // Fix handleDubSelect clearing server
  const dubSelectRegex = /const keepAnimePahe = selectedServer\?\.type === "animepahe";[\s\S]*?if \(\!keepAnimePahe\) \{\s*setSelectedServer\(null\);\s*\}/;

  const newDubSelect = `const keepAnimePahe = selectedServer?.type === "animepahe";
      const nextType = lang === "english" ? "dub" : "sub";
      if (!keepAnimePahe) {
        setSelectedServer({ name: 'Zoro', type: 'zoro' });
      }`;

  wc = wc.replace(dubSelectRegex, newDubSelect);

  fs.writeFileSync('src/components/videoplayer/WatchInfoSection.js', wc);
  console.log('Patched WatchInfoSection.js selectedServer clearing logic.');
} catch (err) {
  console.error(err);
}
